"use client";

// Kosalisa - Enregistrement du Service Worker + mise a jour progressive
// (c) HenoBuild Entreprise - Tous droits reserves.
// En aperçu local, le SW reste enregistré pour tester les notifications push,
// sans mettre en cache les réponses Next.js/HMR. En production, le cache offline est actif.
import { useEffect } from "react";

export default function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    let refreshing = false;

    const isDev = process.env.NODE_ENV !== "production";
    const isLocalPreview = ["localhost", "127.0.0.1"].includes(window.location.hostname);

    if (isDev && !isLocalPreview) {
      // Purge des anciens SW et caches issus d'une session precedente
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {
          /* ignore */
        });
      if ("caches" in window) {
        caches
          .keys()
          .then((keys) => Promise.all(keys.filter((k) => k.startsWith("kosalisa-")).map((k) => caches.delete(k))))
          .catch(() => {
            /* ignore */
          });
      }
      return;
    }

    const onUpdate = (reg: ServiceWorkerRegistration) => {
      reg.addEventListener("statechange", () => {
        const sw = reg.installing || reg.waiting;
        if (sw && sw.state === "activated") {
          if (!refreshing) {
            refreshing = true;
            window.location.reload();
          }
        }
      });
    };

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((reg) => {
        reg.addEventListener("updatefound", () => onUpdate(reg));
      })
      .catch(() => {
        /* SW indisponible : l'app reste fonctionnelle en ligne */
      });

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });
  }, []);

  return null;
}
