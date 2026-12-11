// Kosalisa - Helpers API : reponses standardisees, audit, garde d'authentification
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import { getClientIp } from "@/lib/rate-limit";

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function fail(message: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

export interface Guarded {
  user: SessionUser;
  res: NextResponse | null;
}

/** Charge la session utilisateur ; renvoie res=401 si absente. */
export async function requireUser(req: Request): Promise<Guarded> {
  const user = await getSessionUser(req);
  if (!user) return { user: null as unknown as SessionUser, res: fail("Session requise. Veuillez vous connecter.", 401) };
  return { user, res: null };
}

/** Journal d'audit immutable (actions sensibles). */
export async function audit(actor: string, action: string, target?: string, details?: string, req?: Request) {
  try {
    await db.auditLog.create({
      data: {
        actor,
        action,
        target: target || null,
        details: details || null,
        ip: req ? getClientIp(req) : null,
      },
    });
  } catch {
    // L'audit ne doit jamais casser le flux applicatif
  }
}

/** Nettoyage basique des entrees utilisateur (anti-XSS stocke) */
export function sanitize(input: unknown, maxLength = 2000): string {
  if (typeof input !== "string") return "";
  return input
    .replace(/[<>]/g, "")
    .replace(/\u0000/g, "")
    .trim()
    .slice(0, maxLength);
}

export function sanitizeEmail(input: unknown): string {
  const s = sanitize(input, 200).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : "";
}
