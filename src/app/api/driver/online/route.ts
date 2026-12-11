export const dynamic = "force-dynamic";
// Kosalisa - Bascule en ligne / hors ligne du mode chauffeur
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit } from "@/lib/api";
import { readJson, toBool } from "@/app/api/_utils/serialize";

export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  if (user.role !== "DRIVER") return fail("Acces reserve aux chauffeurs.", 403);
  if (user.kycStatus !== "APPROVED") {
    return fail("Votre verification KYC n'est pas encore approuvee.", 403);
  }

  const body = await readJson(req);
  const online = toBool(body.online);

  const updated = await db.user.update({
    where: { id: user.id },
    data: { driverOnline: online },
  });

  await audit(user.email, "DRIVER_ONLINE", user.id, online ? "online" : "offline", req);
  return ok({ online: updated.driverOnline });
}
