// Kosalisa - Recherche de lieux a Kinshasa (gazetteer integre + OpenStreetMap)
// (c) HenoBuild Entreprise - Tous droits reserves.
// Kosalisa(tm) est une marque deposee de HenoBuild Entreprise.
import {
  KIN_COMMUNES,
  KIN_QUARTIERS,
  KIN_AVENUES,
  KIN_LIEUX,
  type KinPlace,
  type KinPlaceKind,
} from "./kinshasa-data";

export type { KinPlace, KinPlaceKind };
export { KIN_COMMUNES, KIN_QUARTIERS, KIN_AVENUES, KIN_LIEUX };

/** Repertoire complet embarque : communes, quartiers, avenues, lieux. */
export const KINSHASA_GAZETTEER: KinPlace[] = [
  ...KIN_COMMUNES,
  ...KIN_QUARTIERS,
  ...KIN_AVENUES,
  ...KIN_LIEUX,
];

/** Boite englobante de Kinshasa (lon Ouest, lat Sud, lon Est, lat Nord). */
export const KINSHASA_BBOX = { west: 15.05, south: -4.6, east: 15.9, north: -3.7 };

/** Point central de Kinshasa (Gombe). */
export const KINSHASA_CENTER = { lat: -4.3217, lng: 15.3067 };

/* ---------------- Normalisation et index ---------------- */

/** Minuscules, sans accents, apostrophes ni tirets (insensible a la casse). */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface IndexedPlace {
  place: KinPlace;
  nLabel: string;
  nWords: string[];
  nCommune: string;
}

const INDEX: IndexedPlace[] = KINSHASA_GAZETTEER.map((place) => {
  const nLabel = normalizeText(place.label);
  return {
    place,
    nLabel,
    nWords: nLabel.split(" ").filter(Boolean),
    nCommune: normalizeText(place.commune),
  };
});

const KIND_BOOST: Record<KinPlaceKind, number> = {
  commune: 14,
  lieu: 10,
  avenue: 8,
  route: 8,
  quartier: 5,
};

/** Mots generiques ignores pour la correspondance partielle (ex. "avenue lukeba"). */
const GENERIC_WORDS = new Set([
  "avenue", "av", "boulevard", "blvd", "rue", "route", "voie", "place", "quartier",
  "commune", "kinshasa", "de", "du", "la", "le", "les", "des", "l", "d", "stade",
  "marche", "hopital", "universite", "gare", "port", "hotel",
]);

function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const la1 = (aLat * Math.PI) / 180;
  const la2 = (bLat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface SearchOptions {
  limit?: number;
  /** Position de depart : les resultats proches sont privilegies. */
  near?: { lat: number; lng: number } | null;
}

/**
 * Recherche floue dans le repertoire de Kinshasa.
 * Correspondance exacte > prefixe > mot entier > contient, ponderee par le
 * type de lieu et la proximite du depart.
 */
export function searchKinshasa(query: string, opts: SearchOptions = {}): KinPlace[] {
  const limit = opts.limit ?? 24;
  const q = normalizeText(query);
  if (!q) return [];

  const qWords = q.split(" ").filter(Boolean);
  const scored: { place: KinPlace; score: number }[] = [];

  for (const e of INDEX) {
    let score = 0;

    if (e.nLabel === q) {
      score = 220;
    } else if (e.nLabel.startsWith(q)) {
      score = 150;
    } else if (e.nWords.some((w) => w.startsWith(q))) {
      score = 100;
    } else if (e.nLabel.includes(q)) {
      score = 60;
    } else if (qWords.length > 1 && qWords.every((w) => e.nLabel.includes(w))) {
      score = 55;
    } else {
      // Correspondance partielle sur les mots SIGNIFICATIFS de la requete
      // (les mots generiques comme "avenue" sont ignores pour ne pas
      // renvoyer toutes les avenues quand le nom propre ne correspond pas)
      const meaningful = qWords.filter((w) => !GENERIC_WORDS.has(w));
      const probe = meaningful.length > 0 ? meaningful : qWords;
      const matched = probe.filter((w) => e.nWords.some((nw) => nw.startsWith(w)) || e.nLabel.includes(w));
      if (matched.length >= probe.length && probe.length > 0) score = 35;
    }

    if (score <= 0) continue;

    // Correspondance sur la commune (ex. "gare gombe")
    const communeHit = qWords.some((w) => e.nCommune.startsWith(w) || e.nCommune.includes(w));
    if (communeHit) score += 22;

    score += KIND_BOOST[e.place.kind];

    if (opts.near) {
      const d = haversineKm(opts.near.lat, opts.near.lng, e.place.lat, e.place.lng);
      score += Math.max(0, 14 - d * 0.55);
    }

    scored.push({ place: e.place, score });
  }

  scored.sort((a, b) => b.score - a.score);

  // Douplicats normalises (meme libelle) : on garde le meilleur
  const seen = new Set<string>();
  const out: KinPlace[] = [];
  for (const s of scored) {
    const key = normalizeText(s.place.label);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s.place);
    if (out.length >= limit) break;
  }
  return out;
}

/** Lieux majeurs pour les suggestions rapides et les points de la carte. */
export function featuredKinshasa(limit = 64): KinPlace[] {
  const featured: KinPlace[] = [
    ...KIN_LIEUX.slice(0, 26),
    ...KIN_COMMUNES,
  ];
  return featured.slice(0, limit);
}

/** Recherche exacte par libelle (normalise). */
export function findKinshasa(label: string): KinPlace | null {
  const n = normalizeText(label);
  if (!n) return null;
  const hit = INDEX.find((e) => e.nLabel === n);
  return hit ? hit.place : null;
}

/** Commune la plus proche d'une coordonnee. */
export function nearestCommune(lat: number, lng: number): string {
  let best = "Kinshasa";
  let bestD = Number.POSITIVE_INFINITY;
  for (const c of KIN_COMMUNES) {
    const d = haversineKm(lat, lng, c.lat, c.lng);
    if (d < bestD) {
      bestD = d;
      best = c.label;
    }
  }
  return best;
}

/** Distance directe en km entre deux coordonnees. */
export function distanceKmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  return haversineKm(a.lat, a.lng, b.lat, b.lng);
}

/** Validation d'une coordonnee dans la region de Kinshasa. */
export function isKinshasaCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= KINSHASA_BBOX.south &&
    lat <= KINSHASA_BBOX.north &&
    lng >= KINSHASA_BBOX.west &&
    lng <= KINSHASA_BBOX.east
  );
}
