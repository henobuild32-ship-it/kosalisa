export const dynamic = "force-dynamic";
// Kosalisa - Demande de course VTC
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { KINSHASA_POIS, computeFares, estimateDistance, type GeoCoords } from "@/lib/pricing";
import { findKinshasa, isKinshasaCoord } from "@/lib/kinshasa";
import { readJson, toNum } from "@/app/api/_utils/serialize";
import { notifyMany } from "@/lib/notify";
import { mapRideDTO } from "@/lib/ride-mapper";

const VEHICLE_TYPES = ["STANDARD", "CONFORT", "VAN"];
const PAYMENT_METHODS = ["CASH", "MOBILE_MONEY", "CARD"];
const RIDE_INCLUDE = {
  passenger: { select: { name: true } },
  driver: { select: { name: true, phone: true, driverRating: true, username: true } },
};

/** Coordonnees valides uniquement si lat+lng finis et dans la zone de Kinshasa. */
function coordsFromBody(lat: number | null, lng: number | null): GeoCoords | null {
  if (lat === null || lng === null) return null;
  if (!isKinshasaCoord(lat, lng)) return null;
  return { lat, lng };
}

/** Lieu valide : POI historique, gazetteer Kinshasa, ou coordonnees fournies. */
function isValidPlace(label: string, coords: GeoCoords | null): boolean {
  if (KINSHASA_POIS.some((p) => p.label === label)) return true;
  if (findKinshasa(label) !== null) return true;
  return coords !== null;
}

export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  let assignedRoles: unknown = [];
  try { assignedRoles = JSON.parse(user.roles || "[]"); } catch { assignedRoles = []; }
  if (user.role === "DRIVER" || (Array.isArray(assignedRoles) && assignedRoles.includes("DRIVER"))) return fail("Le compte chauffeur ne peut pas commander une course. Connectez-vous avec votre compte Client.", 403);
  const body = await readJson(req);

  const scheduledRaw = typeof body.scheduledFor === "string" ? body.scheduledFor : "";
  const scheduledFor = scheduledRaw ? new Date(scheduledRaw) : null;
  if (scheduledRaw && (!scheduledFor || Number.isNaN(scheduledFor.getTime()))) return fail("Date de réservation invalide.", 400);
  if (scheduledFor && (scheduledFor.getTime() < Date.now() + 30 * 60_000 || scheduledFor.getTime() > Date.now() + 30 * 24 * 60 * 60_000)) {
    return fail("Réservez entre 30 minutes et 30 jours à l'avance.", 400);
  }

  const pickupLabel = sanitize(body.pickupLabel, 200);
  const destLabel = sanitize(body.destLabel, 200);

  const pickupLat = toNum(body.pickupLat);
  const pickupLng = toNum(body.pickupLng);
  const destLat = toNum(body.destLat);
  const destLng = toNum(body.destLng);
  const pickupCoords = coordsFromBody(pickupLat, pickupLng);
  const destCoords = coordsFromBody(destLat, destLng);

  if (!isValidPlace(pickupLabel, pickupCoords) || !isValidPlace(destLabel, destCoords)) {
    return fail("Adresse introuvable a Kinshasa.", 400);
  }

  const vehicleType = typeof body.vehicleType === "string" ? body.vehicleType : "";
  if (!VEHICLE_TYPES.includes(vehicleType)) return fail("Type de vehicule invalide.", 400);

  const paymentMethod =
    typeof body.paymentMethod === "string" && PAYMENT_METHODS.includes(body.paymentMethod)
      ? body.paymentMethod
      : "";
  if (!paymentMethod) return fail("Mode de paiement invalide.", 400);

  const ongoing = await db.ride.findFirst({
    where: {
      passengerId: user.id,
      status: { in: ["SEARCHING", "SCHEDULED", "ACCEPTED", "ARRIVED", "IN_PROGRESS"] },
    },
    select: { id: true },
  });
  if (ongoing) return fail("Vous avez deja une course en cours.", 409);

  const distanceKm = estimateDistance(pickupLabel, destLabel, pickupCoords, destCoords);
  const fares = await computeFares(distanceKm);
  const fare = fares.find((f) => f.vehicleType === vehicleType);
  if (!fare) return fail("Type de vehicule invalide.", 400);

  const ride = await db.ride.create({
    data: {
      passengerId: user.id,
      pickupLabel,
      destLabel,
      distanceKm,
      vehicleType,
      price: fare.total,
      paymentMethod,
      status: scheduledFor ? "SCHEDULED" : "SEARCHING",
      scheduledFor,
    },
    include: RIDE_INCLUDE,
  });

  // Matrice Chauffeur : demande immédiate ou réservation notifiée
  // aux chauffeurs approuvés en ligne, avec sonnerie dédiée pour l'immédiat
  // cote client, compte a rebours affiche dans l'ecran plein de demande.
  const onlineDrivers = await db.user.findMany({
    where: { role: "DRIVER", driverOnline: true, status: "ACTIVE" },
    select: { id: true },
    take: 60,
  });
  await notifyMany(
    onlineDrivers.map((d) => ({
      userId: d.id,
      title: "Nouvelle demande de course",
      body: scheduledFor
        ? `${pickupLabel} → ${destLabel} · ${Math.round(fare.total).toLocaleString("fr-FR")} FC · le ${scheduledFor.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}.`
        : `${pickupLabel} → ${destLabel} · ${Math.round(fare.total).toLocaleString("fr-FR")} FC. Réponse dans les 45 secondes.`,
      type: "RIDE" as const,
      priority: scheduledFor ? "normal" as const : "high" as const,
      link: "ride" as const,
      refId: ride.id,
      groupKey: `rideReq:${ride.id}`,
      actionLabel: "Accepter",
      // L'immédiat reste ouvert 45 s pour le polling. Une réservation reste
      // visible jusqu'à 30 minutes après son heure prévue.
      expiresAt: scheduledFor ? new Date(scheduledFor.getTime() + 30 * 60_000) : new Date(Date.now() + 45_000),
    }))
  );

  await audit(user.email, "RIDE_REQUEST", ride.id, `${pickupLabel} -> ${destLabel}`, req);
  return ok({ ride: mapRideDTO(ride, user.id) });
}
