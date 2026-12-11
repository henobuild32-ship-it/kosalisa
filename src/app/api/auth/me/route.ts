export const dynamic = "force-dynamic";
// Kosalisa - Profil de l'utilisateur connecte (lecture, mise a jour, suppression RGPD)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize, sanitizeEmail } from "@/lib/api";
import { emailOtpChallengeId, normalizeGmail, verifyEmailOtpToken } from "@/lib/otp";
import { SESSION_COOKIE } from "@/lib/auth";
import { readJson, safeUserShape } from "@/app/api/_utils/serialize";

export async function GET(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  return ok({ user: safeUserShape(user) });
}

export async function PATCH(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  const data: {
    name?: string | null;
    email?: string;
    phone?: string | null;
    city?: string | null;
    emailVerified?: boolean;
    twoFactorEnabled?: boolean;
  } = {};
  if (body.name !== undefined) data.name = sanitize(body.name, 100) || null;
  if (body.email !== undefined) {
    const email = normalizeGmail(sanitizeEmail(body.email));
    if (!email) return fail("Saisissez une adresse Gmail valide.", 400);
    if (email !== user.email.toLowerCase()) {
      const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
      if (existing) return fail("Un compte utilise déjà cette adresse Gmail.", 409);
      data.email = email;
      data.emailVerified = false;
    }
  }
  if (body.phone !== undefined) data.phone = sanitize(body.phone, 30) || null;
  if (body.city !== undefined) data.city = sanitize(body.city, 80) || null;
  if (body.twoFactorEnabled !== undefined) {
    if (typeof body.twoFactorEnabled !== "boolean") return fail("Réglage de sécurité invalide.", 400);
    const purpose = body.twoFactorEnabled ? "ENABLE_2FA" : "DISABLE_2FA";
    const token = typeof body.twoFactorOtpToken === "string" ? body.twoFactorOtpToken : "";
    if (!user.emailVerified || !verifyEmailOtpToken(token, user.email.toLowerCase(), purpose)) {
      return fail("Vérifiez le code envoyé dans votre Gmail avant de modifier ce réglage.", 403);
    }
    const proofId = emailOtpChallengeId(token);
    if (!proofId) return fail("Cette preuve Gmail est invalide.", 400);
    const proof = await db.otpChallenge.updateMany({
      where: { id: proofId, email: user.email.toLowerCase(), purpose, consumedAt: { not: null }, proofConsumedAt: null, expiresAt: { gte: new Date() } },
      data: { proofConsumedAt: new Date() },
    });
    if (proof.count !== 1) return fail("Ce code Gmail a déjà été utilisé ou a expiré.", 400);
    data.twoFactorEnabled = body.twoFactorEnabled;
  }
  if (body.emailVerified === true) {
    const email = normalizeGmail(sanitizeEmail(body.email ?? user.email));
    const token = typeof body.emailOtpToken === "string" ? body.emailOtpToken : "";
    if (email !== user.email.toLowerCase() || !verifyEmailOtpToken(token, email, "VERIFY_EMAIL")) {
      return fail("La vérification Gmail est invalide ou expirée. Demandez un nouveau code.", 400);
    }
    data.emailVerified = true;
  }
  if (Object.keys(data).length === 0) return fail("Aucune modification fournie.", 400);

  let updated;
  try {
    updated = await db.user.update({ where: { id: user.id }, data });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return fail("Un compte utilise déjà cette adresse Gmail.", 409);
    }
    return fail("Impossible d'enregistrer le profil pour le moment.", 500);
  }
  await audit(user.email, "PROFILE_UPDATE", user.id, undefined, req);
  return ok({ user: safeUserShape(updated) });
}

export async function DELETE(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;

  await audit(user.email, "DELETE_ACCOUNT", user.id, undefined, req);

  // Suppression RGPD : la contrainte de cle etrangere exige de purger
  // manuellement les donnees liees (le schema ne cascade que favoris/notifications).
  try {
    await db.$transaction([
      db.favorite.deleteMany({ where: { userId: user.id } }),
      db.notification.deleteMany({ where: { userId: user.id } }),
      db.message.deleteMany({
        where: { OR: [{ senderId: user.id }, { threadId: { contains: user.id } }] },
      }),
      db.review.deleteMany({ where: { OR: [{ authorId: user.id }, { targetId: user.id }] } }),
      db.ride.deleteMany({
        where: { OR: [{ passengerId: user.id }, { driverId: user.id }] },
      }),
      db.order.deleteMany({
        where: { OR: [{ buyerId: user.id }, { car: { sellerId: user.id } }] },
      }),
      db.rental.deleteMany({
        where: {
          OR: [
            { clientId: user.id },
            { ownerId: user.id },
            { car: { sellerId: user.id } },
          ],
        },
      }),
      db.car.deleteMany({ where: { sellerId: user.id } }),
      db.user.delete({ where: { id: user.id } }),
    ]);
  } catch {
    return fail("Impossible de supprimer le compte pour le moment. Contactez le support.", 500);
  }

  const cleared = ok({ ok: true });
  cleared.cookies.delete({ name: SESSION_COOKIE, path: "/" });
  return cleared;
}
