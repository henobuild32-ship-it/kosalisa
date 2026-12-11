export const dynamic = "force-dynamic";
// Kosalisa - Connexion utilisateur et administrateur (OTP)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, audit, sanitize } from "@/lib/api";
import { rateLimit, registerFailure, clearFailures, getClientIp } from "@/lib/rate-limit";
import {
  verifyPassword,
  createUserToken,
  createAdminToken,
  ADMIN_USERNAME,
  ADMIN_COOKIE,
  SESSION_COOKIE,
  ADMIN_SESSION_SECONDS,
  USER_SESSION_SECONDS,
} from "@/lib/auth";
import { normalizePhone, phoneVariants, createChallenge, verifyChallenge, sendCooldownRemaining, normalizeGmail } from "@/lib/otp";
import { sendOtpEmail } from "@/lib/email";
import { readJson, safeUserShape } from "@/app/api/_utils/serialize";

const ADMIN_OTP_PURPOSE = "ADMIN_2FA" as const;

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const key = `login:${ip}`;
  const rl = rateLimit(key, 10, 60000);
  if (!rl.allowed) {
    return fail(
      `Trop de tentatives. Reessayez dans ${rl.retryAfterSeconds} secondes.`,
      429,
      { retryAfter: rl.retryAfterSeconds }
    );
  }

  const body = await readJson(req);
  const identifier = sanitize(body.identifier, 200).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  const challenge = typeof body.challenge === "string" ? body.challenge : "";
  const code = typeof body.code === "string" ? body.code : "";

  // --- Flux administrateur ---
  if (identifier === ADMIN_USERNAME) {
    const adminHash = process.env.ADMIN_PASSWORD_HASH;
    if (!adminHash) return fail("Configuration administrateur manquante", 500);
    if (!verifyPassword(password, adminHash)) {
      registerFailure(key);
      await audit("admin", "LOGIN_ADMIN_FAILED", undefined, undefined, req);
      return fail("Identifiants invalides.", 401);
    }
    if (!challenge) {
      const adminEmail = normalizeGmail(process.env.ADMIN_EMAIL || process.env.GMAIL_USER);
      if (!adminEmail) return fail("Adresse Gmail administrateur non configurée.", 500);
      const cooldown = await sendCooldownRemaining(adminEmail, ADMIN_OTP_PURPOSE);
      if (cooldown > 0) {
        return fail(`Un code vient d'être généré. Attendez ${cooldown} secondes.`, 429, {
          retryAfter: cooldown,
        });
      }
      const { challenge: newChallenge, code } = await createChallenge(adminEmail, ADMIN_OTP_PURPOSE, 4);
      const mail = await sendOtpEmail(adminEmail, code, ADMIN_OTP_PURPOSE);
      if (!mail.ok) {
        await audit("admin", "LOGIN_ADMIN_OTP_SEND_FAILED", undefined, undefined, req);
        return fail("Envoi du code de sécurité indisponible. Réessayez dans quelques instants.", 503);
      }
      await audit("admin", "LOGIN_ADMIN_OTP_ISSUED", undefined, "mode=gmail", req);
      const [, domain] = adminEmail.split("@");
      return ok({ mode: "admin-otp", challenge: newChallenge, sentTo: `${adminEmail[0]}***@${domain}` });
    }
    const adminEmail = normalizeGmail(process.env.ADMIN_EMAIL || process.env.GMAIL_USER);
    if (!adminEmail || !/^\d{4}$/.test(code) || !(await verifyChallenge(challenge, code, adminEmail, ADMIN_OTP_PURPOSE))) {
      registerFailure(key);
      return fail("Code de verification invalide ou expire.", 401);
    }
    const token = createAdminToken();
    const res = ok({ mode: "admin", admin: true });
    res.cookies.set(ADMIN_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: ADMIN_SESSION_SECONDS,
    });
    await audit("admin", "LOGIN_ADMIN_SUCCESS", undefined, undefined, req);
    return res;
  }

  // --- Flux utilisateur classique ---
  // Identifiant = telephone (+243, 00243, 0...) ou email, selon la saisie
  const isPhone = /^\+?[0-9][0-9\s.]{7,}$/.test(identifier.trim());
  const phone = isPhone ? normalizePhone(identifier) : null;
  const user = phone
    ? await db.user.findFirst({ where: { phone: { in: phoneVariants(phone) } } })
    : await db.user.findUnique({ where: { email: identifier } });
  if (!user || !verifyPassword(password, user.passwordHash)) {
    registerFailure(key);
    return fail("Identifiants invalides.", 401);
  }
  if (user.status !== "ACTIVE") {
    return fail("Compte suspendu ou banni. Contactez le support Kosalisa.", 403);
  }
  if (user.twoFactorEnabled) {
    if (!user.emailVerified) return fail("Vérifiez votre Gmail avant de vous connecter avec la double authentification.", 403);
    if (!challenge) {
      const cooldown = await sendCooldownRemaining(user.email, "USER_2FA");
      if (cooldown > 0) {
        return fail(`Un code vient d'être envoyé à ${user.email}. Attendez ${cooldown} secondes.`, 429, { retryAfter: cooldown });
      }
      const { challenge: newChallenge, code: otpCode } = await createChallenge(user.email, "USER_2FA", 4);
      const mail = await sendOtpEmail(user.email, otpCode, "USER_2FA");
      if (!mail.ok) return fail("Envoi du code de sécurité indisponible. Réessayez dans quelques instants.", 503);
      const [, domain] = user.email.split("@");
      return ok({ mode: "user-otp", challenge: newChallenge, sentTo: `${user.email[0]}***@${domain}` });
    }
    if (!/^\d{4}$/.test(code) || !(await verifyChallenge(challenge, code, user.email, "USER_2FA"))) {
      registerFailure(key);
      return fail("Code de vérification invalide ou expiré.", 401);
    }
  }
  clearFailures(key);
  const token = createUserToken(user);
  const res = ok({ user: safeUserShape(user) });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: USER_SESSION_SECONDS,
  });
  await audit(user.email, "LOGIN_SUCCESS", user.id, undefined, req);
  return res;
}
