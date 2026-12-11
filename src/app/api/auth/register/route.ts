export const dynamic = "force-dynamic";
// Kosalisa - Creation de compte (parcours unifie, identique pour tous les profils)
// (c) HenoBuild Entreprise - Tous droits reserves.
//
// - Telephone = identifiant principal (obligatoire, normalise en +243XXXXXXXXX)
// - Adresse Gmail obligatoire et verifiee par OTP avant la creation du compte
// - Consentements CGU / CGV / confidentialite bloquants et horodates
// - Controle d'age : compte des 16 ans, 18 ans pour les roles SELLER / DRIVER
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ok, fail, audit, sanitize, sanitizeEmail } from "@/lib/api";
import { rateLimit, getClientIp } from "@/lib/rate-limit";
import { hashPassword, createUserToken, SESSION_COOKIE, USER_SESSION_SECONDS } from "@/lib/auth";
import { normalizePhone, normalizeGmail, verifyEmailOtpToken } from "@/lib/otp";
import { readJson, safeUserShape } from "@/app/api/_utils/serialize";

const ALLOWED_ROLES = ["CLIENT", "SELLER", "DRIVER"];
const ADULT_ROLES = ["SELLER", "DRIVER"];
const ROLE_LABELS: Record<string, string> = { CLIENT: "Client", SELLER: "Vendeur", DRIVER: "Chauffeur" };

/** Age en annees calendariaires a partir d'une date de naissance (UTC). */
function ageFromBirthDate(birth: Date): number {
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const m = now.getUTCMonth() - birth.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = rateLimit(`register:${ip}`, 5, 15 * 60 * 1000);
  if (!rl.allowed) {
    return fail(
      `Trop de tentatives. Reessayez dans ${rl.retryAfterSeconds} secondes.`,
      429,
      { retryAfter: rl.retryAfterSeconds }
    );
  }

  const body = await readJson(req);

  // Consentements explicites CGU / CGV / confidentialite : bloquants
  if (body.consents !== true) {
    return fail("Vous devez accepter les CGU, les CGV et la politique de confidentialité.", 400);
  }

  const name = sanitize(body.name, 100);
  if (name.length < 2) return fail("Le nom doit contenir au moins 2 caracteres.", 400);

  // Date de naissance : valide, passee, et compatible avec les ages requis
  const birthRaw = typeof body.birthDate === "string" ? body.birthDate : "";
  const birth = birthRaw ? new Date(birthRaw) : null;
  if (!birth || Number.isNaN(birth.getTime()) || birth.getTime() > Date.now()) {
    return fail("Date de naissance invalide.", 400);
  }
  const age = ageFromBirthDate(birth);
  if (age > 120) return fail("Date de naissance invalide.", 400);
  if (age < 16) return fail("La création de compte est possible à partir de 16 ans.", 400);

  // Roles cumulables : sous-ensemble autorise, CLIENT toujours inclus en tete
  const rolesInput: string[] = Array.isArray(body.roles)
    ? (body.roles as unknown[]).filter(
        (r): r is string => typeof r === "string" && ALLOWED_ROLES.includes(r)
      )
    : [];
  const roles = ["CLIENT", ...Array.from(new Set(rolesInput.filter((r) => r !== "CLIENT")))];
  if (age < 18 && roles.some((r) => ADULT_ROLES.includes(r))) {
    return fail("Les services de transport et de vente exigent d'avoir 18 ans révolus.", 400);
  }

  // Telephone : identifiant principal obligatoire
  const phone = normalizePhone(sanitize(body.phone, 30));
  if (!phone) {
    return fail("Numero de telephone invalide. Format attendu : +243 8xx xxx xxx.", 400);
  }

  const email = normalizeGmail(sanitizeEmail(body.email));
  if (!email) return fail("Une adresse Gmail valide est obligatoire pour créer un compte.", 400);
  const emailOtpToken = typeof body.emailOtpToken === "string" ? body.emailOtpToken : "";
  const emailVerified = verifyEmailOtpToken(emailOtpToken, email, "REGISTER_EMAIL");
  if (!emailVerified) return fail("Vérifiez votre adresse Gmail avec le code à 4 chiffres avant de continuer.", 403);

  const password = typeof body.password === "string" ? body.password : "";
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  if (password.length < 8 || !hasLetter || !hasDigit) {
    return fail(
      "Le mot de passe doit contenir au moins 8 caracteres, une lettre et un chiffre.",
      400
    );
  }

  const city = sanitize(body.city, 80) || null;

  // Unicite : email ou telephone deja utilise
  const existing = await db.user.findFirst({
    where: { OR: [{ email }, { phone }] },
    select: { id: true, email: true, phone: true },
  });
  if (existing) {
    return fail(
      existing.email === email
        ? "Un compte existe deja avec cet email."
        : "Un compte existe deja avec ce numero de telephone.",
      409
    );
  }

  // Role principal = premier role cumule non CLIENT
  const primaryRole = roles.find((r) => r !== "CLIENT") || "CLIENT";

  let user;
  try {
    user = await db.user.create({
      data: {
        email,
        name,
        phone,
        city,
        passwordHash: hashPassword(password),
        role: primaryRole,
        roles: JSON.stringify(roles),
        birthDate: birth,
        phoneVerified: false,
        emailVerified,
        consentAt: new Date(),
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return fail("Un compte existe deja avec cet email ou ce numero de telephone.", 409);
    }
    return fail("Impossible de creer le compte pour le moment.", 500);
  }

  // Notification de bienvenue mentionnant les roles actives
  const rolesLabel = roles.map((r) => ROLE_LABELS[r] ?? r).join(" + ");
  await db.notification.create({
    data: {
      userId: user.id,
      title: "Bienvenue sur Kosalisa",
      body: `Votre compte ${rolesLabel} est prêt. Votre adresse Gmail a été vérifiée. Bougez, achetez, vendez en toute sécurité.`,
      type: "INFO",
    },
  });

  await audit(
    user.email,
    "REGISTER",
    user.id,
    `roles=${roles.join(",")};emailVerified=${emailVerified}`,
    req
  );

  const token = createUserToken(user);
  const res = ok({ user: safeUserShape(user) });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: USER_SESSION_SECONDS,
  });
  return res;
}
