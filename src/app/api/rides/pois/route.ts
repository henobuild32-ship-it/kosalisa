export const dynamic = "force-dynamic";
// Kosalisa - Points d'interet VTC de Kinshasa : communes, quartiers, avenues, lieux
// (c) HenoBuild Entreprise - Tous droits reserves.
// Repertoire complet embarque (gazetteer) : la totalite des communes et des
// principales arteres est diffusee pour marquer la carte hors commande.
import { NextRequest } from "next/server";
import { ok } from "@/lib/api";
import { KINSHASA_POIS } from "@/lib/pricing";
import {
  KIN_COMMUNES,
  KIN_QUARTIERS,
  KIN_AVENUES,
  KIN_LIEUX,
  normalizeText,
} from "@/lib/kinshasa";

const MAX_POIS = 220;

interface PoiItem {
  label: string;
  commune: string;
  kind: string;
  lat: number;
  lng: number;
}

/** POI dedupliques par libelle : communes et avenues d'abord (structure), puis quartiers et lieux. */
function buildPois(): PoiItem[] {
  const seen = new Set<string>();
  const out: PoiItem[] = [];
  const ordered: { label: string; commune: string; kind: string; lat: number; lng: number }[] = [
    ...KIN_COMMUNES,
    ...KIN_AVENUES,
    ...KIN_LIEUX,
    ...KIN_QUARTIERS,
    ...KINSHASA_POIS.map((p) => ({ label: p.label, commune: p.commune, kind: "lieu", lat: p.lat, lng: p.lng })),
  ];
  for (const p of ordered) {
    const key = normalizeText(p.label);
    if (key === "" || seen.has(key)) continue;
    seen.add(key);
    out.push({ label: p.label, commune: p.commune, kind: p.kind, lat: p.lat, lng: p.lng });
    if (out.length >= MAX_POIS) break;
  }
  return out;
}

export async function GET(req: NextRequest) {
  return ok({ pois: buildPois() });
}
