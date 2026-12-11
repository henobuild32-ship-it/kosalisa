export const dynamic = "force-dynamic";
// Kosalisa - Catalogue de vehicules (liste publique, creation vendeur)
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
  parseRoles,
} from "@/app/api/_utils/serialize";

const FUELS = ["ESSENCE", "DIESEL", "HYBRIDE", "ELECTRIQUE"];
const TRANSMISSIONS = ["MANUELLE", "AUTOMATIQUE"];

// GET public : recherche et filtres du catalogue
// Seules les annonces VALIDEES par la moderation (moderationStatus = APPROVED) sont publiques.
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const where: Prisma.CarWhereInput = { status: "AVAILABLE", moderationStatus: "APPROVED" };

  const q = sanitize(sp.get("q"), 100);
  if (q) {
    // SQLite : LIKE insensible a la casse (ASCII)
    where.OR = [
      { title: { contains: q } },
      { brand: { contains: q } },
      { model: { contains: q } },
    ];
  }

  const brand = sanitize(sp.get("brand"), 80);
  if (brand) where.brand = { contains: brand };
  const condition = sp.get("condition");
  if (condition === "NEW" || condition === "USED") where.condition = condition;
  const fuel = sp.get("fuel");
  if (fuel && FUELS.includes(fuel)) where.fuel = fuel;
  const transmission = sp.get("transmission");
  if (transmission && TRANSMISSIONS.includes(transmission)) where.transmission = transmission;
  const city = sanitize(sp.get("city"), 80);
  if (city) where.city = { contains: city };
  const commune = sanitize(sp.get("commune"), 80);
  if (commune) where.commune = { contains: commune };
  if (sp.get("forSale") === "true") where.forSale = true;
  if (sp.get("forRent") === "true") where.forRent = true;

  const minPrice = toNum(sp.get("minPrice"));
  const maxPrice = toNum(sp.get("maxPrice"));
  if (minPrice !== null || maxPrice !== null) {
    const priceFilter: Prisma.FloatNullableFilter = {};
    if (minPrice !== null) priceFilter.gte = minPrice;
    if (maxPrice !== null) priceFilter.lte = maxPrice;
    where.price = priceFilter;
  }

  const sort = sp.get("sort") ?? "recent";
  let orderBy: Prisma.CarOrderByWithRelationInput = { createdAt: "desc" };
  if (sort === "price_asc") orderBy = { price: "asc" };
  else if (sort === "price_desc") orderBy = { price: "desc" };

  const cars = await db.car.findMany({
    where,
    orderBy,
    take: 100,
    include: { seller: { select: { name: true } } },
  });
  const ratings = await fetchSellerRatings(cars.map((c) => c.sellerId));

  return ok({ cars: cars.map((c) => toCarDTO(c, ratings.get(c.sellerId))) });
}

// POST : publication d'une annonce (le client devient vendeur)
// Toute annonce entre en file de validation : elle n'apparait dans le
// catalogue qu'apres approbation par l'equipe Kosalisa (console admin).
export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  const title = sanitize(body.title, 150);
  const brand = sanitize(body.brand, 80);
  const model = sanitize(body.model, 80);
  const year = toNum(body.year);
  if (
    title.length < 2 ||
    brand.length < 1 ||
    model.length < 1 ||
    year === null ||
    year < 1990 ||
    year > 2026
  ) {
    return fail("Titre, marque, modele et annee (1990-2026) sont obligatoires.", 400);
  }

  const mileage = Math.max(0, Math.round(toNum(body.mileage) ?? 0));
  const price = toNum(body.price);
  const rentPricePerDay = toNum(body.rentPricePerDay);
  if (price === null && rentPricePerDay === null) {
    return fail("Indiquez un prix de vente ou un prix de location par jour.", 400);
  }
  const condition = body.condition === "NEW" ? "NEW" : "USED";
  const fuel = typeof body.fuel === "string" && FUELS.includes(body.fuel) ? body.fuel : "ESSENCE";
  const transmission =
    typeof body.transmission === "string" && TRANSMISSIONS.includes(body.transmission)
      ? body.transmission
      : "MANUELLE";
  const description = sanitize(body.description, 3000) || null;
  const city = sanitize(body.city, 80) || "Kinshasa";
  const commune = sanitize(body.commune, 80) || null;
  const imageUrl = sanitize(body.imageUrl, 500) || null;
  const forSale = price !== null ? (body.forSale === undefined ? true : toBool(body.forSale)) : false;
  const forRent = rentPricePerDay !== null ? toBool(body.forRent) : false;

  const docsInput =
    body.docs && typeof body.docs === "object" && !Array.isArray(body.docs)
      ? (body.docs as Record<string, unknown>)
      : {};
  const docs = JSON.stringify({
    carteGrise: docsInput.carteGrise === true,
    controleTechnique: docsInput.controleTechnique === true,
    historique: docsInput.historique === true,
  });

  // Un client qui publie devient automatiquement vendeur (roles cumulables)
  const currentRoles = parseRoles(user.roles, user.role);
  if (!currentRoles.includes("SELLER")) {
    const nextRoles = [...currentRoles.filter((r) => r !== "CLIENT"), "SELLER", "CLIENT"];
    await db.user.update({
      where: { id: user.id },
      data: { role: "SELLER", roles: JSON.stringify(nextRoles) },
    });
  }

  // Expiration automatique de l'annonce apres 30 jours (relance possible depuis l'espace vendeur)
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const car = await db.car.create({
    data: {
      sellerId: user.id,
      title,
      brand,
      model,
      year: Math.round(year),
      mileage,
      fuel,
      transmission,
      price: price !== null ? price : null,
      rentPricePerDay: rentPricePerDay !== null ? rentPricePerDay : null,
      condition,
      description,
      city,
      commune,
      imageUrl,
      images: imageUrl ? JSON.stringify([imageUrl]) : null,
      status: "AVAILABLE",
      moderationStatus: "PENDING",
      forSale,
      forRent,
      verified: false,
      docs,
      expiresAt,
    },
    include: { seller: { select: { name: true } } },
  });

  await audit(user.email, "CAR_SUBMIT", car.id, "file de validation", req);
  return ok({
    car: toCarDTO(car, undefined, true),
    message: "Annonce soumise. Elle sera publiee apres validation par l'equipe Kosalisa.",
  });
}
