"use client";

// Kosalisa - Espace Chauffeur : candidature KYC, disponibilite, courses temps reel, gains
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgeCheck,
  Banknote,
  Bike,
  CarTaxiFront,
  CheckCircle2,
  CircleDot,
  FileCheck,
  Loader2,
  LogIn,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Power,
  Star,
  Upload,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useApp } from "@/stores/app-store";
import { api, ApiError, formatCDF, timeAgo } from "@/lib/client/api";
import { askPushPrimer } from "@/lib/client/notifications";
import { searchKinshasa } from "@/lib/kinshasa";
import { FooterSignature, RatingStars, StatusBadge, EmptyState } from "@/components/kosalisa/shared";
import type { DriverStatsDTO, RideDTO, SafeUser, WithdrawalDTO } from "@/types";

const DOC_TYPES = [
  { key: "PERMIS", label: "Permis de conduire" },
  { key: "CARTE_GRISE", label: "Carte grise" },
  { key: "ASSURANCE", label: "Assurance vehicule" },
  { key: "CASIER_JUDICIAIRE", label: "Casier judiciaire" },
  { key: "IDENTITE", label: "Photo d'identite" },
];

interface DocEntry {
  type: string;
  fileName: string;
}

/** Recapitulatif local de la derniere course terminee. */
interface RecapData {
  rideId: string;
  price: number;
  distanceKm: number;
  destLabel: string;
}

/** Fenetre de reponse a une demande de course (secondes). */
const PENDING_WINDOW_S = 45;
const RING_R = 28;
const RING_C = 2 * Math.PI * RING_R;

/** Etats de la course en cours : bande de couleur immuable par statut. */
const RIDE_STATES: Record<string, { label: string; band: string; text: string }> = {
  ACCEPTED: { label: "En route vers le client", band: "bg-[#2d7ff0]", text: "text-[#2d7ff0]" },
  ARRIVED: { label: "Sur place — client à bord", band: "bg-[#f5b301]", text: "text-[#b57f00]" },
  IN_PROGRESS: { label: "Course en cours", band: "bg-[#1a9e5c]", text: "text-[#1a9e5c]" },
};

/** Libelles des statuts de demande de retrait. */
const WITHDRAWAL_STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "En attente", cls: "bg-[#f5b301]/15 text-[#7a5800] border-[#f5b301]/30" },
  PAID: { label: "Payé", cls: "bg-[#1a9e5c]/12 text-[#1a9e5c] border-[#1a9e5c]/30" },
  REJECTED: { label: "Refusé", cls: "bg-[#e5352b]/10 text-[#e5352b] border-[#e5352b]/25" },
};

const PAYMENT_LABELS: Record<string, string> = {
  CASH: "cash",
  MOBILE_MONEY: "Mobile Money",
  CARD: "carte",
};

