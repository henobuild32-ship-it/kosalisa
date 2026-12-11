export const dynamic = "force-dynamic";
// Kosalisa - Forcage du statut d'une location par l'administration
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, audit, sanitize } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { readJson, toRentalDTO } from "@/app/api/_utils/serialize";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const { id } = await ctx.params;
  const body = await readJson(req);

  const status = sanitize(body.status, 30);
  if (!["CONFIRMED", "CANCELLED", "ACTIVE", "COMPLETED"].includes(status)) {
    return fail("Statut invalide.", 400);
  }

  const rental = await db.rental.findUnique({
    where: { id },
    include: {
      car: { select: { title: true, imageUrl: true, brand: true, model: true, year: true } },
      client: { select: { name: true } },
    },
  });
  if (!rental) return fail("Location introuvable.", 404);

  const updated = await db.rental.update({
    where: { id },
    data: { status },
    include: {
      car: { select: { title: true, imageUrl: true, brand: true, model: true, year: true } },
      client: { select: { name: true } },
    },
  });

  await audit("admin", "RENTAL_STATUS_ADMIN", rental.id, status, req);
  return ok({ rental: toRentalDTO(updated) });
}
