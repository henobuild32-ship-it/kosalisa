export const dynamic = "force-dynamic";
// Kosalisa - Supervision des courses VTC
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { mapRideDTO } from "@/lib/ride-mapper";

const RIDE_STATUSES = ["SEARCHING", "ACCEPTED", "ARRIVED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];

const RIDE_INCLUDE = {
  passenger: { select: { name: true } },
  driver: { select: { name: true, phone: true, driverRating: true, username: true } },
};

export async function GET(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const status = req.nextUrl.searchParams.get("status");
  const where =
    status && RIDE_STATUSES.includes(status) ? { status } : {};

  const rides = await db.ride.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 50,
    include: RIDE_INCLUDE,
  });

  return ok({ rides: rides.map((r) => mapRideDTO(r)) });
}
