export const dynamic = "force-dynamic";
// Kosalisa - Transition de statut d'une location (client ou proprietaire)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { readJson, toRentalDTO } from "@/app/api/_utils/serialize";

const STATUS_FR: Record<string, string> = {
  CONFIRMED: "confirmee",
  CANCELLED: "annulee",
  ACTIVE: "en cours",
  COMPLETED: "terminee",
};

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  const rental = await db.rental.findUnique({
    where: { id },
    include: {
      car: { select: { title: true, imageUrl: true, brand: true, model: true, year: true } },
      client: { select: { name: true } },
    },
  });
  if (!rental) return fail("Location introuvable.", 404);

  const isClient = rental.clientId === user.id;
  const isOwner = rental.ownerId === user.id;
  if (!isClient && !isOwner) return fail("Acces refuse.", 403);

  const next = sanitize(body.status, 30);
  if (!["CONFIRMED", "CANCELLED", "ACTIVE", "COMPLETED"].includes(next)) {
    return fail("Statut invalide.", 400);
  }

  const current = rental.status;
  let allowed = false;
  if (isOwner) {
    if (next === "CONFIRMED" && current === "PENDING") allowed = true;
    if (next === "ACTIVE" && current === "CONFIRMED") allowed = true;
    if (next === "COMPLETED" && current === "ACTIVE") allowed = true;
    if (next === "CANCELLED" && ["PENDING", "CONFIRMED", "ACTIVE"].includes(current)) allowed = true;
  } else if (isClient) {
    // Annulation gratuite par le client avant le debut de la location
    if (next === "CANCELLED" && ["PENDING", "CONFIRMED"].includes(current)) allowed = true;
  }
  if (!allowed) return fail("Transition de statut non autorisee.", 409);

  const updated = await db.rental.update({
    where: { id },
    data: { status: next },
    include: {
      car: { select: { title: true, imageUrl: true, brand: true, model: true, year: true } },
      client: { select: { name: true } },
    },
  });

  const labelFr = STATUS_FR[next] ?? next;
  // Le vehicule reste AVAILABLE : aucune modification de son statut a l'annulation
  await db.notification.create({
    data: {
      userId: rental.clientId,
      title: "Location mise a jour",
      body: `Votre location de "${rental.car.title}" a ete ${labelFr}.`,
      type: "RENTAL",
    },
  });
  await db.notification.create({
    data: {
      userId: rental.ownerId,
      title: "Location mise a jour",
      body: `La location de "${rental.car.title}" a ete ${labelFr}.`,
      type: "RENTAL",
    },
  });

  await audit(user.email, "RENTAL_UPDATE", rental.id, next, req);
  return ok({ rental: toRentalDTO(updated) });
}
