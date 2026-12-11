"use client";

// Kosalisa - Centre de notifications (canal 3/4 : historique complet)
// (c) HenoBuild Entreprise - Tous droits reserves.
//
// Reference design : Linear (inbox : filtres persistants, etats non lu/lu
// lisibles au premier regard, typographie calme) + WhatsApp/iMessage
// (regroupement par jour d'un meme fil via groupKey).
//
// Etats visuels obligatoires : non lu (point colore) / lu / actionnable
// (bouton inline) / expire (estompe, libelle "Expirée").
// Chaque element applique le deep link garanti : ouvrir = l'ecran exact.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bell,
  BellRing,
  CheckCheck,
  Info,
  CarTaxiFront,
  KeyRound,
  CarFront,
  Wallet,
  ShieldCheck,
  AlertTriangle,
  MessageCircle,
  Megaphone,
  Settings2,
} from "lucide-react";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { useApp } from "@/stores/app-store";
import { api, timeAgo } from "@/lib/client/api";
import { openNotification, categoryOf, CATEGORY_LABELS, type NotifCategory } from "@/lib/client/notifications";
import { EmptyState } from "@/components/kosalisa/shared";
import type { NotificationDTO } from "@/types";

const TYPE_ICON: Record<string, typeof Info> = {
  RIDE: CarTaxiFront,
  RENTAL: KeyRound,
  ORDER: CarFront,
  PAYMENT: Wallet,
  KYC: ShieldCheck,
  ALERT: AlertTriangle,
  MESSAGE: MessageCircle,
  INFO: Info,
  MARKETING: Megaphone,
};

const TYPE_ACCENT: Record<string, string> = {
  RIDE: "#f5b301",
  MESSAGE: "#2d7ff0",
  ORDER: "#2d7ff0",
  RENTAL: "#f5b301",
  PAYMENT: "#1a9e5c",
  KYC: "#1a9e5c",
  ALERT: "#e5352b",
  INFO: "#2d7ff0",
  MARKETING: "#7a5800",
};

type FilterKey = "all" | "unread" | NotifCategory;

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "Toutes" },
  { key: "rides", label: CATEGORY_LABELS.rides },
  { key: "messages", label: CATEGORY_LABELS.messages },
  { key: "market", label: "Annonces" },
  { key: "payments", label: "Paiements" },
  { key: "security", label: "Sécurité" },
];

function matchesFilter(n: NotificationDTO, f: FilterKey): boolean {
  if (f === "all") return true;
  if (f === "unread") return !n.read;
  return categoryOf(n) === f;
}

/** Entete de jour (Aujourd'hui / Hier / date) — repere WhatsApp. */
function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return "Aujourd'hui";
  if (same(d, yesterday)) return "Hier";
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
}

