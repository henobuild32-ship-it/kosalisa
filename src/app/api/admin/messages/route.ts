export const dynamic = "force-dynamic";
// Kosalisa - Moderation des messages (vue de controle)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { toMessageDTO } from "@/app/api/_utils/serialize";

export async function GET(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const messages = await db.message.findMany({
    orderBy: { createdAt: "desc" },
    take: 60,
    include: { sender: { select: { name: true } } },
  });

  return ok({ messages: messages.map(toMessageDTO) });
}
