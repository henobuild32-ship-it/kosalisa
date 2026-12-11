export const dynamic = "force-dynamic";
// Kosalisa - Tableau de bord chauffeur (gains, courses, demandes)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { mapRideDTO, type RideRecordWithUsers } from "@/lib/ride-mapper";
import type { DriverStatsDTO, RideDTO } from "@/types";

const RIDE_INCLUDE = {
  passenger: { select: { name: true, phone: true } },
  driver: { select: { name: true, phone: true, driverRating: true, username: true } },
};

/** Course chargee pour le tableau de bord chauffeur : passager avec telephone. */
interface DriverRideRecord extends RideRecordWithUsers {
  passenger?: { name: string | null; phone: string | null } | null;
}

/**
 * DTO course vu par le chauffeur : le telephone du passager est expose
 * (appel direct et messagerie) en plus de l'identifiant passager du DTO de base.
 */
function toRideDTO(ride: DriverRideRecord, viewerId: string): RideDTO {
  const base = mapRideDTO(ride, viewerId);
  return { ...base, passengerPhone: ride.passenger?.phone ?? null };
}

export async function GET(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  if (user.role !== "DRIVER") return fail("Acces reserve aux chauffeurs.", 403);

  const settings = await getSettings();
  const factor = 1 - settings.commissionPct / 100;

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);

  const [totalRides, completedRides, weekCompleted, currentRide, pendingRideRow] =
    await Promise.all([
      db.ride.count({ where: { driverId: user.id } }),
      db.ride.count({ where: { driverId: user.id, status: "COMPLETED" } }),
      db.ride.findMany({
        where: { driverId: user.id, status: "COMPLETED", updatedAt: { gte: weekAgo } },
        select: { price: true, updatedAt: true },
      }),
      db.ride.findFirst({
        where: {
          driverId: user.id,
          status: { in: ["ACCEPTED", "ARRIVED", "IN_PROGRESS"] },
        },
        orderBy: { updatedAt: "desc" },
        include: RIDE_INCLUDE,
      }),
      user.driverOnline && user.kycStatus === "APPROVED"
        ? (async () => {
            const immediate = await db.ride.findFirst({ where: { status: "SEARCHING" }, orderBy: { createdAt: "desc" }, include: RIDE_INCLUDE });
            if (immediate) return immediate;
            return db.ride.findFirst({ where: { status: "SCHEDULED" }, orderBy: { scheduledFor: "asc" }, include: RIDE_INCLUDE });
          })()
        : Promise.resolve(null),
    ]);

  const todayEarnings = weekCompleted
    .filter((r) => r.updatedAt >= startOfDay)
    .reduce((sum, r) => sum + Math.round(r.price * factor), 0);
  const weekEarnings = weekCompleted.reduce(
    (sum, r) => sum + Math.round(r.price * factor),
    0
  );

  const stats: DriverStatsDTO = {
    online: user.driverOnline,
    kycStatus: user.kycStatus,
    rating: user.driverRating,
    walletBalance: user.walletBalance,
    totalRides,
    completedRides,
    todayEarnings,
    weekEarnings,
    currentRide: currentRide ? toRideDTO(currentRide, user.id) : null,
    pendingRide: pendingRideRow ? toRideDTO(pendingRideRow, user.id) : null,
  };

  return ok(stats);
}