/** Chrono lisible mm:ss (ou h:mm:ss au-dela d'une heure). */
function formatElapsed(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Ligne passager : appel direct (tel:) et messagerie Kosalisa. */
function PassengerContactRow({ ride, onChat }: { ride: RideDTO; onChat: (userId: string) => void }) {
  return (
    <div className="mt-3 flex items-center gap-2 rounded-xl border border-border px-3 py-2 min-w-0">
      <div className="min-w-0 flex-1">
        <p className="text-[10px] text-muted-foreground">Client</p>
        <p className="text-sm font-semibold truncate">{ride.passengerName || "Client Kosalisa"}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {ride.passengerPhone ? (
          <a
            href={`tel:${ride.passengerPhone}`}
            aria-label={`Appeler le passager ${ride.passengerName || "au téléphone"}`}
            className="touch-target w-10 h-10 rounded-full bg-[#1a9e5c] text-white inline-flex items-center justify-center hover:bg-[#22b46c] transition-colors"
          >
            <Phone className="w-4.5 h-4.5" aria-hidden />
          </a>
        ) : null}
        <button
          type="button"
          onClick={() => onChat(ride.passengerId)}
          aria-label="Écrire au passager dans la messagerie Kosalisa"
          className="touch-target w-10 h-10 rounded-full bg-[#2d7ff0] text-white inline-flex items-center justify-center hover:bg-[#4a90ee] transition-colors"
        >
          <MessageCircle className="w-4.5 h-4.5" aria-hidden />
        </button>
      </div>
    </div>
  );
}

export default function DriverDashboard() {
  const user = useApp((s) => s.user);
  const setUser = useApp((s) => s.setUser);
  const openAuth = useApp((s) => s.openAuth);
  const openChat = useApp((s) => s.openChat);
  const setDriverView = useApp((s) => s.setDriverView);

  const [stats, setStats] = useState<DriverStatsDTO | null>(null);
  const [license, setLicense] = useState("");
  const [docs, setDocs] = useState<DocEntry[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawPhone, setWithdrawPhone] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawDone, setWithdrawDone] = useState(false);
  const [withdrawals, setWithdrawals] = useState<WithdrawalDTO[] | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [lastRecap, setLastRecap] = useState<RecapData | null>(null);
  const seenPendingRef = useRef<Set<string>>(new Set());
  const autoCancelledRef = useRef<string | null>(null);
  const statsRef = useRef<DriverStatsDTO | null>(null);

  // Gate d'acces : roles cumulables ou role historique.
  const hasDriverRole = !!user && ((user.roles?.includes("DRIVER") ?? false) || user.role === "DRIVER");

  const loadStats = useCallback(async () => {
    if (!user) return;
    const isDriver = (user.roles?.includes("DRIVER") ?? false) || user.role === "DRIVER";
    if (!isDriver) return;
    try {
      const d = await api<DriverStatsDTO>("/api/driver/stats");
      setStats(d);
      statsRef.current = d;
      // Nouvelle demande : retour haptique + notification locale.
      if (d.pendingRide && !seenPendingRef.current.has(d.pendingRide.id)) {
        seenPendingRef.current.add(d.pendingRide.id);
        navigator.vibrate?.([120, 60, 120]);
        toast.info("Nouvelle demande de course disponible !");
      }
    } catch {
      /* hors ligne : le dernier etat reste affiche */
    }
  }, [user]);

  // Contrat defensif : l'endpoint /api/driver/withdrawals peut ne pas exister
  // encore — echec silencieux, la section reste masquee sans erreur console.
  const loadWithdrawals = useCallback(async () => {
    try {
      const d = await api<{ withdrawals?: WithdrawalDTO[] }>("/api/driver/withdrawals");
      setWithdrawals(Array.isArray(d?.withdrawals) && d.withdrawals.length > 0 ? d.withdrawals : null);
    } catch {
      /* endpoint indisponible : section masquee silencieusement */
    }
  }, []);

  useEffect(() => {
    loadStats();
    const iv = setInterval(loadStats, 4000);
    return () => clearInterval(iv);
  }, [loadStats]);

  useEffect(() => {
    if (!hasDriverRole || user?.kycStatus !== "APPROVED") return;
    loadWithdrawals();
  }, [hasDriverRole, user?.kycStatus, loadWithdrawals]);

  const current = stats?.currentRide ?? null;
  const pending = stats?.pendingRide ?? null;
  const overlayOpen = !!(pending && pending.status !== "SCHEDULED" && !current);

  // Tick local 1 s : compte a rebours de la demande et chrono de course.
  const tickActive = overlayOpen || current?.status === "IN_PROGRESS";
  useEffect(() => {
    if (!tickActive) return;
    setNow(Date.now());
    const iv = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(iv);
  }, [tickActive]);

  const countdown = useMemo(() => {
    if (!overlayOpen || !pending) return null;
    const start = new Date(pending.createdAt).getTime();
    const elapsed = Math.max(0, (now - start) / 1000);
    const remaining = Math.max(0, Math.min(PENDING_WINDOW_S, Math.ceil(PENDING_WINDOW_S - elapsed)));
    const ratio = Math.max(0, Math.min(1, 1 - elapsed / PENDING_WINDOW_S));
    return { remaining, ratio, expired: remaining <= 0 };
  }, [overlayOpen, pending, now]);

  const rideAction = useCallback(
    async (rideId: string, status: string, silent = false): Promise<boolean> => {
      const key = `${rideId}:${status}`;
      setBusyAction(key);
      try {
        await api(`/api/rides/${rideId}/status`, { method: "PATCH", body: { status } });
        if (status === "COMPLETED") {
          const finished = statsRef.current?.currentRide;
          if (finished && finished.id === rideId) {
            setLastRecap({
              rideId: finished.id,
              price: finished.price,
              distanceKm: finished.distanceKm,
              destLabel: finished.destLabel,
            });
          }
        }
        if (!silent) {
          toast.success(
            status === "ACCEPTED"
              ? "Course acceptée — dirigez-vous vers le point de rendez-vous."
              : status === "ARRIVED"
                ? "Vous êtes arrivé. Le client peut monter à bord."
                : status === "IN_PROGRESS"
                  ? "Course démarrée. Bonne route !"
                  : status === "COMPLETED"
                    ? "Course terminée. Gain crédité sur votre solde."
                    : status === "CANCELLED"
                      ? "Demande refusée."
                      : "Statut mis à jour."
          );
        }
        await loadStats();
        return true;
      } catch (e) {
        if (!silent) toast.error(e instanceof ApiError ? e.message : "Action impossible.");
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [loadStats]
  );

  // Expiration automatique de la demande : annulation unique, sans boucle.
  useEffect(() => {
    if (!overlayOpen || !pending || !countdown?.expired) return;
    if (busyAction) return;
    if (autoCancelledRef.current === pending.id) return;
    autoCancelledRef.current = pending.id;
    void rideAction(pending.id, "CANCELLED", true);
  }, [overlayOpen, pending, countdown?.expired, busyAction, rideAction]);

  const setOnline = async (online: boolean) => {
    navigator.vibrate?.(30);
    try {
      await api("/api/driver/online", { method: "POST", body: { online } });
      setStats((s) => (s ? { ...s, online } : s));
      toast.success(online ? "En ligne — vous recevez des demandes de course." : "Vous êtes hors ligne.");
      // Premier moment a valeur du chauffeur : pre-permission push contextuelle.
      if (online) askPushPrimer("driver_online");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action impossible.");
    }
  };

  const submitApplication = async () => {
    if (docs.length < 2) {
      toast.error("Joignez au moins deux documents.");
      return;
    }
    setSubmitting(true);
    try {
      const d = await api<{ user: SafeUser }>("/api/driver/apply", {
        method: "POST",
        body: { licenseNumber: license.trim(), documents: docs },
      });
      setUser(d.user);
      toast.success("Dossier envoyé. Vérification KYC en cours par l'équipe Kosalisa.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Envoi impossible.");
    } finally {
      setSubmitting(false);
    }
  };

  /** Geocodage du point de depart puis ouverture de l'itineraire Google Maps. */
  const openNavigation = (pickupLabel: string) => {
    const q = (pickupLabel || "").trim();
    const hit = q ? searchKinshasa(q, { limit: 1 })[0] : undefined;
    const url = hit
      ? `https://www.google.com/maps/dir/?api=1&destination=${hit.lat},${hit.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${q} Kinshasa`)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const withdraw = async () => {
    const amount = Number(withdrawAmount);
    if (!Number.isFinite(amount) || amount <= 0) return toast.error("Montant invalide.");
    if (withdrawPhone.replace(/\D/g, "").length < 8) return toast.error("Numéro Mobile Money invalide.");
    if (amount > (stats?.walletBalance ?? 0)) return toast.error("Montant supérieur au solde disponible.");
    setWithdrawing(true);
    try {
      // Contrat defensif : cree une demande PENDING (aucun debit immediat).
      await api<{ ok?: boolean; withdrawal?: { id: string; status?: string } }>("/api/driver/withdraw", {
        method: "POST",
        body: { amount, method: "MOBILE_MONEY", phone: withdrawPhone },
      });
      setWithdrawDone(true);
      setWithdrawAmount("");
      loadStats();
      loadWithdrawals();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Retrait impossible pour le moment.");
    } finally {
      setWithdrawing(false);
    }
  };

  const attach = (type: string, fileName: string) => {
    setDocs((d) => {
      const others = d.filter((x) => x.type !== type);
      return fileName ? [...others, { type, fileName }] : others;
    });
  };

  // ---- Non connecte ----
  if (!user) {
    return (
      <div className="px-4 pt-8 flex-1">
        <div className="max-w-xl mx-auto text-center py-16">
          <Bike className="w-12 h-12 text-muted-foreground mx-auto" aria-hidden />
          <h1 className="mt-4 text-xl font-bold">Espace chauffeur</h1>
          <p className="mt-2 text-sm text-muted-foreground">Connectez-vous avec un compte chauffeur pour gérer vos courses et vos gains.</p>
          <Button onClick={() => openAuth("login")} className="mt-5 touch-target px-8">
            <LogIn className="w-4 h-4" aria-hidden /> Se connecter
          </Button>
          <p className="mt-3 text-xs text-muted-foreground">Astuce : le bouton &quot;Chauffeur (démo)&quot; de l&apos;écran de connexion donne un accès immédiat.</p>
        </div>
      </div>
    );
  }

  // ---- Candidature / KYC en attente ----
  if (!hasDriverRole || !user.kycStatus || user.kycStatus === "REJECTED" || user.kycStatus === "PENDING") {
    return (
      <div className="flex flex-col px-4 pt-4 flex-1">
        <div className="max-w-xl w-full mx-auto">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-bold">Devenir chauffeur</h1>
            <button onClick={() => setDriverView(false)} className="text-xs text-muted-foreground hover:text-foreground" aria-label="Retour au profil">
              Fermer
            </button>
          </div>

          {hasDriverRole && user.kycStatus === "PENDING" ? (
            <div className="mt-4 rounded-2xl border border-[#f5b301]/40 bg-[#f5b301]/10 p-5 flex items-start gap-3">
              <FileCheck className="w-6 h-6 text-[#f5b301] shrink-0" aria-hidden />
              <div>
                <p className="font-semibold text-sm">Dossier en cours de vérification</p>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  Votre KYC est examiné par l&apos;équipe Kosalisa. Vous recevrez une notification dès que votre compte chauffeur sera approuvé (généralement sous 24 h).
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-2xl border border-border bg-card p-4 shadow-card">
              <p className="text-sm font-semibold">Documents requis (KYC obligatoire)</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Vérification manuelle par l&apos;administration : permis, carte grise, assurance, casier judiciaire et photo d&apos;identité. Minimum 2 documents pour postuler.
              </p>
              <div className="mt-4 space-y-2.5">
                <div className="space-y-1.5">
                  <Label htmlFor="d-license">Numéro de permis (optionnel)</Label>
                  <Input id="d-license" value={license} onChange={(e) => setLicense(e.target.value)} placeholder="CD-123456-KIN" className="h-11" />
                </div>
                {DOC_TYPES.map((dt) => (
                  <div key={dt.key} className="flex items-center gap-3 rounded-xl border border-border p-3">
                    <Upload className="w-4 h-4 text-[#2d7ff0] shrink-0" aria-hidden />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{dt.label}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{docs.find((d) => d.type === dt.key)?.fileName || "Aucun fichier sélectionné"}</p>
                    </div>
                    <label className="shrink-0">
                      <input
                        type="file"
                        className="sr-only"
                        aria-label={`Joindre ${dt.label}`}
                        accept=".pdf,.jpg,.jpeg,.png"
                        onChange={(e) => attach(dt.key, e.target.files?.[0]?.name || "")}
                      />
                      <span className="inline-flex items-center h-9 px-3 rounded-lg border border-input text-xs font-medium hover:bg-accent cursor-pointer">
                        Joindre
                      </span>
                    </label>
                  </div>
                ))}
              </div>
              <Button onClick={submitApplication} disabled={submitting || docs.length < 2} className="mt-4 w-full h-12 font-semibold touch-target">
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Bike className="w-4 h-4" aria-hidden />}
                Envoyer ma candidature
              </Button>
              <p className="mt-2 text-[10px] text-muted-foreground text-center">
                Documents chiffrés et confidentiels. © HenoBuild Entreprise — Tous droits réservés.
              </p>
            </div>
          )}
          <FooterSignature className="max-w-xl" />
        </div>
      </div>
    );
  }

  // ---- Tableau de bord chauffeur approuve ----
  const rideState = current ? RIDE_STATES[current.status] || null : null;
  const busyArrived = busyAction === `${current?.id}:ARRIVED`;
  const busyStart = busyAction === `${current?.id}:IN_PROGRESS`;
  const busyFinish = busyAction === `${current?.id}:COMPLETED`;

  return (
    <div className="flex flex-col px-4 pt-4 flex-1">
      <div className="max-w-xl w-full mx-auto flex flex-col flex-1">
        {/* Titre + sortie */}
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-bold min-w-0 truncate">Espace chauffeur</h1>
          <button onClick={() => setDriverView(false)} className="touch-target text-xs text-muted-foreground hover:text-foreground shrink-0" aria-label="Fermer l'espace chauffeur et revenir au profil">
            Quitter
          </button>
        </div>

        {/* Widget gains persistant (visible meme en course) */}
        <div
          className="sticky z-20 mt-2 rounded-xl border border-border bg-card px-3 py-2 shadow-card top-[calc(3.5rem+env(safe-area-inset-top,0px))]"
          role="status"
          aria-label="Gains du jour et de la semaine"
        >
          <p className="flex items-center gap-1.5 text-xs font-semibold min-w-0">
            <Wallet className="w-4 h-4 text-[#1a9e5c] shrink-0" aria-hidden />
            <span className="min-w-0 truncate">
              Aujourd&apos;hui : <span className="font-bold text-[#1a9e5c]">{formatCDF(stats?.todayEarnings ?? 0)}</span>
              <span className="text-muted-foreground"> · </span>
              Semaine : <span className="font-bold text-[#1a9e5c]">{formatCDF(stats?.weekEarnings ?? 0)}</span>
            </span>
          </p>
        </div>

        {/* Disponibilite */}
        <div className="mt-3 rounded-2xl border border-border bg-card p-4 shadow-card flex items-center gap-3">
          <span
            className={`touch-target w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-all ${
              stats?.online ? "bg-[#1a9e5c]/12 text-[#1a9e5c] ring-2 ring-[#1a9e5c]/40" : "bg-muted text-muted-foreground"
            }`}
          >
            <Power className="w-6 h-6" aria-hidden />
          </span>
          <div className="flex-1 min-w-0">
            <p className="font-bold text-sm">{stats?.online ? "En ligne — vous recevez des demandes" : "Hors ligne — activez pour recevoir des courses"}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {stats?.online ? "Les nouvelles courses s'affichent instantanément à l'écran." : "Basculez l'interrupteur pour travailler dès maintenant."}
            </p>
          </div>
          <Switch checked={!!stats?.online} onCheckedChange={setOnline} aria-label="Basculer en ligne / hors ligne" />
        </div>

        {/* Recapitulatif de la derniere course terminee */}
        {lastRecap && !current && (
          <section aria-label="Récapitulatif de la course terminée" className="mt-4 rounded-2xl border border-[#1a9e5c]/40 bg-[#1a9e5c]/8 shadow-card overflow-hidden">
            <div className="h-1.5 w-full bg-[#1a9e5c]" aria-hidden />
            <div className="p-4">
              <p className="font-bold text-sm flex items-center gap-2 text-[#1a9e5c]">
                <BadgeCheck className="w-5 h-5 shrink-0" aria-hidden /> Félicitations
              </p>
              <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                Course terminée vers <span className="font-medium text-foreground">{lastRecap.destLabel}</span>. Le gain net (après commission) a été crédité sur votre portefeuille.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-border bg-card px-3 py-2 min-w-0">
                  <p className="text-[10px] text-muted-foreground">Course encaissée</p>
                  <p className="text-base font-extrabold text-[#1a9e5c] truncate">{formatCDF(lastRecap.price)}</p>
                </div>
                <div className="rounded-xl border border-border bg-card px-3 py-2 min-w-0">
                  <p className="text-[10px] text-muted-foreground">Distance parcourue</p>
                  <p className="text-base font-extrabold truncate">{lastRecap.distanceKm.toFixed(1)} km</p>
                </div>
              </div>
              <Button
                onClick={() => setLastRecap(null)}
                className="mt-3 w-full h-12 touch-target bg-[#1a9e5c] hover:bg-[#22b46c] text-white font-bold text-sm"
              >
                <Power className="w-4 h-4" aria-hidden /> <span className="truncate">Revenir en ligne</span>
              </Button>
            </div>
          </section>
        )}

        {/* Course en cours : 5 etats distincts, bande de couleur immuable */}
        {current && rideState && (
          <section aria-label={`Course en cours : ${rideState.label}`} className="mt-4 rounded-2xl border border-border bg-card shadow-card overflow-hidden">
            <div className={`h-1.5 w-full ${rideState.band}`} aria-hidden />
            <div className="p-4">
              <div className="flex items-center justify-between gap-2">
                <p className={`font-bold text-sm flex items-center gap-1.5 min-w-0 ${rideState.text}`}>
                  <CarTaxiFront className="w-4.5 h-4.5 shrink-0" aria-hidden />
                  <span className="truncate">{rideState.label}</span>
                </p>
                <StatusBadge status={current.status} className="shrink-0" />
              </div>

              <div className="mt-3 space-y-1.5 text-sm min-w-0">
                <p className="flex items-center gap-2 min-w-0">
                  <CircleDot className="w-4 h-4 text-[#1a9e5c] shrink-0" aria-hidden /> <span className="truncate">{current.pickupLabel}</span>
                </p>
                <p className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-4 h-4 text-[#e5352b] shrink-0" aria-hidden /> <span className="truncate">{current.destLabel}</span>
                </p>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-border px-3 py-2 min-w-0">
                  <p className="text-[10px] text-muted-foreground">Prix de la course</p>
                  <p className="text-sm font-extrabold text-[#f5b301] truncate">{formatCDF(current.price)}</p>
                </div>
                {current.status === "IN_PROGRESS" ? (
                  <div className="rounded-xl border border-border px-3 py-2 min-w-0">
                    <p className="text-[10px] text-muted-foreground">Temps écoulé</p>
                    <p className="text-sm font-extrabold tabular-nums truncate">
                      {formatElapsed((now - new Date(current.updatedAt).getTime()) / 1000)}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-border px-3 py-2 min-w-0">
                    <p className="text-[10px] text-muted-foreground">Distance</p>
                    <p className="text-sm font-extrabold truncate">{current.distanceKm} km</p>
                  </div>
                )}
              </div>

              {/* Contact passager : appel (si telephone expose) et messagerie */}
              <PassengerContactRow ride={current} onChat={openChat} />

              {/* ACCEPTED : navigation + arrivee sur place */}
              {current.status === "ACCEPTED" && (
                <div className="mt-3 flex gap-2">
                  <Button
                    onClick={() => openNavigation(current.pickupLabel)}
                    disabled={!!busyAction}
                    className="h-12 flex-1 min-w-0 touch-target bg-[#2d7ff0] hover:bg-[#4a90ee] text-white font-bold text-sm"
                  >
                    <Navigation className="w-4 h-4" aria-hidden /> <span className="truncate">Naviguer</span>
                  </Button>
                  <Button
                    onClick={() => void rideAction(current.id, "ARRIVED")}
                    disabled={!!busyAction}
                    className="h-12 flex-1 min-w-0 touch-target bg-[#f5b301] hover:bg-[#ffbe1d] text-[#0a1330] font-bold text-sm"
                  >
                    {busyArrived ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <CheckCircle2 className="w-4 h-4" aria-hidden />}
                    <span className="truncate">Je suis arrivé</span>
                  </Button>
                </div>
              )}

              {/* ARRIVED : embarquement du passager */}
              {current.status === "ARRIVED" && (
                <Button
                  onClick={() => void rideAction(current.id, "IN_PROGRESS")}
                  disabled={!!busyAction}
                  className="mt-3 w-full h-12 touch-target bg-[#2d7ff0] hover:bg-[#4a90ee] text-white font-bold text-sm"
                >
                  {busyStart ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <CarTaxiFront className="w-4 h-4" aria-hidden />}
                  <span className="truncate">Démarrer la course</span>
                </Button>
              )}

              {/* IN_PROGRESS : cloture */}
              {current.status === "IN_PROGRESS" && (
                <Button
                  onClick={() => void rideAction(current.id, "COMPLETED")}
                  disabled={!!busyAction}
                  className="mt-3 w-full h-12 touch-target bg-[#1a9e5c] hover:bg-[#22b46c] text-white font-bold text-sm"
                >
                  {busyFinish ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <CheckCircle2 className="w-4 h-4" aria-hidden />}
                  <span className="truncate">Terminer la course</span>
                </Button>
              )}
            </div>
          </section>
        )}

        {/* Portefeuille et notes clients */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl border border-border bg-card p-3.5 shadow-card min-w-0">
            <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5" aria-hidden /> Solde portefeuille
            </p>
            <p className="mt-1 text-lg font-extrabold text-[#1a9e5c] truncate">{formatCDF(stats?.walletBalance ?? 0)}</p>
            <button
              onClick={() => {
                setWithdrawDone(false);
                setWithdrawOpen(true);
              }}
              className="mt-1 text-[11px] font-semibold text-[#2d7ff0] hover:underline"
              disabled={(stats?.walletBalance ?? 0) <= 0}
            >
              Retirer vers Mobile Money
            </button>
          </div>
          <div className="rounded-2xl border border-border bg-card p-3.5 shadow-card min-w-0">
            <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
              <Star className="w-3.5 h-3.5" aria-hidden /> Notes clients
            </p>
            <div className="mt-1.5">
              <RatingStars value={stats?.rating ?? 5} size="md" />
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">{stats?.completedRides ?? 0} course(s) terminée(s)</p>
          </div>
        </div>

        {/* Mes retraits (demandes de retrait Mobile Money) */}
        {withdrawals && withdrawals.length > 0 && (
          <section aria-label="Mes demandes de retrait" className="mt-4 rounded-2xl border border-border bg-card p-4 shadow-card">
            <p className="font-bold text-[15px] flex items-center gap-1.5">
              <Banknote className="w-4.5 h-4.5 text-[#1a9e5c]" aria-hidden /> Mes retraits
            </p>
            <div className="mt-3 max-h-56 overflow-y-auto styled-scroll space-y-2 pr-1">
              {withdrawals.map((w) => {
                const chip = WITHDRAWAL_STATUS[w.status] || {
                  label: w.status.toLowerCase(),
                  cls: "bg-muted text-muted-foreground border-border",
                };
                return (
                  <div key={w.id} className="rounded-xl border border-border px-3 py-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold truncate">
                          {formatCDF(w.amount)}
                          <span className="ml-1.5 text-[11px] font-medium text-muted-foreground">
                            {w.method === "MOBILE_MONEY" ? "Mobile Money" : w.method} · {w.phone}
                          </span>
                        </p>
                        <p className="text-[11px] text-muted-foreground">{timeAgo(w.createdAt)}</p>
                      </div>
                      <span className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${chip.cls}`}>
                        {chip.label}
                      </span>
                    </div>
                    {w.note ? <p className="mt-1.5 text-[11px] text-muted-foreground border-t border-border/60 pt-1.5">{w.note}</p> : null}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* File d'attente des demandes */}
        <div className="mt-4">
          <h2 className="font-bold text-[15px] mb-2.5">Demandes de course</h2>
          {!overlayOpen && pending?.status !== "SCHEDULED" ? (
            <EmptyState
              icon={CarTaxiFront}
              title={stats?.online ? "Aucune demande pour le moment" : "Vous êtes hors ligne"}
              text={
                stats?.online
                  ? "Les demandes des clients proches et les réservations à venir s'afficheront ici."
                  : "Passez en ligne pour recevoir des demandes de course."
              }
            />
          ) : null}
          {!current && pending?.status === "SCHEDULED" && <div className="rounded-2xl border border-[#f5b301]/40 bg-card p-4 shadow-card"><div className="flex items-center justify-between gap-2"><p className="font-semibold text-sm">Réservation client</p><span className="text-xs font-bold text-[#f5b301]">{formatCDF(pending.price)}</span></div><p className="mt-1 text-xs text-muted-foreground">Prise en charge prévue le {pending.scheduledFor ? new Date(pending.scheduledFor).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "à confirmer"}</p><p className="mt-3 text-sm">{pending.pickupLabel} → {pending.destLabel}</p><Button onClick={() => void rideAction(pending.id, "ACCEPTED")} disabled={!!busyAction} className="mt-3 w-full h-11">{busyAction === `${pending.id}:ACCEPTED` ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : null} Accepter la réservation</Button></div>}
        </div>

        <FooterSignature className="max-w-xl" />
      </div>

      {/* Demande recue : overlay plein ecran, aucune autre action disponible */}
      {overlayOpen && pending && countdown && (
        <div
          className="fixed inset-0 z-[80] bg-gradient-to-b from-[#0a1330] to-[#060b1f] flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-label="Nouvelle demande de course"
          aria-live="assertive"
        >
          <div className="w-full max-w-sm rounded-3xl overflow-hidden border border-[#f5b301]/35 bg-[#0a1330] shadow-2xl">
            <div className="bg-[#f5b301] px-4 py-2.5 text-center">
              <p className="text-[#0a1330] font-extrabold text-sm tracking-wide flex items-center justify-center gap-1.5 min-w-0">
                <CarTaxiFront className="w-4 h-4 shrink-0" aria-hidden /> <span className="truncate">Nouvelle demande de course</span>
              </p>
            </div>
            <div className="p-5">
              <p className="text-center text-3xl font-extrabold text-white tabular-nums">{formatCDF(pending.price)}</p>

              <div className="mt-4 space-y-2 text-sm">
                <p className="flex items-center gap-2 text-white/90 min-w-0">
                  <CircleDot className="w-4 h-4 text-[#2fbf77] shrink-0" aria-hidden /> <span className="truncate">{pending.pickupLabel}</span>
                </p>
                <p className="flex items-center gap-2 text-white/90 min-w-0">
                  <MapPin className="w-4 h-4 text-[#e5352b] shrink-0" aria-hidden /> <span className="truncate">{pending.destLabel}</span>
                </p>
              </div>
              <p className="mt-2.5 text-center text-[11px] text-white/55">
                {pending.distanceKm} km · {pending.vehicleType.toLowerCase()} · paiement{" "}
                {PAYMENT_LABELS[pending.paymentMethod] || pending.paymentMethod.toLowerCase()}
              </p>

              <div className="mt-5 flex items-center justify-center gap-4">
                <svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label={`Temps restant pour accepter : ${countdown.remaining} secondes`}>
                  <circle cx="32" cy="32" r={RING_R} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="5" aria-hidden />
                  <circle
                    cx="32"
                    cy="32"
                    r={RING_R}
                    fill="none"
                    stroke="#f5b301"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={RING_C}
                    strokeDashoffset={RING_C * (1 - countdown.ratio)}
                    transform="rotate(-90 32 32)"
                    aria-hidden
                  />
                  <text x="32" y="38" textAnchor="middle" fontSize="19" fontWeight="700" fill="#ffffff">
                    {countdown.remaining}
                  </text>
                </svg>
                <div>
                  <p className="text-xs text-white/70">{timeAgo(pending.createdAt)}</p>
                  <p className="text-[11px] text-white/45 mt-0.5">Réponse requise</p>
                </div>
              </div>

              {countdown.expired && (
                <p className="mt-4 text-center text-sm font-semibold text-[#ff6b61] flex items-center justify-center gap-2">
                  {busyAction ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : null} Demande expirée
                </p>
              )}

              <div className="mt-5 flex gap-2">
                <Button
                  onClick={() => void rideAction(pending.id, "ACCEPTED")}
                  disabled={!!busyAction}
                  className="h-14 flex-[2] min-w-0 touch-target bg-[#1a9e5c] hover:bg-[#22b46c] text-white text-base font-bold"
                >
                  {busyAction === `${pending.id}:ACCEPTED` ? (
                    <Loader2 className="w-5 h-5 animate-spin" aria-hidden />
                  ) : (
                    <CheckCircle2 className="w-5 h-5" aria-hidden />
                  )}
                  <span className="truncate">Accepter</span>
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void rideAction(pending.id, "CANCELLED")}
                  disabled={!!busyAction}
                  className="h-14 flex-1 min-w-0 touch-target border-white/25 bg-white/5 text-white text-sm font-semibold hover:bg-white/10 hover:text-white"
                >
                  <span className="truncate">Refuser</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Demande de retrait vers Mobile Money */}
      <Dialog
        open={withdrawOpen}
        onOpenChange={(o) => {
          setWithdrawOpen(o);
          if (o) setWithdrawDone(false);
        }}
      >
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Banknote className="w-5 h-5 text-[#1a9e5c]" aria-hidden /> Retrait Mobile Money
            </DialogTitle>
            <DialogDescription>Solde disponible : {formatCDF(stats?.walletBalance ?? 0)}</DialogDescription>
          </DialogHeader>
          {withdrawDone ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-[#1a9e5c]/40 bg-[#1a9e5c]/10 p-4 text-center" role="status" aria-live="polite">
                <CheckCircle2 className="w-8 h-8 text-[#1a9e5c] mx-auto" aria-hidden />
                <p className="mt-2 text-sm font-semibold">Demande envoyée</p>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                  Demande envoyée — validation par l&apos;équipe Kosalisa en cours.
                </p>
              </div>
              <Button variant="outline" onClick={() => setWithdrawOpen(false)} className="w-full h-11 touch-target font-semibold">
                Fermer
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="w-amount">Montant (FC)</Label>
                <Input
                  id="w-amount"
                  type="number"
                  inputMode="numeric"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  className="h-11"
                  placeholder="25000"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="w-phone">Numéro Mobile Money</Label>
                <Input id="w-phone" type="tel" value={withdrawPhone} onChange={(e) => setWithdrawPhone(e.target.value)} className="h-11" placeholder="+243 8xx xxx xxx" />
              </div>
              <Button onClick={() => void withdraw()} disabled={withdrawing} className="w-full h-11 font-semibold touch-target">
                {withdrawing ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Banknote className="w-4 h-4" aria-hidden />}
                <span className="truncate">{withdrawing ? "Envoi en cours" : "Confirmer la demande"}</span>
              </Button>
              <p className="text-[11px] text-muted-foreground text-center leading-relaxed">
                Aucun débit immédiat : la demande est validée par l&apos;équipe Kosalisa.
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
