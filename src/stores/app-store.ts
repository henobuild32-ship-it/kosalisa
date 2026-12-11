"use client";

// Kosalisa - Etat global de l'application (Zustand)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { create } from "zustand";
import type { NotificationDTO, SafeUser } from "@/types";

// 5 onglets de navigation : home | search | activities | messages | profile
// Vues ouvertes depuis le hub (aucun onglet actif) : ride | rent | market
export type Tab = "home" | "search" | "activities" | "messages" | "profile" | "ride" | "rent" | "market";

export interface OverlayState {
  authOpen: boolean;
  authMode: "login" | "register";
  carDetailId: string | null;
  chatUserId: string | null;
  legalKey: string | null; // cgu | cgv | privacy | mentions | about
  notificationsOpen: boolean;
  sellOpen: boolean; // assistant de vente de vehicule
  /** Intention suspendue pendant l'authentification : reprise automatique apres login/register. */
  pendingIntent: "sell-car" | null;
  ratingRide: {
    rideId: string;
    driverName: string;
    kind: "passenger";
  } | null;
  notifSettingsOpen: boolean; // reglages granulaires des notifications
  pushPrimerOpen: boolean; // pre-permission push (apres 1re action a valeur)
}

interface AppState extends OverlayState {
  booted: boolean; // splash termine
  onboarded: boolean;
  authChecked: boolean;
  user: SafeUser | null;
  adminActive: boolean;
  tab: Tab;
  online: boolean;
  connectionQuality: "good" | "weak" | "offline";
  queued: number;
  unreadNotifs: number;
  favorites: string[];
  driverView: boolean; // tableau de bord chauffeur affiche
  /** Mode Donnees reduites : images legeres, animations limitees (contexte reseau RDC). */
  dataSaver: boolean;
  /** File d'attente de la banniere in-app (max 3 affichees). */
  notifQueue: NotificationDTO[];
  /** Badges par onglet (deep link garanti : chaque notif pointe son onglet). */
  tabBadges: { messages: number; activities: number; profile: number };
  setDataSaver: (v: boolean) => void;
  setBooted: (v: boolean) => void;
  setOnboarded: (v: boolean) => void;
  setUser: (u: SafeUser | null) => void;
  setAdminActive: (v: boolean) => void;
  setTab: (t: Tab) => void;
  setOnline: (v: boolean) => void;
  setConnectionQuality: (v: "good" | "weak" | "offline") => void;
  setQueued: (n: number) => void;
  setUnreadNotifs: (n: number) => void;
  setFavorites: (ids: string[]) => void;
  toggleFavorite: (id: string) => void;
  setDriverView: (v: boolean) => void;
  enqueueNotif: (n: NotificationDTO) => void;
  dismissNotif: (id: string) => void;
  setTabBadges: (b: { messages: number; activities: number; profile: number }) => void;
  openAuth: (mode?: "login" | "register") => void;
  closeAuth: () => void;
  setAuthMode: (m: "login" | "register") => void;
  openCar: (id: string) => void;
  closeCar: () => void;
  openChat: (userId: string) => void;
  closeChat: () => void;
  openLegal: (key: string) => void;
  closeLegal: () => void;
  setNotificationsOpen: (v: boolean) => void;
  setNotifSettingsOpen: (v: boolean) => void;
  setPushPrimerOpen: (v: boolean) => void;
  setSellOpen: (v: boolean) => void;
  setPendingIntent: (i: "sell-car" | null) => void;
  openRating: (r: { rideId: string; driverName: string }) => void;
  closeRating: () => void;
  resetOverlays: () => void;
}

const storedOnboarding = () => {
  if (typeof window === "undefined") return true;
  return localStorage.getItem("kosalisa.onboarded") === "1";
};

const storedDataSaver = () => {
  if (typeof window === "undefined") return false;
  return localStorage.getItem("kosalisa.dataSaver") === "1";
};

export const useApp = create<AppState>((set) => ({
  booted: false,
  onboarded: storedOnboarding(),
  authChecked: false,
  user: null,
  adminActive: false,
  tab: "home",
  online: true,
  connectionQuality: "good",
  queued: 0,
  unreadNotifs: 0,
  favorites: [],
  driverView: false,
  dataSaver: storedDataSaver(),
  authOpen: false,
  authMode: "login",
  carDetailId: null,
  chatUserId: null,
  legalKey: null,
  notificationsOpen: false,
  notifSettingsOpen: false,
  pushPrimerOpen: false,
  sellOpen: false,
  pendingIntent: null,
  ratingRide: null,
  notifQueue: [],
  tabBadges: { messages: 0, activities: 0, profile: 0 },

  setBooted: (v) => set({ booted: v }),
  setOnboarded: (v) => {
    try {
      localStorage.setItem("kosalisa.onboarded", v ? "1" : "0");
    } catch {
      /* ignore */
    }
    set({ onboarded: v });
  },
  setUser: (u) => set({ user: u }),
  setAdminActive: (v) => set({ adminActive: v }),
  setTab: (t) => set({ tab: t, driverView: false }),
  setOnline: (v) => set({ online: v }),
  setConnectionQuality: (v) => set({ connectionQuality: v, online: v !== "offline" }),
  setQueued: (n) => set({ queued: n }),
  setUnreadNotifs: (n) => set({ unreadNotifs: n }),
  setFavorites: (ids) => set({ favorites: ids }),
  toggleFavorite: (id) =>
    set((s) => ({
      favorites: s.favorites.includes(id) ? s.favorites.filter((x) => x !== id) : [...s.favorites, id],
    })),
  setDriverView: (v) => set({ driverView: v }),
  setDataSaver: (v) => {
    try {
      localStorage.setItem("kosalisa.dataSaver", v ? "1" : "0");
    } catch {
      /* ignore */
    }
    // Passe la preference au CSS global (animations reduites) et au service worker
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("ksl-data-saver", v);
    }
    set({ dataSaver: v });
  },
  openAuth: (mode) => set((s) => ({ authOpen: true, authMode: mode || s.authMode })),
  closeAuth: () => set({ authOpen: false }),
  setAuthMode: (m) => set({ authMode: m }),
  openCar: (id) => set({ carDetailId: id }),
  closeCar: () => set({ carDetailId: null }),
  openChat: (userId) => set({ chatUserId: userId, authOpen: false }),
  closeChat: () => set({ chatUserId: null }),
  openLegal: (key) => set({ legalKey: key }),
  closeLegal: () => set({ legalKey: null }),
  setNotificationsOpen: (v) => set({ notificationsOpen: v }),
  setNotifSettingsOpen: (v) => set({ notifSettingsOpen: v }),
  setPushPrimerOpen: (v) => set({ pushPrimerOpen: v }),
  enqueueNotif: (n) =>
    set((s) => ({ notifQueue: [...s.notifQueue.filter((x) => x.id !== n.id), n].slice(-3) })),
  dismissNotif: (id) => set((s) => ({ notifQueue: s.notifQueue.filter((x) => x.id !== id) })),
  setTabBadges: (b) => set({ tabBadges: b }),
  setSellOpen: (v) => set({ sellOpen: v }),
  setPendingIntent: (i) => set({ pendingIntent: i }),
  openRating: (r) => set({ ratingRide: { rideId: r.rideId, driverName: r.driverName, kind: "passenger" } }),
  closeRating: () => set({ ratingRide: null }),
  resetOverlays: () =>
    set({ authOpen: false, carDetailId: null, chatUserId: null, legalKey: null, notificationsOpen: false, notifSettingsOpen: false, pushPrimerOpen: false, sellOpen: false, pendingIntent: null, ratingRide: null, driverView: false }),
}));
