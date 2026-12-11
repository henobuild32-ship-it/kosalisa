"use client";

// Kosalisa - Carte reelle de Kinshasa (tuiles OpenStreetMap : toutes les avenues,
// rues et quartiers dessinees au zoom) + repertoire geo complet embarque.
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Polyline, CircleMarker, useMap, useMapEvent } from "react-leaflet";
import L from "leaflet";
import { useTheme } from "next-themes";
import { Crosshair, Minus, Plus } from "lucide-react";
import "leaflet/dist/leaflet.css";
import { KIN_COMMUNES } from "@/lib/kinshasa";

export interface PoiCoord {
  label: string;
  commune: string;
  kind?: string; // commune | quartier | avenue | route | lieu
  lat: number;
  lng: number;
}

export type RidePhase = "idle" | "searching" | "active" | "riding";

interface RideMapProps {
  pickup: PoiCoord | null;
  dest: PoiCoord | null;
  pickupLabel: string;
  destLabel: string;
  phase: RidePhase;
  distanceKm: number | null;
  nearbyPois?: PoiCoord[];
  destTag?: string | null;
}

const KIN_CENTER: [number, number] = [-4.3217, 15.3067];
// Tuiles OpenStreetMap officielles : le reseau routier complet de Kinshasa
// (avenues, boulevards, rues, chemins) est rendu par les tuiles au zoom eleve.
const TILES_OSM = "https://tile.openstreetmap.de/{z}/{x}/{y}.png";
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> · contributeurs';

/* ---------------- Helpers geographiques ---------------- */
function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const la1 = (a[0] * Math.PI) / 180;
  const la2 = (b[0] * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Interpole une position a `t` (0..1) le long d'une polyligne */
function pointAlong(route: [number, number][], t: number): [number, number] {
  if (route.length === 0) return KIN_CENTER;
  if (route.length === 1) return route[0];
  const cum: number[] = [0];
  for (let i = 1; i < route.length; i++) cum.push(cum[i - 1] + haversineKm(route[i - 1], route[i]));
  const total = cum[cum.length - 1] || 1;
  const target = Math.max(0, Math.min(1, t)) * total;
  let i = 1;
  while (i < cum.length - 1 && cum[i] < target) i++;
  const seg = cum[i] - cum[i - 1] || 1;
  const f = (target - cum[i - 1]) / seg;
  return [route[i - 1][0] + (route[i][0] - route[i - 1][0]) * f, route[i - 1][1] + (route[i][1] - route[i - 1][1]) * f];
}

/* ---------------- Itineraire routier reel (OSRM) ---------------- */
const routeCache = new Map<string, [number, number][] | null>();

async function fetchRoadRoute(a: PoiCoord, b: PoiCoord): Promise<[number, number][] | null> {
  const key = `${a.lat},${a.lng}|${b.lat},${b.lng}`;
  if (routeCache.has(key)) return routeCache.get(key) ?? null;
  try {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 6500);
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`,
      { signal: ctl.signal }
    );
    clearTimeout(to);
    if (!res.ok) throw new Error("route indisponible");
    const data = (await res.json()) as { routes?: { geometry?: { coordinates?: [number, number][] } }[] };
    const coords = data?.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) throw new Error("geometry vide");
    const path = coords.map((c) => [c[1], c[0]] as [number, number]);
    routeCache.set(key, path);
    return path;
  } catch {
    routeCache.set(key, null);
    return null;
  }
}

/* ---------------- Icones personnalisees ---------------- */
function pinIcon(kind: "a" | "b", label: string): L.DivIcon {
  return L.divIcon({
    className: "ksl-poi-marker",
    html: `<div class="ksl-pin ksl-pin-${kind}">${kind === "a" ? "A" : "B"}</div>${
      label ? `<div class="ksl-pin-label">${escapeHtml(label)}</div>` : ""
    }`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

function radarIcon(): L.DivIcon {
  return L.divIcon({
    className: "ksl-radar-marker",
    html: `<div class="ksl-radar-dot"><span class="ksl-radar-core"></span></div>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
}

const CAR_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="#0a1330" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>`;

function carIcon(): L.DivIcon {
  return L.divIcon({
    className: "ksl-car-marker",
    html: `<div class="ksl-car-chip">${CAR_SVG}</div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  });
}

