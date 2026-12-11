export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { verifyAuthenticationResponse, type AuthenticationResponseJSON, type WebAuthnCredential } from "@simplewebauthn/server";
import { db } from "@/lib/db";
import { ok, fail, audit } from "@/lib/api";
import { readJson } from "@/app/api/_utils/serialize";
import { createUserToken, SESSION_COOKIE, USER_SESSION_SECONDS } from "@/lib/auth";
import { createChallenge, sendCooldownRemaining, verifyChallenge } from "@/lib/otp";
import { sendOtpEmail as sendMail } from "@/lib/email";
import { getClientIp, rateLimit, registerFailure } from "@/lib/rate-limit";
import { safeUserShape } from "@/app/api/_utils/serialize";
import { webAuthnConfig } from "@/lib/webauthn";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const limit = rateLimit(`passkey-verify:${ip}`, 8, 15 * 60_000);
  if (!limit.allowed) return fail("Trop de tentatives. Réessayez plus tard.", 429);
  const body = await readJson(req);
  const otpChallenge = typeof body.challengeId === "string" ? body.challengeId : "";

  // Si Face ID a déjà réussi et que le compte a le 2FA Gmail, le second défi
  // n'accepte que le code attaché à cette session d'authentification.
  if (typeof body.code === "string") {
    const challenge = await db.otpChallenge.findUnique({ where: { id: otpChallenge } });
    const email = challenge?.email || "";
    if (!challenge || challenge.purpose !== "PASSKEY_2FA" || !/^\d{4}$/.test(body.code) || !(await verifyChallenge(otpChallenge, body.code, email, "PASSKEY_2FA"))) {
      registerFailure(`passkey-verify:${ip}`);
      return fail("Code de vérification invalide ou expiré.", 401);
    }
    const user = await db.user.findUnique({ where: { email } });
    if (!user || user.status !== "ACTIVE" || !user.twoFactorEnabled) return fail("Compte indisponible.", 403);
    const response = ok({ mode: "user", user: safeUserShape(user) });
    response.cookies.set(SESSION_COOKIE, createUserToken(user), { httpOnly: true, sameSite: "lax", path: "/", maxAge: USER_SESSION_SECONDS });
    await audit(user.email, "LOGIN_PASSKEY_2FA_SUCCESS", user.id, undefined, req);
    return response;
  }

  const responseJSON = body.response as AuthenticationResponseJSON | undefined;
  if (!otpChallenge || !responseJSON?.id) return fail("Réponse de clé biométrique invalide.", 400);
  const challenge = await db.webAuthnChallenge.findFirst({ where: { id: otpChallenge, purpose: "LOGIN", expiresAt: { gt: new Date() } } });
  if (!challenge) return fail("La demande Face ID a expiré. Recommencez.", 400);
  const used = await db.webAuthnChallenge.deleteMany({ where: { id: challenge.id } });
  if (used.count !== 1) return fail("Cette demande a déjà été utilisée. Recommencez.", 409);
  const stored = await db.webAuthnCredential.findUnique({ where: { credentialId: responseJSON.id }, include: { user: true } });
  if (!stored || stored.userId !== challenge.userId || stored.user.status !== "ACTIVE") return fail("Cette clé biométrique n'est pas reconnue.", 401);

  try {
    const { rpID, origin } = webAuthnConfig(req);
    const credential: WebAuthnCredential = {
      id: stored.credentialId,
      publicKey: Buffer.from(stored.publicKey, "base64url"),
      counter: stored.counter,
      transports: stored.transports ? JSON.parse(stored.transports) : undefined,
    };
    const verification = await verifyAuthenticationResponse({ response: responseJSON, expectedChallenge: challenge.challenge, expectedOrigin: origin, expectedRPID: rpID, credential, requireUserVerification: true });
    if (!verification.verified || !verification.authenticationInfo.userVerified) return fail("La vérification Face ID / empreinte a échoué.", 401);
    await db.webAuthnCredential.update({ where: { credentialId: stored.credentialId }, data: { counter: verification.authenticationInfo.newCounter, lastUsedAt: new Date(), deviceType: verification.authenticationInfo.credentialDeviceType, backedUp: verification.authenticationInfo.credentialBackedUp } });
    if (stored.user.twoFactorEnabled) {
      const cooldown = await sendCooldownRemaining(stored.user.email, "PASSKEY_2FA");
      if (cooldown > 0) return fail(`Un code vient d'être envoyé à votre Gmail. Attendez ${cooldown} secondes.`, 429);
      const { challenge: codeChallenge, code } = await createChallenge(stored.user.email, "PASSKEY_2FA", 4);
      if (!(await sendMail(stored.user.email, code, "PASSKEY_2FA")).ok) return fail("Envoi du code de sécurité indisponible.", 503);
      const [, domain] = stored.user.email.split("@");
      return ok({ mode: "user-otp", challenge: codeChallenge, sentTo: `${stored.user.email[0]}***@${domain}` });
    }
    const response = ok({ mode: "user", user: safeUserShape(stored.user) });
    response.cookies.set(SESSION_COOKIE, createUserToken(stored.user), { httpOnly: true, sameSite: "lax", path: "/", maxAge: USER_SESSION_SECONDS });
    await audit(stored.user.email, "LOGIN_PASSKEY_SUCCESS", stored.user.id, undefined, req);
    return response;
  } catch {
    registerFailure(`passkey-verify:${ip}`);
    return fail("Impossible de vérifier cette clé biométrique. Réessayez.", 401);
  }
}
