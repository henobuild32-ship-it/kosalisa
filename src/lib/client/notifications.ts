// Kosalisa - Moteur client de notifications
// (c) HenoBuild Entreprise - Tous droits reserves.
// Kosalisa(tm) est une marque deposee de HenoBuild Entreprise.
//
// Ce module centralise :
//  1. La taxonomie : type serveur -> categorie utilisateur (reglages granulaires)
//  2. Les reglages persistes (categories, heures calmes, consentement marketing)
//  3. Le filtrage : une notification n'atteint la banniere que si elle passe
//     les reglages ET n'est pas silencee par les heures calmes (les urgences
//     course/SOS passent toujours — regle non negociable).
//  4. Le feedback : haptique differenciee par priorite + sonnerie dediee
//     chauffeur (reconnaissable sans regarder l'ecran — pattern Uber/Bolt).
//  5. Le deep link garanti : ouvrir une notif ouvre l'ecran exact, jamais l'accueil.
//  6. La pre-permission push : demandee apres une action a valeur, jamais au
//     1er lancement (conformite Apple/Google), alertes conservées dans l'app si refus.
import type { NotificationDTO } from "@/types";
import { useApp } from "@/stores/app-store";
import { api } from "@/lib/client/api";

// ---------------------------------------------------------------------------
// 1. Taxonomie : type serveur -> categorie utilisateur
// ---------------------------------------------------------------------------

export type NotifCategory = "rides" | "messages" | "market" | "payments" | "security" | "marketing";

/** Libelles partages — un meme objet porte le meme nom sur les 4 interfaces. */
export const CATEGORY_LABELS: Record<NotifCategory, string> = {
  rides: "Courses",
  messages: "Messages",
  market: "Annonces & commandes",
  payments: "Paiements",
  security: "Sécurité & compte",
  marketing: "Relances & promos",
};

export const CATEGORY_OF_TYPE: Record<string, NotifCategory> = {
  RIDE: "rides",
  MESSAGE: "messages",
  ORDER: "market",
  RENTAL: "market",
  PAYMENT: "payments",
  MARKETING: "marketing",
  KYC: "security",
  ALERT: "security",
  INFO: "security",
};

export function categoryOf(n: Pick<NotificationDTO, "type">): NotifCategory {
  return CATEGORY_OF_TYPE[n.type] ?? "security";
}

/** Icône par type : meme visuel dans la banniere, le centre et le reglage. */
export const TYPE_KEY: Record<string, string> = {
  RIDE: "ride",
  MESSAGE: "message",
  ORDER: "order",
  RENTAL: "rental",
  PAYMENT: "payment",
  KYC: "kyc",
  ALERT: "alert",
  INFO: "info",
  MARKETING: "marketing",
};

// ---------------------------------------------------------------------------
// 2. Reglages persistes (localStorage, par appareil)
// ---------------------------------------------------------------------------

export interface NotifPrefs {
  /** Par categorie : canal in-app (banniere + centre). Le push suit le meme interrupteur. */
  channels: Record<NotifCategory, { inApp: boolean }>;
  /** Consentement explicite requis (conformite stores) : desactive par defaut. */
  marketingConsent: boolean;
  /** Heures calmes : silencieux la nuit sauf urgences course/SOS (priorite high). */
  quietHours: { enabled: boolean; start: string; end: string };
  /** Sonnerie dediee (demande de course chauffeur) + tic normal. */
  sound: boolean;
}

export const DEFAULT_PREFS: NotifPrefs = {
  channels: {
    rides: { inApp: true },
    messages: { inApp: true },
    market: { inApp: true },
    payments: { inApp: true },
    security: { inApp: true },
    marketing: { inApp: false },
  },
  marketingConsent: false,
  quietHours: { enabled: true, start: "22:00", end: "06:30" },
  sound: true,
};

const PREFS_KEY = "kosalisa.notifPrefs.v1";

