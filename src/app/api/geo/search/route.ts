// Kosalisa - Recherche de lieux : gazetteer local + geocodage live OpenStreetMap
// (c) HenoBuild Entreprise - Tous droits reserves.
// Kosalisa(tm) est une marque deposee de HenoBuild Entreprise.
export const dynamic = "force-dynamic";
import { NextRequest } from "next/server";
import { ok } from "@/lib/api";
import {
  KIN_COMMUNES,
  isKinshasaCoord,
  nearestCommune,
  normalizeText,
  searchKinshasa,
  type KinPlace,
  type KinPlaceKind,
} from "@/lib/kinshasa";

/* ---------------- Constantes ---------------- */

const NOMINATIM_ENDPOINT = "https://nominatim.openstreetmap.org/search";
const NOMINATIM_HEADERS: Record<string, string> = {
  "User-Agent": "Kosalisa/1.0 (kosalisa.cd; HenoBuild Entreprise)",
  "Accept-Language": "fr",
};
const NOMINATIM_MIN_INTERVAL_MS = 1100;
const NOMINATIM_TIMEOUT_MS = 6000;
const NOMINATIM_LIMIT = 10;

const QUERY_MIN_LENGTH = 2;
const QUERY_MAX_LENGTH = 60;
const LOCAL_LIMIT = 12;
const MAX_RESULTS = 24;

const GEO_CACHE_TTL_MS = 30 * 60 * 1000;
const GEO_CACHE_MAX_ENTRIES = 200;

interface GeoCacheEntry {
  at: number;
  data: KinPlace[];
}

/** Cache memoire des reponses Nominatim (cle = requete normalisee). */
const GEO_CACHE = new Map<string, GeoCacheEntry>();

/* ---------------- Classification des lieux Nominatim ---------------- */

interface KindInfo {
  kind: KinPlaceKind;
  kindLabel: string;
}

const DEFAULT_KIND: KindInfo = { kind: "lieu", kindLabel: "Lieu" };

/** Table de correspondance category/type Nominatim -> kind/kindLabel Kosalisa. */
const KIND_BY_CATEGORY: Record<string, Record<string, KindInfo>> = {
  place: {
    suburb: { kind: "quartier", kindLabel: "Quartier" },
    quarter: { kind: "quartier", kindLabel: "Quartier" },
    neighbourhood: { kind: "quartier", kindLabel: "Quartier" },
    town: { kind: "lieu", kindLabel: "Localite" },
    village: { kind: "lieu", kindLabel: "Localite" },
    hamlet: { kind: "lieu", kindLabel: "Localite" },
    isolated_dwelling: { kind: "lieu", kindLabel: "Localite" },
    city: { kind: "commune", kindLabel: "Commune" },
    municipality: { kind: "commune", kindLabel: "Commune" },
  },
  amenity: {
    marketplace: { kind: "lieu", kindLabel: "Marche" },
    hospital: { kind: "lieu", kindLabel: "Hopital" },
    clinic: { kind: "lieu", kindLabel: "Clinique" },
    doctors: { kind: "lieu", kindLabel: "Clinique" },
    pharmacy: { kind: "lieu", kindLabel: "Pharmacie" },
    university: { kind: "lieu", kindLabel: "Universite" },
    college: { kind: "lieu", kindLabel: "Institut" },
    school: { kind: "lieu", kindLabel: "Ecole" },
    kindergarten: { kind: "lieu", kindLabel: "Ecole" },
    place_of_worship: { kind: "lieu", kindLabel: "Eglise" },
    police: { kind: "lieu", kindLabel: "Police" },
    fire_station: { kind: "lieu", kindLabel: "Pompiers" },
    townhall: { kind: "lieu", kindLabel: "Administration" },
    public_building: { kind: "lieu", kindLabel: "Administration" },
    bus_station: { kind: "lieu", kindLabel: "Gare routiere" },
    bank: { kind: "lieu", kindLabel: "Banque" },
    courthouse: { kind: "lieu", kindLabel: "Tribunal" },
    post_office: { kind: "lieu", kindLabel: "Poste" },
  },
  tourism: {
    hotel: { kind: "lieu", kindLabel: "Hotel" },
    museum: { kind: "lieu", kindLabel: "Musee" },
    attraction: { kind: "lieu", kindLabel: "Site" },
    artwork: { kind: "lieu", kindLabel: "Site" },
    viewpoint: { kind: "lieu", kindLabel: "Site" },
  },
  leisure: {
    stadium: { kind: "lieu", kindLabel: "Stade" },
    park: { kind: "lieu", kindLabel: "Parc" },
    garden: { kind: "lieu", kindLabel: "Parc" },
    sports_centre: { kind: "lieu", kindLabel: "Sport" },
  },
  aeroway: {
    aerodrome: { kind: "lieu", kindLabel: "Aeroport" },
  },
  railway: {
    station: { kind: "lieu", kindLabel: "Gare" },
    halt: { kind: "lieu", kindLabel: "Gare" },
  },
  shop: {
    // Tout type de commerce : libelle generique
    "*": { kind: "lieu", kindLabel: "Commerces" },
  },
};

