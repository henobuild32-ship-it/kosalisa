"use client";

// Kosalisa - Module Vente : catalogue valide, filtres, mes annonces, depot de vente
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search, SlidersHorizontal, Heart, CarFront, BadgeCheck, X,
  Plus, Tag, Loader2, Trash2, CircleCheck, Clock3, CircleAlert,
  ArrowLeft, LayoutDashboard, Upload, ShieldCheck, ChevronRight,
  CalendarDays, Gauge, Fuel, MapPin,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { Slider } from "@/components/ui/slider";
import { useApp } from "@/stores/app-store";
import { api, ApiError, formatCDF, timeAgo } from "@/lib/client/api";
import { FooterSignature, EmptyState, ModerationBadge } from "@/components/kosalisa/shared";
import SellerDashboard from "@/components/kosalisa/market/SellerDashboard";
import type { CarDTO, SafeUser, SellerStatsDTO } from "@/types";

const CACHE_KEY = "kosalisa.cache.catalog.v1";

// Documents requis pour le badge Vendeur verifie (KYC)
const SELLER_DOC_TYPES = [
  { key: "PIECE_IDENTITE", label: "Piece d'identite" },
  { key: "CARTE_GRISE", label: "Carte grise du vehicule" },
  { key: "SELFIE_ID", label: "Selfie avec piece d'identite" },
  { key: "MOBILE_MONEY", label: "Coordonnees Mobile Money" },
] as const;
const BRANDS = ["Toyota", "Nissan", "Hyundai", "Ford", "Mercedes-Benz", "Kia", "Suzuki", "Mitsubishi", "Land Rover", "Autre"];

