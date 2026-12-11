export const dynamic = "force-dynamic";
// Kosalisa - Alerte SOS : course en detresse
// (c) HenoBuild Entreprise - Tous droits reserves.
// Kosalisa(tm) est une marque deposee de HenoBuild Entreprise.
//
// Matrice Admin : "Litige ouvert / course en detresse (SOS)" — notification
// haute priorite a tous les administrateurs actifs, deep link Activites,
// jamais silencieuse (bypass des heures calmes cote client).
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit } from "@/lib/api";
import { notifyMany } from "@/lib/notify";
import { readJson } from "@/app/api/_utils/serialize";

export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  const rideId = typeof body.rideId === "string" ? body.rideId.slice(0, 60) : "";
  if (!rideId) return fail("Course introuvable.", 400);

  const ride = await db.ride.findUnique({
    where: { id: rideId },
    select: { id: true, passengerId: true, driverId: true, pickupLabel: true, destLabel: true },
  });
  if (!ride) return fail("Course introuvable.", 404);
  if (ride.passengerId !== user.id && ride.driverId !== user.id) {
    return fail("Acces refuse.", 403);
  }

  const admins = await db.user.findMany({
    where: { role: "ADMIN", status: "ACTIVE" },
    select: { id: true },
  });
  const who = user.name || user.email || "Un utilisateur";
  await notifyMany(
    admins.map((a) => ({
      userId: a.id,
      title: "SOS — course en détresse",
      body: `${who} a déclenché l'alerte SOS sur la course ${ride.pickupLabel} → ${ride.destLabel}. Contact immédiat requis.`,
      type: "ALERT" as const,
      priority: "high" as const,
      link: "activities" as const,
      refId: ride.id,
      groupKey: `sos:${ride.id}`,
      actionLabel: "Ouvrir la course",
    }))
  );

  // Accuse de reception au demandeur : il sait que le support est alerte.
  await notifyMany([
    {
      userId: user.id,
      title: "SOS transmis au support",
      body: "Votre alerte a été transmise au support Kosalisa et aux services d'urgence. Restez en sécurité, nous suivons la situation.",
      type: "ALERT",
      priority: "high",
      link: "activities",
      refId: ride.id,
      groupKey: `sos:${ride.id}`,
    },
  ]);

  await audit(user.email, "SOS_TRIGGERED", ride.id, ride.pickupLabel, req);
  return ok({ ok: true });
}
