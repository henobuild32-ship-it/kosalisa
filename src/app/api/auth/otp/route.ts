export const dynamic = "force-dynamic";
// Kosalisa - OTP Gmail a usage unique pour les comptes utilisateurs
// Le code et le jeton ne sont jamais journalises ni renvoyes au navigateur.
import { NextRequest } from "next/server";
import { ok, fail, audit, requireUser } from "@/lib/api";
import { rateLimit, registerFailure, clearFailures, getClientIp } from "@/lib/rate-limit";
import {
  createChallenge,
  verifyChallenge,
  signEmailOtpToken,
  normalizeGmail,
  sendCooldownRemaining,
  type EmailOtpPurpose,
} from "@/lib/otp";
import { sendOtpEmail } from "@/lib/email";
import { readJson } from "@/app/api/_utils/serialize";
import { db } from "@/lib/db";

type EmailPurpose = Extract<EmailOtpPurpose, "REGISTER_EMAIL" | "VERIFY_EMAIL" | "RESET_PASSWORD" | "ENABLE_2FA" | "DISABLE_2FA">;

function purposeFrom(body: Record<string, unknown>): EmailPurpose | null {
  const value = body.purpose;
  return value === "VERIFY_EMAIL" || value === "RESET_PASSWORD" || value === "ENABLE_2FA" || value === "DISABLE_2FA" || value === "REGISTER_EMAIL"
    ? value
    : value === undefined ? "REGISTER_EMAIL" : null;
}

async function authorizeEmailPurpose(req: NextRequest, purpose: EmailPurpose, email: string) {
  if (purpose === "REGISTER_EMAIL" || purpose === "RESET_PASSWORD") return null;
  const { user, res } = await requireUser(req);
  if (res) return res;
  if (user.email.toLowerCase() !== email) return fail("Cette adresse ne correspond pas au compte connecté.", 403);
  if (purpose === "VERIFY_EMAIL" && user.emailVerified) return fail("Cette adresse Gmail est déjà vérifiée.", 409);
  if ((purpose === "ENABLE_2FA" || purpose === "DISABLE_2FA") && !user.emailVerified) return fail("Vérifiez d'abord votre adresse Gmail.", 403);
  if (purpose === "ENABLE_2FA" && user.twoFactorEnabled) return fail("La double authentification est déjà activée.", 409);
  if (purpose === "DISABLE_2FA" && !user.twoFactorEnabled) return fail("La double authentification est déjà désactivée.", 409);
  return null;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const body = await readJson(req);
  const action = typeof body.action === "string" ? body.action : "";
  const purpose = purposeFrom(body);
  const email = normalizeGmail(body.email);

  if (!purpose) return fail("Parcours de vérification invalide.", 400);
  if (!email) {
    return fail("Saisissez une adresse Gmail valide pour recevoir votre code.", 400);
  }

  const authorizationError = await authorizeEmailPurpose(req, purpose, email);
  if (authorizationError) return authorizationError;

  if (action === "send") {
    const ipLimit = rateLimit(`otp-email-send-ip:${ip}`, 3, 15 * 60 * 1000);
    const recipientLimit = rateLimit(`otp-email-send:${email}`, 3, 15 * 60 * 1000);
    const limit = !ipLimit.allowed ? ipLimit : recipientLimit;
    if (!limit.allowed) {
      return fail(`Trop de demandes. Réessayez dans ${limit.retryAfterSeconds} secondes.`, 429, {
        retryAfter: limit.retryAfterSeconds,
      });
    }

    if (purpose === "REGISTER_EMAIL") {
      const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
      if (existing) return fail("Un compte existe déjà avec cette adresse Gmail.", 409);
    }

    const cooldown = await sendCooldownRemaining(email, purpose);
    if (cooldown > 0) {
      return fail(`Un code vient d'être envoyé à ${email}. Attendez ${cooldown} secondes.`, 429, {
        retryAfter: cooldown,
      });
    }

    // La récupération ne révèle pas si le compte existe : seul un compte
    // existant reçoit effectivement le message Gmail.
    const resetAccount = purpose === "RESET_PASSWORD" ? await db.user.findUnique({ where: { email }, select: { id: true } }) : null;
    const { challenge, code, expiresAt } = await createChallenge(email, purpose, 4);
    const mail = purpose === "RESET_PASSWORD" && !resetAccount ? { ok: true } : await sendOtpEmail(email, code, purpose);
    if (!mail.ok) {
      await audit("email", "OTP_EMAIL_SEND_FAILED", undefined, undefined, req);
      return fail("L'envoi du code Kosalisa est indisponible. Réessayez dans quelques instants.", 503);
    }

    await audit("email", "OTP_EMAIL_SEND", undefined, `purpose=${purpose}`, req);
    return ok({
      challenge,
      message: purpose === "RESET_PASSWORD" ? "Si un compte Kosalisa existe avec cette adresse, un code lui a été envoyé." : undefined,
      expiresIn: Math.max(60, Math.round((expiresAt.getTime() - Date.now()) / 1000)),
    });
  }

  if (action === "verify") {
    const key = `otp-email-verify:${ip}`;
    const rl = rateLimit(key, 8, 15 * 60 * 1000);
    if (!rl.allowed) {
      return fail(`Trop de tentatives. Réessayez dans ${rl.retryAfterSeconds} secondes.`, 429, {
        retryAfter: rl.retryAfterSeconds,
      });
    }
    const challenge = typeof body.challenge === "string" ? body.challenge : "";
    const code = typeof body.code === "string" ? body.code : "";
    if (!challenge || !/^\d{4}$/.test(code)) {
      return fail("Saisissez le code à 4 chiffres reçu dans votre Gmail.", 400);
    }
    const valid = await verifyChallenge(challenge, code, email, purpose);
    if (!valid) {
      registerFailure(key);
      await audit("email", "OTP_EMAIL_VERIFY_FAILED", undefined, `purpose=${purpose}`, req);
      return fail("Code invalide ou expiré. Demandez un nouveau code.", 400);
    }
    clearFailures(key);
    if (purpose === "RESET_PASSWORD" && !(await db.user.findUnique({ where: { email }, select: { id: true } }))) {
      return fail("Code invalide ou expiré. Demandez un nouveau code.", 400);
    }
    const token = signEmailOtpToken(email, purpose, challenge);
    await audit("email", "OTP_EMAIL_VERIFIED", undefined, `purpose=${purpose}`, req);
    return ok({ token });
  }

  return fail("Action inconnue.", 400);
}

