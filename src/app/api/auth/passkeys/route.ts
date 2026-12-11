export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { fail, ok, requireUser } from "@/lib/api";
import { readJson } from "@/app/api/_utils/serialize";

export async function GET(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const credentials = await db.webAuthnCredential.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: { credentialId: true, label: true, deviceType: true, createdAt: true, lastUsedAt: true },
  });
  return ok({ credentials });
}

export async function DELETE(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);
  const credentialId = typeof body.credentialId === "string" ? body.credentialId : "";
  if (!credentialId) return fail("Clé de sécurité invalide.", 400);
  const removed = await db.webAuthnCredential.deleteMany({ where: { userId: user.id, credentialId } });
  if (!removed.count) return fail("Cette clé de sécurité est introuvable.", 404);
  return ok({ ok: true });
}