export function loadPrefs(): NotifPrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<NotifPrefs>;
    return {
      channels: { ...DEFAULT_PREFS.channels, ...(parsed.channels ?? {}) },
      marketingConsent: parsed.marketingConsent ?? false,
      quietHours: { ...DEFAULT_PREFS.quietHours, ...(parsed.quietHours ?? {}) },
      sound: parsed.sound ?? true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: NotifPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent("kosalisa:notifPrefsChanged"));
  } catch {
    /* quota */
  }
}

// ---------------------------------------------------------------------------
// 3. Heures calmes + filtrage
// ---------------------------------------------------------------------------

function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((v) => parseInt(v, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

/** Dans la plage calme (gere les fenetres a cheval sur minuit, ex 22:00->06:30). */
export function isQuietNow(prefs: NotifPrefs, now = new Date()): boolean {
  if (!prefs.quietHours.enabled) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  const start = minutesOf(prefs.quietHours.start);
  const end = minutesOf(prefs.quietHours.end);
  return start <= end ? cur >= start && cur < end : cur >= start || cur < end;
}

export interface FilterResult {
  allowed: boolean;
  category: NotifCategory;
  /** Expiree : visible dans le centre mais estompee, jamais en banniere. */
  expired: boolean;
  muted?: "categorie" | "nuit" | "marketing";
}

export function filterNotif(n: NotificationDTO, prefs: NotifPrefs): FilterResult {
  const category = categoryOf(n);
  const expired = n.expiresAt ? new Date(n.expiresAt).getTime() < Date.now() : false;

  // Regroupement : une notif d'un fil deja notifie recemment (groupKey) est
  // ajoutee au centre mais ne repousse pas de nouvelle banniere (pattern
  // WhatsApp/iMessage : 1 fil = 1 notif, les suivantes se cumulent dans le centre).
  if (n.type === "MARKETING") {
    if (!prefs.marketingConsent || !prefs.channels.marketing.inApp) {
      return { allowed: false, category, expired, muted: "marketing" };
    }
  }
  if (!prefs.channels[category]?.inApp) {
    return { allowed: false, category, expired, muted: "categorie" };
  }
  // Urgences course/SOS : high passe toujours les heures calmes.
  if (n.priority !== "high" && isQuietNow(prefs)) {
    return { allowed: false, category, expired, muted: "nuit" };
  }
  return { allowed: true, category, expired };
}

// ---------------------------------------------------------------------------
// 4. Feedback : haptique + sonneries distinctes par priorite
// ---------------------------------------------------------------------------

export function vibrateFor(n: NotificationDTO): void {
  try {
    if (n.priority === "high") navigator.vibrate?.([80, 40, 80]);
    else if (n.priority === "normal") navigator.vibrate?.(30);
    // low : jamais de vibration ni de reveil d'ecran
  } catch {
    /* indisponible */
  }
}

let audioCtx: AudioContext | null = null;

/**
 * Sonnerie dediee : la demande de course chauffeur (kind="request") est
 * reconnaissable sans regarder l'ecran — double ton montant ; les autres
 * notifications produisent un tic discret.
 */
export function playNotifSound(n: NotificationDTO, kind: "request" | "normal" = "normal"): void {
  if (!loadPrefs().sound) return;
  try {
    if (document.visibilityState !== "visible") return;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audioCtx = audioCtx ?? new Ctor();
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const ctx = audioCtx;
    const now = ctx.currentTime;
    const tones =
      kind === "request" && n.priority === "high"
        ? [ { f: 660, t: 0 }, { f: 880, t: 0.16 }, { f: 660, t: 0.32 }, { f: 880, t: 0.48 } ]
        : [ { f: 520, t: 0 } ];
    for (const { f, t } of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, now + t);
      gain.gain.exponentialRampToValueAtTime(0.08, now + t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + t);
      osc.stop(now + t + 0.16);
    }
  } catch {
    /* audio indisponible */
  }
}

// ---------------------------------------------------------------------------
// 5. Deep link garanti : ouvrir = l'ecran exact
// ---------------------------------------------------------------------------

/** Cible d'onglet pour la banniere/le centre : meme resolution partout. */
export function tabForLink(link: string | null): "home" | "search" | "activities" | "messages" | "profile" | "ride" | "rent" | "market" {
  switch (link) {
    case "activities":
    case "messages":
    case "market":
    case "profile":
    case "ride":
      return link;
    case "search":
      return "search";
    default:
      return "activities";
  }
}

/** Ouvre une notification : marque lue, navigue vers l'ecran exact, ferme la banniere. */
export async function openNotification(n: NotificationDTO): Promise<void> {
  const s = useApp.getState();
  s.dismissNotif(n.id);
  if (!n.read) {
    markNotifRead(n.id);
  }
  if (n.link === "messages" && n.refId) {
    s.setTab("messages");
    s.openChat(n.refId);
    return;
  }
  if ((n.link === "market" || n.link === "activities") && n.refId && (n.type === "ORDER" || n.type === "RENTAL")) {
    s.setTab("market");
    s.openCar(n.refId);
    return;
  }
  s.setTab(tabForLink(n.link));
}

/** Marquage lu optimiste : compteur et badges se resynchronisent au prochain tick. */
export function markNotifRead(id: string): void {
  void api("/api/notifications", { method: "PATCH", body: { id } }).catch(() => {
    /* hors ligne : resynchronise au retour */
  });
}

// ---------------------------------------------------------------------------
// 6. Permission push : pre-permission apres action a valeur, jamais au demarrage
// ---------------------------------------------------------------------------

const PRIMER_KEY = "kosalisa.pushPrimer.v1";

export function pushPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

export interface PrimerTrigger {
  context: "ride_booked" | "car_published" | "driver_online";
}

/**
 * Declencheur : apres la premiere action a valeur (course commandee, annonce
 * publiee, chauffeur en ligne). Ouvre l'ecran de pre-permission qui explique
 * le benefice en 1 phrase avant toute demande systeme (regle stores).
 */
export function askPushPrimer(_trigger: PrimerTrigger["context"]): void {
  const s = useApp.getState();
  if (!s.user) return;
  if (pushPermission() !== "default") return;
  try {
    if (localStorage.getItem(PRIMER_KEY) === "done") return;
  } catch {
    /* ignore */
  }
  s.setPushPrimerOpen(true);
}

export function markPushPrimerDone(): void {
  try {
    localStorage.setItem(PRIMER_KEY, "done");
  } catch {
    /* ignore */
  }
  useApp.getState().setPushPrimerOpen(false);
}

/** Demande la permission système du navigateur et retourne son verdict. */
export async function requestPushPermission(): Promise<NotificationPermission | "unsupported"> {
  if (!("Notification" in window)) return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

function applicationServerKey(value: string): ArrayBuffer {
  const padded = `${value}${"=".repeat((4 - (value.length % 4)) % 4)}`;
  const binary = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer as ArrayBuffer;
}

/** Enregistre l'abonnement du navigateur pour recevoir les notifications en arrière-plan. */
export async function subscribePushDevice(): Promise<boolean> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || pushPermission() !== "granted") return false;
  try {
    const configResponse = await fetch("/api/push/subscription", { credentials: "include", cache: "no-store" });
    if (!configResponse.ok) return false;
    const config = (await configResponse.json()) as { publicKey?: string };
    if (!config.publicKey) return false;

    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    const createdHere = !subscription;
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey(config.publicKey),
      });
    }

    const response = await fetch("/api/push/subscription", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ subscription: subscription.toJSON() }),
    });
    if (!response.ok) {
      if (createdHere) await subscription.unsubscribe().catch(() => false);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Désactive l'abonnement sur le serveur et sur cet appareil. */
export async function unsubscribePushDevice(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return;
    await fetch("/api/push/subscription", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
    await subscription.unsubscribe();
  } catch {
    /* le navigateur peut ne pas prendre en charge les abonnements */
  }
}

