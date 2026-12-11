export const dynamic = "force-dynamic";
// Kosalisa - Courses du passager : course active et historique
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, requireUser } from "@/lib/api";
import { mapRideDTO } from "@/lib/ride-mapper";
import { runDemoRideSimulation, type RideWithUsers } from "@/lib/ride-simulation";

const RIDE_INCLUDE = {
  passenger: { select: { name: true } },
  driver: { select: { name: true, phone: true, driverRating: true, username: true } },
};

export async function GET(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;

  // ?history=1 : historique complet demande par la vue "Mes activites" (30 dernieres courses)
  const wantHistory = req.nextUrl.searchParams.get("history") === "1";

  const [activeRaw, history] = await Promise.all([
    db.ride.findFirst({
      where: {
        passengerId: user.id,
        status: { in: ["SEARCHING", "SCHEDULED", "ACCEPTED", "ARRIVED", "IN_PROGRESS"] },
      },
      orderBy: { createdAt: "desc" },
      include: RIDE_INCLUDE,
    }),
    db.ride.findMany({
      where: { passengerId: user.id, status: { in: ["COMPLETED", "CANCELLED"] } },
      orderBy: { createdAt: "desc" },
      take: wantHistory ? 30 : 20,
      include: RIDE_INCLUDE,
    }),
  ]);

  // Auto-simulation du mode demonstration sur la course active
  let active: RideWithUsers | null = activeRaw;
  if (active) {
    active = await runDemoRideSimulation(active.id);
  }

  return ok({
    active: active ? mapRideDTO(active, user.id) : null,
    history: history.map((r) => mapRideDTO(r, user.id)),
  });
}
