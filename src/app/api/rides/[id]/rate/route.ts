export const dynamic = "force-dynamic";
// Kosalisa - Notation d'une course terminee (passager <-> chauffeur)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { readJson, toNum } from "@/app/api/_utils/serialize";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  const ride = await db.ride.findUnique({ where: { id } });
  if (!ride) return fail("Course introuvable.", 404);
  const isPassenger = ride.passengerId === user.id;
  const isDriver = ride.driverId === user.id;
  if (!isPassenger && !isDriver) return fail("Acces refuse.", 403);

  const rating = toNum(body.rating);
  if (rating === null || rating < 1 || rating > 5 || !Number.isInteger(rating)) {
    return fail("Note invalide (1 a 5).", 400);
  }
  const comment = sanitize(body.comment, 500) || null;

  if (isPassenger) {
    if (!ride.driverId) return fail("Aucun chauffeur a noter.", 400);
    if (ride.driverRating !== null) return fail("Vous avez deja note cette course.", 409);

    await db.review.create({
      data: {
        authorId: user.id,
        targetId: ride.driverId,
        context: "RIDE",
        contextId: ride.id,
        rating: Math.round(rating),
        comment,
      },
    });
    await db.ride.update({ where: { id: ride.id }, data: { driverRating: Math.round(rating) } });

    // Nouvelle moyenne du chauffeur
    const aggregate = await db.review.aggregate({
      where: { targetId: ride.driverId },
      _avg: { rating: true },
    });
    if (aggregate._avg.rating !== null) {
      await db.user.update({
        where: { id: ride.driverId },
        data: { driverRating: aggregate._avg.rating },
      });
    }
  } else {
    if (ride.passengerRating !== null) return fail("Vous avez deja note cette course.", 409);

    await db.review.create({
      data: {
        authorId: user.id,
        targetId: ride.passengerId,
        context: "RIDE",
        contextId: ride.id,
        rating: Math.round(rating),
        comment,
      },
    });
    await db.ride.update({
      where: { id: ride.id },
      data: { passengerRating: Math.round(rating) },
    });
  }

  await audit(user.email, "RIDE_RATE", ride.id, `rating=${Math.round(rating)}`, req);
  return ok({ ok: true });
}