/** Voies : trunk/primary/secondary = Avenue, le reste = Rue. */
const HIGHWAY_LABELS: Record<string, string> = {
  trunk: "Avenue",
  primary: "Avenue",
  secondary: "Avenue",
};

/** Classifie un lieu Nominatim (categorie + type) en kind/kindLabel Kosalisa. */
function classifyNominatimPlace(category: string, type: string): KindInfo {
  if (category === "highway") {
    return { kind: "avenue", kindLabel: HIGHWAY_LABELS[type] ?? "Rue" };
  }
  const byType = KIND_BY_CATEGORY[category];
  if (byType) {
    const exact = byType[type];
    if (exact) return exact;
    const wildcard = byType["*"];
    if (wildcard) return wildcard;
  }
  return DEFAULT_KIND;
}

/* ---------------- Communes de Kinshasa (extraction du display_name) ---------------- */

/** Cle stricte : minuscules sans accents. */
function communeKeyStrict(s: string): string {
  return normalizeText(s);
}

/** Cle souple : tirets et apostrophes egalement neutralises. */
function communeKeyLoose(s: string): string {
  return normalizeText(s)
    .replace(/-/g, " ")
    .replace(/['\u2019]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const COMMUNE_BY_KEY = new Map<string, string>();
for (const c of KIN_COMMUNES) {
  COMMUNE_BY_KEY.set(communeKeyStrict(c.label), c.label);
  COMMUNE_BY_KEY.set(communeKeyLoose(c.label), c.label);
}

/** Retrouve la commune dans les parties du display_name ; sinon commune la plus proche. */
function communeFromDisplayName(displayName: string, lat: number, lng: number): string {
  const parts = displayName.split(",");
  for (const part of parts) {
    const commune = COMMUNE_BY_KEY.get(communeKeyStrict(part)) ?? COMMUNE_BY_KEY.get(communeKeyLoose(part));
    if (commune) return commune;
  }
  return nearestCommune(lat, lng);
}

/* ---------------- Parsing des resultats Nominatim ---------------- */

interface NominatimItem {
  name?: unknown;
  display_name?: unknown;
  lat?: unknown;
  lon?: unknown;
  category?: unknown;
  class?: unknown;
  type?: unknown;
}

/** Libelle : champ name, sinon premiere partie du display_name, sinon display_name tronque a 60. */
function labelFromNominatim(name: unknown, displayName: string): string {
  if (typeof name === "string" && name.trim() !== "") return name.trim();
  const firstPart = displayName.split(",")[0]?.trim() ?? "";
  if (firstPart !== "") return firstPart;
  return displayName.slice(0, 60).trim();
}

/** Convertit la reponse JSON Nominatim en liste de KinPlace (resultats hors Kinshasa ignores). */
function parseNominatimResults(raw: unknown): KinPlace[] {
  if (!Array.isArray(raw)) return [];
  const out: KinPlace[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const d = item as NominatimItem;
    const lat = typeof d.lat === "string" ? Number.parseFloat(d.lat) : Number.NaN;
    const lng = typeof d.lon === "string" ? Number.parseFloat(d.lon) : Number.NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (!isKinshasaCoord(lat, lng)) continue;
    const displayName = typeof d.display_name === "string" ? d.display_name.trim() : "";
    if (displayName === "") continue;
    const label = labelFromNominatim(d.name, displayName);
    if (label === "") continue;
    const category = typeof d.category === "string" ? d.category : typeof d.class === "string" ? d.class : "";
    const type = typeof d.type === "string" ? d.type : "";
    const { kind, kindLabel } = classifyNominatimPlace(category, type);
    out.push({
      label,
      commune: communeFromDisplayName(displayName, lat, lng),
      kind,
      kindLabel,
      lat,
      lng,
    });
  }
  return out;
}

/* ---------------- File de politesse Nominatim (1 requete / 1100 ms) ---------------- */

let chain: Promise<void> = Promise.resolve();

/** Chaque requete attend son tour avant d'appeler Nominatim. */
function schedulePolitenessTurn(): Promise<void> {
  const turn = chain.then(
    () => new Promise<void>((resolve) => setTimeout(() => resolve(), NOMINATIM_MIN_INTERVAL_MS))
  );
  chain = turn;
  return turn;
}

/* ---------------- Cache memoire et appel Nominatim ---------------- */

function evictGeoCache(): void {
  while (GEO_CACHE.size > GEO_CACHE_MAX_ENTRIES) {
    const oldest = GEO_CACHE.keys().next();
    if (oldest.done) break;
    GEO_CACHE.delete(oldest.value);
  }
}

/**
 * Geocodage live via Nominatim. Retourne [] en cas d'erreur (reseau, timeout)
 * : la recherche locale reste toujours disponible.
 */
async function geocodeRemote(query: string): Promise<KinPlace[]> {
  const key = normalizeText(query);
  if (key === "") return [];

  const now = Date.now();
  const hit = GEO_CACHE.get(key);
  if (hit && now - hit.at < GEO_CACHE_TTL_MS) return hit.data;
  if (hit) GEO_CACHE.delete(key);

  const params = new URLSearchParams({
    q: `${query} Kinshasa`,
    format: "jsonv2",
    limit: String(NOMINATIM_LIMIT),
    countrycodes: "cd",
    viewbox: "15.05,-4.60,15.90,-3.70",
    bounded: "1",
    "accept-language": "fr",
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NOMINATIM_TIMEOUT_MS);
  try {
    await schedulePolitenessTurn();
    const res = await fetch(`${NOMINATIM_ENDPOINT}?${params.toString()}`, {
      headers: NOMINATIM_HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const raw: unknown = await res.json();
    const places = parseNominatimResults(raw);
    GEO_CACHE.set(key, { at: now, data: places });
    evictGeoCache();
    return places;
  } catch {
    // Nominatim injoignable ou requete abandonnee : resultats locaux uniquement
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- Fusion local + live ---------------- */

/** Fusionne les resultats locaux d'abord, puis les live sans doublons (cle = libelle normalise). */
function mergeResults(local: KinPlace[], remote: KinPlace[]): KinPlace[] {
  const seen = new Set<string>();
  const out: KinPlace[] = [];
  for (const place of [...local, ...remote]) {
    const key = normalizeText(place.label);
    if (key === "" || seen.has(key)) continue;
    seen.add(key);
    out.push(place);
    if (out.length >= MAX_RESULTS) break;
  }
  return out;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  if (q.length < QUERY_MIN_LENGTH || q.length > QUERY_MAX_LENGTH) {
    return ok({ results: [] });
  }

  // 1) Gazetteer local : toujours disponible, sans reseau
  const local = searchKinshasa(q, { limit: LOCAL_LIMIT });

  // 2) Geocodage live (jamais bloquant en cas d'erreur)
  const remote = await geocodeRemote(q);

  return ok({ results: mergeResults(local, remote) });
}
