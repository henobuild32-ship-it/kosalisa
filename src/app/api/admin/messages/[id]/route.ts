export const dynamic = "force-dynamic";
// Kosalisa - Suppression d'un message par la moderation
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, audit } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const { id } = await ctx.params;
  const message = await db.message.findUnique({ where: { id }, select: { id: true } });
  if (!message) return fail("Message introuvable.", 404);

  await db.message.delete({ where: { id } });
  await audit("admin", "MODERATION_MESSAGE", id, undefined, req);
  return ok({ ok: true });
}
