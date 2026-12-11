"use client";

// Kosalisa - Module VTC : commande de course, devis temps reel, carte reelle, suivi, SOS, notation
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { motion, AnimatePresence } from "framer-motion";
import {
  MapPin,
  CircleDot,
  ArrowUpDown,
  ArrowLeft,
  Phone,
  MessageCircle,
  ShieldAlert,
  X,
  Banknote,
  Smartphone,
  CreditCard,
  Car,
  CarFront,
  Bus,
  ChevronDown,
  Star,
  Building2,
  Signpost,
  Home,
  Landmark,
  CalendarClock,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useApp } from "@/stores/app-store";
import { api, ApiError, formatCDF } from "@/lib/client/api";
import { askPushPrimer } from "@/lib/client/notifications";
import { searchKinshasa, featuredKinshasa, normalizeText } from "@/lib/kinshasa";
import type { KinPlace, KinPlaceKind } from "@/lib/kinshasa";
import { FooterSignature } from "@/components/kosalisa/shared";
import type { FareEstimateDTO, FareQuote, RideDTO } from "@/types";
import type { PoiCoord, RidePhase } from "./RideMap";

const RideMap = dynamic(() => import("./RideMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[290px] sm:h-[330px] rounded-2xl border border-border bg-card shadow-card shimmer" aria-hidden />
  ),
});

// Cache des POI carte : v4 (communes, avenues, quartiers, lieux)
const POI_CACHE = "kosalisa.cache.pois.v4";
const POI_CACHE_LEGACY = "kosalisa.cache.pois.v3";
const POLL_MS = 4000;
const SEARCH_DEBOUNCE_MS = 350;

/** Selection d'adresse avec coordonnees (le libelle seul ne suffit plus). */
interface PlaceLite {
  label: string;
  commune: string;
  kind?: string;
  lat: number;
  lng: number;
}

/** Groupes d'affichage des resultats de recherche, dans l'ordre impose. */
const SEARCH_GROUPS: { name: string; kinds: KinPlaceKind[] }[] = [
  { name: "Communes", kinds: ["commune"] },
  { name: "Quartiers", kinds: ["quartier"] },
  { name: "Avenues & rues", kinds: ["avenue", "route"] },
  { name: "Lieux & services", kinds: ["lieu"] },
];

const VEHICLES: { key: FareQuote["vehicleType"]; label: string; desc: string; icon: typeof Car; people: number }[] = [
  { key: "STANDARD", label: "Standard", desc: "Rapide et economique", icon: Car, people: 4 },
  { key: "CONFORT", label: "Confort", desc: "Climatisation, spacieux", icon: CarFront, people: 4 },
  { key: "VAN", label: "Van", desc: "Groupes et bagages", icon: Bus, people: 7 },
];

// Mobile Money d'abord : moyen de paiement dominant en RDC
const PAYMENTS = [
  { key: "MOBILE_MONEY", label: "Mobile Money", icon: Smartphone },
  { key: "CASH", label: "Cash", icon: Banknote },
  { key: "CARD", label: "Carte", icon: CreditCard },
];

const RIDE_STEPS = ["SEARCHING", "ACCEPTED", "ARRIVED", "IN_PROGRESS", "COMPLETED"] as const;

