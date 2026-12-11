export const dynamic = "force-dynamic";
// Kosalisa - Transition de statut d'une course (passager ou chauffeur)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { readJson } from "@/app/api/_utils/serialize";
import { notify } from "@/lib/notify";
import { mapRideDTO } from "@/lib/ride-mapper";

const RIDE_INCLUDE = {
  passenger: { select: { name: true } },
  driver: { select: { name: true, phone: true, driverRating: true, username: true } },
};

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  const ride = await db.ride.findUnique({ where: { id }, include: RIDE_INCLUDE });
  if (!ride) return fail("Course introuvable.", 404);

  const next = sanitize(body.status, 30);
  const current = ride.status;
  const isPassenger = ride.passengerId === user.id;
  const isAssignedDriver = ride.driverId === user.id;

  if (!isPassenger && !isAssignedDriver && next !== "ACCEPTED") {
    return fail("Acces refuse.", 403);
  }

  let data: { status: string; driverId?: string } | null = null;

  if (isPassenger) {
    // Le passager peut uniquement annuler avant l'embarquement
    if (next === "CANCELLED" && ["SEARCHING", "SCHEDULED", "ACCEPTED"].includes(current)) {
      data = { status: "CANCELLED" };
    } else {
      return fail("Annulation impossible a ce stade de la course.", 409);
    }
  } else if (next === "ACCEPTED") {
    // Un chauffeur revendique une course en recherche
    if (user.role !== "DRIVER") return fail("Seul un chauffeur peut accepter une course.", 403);
    if (user.kycStatus !== "APPROVED" || !user.driverOnline) return fail("Votre compte chauffeur doit être validé par l'administration et en ligne pour accepter une course.", 403);
    if (!(["SEARCHING", "SCHEDULED"].includes(current))) return fail("Cette course n'est plus disponible.", 409);
    data = { status: "ACCEPTED", driverId: user.id };
  } else if (isAssignedDriver) {
    if (next === "ARRIVED" && current === "ACCEPTED") {
      if (ride.scheduledFor && (Date.now() < ride.scheduledFor.getTime() - 15 * 60_000 || Date.now() > ride.scheduledFor.getTime() + 30 * 60_000)) {
        return fail("L'arrivée est autorisée à partir de 15 minutes avant l'heure réservée et jusqu'à 30 minutes après.", 409);
      }
      data = { status: "ARRIVED" };
    }
    else if (next === "IN_PROGRESS" && current === "ARRIVED") data = { status: "IN_PROGRESS" };
    else if (next === "COMPLETED" && current === "IN_PROGRESS") data = { status: "COMPLETED" };
    else if (
      next === "CANCELLED" &&
      ["ACCEPTED", "ARRIVED", "IN_PROGRESS"].includes(current)
    ) {
      data = { status: "CANCELLED" };
    } else {
      return fail("Transition de statut non autorisee.", 409);
    }
  } else {
    return fail("Acces refuse.", 403);
  }

  if (!data) return fail("Transition de statut non autorisee.", 409);

  if (data.driverId) {
    const claimed = await db.ride.updateMany({ where: { id, status: current, driverId: null }, data: { status: data.status, driverId: data.driverId } });
    if (!claimed.count) return fail("Cette demande vient d'être acceptée par un autre chauffeur.", 409);
  } else {
    await db.ride.update({ where: { id }, data: { status: data.status } });
  }
  const updated = await db.ride.findUniqueOrThrow({
    where: { id },
    include: RIDE_INCLUDE,
  });

  if (data.status === "COMPLETED" && updated.driverId) {
    const settings = await getSettings();
    const gain = Math.round(updated.price * (1 - settings.commissionPct / 100));
    await db.user.update({
      where: { id: updated.driverId },
      data: { walletBalance: { increment: gain } },
    });
    // Matrice Client : course terminee, recu disponible (deep link Activites)
    await notify({
      userId: updated.passengerId,
      title: "Course terminée",
      body: "Votre course est terminée. Merci d'avoir voyagé avec Kosalisa.",
      type: "RIDE",
      priority: "normal",
      link: "activities",
      refId: updated.id,
      groupKey: `ride:${updated.id}`,
      actionLabel: "Voir la course",
    });
    // Matrice Chauffeur : gain credite (paiement)
    await notify({
      userId: updated.driverId,
      title: "Course terminée — gain crédité",
      body: `${gain} FC crédités sur votre portefeuille Kosalisa.`,
      type: "PAYMENT",
      priority: "normal",
      link: "profile",
      refId: updated.id,
      groupKey: `wallet:${updated.driverId}`,
      actionLabel: "Voir le portefeuille",
    });
    await audit(user.email, "RIDE_COMPLETED", updated.id, undefined, req);
  } else if (data.status === "ACCEPTED" && updated.driverId) {
    // Matrice Client : chauffeur trouve (haute priorite, canal in-app + push)
    const driverName = updated.driver?.name || "Votre chauffeur";
    await notify({
      userId: updated.passengerId,
      title: "Chauffeur en route",
      body: `${driverName} a accepté votre course et arrive vers votre point de départ.`,
      type: "RIDE",
      priority: "high",
      link: "activities",
      refId: updated.id,
      groupKey: `ride:${updated.id}`,
      actionLabel: "Suivre la course",
    });
    await audit(user.email, "RIDE_ACCEPTED", updated.id, undefined, req);
  } else if (data.status === "ARRIVED" && updated.driverId) {
    // Matrice Client : chauffeur arrive (haute priorite)
    await notify({
      userId: updated.passengerId,
      title: "Chauffeur arrivé",
      body: "Votre chauffeur est arrivé au point de départ. Embarquez pour démarrer la course.",
      type: "RIDE",
      priority: "high",
      link: "activities",
      refId: updated.id,
      groupKey: `ride:${updated.id}`,
    });
    await audit(user.email, "RIDE_ARRIVED", updated.id, undefined, req);
  } else if (data.status === "CANCELLED") {
    // Annulation : notifier la partie adverse — high pour reprise immediate.
    const otherId = isPassenger ? updated.driverId : updated.passengerId;
    if (otherId) {
      await notify({
        userId: otherId,
        title: isPassenger ? "Course annulée par le client" : "Course annulée par le chauffeur",
        body: isPassenger
          ? "Le client a annulé la course. Vous pouvez retourner en ligne."
          : "Votre chauffeur a annulé la course. Relancez une demande, le prix reste affiché.",
        type: "ALERT",
        priority: "high",
        link: "activities",
        refId: updated.id,
        groupKey: `ride:${updated.id}`,
      });
    }
    await audit(user.email, "RIDE_CANCELLED", updated.id, data.status, req);
  } else {
    await audit(user.email, "RIDE_UPDATE", updated.id, data.status, req);
  }

  return ok({ ride: mapRideDTO(updated, user.id) });
}
