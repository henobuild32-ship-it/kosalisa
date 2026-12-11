// Kosalisa - Limitation de debit et anti-bruteforce (en memoire)
// (c) HenoBuild Entreprise - Tous droits reserves.
//
// Fenetre glissante par cle (ip+route) avec verrouillage progressif sur echec.

interface Bucket {
  hits: number[];
  fails: number;
  lockUntil: number;
}

const buckets = new Map<string, Bucket>();

function prune(b: Bucket, now: number, windowMs: number) {
  b.hits = b.hits.filter((t) => now - t < windowMs);
}

/**
 * Limiteur de debit. Retourne { allowed, retryAfterSeconds }.
 */
export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b) {
    b = { hits: [], fails: 0, lockUntil: 0 };
    buckets.set(key, b);
  }
  prune(b, now, windowMs);
  if (b.lockUntil > now) {
    return { allowed: false, retryAfterSeconds: Math.ceil((b.lockUntil - now) / 1000) };
  }
  if (b.hits.length >= limit) {
    const oldest = b.hits[0] || now;
    return { allowed: false, retryAfterSeconds: Math.ceil((windowMs - (now - oldest)) / 1000) };
  }
  b.hits.push(now);
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Verrouillage progressif apres echecs repetes (login / OTP / paiement).
 * - 5 echecs : 30 s, puis x2 a chaque palier jusqu'a 15 minutes.
 */
export function registerFailure(key: string) {
  const b = buckets.get(key);
  if (!b) return;
  b.fails += 1;
  if (b.fails >= 5) {
    const step = Math.min(b.fails - 5, 6);
    b.lockUntil = Date.now() + 30_000 * Math.pow(2, step);
    b.hits = [];
  }
}

export function clearFailures(key: string) {
  const b = buckets.get(key);
  if (b) {
    b.fails = 0;
    b.lockUntil = 0;
  }
}

/** Extraction de l'IP cliente (derriere le gateway) */
export function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local";
}