/** Pastille coloree par type de lieu (remplace les vignettes photo). */
function KindChip({ kind }: { kind?: string }) {
  const cfg = (() => {
    switch (kind) {
      case "commune":
        return { Icon: Building2, cls: "bg-[#f5b301]/15 text-[#7a5800] dark:text-[#ffd44d]" };
      case "avenue":
      case "route":
        return { Icon: Signpost, cls: "bg-[#2d7ff0]/12 text-[#2d7ff0]" };
      case "lieu":
        return { Icon: Landmark, cls: "bg-[#1a9e5c]/12 text-[#1a9e5c]" };
      default:
        return { Icon: Home, cls: "bg-muted text-muted-foreground" };
    }
  })();
  return (
    <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-border ${cfg.cls}`} aria-hidden>
      <cfg.Icon className="w-4 h-4" />
    </span>
  );
}

/* ----------- Selecteur d'adresse : gazetteer local + recherche OSM live ----------- */
function PoiField({
  label,
  icon,
  value,
  onSelect,
  disabled,
}: {
  label: string;
  icon: React.ReactNode;
  value: string;
  onSelect: (p: PlaceLite) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [dropUp, setDropUp] = useState(false);
  // Resultats de l'enrichissement live OSM, indexes par requete (setState uniquement en asynchrone)
  const [live, setLive] = useState<{ query: string; results: KinPlace[]; done: boolean }>({
    query: "",
    results: [],
    done: true,
  });
  const btnRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  const latestQueryRef = useRef("");

  // Evite un setState apres demontage (reponse live en retard)
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Fermeture au clic exterieur (pointerdown, clavier et souris)
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  // 2. Enrichissement live via /api/geo/search (debounce 350 ms, ignore si indisponible)
  useEffect(() => {
    if (!open) return;
    const query = q.trim();
    latestQueryRef.current = query;
    if (!query) return;
    const timer = setTimeout(() => {
      api<{ results: KinPlace[] }>(`/api/geo/search?q=${encodeURIComponent(query)}`)
        .then((d) => {
          if (!mountedRef.current || latestQueryRef.current !== query) return;
          setLive({ query, results: Array.isArray(d?.results) ? d.results : [], done: true });
        })
        .catch(() => {
          if (!mountedRef.current || latestQueryRef.current !== query) return;
          setLive({ query, results: [], done: true }); // hors ligne : les resultats locaux suffisent
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [open, q]);

  // 1. Resultats du gazetteer embarque : immediats et hors ligne
  const query = q.trim();
  const localResults = useMemo(() => (query ? searchKinshasa(query, { limit: 14, near: null }) : []), [query]);

  // Fusion local + live, dedupliquee par libelle normalise (local prioritaire)
  const merged = useMemo(() => {
    if (!query) return [];
    const liveHits = live.query === query && live.done ? live.results : [];
    const seen = new Set<string>();
    const out: KinPlace[] = [];
    for (const p of [...localResults, ...liveHits]) {
      if (!p || typeof p.label !== "string" || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
      const key = normalizeText(p.label);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(p);
    }
    return out;
  }, [query, localResults, live]);

  // Suggestions a liste vide : lieux majeurs + communes + avenues
  const suggestions = useMemo(() => featuredKinshasa(14), []);

  // Regroupement par type (suggestions a liste vide, sinon resultats fusionnes)
  const grouped = useMemo(() => {
    if (!query) return [{ name: "Suggestions", items: suggestions }];
    return SEARCH_GROUPS.map((g) => ({ name: g.name, items: merged.filter((p) => g.kinds.includes(p.kind)) })).filter(
      (g) => g.items.length > 0
    );
  }, [query, merged, suggestions]);

  // Enrichissement live en cours (debounce inclus) : le volet local reste affiche
  const liveLoading = !!query && !(live.query === query && live.done);
  const showEmpty = !!query && !liveLoading && merged.length === 0;

  const openList = () => {
    const r = btnRef.current?.getBoundingClientRect();
    // Ouvre vers le haut si l'espace sous le champ est insuffisant (evite la barre de navigation)
    setDropUp(!!r && window.innerHeight - r.bottom < 280);
    setOpen(true);
    setQ("");
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={openList}
        className="w-full flex items-center gap-3 h-12 px-3 rounded-xl border border-input bg-background text-left disabled:opacity-60"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label} : ${value || "selectionner"}`}
      >
        {icon}
        <span className={`text-sm flex-1 truncate ${value ? "" : "text-muted-foreground"}`}>{value || `Choisir ${label.toLowerCase()}`}</span>
        <ChevronDown className="w-4 h-4 text-muted-foreground" aria-hidden />
      </button>
      {open && (
        <div
          className={`absolute z-20 left-0 right-0 rounded-xl border border-border bg-popover shadow-lg overflow-hidden max-h-64 overflow-y-auto styled-scroll ${
            dropUp ? "bottom-full mb-1.5" : "top-full mt-1.5"
          }`}
          role="listbox"
          aria-label={label}
        >
          <div className="p-2 sticky top-0 z-20 bg-popover border-b border-border">
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setOpen(false);
                }
              }}
              placeholder="Commune, quartier, avenue, lieu..."
              className="w-full h-9 px-3 rounded-lg bg-muted text-sm outline-none"
              aria-label={`Rechercher ${label}`}
            />
          </div>
          {grouped.map((g) => (
            <div key={g.name} role="presentation">
              <p className="sticky top-[52px] z-10 text-[9px] uppercase tracking-wider text-muted-foreground bg-muted/60 px-3 py-1 font-semibold">
                {g.name}
              </p>
              {g.items.map((p) => (
                <button
                  key={`${p.kind}-${p.label}`}
                  type="button"
                  role="option"
                  aria-selected={value === p.label}
                  className="w-full min-h-[44px] text-left px-3 py-2 hover:bg-accent flex items-center gap-2.5 touch-target"
                  onClick={() => {
                    onSelect({ label: p.label, commune: p.commune, kind: p.kind, lat: p.lat, lng: p.lng });
                    setOpen(false);
                  }}
                >
                  <KindChip kind={p.kind} />
                  <span className="min-w-0 flex-1">
                    <span className="text-sm truncate block">{p.label}</span>
                    <span className="text-[10px] text-muted-foreground truncate block">{p.commune} · Kinshasa</span>
                  </span>
                  <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground border border-border shrink-0">
                    {p.kindLabel}
                  </span>
                </button>
              ))}
            </div>
          ))}
          {liveLoading && !!q.trim() && (
            <div className="px-3 py-2 flex items-center gap-2.5 min-h-[44px]" aria-hidden>
              <span className="w-9 h-9 rounded-lg bg-muted shimmer shrink-0" />
              <span className="min-w-0 flex-1 space-y-1.5">
                <span className="block h-3 w-2/3 rounded bg-muted shimmer" />
                <span className="block h-2.5 w-1/3 rounded bg-muted shimmer" />
              </span>
            </div>
          )}
          {showEmpty && (
            <p className="px-3.5 py-3 text-xs text-muted-foreground">
              Aucun lieu trouvé. Essayez un autre nom d&apos;avenue, quartier ou commune.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ================================================================ */
export default function RideView() {
  const user = useApp((s) => s.user);
  const setTab = useApp((s) => s.setTab);
  const openAuth = useApp((s) => s.openAuth);
  const openChat = useApp((s) => s.openChat);
  const openRating = useApp((s) => s.openRating);

  const [mapPois, setMapPois] = useState<PlaceLite[]>([]);
  const [pickup, setPickup] = useState<PlaceLite | null>(null);
  const [dest, setDest] = useState<PlaceLite | null>(null);
  const [estimate, setEstimate] = useState<FareEstimateDTO | null>(null);
  const [vehicleType, setVehicleType] = useState<FareQuote["vehicleType"]>("STANDARD");
  const [payment, setPayment] = useState("MOBILE_MONEY");
  const [reserveLater, setReserveLater] = useState(false);
  const [scheduledLocal, setScheduledLocal] = useState("");
  const [ride, setRide] = useState<RideDTO | null>(null);
  const [creating, setCreating] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [sosArmed, setSosArmed] = useState(false);
  const sosTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ratedRef = useRef<Set<string>>(new Set());
  const scheduleMin = new Date(Date.now() + 30 * 60_000).toISOString().slice(0, 16);
  const scheduleMax = new Date(Date.now() + 30 * 24 * 60 * 60_000).toISOString().slice(0, 16);

  // Chargement des POI pour les points de la carte (cache offline v4, repli v3)
  useEffect(() => {
    try {
      const c = localStorage.getItem(POI_CACHE) ?? localStorage.getItem(POI_CACHE_LEGACY);
      if (c) setMapPois(JSON.parse(c) as PlaceLite[]);
    } catch {
      /* ignore */
    }
    api<{ pois: PlaceLite[] }>("/api/rides/pois")
      .then((d) => {
        setMapPois(d.pois);
        try {
          localStorage.setItem(POI_CACHE, JSON.stringify(d.pois));
        } catch {
          /* quota */
        }
      })
      .catch(() => {
        /* hors ligne */
      });
  }, []);

  // Devis temps reel : libelles + coordonnees exactes des deux adresses
  useEffect(() => {
    if (!pickup || !dest || pickup.label === dest.label) {
      setEstimate(null);
      return;
    }
    let alive = true;
    const sp = new URLSearchParams({
      pickup: pickup.label,
      dest: dest.label,
      plat: String(pickup.lat),
      plng: String(pickup.lng),
      dlat: String(dest.lat),
      dlng: String(dest.lng),
    });
    api<FareEstimateDTO>(`/api/rides/estimate?${sp.toString()}`)
      .then((d) => {
        if (alive) setEstimate(d);
      })
      .catch(() => {
        if (alive) setEstimate(null);
      });
    return () => {
      alive = false;
    };
  }, [pickup, dest]);

  // Poll de l'etat de la course
  const refreshRide = useCallback(async () => {
    if (!user) return;
    try {
      const d = await api<{ active: RideDTO | null }>("/api/rides/mine");
      const active = d.active;
      setRide(active);
      if (active && active.status === "COMPLETED") {
        setRide(null);
        if (!active.passengerRating && !ratedRef.current.has(active.id)) {
          ratedRef.current.add(active.id);
          openRating({ rideId: active.id, driverName: active.driverName || "Votre chauffeur" });
        }
      }
    } catch {
      /* hors ligne */
    }
  }, [user, openRating]);

  useEffect(() => {
    if (!user) {
      setRide(null);
      return;
    }
    if (user.role === "DRIVER" || user.roles.includes("DRIVER")) {
      toast.error("Le compte chauffeur ne peut pas commander de courses. Connectez-vous avec votre compte Client.");
      return;
    }
    refreshRide();
    const iv = setInterval(refreshRide, POLL_MS);
    return () => clearInterval(iv);
  }, [user, refreshRide]);

  // Desarmement automatique du SOS si la course se termine
  useEffect(() => {
    if (!ride && sosArmed) {
      if (sosTimerRef.current) clearTimeout(sosTimerRef.current);
      sosTimerRef.current = null;
      setSosArmed(false);
    }
  }, [ride, sosArmed]);

  // Nettoyage du minuteur SOS a la fermeture de la vue
  useEffect(() => {
    return () => {
      if (sosTimerRef.current) clearTimeout(sosTimerRef.current);
    };
  }, []);

  /** SOS en 2 tapes : 1er appui arme, 2e appui dans les 3,5 s ouvre l'aide. */
  const handleSosTap = () => {
    if (sosArmed) {
      if (sosTimerRef.current) clearTimeout(sosTimerRef.current);
      sosTimerRef.current = null;
      setSosArmed(false);
      // Alerte serveur : les admins recoivent une notification haute priorite.
      if (ride) {
        api("/api/rides/sos", { method: "POST", body: { rideId: ride.id } }).catch(() => {
          /* hors ligne : l'appel d'urgence reste usable, l'alerte sera rejouee */
        });
      }
      setSosOpen(true);
      return;
    }
    try {
      navigator.vibrate?.(20);
    } catch {
      /* vibration indisponible */
    }
    setSosArmed(true);
    sosTimerRef.current = setTimeout(() => setSosArmed(false), 3500);
  };

  const orderRide = async () => {
    if (!user) {
      openAuth("login");
      toast.info("Connectez-vous pour commander une course.");
      return;
    }
    if (!pickup || !dest || !estimate) {
      toast.error("Choisissez un depart et une destination.");
      return;
    }
    setCreating(true);
    try {
      const d = await api<{ ride: RideDTO }>("/api/rides", {
        method: "POST",
        body: {
          pickupLabel: pickup.label,
          destLabel: dest.label,
          pickupLat: pickup.lat,
          pickupLng: pickup.lng,
          destLat: dest.lat,
          destLng: dest.lng,
          vehicleType,
          paymentMethod: payment,
          ...(reserveLater && scheduledLocal ? { scheduledFor: new Date(scheduledLocal).toISOString() } : {}),
        },
        queue: true,
      });
      setRide(d.ride);
      toast.success(reserveLater ? "Réservation enregistrée. Les chauffeurs peuvent la consulter." : "Course demandee. Recherche d'un chauffeur...");
      // Premier moment a valeur : proposer la pre-permission push (jamais au
      // 1er lancement — conformite Apple/Google).
      askPushPrimer("ride_booked");
    } catch (e) {
      if (e instanceof ApiError && e.data?.queued) {
        toast.info(e.message);
        return;
      }
      toast.error(e instanceof ApiError ? e.message : "Commande impossible.");
    } finally {
      setCreating(false);
    }
  };

  const cancelRide = async () => {
    if (!ride) return;
    try {
      await api(`/api/rides/${ride.id}/status`, { method: "PATCH", body: { status: "CANCELLED" }, queue: true });
      setRide(null);
      toast.info("Course annulee. Aucun frais avant l'arrivee du chauffeur.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Annulation impossible.");
    }
  };

  const phase: RidePhase = !ride
    ? "idle"
    : ride.status === "SEARCHING" || ride.status === "SCHEDULED"
      ? "searching"
      : ride.status === "IN_PROGRESS"
        ? "riding"
        : "active";

  const selectedFare = estimate?.fares.find((f) => f.vehicleType === vehicleType);
  const stepIndex = ride ? Math.max(0, RIDE_STEPS.indexOf(ride.status as (typeof RIDE_STEPS)[number])) : -1;

  // Les coordonnees viennent directement de la selection (plus de recherche dans un annuaire)
  const pickupCoord: PoiCoord | null = pickup;
  const destCoord: PoiCoord | null = dest;
  const mapDistance = ride?.distanceKm ?? estimate?.distanceKm ?? null;
  const activeDestTag = dest?.kind ?? null;

  return (
    <div className="flex flex-col px-4 pt-4">
      <div className="max-w-xl w-full mx-auto flex flex-col">
        <div className="pb-3">
          <button
            onClick={() => setTab("home")}
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 px-1.5 py-1.5 -ml-1.5 touch-target min-w-0"
            aria-label="Retour a l'accueil"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden /> <span className="truncate">Accueil</span>
          </button>
          <h1 className="text-lg font-bold tracking-tight">Course a la demande</h1>
          <p className="text-xs text-muted-foreground">Prix ferme affiche avant le depart — toute la ville de Kinshasa sur la carte.</p>
        </div>

        {/* ------- Carte reelle ------- */}
        <RideMap
          pickup={pickupCoord}
          dest={destCoord}
          pickupLabel={ride?.pickupLabel || pickup?.label || ""}
          destLabel={ride?.destLabel || dest?.label || ""}
          phase={phase}
          distanceKm={mapDistance}
          nearbyPois={mapPois}
          destTag={activeDestTag}
        />

        {/* ------- Panneau flottant course active ------- */}
        <AnimatePresence>
          {ride && (
            <motion.section
              key="active"
              initial={{ opacity: 0, y: -18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 -mt-9 mx-2 rounded-2xl border border-border bg-card p-4 shadow-card"
              aria-live="polite"
            >
              <div className="flex items-center justify-between">
              <p className="font-semibold text-sm">
                  {ride.status === "SEARCHING" && "Recherche d'un chauffeur..."}
                  {ride.status === "SCHEDULED" && `Réservation pour le ${ride.scheduledFor ? new Date(ride.scheduledFor).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "horaire choisi"}`}
                  {ride.status === "ACCEPTED" && "Votre chauffeur arrive"}
                  {ride.status === "ARRIVED" && "Chauffeur sur place"}
                  {ride.status === "IN_PROGRESS" && "En route vers votre destination"}
                </p>
                <span className="text-xs font-bold text-[#f5b301]">{formatCDF(ride.price)}</span>
              </div>

              {/* Stepper */}
              <div className="mt-3 flex items-center" aria-hidden>
                {RIDE_STEPS.slice(0, 4).map((s, i) => (
                  <div key={s} className="flex-1 flex items-center last:flex-none">
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold border-2 transition-colors ${
                        i <= stepIndex ? "bg-[#2d7ff0] border-[#2d7ff0] text-white" : "border-muted text-muted-foreground bg-muted"
                      }`}
                    >
                      {i + 1}
                    </span>
                    {i < 3 && <span className={`flex-1 h-0.5 mx-1 rounded ${i < stepIndex ? "bg-[#2d7ff0]" : "bg-muted"}`} />}
                  </div>
                ))}
              </div>
              <div className="mt-1.5 flex justify-between text-[9.5px] text-muted-foreground">
                <span>Demande</span><span>Acceptee</span><span>Arrivee</span><span>En course</span>
              </div>

              {/* Chauffeur */}
              {ride.driverId && ride.status !== "SEARCHING" && (
                <div className="mt-4 rounded-xl bg-muted/60 border border-border p-3 flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full brand-gradient flex items-center justify-center text-white font-bold shrink-0">
                    {(ride.driverName || "K").charAt(0)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate">{ride.driverName}</p>
                    <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                      <Star className="w-3 h-3 fill-[#f5b301] text-[#f5b301]" aria-hidden />
                      {(ride.driverRating ?? 5).toFixed(1)} · Vehicule {ride.vehicleType.toLowerCase()}
                    </p>
                  </div>
                  <a
                    href={`tel:${ride.driverPhone || ""}`}
                    className="w-10 h-10 rounded-full bg-[#1a9e5c]/12 text-[#1a9e5c] flex items-center justify-center shrink-0"
                    aria-label="Appeler le chauffeur"
                  >
                    <Phone className="w-4.5 h-4.5" aria-hidden />
                  </a>
                  <button
                    onClick={() => openChat(ride.driverId as string)}
                    className="w-10 h-10 rounded-full bg-[#2d7ff0]/12 text-[#2d7ff0] flex items-center justify-center shrink-0"
                    aria-label="Discuter avec le chauffeur"
                  >
                    <MessageCircle className="w-4.5 h-4.5" aria-hidden />
                  </button>
                </div>
              )}

              {(ride.status === "SEARCHING" || ride.status === "SCHEDULED" || ride.status === "ACCEPTED") && (
                <div className="mt-3 flex gap-2">
                  <Button variant="outline" className="flex-1 min-w-0 touch-target text-[#e5352b] border-[#e5352b]/40 hover:bg-[#e5352b]/10" onClick={cancelRide}>
                    <X className="w-4 h-4" aria-hidden /> Annuler
                  </Button>
                </div>
              )}
              <p className="mt-2 text-[10px] text-muted-foreground">
                Paiement : {PAYMENTS.find((p) => p.key === ride.paymentMethod)?.label || ride.paymentMethod} · Annulation gratuite avant l&apos;arrivee du chauffeur.
              </p>
            </motion.section>
          )}
        </AnimatePresence>

        {/* ------- Panneau flottant commande ------- */}
        {!ride && (
          <motion.section
            key="order"
            initial={{ opacity: 0, y: -18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 -mt-9 mx-2 rounded-2xl border border-border bg-card p-4 shadow-card"
          >
            <div className="space-y-2.5">
              <PoiField label="Depart" icon={<CircleDot className="w-4 h-4 text-[#1a9e5c]" aria-hidden />} value={pickup?.label ?? ""} onSelect={setPickup} disabled={!!ride} />
              <div className="flex justify-center -my-1.5">
                <button
                  onClick={() => {
                    const p = pickup;
                    setPickup(dest);
                    setDest(p);
                  }}
                  className="w-8 h-8 rounded-full border border-border bg-card flex items-center justify-center text-muted-foreground hover:text-foreground"
                  aria-label="Inverser depart et destination"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" aria-hidden />
                </button>
              </div>
              <PoiField label="Destination" icon={<MapPin className="w-4 h-4 text-[#e5352b]" aria-hidden />} value={dest?.label ?? ""} onSelect={setDest} disabled={!!ride} />
            </div>

            {/* Types de vehicule */}
            {estimate && (
              <div className="mt-4 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Type de vehicule">
                {VEHICLES.map((v) => {
                  const fare = estimate.fares.find((f) => f.vehicleType === v.key);
                  const selected = vehicleType === v.key;
                  return (
                    <button
                      key={v.key}
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setVehicleType(v.key)}
                      className={`min-w-0 rounded-xl border p-2.5 text-left transition-all ${
                        selected ? "border-[#2d7ff0] bg-[#2d7ff0]/8 shadow-[0_0_0_1px_#2d7ff0]" : "border-border hover:border-muted-foreground/40"
                      }`}
                    >
                      <v.icon className={`w-5 h-5 ${selected ? "text-[#2d7ff0]" : "text-muted-foreground"}`} aria-hidden />
                      <p className="text-[11.5px] font-semibold mt-1.5">{v.label}</p>
                      <p className="text-[9.5px] text-muted-foreground leading-tight">{v.desc}</p>
                      <p className="text-[11px] font-bold mt-1 text-foreground">{formatCDF(fare?.total)}</p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Paiement */}
            <div className="mt-3 flex gap-1.5" role="radiogroup" aria-label="Moyen de paiement">
              {PAYMENTS.map((p) => (
                <button
                  key={p.key}
                  role="radio"
                  aria-checked={payment === p.key}
                  onClick={() => setPayment(p.key)}
                  className={`flex-1 min-w-0 h-10 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    payment === p.key ? "border-[#2d7ff0] bg-[#2d7ff0]/8 text-[#2d7ff0]" : "border-border text-muted-foreground"
                  }`}
                >
                  <p.icon className="w-4 h-4 shrink-0" aria-hidden /> <span className="truncate">{p.label}</span>
                </button>
              ))}
            </div>

            {/* Detail du prix */}
            {selectedFare && (
              <div className="mt-3 rounded-xl bg-muted/60 border border-border overflow-hidden">
                <button
                  onClick={() => setShowBreakdown(!showBreakdown)}
                  className="w-full flex items-center justify-between px-3.5 py-2.5"
                  aria-expanded={showBreakdown}
                >
                  <span className="text-xs font-medium text-muted-foreground">Detail du prix</span>
                  <span className="text-sm font-bold">{formatCDF(selectedFare.total)}</span>
                </button>
                {showBreakdown && (
                  <dl className="px-3.5 pb-3 space-y-1.5 text-xs" aria-label="Detail tarifaire">
                    <div className="flex justify-between"><dt>Prise en charge</dt><dd>{formatCDF(selectedFare.base)}</dd></div>
                    <div className="flex justify-between"><dt>Distance ({selectedFare.distanceKm} km)</dt><dd>{formatCDF(selectedFare.distanceCost)}</dd></div>
                    <div className="flex justify-between"><dt>Commission plateforme ({estimate ? Math.round((selectedFare.commission / (selectedFare.base + selectedFare.distanceCost)) * 100) : 0}%)</dt><dd>{formatCDF(selectedFare.commission)}</dd></div>
                    <div className="flex justify-between border-t border-border pt-1.5 font-bold"><dt>Total</dt><dd>{formatCDF(selectedFare.total)}</dd></div>
                  </dl>
                )}
              </div>
            )}

            {user?.role === "DRIVER" || user?.roles.includes("DRIVER") ? <div className="mt-4 rounded-xl border border-[#f5b301]/40 bg-[#f5b301]/10 p-3 text-sm text-center"><strong>Compte chauffeur</strong><p className="mt-1 text-xs text-muted-foreground">La commande de course est réservée aux comptes Client. Connectez-vous au compte Client pour réserver.</p></div> : <>
            <div className="mt-4 flex gap-2 rounded-xl bg-muted/50 p-1.5" role="group" aria-label="Type de course">
              <button type="button" onClick={() => setReserveLater(false)} className={`flex-1 h-9 rounded-lg text-xs font-semibold ${!reserveLater ? "bg-card shadow-sm" : "text-muted-foreground"}`}>Maintenant</button>
              <button type="button" onClick={() => setReserveLater(true)} className={`flex-1 h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${reserveLater ? "bg-card shadow-sm" : "text-muted-foreground"}`}><CalendarClock className="w-3.5 h-3.5" aria-hidden /> Réserver</button>
            </div>
            {reserveLater && <div className="mt-2 space-y-1"><label htmlFor="ride-scheduled-for" className="text-xs font-medium">Date et heure de prise en charge</label><input id="ride-scheduled-for" type="datetime-local" min={scheduleMin} max={scheduleMax} value={scheduledLocal} onChange={(e) => setScheduledLocal(e.target.value)} className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm" required /><p className="text-[10px] text-muted-foreground">Réservation possible de 30 minutes à 30 jours à l&apos;avance.</p></div>}
            <Button
              onClick={orderRide}
              disabled={creating || !pickup || !dest || pickup.label === dest.label || (reserveLater && (!scheduledLocal || new Date(scheduledLocal).getTime() < Date.now() + 30 * 60_000 || new Date(scheduledLocal).getTime() > Date.now() + 30 * 24 * 60 * 60_000)) || user?.role === "DRIVER" || !!user?.roles.includes("DRIVER")}
              className="mt-4 w-full h-12 rounded-xl bg-[#f5b301] hover:bg-[#ffbe1d] text-[#0a1330] font-bold touch-target"
            >
              {creating ? "Commande en cours..." : reserveLater ? `Réserver${selectedFare ? ` · ${formatCDF(selectedFare.total)}` : ""}` : `Commander${selectedFare ? ` · ${formatCDF(selectedFare.total)}` : ""}`}
            </Button>
            {!user && <p className="mt-2 text-center text-[11px] text-muted-foreground">Une connexion est demandee au moment de confirmer la course.</p>}
            </>}
          </motion.section>
        )}

        <FooterSignature className="max-w-xl w-full" />
      </div>

      {/* SOS flottant en 2 appuis : visible uniquement pendant une course active */}
      {ride && (
        <div className="fixed bottom-[76px] right-4 z-50">
          <AnimatePresence>
            {sosArmed && (
              <motion.p
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.18 }}
                className="absolute bottom-full right-0 mb-2 whitespace-nowrap rounded-full bg-[#0a1330] text-white text-[11px] font-semibold px-3 py-1.5 shadow-lg"
                role="alert"
              >
                Appuyez encore pour confirmer
              </motion.p>
            )}
          </AnimatePresence>
          <button
            onClick={handleSosTap}
            aria-label="Bouton d'urgence : appuyez une seconde fois pour confirmer"
            className={`relative w-14 h-14 rounded-full bg-[#e5352b] text-white flex items-center justify-center shadow-lg touch-target transition-transform ${sosArmed ? "scale-105" : ""}`}
          >
            {sosArmed && <span className="absolute inset-0 rounded-full bg-[#e5352b] animate-ping" aria-hidden />}
            <ShieldAlert className="relative w-6 h-6" aria-hidden />
          </button>
        </div>
      )}

      {/* SOS */}
      <Dialog open={sosOpen} onOpenChange={setSosOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-[#e5352b] flex items-center gap-2">
              <ShieldAlert className="w-5 h-5" aria-hidden /> Bouton d&apos;urgence
            </DialogTitle>
            <DialogDescription>
              En cas de danger, contactez immediatement les services d&apos;urgence. Votre position sera partagee avec le support Kosalisa.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <a href="tel:112" className="flex items-center justify-between rounded-xl border border-border p-3 hover:bg-accent">
              <span className="text-sm font-semibold">Urgences nationales</span>
              <span className="font-mono font-bold text-[#e5352b]">112</span>
            </a>
            <a href="tel:+243822222222" className="flex items-center justify-between rounded-xl border border-border p-3 hover:bg-accent">
              <span className="text-sm font-semibold">Police secours (RDC)</span>
              <span className="font-mono font-bold text-[#e5352b]">+243 82 222 2222</span>
            </a>
            <a
              href={`https://wa.me/243862719972?text=${encodeURIComponent("URGENCE Kosalisa — j'ai besoin d'une assistance immediate.")}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-xl border border-[#1a9e5c]/40 bg-[#1a9e5c]/8 p-3 hover:bg-[#1a9e5c]/15"
            >
              <span className="text-sm font-semibold text-[#1a9e5c]">Assistance Kosalisa sur WhatsApp</span>
              <span className="font-mono font-bold text-[#1a9e5c] text-xs">Réponse immediate</span>
            </a>
            <div className="rounded-xl bg-muted p-3 text-xs text-muted-foreground leading-relaxed">
              Apres l&apos;appel, le support HenoBuild est alerte et accompagne le suivi de l&apos;incident. Vous pouvez aussi signaler le chauffeur depuis la messagerie.
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
