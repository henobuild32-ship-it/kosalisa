// Kosalisa - Grille tarifaire VTC et estimation de prix (Kinshasa, RDC)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { getSettings, type KosalisaSettings, DEFAULT_SETTINGS } from "@/lib/settings";
import { distanceKmBetween, findKinshasa, isKinshasaCoord } from "@/lib/kinshasa";

export interface Poi {
  label: string;
  commune: string;
  lat: number;
  lng: number;
}

/** Point geographique simple (depart ou destination). */
export interface GeoCoords {
  lat: number;
  lng: number;
}

/** Points d'interet de Kinshasa (coordonnees approximatives pour estimation) */
export const KINSHASA_POIS: Poi[] = [
  { label: "Place du 30 Juin (Gombe)", commune: "Gombe", lat: -4.3032, lng: 15.2969 },
  { label: "Gare de Limete", commune: "Limete", lat: -4.3755, lng: 15.3463 },
  { label: "Aeroport International de N'djili", commune: "N'djili", lat: -4.3858, lng: 15.4445 },
  { label: "Marche Central", commune: "Kinshasa", lat: -4.3103, lng: 15.3125 },
  { label: "Universite de Kinshasa (Lemba)", commune: "Lemba", lat: -4.4158, lng: 15.3125 },
  { label: "Matonge", commune: "Kalamu", lat: -4.3350, lng: 15.3060 },
  { label: "Victoire (Kasa-Vubu)", commune: "Kasa-Vubu", lat: -4.3402, lng: 15.3118 },
  { label: "Kintambo", commune: "Kintambo", lat: -4.327, lng: 15.267 },
  { label: "Ma Campagne (Ngaliema)", commune: "Ngaliema", lat: -4.33, lng: 15.245 },
  { label: "Bandalungwa", commune: "Bandalungwa", lat: -4.352, lng: 15.283 },
  { label: "Kingasani", commune: "Kimbanseke", lat: -4.4076, lng: 15.4034 },
  { label: "Masina (7eme Rue)", commune: "Masina", lat: -4.3900, lng: 15.4200 },
  { label: "Binza (Pigeon)", commune: "Ngaliema", lat: -4.3943, lng: 15.2658 },
  { label: "Saint-Joseph (Limete)", commune: "Limete", lat: -4.3500, lng: 15.3250 },
  { label: "Selembao", commune: "Selembao", lat: -4.395, lng: 15.296 },
  { label: "Kinkole", commune: "Nsele", lat: -4.3281, lng: 15.5158 },
  { label: "Bumbu", commune: "Bumbu", lat: -4.415, lng: 15.295 },
  { label: "Ndjili (Brasilia)", commune: "N'djili", lat: -4.3880, lng: 15.4100 },
];

/** Distance routiere approximee : vol d'oiseau x facteur route 1.35, minimum 2 km. */
function roadDistanceKm(a: GeoCoords, b: GeoCoords): number {
  return Math.max(2, Math.round(distanceKmBetween(a, b) * 1.35 * 10) / 10);
}

/**
 * Coordonnees d'un cote du trajet : coordonnees fournies valides d'abord,
 * sinon POI historique par libelle, sinon gazetteer Kinshasa.
 */
function resolveSideCoords(label: string, coords?: GeoCoords | null): GeoCoords | null {
  if (coords && isKinshasaCoord(coords.lat, coords.lng)) return coords;
  const poi = KINSHASA_POIS.find((p) => p.label === label);
  if (poi) return { lat: poi.lat, lng: poi.lng };
  const place = findKinshasa(label);
  if (place) return { lat: place.lat, lng: place.lng };
  return null;
}

/** Distance routiere estimee entre un depart et une destination (labels et/ou coordonnees). */
export function estimateDistance(
  pickupLabel: string,
  destLabel: string,
  pickupCoords?: GeoCoords | null,
  destCoords?: GeoCoords | null
): number {
  const a = resolveSideCoords(pickupLabel, pickupCoords);
  const b = resolveSideCoords(destLabel, destCoords);
  if (!a || !b) return 8;
  return roadDistanceKm(a, b);
}

export type VehicleType = "STANDARD" | "CONFORT" | "VAN";

export interface FareBreakdown {
  vehicleType: VehicleType;
  distanceKm: number;
  base: number;
  perKm: number;
  distanceCost: number;
  commission: number;
  total: number;
}

export async function computeFares(distanceKm: number): Promise<FareBreakdown[]> {
  const settings = await getSettings();
  const types: VehicleType[] = ["STANDARD", "CONFORT", "VAN"];
  return types.map((vehicleType) => {
    const t = settings.ride[vehicleType];
    const distanceCost = Math.round(distanceKm * t.perKm);
    const subtotal = t.base + distanceCost;
    const commission = Math.round((subtotal * settings.commissionPct) / 100);
    return {
      vehicleType,
      distanceKm,
      base: t.base,
      perKm: t.perKm,
      distanceCost,
      commission,
      total: subtotal + commission,
    };
  });
}

export async function estimateFare(
  pickup: string,
  dest: string,
  pickupCoords?: GeoCoords | null,
  destCoords?: GeoCoords | null
): Promise<{ distanceKm: number; fares: FareBreakdown[] }> {
  const distanceKm = estimateDistance(pickup, dest, pickupCoords, destCoords);
  return { distanceKm, fares: await computeFares(distanceKm) };
}

export const DEFAULT_RIDE_SETTINGS = DEFAULT_SETTINGS.ride;
