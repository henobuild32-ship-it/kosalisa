export const dynamic = "force-dynamic";
// Kosalisa - Situation temps reel du dispatching (chauffeurs et courses actives)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { mapRideDTO } from "@/lib/ride-mapper";

const ACTIVE_RIDE_STATUSES = ["SEARCHING", "ACCEPTED", "ARRIVED", "IN_PROGRESS"];

const RIDE_INCLUDE = {
  passenger: { select: { name: true } },
  driver: { select: { name: true, phone: true, driverRating: true, username: true } },
};

export async function GET(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const [drivers, activeRides] = await Promise.all([
    db.user.findMany({
      where: { role: "DRIVER" },
      orderBy: [{ driverOnline: "desc" }, { name: "asc" }],
      take: 100,
      select: {
        id: true,
        name: true,
        phone: true,
        driverOnline: true,
        driverRating: true,
        kycStatus: true,
        walletBalance: true,
      },
    }),
    db.ride.findMany({
      where: { status: { in: ACTIVE_RIDE_STATUSES } },
      orderBy: { updatedAt: "desc" },
      take: 50,
      include: RIDE_INCLUDE,
    }),
  ]);

  // Course en cours par chauffeur : la plus recente parmi les courses actives
  const currentByDriver = new Map<string, { id: string; status: string; destLabel: string }>();
  for (const ride of activeRides) {
    if (ride.driverId && !currentByDriver.has(ride.driverId)) {
      currentByDriver.set(ride.driverId, {
        id: ride.id,
        status: ride.status,
        destLabel: ride.destLabel,
      });
    }
  }

  const driverList = drivers.map((d) => ({
    id: d.id,
    name: d.name,
    phone: d.phone,
    online: d.driverOnline,
    rating: d.driverRating,
    kycStatus: d.kycStatus,
    walletBalance: d.walletBalance,
    currentRideId: currentByDriver.get(d.id)?.id ?? null,
    currentRideStatus: currentByDriver.get(d.id)?.status ?? null,
    currentRideDest: currentByDriver.get(d.id)?.destLabel ?? null,
  }));

  return ok({ drivers: driverList, activeRides: activeRides.map((r) => mapRideDTO(r)) });
}