function communeIcon(label: string): L.DivIcon {
  return L.divIcon({
    className: "ksl-commune-marker",
    html: `<div class="ksl-commune-label">${escapeHtml(label)}</div>`,
    iconSize: [120, 20],
    iconAnchor: [60, 10],
  });
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

/* ---------------- Composants internes a la carte ---------------- */
function MapInstanceKeeper({ mapRef }: { mapRef: React.MutableRefObject<L.Map | null> }) {
  const map = useMap();
  useEffect(() => {
    mapRef.current = map;
    return () => {
      mapRef.current = null;
    };
  }, [map, mapRef]);
  return null;
}

/** Applique/retire le filtre sombre des tuiles OSM selon le theme (imperatif, reactif) */
function ThemeTileFilter({ dark }: { dark: boolean }) {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    if (!el) return;
    el.classList.toggle("ksl-osm-dark", dark);
    return () => el.classList.remove("ksl-osm-dark");
  }, [dark, map]);
  return null;
}

/** Etiquettes des 24 communes : visibles uniquement a vue d'ensemble (zoom faible). */
function CommuneLabels({ enabled }: { enabled: boolean }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvent("zoomend", () => setZoom(map.getZoom()));
  const show = enabled && zoom <= 12.6;
  if (!show) return null;
  return (
    <>
      {KIN_COMMUNES.map((c) => (
        <Marker key={c.label} position={[c.lat, c.lng]} icon={communeIcon(c.label)} interactive={false} zIndexOffset={100} />
      ))}
    </>
  );
}

function RouteFitter({ route, pickup, dest }: { route: [number, number][] | null; pickup: PoiCoord | null; dest: PoiCoord | null }) {
  const map = useMap();
  const lastKey = useRef("");
  useEffect(() => {
    const pts: [number, number][] = [];
    if (pickup) pts.push([pickup.lat, pickup.lng]);
    if (dest) pts.push([dest.lat, dest.lng]);
    if (route && route.length > 1) pts.push(route[0], route[route.length - 1]);
    const key = pts.length ? pts.map((p) => p.map((v) => v.toFixed(4)).join(",")).join("|") : "none";
    if (key === lastKey.current) return;
    lastKey.current = key;
    if (pts.length >= 2) {
      map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 15, animate: true });
    } else if (pts.length === 1) {
      map.flyTo(pts[0], 14.5, { duration: 0.8 });
    }
  }, [route, pickup, dest, map]);
  return null;
}

