export const dynamic = "force-dynamic";
// Kosalisa - Nouvelle demande de location avec contrat signe
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { readJson, toBool, toRentalDTO } from "@/app/api/_utils/serialize";

const DAY_MS = 24 * 3600 * 1000;

export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  const carId = sanitize(body.carId, 50);
  if (!carId) return fail("Vehicule introuvable.", 404);

  const car = await db.car.findUnique({ where: { id: carId } });
  if (!car) return fail("Vehicule introuvable.", 404);
  if (!car.forRent || car.status !== "AVAILABLE" || car.rentPricePerDay === null) {
    return fail("Ce vehicule n'est pas disponible a la location.", 409);
  }

  const start = new Date(typeof body.startDate === "string" ? body.startDate : "");
  const end = new Date(typeof body.endDate === "string" ? body.endDate : "");
  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return fail("Periode de location invalide.", 400);
  }
  if (start.getTime() < Date.now() - DAY_MS) {
    return fail("Periode de location invalide.", 400);
  }
  if (end.getTime() <= start.getTime()) {
    return fail("Periode de location invalide.", 400);
  }
  const days = Math.ceil((end.getTime() - start.getTime()) / DAY_MS);
  if (days < 1 || days > 30) {
    return fail("Periode de location invalide.", 400);
  }
  if (!toBool(body.acceptTerms)) {
    return fail("Vous devez accepter les conditions du contrat de location.", 400);
  }

  // Chevauchement avec des reservations en cours
  const overlap = await db.rental.findFirst({
    where: {
      carId,
      status: { in: ["PENDING", "CONFIRMED", "ACTIVE"] },
      endDate: { gte: start },
      startDate: { lte: end },
    },
    select: { id: true },
  });
  if (overlap) return fail("Vehicule deja reserve sur cette periode.", 409);

  const settings = await getSettings();
  const dailyPrice = car.rentPricePerDay;
  const totalAmount = days * dailyPrice;
  const deposit = Math.round((totalAmount * settings.depositPct) / 100);
  const signatureName = sanitize(body.signatureName, 100) || null;

  const rental = await db.rental.create({
    data: {
      carId,
      ownerId: car.sellerId,
      clientId: user.id,
      startDate: start,
      endDate: end,
      days,
      dailyPrice,
      totalAmount,
      deposit,
      status: "PENDING",
      contractSigned: true,
      signatureName,
    },
    include: {
      car: { select: { title: true, imageUrl: true, brand: true, model: true, year: true } },
      client: { select: { name: true } },
    },
  });

  await audit(user.email, "RENTAL_CREATE", rental.id, `${days} jour(s)`, req);
  await db.notification.create({
    data: {
      userId: car.sellerId,
      title: "Nouvelle demande de location",
      body: `${user.name || "Un client"} souhaite louer "${car.title}" du ${start.toLocaleDateString("fr-FR")} au ${end.toLocaleDateString("fr-FR")} (${days} jour(s)).`,
      type: "RENTAL",
    },
  });

  return ok({ rental: toRentalDTO(rental) });
}
