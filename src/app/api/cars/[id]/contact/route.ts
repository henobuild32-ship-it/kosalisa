export const dynamic = "force-dynamic";
// Kosalisa - Suivi des contacts vendeur : compteur + limitation de debit
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";

const CONTACT_LIMIT = 20; // contacts par annonce et par heure
const CONTACT_WINDOW_MS = 60 * 60 * 1000;

// POST : l'utilisateur contacte le vendeur d'une annonce (+1 au compteur)
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { user, res } = await requireUser(req);
  if (res) return res;

  const car = await db.car.findUnique({
    where: { id },
    select: { id: true, sellerId: true },
  });
  if (!car) return fail("Annonce introuvable.", 404);

  // Rate-limit leger : 20 contacts / heure / utilisateur et par annonce
  const rl = rateLimit(`contact:${user.id}:${car.id}`, CONTACT_LIMIT, CONTACT_WINDOW_MS);
  if (!rl.allowed) {
    return fail(
      "Nombre maximum de contacts atteint pour cette annonce. Reessayez plus tard.",
      429,
      { retryAfterSeconds: rl.retryAfterSeconds }
    );
  }

  await db.car.update({
    where: { id: car.id },
    data: { contactCount: { increment: 1 } },
  });

  return ok({ ok: true });
}
