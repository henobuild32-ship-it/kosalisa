export const dynamic = "force-dynamic";
// Kosalisa - Estimation de tarif VTC entre deux lieux de Kinshasa
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api";
import { KINSHASA_POIS, estimateFare, type GeoCoords } from "@/lib/pricing";
import { findKinshasa, isKinshasaCoord } from "@/lib/kinshasa";
import { toNum } from "@/app/api/_utils/serialize";

/** Coordonnees valides uniquement si lat+lng finis et dans la zone de Kinshasa. */
function coordsFromParams(lat: number | null, lng: number | null): GeoCoords | null {
  if (lat === null || lng === null) return null;
  if (!isKinshasaCoord(lat, lng)) return null;
  return { lat, lng };
}

/** Lieu valide : POI historique, gazetteer Kinshasa, ou coordonnees fournies. */
function isValidPlace(label: string, coords: GeoCoords | null): boolean {
  if (KINSHASA_POIS.some((p) => p.label === label)) return true;
  if (findKinshasa(label) !== null) return true;
  return coords !== null;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const pickup = (sp.get("pickup") ?? "").trim();
  const dest = (sp.get("dest") ?? "").trim();

  const plat = toNum(sp.get("plat"));
  const plng = toNum(sp.get("plng"));
  const dlat = toNum(sp.get("dlat"));
  const dlng = toNum(sp.get("dlng"));

  const pickupCoords = coordsFromParams(plat, plng);
  const destCoords = coordsFromParams(dlat, dlng);

  if (!isValidPlace(pickup, pickupCoords) || !isValidPlace(dest, destCoords)) {
    return fail("Adresse introuvable a Kinshasa.", 400);
  }

  const estimate = await estimateFare(pickup, dest, pickupCoords, destCoords);
  return ok({ distanceKm: estimate.distanceKm, fares: estimate.fares });
}
