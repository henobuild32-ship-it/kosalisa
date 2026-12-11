"use client";

// Kosalisa - Console d'administration (espace isole, aucune entree visible dans l'app publique)
// (c) HenoBuild Entreprise - Tous droits reserves.
// Securite : acces par identifiants + OTP 2FA uniquement, session 15 min.
import { useCallback, useEffect, useState } from "react";
import {
  LayoutDashboard,
  Users,
  FileCheck,
  CarFront,
  Wallet,
  Radio,
  Star,
  MessageSquare,
  Settings2,
  Megaphone,
  ScrollText,
  LogOut,
  ShieldCheck,
  Timer,
  Search,
  Loader2,
  Ban,
  PauseCircle,
  PlayCircle,
  CheckCircle2,
  XCircle,
  BadgeCheck,
  EyeOff,
  Undo2,
  Trash2,
  Send,
  Clock3,
  ChevronDown,
  ChevronUp,
  MapPin,
  FileText,
} from "lucide-react";
import { toast } from "sonner";
import { AreaChart, Area, XAxis, YAxis, Tooltip as ChartTooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useApp } from "@/stores/app-store";
import { api, ApiError, formatCDF, timeAgo } from "@/lib/client/api";
import NotifEngine from "@/components/kosalisa/NotifEngine";
import NotifBanner from "@/components/kosalisa/NotifBanner";
import { RatingStars, StatusBadge } from "@/components/kosalisa/shared";
import type { AdminStatsDTO, AdminUserDTO, AuditDTO, CarDTO, KosalisaSettingsDTO, MessageDTO, OrderDTO, RentalDTO, RideDTO, WithdrawalDTO } from "@/types";

type AdminTab = "dashboard" | "dispatch" | "users" | "kyc" | "cars" | "finances" | "messages" | "settings" | "notify" | "audit";

const TABS: { key: AdminTab; label: string; icon: typeof Users }[] = [
  { key: "dashboard", label: "Tableau de bord", icon: LayoutDashboard },
  { key: "dispatch", label: "Dispatching", icon: Radio },
  { key: "users", label: "Utilisateurs", icon: Users },
  { key: "kyc", label: "Verification KYC", icon: FileCheck },
  { key: "cars", label: "Annonces", icon: CarFront },
  { key: "finances", label: "Finances", icon: Wallet },
  { key: "messages", label: "Messagerie", icon: MessageSquare },
  { key: "settings", label: "Tarification", icon: Settings2 },
  { key: "notify", label: "Notifications", icon: Megaphone },
  { key: "audit", label: "Journal d'audit", icon: ScrollText },
];

interface ModerationCounts {
  PENDING: number;
  APPROVED: number;
  REJECTED: number;
  ALL: number;
}
const ZERO_COUNTS: ModerationCounts = { PENDING: 0, APPROVED: 0, REJECTED: 0, ALL: 0 };

interface KycEntry {
  id: string;
  name: string | null;
  email: string;
  phone: string | null;
  role: string;
  kycStatus: string | null;
  kycNote: string | null;
  documents?: { type: string; fileName: string; uploadedAt?: string }[];
  createdAt: string;
}

const ROLE_LABELS: Record<string, string> = {
  CLIENT: "Client",
  DRIVER: "Chauffeur",
  SELLER: "Vendeur",
  ADMIN: "Administrateur",
};

function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

interface DispatchDriver {
  id: string;
  name: string | null;
  phone: string | null;
  online: boolean;
  rating: number;
  kycStatus: string | null;
  walletBalance: number;
  currentRideId: string | null;
  currentRideStatus: string | null;
  currentRideDest: string | null;
}

const RIDE_STATUS_LABELS: Record<string, string> = {
  SEARCHING: "Recherche de chauffeur",
  ACCEPTED: "Chauffeur en route",
  ARRIVED: "Chauffeur arrive",
  IN_PROGRESS: "En cours",
};

/** Libelle de statut de course pour l'affichage compact du dispatching. */
function rideStatusLabel(status: string | null): string {
  if (!status) return "";
  return RIDE_STATUS_LABELS[status] ?? status;
}

export default function AdminApp() {
  const setAdminActive = useApp((s) => s.setAdminActive);
  const [tab, setTab] = useState<AdminTab>("dashboard");
  const [elapsed, setElapsed] = useState(0);
  const [carCounts, setCarCounts] = useState<ModerationCounts>(ZERO_COUNTS);
  const [kycPending, setKycPending] = useState(0);
  // Filtres persistants : conserver la recherche utilisateurs et le filtre de moderation
  // quand on quitte puis revient sur un onglet.
  const [usersQuery, setUsersQuery] = useState("");
  const [moderationFilter, setModerationFilter] = useState<ModerationFilter>("PENDING");

  // Compteurs temps reel : badge de l'onglet Annonces + badge de l'onglet Verification KYC
  const refreshCarCounts = useCallback(() => {
    api<{ counts: ModerationCounts }>("/api/admin/cars")
      .then((d) => setCarCounts(d.counts ?? ZERO_COUNTS))
      .catch(() => undefined);
    api<{ pending: KycEntry[] }>("/api/admin/kyc?status=PENDING")
      .then((d) => setKycPending((d.pending ?? []).length))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshCarCounts();
    const iv = setInterval(refreshCarCounts, 60000);
    return () => clearInterval(iv);
  }, [refreshCarCounts, tab]);

  // Countdown session (15 min) + verification continue
  useEffect(() => {
    const start = Date.now();
    const iv = setInterval(async () => {
      const mins = Math.floor((Date.now() - start) / 60000);
      setElapsed(mins);
      if (mins >= 15) {
        await api("/api/admin/logout", { method: "POST" }).catch(() => undefined);
        setAdminActive(false);
        toast.warning("Session administrateur expiree (15 min d'inactivite).");
        return;
      }
      try {
        await api("/api/admin/session");
      } catch {
        setAdminActive(false);
        toast.warning("Session administrateur invalide. Reconnexion requise.");
      }
    }, 30000);
    return () => clearInterval(iv);
  }, [setAdminActive]);

  const logout = async () => {
    await api("/api/admin/logout", { method: "POST" }).catch(() => undefined);
    setAdminActive(false);
    toast.info("Session administrateur fermee.");
  };

  return (
    <div className="dark min-h-dvh bg-[#060b1f] text-[#edf1ff] flex flex-col" role="main" aria-label="Console d'administration Kosalisa">
      {/* Canal in-app : les SOS et litiges arrivent en banniere haute priorite,
          meme visuel que les 3 autres interfaces (coherence 4 interfaces). */}
      <NotifEngine />
      <NotifBanner />
      {/* Barre superieure */}
      <header className="sticky top-0 z-30 glass safe-top border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center gap-3">
          <span className="w-8 h-8 rounded-lg brand-gradient flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4.5 h-4.5 text-[#f5b301]" aria-hidden />
          </span>
          <div className="mr-auto">
            <p className="font-bold text-sm leading-tight">Kosalisa Admin</p>
            <p className="text-[10px] text-white/50">HenoBuild Entreprise — acces restreint</p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-white/60 border border-white/15 rounded-full px-2.5 py-1">
            <Timer className="w-3.5 h-3.5" aria-hidden /> {15 - elapsed} min
          </span>
          <Button variant="outline" size="sm" onClick={logout} className="border-white/20 text-white hover:bg-white/10 touch-target">
            <LogOut className="w-4 h-4" aria-hidden /> Quitter
          </Button>
        </div>
        {/* Onglets */}
        <nav className="max-w-6xl mx-auto px-2 pb-2 flex gap-1 overflow-x-auto no-scrollbar" aria-label="Sections d'administration">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              aria-current={tab === key ? "true" : undefined}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 h-9 rounded-lg text-xs font-medium transition-colors ${
                tab === key ? "bg-[#2d7ff0] text-white" : "text-white/60 hover:bg-white/8"
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden /> {label}
              {key === "cars" && carCounts.PENDING > 0 && (
                <span
                  className="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#f5b301] text-[#0a1330] text-[10px] font-extrabold flex items-center justify-center"
                  aria-label={`${carCounts.PENDING} annonces en attente de validation`}
                >
                  {carCounts.PENDING}
                </span>
              )}
              {key === "kyc" && kycPending > 0 && (
                <span
                  className="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#f5b301] text-[#0a1330] text-[10px] font-extrabold flex items-center justify-center"
                  aria-label={`${kycPending} verifications KYC en attente`}
                >
                  {kycPending}
                </span>
              )}
            </button>
          ))}
        </nav>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-5 pb-16">
        {tab === "dashboard" && <DashboardTab onOpenModeration={() => setTab("cars")} onOpenFinances={() => setTab("finances")} />}
        {tab === "dispatch" && <DispatchingTab />}
        {tab === "users" && <UsersTab query={usersQuery} onQueryChange={setUsersQuery} />}
        {tab === "kyc" && <KycTab />}
        {tab === "cars" && (
          <CarsTab filter={moderationFilter} onFilterChange={setModerationFilter} onCountsChanged={refreshCarCounts} />
        )}
        {tab === "finances" && <FinancesTab />}
        {tab === "messages" && <MessagesTab />}
        {tab === "settings" && <SettingsTab />}
        {tab === "notify" && <NotifyTab />}
        {tab === "audit" && <AuditTab />}
        <p className="mt-10 text-center text-[10px] text-white/40">
          © HenoBuild Entreprise — Tous droits reserves. Kosalisa™ est une marque deposee de HenoBuild Entreprise.
        </p>
      </main>
    </div>
  );
}

