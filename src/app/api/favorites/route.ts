export const dynamic = "force-dynamic";
// Kosalisa - Favoris de l'utilisateur
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { readJson } from "@/app/api/_utils/serialize";
import { getFavoriteData, toggleFavorite } from "@/app/api/_utils/favorites";

export async function GET(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const { carIds, cars } = await getFavoriteData(user.id);
  return ok({ carIds, cars });
}

export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);
  const carId = sanitize(body.carId, 50);
  if (!carId) return fail("Vehicule introuvable.", 404);

  const result = await toggleFavorite(user.id, carId);
  if (result === "missing") return fail("Vehicule introuvable.", 404);

  await audit(user.email, "FAVORITE_TOGGLE", carId, result, req);
  return ok({ favorited: result === "added" });
}
