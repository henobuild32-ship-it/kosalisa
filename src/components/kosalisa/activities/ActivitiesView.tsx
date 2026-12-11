"use client";

// Kosalisa - Mes activites : commandes d'achat, reservations de location, courses
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useCallback, useEffect, useState } from "react";
import {
  ClipboardList,
  CalendarClock,
  CarTaxiFront,
  CarFront,
  CircleUser,
  ArrowRight,
  CreditCard,
} from "lucide-react";
import { useApp } from "@/stores/app-store";
import { api, formatCDF, timeAgo } from "@/lib/client/api";
import { EmptyState, FooterSignature, StatusBadge } from "@/components/kosalisa/shared";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { OrderDTO, RentalDTO, RideDTO } from "@/types";

const PAYMENT_LABELS: Record<string, string> = {
  MOBILE_MONEY: "Mobile Money",
  CASH: "Cash",
  CARD: "Carte",
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

function Thumb({ src, alt }: { src: string | null; alt: string }) {
  return (
    <span className="w-14 h-14 rounded-xl bg-muted overflow-hidden flex items-center justify-center shrink-0">
      {src ? (
        <img src={src} alt={alt} loading="lazy" className="w-full h-full object-cover" />
      ) : (
        <CarFront className="w-6 h-6 text-muted-foreground" aria-hidden />
      )}
    </span>
  );
}

/* ---------------- Commandes ---------------- */
function OrdersTab({ onBrowse }: { onBrowse: () => void }) {
  const [orders, setOrders] = useState<OrderDTO[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    api<{ orders?: OrderDTO[] }>("/api/orders")
      .then((d) => {
        setOrders(d.orders || []);
        setFailed(false);
      })
      .catch(() => {
        setOrders((prev) => (prev && prev.length > 0 ? prev : []));
        setFailed(true);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (orders === null) {
    return (
      <div className="space-y-2" aria-hidden>
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-[86px] rounded-2xl border border-border shimmer bg-card" />
        ))}
      </div>
    );
  }

  if (orders.length === 0) {
    return failed ? (
      <EmptyState
        icon={ClipboardList}
        title="Chargement impossible"
        text="Vos commandes n'ont pas pu etre chargees. Verifiez votre connexion puis reessayez."
        action="Réessayer"
        onAction={load}
      />
    ) : (
      <EmptyState
        icon={ClipboardList}
        title="Aucune commande"
        text="Vos achats de véhicules apparaîtront ici, avec leur statut de paiement et de livraison."
        action="Acheter une voiture"
        onAction={onBrowse}
      />
    );
  }

  return (
    <ul className="space-y-2" aria-label="Mes commandes">
      {orders.map((o) => (
        <li
          key={o.id}
          className="rounded-2xl border border-border bg-card p-3 flex items-center gap-3 shadow-card min-w-0"
        >
          <Thumb src={o.carImage} alt={`Photo : ${o.carTitle}`} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <p className="text-sm font-semibold truncate">{o.carTitle}</p>
              <StatusBadge status={o.status} className="shrink-0" />
            </div>
            <p className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1.5 min-w-0">
              <CreditCard className="w-3 h-3 shrink-0" aria-hidden />
              <span className="truncate">{PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod}</span>
              {o.paymentRef && <span className="truncate">· Réf. {o.paymentRef}</span>}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {formatDate(o.createdAt)} · {timeAgo(o.createdAt)}
            </p>
          </div>
          <p className="text-sm font-bold text-[#2d7ff0] shrink-0">{formatCDF(o.amount)}</p>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- Reservations ---------------- */
function RentalsTab({ onBrowse }: { onBrowse: () => void }) {
  const [rentals, setRentals] = useState<RentalDTO[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    api<{ rentals?: RentalDTO[] }>("/api/rentals/mine")
      .then((d) => {
        setRentals(d.rentals || []);
        setFailed(false);
      })
      .catch(() => {
        setRentals((prev) => (prev && prev.length > 0 ? prev : []));
        setFailed(true);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (rentals === null) {
    return (
      <div className="space-y-2" aria-hidden>
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-[86px] rounded-2xl border border-border shimmer bg-card" />
        ))}
      </div>
    );
  }

  if (rentals.length === 0) {
    return failed ? (
      <EmptyState
        icon={CalendarClock}
        title="Chargement impossible"
        text="Vos reservations n'ont pas pu etre chargees. Verifiez votre connexion puis reessayez."
        action="Réessayer"
        onAction={load}
      />
    ) : (
      <EmptyState
        icon={CalendarClock}
        title="Aucune réservation"
        text="Vos locations de véhicules apparaîtront ici, avec leurs dates et leur contrat signé."
        action="Louer un véhicule"
        onAction={onBrowse}
      />
    );
  }

  return (
    <ul className="space-y-2" aria-label="Mes réservations">
      {rentals.map((r) => (
        <li key={r.id} className="rounded-2xl border border-border bg-card p-3 flex items-center gap-3 shadow-card min-w-0">
          <Thumb src={r.carImage} alt={`Photo : ${r.carTitle}`} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <p className="text-sm font-semibold truncate">{r.carTitle}</p>
              <StatusBadge status={r.status} className="shrink-0" />
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Du {formatDate(r.startDate)} au {formatDate(r.endDate)} · {r.days} jour{r.days > 1 ? "s" : ""}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Caution {formatCDF(r.deposit)} · {r.contractSigned ? "Contrat signé" : "Contrat en attente de signature"}
            </p>
          </div>
          <p className="text-sm font-bold text-[#2d7ff0] shrink-0">{formatCDF(r.totalAmount)}</p>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- Courses ---------------- */
function RidesTab({ onBrowse }: { onBrowse: () => void }) {
  const [active, setActive] = useState<RideDTO | null>(null);
  const [history, setHistory] = useState<RideDTO[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    api<{ active: RideDTO | null; history?: RideDTO[] }>("/api/rides/mine?history=1")
      .then((d) => {
        setActive(d.active ?? null);
        setHistory(d.history || []);
        setFailed(false);
      })
      .catch(() => {
        setHistory((prev) => (prev && prev.length > 0 ? prev : []));
        setFailed(true);
      });
  }, []);

  useEffect(() => {
    load();
    const iv = setInterval(load, 8000);
    return () => clearInterval(iv);
  }, [load]);

  if (history === null) {
    return (
      <div className="space-y-2" aria-hidden>
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-[86px] rounded-2xl border border-border shimmer bg-card" />
        ))}
      </div>
    );
  }

  if (history.length === 0 && !active) {
    return failed ? (
      <EmptyState
        icon={CarTaxiFront}
        title="Chargement impossible"
        text="Vos courses n'ont pas pu etre chargees. Verifiez votre connexion puis reessayez."
        action="Réessayer"
        onAction={load}
      />
    ) : (
      <EmptyState
        icon={CarTaxiFront}
        title="Aucune course"
        text="Vos trajets apparaîtront ici : départ, destination, prix et statut de chaque course."
        action="Commander une course"
        onAction={onBrowse}
      />
    );
  }

  return (
    <div className="space-y-2" aria-label="Mes courses">
      {active && (
        <article className="rounded-2xl border border-[#1a9e5c]/40 bg-[#1a9e5c]/8 p-3 flex items-center gap-3 min-w-0" aria-live="polite">
          <span className="w-14 h-14 rounded-xl bg-[#1a9e5c]/15 flex items-center justify-center shrink-0">
            <CarTaxiFront className="w-6 h-6 text-[#1a9e5c]" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <p className="text-sm font-semibold truncate">
                {active.pickupLabel} <ArrowRight className="inline w-3 h-3" aria-hidden /> {active.destLabel}
              </p>
              <StatusBadge status={active.status} className="shrink-0" />
            </div>
            <p className="text-[11px] text-muted-foreground mt-1 truncate">
              {active.status === "SCHEDULED" ? `Réservation prévue le ${active.scheduledFor ? new Date(active.scheduledFor).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "à confirmer"}` : `Course en cours${active.driverName ? ` · ${active.driverName}` : ""}`}
            </p>
          </div>
          <p className="text-sm font-bold text-[#2d7ff0] shrink-0">{formatCDF(active.price)}</p>
        </article>
      )}
      <ul aria-label="Historique des courses">
        {history.map((r) => (
          <li key={r.id} className="rounded-2xl border border-border bg-card p-3 flex items-center gap-3 shadow-card min-w-0">
            <span className="w-14 h-14 rounded-xl bg-muted flex items-center justify-center shrink-0">
              <CarTaxiFront className="w-6 h-6 text-muted-foreground" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <p className="text-sm font-semibold truncate">
                  {r.pickupLabel} <ArrowRight className="inline w-3 h-3" aria-hidden /> {r.destLabel}
                </p>
                <StatusBadge status={r.status} className="shrink-0" />
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 truncate">
                {r.driverName ? `Chauffeur : ${r.driverName}` : "Sans chauffeur"} · {Number(r.distanceKm).toFixed(1)} km
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {formatDate(r.createdAt)} · {timeAgo(r.createdAt)}
              </p>
            </div>
            <p className="text-sm font-bold text-[#2d7ff0] shrink-0">{formatCDF(r.price)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ================================================================ */
export default function ActivitiesView() {
  const user = useApp((s) => s.user);
  const openAuth = useApp((s) => s.openAuth);
  const setTab = useApp((s) => s.setTab);

  return (
    <div className="flex flex-col px-4 pt-4">
      <div className="max-w-xl w-full mx-auto flex flex-col">
        <h1 className="text-lg font-bold tracking-tight">Mes activités</h1>
        <p className="text-xs text-muted-foreground">Commandes, réservations et courses, au même endroit.</p>

        {!user ? (
          <EmptyState
            icon={CircleUser}
            title="Connexion requise"
            text="Connectez-vous pour consulter vos commandes, vos réservations et l'historique de vos courses."
            action="Se connecter"
            onAction={() => openAuth("login")}
          />
        ) : (
          <Tabs defaultValue="orders" className="mt-3">
            <TabsList className="grid grid-cols-3 w-full h-11 rounded-xl bg-card border border-border" aria-label="Types d'activités">
              <TabsTrigger value="orders" className="min-w-0 gap-1.5 touch-target rounded-lg text-xs data-[state=active]:bg-[#2d7ff0] data-[state=active]:text-white">
                <ClipboardList className="w-3.5 h-3.5 shrink-0" aria-hidden /> <span className="truncate">Commandes</span>
              </TabsTrigger>
              <TabsTrigger value="rentals" className="min-w-0 gap-1.5 touch-target rounded-lg text-xs data-[state=active]:bg-[#2d7ff0] data-[state=active]:text-white">
                <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden /> <span className="truncate">Réservations</span>
              </TabsTrigger>
              <TabsTrigger value="rides" className="min-w-0 gap-1.5 touch-target rounded-lg text-xs data-[state=active]:bg-[#2d7ff0] data-[state=active]:text-white">
                <CarTaxiFront className="w-3.5 h-3.5 shrink-0" aria-hidden /> <span className="truncate">Courses</span>
              </TabsTrigger>
            </TabsList>
            <TabsContent value="orders" className="mt-3">
              <OrdersTab onBrowse={() => setTab("market")} />
            </TabsContent>
            <TabsContent value="rentals" className="mt-3">
              <RentalsTab onBrowse={() => setTab("rent")} />
            </TabsContent>
            <TabsContent value="rides" className="mt-3">
              <RidesTab onBrowse={() => setTab("ride")} />
            </TabsContent>
          </Tabs>
        )}

        <FooterSignature className="max-w-xl w-full" />
      </div>
    </div>
  );
}
