export const dynamic = "force-dynamic";
// Kosalisa - Messages d'une conversation (envoi et lecture chiffres)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, sanitize } from "@/lib/api";
import { encryptAtRest } from "@/lib/crypto";
import { readJson, toMessageDTO, threadIdFor } from "@/app/api/_utils/serialize";
import { notify } from "@/lib/notify";

const MESSAGE_KINDS = ["TEXT", "IMAGE", "LOCATION", "VOICE"];

// GET : historique d'une conversation (marque les messages comme lus)
export async function GET(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;

  const threadId = req.nextUrl.searchParams.get("threadId") ?? "";
  const parts = threadId.split(":").filter((p) => p.length > 0);
  if (parts.length !== 2) return fail("Fil de discussion invalide.", 400);
  if (!parts.includes(user.id)) return fail("Acces refuse.", 403);

  const messages = await db.message.findMany({
    where: { threadId },
    orderBy: { createdAt: "asc" },
    include: { sender: { select: { name: true } } },
  });

  await db.message.updateMany({
    where: { threadId, senderId: { not: user.id }, readAt: null },
    data: { readAt: new Date() },
  });

  return ok({ messages: messages.map(toMessageDTO) });
}

// POST : envoi d'un message chiffre
export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  const toUserId = sanitize(body.toUserId, 50);
  if (!toUserId) return fail("Destinataire introuvable.", 404);
  if (toUserId === user.id) return fail("Impossible de s'envoyer un message.", 400);

  const recipient = await db.user.findUnique({ where: { id: toUserId }, select: { id: true } });
  if (!recipient) return fail("Destinataire introuvable.", 404);

  const content = sanitize(body.content, 2000);
  if (content.length < 1) return fail("Message vide ou trop long.", 400);

  const kind = typeof body.kind === "string" && MESSAGE_KINDS.includes(body.kind) ? body.kind : "TEXT";

  const created = await db.message.create({
    data: {
      threadId: threadIdFor(user.id, toUserId),
      senderId: user.id,
      content: encryptAtRest(content),
      kind,
    },
    include: { sender: { select: { name: true } } },
  });

  // Notification destinataire : le message est le signal le plus critique de la
  // marketplace (taux de non-reponse = conversion morte). Un message par fil :
  // le centre de notifications regroupe via groupKey (pattern WhatsApp/iMessage).
  const threadId = threadIdFor(user.id, toUserId);
  const senderName = user.name || user.email || "Votre interlocuteur";
  const preview = content.length > 80 ? `${content.slice(0, 80)}…` : content;
  await notify({
    userId: toUserId,
    title: `Nouveau message de ${senderName}`,
    body: preview,
    type: "MESSAGE",
    priority: "normal",
    link: "messages",
    refId: toUserId,
    groupKey: threadId,
    actionLabel: "Répondre",
  });

  return ok({ message: toMessageDTO(created) });
}