function NotifRow({ n }: { n: NotificationDTO }) {
  const Icon = TYPE_ICON[n.type] ?? Info;
  const accent = TYPE_ACCENT[n.type] ?? "#2d7ff0";
  const expired = n.expiresAt ? new Date(n.expiresAt).getTime() < Date.now() : false;

  return (
    <li>
      <div
        className={`w-full rounded-xl border p-3 flex gap-3 text-left transition-colors ${
          expired
            ? "border-border bg-card opacity-55"
            : n.read
              ? "border-border bg-card hover:border-muted-foreground/30"
              : "border-[#2d7ff0]/40 bg-[#2d7ff0]/8"
        }`}
      >
        <button
          onClick={() => void openNotification(n)}
          className="flex gap-3 min-w-0 flex-1 text-left touch-target"
          aria-label={`${n.title}${n.read ? "" : " — non lue"}`}
        >
          <span
            className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
            style={{ backgroundColor: `${accent}1a`, color: accent }}
            aria-hidden
          >
            <Icon className="w-4.5 h-4.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className={`text-sm leading-tight truncate ${n.read ? "font-medium" : "font-bold"}`}>{n.title}</p>
              {expired && (
                <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide text-muted-foreground border border-border rounded-full px-1.5 py-0.5">
                  Expirée
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed line-clamp-2">{n.body}</p>
            <p className="text-[10px] text-muted-foreground/70 mt-1">{timeAgo(n.createdAt)}</p>
          </div>
          {!n.read && !expired && <span className="w-2 h-2 rounded-full bg-[#2d7ff0] mt-1.5 shrink-0" aria-label="Non lue" />}
        </button>
        {/* Action inline : le bouton de la notification, sans ouvrir le detail */}
        {!expired && n.actionLabel && (
          <button
            onClick={() => void openNotification(n)}
            className="self-center shrink-0 h-9 min-h-9 px-3 rounded-lg border border-[#2d7ff0]/40 text-[#2d7ff0] text-xs font-bold hover:bg-[#2d7ff0]/10 active:scale-[0.98] transition-all touch-target"
          >
            {n.actionLabel}
          </button>
        )}
      </div>
    </li>
  );
}

export default function NotificationsSheet() {
  const open = useApp((s) => s.notificationsOpen);
  const setOpen = useApp((s) => s.setNotificationsOpen);
  const setUnreadNotifs = useApp((s) => s.setUnreadNotifs);
  const setNotifSettingsOpen = useApp((s) => s.setNotifSettingsOpen);
  const [items, setItems] = useState<NotificationDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<FilterKey>("all");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api<{ notifications: NotificationDTO[]; unread: number }>("/api/notifications");
      setItems(d.notifications || []);
      setUnreadNotifs(d.unread || 0);
    } catch {
      /* hors ligne */
    } finally {
      setLoading(false);
    }
  }, [setUnreadNotifs]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const markAll = async () => {
    try {
      await api("/api/notifications", { method: "PATCH", body: { all: true } });
      setItems((l) => l.map((n) => ({ ...n, read: true })));
      setUnreadNotifs(0);
    } catch {
      /* hors ligne */
    }
  };

  // Regroupement par jour, apres filtrage (Linear inbox + WhatsApp).
  const groups = useMemo(() => {
    const filtered = items.filter((n) => matchesFilter(n, filter));
    const out: { label: string; rows: NotificationDTO[] }[] = [];
    for (const n of filtered) {
      const label = dayLabel(n.createdAt);
      const last = out[out.length - 1];
      if (last && last.label === label) last.rows.push(n);
      else out.push({ label, rows: [n] });
    }
    return out;
  }, [items, filter]);

  const unreadCount = items.filter((n) => !n.read).length;

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerContent>
        <div className="mx-auto w-full max-w-md px-5 pb-8 safe-bottom max-h-[85dvh] overflow-y-auto styled-scroll">
          <DrawerHeader className="px-0 pt-3 flex-row items-start justify-between">
            <div>
              <DrawerTitle className="text-lg font-bold">Notifications</DrawerTitle>
              <DrawerDescription>Courses, messages, annonces et sécurité — historique complet.</DrawerDescription>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setNotifSettingsOpen(true)}
                className="p-2 rounded-lg text-muted-foreground hover:bg-accent transition-colors touch-target"
                aria-label="Paramètres des notifications"
              >
                <Settings2 className="w-4.5 h-4.5" aria-hidden />
              </button>
              <button
                onClick={markAll}
                disabled={unreadCount === 0}
                className="shrink-0 h-9 px-2.5 rounded-lg text-xs font-semibold text-muted-foreground hover:bg-accent transition-colors touch-target disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
              >
                <CheckCheck className="w-4 h-4" aria-hidden /> Tout lire
              </button>
            </div>
          </DrawerHeader>

          {/* Filtres persistants (Linear inbox) */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1 pb-2.5" role="tablist" aria-label="Filtres de notifications">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                role="tab"
                aria-selected={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={`shrink-0 h-8 px-3 rounded-full text-xs font-semibold transition-colors touch-target border ${
                  filter === f.key
                    ? "bg-[#2d7ff0] text-white border-[#2d7ff0]"
                    : "bg-card text-muted-foreground border-border hover:border-muted-foreground/40"
                }`}
              >
                {f.label}
              </button>
            ))}
            <button
              role="tab"
              aria-selected={filter === "unread"}
              onClick={() => setFilter(filter === "unread" ? "all" : "unread")}
              className={`shrink-0 h-8 px-3 rounded-full text-xs font-bold transition-colors touch-target border inline-flex items-center gap-1 ${
                filter === "unread"
                  ? "bg-[#e5352b] text-white border-[#e5352b]"
                  : "bg-card text-muted-foreground border-border hover:border-muted-foreground/40"
              }`}
            >
              <BellRing className="w-3.5 h-3.5" aria-hidden />
              Non lues
            </button>
          </div>

          {loading && items.length === 0 ? (
            <div className="space-y-2" aria-hidden>
              <div className="h-16 rounded-xl shimmer bg-muted" />
              <div className="h-16 rounded-xl shimmer bg-muted" />
              <div className="h-16 rounded-xl shimmer bg-muted" />
            </div>
          ) : groups.length === 0 ? (
            <EmptyState
              icon={Bell}
              title={filter === "unread" ? "Aucune notification non lue" : "Aucune notification"}
              text="Vos courses, messages, annonces et alertes de sécurité apparaîtront ici, regroupées par jour."
            />
          ) : (
            <div className="space-y-4" aria-live="polite">
              {groups.map((g) => (
                <section key={g.label} aria-label={g.label}>
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground/70 px-1 pb-1.5">
                    {g.label}
                  </p>
                  <ul className="space-y-2">
                    {g.rows.map((n) => (
                      <NotifRow key={n.id} n={n} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