/** Vehicule anime le long de l'itineraire pendant la course */
function AnimatedCar({ route, phase }: { route: [number, number][] | null; phase: RidePhase }) {
  // Position animee (phase "riding") : mise a jour uniquement dans les callbacks rAF
  const [animPos, setAnimPos] = useState<[number, number] | null>(null);

  useEffect(() => {
    if (phase !== "riding" || !route || route.length < 2) return;
    const total = route.reduce((acc, p, i) => (i === 0 ? 0 : acc + haversineKm(route[i - 1], p)), 0) || 1;
    const duration = Math.min(55000, Math.max(16000, total * 3200));
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setAnimPos(pointAlong(route, t));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [route, phase]);

  // Position derivee selon la phase (aucun setState synchrone)
  const pos = useMemo<[number, number] | null>(() => {
    if (phase === "riding") return animPos;
    if (phase === "active" && route && route.length >= 2) return pointAlong(route, 0.1);
    return null;
  }, [phase, animPos, route]);

  if (!pos) return null;
  return <Marker position={pos} icon={carIcon()} zIndexOffset={500} interactive={false} />;
}

/* ---------------- Couleurs des POI par type de lieu ---------------- */
function poiColor(kind?: string): { fill: string; radius: number; weight: number } {
  switch (kind) {
    case "commune":
      return { fill: "#f5b301", radius: 6, weight: 2 };
    case "avenue":
    case "route":
      return { fill: "#2d7ff0", radius: 4.5, weight: 1.5 };
    case "lieu":
      return { fill: "#1a9e5c", radius: 4.5, weight: 1.5 };
    default:
      return { fill: "#ffffff", radius: 3.5, weight: 1 };
  }
}

/* ================================================================ */
export default function RideMap({ pickup, dest, pickupLabel, destLabel, phase, distanceKm, nearbyPois = [], destTag }: RideMapProps) {
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const mapRef = useRef<L.Map | null>(null);
  const [roadRouteState, setRoadRouteState] = useState<{ key: string; route: [number, number][] | null } | null>(null);
  const [locating, setLocating] = useState(false);

  const routeKey = useMemo(() => (pickup && dest ? `${pickup.lat},${pickup.lng}|${dest.lat},${dest.lng}` : ""), [pickup, dest]);

  // Itineraire routier reel avec repli sur une ligne droite (resultat via callback asynchrone)
  useEffect(() => {
    if (!pickup || !dest || !routeKey) return;
    let alive = true;
    fetchRoadRoute(pickup, dest).then((r) => {
      if (alive) setRoadRouteState({ key: routeKey, route: r ?? [[pickup.lat, pickup.lng], [dest.lat, dest.lng]] });
    });
    return () => {
      alive = false;
    };
  }, [routeKey, pickup, dest]);

  // Valeur derivee : l'itineraire n'est utilise que s'il correspond a la selection courante
  const roadRoute = roadRouteState && roadRouteState.key === routeKey ? roadRouteState.route : null;

  const straight = pickup && dest ? ([[pickup.lat, pickup.lng], [dest.lat, dest.lng]] as [number, number][]) : null;
  const route = roadRoute ?? straight;

  const locateUser = () => {
    if (!mapRef.current) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      mapRef.current.flyTo(KIN_CENTER, 13.5, { duration: 0.9 });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        mapRef.current?.flyTo([p.coords.latitude, p.coords.longitude], 14.5, { duration: 0.9 });
      },
      () => {
        setLocating(false);
        mapRef.current?.flyTo(KIN_CENTER, 13.5, { duration: 0.9 });
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 60000 }
    );
  };

  const zoomBy = (d: number) => {
    const m = mapRef.current;
    if (!m) return;
    m.setZoom(m.getZoom() + d);
  };

  const showRoute = !!route;
  const routeStroke = phase === "idle" ? { color: "#f5b301", weight: 4, dashArray: "10 10" } : { color: "#f5b301", weight: 5, dashArray: undefined };
  const idleDiscovery = phase === "idle" && !pickup && !dest;

  return (
    <div className="relative h-[290px] sm:h-[330px] rounded-2xl overflow-hidden border border-border shadow-card ksl-map isolate bg-muted" role="img" aria-label="Carte de Kinshasa : communes, avenues et quartiers">
      <MapContainer
        center={KIN_CENTER}
        zoom={12.5}
        zoomControl={false}
        attributionControl
        scrollWheelZoom
        className="h-full w-full"
        style={{ background: dark ? "#101828" : "#eef2f7" }}
      >
        <TileLayer url={TILES_OSM} attribution={ATTRIBUTION} maxZoom={19} />

        {/* Etiquettes des communes a vue d'ensemble */}
        <CommuneLabels enabled={idleDiscovery} />

        {/* Points d'interet voisins en mode decouverte (communes, avenues, quartiers, lieux) */}
        {idleDiscovery &&
          nearbyPois
            .filter((p) => p.kind !== "commune")
            .slice(0, 90)
            .map((p) => {
              const col = poiColor(p.kind);
              return (
                <CircleMarker
                  key={`${p.kind ?? "q"}-${p.label}`}
                  center={[p.lat, p.lng]}
                  radius={col.radius}
                  pathOptions={{ color: col.fill, weight: col.weight, fillColor: col.fill, fillOpacity: 0.85 }}
                  interactive={false}
                />
              );
            })}

        {/* Depart / arrivee */}
        {pickup && <Marker position={[pickup.lat, pickup.lng]} icon={pinIcon("a", pickupLabel)} zIndexOffset={400} />}
        {dest && <Marker position={[dest.lat, dest.lng]} icon={pinIcon("b", destLabel)} zIndexOffset={400} />}

        {/* Radar de recherche de chauffeur */}
        {phase === "searching" && pickup && (
          <Marker position={[pickup.lat, pickup.lng]} icon={radarIcon()} zIndexOffset={300} interactive={false} />
        )}

        {/* Itineraire */}
        {showRoute && (
          <>
            <Polyline positions={route as [number, number][]} pathOptions={{ color: dark ? "#060b1f" : "#0a1330", weight: 9, opacity: 0.3, lineCap: "round" }} interactive={false} />
            <Polyline positions={route as [number, number][]} pathOptions={{ color: routeStroke.color, weight: routeStroke.weight, opacity: 0.95, dashArray: routeStroke.dashArray, lineCap: "round" }} interactive={false} />
          </>
        )}

        <AnimatedCar route={route} phase={phase} />
        <RouteFitter route={route} pickup={pickup} dest={dest} />
        <MapInstanceKeeper mapRef={mapRef} />
        <ThemeTileFilter dark={dark} />
      </MapContainer>

      {/* Distance */}
      {distanceKm != null && (
        <div className="absolute top-3 left-3 z-[500] px-2.5 py-1 rounded-full bg-black/55 backdrop-blur text-white text-[11px] font-semibold flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-[#f5b301]" aria-hidden />
          {distanceKm} km · trajet estime
        </div>
      )}

      {/* Carte de destination (libelle + commune, sans photo) */}
      {dest && (
        <div className="absolute bottom-2.5 left-2.5 right-14 z-[500] flex items-center gap-2.5 rounded-2xl bg-black/60 backdrop-blur-md border border-white/15 p-2.5 shadow-lg">
          <span className="w-11 h-11 rounded-xl bg-[#f5b301] flex items-center justify-center shrink-0" aria-hidden>
            <svg viewBox="0 0 24 24" fill="none" stroke="#0a1330" strokeWidth="2.2" className="w-5 h-5">
              <path d="M12 21s-7-5.2-7-11a7 7 0 1 1 14 0c0 5.8-7 11-7 11Z" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="12" cy="10" r="2.6" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            {destTag && (
              <span className="inline-block text-[9px] font-bold uppercase tracking-wider text-[#0a1330] bg-[#f5b301] px-1.5 py-0.5 rounded-full">
                {destTag}
              </span>
            )}
            <p className="text-white text-xs font-semibold leading-tight mt-0.5 truncate">{destLabel}</p>
            <p className="text-white/60 text-[10px] truncate">{dest?.commune} · Kinshasa</p>
          </div>
        </div>
      )}

      {/* Legende de decouverte */}
      {idleDiscovery && (
        <div className="absolute top-3 right-12 z-[500] rounded-xl bg-black/55 backdrop-blur border border-white/15 px-2.5 py-2 text-white/85 text-[9px] font-medium leading-relaxed hidden sm:block">
          <p className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-[#f5b301]" aria-hidden /> Commune</p>
          <p className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-[#2d7ff0]" aria-hidden /> Avenue</p>
          <p className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-[#1a9e5c]" aria-hidden /> Lieu utile</p>
          <p className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-white" aria-hidden /> Quartier</p>
        </div>
      )}

      {/* Commandes cartographiques */}
      <div className="absolute right-2.5 bottom-8 z-[500] flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => zoomBy(1)}
          className="w-9 h-9 rounded-xl bg-black/55 backdrop-blur border border-white/15 text-white flex items-center justify-center hover:bg-black/70 transition-colors"
          aria-label="Zoomer"
        >
          <Plus className="w-4 h-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => zoomBy(-1)}
          className="w-9 h-9 rounded-xl bg-black/55 backdrop-blur border border-white/15 text-white flex items-center justify-center hover:bg-black/70 transition-colors"
          aria-label="Dezoomer"
        >
          <Minus className="w-4 h-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={locateUser}
          className={`w-9 h-9 rounded-xl backdrop-blur border flex items-center justify-center transition-colors ${
            locating ? "bg-[#f5b301] border-white/30 text-[#0a1330] animate-pulse" : "bg-black/55 border-white/15 text-white hover:bg-black/70"
          }`}
          aria-label="Centrer sur ma position"
        >
          <Crosshair className="w-4 h-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
