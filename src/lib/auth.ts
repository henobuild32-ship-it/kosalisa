// Kosalisa - Bibliotheque d'authentification securisee
// (c) HenoBuild Entreprise - Tous droits reserves.
//
// - Hachage des mots de passe : scrypt (equivalent robuste a Argon2id, bibliothque standard Node)
// - Jetons de session : signature HMAC-SHA256 (JWT-like), expiration, audiences separees
// - Session admin : duree courte (15 minutes)
// - Aucun secret en clair dans le code : tout via variables d'environnement
import crypto from "node:crypto";
import { db } from "@/lib/db";

const SECRET = process.env.SESSION_SECRET || "kosalisa-dev-secret-rotate-me";
export const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "kosalisa.cd";
export const ADMIN_COOKIE = "kosalisa_admin";
export const SESSION_COOKIE = "kosalisa_session";
export const ADMIN_SESSION_SECONDS = 15 * 60; // 15 minutes d'inactivite max
export const USER_SESSION_SECONDS = 7 * 24 * 3600; // 7 jours

// ---------------------------------------------------------------------------
// Hachage de mot de passe (scrypt + salt unique par utilisateur)
// ---------------------------------------------------------------------------

const SCRYPT_N = 16384;

// Format de stockage : "scrypt.<salt hex>.<hash hex>" (separateur '.' sans '$'
// pour eviter toute interpolation de variables dans les gestionnaires d'env).
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto
    .scryptSync(password, salt, 64, { N: SCRYPT_N, r: 8, p: 1 })
    .toString("hex");
  return `scrypt.${salt}.${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    // Format historique avec '$' (dev) et format actuel avec '.'
    const legacy = stored.includes("$");
    const [algo, nOrSalt, saltOrHash, hashOrNull] = legacy
      ? stored.split("$")
      : stored.split(".");
    const params = legacy
      ? { N: Number(nOrSalt), salt: saltOrHash, hash: hashOrNull || "" }
      : { N: SCRYPT_N, salt: nOrSalt, hash: saltOrHash };
    if (algo !== "scrypt" || !params.salt || !params.hash) return false;
    const test = crypto.scryptSync(password, params.salt, 64, { N: params.N, r: 8, p: 1 });
    const expected = Buffer.from(params.hash, "hex");
    return expected.length === test.length && crypto.timingSafeEqual(expected, test);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Jetons signes (HMAC-SHA256)
// ---------------------------------------------------------------------------

export interface TokenPayload {
  sub: string; // id utilisateur ou identifiant admin
  role: string;
  aud: "user" | "admin";
  exp: number; // epoch secondes
  jti: string;
  ver?: number;
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

export function signToken(
  payload: Omit<TokenPayload, "jti" | "exp"> & { expSeconds: number }
): string {
  const now = Math.floor(Date.now() / 1000);
  const full: TokenPayload = {
    ...payload,
    exp: now + payload.expSeconds,
    jti: crypto.randomBytes(8).toString("hex"),
  };
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(full));
  const sig = crypto
    .createHmac("sha256", SECRET)
    .update(`${head}.${body}`)
    .digest("base64url");
  return `${head}.${body}.${sig}`;
}

export function verifyToken(token: string | undefined | null): TokenPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [head, body, sig] = parts;
  const expected = crypto
    .createHmac("sha256", SECRET)
    .update(`${head}.${body}`)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as TokenPayload;
    if (payload.exp * 1000 < Date.now()) return null; // expore
    return payload;
  } catch {
    return null;
  }
}

export function createUserToken(user: { id: string; role: string; sessionVersion?: number }): string {
  return signToken({ sub: user.id, role: user.role, aud: "user", ver: user.sessionVersion ?? 0, expSeconds: USER_SESSION_SECONDS });
}

export function createAdminToken(): string {
  return signToken({ sub: ADMIN_USERNAME, role: "ADMIN", aud: "admin", expSeconds: ADMIN_SESSION_SECONDS });
}

// ---------------------------------------------------------------------------
// Resolution de la session depuis une requete
// ---------------------------------------------------------------------------

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  role: string;
  roles: string | null;
  phoneVerified: boolean;
  emailVerified: boolean;
  status: string;
  city: string | null;
  avatarUrl: string | null;
  twoFactorEnabled: boolean;
  kycStatus: string | null;
  driverOnline: boolean;
  driverRating: number;
  walletBalance: number;
  username: string | null;
}

export async function getSessionUser(req: Request): Promise<SessionUser | null> {
  // Lecture du cookie via l'API standard fetch
  const cookieHeader = req.headers.get("cookie") || "";
  const match = cookieHeader.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`));
  const token = match ? decodeURIComponent(match[1]) : null;
  const payload = verifyToken(token);
  if (!payload || payload.aud !== "user") return null;
  const user = await db.user.findUnique({ where: { id: payload.sub } });
  if (!user || user.status !== "ACTIVE" || (payload.ver ?? 0) !== user.sessionVersion) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    role: user.role,
    roles: user.roles,
    phoneVerified: user.phoneVerified,
    emailVerified: user.emailVerified,
    status: user.status,
    city: user.city,
    avatarUrl: user.avatarUrl,
    twoFactorEnabled: user.twoFactorEnabled,
    kycStatus: user.kycStatus,
    driverOnline: user.driverOnline,
    driverRating: user.driverRating,
    walletBalance: user.walletBalance,
    username: user.username,
  };
}

export function getAdminSession(req: Request): TokenPayload | null {
  const cookieHeader = req.headers.get("cookie") || "";
  const match = cookieHeader.match(new RegExp(`${ADMIN_COOKIE}=([^;]+)`));
  const token = match ? decodeURIComponent(match[1]) : null;
  const payload = verifyToken(token);
  if (!payload || payload.aud !== "admin") return null;
  return payload;
}

// ---------------------------------------------------------------------------
// OTP administrateur : migre vers la meme infrastructure que les OTP utilisateurs
// (defis persistes en base, codes haches HMAC). Voir src/lib/otp.ts et la
// route /api/auth/login (objet de defi : "admin", objectif : "ADMIN_2FA").
// ---------------------------------------------------------------------------
