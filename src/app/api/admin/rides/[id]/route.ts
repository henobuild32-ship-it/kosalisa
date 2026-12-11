export const dynamic = "force-dynamic";
// Kosalisa - Intervention de supervision sur une course VTC
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, audit } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { readJson } from "@/app/api/_utils/serialize";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const { id } = await ctx.params;
  const body = await readJson(req);
  if (body.action !== "CANCEL") return fail("Action invalide (CANCEL).", 400);

  const ride = await db.ride.findUnique({ where: { id } });
  if (!ride) return fail("Course introuvable.", 404);
  if (ride.status === "COMPLETED" || ride.status === "CANCELLED") {
    return fail("Cette course est deja terminee ou annulee.", 400);
  }

  await db.ride.update({
    where: { id },
    data: { status: "CANCELLED" },
  });

  await db.notification.create({
    data: {
      userId: ride.passengerId,
      title: "Course annulee",
      body: "Course annulée par la supervision Kosalisa.",
      type: "RIDE",
    },
  });
  if (ride.driverId) {
    await db.notification.create({
      data: {
        userId: ride.driverId,
        title: "Course annulee",
        body: "Course annulée par la supervision Kosalisa.",
        type: "RIDE",
      },
    });
  }

  await audit(
    "admin",
    "RIDE_CANCEL_ADMIN",
    id,
    `passenger=${ride.passengerId};driver=${ride.driverId ?? "none"};previousStatus=${ride.status}`,
    req
  );

  return ok({ ok: true });
}
