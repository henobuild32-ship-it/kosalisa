"use client";

// Kosalisa - Client API avec file d'attente offline (architecture offline-first)
// (c) HenoBuild Entreprise - Tous droits reserves.
//
// - Requetes GET/POST vers les routes /api/*
// - Si le reseau est indisponible, les actions non critiques (favoris, messages,
//   demandes de course) sont placees dans une file locale et rejouees au retour en ligne.
// - Erreurs normalisees via ApiError avec messages FR actionnables.

const QUEUE_KEY = "kosalisa.syncQueue.v1";
const QUEUE_LIMIT = 60;

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown> | null;
  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data || null;
  }
}

export interface QueuedRequest {
  id: string;
  path: string;
  method: string;
  body: Record<string, unknown> | undefined;
  ts: number;
}

interface ApiOptions {
  method?: string;
  body?: Record<string, unknown> | undefined;
  /** Actions rejouables hors ligne : mises en file si le reseau est indisponible */
  queue?: boolean;
  signal?: AbortSignal;
}

function readQueue(): QueuedRequest[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]") as QueuedRequest[];
  } catch {
    return [];
  }
}

function writeQueue(q: QueuedRequest[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-QUEUE_LIMIT)));
  } catch {
    /* quota */
  }
}

export function getQueue(): QueuedRequest[] {
  return readQueue();
}

export function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** Rejoue la file d'attente (appelle au retour en ligne). */
export async function flushQueue(): Promise<number> {
  const queue = readQueue();
  if (queue.length === 0) return 0;
  const remaining: QueuedRequest[] = [];
  let sent = 0;
  for (const item of queue) {
    try {
      const res = await fetch(item.path, {
        method: item.method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: item.body ? JSON.stringify(item.body) : undefined,
      });
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        // Livre ou echec definitif (4xx) : on retire de la file
        sent += res.ok ? 1 : 0;
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(item);
    }
  }
  writeQueue(remaining);
  return sent;
}

export async function api<T>(
  path: string,
  options: ApiOptions = {}
): Promise<T> {
  const { method = "GET", body, queue = false, signal } = options;

  if (isOffline() && queue && method === "POST") {
    const q = readQueue();
    q.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, path, method, body, ts: Date.now() });
    writeQueue(q);
    throw new ApiError("Action enregistree hors ligne. Elle sera envoyee au retour du reseau.", 0, { queued: true });
  }

  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      credentials: "include",
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch {
    if (queue && method === "POST") {
      const q = readQueue();
      q.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, path, method, body, ts: Date.now() });
      writeQueue(q);
      throw new ApiError("Action enregistree hors ligne. Elle sera envoyee au retour du reseau.", 0, { queued: true });
    }
    throw new ApiError("Connexion impossible. Verifiez votre reseau.", 0);
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const message = (data && typeof data.error === "string" && data.error) || "Une erreur est survenue. Reessayez.";
    throw new ApiError(message, res.status, data || undefined);
  }

  return data as T;
}

export function formatCDF(amount: number | null | undefined): string {
  if (amount == null) return "—";
  return `${Math.round(amount).toLocaleString("fr-FR").replace(/\u202f/g, " ")} FC`;
}

export function timeAgo(iso: string): string {
  const d = new Date(iso).getTime();
  const diff = Math.max(0, Date.now() - d);
  const m = Math.floor(diff / 60000);
  if (m < 1) return "a l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `il y a ${h} h`;
  const days = Math.floor(h / 24);
  if (days < 7) return `il y a ${days} j`;
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}
