"use client";

// Kosalisa - Recherche unifiee de vehicules : achat et location, filtres contextuels
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search as SearchIcon, CarFront, MapPin, BadgeCheck, WifiOff, KeyRound, Store, CalendarDays, Gauge } from "lucide-react";
import { useApp } from "@/stores/app-store";
import { api, formatCDF } from "@/lib/client/api";
import { EmptyState, FooterSignature } from "@/components/kosalisa/shared";
import { KIN_COMMUNES } from "@/lib/kinshasa";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { CarDTO } from "@/types";

const DEBOUNCE_MS = 350;

/** Marques les plus courantes sur le marche congolais. */
const BRANDS = [
  "Toyota",
  "Nissan",
  "Hyundai",
  "Ford",
  "Mercedes-Benz",
  "Kia",
  "Suzuki",
  "Mitsubishi",
  "Land Rover",
  "Volkswagen",
  "Honda",
  "Mazda",
];

const FUELS = [
  { key: "ESSENCE", label: "Essence" },
  { key: "DIESEL", label: "Diesel" },
  { key: "HYBRIDE", label: "Hybride" },
  { key: "ELECTRIQUE", label: "Électrique" },
];

const TRANSMISSIONS = [
  { key: "MANUELLE", label: "Manuelle" },
  { key: "AUTOMATIQUE", label: "Automatique" },
];

type Mode = "BUY" | "RENT";

/** Valeur neutre des listes de filtres (equivalent "tous"). */
const ALL = "__all__";

