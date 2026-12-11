export const dynamic = "force-dynamic";
// Kosalisa - Detail vehicule (public) et gestion par le proprietaire
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import {
  readJson,
  toBool,
  toNum,
  toCarDTO,
  fetchSellerRatings,
} from "@/app/api/_utils/serialize";

const FUELS = ["ESSENCE", "DIESEL", "HYBRIDE", "ELECTRIQUE"];
const TRANSMISSIONS = ["MANUELLE", "AUTOMATIQUE"];

// GET public : fiche complete avec vendeur et note moyenne.
// Chaque consultation incremente le compteur de vues, sauf ?stats=1
// (consultations techniques sans impact statistique).
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let car = await db.car.findUnique({
    where: { id },
    include: { seller: { select: { name: true } } },
  });
  if (!car) return fail("Vehicule introuvable.", 404);
  if (req.nextUrl.searchParams.get("stats") !== "1") {
    car = await db.car.update({
      where: { id },
      data: { views: { increment: 1 } },
      include: { seller: { select: { name: true } } },
    });
  }
  const ratings = await fetchSellerRatings([car.sellerId]);
  return ok({ car: toCarDTO(car, ratings.get(car.sellerId)) });
}

// PATCH : mise a jour par le proprietaire uniquement
// Regles de moderation :
//  - toute modification de contenu renvoie l'annonce en file de validation (PENDING) ;
//  - une annonce PENDING ou REJECTED reste hors catalogue jusqu'a approbation ;
//  - le vendeur peut marquer sa vente comme conclue (SOLD) si elle est validee.
const CONTENT_FIELDS = new Set([
  "title", "brand", "model", "year", "mileage", "fuel", "transmission",
  "price", "rentPricePerDay", "condition", "description", "city", "commune",
  "imageUrl", "forSale", "forRent", "docs",
]);

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { user, res } = await requireUser(req);
  if (res) return res;

  const car = await db.car.findUnique({ where: { id } });
  if (!car) return fail("Vehicule introuvable.", 404);
  if (car.sellerId !== user.id) {
    return fail("Vous n'etes pas autorise a modifier cette annonce.", 403);
  }

  const body = await readJson(req);
  const data: Prisma.CarUncheckedUpdateInput = {};

  if (body.title !== undefined) {
    const v = sanitize(body.title, 150);
    if (v.length < 2) return fail("Titre invalide.", 400);
    data.title = v;
  }
  if (body.brand !== undefined) {
    const v = sanitize(body.brand, 80);
    if (!v) return fail("Marque invalide.", 400);
    data.brand = v;
  }
  if (body.model !== undefined) {
    const v = sanitize(body.model, 80);
    if (!v) return fail("Modele invalide.", 400);
    data.model = v;
  }
  if (body.year !== undefined) {
    const y = toNum(body.year);
    if (y === null || y < 1990 || y > 2026) return fail("Annee invalide (1990-2026).", 400);
    data.year = Math.round(y);
  }
  if (body.mileage !== undefined) {
    const m = toNum(body.mileage);
    if (m === null || m < 0) return fail("Kilometrage invalide.", 400);
    data.mileage = Math.round(m);
  }
  if (body.fuel !== undefined) {
    if (typeof body.fuel !== "string" || !FUELS.includes(body.fuel)) {
      return fail("Type de carburant invalide.", 400);
    }
    data.fuel = body.fuel;
  }
  if (body.transmission !== undefined) {
    if (typeof body.transmission !== "string" || !TRANSMISSIONS.includes(body.transmission)) {
      return fail("Transmission invalide.", 400);
    }
    data.transmission = body.transmission;
  }
  if (body.price !== undefined) {
    if (body.price === null) data.price = null;
    else {
      const p = toNum(body.price);
      if (p === null || p < 0) return fail("Prix invalide.", 400);
      data.price = p;
    }
  }
  if (body.rentPricePerDay !== undefined) {
    if (body.rentPricePerDay === null) data.rentPricePerDay = null;
    else {
      const p = toNum(body.rentPricePerDay);
      if (p === null || p < 0) return fail("Prix de location invalide.", 400);
      data.rentPricePerDay = p;
    }
  }
  if (body.condition !== undefined) {
    if (body.condition !== "NEW" && body.condition !== "USED") {
      return fail("Etat du vehicule invalide.", 400);
    }
    data.condition = body.condition;
  }
  if (body.description !== undefined) data.description = sanitize(body.description, 3000) || null;
  if (body.city !== undefined) {
    const v = sanitize(body.city, 80);
    if (!v) return fail("Ville invalide.", 400);
    data.city = v;
  }
  if (body.commune !== undefined) data.commune = sanitize(body.commune, 80) || null;
  if (body.imageUrl !== undefined) data.imageUrl = sanitize(body.imageUrl, 500) || null;
  if (body.forSale !== undefined) data.forSale = toBool(body.forSale);
  if (body.forRent !== undefined) data.forRent = toBool(body.forRent);
  if (body.docs !== undefined && body.docs !== null && typeof body.docs === "object" && !Array.isArray(body.docs)) {
    const docsInput = body.docs as Record<string, unknown>;
    data.docs = JSON.stringify({
      carteGrise: docsInput.carteGrise === true,
      controleTechnique: docsInput.controleTechnique === true,
      historique: docsInput.historique === true,
    });
  }

  const hasContentEdit = Object.keys(body).some((k) => CONTENT_FIELDS.has(k));
  if (hasContentEdit) {
    // Retour en file de validation : l'equipe reverifie le contenu publie
    data.moderationStatus = "PENDING";
    data.moderationNote = null;
    data.reviewedAt = null;
    data.status = "AVAILABLE";
    data.verified = false;
  }

  // Statut d'affichage : controle par le vendeur, uniquement sur annonce validee
  if (body.status !== undefined) {
    if (body.status === "SOLD") {
      if (car.moderationStatus !== "APPROVED" && !hasContentEdit) {
        return fail("Validez d'abord votre annonce avec l'equipe Kosalisa.", 409);
      }
      data.status = "SOLD";
    } else if (body.status === "AVAILABLE" || body.status === "HIDDEN") {
      const base = hasContentEdit ? "PENDING" : car.moderationStatus;
      if (base !== "APPROVED") {
        return fail("Action possible uniquement apres validation de l'annonce.", 409);
      }
      data.status = body.status;
    } else {
      return fail("Statut d'annonce invalide.", 400);
    }
  }

  if (Object.keys(data).length === 0) return fail("Aucune modification fournie.", 400);

  const updated = await db.car.update({
    where: { id },
    data,
    include: { seller: { select: { name: true } } },
  });
  await audit(
    user.email,
    hasContentEdit ? "CAR_UPDATE_REVIEW" : "CAR_UPDATE",
    car.id,
    hasContentEdit ? "contenu modifie : renvoyee en validation" : undefined,
    req
  );
  return ok({ car: toCarDTO(updated, undefined, true) });
}

// DELETE : suppression par le proprietaire (interdite si activite en cours)
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { user, res } = await requireUser(req);
  if (res) return res;

  const car = await db.car.findUnique({ where: { id }, select: { id: true, sellerId: true } });
  if (!car) return fail("Vehicule introuvable.", 404);
  if (car.sellerId !== user.id) {
    return fail("Vous n'etes pas autorise a supprimer cette annonce.", 403);
  }

  const activeOrder = await db.order.findFirst({
    where: { carId: id, status: { notIn: ["CANCELLED"] } },
    select: { id: true },
  });
  const activeRental = await db.rental.findFirst({
    where: { carId: id, status: { in: ["PENDING", "CONFIRMED", "ACTIVE"] } },
    select: { id: true },
  });
  if (activeOrder || activeRental) {
    return fail("Impossible de supprimer : commandes ou locations actives.", 409);
  }

  try {
    await db.car.delete({ where: { id } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return fail("Impossible de supprimer : historique de commandes lie a ce vehicule.", 409);
    }
    return fail("Impossible de supprimer ce vehicule pour le moment.", 500);
  }

  await audit(user.email, "CAR_DELETE", car.id, undefined, req);
  return ok({ ok: true });
}