export default function MarketView() {
  const favorites = useApp((s) => s.favorites);
  const toggleFavorite = useApp((s) => s.toggleFavorite);
  const openCar = useApp((s) => s.openCar);
  const user = useApp((s) => s.user);
  const setUser = useApp((s) => s.setUser);
  const setTab = useApp((s) => s.setTab);
  const sellOpen = useApp((s) => s.sellOpen);
  const setSellOpen = useApp((s) => s.setSellOpen);
  const openAuth = useApp((s) => s.openAuth);

  // Espace vendeur (dialogue dedie)
  const [dashOpen, setDashOpen] = useState(false);

  // Dossier de verification vendeur (KYC)
  const [kycDocs, setKycDocs] = useState<{ type: string; fileName: string }[]>([]);
  const [payoutPhone, setPayoutPhone] = useState("");
  const [kycSubmitting, setKycSubmitting] = useState(false);
  const [kycNote, setKycNote] = useState<string | null>(null);

  const [cars, setCars] = useState<CarDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [condition, setCondition] = useState<"ALL" | "NEW" | "USED">("ALL");
  const [brand, setBrand] = useState("ALL");
  const [maxPrice, setMaxPrice] = useState<number>(80000000);
  const [sort, setSort] = useState<"recent" | "price_asc" | "price_desc">("recent");
  const [filterOpen, setFilterOpen] = useState(false);
  const [appliedFilters, setAppliedFilters] = useState<{ condition: string; brand: string; maxPrice: number }>({
    condition: "ALL",
    brand: "ALL",
    maxPrice: 80000000,
  });

  // Mes annonces (vendeur connecte)
  const [mine, setMine] = useState<CarDTO[]>([]);
  const [mineLoading, setMineLoading] = useState(false);
  const [mineOpen, setMineOpen] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchCars = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ forSale: "true", sort });
    if (q.trim()) params.set("q", q.trim());
    if (appliedFilters.condition !== "ALL") params.set("condition", appliedFilters.condition);
    if (appliedFilters.brand !== "ALL") params.set("brand", appliedFilters.brand);
    if (appliedFilters.maxPrice < 80000000) params.set("maxPrice", String(appliedFilters.maxPrice));
    try {
      const d = await api<{ cars: CarDTO[] }>(`/api/cars?${params.toString()}`);
      setCars(d.cars);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(d.cars.slice(0, 12)));
      } catch {
        /* quota */
      }
    } catch {
      // Offline : fallback cache
      try {
        const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "[]") as CarDTO[];
        setCars(cached.filter((c) => c.forSale));
        toast.info("Catalogue hors ligne affiche depuis le cache.");
      } catch {
        setCars([]);
      }
    } finally {
      setLoading(false);
    }
  }, [q, appliedFilters, sort]);

  const fetchMine = useCallback(async () => {
    if (!user) {
      setMine([]);
      return;
    }
    setMineLoading(true);
    try {
      const d = await api<{ cars: CarDTO[] }>("/api/cars/mine");
      setMine(d.cars || []);
    } catch {
      /* hors ligne */
    } finally {
      setMineLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const t = setTimeout(fetchCars, 300);
    return () => clearTimeout(t);
  }, [fetchCars]);

  useEffect(() => {
    fetchMine();
  }, [fetchMine, sellOpen]);

  const toggleFav = async (carId: string) => {
    if (!user) {
      openAuth("login");
      return;
    }
    toggleFavorite(carId);
    try {
      await api("/api/favorites/toggle", { method: "POST", body: { carId }, queue: true });
    } catch (e) {
      if (!(e instanceof Error && e.message.includes("hors ligne"))) {
        toggleFavorite(carId); // revert
        toast.error("Action impossible. Reessayez.");
      }
    }
  };

  // Mes annonces : marquer vendue / supprimer
  const markSold = async (id: string) => {
    setBusyId(id);
    try {
      await api(`/api/cars/${id}`, { method: "PATCH", body: { status: "SOLD" } });
      toast.success("Vehicule marque comme vendu.");
      fetchMine();
      fetchCars();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action impossible.");
    } finally {
      setBusyId(null);
    }
  };

  const removeListing = async (id: string) => {
    setBusyId(id);
    try {
      await api(`/api/cars/${id}`, { method: "DELETE" });
      toast.info("Annonce supprimee.");
      fetchMine();
      fetchCars();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Suppression impossible.");
    } finally {
      setBusyId(null);
    }
  };

  const isSeller = !!user && (user.roles.includes("SELLER") || user.role === "SELLER");

  // Motif de rejet KYC (recupere uniquement pour un dossier refuse)
  useEffect(() => {
    if (!user || !isSeller || user.kycStatus !== "REJECTED") {
      setKycNote(null);
      return;
    }
    let cancelled = false;
    api<SellerStatsDTO & { kycNote?: string | null }>("/api/seller/stats")
      .then((d) => {
        if (!cancelled) setKycNote(d.kycNote || null);
      })
      .catch(() => {
        /* hors ligne : encart generique affiche */
      });
    return () => {
      cancelled = true;
    };
  }, [user, isSeller]);

  const attachDoc = (type: string, fileName: string) => {
    setKycDocs((d) => {
      const others = d.filter((x) => x.type !== type);
      return fileName ? [...others, { type, fileName }] : others;
    });
  };

  const submitKyc = async () => {
    if (!user) return;
    if (kycDocs.length < 2) {
      toast.error("Joignez au moins 2 documents pour constituer votre dossier.");
      return;
    }
    if (payoutPhone.replace(/\D/g, "").length < 8) {
      toast.error("Saisissez un numero Mobile Money de reception valide.");
      return;
    }
    setKycSubmitting(true);
    try {
      const d = await api<{ user: SafeUser }>("/api/seller/apply", {
        method: "POST",
        body: { documents: kycDocs, payoutPhone },
      });
      setUser(d.user);
      setKycDocs([]);
      toast.success("Dossier envoye. Verification en cours sous 24 h.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Envoi impossible.");
    } finally {
      setKycSubmitting(false);
    }
  };

  const count = useMemo(() => cars.length, [cars]);
  const pendingCount = mine.filter((c) => c.moderation?.status === "PENDING").length;

  const startSelling = () => {
    if (!user) {
      useApp.getState().setPendingIntent("sell-car");
      openAuth("register");
      toast.info("Créez votre compte gratuitement pour vendre votre véhicule.");
      return;
    }
    setSellOpen(true);
  };

  return (
    <div className="flex flex-col px-4 pt-4">
      <div className="max-w-xl w-full mx-auto">
        {/* Retour accueil compact */}
        <button
          onClick={() => setTab("home")}
          className="inline-flex items-center gap-1.5 h-11 px-2 -ml-2 rounded-lg text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-accent touch-target"
          aria-label="Retour a l'accueil"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden />
          Accueil
        </button>

        {/* Espace vendeur : performances, portefeuille, moderation */}
        {isSeller && user && (
          <button
            onClick={() => setDashOpen(true)}
            className="mt-2 w-full flex items-center gap-3 rounded-2xl border border-border bg-card shadow-card p-3 text-left hover:bg-accent/50 transition-colors touch-target"
            aria-label="Ouvrir mon espace vendeur"
          >
            <span className="w-10 h-10 rounded-xl bg-[#0a1330] text-white flex items-center justify-center shrink-0" aria-hidden>
              <LayoutDashboard className="w-5 h-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm font-bold truncate">{user.name || "Espace vendeur"}</span>
                {user.kycStatus === "APPROVED" && (
                  <span className="inline-flex items-center gap-0.5 shrink-0" aria-label="Vendeur verifie Kosalisa">
                    <BadgeCheck className="w-4 h-4 text-[#1a9e5c]" aria-hidden />
                  </span>
                )}
              </span>
              <span className="block text-[11px] text-muted-foreground truncate mt-0.5">
                Mon espace vendeur — performance, portefeuille, annonces
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden />
          </button>
        )}

        {/* Dossier de verification vendeur (KYC) */}
        {isSeller && user && user.kycStatus !== "APPROVED" && (
          user.kycStatus === "PENDING" ? (
            <div className="mt-3 rounded-2xl border border-[#f5b301]/40 bg-[#f5b301]/10 p-4 flex items-start gap-3" role="status">
              <Clock3 className="w-5 h-5 text-[#b07d00] dark:text-[#ffd44d] shrink-0 mt-0.5" aria-hidden />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#7a5800] dark:text-[#ffd44d]">Dossier en cours de vérification (sous 24 h)</p>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  L&apos;equipe Kosalisa examine vos documents. Vous recevrez une notification des que le badge Vendeur verifie sera actif.
                </p>
              </div>
            </div>
          ) : (
            <section className="mt-3 rounded-2xl border border-border bg-card shadow-card p-4" aria-label="Verification vendeur">
              <p className="text-sm font-bold">Devenez Vendeur vérifié Kosalisa</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Gagnez la confiance des acheteurs : badge vert sur vos annonces, priorite dans le catalogue et accompagnement dedie.
              </p>
              {user.kycStatus === "REJECTED" && (
                <div className="mt-2.5 rounded-xl border border-[#e5352b]/30 bg-[#e5352b]/8 p-3 flex items-start gap-2" role="alert">
                  <CircleAlert className="w-4 h-4 text-[#e5352b] shrink-0 mt-0.5" aria-hidden />
                  <p className="text-[11px] text-[#e5352b] leading-snug min-w-0">
                    {kycNote ? `Dossier refuse : ${kycNote}` : "Votre dossier a ete refuse. Corrigez vos documents puis resoumettez votre candidature."}
                  </p>
                </div>
              )}
              <ul className="mt-3 space-y-2 list-none">
                {SELLER_DOC_TYPES.map((dt) => (
                  <li key={dt.key} className="flex items-center gap-3 rounded-xl border border-border p-2.5">
                    <Upload className="w-4 h-4 text-[#2d7ff0] shrink-0" aria-hidden />
                    <div className="flex-1 min-w-0">
                      <p className="text-[12.5px] font-medium truncate">{dt.label}</p>
                      <p className="text-[10.5px] text-muted-foreground truncate">
                        {kycDocs.find((d) => d.type === dt.key)?.fileName || "Aucun fichier selectionne"}
                      </p>
                    </div>
                    <label className="shrink-0">
                      <input
                        type="file"
                        className="sr-only"
                        aria-label={`Joindre ${dt.label}`}
                        accept=".pdf,.jpg,.jpeg,.png"
                        onChange={(e) => attachDoc(dt.key, e.target.files?.[0]?.name || "")}
                      />
                      <span className="inline-flex items-center h-9 px-3 rounded-lg border border-input text-xs font-medium hover:bg-accent cursor-pointer">
                        Joindre
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="mt-3">
                <label htmlFor="kyc-payout" className="text-xs font-medium">Numéro Mobile Money de réception</label>
                <input
                  id="kyc-payout"
                  value={payoutPhone}
                  onChange={(e) => setPayoutPhone(e.target.value)}
                  inputMode="tel"
                  placeholder="+243 8xx xxx xxx"
                  className="mt-1 w-full h-11 rounded-xl border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <Button
                onClick={submitKyc}
                disabled={kycSubmitting || kycDocs.length < 2}
                className="mt-3 w-full h-12 bg-[#f5b301] hover:bg-[#ffbe1d] text-[#0a1330] font-bold touch-target"
              >
                {kycSubmitting ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <ShieldCheck className="w-4 h-4" aria-hidden />}
                Envoyer mon dossier
              </Button>
              <p className="mt-2 text-[10px] text-muted-foreground text-center">
                Minimum 2 documents. Verification manuelle par l&apos;equipe Kosalisa.
              </p>
            </section>
          )
        )}

        {/* En-tete + appel a l'action vente */}
        <div className="flex items-start justify-between gap-3 mt-2">
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight">Vente de voitures</h1>
            <p className="text-xs text-muted-foreground">Catalogue verifie annonce par annonce par l&apos;equipe Kosalisa.</p>
          </div>
          <Button
            onClick={startSelling}
            className="shrink-0 h-11 pl-3 pr-4 bg-[#f5b301] hover:bg-[#ffbe1d] text-[#0a1330] font-bold shadow-card touch-target"
            aria-label="Vendre ma voiture"
          >
            <Plus className="w-4 h-4" aria-hidden />
            <span className="text-xs">Vendre</span>
          </Button>
        </div>

        {/* Recherche */}
        <div className="mt-3 flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Marque, modele (ex: Toyota Prado)..."
              className="w-full h-11 pl-10 pr-8 rounded-full border border-input bg-card text-sm outline-none focus:ring-2 focus:ring-ring"
              aria-label="Rechercher un vehicule"
            />
            {q && (
              <button onClick={() => setQ("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" aria-label="Effacer la recherche">
                <X className="w-4 h-4" aria-hidden />
              </button>
            )}
          </div>
          <Button
            variant="outline"
            className="h-11 px-3 touch-target shrink-0"
            onClick={() => setFilterOpen(true)}
            aria-label="Filtres avances"
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden />
            <span className="text-xs ml-1 hidden sm:inline">Filtres</span>
          </Button>
        </div>

        {/* Tri */}
        <div className="mt-2.5 flex gap-1.5 overflow-x-auto no-scrollbar" role="radiogroup" aria-label="Trier">
          {([
            ["recent", "Plus recentes"],
            ["price_asc", "Prix croissant"],
            ["price_desc", "Prix decroissant"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              role="radio"
              aria-checked={sort === key}
              onClick={() => setSort(key)}
              className={`shrink-0 px-3.5 h-9 rounded-full border text-xs font-semibold transition-colors ${
                sort === key ? "bg-[#1b53db] text-white border-transparent" : "bg-card text-muted-foreground border-border"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Mes annonces */}
        {user && (mine.length > 0 || mineLoading) && (
          <section className="mt-4 rounded-2xl border border-border bg-card shadow-card overflow-hidden" aria-label="Mes annonces">
            <button
              onClick={() => setMineOpen((v) => !v)}
              className="w-full flex items-center gap-2 px-3.5 h-12 text-left"
              aria-expanded={mineOpen}
            >
              <Tag className="w-4 h-4 text-[#f5b301] shrink-0" aria-hidden />
              <span className="text-sm font-bold flex-1 min-w-0 truncate">Mes annonces</span>
              {pendingCount > 0 && (
                <span className="shrink-0 px-2 py-0.5 rounded-full bg-[#f5b301]/15 text-[#7a5800] dark:text-[#ffd44d] border border-[#f5b301]/30 text-[10px] font-bold">
                  {pendingCount} en validation
                </span>
              )}
              <span className="shrink-0 text-xs text-muted-foreground">{mine.length}</span>
            </button>
            {mineOpen && (
              <div className="border-t border-border max-h-72 overflow-y-auto styled-scroll">
                {mineLoading ? (
                  <div className="p-4 flex justify-center" aria-hidden>
                    <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <ul className="divide-y divide-border list-none">
                    {mine.map((c) => (
                      <li key={c.id} className="px-3 py-2.5 flex items-center gap-3">
                        <span className="w-12 h-12 rounded-xl bg-muted overflow-hidden shrink-0" aria-hidden>
                          {c.imageUrl ? (
                            <img src={c.imageUrl} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <span className="w-full h-full flex items-center justify-center text-muted-foreground">
                              <CarFront className="w-5 h-5" />
                            </span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[12.5px] font-semibold truncate">{c.title}</span>
                            <ModerationBadge status={c.moderation?.status || "PENDING"} className="shrink-0" />
                          </span>
                          <span className="block text-[10.5px] text-muted-foreground mt-0.5">
                            {formatCDF(c.price)} · {timeAgo(c.createdAt)}
                          </span>
                          {c.moderation?.status === "REJECTED" && c.moderation.note && (
                            <span className="mt-1 flex items-start gap-1 text-[10px] text-[#e5352b] leading-snug">
                              <CircleAlert className="w-3 h-3 shrink-0 mt-0.5" aria-hidden />
                              <span className="min-w-0">{c.moderation.note}</span>
                            </span>
                          )}
                          {c.moderation?.status === "PENDING" && (
                            <span className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                              <Clock3 className="w-3 h-3 shrink-0" aria-hidden /> Verification en cours par l&apos;equipe
                            </span>
                          )}
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {c.status === "AVAILABLE" && c.moderation?.status === "APPROVED" && (
                            <button
                              onClick={() => markSold(c.id)}
                              disabled={busyId === c.id}
                              className="h-8 px-2.5 rounded-lg border border-[#1a9e5c]/40 text-[#1a9e5c] text-[10.5px] font-semibold hover:bg-[#1a9e5c]/10 disabled:opacity-50 flex items-center gap-1"
                              aria-label={`Marquer ${c.title} comme vendu`}
                            >
                              {busyId === c.id ? <Loader2 className="w-3 h-3 animate-spin" aria-hidden /> : <CircleCheck className="w-3 h-3" aria-hidden />}
                              Vendu
                            </button>
                          )}
                          <button
                            onClick={() => removeListing(c.id)}
                            disabled={busyId === c.id}
                            className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-[#e5352b] hover:border-[#e5352b]/40 disabled:opacity-50"
                            aria-label={`Supprimer l'annonce ${c.title}`}
                          >
                            {busyId === c.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : <Trash2 className="w-3.5 h-3.5" aria-hidden />}
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        )}

        <p className="mt-3 text-xs text-muted-foreground" aria-live="polite">
          {loading ? "Chargement du catalogue..." : `${count} vehicule${count > 1 ? "s" : ""} disponible${count > 1 ? "s" : ""}`}
        </p>

        {/* Grille catalogue */}
        {loading ? (
          <div className="mt-2 grid grid-cols-2 gap-3" aria-hidden>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-border bg-card overflow-hidden shimmer h-[248px]" />
            ))}
          </div>
        ) : cars.length === 0 ? (
          <EmptyState
            icon={CarFront}
            title="Aucun vehicule trouve"
            text="Essayez d'elargir vos filtres ou de modifier votre recherche. De nouveaux vehicules valides sont ajoutes chaque jour."
            action="Reinitialiser"
            onAction={() => {
              setQ("");
              setAppliedFilters({ condition: "ALL", brand: "ALL", maxPrice: 80000000 });
            }}
          />
        ) : (
          <ul className="mt-2 grid grid-cols-2 gap-3 list-none" aria-label="Liste des vehicules">
            {cars.map((car) => (
              <li key={car.id} className="rounded-2xl border border-border bg-card overflow-hidden shadow-card hover:scale-[1.015] transition-transform">
                <div className="relative">
                  <button onClick={() => openCar(car.id)} className="block w-full h-32 sm:h-36 bg-muted relative" aria-label={`Voir la fiche : ${car.title}`}>
                    {car.imageUrl ? (
                      <img src={car.imageUrl} alt={`Photo : ${car.title}`} loading="lazy" className="w-full h-full object-cover" />
                    ) : (
                      <span className="w-full h-full flex items-center justify-center text-muted-foreground">
                        <CarFront className="w-9 h-9" aria-hidden />
                      </span>
                    )}
                    <span className="absolute top-2 left-2 flex gap-1 max-w-[85%]">
                      <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold ${car.condition === "NEW" ? "bg-[#1a9e5c] text-white" : "bg-[#f5b301] text-[#0a1330]"}`}>
                        {car.condition === "NEW" ? "NEUF" : "OCCASION"}
                      </span>
                      {car.verified && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#1a9e5c] px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                          <BadgeCheck className="w-3 h-3" aria-hidden /> Vérifié
                        </span>
                      )}
                    </span>
                  </button>
                  <button
                    onClick={() => toggleFav(car.id)}
                    className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/35 backdrop-blur flex items-center justify-center"
                    aria-label={favorites.includes(car.id) ? "Retirer des favoris" : "Ajouter aux favoris"}
                    aria-pressed={favorites.includes(car.id)}
                  >
                    <Heart className={`w-4 h-4 transition-colors ${favorites.includes(car.id) ? "fill-[#e5352b] text-[#e5352b]" : "text-white"}`} aria-hidden />
                  </button>
                </div>
                <button onClick={() => openCar(car.id)} className="w-full text-left p-3">
                  {/* Prix mis en avant, bleu roi de la maquette Kosalisa */}
                  <p className="text-[15px] font-extrabold text-[#1b53db] dark:text-[#5e9bff]">{formatCDF(car.price)}</p>
                  <p className="text-[13px] font-semibold truncate mt-0.5">{car.title}</p>
                  {/* Pastilles de specifications : annee, kilometrage, carburant */}
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10.5px] text-muted-foreground">
                      <CalendarDays className="w-3 h-3" aria-hidden /> {car.year}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10.5px] text-muted-foreground">
                      <Gauge className="w-3 h-3" aria-hidden /> {(car.mileage / 1000).toFixed(0)}k km
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10.5px] text-muted-foreground">
                      <Fuel className="w-3 h-3" aria-hidden /> {car.fuel === "ESSENCE" ? "Essence" : car.fuel === "DIESEL" ? "Diesel" : car.fuel.toLowerCase()}
                    </span>
                  </div>
                  <p className="mt-1.5 flex items-center gap-1 text-[10.5px] text-muted-foreground min-w-0">
                    <MapPin className="w-3.5 h-3.5 text-[#1b53db] dark:text-[#5e9bff] shrink-0" aria-hidden />
                    <span className="truncate">{car.commune || car.city}</span>
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground min-w-0">
                    <span className="truncate">Par {car.sellerName || "Vendeur Kosalisa"}</span>
                    {car.verified && (
                      <span className="inline-flex items-center gap-0.5 text-[#1a9e5c] shrink-0" aria-label="Vendeur verifié Kosalisa">
                        <BadgeCheck className="w-3 h-3" aria-hidden />
                      </span>
                    )}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}

        <FooterSignature className="max-w-xl" />
      </div>

      {/* Filtres */}
      <Drawer open={filterOpen} onOpenChange={setFilterOpen}>
        <DrawerContent>
          <div className="mx-auto w-full max-w-md px-5 pb-8 safe-bottom">
            <DrawerHeader className="px-0">
              <DrawerTitle className="text-lg font-bold">Filtres avances</DrawerTitle>
              <DrawerDescription className="sr-only">
                Affinez la recherche : état du véhicule, marque, budget, année et commune.
              </DrawerDescription>
            </DrawerHeader>
            <div className="space-y-5">
              <div>
                <p className="text-sm font-medium mb-2">Etat du vehicule</p>
                <div className="flex gap-1.5">
                  {([
                    ["ALL", "Tous"],
                    ["NEW", "Neuf"],
                    ["USED", "Occasion"],
                  ] as const).map(([k, l]) => (
                    <button
                      key={k}
                      onClick={() => setCondition(k)}
                      className={`flex-1 h-9 rounded-full border text-xs font-semibold transition-colors ${condition === k ? "bg-[#1b53db] text-white border-transparent" : "bg-card text-muted-foreground border-border"}`}
                      aria-pressed={condition === k}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="filter-brand" className="text-sm font-medium">Marque</label>
                <select
                  id="filter-brand"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="mt-1.5 w-full h-11 rounded-xl border border-input bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="ALL">Toutes les marques</option>
                  {BRANDS.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>
              <div>
                <div className="flex justify-between items-baseline">
                  <p className="text-sm font-medium">Prix maximum</p>
                  <p className="text-sm font-bold text-[#2d7ff0]">{formatCDF(maxPrice)}</p>
                </div>
                <Slider
                  className="mt-3"
                  min={1000000}
                  max={80000000}
                  step={1000000}
                  value={[maxPrice]}
                  onValueChange={(v: number[]) => setMaxPrice(v[0])}
                  aria-label="Prix maximum"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <Button
                  variant="outline"
                  className="flex-1 h-11 touch-target"
                  onClick={() => {
                    setCondition("ALL");
                    setBrand("ALL");
                    setMaxPrice(80000000);
                  }}
                >
                  Reinitialiser
                </Button>
                <Button
                  className="flex-1 h-11 touch-target font-semibold"
                  onClick={() => {
                    setAppliedFilters({ condition, brand, maxPrice });
                    setFilterOpen(false);
                  }}
                >
                  Appliquer les filtres
                </Button>
              </div>
            </div>
          </div>
        </DrawerContent>
      </Drawer>

      {/* Espace vendeur : statistiques et gestion des annonces */}
      <SellerDashboard
        open={dashOpen}
        onOpenChange={setDashOpen}
        onRefresh={() => {
          fetchCars();
          fetchMine();
        }}
      />
    </div>
  );
}
