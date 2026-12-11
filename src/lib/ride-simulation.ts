// Kosalisa - Auto-simulation du chauffeur de demonstration (mode demo)
// (c) HenoBuild Entreprise - Tous droits reserves.
//
// En environnement de demonstration sans flotte reelle : assignation automatique
// d'un chauffeur de demonstration apres 4 s, puis avancee automatique des etapes
// de la course (acceptee -> arrivee -> en cours -> terminee).
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { audit } from "@/lib/api";
import { notify } from "@/lib/notify";

export const RIDE_INCLUDE = {
  passenger: { select: { name: true } },
  driver: { select: { name: true, phone: true, driverRating: true, username: true } },
};

export type RideWithUsers = Prisma.RideGetPayload<{ include: typeof RIDE_INCLUDE }>;

export const DEMO_DRIVER_USERNAME = "demo.chauffeur";

export async function runDemoRideSimulation(rideId: string): Promise<RideWithUsers | null> {
  let ride: RideWithUsers | null = await db.ride.findUnique({
    where: { id: rideId },
    include: RIDE_INCLUDE,
  });
  if (!ride) return null;

  // 1. Assignation automatique du chauffeur de demo apres 4 s de recherche
  if (ride.status === "SEARCHING" && Date.now() - ride.createdAt.getTime() > 4000 && !ride.driverId) {
    const demo = await db.user.findFirst({
      where: { username: DEMO_DRIVER_USERNAME, role: "DRIVER", kycStatus: "APPROVED", status: "ACTIVE" },
    });
    if (demo) {
      ride = await db.ride.update({
        where: { id: ride.id },
        data: { driverId: demo.id, status: "ACCEPTED", updatedAt: new Date() },
        include: RIDE_INCLUDE,
      });
      await audit(ride.driver?.username || DEMO_DRIVER_USERNAME, "RIDE_DEMO_ACCEPTED", ride.id);
    }
    // Sans chauffeur de demo disponible, la course reste SEARCHING
  }

  // 2. Avancee automatique du chauffeur de demonstration
  if (ride.driverId && ride.driver?.username === DEMO_DRIVER_USERNAME) {
    const settings = await getSettings();
    const factor = 1 - settings.commissionPct / 100;

    for (let guard = 0; guard < 3; guard++) {
      const ageMs = Date.now() - ride.updatedAt.getTime();
      const status = ride.status;

      if (status === "ACCEPTED" && ageMs > 12000) {
        ride = await db.ride.update({
          where: { id: ride.id },
          data: { status: "ARRIVED", updatedAt: new Date() },
          include: RIDE_INCLUDE,
        });
      } else if (status === "ARRIVED" && ageMs > 10000) {
        ride = await db.ride.update({
          where: { id: ride.id },
          data: { status: "IN_PROGRESS", updatedAt: new Date() },
          include: RIDE_INCLUDE,
        });
      } else if (status === "IN_PROGRESS" && ageMs > 25000) {
        const driverId = ride.driverId;
        if (!driverId) break;
        const gain = Math.round(ride.price * factor);
        await db.user.update({
          where: { id: driverId },
          data: { walletBalance: { increment: gain } },
        });
        ride = await db.ride.update({
          where: { id: ride.id },
          data: { status: "COMPLETED", updatedAt: new Date() },
          include: RIDE_INCLUDE,
        });
        // Meme matrice que la transition manuelle : deep link + priorite.
        await notify({
          userId: ride.passengerId,
          title: "Course terminée",
          body: "Votre course est terminée. Merci d'avoir voyagé avec Kosalisa.",
          type: "RIDE",
          priority: "normal",
          link: "activities",
          refId: ride.id,
          groupKey: `ride:${ride.id}`,
          actionLabel: "Voir la course",
        });
        await notify({
          userId: driverId,
          title: "Course terminée — gain crédité",
          body: `${gain} FC crédités sur votre portefeuille Kosalisa.`,
          type: "PAYMENT",
          priority: "normal",
          link: "profile",
          refId: ride.id,
          groupKey: `wallet:${driverId}`,
          actionLabel: "Voir le portefeuille",
        });
        await audit(ride.driver?.username || DEMO_DRIVER_USERNAME, "RIDE_COMPLETED", ride.id);
      } else {
        break;
      }
    }
  }

  return ride;
}
