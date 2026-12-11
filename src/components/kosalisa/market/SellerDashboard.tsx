"use client";

// Kosalisa - Espace vendeur : performances des annonces, portefeuille et actions rapides
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useCallback, useEffect, useState } from "react";
import {
  Eye,
  MessageCircle,
  Pause,
  Play,
  CircleCheck,
  Trash2,
  Loader2,
  CalendarClock,
  Wallet,
  TrendingUp,
  Tag,
  Clock3,
  ArrowUpRight,
} from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { api, ApiError, formatCDF } from "@/lib/client/api";
import { StatusBadge } from "@/components/kosalisa/shared";
import type { SellerStatsDTO } from "@/types";

type SellerStats = SellerStatsDTO & { kycNote?: string | null };

interface SellerDashboardProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Recharge le catalogue apres une action vendeur (pause, relance...). */
  onRefresh: () => void;
}

export default function SellerDashboard({ open, onOpenChange, onRefresh }: SellerDashboardProps) {
  const [stats, setStats] = useState<SellerStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // "id:action"
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await api<SellerStats>("/api/seller/stats");
      setStats(d);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Statistiques indisponibles.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setConfirmDelete(null);
      load();
    } else {
      setStats(null);
      setError(null);
    }
  }, [open, load]);

  const act = async (carId: string, action: "PAUSE" | "RESUME" | "SOLD" | "RELIST" | "DELETE") => {
    setBusy(`${carId}:${action}`);
    try {
      await api("/api/cars/mine", { method: "PATCH", body: { carId, action } });
      const messages: Record<string, string> = {
        PAUSE: "Annonce mise en pause.",
        RESUME: "Annonce reactivee.",
        SOLD: "Annonce marquee comme vendue.",
        RELIST: "Annonce relancee pour 30 jours.",
        DELETE: "Annonce supprimee.",
      };
      toast.success(messages[action]);
      setConfirmDelete(null);
      await load();
      onRefresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action impossible.");
    } finally {
      setBusy(null);
    }
  };

  const maxOrders = stats ? Math.max(1, ...stats.series.map((s) => s.commandes)) : 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-2xl p-0 gap-0 rounded-2xl overflow-hidden">
        <div className="max-h-[88dvh] overflow-y-auto styled-scroll">
          <DialogHeader className="px-5 pt-5 pb-1 text-left">
            <DialogTitle className="text-lg font-bold">Espace vendeur</DialogTitle>
            <DialogDescription className="text-xs">
              Performance de vos annonces et portefeuille.
            </DialogDescription>
          </DialogHeader>

          <div className="px-5 pb-5">
            {loading && !stats ? (
              <div className="space-y-3 py-2" aria-hidden>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="h-[74px] rounded-xl shimmer bg-muted" />
                  ))}
                </div>
                <div className="h-36 rounded-xl shimmer bg-muted" />
                <div className="h-24 rounded-xl shimmer bg-muted" />
              </div>
            ) : error ? (
              <div className="py-10 text-center">
                <p className="text-sm text-muted-foreground">{error}</p>
                <Button onClick={load} variant="outline" className="mt-4 h-11 touch-target">
                  Reessayer
                </Button>
              </div>
            ) : stats ? (
              <div className="space-y-5">
                {/* Indicateurs cles */}
                <section aria-label="Indicateurs de performance">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <KpiCard label="Annonces actives" value={String(stats.listingsActive)} icon={Tag} tone="green" />
                    <KpiCard label="En attente de validation" value={String(stats.listingsPending)} icon={Clock3} tone="amber" />
                    <KpiCard label="Vues totales" value={stats.totalViews.toLocaleString("fr-FR")} icon={Eye} tone="blue" />
                    <KpiCard label="Contacts reçus" value={stats.totalContacts.toLocaleString("fr-FR")} icon={MessageCircle} tone="blue" />
                    <KpiCard label="Conversion" value={`${stats.conversionPct} %`} icon={TrendingUp} tone="blue" />
                    <KpiCard label="Revenus ventes" value={formatCDF(stats.salesRevenue)} icon={ArrowUpRight} tone="green" sub={`${stats.salesCount} vente${stats.salesCount > 1 ? "s" : ""} finalisee${stats.salesCount > 1 ? "s" : ""}`} />
                    <KpiCard label="Portefeuille" value={formatCDF(stats.walletBalance)} icon={Wallet} tone="amber" sub="Solde disponible" />
                    <KpiCard label="Total annonces" value={String(stats.listingsTotal)} icon={Tag} tone="muted" sub={`${stats.listingsSold} vendue${stats.listingsSold > 1 ? "s" : ""}`} />
                  </div>
                </section>

                {/* Commandes des 7 derniers jours */}
                <section className="rounded-xl border border-border p-4" aria-label="Commandes des 7 derniers jours">
                  <p className="text-xs font-semibold">Commandes — 7 derniers jours</p>
                  <div className="mt-3 flex items-end gap-1.5 h-[76px]" role="img" aria-label="Histogramme des commandes par jour">
                    {stats.series.map((s, i) => (
                      <div key={`${s.label}-${i}`} className="flex-1 flex flex-col items-center justify-end gap-1 min-w-0" title={`${s.commandes} commande(s)`}>
                        <span className="text-[9px] font-semibold text-muted-foreground">{s.commandes > 0 ? s.commandes : ""}</span>
                        <div
                          className="w-full max-w-[34px] rounded-t-md bg-[#f5b301] transition-all"
                          style={{ height: `${Math.max(4, (s.commandes / maxOrders) * 56)}px`, opacity: s.commandes > 0 ? 1 : 0.25 }}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="mt-1.5 flex gap-1.5">
                    {stats.series.map((s, i) => (
                      <span key={`${s.label}-l-${i}`} className="flex-1 text-center text-[9px] text-muted-foreground truncate">
                        {s.label}
                      </span>
                    ))}
                  </div>
                </section>

                {/* Annonces arrivant a expiration */}
                {stats.expiringSoon.length > 0 && (
                  <section className="rounded-xl border border-[#f5b301]/40 bg-[#f5b301]/8 p-4" aria-label="Annonces arrivant a expiration">
                    <p className="text-xs font-semibold flex items-center gap-1.5">
                      <CalendarClock className="w-4 h-4 text-[#b07d00] shrink-0" aria-hidden /> Annonces arrivant a expiration
                    </p>
                    <ul className="mt-2.5 space-y-2 max-h-44 overflow-y-auto styled-scroll">
                      {stats.expiringSoon.map((c) => (
                        <li key={c.id} className="flex items-center gap-2 rounded-lg bg-card border border-border px-2.5 py-2">
                          <span className="min-w-0 flex-1">
                            <span className="block text-[12px] font-semibold truncate">{c.title}</span>
                            <span className="block text-[10px] text-muted-foreground mt-0.5">
                              Expire le {new Date(c.expiresAt).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}
                            </span>
                          </span>
                          <button
                            onClick={() => act(c.id, "RELIST")}
                            disabled={busy === `${c.id}:RELIST`}
                            className="shrink-0 h-8 px-2.5 rounded-lg border border-[#2d7ff0]/40 text-[#2d7ff0] text-[10.5px] font-semibold hover:bg-[#2d7ff0]/10 disabled:opacity-50 flex items-center gap-1"
                            aria-label={`Relancer l'annonce ${c.title} pour 30 jours`}
                          >
                            {busy === `${c.id}:RELIST` ? <Loader2 className="w-3 h-3 animate-spin" aria-hidden /> : <CalendarClock className="w-3 h-3" aria-hidden />}
                            Relancer 30 jours
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {/* Top annonces */}
                <section aria-label="Top annonces">
                  <p className="text-xs font-semibold mb-2">Top annonces</p>
                  {stats.topListings.length === 0 ? (
                    <p className="text-xs text-muted-foreground rounded-xl border border-border p-4 bg-muted/40">
                      Aucune annonce publiee pour le moment. Publiez votre premier vehicule pour suivre ses performances ici.
                    </p>
                  ) : (
                    <ul className="space-y-2 max-h-80 overflow-y-auto styled-scroll pr-0.5">
                      {stats.topListings.map((l) => (
                        <li key={l.id} className="rounded-xl border border-border p-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="text-[13px] font-semibold truncate">{l.title}</p>
                              <p className="mt-0.5 text-[11px] text-muted-foreground flex items-center gap-3 flex-wrap">
                                <span className="inline-flex items-center gap-1">
                                  <Eye className="w-3 h-3" aria-hidden /> {l.views} vues
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <MessageCircle className="w-3 h-3" aria-hidden /> {l.contactCount} contacts
                                </span>
                              </p>
                            </div>
                            <StatusBadge status={l.status} className="shrink-0" />
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {l.status === "AVAILABLE" && (
                              <ListActionBtn
                                onClick={() => act(l.id, "PAUSE")}
                                busy={busy === `${l.id}:PAUSE`}
                                label={`Mettre en pause l'annonce ${l.title}`}
                                cls="border-[#f5b301]/40 text-[#7a5800] dark:text-[#ffd44d] hover:bg-[#f5b301]/10"
                                icon={Pause}
                              >
                                Mettre en pause
                              </ListActionBtn>
                            )}
                            {l.status === "PAUSED" && (
                              <ListActionBtn
                                onClick={() => act(l.id, "RESUME")}
                                busy={busy === `${l.id}:RESUME`}
                                label={`Reactiver l'annonce ${l.title}`}
                                cls="border-[#2d7ff0]/40 text-[#2d7ff0] hover:bg-[#2d7ff0]/10"
                                icon={Play}
                              >
                                Reactiver
                              </ListActionBtn>
                            )}
                            {l.status !== "SOLD" && (
                              <ListActionBtn
                                onClick={() => act(l.id, "SOLD")}
                                busy={busy === `${l.id}:SOLD`}
                                label={`Marquer l'annonce ${l.title} comme vendue`}
                                cls="border-[#1a9e5c]/40 text-[#1a9e5c] hover:bg-[#1a9e5c]/10"
                                icon={CircleCheck}
                              >
                                Marquer vendue
                              </ListActionBtn>
                            )}
                            {confirmDelete !== l.id ? (
                              <ListActionBtn
                                onClick={() => setConfirmDelete(l.id)}
                                busy={false}
                                label={`Supprimer l'annonce ${l.title}`}
                                cls="border-[#e5352b]/30 text-[#e5352b] hover:bg-[#e5352b]/10"
                                icon={Trash2}
                              >
                                Supprimer
                              </ListActionBtn>
                            ) : (
                              <span className="inline-flex items-center gap-1.5">
                                <ListActionBtn
                                  onClick={() => act(l.id, "DELETE")}
                                  busy={busy === `${l.id}:DELETE`}
                                  label={`Confirmer la suppression de l'annonce ${l.title}`}
                                  cls="border-[#e5352b] bg-[#e5352b]/10 text-[#e5352b]"
                                  icon={Trash2}
                                >
                                  Confirmer
                                </ListActionBtn>
                                <ListActionBtn
                                  onClick={() => setConfirmDelete(null)}
                                  busy={false}
                                  label="Annuler la suppression"
                                  cls="border-border text-muted-foreground"
                                >
                                  Annuler
                                </ListActionBtn>
                              </span>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Pied : note commission + signature */}
                <div className="rounded-xl bg-muted/50 border border-border p-3 text-center">
                  <p className="text-[10.5px] text-muted-foreground leading-relaxed">
                    Commission Kosalisa prélevée uniquement sur les ventes finalisées.
                  </p>
                  <p className="mt-1 text-[10px] text-muted-foreground/70">
                    © HenoBuild Entreprise — Tous droits réservés.
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function KpiCard({
  label,
  value,
  icon: Icon,
  tone,
  sub,
}: {
  label: string;
  value: string;
  icon: typeof Eye;
  tone: "green" | "amber" | "blue" | "muted";
  sub?: string;
}) {
  const toneCls =
    tone === "green"
      ? "text-[#1a9e5c]"
      : tone === "amber"
        ? "text-[#b07d00] dark:text-[#ffd44d]"
        : tone === "blue"
          ? "text-[#2d7ff0]"
          : "text-muted-foreground";
  return (
    <div className="rounded-xl border border-border bg-muted/40 p-3 min-w-0">
      <p className="flex items-center gap-1.5 text-[10px] text-muted-foreground min-w-0">
        <Icon className={`w-3.5 h-3.5 shrink-0 ${toneCls}`} aria-hidden />
        <span className="truncate">{label}</span>
      </p>
      <p className="mt-1.5 text-[15px] font-bold truncate" title={value}>
        {value}
      </p>
      {sub && <p className="text-[9.5px] text-muted-foreground/80 truncate">{sub}</p>}
    </div>
  );
}

function ListActionBtn({
  onClick,
  busy,
  label,
  cls,
  icon: Icon,
  children,
}: {
  onClick: () => void;
  busy: boolean;
  label: string;
  cls: string;
  icon?: typeof Eye;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className={`h-8 px-2.5 rounded-lg border text-[10.5px] font-semibold disabled:opacity-50 flex items-center gap-1 min-w-0 ${cls}`}
      aria-label={label}
    >
      {busy && Icon ? (
        <Loader2 className="w-3 h-3 animate-spin" aria-hidden />
      ) : (
        Icon && <Icon className="w-3 h-3 shrink-0" aria-hidden />
      )}
      <span className="truncate">{children}</span>
    </button>
  );
}