/* ---------------- Dashboard ---------------- */
function DashboardTab({ onOpenModeration, onOpenFinances }: { onOpenModeration: () => void; onOpenFinances: () => void }) {
  const [stats, setStats] = useState<AdminStatsDTO | null>(null);

  useEffect(() => {
    api<AdminStatsDTO>("/api/admin/stats").then(setStats).catch(() => toast.error("Statistiques indisponibles."));
  }, []);

  if (!stats) return <LoadingBlock />;

  const kpis = [
    { label: "Utilisateurs", value: String(stats.users), sub: `${stats.clients} clients · ${stats.drivers} chauffeurs · ${stats.sellers} vendeurs` },
    { label: "Annonces", value: String(stats.cars), sub: `${stats.pendingCars} en attente de validation · ${stats.pendingKyc} KYC` },
    { label: "Revenu courses VTC", value: formatCDF(stats.revenueRides), sub: `${stats.rides} courses` },
    { label: "Revenu ventes", value: formatCDF(stats.revenueOrders), sub: `${stats.orders} commandes` },
    { label: "Revenu locations", value: formatCDF(stats.revenueRentals), sub: `${stats.rentals} locations` },
    { label: "Commission totale", value: formatCDF(stats.commissionTotal), sub: "Toutes activites" },
  ];

  return (
    <div>
      <h1 className="text-lg font-bold mb-1">Tableau de bord analytique</h1>
      <p className="text-xs text-white/50">Vue consolidate des 7 derniers jours.</p>

      {stats.pendingCars > 0 && (
        <button
          onClick={onOpenModeration}
          className="mt-4 w-full flex items-center gap-3 rounded-2xl border border-[#f5b301]/40 bg-[#f5b301]/10 px-4 py-3 text-left hover:bg-[#f5b301]/15 transition-colors"
          aria-label={`${stats.pendingCars} annonces attendent votre validation`}
        >
          <Clock3 className="w-5 h-5 text-[#f5b301] shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-[#f5b301]">{stats.pendingCars} annonce{stats.pendingCars > 1 ? "s" : ""} attend{stats.pendingCars > 1 ? "ent" : ""} votre validation</span>
            <span className="block text-[11px] text-white/60">Examinez les vehicules soumis avant leur publication dans le catalogue.</span>
          </span>
          <ChevronDown className="w-4 h-4 text-[#f5b301] -rotate-90 shrink-0" aria-hidden />
        </button>
      )}

      {stats.pendingWithdrawals > 0 && (
        <button
          onClick={onOpenFinances}
          className="mt-2.5 w-full flex items-center gap-3 rounded-2xl border border-[#f5b301]/40 bg-[#f5b301]/10 px-4 py-3 text-left hover:bg-[#f5b301]/15 transition-colors"
          aria-label={`${stats.pendingWithdrawals} demandes de retrait a valider`}
        >
          <Wallet className="w-5 h-5 text-[#f5b301] shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-[#f5b301]">{stats.pendingWithdrawals} demande{stats.pendingWithdrawals > 1 ? "s" : ""} de retrait a valider</span>
            <span className="block text-[11px] text-white/60">Traitez les retraits Mobile Money des chauffeurs depuis l&apos;onglet Finances.</span>
          </span>
          <ChevronDown className="w-4 h-4 text-[#f5b301] -rotate-90 shrink-0" aria-hidden />
        </button>
      )}

      <div className="mt-4 grid grid-cols-2 md:grid-cols-3 gap-2.5">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-2xl border border-white/10 bg-white/5 p-3.5">
            <p className="text-[11px] text-white/55">{k.label}</p>
            <p className="mt-1 text-lg font-extrabold tracking-tight">{k.value}</p>
            <p className="text-[10px] text-white/40 mt-0.5">{k.sub}</p>
          </div>
        ))}
      </div>

      <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-4">
        <p className="text-sm font-semibold mb-3">Activite (7 jours)</p>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={stats.revenueSeries}>
              <defs>
                <linearGradient id="gRide" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f5b301" stopOpacity={0.5} />
                  <stop offset="100%" stopColor="#f5b301" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gOrder" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2d7ff0" stopOpacity={0.5} />
                  <stop offset="100%" stopColor="#2d7ff0" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gRent" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2fbf77" stopOpacity={0.5} />
                  <stop offset="100%" stopColor="#2fbf77" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: "rgba(255,255,255,0.5)", fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "rgba(255,255,255,0.5)", fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} width={28} />
              <ChartTooltip contentStyle={{ background: "#0c1633", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 12, fontSize: 12 }} />
              <Area type="monotone" dataKey="rides" name="Courses" stroke="#f5b301" fill="url(#gRide)" strokeWidth={2} />
              <Area type="monotone" dataKey="orders" name="Ventes" stroke="#2d7ff0" fill="url(#gOrder)" strokeWidth={2} />
              <Area type="monotone" dataKey="rentals" name="Locations" stroke="#2fbf77" fill="url(#gRent)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Dispatching temps reel ---------------- */
