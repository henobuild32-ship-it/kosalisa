export const dynamic = "force-dynamic";
// Kosalisa - Detail d'une course + auto-simulation du chauffeur de demonstration
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser } from "@/lib/api";
import { mapRideDTO } from "@/lib/ride-mapper";
import { runDemoRideSimulation, type RideWithUsers } from "@/lib/ride-simulation";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { user, res } = await requireUser(req);
  if (res) return res;

  const existing = await db.ride.findUnique({ where: { id }, select: { passengerId: true, driverId: true } });
  if (!existing) return fail("Course introuvable.", 404);
  if (existing.passengerId !== user.id && existing.driverId !== user.id) {
    return fail("Acces refuse.", 403);
  }

  const ride: RideWithUsers | null = await runDemoRideSimulation(id);
  if (!ride) return fail("Course introuvable.", 404);

  return ok({ ride: mapRideDTO(ride, user.id) });
}
