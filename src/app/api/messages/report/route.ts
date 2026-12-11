export const dynamic = "force-dynamic";
// Kosalisa - Signalement d'une conversation abusive
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { readJson } from "@/app/api/_utils/serialize";

export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  const threadId = sanitize(body.threadId, 120);
  const reason = sanitize(body.reason, 500);
  if (!threadId || !reason) return fail("Motif du signalement requis.", 400);

  await audit(user.email, "MESSAGE_REPORT", threadId, reason, req);

  const admins = await db.user.findMany({ where: { role: "ADMIN" }, select: { id: true } });
  if (admins.length > 0) {
    await db.notification.createMany({
      data: admins.map((admin) => ({
        userId: admin.id,
        title: "Signalement de message",
        body: `La conversation ${threadId} a ete signalee : ${reason}`,
        type: "ALERT",
      })),
    });
  }

  return ok({ ok: true });
}
