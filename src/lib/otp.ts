// Kosalisa - Vérification Gmail et codes à usage unique
// (c) HenoBuild Entreprise - Tous droits reserves.
//
// - Defis persistes en base (modele OtpChallenge) : survit aux redemarrages,
//   adapte au mode production
// - Le code n'est JAMAIS stocke en clair : HMAC-SHA256(code, AUTH_SECRET:otp:hash)
//   -> une fuite de base de donnees ne revele aucun code exploitable
// - Défi à usage unique, lié à la destination et au parcours, 5 essais maximum,
//   comparaison timing-safe des hachages
// - Jeton email signé HMAC-SHA256, lié au Gmail et au parcours, valide 15 minutes
// - Normalisation des numéros RDC pour la connexion par téléphone
import crypto from "node:crypto";
import { db } from "@/lib/db";

const OTP_TTL_MS = 5 * 60 * 1000; // Duree de vie d'un defi OTP
const TOKEN_TTL_MS = 15 * 60 * 1000; // Duree de vie du jeton de verification
const MAX_FAILS = 5; // Essais maximaux par defi avant invalidation
const SEND_COOLDOWN_MS = 60 * 1000; // Délai minimal entre deux envois vers la même destination
const CLEANUP_OLDER_MS = 24 * 60 * 60 * 1000; // Purge des defis termines > 24 h

export type OtpPurpose = "REGISTER" | "REGISTER_EMAIL" | "VERIFY_EMAIL" | "ADMIN_2FA" | "RESET_PASSWORD" | "ENABLE_2FA" | "DISABLE_2FA" | "USER_2FA" | "PASSKEY_2FA";
export type EmailOtpPurpose = Exclude<OtpPurpose, "REGISTER">;
const EMAIL_PURPOSES = new Set<OtpPurpose>(["REGISTER_EMAIL", "VERIFY_EMAIL", "ADMIN_2FA", "RESET_PASSWORD", "ENABLE_2FA", "DISABLE_2FA", "USER_2FA", "PASSKEY_2FA"]);

const SECRET = process.env.AUTH_SECRET || "kosalisa-dev-secret-change-me";
const OTP_SECRET = `${SECRET}:otp`; // Sel dédié aux jetons d'OTP
const OTP_HASH_SECRET = `${SECRET}:otp:hash`; // Sel dedie au hachage des codes

/** Hachage deterministe d'un code (comparaison possible sans stocker le code). */
function hashCode(code: string): string {
  return crypto.createHmac("sha256", OTP_HASH_SECRET).update(code).digest("hex");
}

/** Purge periodique des defis expires ou consommes (borne la table). */
async function purgeStale(): Promise<void> {
  try {
    await db.otpChallenge.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date() } },
          { createdAt: { lt: new Date(Date.now() - CLEANUP_OLDER_MS) } },
        ],
      },
    });
  } catch {
    // La purge ne doit jamais casser le flux applicatif
  }
}

/**
 * Normalise un numero de telephone RDC en format international +243XXXXXXXXX
 * (9 chiffres apres l'indicatif). Accepte les prefixes +243, 00243, 243 et 0.
 * Retourne null si le numero est invalide.
 */
export function normalizePhone(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const digits = input.replace(/[\s.\-()]/g, "").trim();
  if (!digits) return null;
  let national: string;
  if (digits.startsWith("+243")) national = digits.slice(4);
  else if (digits.startsWith("00243")) national = digits.slice(5);
  else if (digits.startsWith("243") && digits.length === 12) national = digits.slice(3);
  else if (digits.startsWith("0")) national = digits.slice(1);
  else national = digits;
  national = national.replace(/\D/g, "");
  if (!/^[1-9][0-9]{8}$/.test(national)) return null;
  return `+243${national}`;
}

/** Accepte uniquement les boites Gmail personnelles, sans normalisation hasardeuse. */
export function normalizeGmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9.]+(?:\+[a-z0-9.]+)?@(?:gmail\.com|googlemail\.com)$/.test(email)) return null;
  const local = email.slice(0, email.lastIndexOf("@"));
  const mailbox = local.split("+")[0];
  if (!local || local.length > 64 || mailbox.startsWith(".") || mailbox.endsWith(".") || mailbox.includes("..")) return null;
  return email;
}

/** Variantes de stockage d'un numero normalise (recherche multi-formats en connexion). */
export function phoneVariants(phone: string): string[] {
  if (!phone.startsWith("+243")) return [];
  const national = phone.slice(4);
  return [`+243${national}`, `0${national}`, national];
}

