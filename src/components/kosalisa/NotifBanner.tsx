"use client";

// Kosalisa - Banniere in-app de notification (canal 2/4)
// (c) HenoBuild Entreprise - Tous droits reserves.
//
// Reference design : Uber/Bolt (banniere d'evenement de course avec action
// inline) + Linear (carte minimale, pas d'ornement, transition 200 ms).
//
// Regles :
//  - Meme visuel sur les 4 interfaces (Client, Vendeur, Chauffeur, Admin) :
//    une notif Kosalisa se reconnaît en 200 ms.
//  - Priorite differenciee : high = bord rouge, sticky 12 s, haptique forte ;
//    normal = 6 s ; low = 5 s, jamais vibrante.
//  - Actionnable : bouton d'action inline (Accepter / Repondre / Voir) qui
//    applique le deep link garanti.
//  - Hors ligne : la banniere reste fonctionnelle (file locale).
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef } from "react";
import {
  Bell,
  CarTaxiFront,
  CarFront,
  KeyRound,
  MessageCircle,
  ShieldCheck,
  Wallet,
  AlertTriangle,
  Megaphone,
  X,
} from "lucide-react";
import { useApp } from "@/stores/app-store";
import { openNotification } from "@/lib/client/notifications";
import type { NotificationDTO } from "@/types";

const TYPE_ICON: Record<string, typeof Bell> = {
  RIDE: CarTaxiFront,
  MESSAGE: MessageCircle,
  ORDER: CarFront,
  RENTAL: KeyRound,
  PAYMENT: Wallet,
  KYC: ShieldCheck,
  ALERT: AlertTriangle,
  INFO: Bell,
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

const AUTO_DISMISS_MS: Record<string, number> = { high: 12_000, normal: 6_000, low: 5_000 };

/** Carte d'une notification : puce coloree par type, action inline, fermeture. */
function BannerCard({ n }: { n: NotificationDTO }) {
  const dismissNotif = useApp((s) => s.dismissNotif);
  const Icon = TYPE_ICON[n.type] ?? Bell;
  const accent = TYPE_ACCENT[n.type] ?? "#2d7ff0";
  const high = n.priority === "high";

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -14, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -14, scale: 0.98 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className={`w-full rounded-2xl border bg-card shadow-card p-3.5 flex gap-3 items-start ${high ? "border-[#e5352b]/50" : "border-border"}`}
      role="status"
      aria-live={high ? "assertive" : "polite"}
    >
      <span
        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
        style={{ backgroundColor: `${accent}1f`, color: accent }}
        aria-hidden
      >
        <Icon className="w-4.5 h-4.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="text-[13px] font-bold leading-tight truncate">{n.title}</p>
          {high && (
            <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide text-[#e5352b] bg-[#e5352b]/10 border border-[#e5352b]/30 rounded-full px-1.5 py-0.5">
              Urgent
            </span>
          )}
        </div>
        <p className="text-[12px] text-muted-foreground mt-0.5 leading-snug line-clamp-2">{n.body}</p>
        <div className="flex items-center gap-2 mt-2.5">
          <button
            onClick={() => void openNotification(n)}
            className="h-9 min-h-9 px-3 rounded-lg bg-[#2d7ff0] text-white text-xs font-bold hover:bg-[#266fd4] active:scale-[0.98] transition-all touch-target"
          >
            {n.actionLabel ?? "Voir"}
          </button>
          <button
            onClick={() => dismissNotif(n.id)}
            className="h-9 min-h-9 px-2 rounded-lg text-muted-foreground text-xs font-semibold hover:bg-accent transition-colors touch-target"
            aria-label="Ignorer la notification"
          >
            Ignorer
          </button>
        </div>
      </div>
      <button
        onClick={() => dismissNotif(n.id)}
        className="p-1.5 rounded-lg text-muted-foreground hover:bg-accent transition-colors touch-target -mt-0.5 -mr-0.5"
        aria-label="Fermer"
      >
        <X className="w-4 h-4" aria-hidden />
      </button>
    </motion.div>
  );
}

export default function NotifBanner() {
  const queue = useApp((s) => s.notifQueue);
  const dismissNotif = useApp((s) => s.dismissNotif);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Auto-dismiss differencie par priorite (high reste plus longtemps).
  useEffect(() => {
    for (const n of queue) {
      if (!timers.current.has(n.id)) {
        const ms = AUTO_DISMISS_MS[n.priority] ?? 6_000;
        const t = setTimeout(() => {
          dismissNotif(n.id);
          timers.current.delete(n.id);
        }, ms);
        timers.current.set(n.id, t);
      }
    }
    return () => {
      /* les timers actifs sont laisses a leur chute, la file est bornee a 3 */
    };
  }, [queue, dismissNotif]);

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const t of map.values()) clearTimeout(t);
      map.clear();
    };
  }, []);

  // Deux cartes max a l'ecran : le reste attend dans la file (bornee a 3).
  const visible = queue.slice(-2);

  return (
    <div className="fixed inset-x-0 top-16 z-50 pointer-events-none" aria-label="Notifications en direct">
      <div className="max-w-xl mx-auto px-4 space-y-2 pointer-events-auto">
        <AnimatePresence initial={false}>
          {visible.map((n) => (
            <BannerCard key={n.id} n={n} />
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
