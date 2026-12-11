export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { fail, ok, audit } from "@/lib/api";
import { hashPassword } from "@/lib/auth";
import { emailOtpChallengeId, normalizeGmail, verifyEmailOtpToken } from "@/lib/otp";
import { readJson } from "@/app/api/_utils/serialize";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const limit = rateLimit(`password-reset:${ip}`, 5, 15 * 60 * 1000);
  if (!limit.allowed) return fail(`Trop de tentatives. Réessayez dans ${limit.retryAfterSeconds} secondes.`, 429);

  const body = await readJson(req);
  const email = normalizeGmail(body.email);
  const token = typeof body.token === "string" ? body.token : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !verifyEmailOtpToken(token, email, "RESET_PASSWORD")) return fail("Code invalide ou expiré. Recommencez la récupération.", 400);
  if (password.length < 8 || !/[a-z]/i.test(password) || !/\d/.test(password)) {
    return fail("Le nouveau mot de passe doit contenir au moins 8 caractères, une lettre et un chiffre.", 400);
  }

  const challengeId = emailOtpChallengeId(token);
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!challengeId || !user) return fail("Impossible de réinitialiser ce compte. Vérifiez l'adresse et recommencez.", 400);

  try {
    await db.$transaction(async (tx) => {
      const proof = await tx.otpChallenge.updateMany({
        where: { id: challengeId, email, purpose: "RESET_PASSWORD", consumedAt: { not: null }, proofConsumedAt: null, expiresAt: { gte: new Date() } },
        data: { proofConsumedAt: new Date() },
      });
      if (proof.count !== 1) throw new Error("RESET_PROOF_USED");
      await tx.user.update({ where: { id: user.id }, data: { passwordHash: hashPassword(password), sessionVersion: { increment: 1 } } });
    });
  } catch {
    return fail("Ce code a déjà été utilisé ou a expiré. Demandez un nouveau code.", 400);
  }

  await audit(email, "PASSWORD_RESET", user.id, undefined, req);
  return ok({ message: "Mot de passe modifié. Reconnectez-vous avec votre nouveau mot de passe." });
}