/** Delai restant avant un nouvel envoi vers ce numero (secondes) ; 0 si libre. */
export async function sendCooldownRemaining(identity: string, purpose: OtpPurpose = "REGISTER"): Promise<number> {
  const identityFilter = EMAIL_PURPOSES.has(purpose) ? { email: identity } : { phone: identity };
  const last = await db.otpChallenge.findFirst({
    where: { ...identityFilter, purpose },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (!last) return 0;
  const elapsed = Date.now() - last.createdAt.getTime();
  return elapsed < SEND_COOLDOWN_MS ? Math.ceil((SEND_COOLDOWN_MS - elapsed) / 1000) : 0;
}

/**
 * Crée un défi OTP persistant : code de 4 à 6 chiffres valable 5 minutes,
 * lié à une adresse Gmail ou à un téléphone historique. Le code clair n'est jamais stocké.
 */
export async function createChallenge(
  identity: string,
  purpose: OtpPurpose = "REGISTER",
  codeLength = 6
): Promise<{ challenge: string; code: string; expiresAt: Date }> {
  await purgeStale();

  if (!Number.isInteger(codeLength) || codeLength < 4 || codeLength > 6) {
    throw new Error("OTP length must be between 4 and 6 digits");
  }
  const isEmail = EMAIL_PURPOSES.has(purpose);
  const identityFilter = isEmail ? { email: identity } : { phone: identity };
  const code = String(crypto.randomInt(0, 10 ** codeLength)).padStart(codeLength, "0");
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);
  const created = await db.otpChallenge.create({
    data: {
      phone: isEmail ? "" : identity,
      email: isEmail ? identity : null,
      purpose,
      codeHash: hashCode(code),
      expiresAt,
    },
    select: { id: true },
  });

  // Invalide les anciens défis actifs pour la même destination et le même parcours.
  await db.otpChallenge.updateMany({
    where: {
      ...identityFilter,
      purpose,
      consumedAt: null,
      id: { not: created.id },
      expiresAt: { gte: new Date() },
    },
    data: { consumedAt: new Date() },
  });

  return { challenge: created.id, code, expiresAt };
}

/**
 * Vérifie un défi OTP (code + destination liés) ; consomme le défi si valide.
 * Comparaison des hachages HMAC en temps constant.
 */
export async function verifyChallenge(
  challenge: string,
  code: string,
  identity: string,
  purpose?: OtpPurpose
): Promise<boolean> {
  if (!challenge || !code) return false;
  const entry = await db.otpChallenge.findUnique({ where: { id: challenge } });
  if (!entry || (purpose && entry.purpose !== purpose)) return false;
  if (entry.email ? entry.email !== identity : entry.phone !== identity) return false;
  if (entry.consumedAt) return false;
  if (entry.expiresAt.getTime() < Date.now()) return false;
  if (entry.fails >= MAX_FAILS) return false;

  const a = Buffer.from(hashCode(code), "utf8");
  const b = Buffer.from(entry.codeHash, "utf8");
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!valid) {
    await db.otpChallenge.update({ where: { id: challenge }, data: { fails: { increment: 1 } } });
    return false;
  }
  // Le code a usage unique est consomme
  await db.otpChallenge.update({
    where: { id: challenge },
    data: { consumedAt: new Date() },
  });
  return true;
}

/** Signe une preuve de possession d'une adresse Gmail pour un parcours précis. */
export function signEmailOtpToken(email: string, purpose: EmailOtpPurpose, challengeId?: string): string {
  const payload = Buffer.from(JSON.stringify({ email, purpose, challengeId, exp: Date.now() + TOKEN_TTL_MS })).toString("base64url");
  const signature = crypto.createHmac("sha256", OTP_SECRET).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

/** Challenge OTP auquel une preuve de récupération signée est liée. */
export function emailOtpChallengeId(token: string): string | null {
  try {
    const payload = token.split(".")[0];
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { challengeId?: unknown };
    return typeof claims.challengeId === "string" ? claims.challengeId : null;
  } catch {
    return null;
  }
}

/** Vérifie une preuve OTP Gmail, son adresse, sa finalité et son expiration. */
export function verifyEmailOtpToken(
  token: string | undefined | null,
  email: string,
  purpose: EmailOtpPurpose = "REGISTER_EMAIL"
): boolean {
  if (!token) return false;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return false;
  const expected = crypto.createHmac("sha256", OTP_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(signature, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      email?: string;
      purpose?: string;
      exp?: number;
    };
    return claims.email === email && claims.purpose === purpose && Number.isFinite(claims.exp) && (claims.exp as number) >= Date.now();
  } catch {
    return false;
  }
}

