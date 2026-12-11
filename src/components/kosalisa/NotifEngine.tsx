"use client";

// Kosalisa - Moteur de notifications (canal in-app, polling differentiel)
// (c) HenoBuild Entreprise - Tous droits reserves.
//
// Reference design : Uber/Bolt (flux temps reel des demandes de course) et
// Linear (inbox silencieuse, jamais d'animation gratuite).
//
// Comportement reseau RDC :
//  - diff incrementale ?since= (payload minimal), jamais la liste complete
//  - pause quand l'onglet est cache ; tick immediat au retour au premier plan
//  - interval allonge en mode Donnees reduites (60 s au lieu de 25 s)
//  - hors ligne : rien ne casse, resynchronisation au retour
import { useEffect, useRef } from "react";
import { useApp, type Tab } from "@/stores/app-store";
import { api } from "@/lib/client/api";
import {
  categoryOf,
  filterNotif,
  loadPrefs,
  playNotifSound,
  vibrateFor,
} from "@/lib/client/notifications";
import type { NotificationDTO } from "@/types";

/** Badge -> onglet : chaque notification pointe l'onglet qui la concerne. */
function tabOf(n: NotificationDTO): "messages" | "activities" | "profile" {
  const c = categoryOf(n);
  if (c === "messages") return "messages";
  if (c === "rides" || c === "market") return "activities";
  return "profile";
}

export default function NotifEngine() {
  const user = useApp((s) => s.user);
  const dataSaver = useApp((s) => s.dataSaver);
  const lastIso = useRef<string | null>(null);
  const groupSeen = useRef<Map<string, number>>(new Map());
  const lastUnread = useRef<number>(-1);

  useEffect(() => {
    if (!user) {
      lastIso.current = null;
      groupSeen.current.clear();
      lastUnread.current = -1;
      useApp.getState().setTabBadges({ messages: 0, activities: 0, profile: 0 });
      return;
    }

    let alive = true;

    const tick = async () => {
      if (document.hidden || !alive) return;
      try {
        // 1) Diff incrementale : uniquement les notifications nouvelles.
        const url = lastIso.current
          ? `/api/notifications?since=${encodeURIComponent(lastIso.current)}`
          : "/api/notifications?count=1";
        const data = await api<{
          notifications: NotificationDTO[];
          unread: number;
          serverTime?: string;
        }>(url);

        if (!alive) return;
        // Chevauchement de 1 s : aucune notification ne peut etre ratee entre
        // deux ticks (les doublons sont absorbés par le dedoublonnage groupSeen).
        if (data.serverTime) {
          lastIso.current = new Date(new Date(data.serverTime).getTime() - 1000).toISOString();
        }

        // 2) Banniere in-app : filtrage reglages + heures calmes + regroupement.
        const prefs = loadPrefs();
        const now = Date.now();
        for (const n of data.notifications || []) {
          if (!n.read) {
            const gk = n.groupKey || n.id;
            const seenAt = groupSeen.current.get(gk);
            // Pattern WhatsApp/iMessage : 1 fil = 1 banniere, les suivantes
            // se cumulent silencieusement dans le centre de notifications.
            if (seenAt && now - seenAt < 60_000) continue;
          }
          const verdict = filterNotif(n, prefs);
          if (!verdict.allowed || verdict.expired) continue;
          if (!n.read) {
            groupSeen.current.set(n.groupKey || n.id, Date.now());
            vibrateFor(n);
            playNotifSound(n, n.type === "RIDE" && n.link === "ride" ? "request" : "normal");
            useApp.getState().enqueueNotif(n);
          }
        }

        // 3) Compteur global + badges par onglet + badge icone PWA.
        if (data.unread !== lastUnread.current) {
          lastUnread.current = data.unread;
          useApp.getState().setUnreadNotifs(data.unread);
          try {
            if (data.unread > 0 && "setAppBadge" in navigator) {
              (navigator as Navigator & { setAppBadge: (n: number) => void }).setAppBadge(data.unread);
            } else if (data.unread === 0 && "clearAppBadge" in navigator) {
              (navigator as Navigator & { clearAppBadge: () => void }).clearAppBadge();
            }
          } catch {
            /* badge non supporte */
          }
          // Recalcul des badges par onglet uniquement quand le compteur bouge.
          api<{ notifications: NotificationDTO[] }>("/api/notifications?unread=1")
            .then((d) => {
              const b = { messages: 0, activities: 0, profile: 0 };
              for (const n of d.notifications || []) {
                if (!n.read) b[tabOf(n)] += 1;
              }
              useApp.getState().setTabBadges(b);
            })
            .catch(() => {
              /* hors ligne */
            });
        }
      } catch {
        /* hors ligne : le cache et la file offline continuent de fonctionner */
      }
    };

    tick();
    const iv = setInterval(tick, dataSaver ? 60_000 : 25_000);
    const onVisible = () => {
      if (!document.hidden) void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user, dataSaver]);

  // Deep link depuis le service worker (clic sur une notification push) :
  // ouvre l'ecran exact contenu dans l'URL de la notification.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "KOSALISA_DEEPLINK") return;
      try {
        const url = new URL(event.data.url as string, window.location.origin);
        const tab = url.searchParams.get("tab");
        const chat = url.searchParams.get("chat");
        if (chat) {
          useApp.getState().setTab("messages");
          useApp.getState().openChat(chat);
        } else if (tab) {
          useApp.getState().setTab(tab as Tab);
        }
      } catch {
        /* ignore */
      }
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, []);

  return null;
}