function DispatchingTab() {
  const [drivers, setDrivers] = useState<DispatchDriver[] | null>(null);
  const [rides, setRides] = useState<RideDTO[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Actions critiques en deux etapes
  const [suspendFor, setSuspendFor] = useState<DispatchDriver | null>(null);
  const [rideToCancel, setRideToCancel] = useState<RideDTO | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<{ drivers: DispatchDriver[]; activeRides: RideDTO[] }>("/api/admin/dispatch");
      setDrivers(d.drivers || []);
      setRides(d.activeRides || []);
    } catch {
      toast.error("Situation du dispatching indisponible.");
    }
  }, []);

  // Actualisation automatique toutes les 10 secondes tant que l'onglet est affiche
  useEffect(() => {
    load();
    const iv = setInterval(load, 10000);
    return () => clearInterval(iv);
  }, [load]);

  const suspend = async (driver: DispatchDriver) => {
    setBusyId(driver.id);
    try {
      await api(`/api/admin/users/${driver.id}`, { method: "PATCH", body: { action: "suspend" } });
      toast.success(`Chauffeur ${driver.name || "selectionne"} suspendu.`);
      setSuspendFor(null);
      load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action impossible.");
    } finally {
      setBusyId(null);
    }
  };

  const cancelRide = async (ride: RideDTO) => {
    setBusyId(ride.id);
    try {
      await api(`/api/admin/rides/${ride.id}`, { method: "PATCH", body: { action: "CANCEL" } });
      toast.success("Course annulee : le passager et le chauffeur ont ete notifies.");
      setRideToCancel(null);
      load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action impossible.");
    } finally {
      setBusyId(null);
    }
  };

  const onlineDrivers = (drivers || []).filter((d) => d.online);
  const offlineDrivers = (drivers || []).filter((d) => !d.online);

  const renderDriverCard = (d: DispatchDriver) => {
    const busy = busyId === d.id;
    return (
      <div key={d.id} className="rounded-2xl border border-white/10 bg-white/5 p-3.5 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${d.online ? "bg-[#2fbf77] shadow-[0_0_6px_rgba(47,191,119,0.7)]" : "bg-white/25"}`}
            aria-hidden
          />
          <p className="font-semibold text-sm truncate min-w-0">{d.name || "Chauffeur"}</p>
          <span
            className={`ml-auto shrink-0 px-1.5 py-0.5 rounded-full border text-[9.5px] font-bold ${
              d.kycStatus === "APPROVED" ? "bg-[#2fbf77]/15 text-[#2fbf77] border-[#2fbf77]/30" : "bg-[#f5b301]/15 text-[#f5b301] border-[#f5b301]/30"
            }`}
          >
            {d.kycStatus === "APPROVED" ? "KYC OK" : d.kycStatus === "PENDING" ? "KYC en attente" : "KYC non verifie"}
          </span>
        </div>
        <div className="mt-2">
          {d.rating > 0 ? (
            <RatingStars value={d.rating} />
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-white/55" aria-label="Chauffeur pas encore note">
              <Star className="w-3.5 h-3.5 text-[#f5b301]" aria-hidden /> Pas encore note
            </span>
          )}
        </div>
        <p className="mt-1.5 text-[11px] text-white/50 truncate">{d.phone || "Telephone non renseigne"}</p>
        {d.currentRideId && d.currentRideDest && (
          <p className="mt-1.5 text-[11px] text-[#7ea6ff] flex items-center gap-1.5 min-w-0">
            <MapPin className="w-3 h-3 shrink-0" aria-hidden />
            <span className="truncate">
              Course en cours : {d.currentRideDest} ({rideStatusLabel(d.currentRideStatus)})
            </span>
          </p>
        )}
        <Button
          variant="outline"
          onClick={() => setSuspendFor(d)}
          disabled={busy}
          className="mt-3 w-full h-9 border-[#f5b301]/40 text-[#f5b301] hover:bg-[#f5b301]/10 text-xs touch-target"
          aria-label={`Suspendre le chauffeur ${d.name || ""}`}
        >
          <PauseCircle className="w-3.5 h-3.5" aria-hidden /> Suspendre
        </Button>
      </div>
    );
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-lg font-bold">Dispatching temps reel</h1>
        <span className="inline-flex items-center gap-1.5 text-[10.5px] text-white/45 border border-white/15 rounded-full px-2.5 py-1">
          <span className="w-1.5 h-1.5 rounded-full bg-[#2fbf77] animate-pulse" aria-hidden /> Actualise toutes les 10 s
        </span>
      </div>
      <p className="text-xs text-white/50 mt-1">
        Suivi operationnel des chauffeurs et des courses actives. Une action de suspension ou d&apos;annulation reste confirmee en deux etapes.
      </p>

      {/* Chauffeurs */}
      <p className="text-sm font-semibold mt-5 mb-2 text-white/70">
        Chauffeurs en ligne ({onlineDrivers.length})
      </p>
      {drivers === null ? (
        <SkeletonList rows={3} />
      ) : onlineDrivers.length === 0 ? (
        <div className="py-10 text-center">
          <Radio className="w-9 h-9 text-white/25 mx-auto" aria-hidden />
          <p className="mt-3 text-sm text-white/60">Aucun chauffeur en ligne pour le moment.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">{onlineDrivers.map(renderDriverCard)}</div>
      )}

      <details className="mt-4">
        <summary className="cursor-pointer text-sm font-semibold text-white/60 select-none" aria-label="Afficher les chauffeurs hors ligne">
          Chauffeurs hors ligne ({offlineDrivers.length})
        </summary>
        {drivers !== null && offlineDrivers.length > 0 && (
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-96 overflow-y-auto styled-scroll pr-1">
            {offlineDrivers.map(renderDriverCard)}
          </div>
        )}
      </details>

      {/* Courses actives */}
      <p className="text-sm font-semibold mt-6 mb-2 text-white/70">Courses actives ({rides?.length ?? 0})</p>
      {rides === null ? (
        <SkeletonList rows={3} />
      ) : rides.length === 0 ? (
        <div className="py-10 text-center">
          <CheckCircle2 className="w-9 h-9 text-[#2fbf77] mx-auto" aria-hidden />
          <p className="mt-3 text-sm text-white/60">Aucune course active. Le reseau est calme.</p>
        </div>
      ) : (
        <ul className="space-y-2 max-h-96 overflow-y-auto styled-scroll pr-1" aria-label="Courses actives">
          {rides.map((r) => {
            const busy = busyId === r.id;
            return (
              <li key={r.id} className="rounded-2xl border border-white/10 bg-white/5 p-3.5">
                <div className="flex items-start gap-3 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <StatusBadge status={r.status} />
                      <span className="text-[10.5px] text-white/45">{timeAgo(r.createdAt)}</span>
                    </div>
                    <p className="mt-1.5 text-xs font-medium truncate min-w-0">
                      {r.pickupLabel} → {r.destLabel}
                    </p>
                    <p className="text-[11px] text-white/50 mt-0.5">
                      Passager : {r.passengerName || "—"} → Chauffeur : {r.driverName || "en recherche"}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[13px] font-bold text-[#f5b301]">{formatCDF(r.price)}</p>
                    <Button
                      variant="outline"
                      onClick={() => setRideToCancel(r)}
                      disabled={busy}
                      className="mt-2 h-9 px-3 border-[#ff5c52]/40 text-[#ff5c52] hover:bg-[#ff5c52]/10 text-xs touch-target"
                      aria-label={`Annuler la course de ${r.pickupLabel} vers ${r.destLabel}`}
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : <XCircle className="w-3.5 h-3.5" aria-hidden />} Annuler la course
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Confirmation : suspension d'un chauffeur */}
      <ConfirmDialog
        open={suspendFor !== null}
        onOpenChange={(o) => !o && setSuspendFor(null)}
        title="Confirmer la suspension"
        description="Cette action est reversible mais immediete. Verifiez le chauffeur concerne."
        busy={busyId === suspendFor?.id}
        confirmLabel="Suspendre le chauffeur"
        onConfirm={() => suspendFor && suspend(suspendFor)}
      >
        <ul className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-1.5 text-xs text-white/75">
          <li>
            Chauffeur : <span className="font-semibold text-white">{suspendFor?.name || "—"}</span>
          </li>
          <li>
            Telephone : <span className="font-semibold text-white">{suspendFor?.phone || "non renseigne"}</span>
          </li>
          <li className="text-[#f5b301]">Consequence : le chauffeur ne pourra plus recevoir de courses ni se connecter jusqu&apos;a sa reactivation.</li>
        </ul>
      </ConfirmDialog>

      {/* Confirmation : annulation d'une course */}
      <ConfirmDialog
        open={rideToCancel !== null}
        onOpenChange={(o) => !o && setRideToCancel(null)}
        title="Confirmer l'annulation de la course"
        description="Le passager et le chauffeur seront notifies immediatement. Cette action est definitive."
        busy={busyId === rideToCancel?.id}
        confirmLabel="Annuler la course"
        onConfirm={() => rideToCancel && cancelRide(rideToCancel)}
      >
        <ul className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-1.5 text-xs text-white/75">
          <li>
            Trajet : <span className="font-semibold text-white">{rideToCancel?.pickupLabel} → {rideToCancel?.destLabel}</span>
          </li>
          <li>
            Passager : <span className="font-semibold text-white">{rideToCancel?.passengerName || "—"}</span>
          </li>
          <li>
            Chauffeur : <span className="font-semibold text-white">{rideToCancel?.driverName || "en recherche"}</span>
          </li>
          <li>
            Prix : <span className="font-semibold text-[#f5b301]">{rideToCancel ? formatCDF(rideToCancel.price) : "—"}</span>
          </li>
        </ul>
      </ConfirmDialog>
    </div>
  );
}

/* ---------------- Utilisateurs ---------------- */
type UserAction = "suspend" | "ban" | "activate";

/** Consequence claire annoncee a l'operateur avant confirmation. */
function userActionConsequence(action: UserAction, user: AdminUserDTO): string {
  const isDriver = user.role === "DRIVER" || (Array.isArray(user.roles) && user.roles.includes("DRIVER"));
  const isSeller = user.role === "SELLER" || (Array.isArray(user.roles) && user.roles.includes("SELLER"));
  if (action === "suspend") {
    if (isDriver) return "Le chauffeur ne pourra plus recevoir de courses ni se connecter jusqu'a reactivation.";
    if (isSeller) return "Les annonces du vendeur seront indisponibles jusqu'a reactivation du compte.";
    return "L'utilisateur ne pourra plus se connecter jusqu'a reactivation du compte.";
  }
  if (action === "ban") return "Cette action est definitive : le compte sera banni sans possibilite de reactivation.";
  return "Le compte retrouvera l'acces complet a la plateforme Kosalisa.";
}

const USER_ACTION_META: Record<UserAction, { title: string; actionLabel: string; confirmClass: string }> = {
  suspend: {
    title: "Confirmer la suspension",
    actionLabel: "Suspendre le compte",
    confirmClass: "bg-[#f5b301] hover:bg-[#ffbe1d] text-[#0a1330]",
  },
  ban: {
    title: "Confirmer le bannissement",
    actionLabel: "Bannir definitivement",
    confirmClass: "bg-[#e5352b] hover:bg-[#ff4a40] text-white",
  },
  activate: {
    title: "Confirmer la reactivation",
    actionLabel: "Reactiver le compte",
    confirmClass: "bg-[#2fbf77] hover:bg-[#3bd188] text-white",
  },
};

function UsersTab({ query, onQueryChange }: { query: string; onQueryChange: (v: string) => void }) {
  const [users, setUsers] = useState<AdminUserDTO[]>([]);
  const [loading, setLoading] = useState(true);
  // Confirmation en deux etapes pour suspendre / bannir / reactiver
  const [confirmFor, setConfirmFor] = useState<{ user: AdminUserDTO; action: UserAction } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (search: string) => {
    setLoading(true);
    try {
      const d = await api<{ users: AdminUserDTO[] }>(`/api/admin/users?q=${encodeURIComponent(search)}`);
      setUsers(d.users || []);
    } catch {
      toast.error("Chargement impossible.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => load(query), 300);
    return () => clearTimeout(t);
  }, [query, load]);

  const act = async (user: AdminUserDTO, action: UserAction) => {
    setBusyId(user.id);
    try {
      await api(`/api/admin/users/${user.id}`, { method: "PATCH", body: { action } });
      toast.success(
        action === "suspend"
          ? `${user.name || "Utilisateur"} suspendu.`
          : action === "ban"
            ? `${user.name || "Utilisateur"} banni definitivement.`
            : `${user.name || "Utilisateur"} reactive.`
      );
      setConfirmFor(null);
      load(query);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action impossible.");
    } finally {
      setBusyId(null);
    }
  };

  const meta = confirmFor ? USER_ACTION_META[confirmFor.action] : null;

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold">Gestion des utilisateurs</h1>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/40" aria-hidden />
          <Input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Rechercher..."
            className="h-9 w-44 pl-8 bg-white/5 border-white/15 text-white placeholder:text-white/35 text-xs"
            aria-label="Rechercher un utilisateur"
          />
        </div>
      </div>
      <div className="mt-4 rounded-2xl border border-white/10 overflow-hidden max-h-[62vh] overflow-y-auto styled-scroll">
        {loading ? (
          <LoadingBlock />
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-white/5 sticky top-0">
              <tr className="text-left text-white/50">
                <th className="px-3 py-2.5 font-medium">Utilisateur</th>
                <th className="px-3 py-2.5 font-medium">Roles</th>
                <th className="px-3 py-2.5 font-medium">KYC</th>
                <th className="px-3 py-2.5 font-medium">Statut</th>
                <th className="px-3 py-2.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-3 py-2.5">
                    <p className="font-semibold">{u.name || "—"}</p>
                    <p className="text-white/45 text-[10.5px]">{u.email}</p>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {(Array.isArray(u.roles) && u.roles.length > 0 ? u.roles : [u.role]).map((r) => (
                        <span
                          key={r}
                          className="px-1.5 py-0.5 rounded-md bg-white/8 border border-white/15 text-[10px] font-semibold text-white/70 whitespace-nowrap"
                        >
                          {roleLabel(r)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">{u.kycStatus ? <StatusBadge status={u.kycStatus} /> : "—"}</td>
                  <td className="px-3 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                      u.status === "ACTIVE" ? "bg-[#2fbf77]/15 text-[#2fbf77] border-[#2fbf77]/30" : "bg-[#ff5c52]/12 text-[#ff5c52] border-[#ff5c52]/30"
                    }`}>
                      {u.status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex justify-end gap-1.5">
                      {u.status === "ACTIVE" ? (
                        <>
                          <IconBtn
                            label={`Suspendre ${u.name || u.email}`}
                            onClick={() => setConfirmFor({ user: u, action: "suspend" })}
                          >
                            <PauseCircle className="w-4 h-4 text-[#f5b301]" aria-hidden />
                          </IconBtn>
                          <IconBtn
                            label={`Bannir ${u.name || u.email}`}
                            onClick={() => setConfirmFor({ user: u, action: "ban" })}
                          >
                            <Ban className="w-4 h-4 text-[#ff5c52]" aria-hidden />
                          </IconBtn>
                        </>
                      ) : (
                        <IconBtn
                          label={`Reactiver ${u.name || u.email}`}
                          onClick={() => setConfirmFor({ user: u, action: "activate" })}
                        >
                          <PlayCircle className="w-4 h-4 text-[#2fbf77]" aria-hidden />
                        </IconBtn>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Confirmation en deux etapes : suspendre / bannir / reactiver */}
      <ConfirmDialog
        open={confirmFor !== null}
        onOpenChange={(o) => !o && setConfirmFor(null)}
        title={meta?.title ?? ""}
        description="Verifiez le recapitulatif avant de confirmer cette action sensible."
        busy={busyId === confirmFor?.user.id}
        confirmLabel={meta?.actionLabel ?? ""}
        confirmClass={meta?.confirmClass}
        onConfirm={() => confirmFor && act(confirmFor.user, confirmFor.action)}
      >
        <ul className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-1.5 text-xs text-white/75">
          <li>
            Nom : <span className="font-semibold text-white">{confirmFor?.user.name || "—"}</span>
          </li>
          <li>
            Email : <span className="font-semibold text-white">{confirmFor?.user.email}</span>
          </li>
          <li>
            Action : <span className="font-semibold text-white">{meta?.actionLabel}</span>
          </li>
          <li className="text-[#f5b301]">Consequence : {confirmFor ? userActionConsequence(confirmFor.action, confirmFor.user) : ""}</li>
        </ul>
      </ConfirmDialog>
    </div>
  );
}

/* ---------------- KYC ---------------- */
function KycTab() {
  const [pending, setPending] = useState<KycEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api<{ pending: KycEntry[] }>("/api/admin/kyc?status=PENDING");
      setPending(d.pending || []);
    } catch {
      toast.error("Chargement impossible.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (id: string, decision: "APPROVED" | "REJECTED") => {
    setBusyId(id);
    try {
      await api(`/api/admin/kyc/${id}`, { method: "PATCH", body: { decision, note: note || undefined } });
      toast.success(decision === "APPROVED" ? "KYC approuve." : "KYC rejete.");
      setNote("");
      load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action impossible.");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <LoadingBlock />;
  if (pending.length === 0)
    return (
      <div className="py-16 text-center">
        <CheckCircle2 className="w-10 h-10 text-[#2fbf77] mx-auto" aria-hidden />
        <p className="mt-3 text-sm text-white/60">Aucune verification KYC en attente.</p>
      </div>
    );

  return (
    <div>
      <h1 className="text-lg font-bold">Verification KYC des chauffeurs et vendeurs</h1>
      <p className="text-xs text-white/50 mt-1 mb-4">Controlez les documents avant d&apos;approuver l&apos;acces aux services correspondants.</p>
      <ul className="space-y-3">
        {pending.map((p) => (
          <li key={p.id} className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-semibold text-sm">{p.name || "—"}</p>
                  <span className="px-1.5 py-0.5 rounded-md bg-white/8 border border-white/15 text-[10px] font-semibold text-white/70">
                    {roleLabel(p.role)}
                  </span>
                </div>
                <p className="text-[11px] text-white/45">{p.email} · {p.phone || "sans telephone"}</p>
              </div>
              <StatusBadge status="PENDING_KYC" />
            </div>
            <ul className="mt-3 space-y-1.5">
              {(p.documents || []).map((d, i) => (
                <li key={i} className="text-[11px] text-white/60 flex items-center gap-2">
                  <FileCheck className="w-3.5 h-3.5 text-[#f5b301] shrink-0" aria-hidden /> {d.type.replace("_", " ")} — {d.fileName}
                </li>
              ))}
            </ul>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note de verification (optionnelle)"
              className="mt-3 h-9 bg-white/5 border-white/15 text-white placeholder:text-white/35 text-xs"
              aria-label="Note de verification"
            />
            <div className="mt-3 flex gap-2">
              <Button
                onClick={() => decide(p.id, "APPROVED")}
                disabled={busyId === p.id}
                className="flex-1 h-10 bg-[#2fbf77] hover:bg-[#3bd188] text-white text-xs touch-target"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden /> Approuver
              </Button>
              <Button
                variant="outline"
                onClick={() => decide(p.id, "REJECTED")}
                disabled={busyId === p.id}
                className="flex-1 h-10 border-[#ff5c52]/40 text-[#ff5c52] hover:bg-[#ff5c52]/10 text-xs touch-target"
              >
                <XCircle className="w-4 h-4" aria-hidden /> Rejeter
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- Annonces : file de validation ---------------- */
type ModerationFilter = "PENDING" | "APPROVED" | "REJECTED" | "ALL";

const MOD_FILTERS: { key: ModerationFilter; label: string }[] = [
  { key: "PENDING", label: "A valider" },
  { key: "APPROVED", label: "Publiees" },
  { key: "REJECTED", label: "Refusees" },
  { key: "ALL", label: "Toutes" },
];

function CarsTab({
  filter,
  onFilterChange,
  onCountsChanged,
}: {
  filter: ModerationFilter;
  onFilterChange: (f: ModerationFilter) => void;
  onCountsChanged: () => void;
}) {
  const [cars, setCars] = useState<CarDTO[]>([]);
  const [counts, setCounts] = useState<ModerationCounts>(ZERO_COUNTS);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // decision : { carId, mode } ; note saisie inline pour le refus
  const [rejectFor, setRejectFor] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(async (f: ModerationFilter, query: string) => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (f !== "ALL") sp.set("moderationStatus", f);
      if (query.trim()) sp.set("q", query.trim());
      const d = await api<{ cars: CarDTO[]; counts: ModerationCounts }>(`/api/admin/cars?${sp.toString()}`);
      setCars(d.cars || []);
      setCounts(d.counts ?? ZERO_COUNTS);
    } catch {
      toast.error("Chargement de la file de validation impossible.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => load(filter, q), 250);
    return () => clearTimeout(t);
  }, [filter, q, load]);

  const decide = async (car: CarDTO, action: "APPROVE" | "REJECT", reason?: string) => {
    setBusyId(car.id);
    try {
      await api(`/api/admin/cars/${car.id}`, { method: "PATCH", body: { action, note: reason || undefined } });
      toast.success(action === "APPROVE" ? `Annonce validee : "${car.title}" est desormais publiee.` : `Annonce refusee : le vendeur "${car.title}" est notifie du motif.`);
      setRejectFor(null);
      setNote("");
      load(filter, q);
      onCountsChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action impossible.");
    } finally {
      setBusyId(null);
    }
  };

  const hide = async (car: CarDTO) => {
    setBusyId(car.id);
    try {
      await api(`/api/admin/cars/${car.id}`, { method: "PATCH", body: { status: car.status === "HIDDEN" ? "AVAILABLE" : "HIDDEN" } });
      toast.info(car.status === "HIDDEN" ? "Annonce affichee a nouveau." : "Annonce masquee du catalogue.");
      load(filter, q);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action impossible.");
    } finally {
      setBusyId(null);
    }
  };

  const del = async (car: CarDTO) => {
    setBusyId(car.id);
    try {
      await api(`/api/admin/cars/${car.id}`, { method: "DELETE" });
      toast.info("Annonce supprimee definitivement.");
      setConfirmDelete(null);
      load(filter, q);
      onCountsChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Suppression impossible.");
    } finally {
      setBusyId(null);
    }
  };

  const countFor = (f: ModerationFilter) => (f === "ALL" ? counts.ALL : counts[f]);

  return (
    <div>
      <h1 className="text-lg font-bold">Validation des annonces vehicules</h1>
      <p className="text-xs text-white/50 mt-1">
        Toute annonce soumise par un vendeur passe par cette file : validez pour publier, refusez avec un motif.
      </p>

      {/* Filtres avec compteurs */}
      <div className="mt-4 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Filtre de moderation">
        {MOD_FILTERS.map(({ key, label }) => (
          <button
            key={key}
            role="radio"
            aria-checked={filter === key}
            onClick={() => onFilterChange(key)}
            className={`shrink-0 inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-semibold transition-colors ${
              filter === key
                ? key === "PENDING"
                  ? "border-[#f5b301] bg-[#f5b301]/15 text-[#f5b301]"
                  : "border-[#2d7ff0] bg-[#2d7ff0]/15 text-[#7ea6ff]"
                : "border-white/15 text-white/55 hover:bg-white/5"
            }`}
          >
            {label}
            <span
              className={`min-w-[20px] h-[18px] px-1.5 rounded-full text-[10px] font-extrabold flex items-center justify-center ${
                filter === key ? "bg-white/15" : "bg-white/8"
              }`}
            >
              {countFor(key)}
            </span>
          </button>
        ))}
      </div>

      {/* Recherche */}
      <div className="mt-3 relative max-w-xs">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/40" aria-hidden />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher (titre, marque, commune)..."
          className="h-9 w-full pl-8 bg-white/5 border-white/15 text-white placeholder:text-white/35 text-xs"
          aria-label="Rechercher une annonce"
        />
      </div>

      {/* File des annonces */}
      {loading ? (
        <LoadingBlock />
      ) : cars.length === 0 ? (
        <div className="py-16 text-center">
          <CheckCircle2 className="w-10 h-10 text-[#2fbf77] mx-auto" aria-hidden />
          <p className="mt-3 text-sm text-white/60">
            {filter === "PENDING" ? "Aucune annonce en attente. Tout est a jour." : "Aucune annonce dans cette categorie."}
          </p>
        </div>
      ) : (
        <ul className="mt-4 space-y-3 max-h-[62vh] overflow-y-auto styled-scroll pr-1" aria-label="Annonces">
          {cars.map((c) => {
            const expanded = expandedId === c.id;
            const isBusy = busyId === c.id;
            const modStatus = c.moderation?.status ?? "PENDING";
            return (
              <li key={c.id} className="rounded-2xl border border-white/10 bg-white/5 overflow-hidden">
                <div className="p-3.5">
                  <div className="flex items-start gap-3">
                    <span className="w-16 h-16 rounded-xl overflow-hidden bg-white/8 shrink-0" aria-hidden>
                      {c.imageUrl ? (
                        <img src={c.imageUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <span className="w-full h-full flex items-center justify-center text-white/40">
                          <CarFront className="w-6 h-6" />
                        </span>
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-sm truncate max-w-full">{c.title}</p>
                        <ModerationChip status={modStatus} />
                        {c.verified && <BadgeCheck className="w-3.5 h-3.5 text-[#2fbf77] shrink-0" aria-label="Verifiee" />}
                      </div>
                      <p className="text-[11px] text-white/50 mt-0.5">
                        {c.brand} {c.model} · {c.year} · {c.mileage.toLocaleString("fr-FR")} km
                      </p>
                      <p className="text-[11px] text-white/50 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3 shrink-0" aria-hidden /> {c.commune || c.city}
                      </p>
                      <p className="text-[13px] font-bold text-[#f5b301] mt-1">{formatCDF(c.price)}</p>
                      <p className="text-[10px] text-white/45 mt-1 truncate">
                        Vendeur : {c.sellerName || "—"} · soumise {timeAgo(c.createdAt)}
                      </p>
                    </div>
                    <button
                      onClick={() => setExpandedId(expanded ? null : c.id)}
                      className="w-8 h-8 rounded-lg border border-white/15 flex items-center justify-center text-white/60 hover:bg-white/10 shrink-0"
                      aria-label={expanded ? "Replier les details" : "Voir tous les details"}
                      aria-expanded={expanded}
                    >
                      {expanded ? <ChevronUp className="w-4 h-4" aria-hidden /> : <ChevronDown className="w-4 h-4" aria-hidden />}
                    </button>
                  </div>

                  {/* Details depliables */}
                  {expanded && (
                    <div className="mt-3 rounded-xl border border-white/10 bg-black/20 p-3 space-y-2 text-[11px] text-white/70">
                      {c.description && (
                        <p className="leading-relaxed flex gap-2">
                          <FileText className="w-3.5 h-3.5 text-white/40 shrink-0 mt-0.5" aria-hidden />
                          <span className="min-w-0">{c.description}</span>
                        </p>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        {c.docs.carteGrise && <DocTag label="Carte grise" />}
                        {c.docs.controleTechnique && <DocTag label="Controle technique" />}
                        {c.docs.historique && <DocTag label="Historique" />}
                        {!c.docs.carteGrise && !c.docs.controleTechnique && !c.docs.historique && (
                          <span className="text-[10.5px] text-[#f5b301]">Aucun document declare</span>
                        )}
                      </div>
                      <p>Etat : {c.condition === "NEW" ? "Neuf" : "Occasion"} · {c.fuel === "ESSENCE" ? "Essence" : c.fuel === "DIESEL" ? "Diesel" : c.fuel.toLowerCase()} · {c.transmission === "MANUELLE" ? "Manuelle" : "Automatique"}</p>
                      {modStatus === "REJECTED" && c.moderation?.note && (
                        <p className="text-[#ff6b61]">Motif du refus : {c.moderation.note}</p>
                      )}
                      {modStatus === "APPROVED" && (
                        <p className="text-white/45">Statut d&apos;affichage : {c.status === "HIDDEN" ? "masquee" : c.status === "SOLD" ? "vendue" : "visible"}</p>
                      )}
                    </div>
                  )}

                  {/* Actions selon l'etat */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {modStatus === "PENDING" && rejectFor !== c.id && (
                      <>
                        <Button
                          onClick={() => decide(c, "APPROVE")}
                          disabled={isBusy}
                          className="h-9 px-3.5 bg-[#2fbf77] hover:bg-[#3bd188] text-white text-xs touch-target"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />} Valider et publier
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => {
                            setRejectFor(c.id);
                            setNote("");
                          }}
                          disabled={isBusy}
                          className="h-9 px-3.5 border-[#ff5c52]/40 text-[#ff5c52] hover:bg-[#ff5c52]/10 text-xs touch-target"
                        >
                          <XCircle className="w-3.5 h-3.5" aria-hidden /> Refuser
                        </Button>
                      </>
                    )}

                    {modStatus === "PENDING" && rejectFor === c.id && (
                      <div className="w-full space-y-2" aria-label="Motif de refus">
                        <Input
                          autoFocus
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          maxLength={500}
                          placeholder="Motif du refus (communique au vendeur) — ex : photos non conformes, prix improbable..."
                          className="h-10 bg-white/5 border-white/15 text-white placeholder:text-white/35 text-xs"
                          aria-label="Motif du refus"
                        />
                        <div className="flex gap-2">
                          <Button
                            onClick={() => {
                              if (!note.trim()) {
                                toast.error("Le motif du refus est requis.");
                                return;
                              }
                              decide(c, "REJECT", note.trim());
                            }}
                            disabled={isBusy}
                            className="flex-1 min-w-0 h-10 bg-[#e5352b] hover:bg-[#ff4a40] text-white text-xs"
                          >
                            {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : <XCircle className="w-3.5 h-3.5" aria-hidden />} Confirmer le refus
                          </Button>
                          <Button variant="outline" onClick={() => setRejectFor(null)} disabled={isBusy} className="h-10 border-white/20 text-white/70">
                            Annuler
                          </Button>
                        </div>
                      </div>
                    )}

                    {modStatus === "APPROVED" && (
                      <>
                        <Button
                          variant="outline"
                          onClick={() => hide(c)}
                          disabled={isBusy}
                          className="h-9 px-3.5 border-white/20 text-white/75 hover:bg-white/10 text-xs touch-target"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : <EyeOff className="w-3.5 h-3.5" aria-hidden />}
                          {c.status === "HIDDEN" ? "Reafficher" : "Masquer du catalogue"}
                        </Button>
                        {confirmDelete !== c.id ? (
                          <AdminGhostBtn label="Supprimer" onClick={() => setConfirmDelete(c.id)}>
                            <Trash2 className="w-3.5 h-3.5 text-[#ff5c52]" aria-hidden /> Supprimer
                          </AdminGhostBtn>
                        ) : (
                          <span className="inline-flex items-center gap-2">
                            <AdminGhostBtn label="Confirmer la suppression" onClick={() => del(c)}>
                              <Trash2 className="w-3.5 h-3.5 text-[#ff5c52]" aria-hidden /> Confirmer
                            </AdminGhostBtn>
                            <AdminGhostBtn label="Annuler la suppression" onClick={() => setConfirmDelete(null)}>
                              Annuler
                            </AdminGhostBtn>
                          </span>
                        )}
                      </>
                    )}

                    {modStatus === "REJECTED" && (
                      <>
                        <span className="text-[10.5px] text-white/45 flex items-center gap-1.5">
                          <Clock3 className="w-3.5 h-3.5" aria-hidden /> Le vendeur peut corriger et resoumettre.
                        </span>
                        {confirmDelete !== c.id ? (
                          <AdminGhostBtn label="Supprimer l'annonce" onClick={() => setConfirmDelete(c.id)}>
                            <Trash2 className="w-3.5 h-3.5 text-[#ff5c52]" aria-hidden /> Supprimer
                          </AdminGhostBtn>
                        ) : (
                          <span className="inline-flex items-center gap-2">
                            <AdminGhostBtn label="Confirmer la suppression" onClick={() => del(c)}>
                              <Trash2 className="w-3.5 h-3.5 text-[#ff5c52]" aria-hidden /> Confirmer
                            </AdminGhostBtn>
                            <AdminGhostBtn label="Annuler la suppression" onClick={() => setConfirmDelete(null)}>
                              Annuler
                            </AdminGhostBtn>
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function ModerationChip({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    PENDING: { label: "A valider", cls: "bg-[#f5b301]/15 text-[#f5b301] border-[#f5b301]/40" },
    APPROVED: { label: "Publiee", cls: "bg-[#2fbf77]/15 text-[#2fbf77] border-[#2fbf77]/40" },
    REJECTED: { label: "Refusee", cls: "bg-[#ff5c52]/12 text-[#ff5c52] border-[#ff5c52]/40" },
  };
  const m = map[status] ?? { label: status, cls: "bg-white/8 text-white/60 border-white/20" };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${m.cls}`}>
      {m.label}
    </span>
  );
}

function DocTag({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#2fbf77]/10 border border-[#2fbf77]/30 text-[10px] font-semibold text-[#2fbf77]">
      <BadgeCheck className="w-3 h-3" aria-hidden /> {label}
    </span>
  );
}

function AdminGhostBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="h-9 px-3 rounded-lg border border-white/15 inline-flex items-center gap-1.5 text-[11px] font-medium text-white/65 hover:bg-white/10"
    >
      {children}
    </button>
  );
}

/* ---------------- Finances ---------------- */
function FinancesTab() {
  // Retraits Mobile Money a valider (auto-actualise toutes les 20 s)
  const [withdrawals, setWithdrawals] = useState<WithdrawalDTO[] | null>(null);
  const [approveFor, setApproveFor] = useState<WithdrawalDTO | null>(null);
  const [rejectFor, setRejectFor] = useState<WithdrawalDTO | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [orders, setOrders] = useState<(OrderDTO & { buyerName?: string })[]>([]);
  const [rentals, setRentals] = useState<RentalDTO[]>([]);
  const [rides, setRides] = useState<RideDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [o, r, ri] = await Promise.all([
        api<{ orders: (OrderDTO & { buyerName?: string })[] }>("/api/admin/orders"),
        api<{ rentals: RentalDTO[] }>("/api/admin/rentals"),
        api<{ rides: RideDTO[] }>("/api/admin/rides"),
      ]);
      setOrders(o.orders || []);
      setRentals(r.rentals || []);
      setRides(ri.rides || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const loadWithdrawals = useCallback(async () => {
    try {
      const d = await api<{ withdrawals: WithdrawalDTO[] }>("/api/admin/withdrawals?status=PENDING");
      setWithdrawals(d.withdrawals || []);
    } catch {
      toast.error("Chargement des retraits impossible.");
    }
  }, []);

  // Actualisation toutes les 20 s tant que l'onglet Finances est affiche
  useEffect(() => {
    loadWithdrawals();
    const iv = setInterval(loadWithdrawals, 20000);
    return () => clearInterval(iv);
  }, [loadWithdrawals]);

  const decideWithdrawal = async (w: WithdrawalDTO, action: "PAID" | "REJECTED", note?: string) => {
    setBusyId(w.id);
    try {
      await api(`/api/admin/withdrawals/${w.id}`, { method: "PATCH", body: { action, note: note || undefined } });
      toast.success(
        action === "PAID"
          ? `Retrait approuve : ${formatCDF(w.amount)} envoies au compte Mobile Money de ${w.driverName || "chauffeur"}.`
          : "Retrait rejete : le chauffeur est notifie du motif et son solde reste disponible."
      );
      setApproveFor(null);
      setRejectFor(null);
      setRejectNote("");
      loadWithdrawals();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action impossible.");
    } finally {
      setBusyId(null);
    }
  };

  const refund = async (id: string) => {
    try {
      await api(`/api/admin/orders/${id}/refund`, { method: "POST" });
      toast.success("Remboursement effectue.");
      load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action impossible.");
    }
  };

  const rentalStatus = async (id: string, status: string) => {
    try {
      await api(`/api/admin/rentals/${id}/status`, { method: "PATCH", body: { status } });
      load();
    } catch {
      toast.error("Action impossible.");
    }
  };

  if (loading) return <LoadingBlock />;

  return (
    <div>
      <h1 className="text-lg font-bold">Finances &amp; litiges</h1>
      <p className="text-xs text-white/50 mt-1">
        Retraits Mobile Money a valider, suivi des commandes de vente, des locations et des courses.
      </p>

      {/* Retraits Mobile Money a valider */}
      <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-sm font-semibold">Retraits Mobile Money a valider ({withdrawals?.length ?? 0})</p>
          <span className="text-[10px] text-white/40">Actualise toutes les 20 s</span>
        </div>
        {withdrawals === null ? (
          <LoadingBlock />
        ) : withdrawals.length === 0 ? (
          <p className="mt-3 text-xs text-white/55 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#2fbf77] shrink-0" aria-hidden /> Aucune demande de retrait en attente de validation.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-white/8 max-h-80 overflow-y-auto styled-scroll" aria-label="Retraits a valider">
            {withdrawals.map((w) => {
              const busy = busyId === w.id;
              return (
                <li key={w.id} className="py-3 flex items-center gap-3 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate min-w-0">{w.driverName || "Chauffeur"}</p>
                    <p className="text-[11px] text-white/50 truncate">
                      {w.phone} · demande {timeAgo(w.createdAt)} · Mobile Money
                    </p>
                  </div>
                  <p className="text-[13px] font-bold text-[#f5b301] shrink-0">{formatCDF(w.amount)}</p>
                  <div className="flex gap-2 shrink-0">
                    <Button
                      onClick={() => setApproveFor(w)}
                      disabled={busy}
                      className="h-9 px-3 bg-[#2fbf77] hover:bg-[#3bd188] text-white text-xs touch-target"
                      aria-label={`Approuver le retrait de ${w.driverName || "chauffeur"}`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden /> Approuver
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setRejectFor(w);
                        setRejectNote("");
                      }}
                      disabled={busy}
                      className="h-9 px-3 border-[#ff5c52]/40 text-[#ff5c52] hover:bg-[#ff5c52]/10 text-xs touch-target"
                      aria-label={`Rejeter le retrait de ${w.driverName || "chauffeur"}`}
                    >
                      <XCircle className="w-3.5 h-3.5" aria-hidden /> Rejeter
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className="text-sm font-semibold mt-5 mb-2 text-white/70">Commandes de vente ({orders.length})</p>
      <div className="rounded-2xl border border-white/10 overflow-hidden max-h-72 overflow-y-auto styled-scroll">
        <table className="w-full text-xs">
          <thead className="bg-white/5 sticky top-0">
            <tr className="text-left text-white/50">
              <th className="px-3 py-2 font-medium">Ref</th>
              <th className="px-3 py-2 font-medium">Acheteur</th>
              <th className="px-3 py-2 font-medium">Montant</th>
              <th className="px-3 py-2 font-medium">Statut</th>
              <th className="px-3 py-2 font-medium text-right">Litige</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/8">
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="px-3 py-2 font-mono text-[10px]">{o.paymentRef}</td>
                <td className="px-3 py-2">{o.buyerName || "—"}</td>
                <td className="px-3 py-2">{formatCDF(o.amount)}</td>
                <td className="px-3 py-2"><StatusBadge status={o.status} /></td>
                <td className="px-3 py-2 text-right">
                  {(o.status === "PAID" || o.status === "IN_TRANSIT") && (
                    <IconBtn label="Rembourser" onClick={() => refund(o.id)}>
                      <Undo2 className="w-4 h-4 text-[#f5b301]" aria-hidden />
                    </IconBtn>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-sm font-semibold mt-5 mb-2 text-white/70">Locations ({rentals.length})</p>
      <div className="rounded-2xl border border-white/10 overflow-hidden max-h-72 overflow-y-auto styled-scroll">
        <table className="w-full text-xs">
          <thead className="bg-white/5 sticky top-0">
            <tr className="text-left text-white/50">
              <th className="px-3 py-2 font-medium">Vehicule</th>
              <th className="px-3 py-2 font-medium">Client</th>
              <th className="px-3 py-2 font-medium">Total</th>
              <th className="px-3 py-2 font-medium">Statut</th>
              <th className="px-3 py-2 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/8">
            {rentals.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2">{r.carTitle}</td>
                <td className="px-3 py-2">{r.clientName || "—"}</td>
                <td className="px-3 py-2">{formatCDF(r.totalAmount)}</td>
                <td className="px-3 py-2"><StatusBadge status={r.status} /></td>
                <td className="px-3 py-2 text-right">
                  <div className="flex justify-end gap-1.5">
                    {r.status === "PENDING" && (
                      <IconBtn label="Confirmer" onClick={() => rentalStatus(r.id, "CONFIRMED")}><CheckCircle2 className="w-4 h-4 text-[#2fbf77]" aria-hidden /></IconBtn>
                    )}
                    {(r.status === "PENDING" || r.status === "CONFIRMED") && (
                      <IconBtn label="Annuler" onClick={() => rentalStatus(r.id, "CANCELLED")}><XCircle className="w-4 h-4 text-[#ff5c52]" aria-hidden /></IconBtn>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-sm font-semibold mt-5 mb-2 text-white/70">Courses VTC ({rides.length})</p>
      <div className="rounded-2xl border border-white/10 overflow-hidden max-h-72 overflow-y-auto styled-scroll">
        <table className="w-full text-xs">
          <thead className="bg-white/5 sticky top-0">
            <tr className="text-left text-white/50">
              <th className="px-3 py-2 font-medium">Trajet</th>
              <th className="px-3 py-2 font-medium">Passager / Chauffeur</th>
              <th className="px-3 py-2 font-medium">Prix</th>
              <th className="px-3 py-2 font-medium">Statut</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/8">
            {rides.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2 max-w-[220px]"><span className="truncate block">{r.pickupLabel} → {r.destLabel}</span></td>
                <td className="px-3 py-2">{r.passengerName || "—"} / {r.driverName || "—"}</td>
                <td className="px-3 py-2">{formatCDF(r.price)}</td>
                <td className="px-3 py-2"><StatusBadge status={r.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Confirmation approbation retrait (deux etapes) */}
      <ConfirmDialog
        open={approveFor !== null}
        onOpenChange={(o) => !o && setApproveFor(null)}
        title="Confirmer l'approbation du retrait"
        description="Verifiez le recapitulatif avant transfert Mobile Money."
        busy={busyId === approveFor?.id}
        confirmLabel="Approuver et debiter"
        confirmClass="bg-[#2fbf77] hover:bg-[#3bd188] text-white"
        onConfirm={() => approveFor && decideWithdrawal(approveFor, "PAID")}
      >
        <ul className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-1.5 text-xs text-white/75">
          <li>
            Chauffeur : <span className="font-semibold text-white">{approveFor?.driverName || "—"}</span>
          </li>
          <li>
            Montant : <span className="font-semibold text-[#f5b301]">{approveFor ? formatCDF(approveFor.amount) : "—"}</span>
          </li>
          <li>
            Numero Mobile Money : <span className="font-semibold text-white">{approveFor?.phone}</span>
          </li>
          <li className="text-[#f5b301]">Attention : le solde du chauffeur sera debite de ce montant.</li>
        </ul>
      </ConfirmDialog>

      {/* Confirmation rejet avec motif obligatoire (deux etapes) */}
      <AlertDialog open={rejectFor !== null} onOpenChange={(o) => !o && setRejectFor(null)}>
        <AlertDialogContent className="dark bg-[#0a1330] border-white/15 text-[#edf1ff] max-h-[85dvh] overflow-y-auto styled-scroll">
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmer le rejet du retrait</AlertDialogTitle>
            <AlertDialogDescription className="text-white/60">
              Le motif sera communique au chauffeur et son solde reste intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-1.5 text-xs text-white/75">
            <li>
              Chauffeur : <span className="font-semibold text-white">{rejectFor?.driverName || "—"}</span>
            </li>
            <li>
              Montant : <span className="font-semibold text-[#f5b301]">{rejectFor ? formatCDF(rejectFor.amount) : "—"}</span>
            </li>
            <li>
              Numero Mobile Money : <span className="font-semibold text-white">{rejectFor?.phone}</span>
            </li>
          </ul>
          <Input
            autoFocus
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            maxLength={500}
            placeholder="Motif du rejet (obligatoire) — ex : numero errone, demande en double..."
            className="h-10 bg-white/5 border-white/15 text-white placeholder:text-white/35 text-xs"
            aria-label="Motif du rejet"
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyId === rejectFor?.id} className="border-white/20 bg-transparent text-white hover:bg-white/10">
              Annuler
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={busyId === rejectFor?.id}
              onClick={(e) => {
                // On garde la boite ouverte tant que la saisie n'est pas validee
                e.preventDefault();
                if (!rejectNote.trim()) {
                  toast.error("Le motif du rejet est requis.");
                  return;
                }
                if (rejectFor) decideWithdrawal(rejectFor, "REJECTED", rejectNote.trim());
              }}
              className="bg-[#e5352b] hover:bg-[#ff4a40] text-white min-w-0 touch-target"
            >
              {busyId === rejectFor?.id && <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />}
              <span className="truncate">Rejeter le retrait</span>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ---------------- Messagerie ---------------- */
function MessagesTab() {
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api<{ messages: MessageDTO[] }>("/api/admin/messages");
      setMessages(d.messages || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const del = async (id: string) => {
    try {
      await api(`/api/admin/messages/${id}`, { method: "DELETE" });
      load();
      toast.success("Message supprime.");
    } catch {
      toast.error("Suppression impossible.");
    }
  };

  if (loading) return <LoadingBlock />;

  return (
    <div>
      <h1 className="text-lg font-bold">Moderation de la messagerie</h1>
      <p className="text-xs text-white/50 mt-1 mb-4">Contenus dechiffres pour moderation uniquement — journalises dans l&apos;audit.</p>
      <ul className="space-y-2 max-h-[62vh] overflow-y-auto styled-scroll pr-1">
        {messages.map((m) => (
          <li key={m.id} className="rounded-xl border border-white/10 bg-white/5 p-3 flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] text-white/50">{m.senderName || "Inconnu"} · {timeAgo(m.createdAt)} · thread {m.threadId.slice(0, 12)}…</p>
              <p className="mt-1 text-xs text-white/85 break-words">{m.content}</p>
            </div>
            <IconBtn label="Supprimer le message" onClick={() => del(m.id)}>
              <Trash2 className="w-4 h-4 text-[#ff5c52]" aria-hidden />
            </IconBtn>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- Tarification ---------------- */
function SettingsTab() {
  const [settings, setSettings] = useState<KosalisaSettingsDTO | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<{ settings: KosalisaSettingsDTO }>("/api/admin/settings").then((d) => setSettings(d.settings)).catch(() => toast.error("Configuration indisponible."));
  }, []);

  if (!settings) return <LoadingBlock />;

  const setRide = (type: "STANDARD" | "CONFORT" | "VAN", field: "base" | "perKm", value: number) => {
    setSettings({ ...settings, ride: { ...settings.ride, [type]: { ...settings.ride[type], [field]: value } } });
  };

  const save = async () => {
    setSaving(true);
    try {
      await api("/api/admin/settings", {
        method: "PUT",
        body: {
          commissionPct: settings.commissionPct,
          depositPct: settings.depositPct,
          cancellationHours: settings.cancellationHours,
          ride: settings.ride,
        },
      });
      toast.success("Grille tarifaire mise a jour.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <h1 className="text-lg font-bold">Grille tarifaire & commissions</h1>
      <p className="text-xs text-white/50 mt-1 mb-4">Appliquee en temps reel aux devis VTC et aux cautions de location.</p>

      <div className="grid md:grid-cols-2 gap-3">
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3">
          <p className="text-sm font-semibold">Parametres generaux</p>
          <NumField label="Commission plateforme (%)" value={settings.commissionPct} onChange={(v) => setSettings({ ...settings, commissionPct: v })} />
          <NumField label="Caution location (%)" value={settings.depositPct} onChange={(v) => setSettings({ ...settings, depositPct: v })} />
          <NumField label="Delai d'annulation gratuite (h)" value={settings.cancellationHours} onChange={(v) => setSettings({ ...settings, cancellationHours: v })} />
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3">
          <p className="text-sm font-semibold">Tarifs VTC (CDF)</p>
          {(["STANDARD", "CONFORT", "VAN"] as const).map((t) => (
            <div key={t} className="grid grid-cols-2 gap-2">
              <NumField label={`${t} — base`} value={settings.ride[t].base} onChange={(v) => setRide(t, "base", v)} />
              <NumField label={`${t} — /km`} value={settings.ride[t].perKm} onChange={(v) => setRide(t, "perKm", v)} />
            </div>
          ))}
        </div>
      </div>
      <Button onClick={save} disabled={saving} className="mt-4 h-11 px-8 bg-[#f5b301] hover:bg-[#ffbe1d] text-[#0a1330] font-bold touch-target">
        {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Enregistrer la configuration
      </Button>
    </div>
  );
}

function NumField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="text-[11px] text-white/55 block mb-1">{label}</span>
      <Input
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="h-9 bg-white/5 border-white/15 text-white text-xs"
      />
    </label>
  );
}

/* ---------------- Notifications globales ---------------- */
function NotifyTab() {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [type, setType] = useState("ALERT");
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!title.trim() || !body.trim()) {
      toast.error("Titre et message requis.");
      return;
    }
    setSending(true);
    try {
      const d = await api<{ count: number }>("/api/admin/notify-all", { method: "POST", body: { title: title.trim(), body: body.trim(), type } });
      toast.success(`Notification diffusee a ${d.count} utilisateur(s) actifs.`);
      setTitle("");
      setBody("");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Diffusion impossible.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-xl">
      <h1 className="text-lg font-bold">Diffusion de notifications</h1>
      <p className="text-xs text-white/50 mt-1 mb-4">Push global vers tous les utilisateurs actifs (sans contenu sensible).</p>
      <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titre (ex: Maintenance programme)" className="h-11 bg-white/5 border-white/15 text-white placeholder:text-white/35" aria-label="Titre de la notification" />
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={4}
          placeholder="Message (aucune donnee personnelle en clair)"
          className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-white/35 outline-none focus:ring-2 focus:ring-[#2d7ff0]"
          aria-label="Message de la notification"
        />
        <div className="flex gap-1.5" role="radiogroup" aria-label="Type de notification">
          {["ALERT", "INFO", "RIDE", "ORDER", "RENTAL"].map((t) => (
            <button
              key={t}
              role="radio"
              aria-checked={type === t}
              onClick={() => setType(t)}
              className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium ${type === t ? "border-[#2d7ff0] text-[#2d7ff0]" : "border-white/15 text-white/50"}`}
            >
              {t}
            </button>
          ))}
        </div>
        <Button onClick={send} disabled={sending} className="w-full h-11 font-semibold touch-target">
          {sending ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Send className="w-4 h-4" aria-hidden />} Diffuser maintenant
        </Button>
      </div>
    </div>
  );
}

/* ---------------- Audit ---------------- */
function AuditTab() {
  const [logs, setLogs] = useState<AuditDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<{ audits: AuditDTO[] }>("/api/admin/audit?limit=150")
      .then((d) => setLogs(d.audits || []))
      .finally(() => setLoading(false))
      .catch(() => toast.error("Journal indisponible."));
  }, []);

  if (loading) return <LoadingBlock />;

  return (
    <div>
      <h1 className="text-lg font-bold">Journal d&apos;audit immuable</h1>
      <p className="text-xs text-white/50 mt-1 mb-4">Traçabilite complete des actions sensibles.</p>
      <div className="rounded-2xl border border-white/10 overflow-hidden max-h-[62vh] overflow-y-auto styled-scroll">
        <table className="w-full text-xs">
          <thead className="bg-white/5 sticky top-0">
            <tr className="text-left text-white/50">
              <th className="px-3 py-2 font-medium">Date</th>
              <th className="px-3 py-2 font-medium">Acteur</th>
              <th className="px-3 py-2 font-medium">Action</th>
              <th className="px-3 py-2 font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/8">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="px-3 py-2 whitespace-nowrap text-white/50">{new Date(l.createdAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</td>
                <td className="px-3 py-2 font-mono text-[10px]">{l.actor}</td>
                <td className="px-3 py-2"><span className="px-1.5 py-0.5 rounded bg-white/8 text-[10px] font-semibold">{l.action}</span></td>
                <td className="px-3 py-2 text-white/60 max-w-[260px]"><span className="truncate block">{l.target || ""} {l.details || ""}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className="w-8 h-8 rounded-lg border border-white/15 flex items-center justify-center hover:bg-white/10"
    >
      {children}
    </button>
  );
}

/** Boite de confirmation generique : etape 2 des actions critiques (recapitulatif + consequence). */
function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  busy = false,
  confirmLabel,
  confirmClass = "bg-[#e5352b] hover:bg-[#ff4a40] text-white",
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  busy?: boolean;
  confirmLabel: string;
  confirmClass?: string;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="dark bg-[#0a1330] border-white/15 text-[#edf1ff] max-h-[85dvh] overflow-y-auto styled-scroll">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription className="text-white/60">{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy} className="border-white/20 bg-transparent text-white hover:bg-white/10">
            Annuler
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(e) => {
              // On garde la boite ouverte tant que l'action est en cours
              e.preventDefault();
              onConfirm();
            }}
            className={`min-w-0 touch-target ${confirmClass}`}
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />}
            <span className="truncate">{confirmLabel}</span>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Placeholders de chargement (skeletons) pour les listes du dispatching et des finances. */
function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" aria-hidden>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-[76px] w-full rounded-2xl bg-white/8" />
      ))}
    </div>
  );
}

function LoadingBlock() {
  return (
    <div className="py-16 flex justify-center">
      <Loader2 className="w-6 h-6 animate-spin text-white/40" aria-label="Chargement" />
    </div>
  );
}
