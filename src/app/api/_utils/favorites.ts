// Kosalisa - Logique partagee des favoris (toggle + liste)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { db } from "@/lib/db";
import { fetchSellerRatings, toCarDTO } from "@/app/api/_utils/serialize";
import type { CarDTO } from "@/types";

export type ToggleResult = "missing" | "added" | "removed";

/** Bascule un favori pour un utilisateur. Retourne "missing" si la voiture n'existe pas. */
export async function toggleFavorite(userId: string, carId: string): Promise<ToggleResult> {
  const car = await db.car.findUnique({ where: { id: carId }, select: { id: true } });
  if (!car) return "missing";
  const existing = await db.favorite.findUnique({
    where: { userId_carId: { userId, carId } },
    select: { id: true },
  });
  if (existing) {
    await db.favorite.delete({ where: { id: existing.id } });
    return "removed";
  }
  await db.favorite.create({ data: { userId, carId } });
  return "added";
}

/** Favoris d'un utilisateur : tous les carIds + DTO des voitures disponibles. */
export async function getFavoriteData(userId: string): Promise<{ carIds: string[]; cars: CarDTO[] }> {
  const favorites = await db.favorite.findMany({
    where: { userId },
    include: { car: { include: { seller: { select: { name: true } } } } },
    orderBy: { createdAt: "desc" },
  });
  const carIds = favorites.map((f) => f.carId);
  const ratings = await fetchSellerRatings(favorites.map((f) => f.car.sellerId));
  const cars = favorites
    .filter((f) => f.car.status === "AVAILABLE")
    .map((f) => toCarDTO(f.car, ratings.get(f.car.sellerId)));
  return { carIds, cars };
}
