export const dynamic = "force-dynamic";
// Kosalisa - Detail d'une location (participant uniquement)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser } from "@/lib/api";
import { toRentalDTO } from "@/app/api/_utils/serialize";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { user, res } = await requireUser(req);
  if (res) return res;

  const rental = await db.rental.findUnique({
    where: { id },
    include: {
      car: { select: { title: true, imageUrl: true, brand: true, model: true, year: true } },
      client: { select: { name: true } },
    },
  });
  if (!rental) return fail("Location introuvable.", 404);
  if (rental.clientId !== user.id && rental.ownerId !== user.id) {
    return fail("Acces refuse.", 403);
  }

  return ok({ rental: toRentalDTO(rental) });
}
