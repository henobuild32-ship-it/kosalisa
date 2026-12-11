"use client";

// Kosalisa - Orchestrateur principal de l'application (SPA)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useEffect, useCallback } from "react";
import { ThemeProvider } from "next-themes";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import PwaRegister from "./PwaRegister";
import Splash from "./Splash";
import Onboarding from "./Onboarding";
import Header from "./Header";
import OfflineBanner from "./OfflineBanner";
import BottomNav from "./BottomNav";
import AuthSheet from "./AuthSheet";
import NotifEngine from "./NotifEngine";
import NotifBanner from "./NotifBanner";
import PushPrimer from "./PushPrimer";
import NotifSettingsSheet from "./NotifSettingsSheet";
import HomeView from "./home/HomeView";
import RideView from "./ride/RideView";
import RentView from "./rent/RentView";
import MarketView from "./market/MarketView";
import SearchView from "./search/SearchView";
import ActivitiesView from "./activities/ActivitiesView";
import ThreadsView from "./messages/ThreadsView";
import SellCarSheet from "./market/SellCarSheet";
import ProfileView from "./profile/ProfileView";
import CarDetailSheet from "./market/CarDetailSheet";
import MessagesChat from "./messages/MessagesChat";
import NotificationsSheet from "./profile/NotificationsSheet";
import LegalSheet from "./legal/LegalSheet";
import RatingDialog from "./ride/RatingDialog";
import AdminApp from "./admin/AdminApp";
import DriverDashboard from "./driver/DriverDashboard";
import { useApp } from "@/stores/app-store";
import { api, flushQueue, getQueue } from "@/lib/client/api";
import type { SafeUser } from "@/types";

// Cles de deep-link acceptees : onglets principaux + vues ouvertes depuis le hub
const TAB_KEYS = [
  "home",
  "search",
  "activities",
  "messages",
  "profile",
  "ride",
  "rent",
  "market",
] as const;

export default function KosalisaApp() {
  const booted = useApp((s) => s.booted);
  const setBooted = useApp((s) => s.setBooted);
  const onboarded = useApp((s) => s.onboarded);
  const authChecked = useApp((s) => s.authChecked);
  const user = useApp((s) => s.user);
  const adminActive = useApp((s) => s.adminActive);
  const tab = useApp((s) => s.tab);
  const driverView = useApp((s) => s.driverView);
  const online = useApp((s) => s.online);
  const setOnline = useApp((s) => s.setOnline);
  const setConnectionQuality = useApp((s) => s.setConnectionQuality);
  const setQueued = useApp((s) => s.setQueued);
  const setUser = useApp((s) => s.setUser);
  const setFavorites = useApp((s) => s.setFavorites);

  // --- Boot : splash ---
  useEffect(() => {
    const t = setTimeout(() => setBooted(true), 1600);
    return () => clearTimeout(t);
  }, [setBooted]);

  // --- Deep link PWA (?tab=...) : onglets + vues ouvertes depuis le hub ---
  useEffect(() => {
    try {
      const t = new URLSearchParams(window.location.search).get("tab");
      if (t && (TAB_KEYS as readonly string[]).includes(t)) {
        useApp.getState().setTab(t as (typeof TAB_KEYS)[number]);
      }
    } catch {
      /* ignore */
    }
  }, []);

  // --- Statut reseau + file de synchronisation offline ---
  useEffect(() => {
    const goOnline = async () => {
      setOnline(true);
      setConnectionQuality("good");
      const sent = await flushQueue();
      setQueued(getQueue().length);
      if (sent > 0) toast.success(`${sent} action(s) synchronisee(s) apres le retour du reseau.`);
    };
    const goOffline = () => {
      setOnline(false);
      setConnectionQuality("offline");
      toast.warning("Hors ligne — vos actions critiques sont sauvegardees et seront envoyees automatiquement.");
    };
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    setOnline(navigator.onLine);
    setConnectionQuality(navigator.onLine ? "good" : "offline");
    setQueued(getQueue().length);
    const updateQuality = async () => {
      if (!navigator.onLine) { setConnectionQuality("offline"); return; }
      const network = (navigator as Navigator & { connection?: { effectiveType?: string; downlink?: number } }).connection;
      if (network?.effectiveType === "2g" || network?.effectiveType === "slow-2g" || (network?.downlink !== undefined && network.downlink < 0.7)) {
        setConnectionQuality("weak"); return;
      }
      const started = performance.now();
      try {
        const response = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(5000) });
        setConnectionQuality(!response.ok || performance.now() - started > 1800 ? "weak" : "good");
      } catch { setConnectionQuality("weak"); }
    };
    const qualityTimer = window.setInterval(() => void updateQuality(), 30_000);
    void updateQuality();
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.clearInterval(qualityTimer);
    };
  }, [setOnline, setQueued, setConnectionQuality]);

  // --- Session courante ---
  const loadSession = useCallback(async () => {
    try {
      const data = await api<{ user: SafeUser | null }>("/api/auth/me");
      setUser(data.user);
      if (data.user) {
        try {
          const fav = await api<{ carIds: string[] }>("/api/favorites");
          setFavorites(fav.carIds || []);
        } catch {
          /* ignore */
        }
      }
    } catch {
      setUser(null);
    } finally {
      useApp.getState().authChecked = true;
    }
  }, [setUser, setFavorites]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  // --- Notifications : moteur dedie (canal in-app, diff, badges) ---
  // (monte dans les deux branches : utilisateur ET admin pour les SOS)

  const showOnboarding = booted && !onboarded;

  if (!booted) {
    return (
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
        <PwaRegister />
        <Splash onDone={() => setBooted(true)} />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
      <PwaRegister />

      {adminActive ? (
        <AdminApp />
      ) : (
        <div className="min-h-dvh flex flex-col bg-background">
          <Header />
          <OfflineBanner />
          <NotifEngine />
          <NotifBanner />
          <main className="flex-1 flex flex-col pb-nav" role="main">
            <AnimatePresence mode="wait">
              <motion.div
                key={driverView ? "driver" : tab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22, ease: "easeOut" }}
                className="flex-1 flex flex-col"
              >
                {driverView ? (
                  <DriverDashboard />
                ) : tab === "home" ? (
                  <HomeView />
                ) : tab === "search" ? (
                  <SearchView />
                ) : tab === "activities" ? (
                  <ActivitiesView />
                ) : tab === "messages" ? (
                  <ThreadsView />
                ) : tab === "ride" ? (
                  <RideView />
                ) : tab === "rent" ? (
                  <RentView />
                ) : tab === "market" ? (
                  <MarketView />
                ) : (
                  <ProfileView />
                )}
              </motion.div>
            </AnimatePresence>
          </main>
          <BottomNav />
        </div>
      )}

      {/* Onboarding premiere visite */}
      {showOnboarding && <Onboarding />}

      {/* Overlays globaux */}
      <AuthSheet />
      <SellCarSheet />
      <CarDetailSheet />
      <MessagesChat />
      <NotificationsSheet />
      <NotifSettingsSheet />
      <PushPrimer />
      <LegalSheet />
      <RatingDialog />

      {/* Lecteur d'ecran : statut reseau */}
      <span className="sr-only" aria-live="polite">
        {online ? "Application en ligne" : "Application hors ligne"}
      </span>
      <span className="sr-only">{authChecked ? "Session chargee" : "Chargement de la session"}</span>
    </ThemeProvider>
  );
}