export default function SearchView() {
  const online = useApp((s) => s.online);
  const openCar = useApp((s) => s.openCar);

  const [mode, setMode] = useState<Mode>("BUY");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [commune, setCommune] = useState("");
  const [brand, setBrand] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [fuel, setFuel] = useState("");
  const [transmission, setTransmission] = useState("");
  const [maxRentPrice, setMaxRentPrice] = useState("");

  const [cars, setCars] = useState<CarDTO[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // Debounce du champ de recherche (350 ms)
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [q]);

  const fetchCars = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (debouncedQ) sp.set("q", debouncedQ);
      if (mode === "BUY") sp.set("forSale", "true");
      else sp.set("forRent", "true");
      if (commune) sp.set("commune", commune);
      if (mode === "BUY") {
        if (brand) sp.set("brand", brand);
        const min = Number(minPrice);
        const max = Number(maxPrice);
        if (Number.isFinite(min) && min > 0) sp.set("minPrice", String(min));
        if (Number.isFinite(max) && max > 0) sp.set("maxPrice", String(max));
        if (fuel) sp.set("fuel", fuel);
        if (transmission) sp.set("transmission", transmission);
      }
      const data = await api<{ cars: CarDTO[] }>(`/api/cars?${sp.toString()}`, { signal: ctrl.signal });
      setCars(data.cars || []);
      setFailed(false);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setCars([]);
      setFailed(true);
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, [debouncedQ, mode, commune, brand, minPrice, maxPrice, fuel, transmission]);

  useEffect(() => {
    fetchCars();
    return () => abortRef.current?.abort();
  }, [fetchCars, online]);

  // Location : le prix/jour est filtre cote affichage (le catalogue serveur filtre le prix de vente)
  const results = useMemo(() => {
    if (mode !== "RENT") return cars ?? [];
    const max = Number(maxRentPrice);
    if (!Number.isFinite(max) || max <= 0) return cars ?? [];
    return (cars ?? []).filter((c) => c.rentPricePerDay != null && c.rentPricePerDay <= max);
  }, [mode, cars, maxRentPrice]);

  const priceOf = (car: CarDTO) =>
    mode === "BUY" ? formatCDF(car.price) : `${formatCDF(car.rentPricePerDay)}/j`;

  const resetFilters = () => {
    setCommune("");
    setBrand("");
    setMinPrice("");
    setMaxPrice("");
    setFuel("");
    setTransmission("");
    setMaxRentPrice("");
    setQ("");
  };

  return (
    <div className="flex flex-col px-4 pt-4">
      <div className="max-w-xl w-full mx-auto flex flex-col">
        <h1 className="text-lg font-bold tracking-tight">Recherche</h1>
        <p className="text-xs text-muted-foreground">
          Trouvez le bon véhicule parmi les annonces vérifiées de Kinshasa.
        </p>

        {/* Pills de mode : Acheter / Louer */}
        <div
          className="mt-3 flex flex-wrap gap-2"
          role="radiogroup"
          aria-label="Mode de recherche"
        >
          <button
            role="radio"
            aria-checked={mode === "BUY"}
            onClick={() => setMode("BUY")}
            className={`inline-flex min-w-0 items-center justify-center gap-1.5 rounded-full border px-3.5 h-9 text-xs font-semibold transition-colors ${
              mode === "BUY" ? "bg-[#1b53db] text-white border-transparent" : "bg-card text-muted-foreground border-border hover:bg-accent"
            }`}
          >
            <Store className="w-4 h-4 shrink-0" aria-hidden /> <span className="truncate">Acheter</span>
          </button>
          <button
            role="radio"
            aria-checked={mode === "RENT"}
            onClick={() => setMode("RENT")}
            className={`inline-flex min-w-0 items-center justify-center gap-1.5 rounded-full border px-3.5 h-9 text-xs font-semibold transition-colors ${
              mode === "RENT" ? "bg-[#1b53db] text-white border-transparent" : "bg-card text-muted-foreground border-border hover:bg-accent"
            }`}
          >
            <KeyRound className="w-4 h-4 shrink-0" aria-hidden /> <span className="truncate">Louer</span>
          </button>
        </div>

        {/* Champ de recherche */}
        <div className="relative mt-3">
          <SearchIcon
            className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none"
            aria-hidden
          />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={mode === "BUY" ? "Marque, modèle, commune..." : "Véhicule à louer, commune..."}
            aria-label="Rechercher un véhicule"
            className="h-12 pl-10 rounded-full"
          />
        </div>

        {/* Filtres contextuels */}
        <div className="mt-3 grid grid-cols-2 gap-2.5" aria-label="Filtres">
          <div className="min-w-0 space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">Commune</Label>
            <Select value={commune || ALL} onValueChange={(v) => setCommune(v === ALL ? "" : v)}>
              <SelectTrigger className="w-full min-w-0 rounded-xl" aria-label="Commune">
                <SelectValue placeholder="Toutes les communes" />
              </SelectTrigger>
              <SelectContent className="max-h-64">
                <SelectItem value={ALL}>Toutes les communes</SelectItem>
                {KIN_COMMUNES.map((c) => (
                  <SelectItem key={c.label} value={c.label}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {mode === "BUY" ? (
            <>
              <div className="min-w-0 space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">Marque</Label>
                <Select value={brand || ALL} onValueChange={(v) => setBrand(v === ALL ? "" : v)}>
                  <SelectTrigger className="w-full min-w-0 rounded-xl" aria-label="Marque">
                    <SelectValue placeholder="Toutes les marques" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    <SelectItem value={ALL}>Toutes les marques</SelectItem>
                    {BRANDS.map((b) => (
                      <SelectItem key={b} value={b}>
                        {b}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="min-w-0 space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">Prix minimum</Label>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  placeholder="0"
                  aria-label="Prix minimum"
                  className="rounded-xl"
                />
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">Prix maximum</Label>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  placeholder="Illimité"
                  aria-label="Prix maximum"
                  className="rounded-xl"
                />
              </div>

              <div className="min-w-0 space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">Carburant</Label>
                <Select value={fuel || ALL} onValueChange={(v) => setFuel(v === ALL ? "" : v)}>
                  <SelectTrigger className="w-full min-w-0 rounded-xl" aria-label="Carburant">
                    <SelectValue placeholder="Tous" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Tous</SelectItem>
                    {FUELS.map((f) => (
                      <SelectItem key={f.key} value={f.key}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">Transmission</Label>
                <Select value={transmission || ALL} onValueChange={(v) => setTransmission(v === ALL ? "" : v)}>
                  <SelectTrigger className="w-full min-w-0 rounded-xl" aria-label="Transmission">
                    <SelectValue placeholder="Toutes" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Toutes</SelectItem>
                    {TRANSMISSIONS.map((t) => (
                      <SelectItem key={t.key} value={t.key}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          ) : (
            <div className="min-w-0 space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">Prix par jour maximum</Label>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={maxRentPrice}
                onChange={(e) => setMaxRentPrice(e.target.value)}
                placeholder="Illimité"
                aria-label="Prix par jour maximum"
                className="rounded-xl"
              />
            </div>
          )}
        </div>

        {/* Resultats */}
        <section className="mt-4" aria-label="Résultats de recherche" aria-live="polite">
          {loading ? (
            <div className="grid grid-cols-2 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-2xl border border-border overflow-hidden shimmer bg-card h-[240px]"
                  aria-hidden
                />
              ))}
            </div>
          ) : !online && (cars ?? []).length === 0 ? (
            <EmptyState
              icon={WifiOff}
              title="Vous êtes hors ligne"
              text="La recherche nécessite une connexion. Vos favoris et vos annonces restent accessibles."
              action="Réessayer"
              onAction={fetchCars}
            />
          ) : failed && (cars ?? []).length === 0 ? (
            <EmptyState
              icon={WifiOff}
              title="Recherche indisponible"
              text="Impossible de charger les annonces pour le moment. Vérifiez votre connexion puis réessayez."
              action="Réessayer"
              onAction={fetchCars}
            />
          ) : results.length === 0 ? (
            <EmptyState
              icon={SearchIcon}
              title="Aucun résultat"
              text="Aucun véhicule ne correspond à votre recherche. Essayez d'élargir vos critères ou de modifier le mot-clé."
              action="Réinitialiser les filtres"
              onAction={resetFilters}
            />
          ) : (
            <>
              <p className="text-[11px] text-muted-foreground mb-2.5">
                {results.length} véhicule{results.length > 1 ? "s" : ""} trouvé{results.length > 1 ? "s" : ""}
              </p>
              <div className="grid grid-cols-2 gap-3">
                {results.map((car) => (
                  <button
                    key={car.id}
                    onClick={() => openCar(car.id)}
                    className="min-w-0 text-left rounded-2xl border border-border bg-card overflow-hidden shadow-card hover:scale-[1.02] transition-transform"
                    aria-label={`${car.title}, ${priceOf(car)}, ${car.commune || car.city}`}
                  >
                    <div className="relative h-32 sm:h-36 bg-muted">
                      {car.imageUrl ? (
                        <img
                          src={car.imageUrl}
                          alt={`Photo : ${car.title}`}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                          <CarFront className="w-7 h-7" aria-hidden />
                        </div>
                      )}
                      {car.verified && (
                        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-[#1a9e5c] px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                          <BadgeCheck className="w-3 h-3" aria-hidden /> Vérifié
                        </span>
                      )}
                    </div>
                    <div className="p-3 min-w-0">
                      {/* Prix mis en avant, bleu roi de la maquette Kosalisa */}
                      <p className="text-[15px] font-extrabold text-[#1b53db] dark:text-[#5e9bff] truncate">{priceOf(car)}</p>
                      <p className="text-[13px] font-semibold truncate mt-0.5">{car.title}</p>
                      {/* Pastilles de specifications : annee, kilometrage */}
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10.5px] text-muted-foreground">
                          <CalendarDays className="w-3 h-3" aria-hidden /> {car.year}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10.5px] text-muted-foreground">
                          <Gauge className="w-3 h-3" aria-hidden /> {car.mileage.toLocaleString("fr-FR")} km
                        </span>
                      </div>
                      <p className="mt-1.5 flex items-center gap-1 text-[10.5px] text-muted-foreground min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-[#1b53db] dark:text-[#5e9bff] shrink-0" aria-hidden />
                        <span className="truncate">{car.commune || car.city}</span>
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>

        <FooterSignature className="max-w-xl w-full" />
      </div>
    </div>
  );
}
