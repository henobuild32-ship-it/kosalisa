// Kosalisa - Support utilisateur integre : resolution du compte support
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, audit, sanitize } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { sendSupportEmail } from "@/lib/email";
import { normalizeGmail } from "@/lib/otp";
import { readJson } from "@/app/api/_utils/serialize";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest) {
  const support = await db.user.findFirst({
    where: { username: "support" },
    select: { id: true, name: true },
  });
  return ok({ support });
}

const SUPPORT_CONTEXTS = new Set(["Compte et sécurité", "Course et réservation", "Vente ou achat", "Location", "Paiement", "Application et notifications", "Autre"]);

export async function POST(req: NextRequest) {
  const limit = rateLimit(`support:${getClientIp(req)}`, 4, 60 * 60_000);
  if (!limit.allowed) return fail("Trop de messages. Réessayez plus tard.", 429);
  const body = await readJson(req);
  const user = await getSessionUser(req);
  const context = sanitize(body.context, 60);
  const message = sanitize(body.message, 3000);
  const name = sanitize(body.name, 100) || user?.name || "Client Kosalisa";
  const email = user?.email || normalizeGmail(body.email);
  if (!SUPPORT_CONTEXTS.has(context) || message.length < 10) return fail("Choisissez un sujet et décrivez votre demande (10 caractères minimum).", 400);
  if (!email) return fail("Saisissez une adresse Gmail valide pour que le support puisse vous répondre.", 400);
  const sent = await sendSupportEmail({ name, email, context, message });
  if (!sent) return fail("L'envoi au support est momentanément indisponible. Réessayez dans quelques minutes.", 503);
  await audit(email, "SUPPORT_MESSAGE_SENT", undefined, `context=${context}`, req);
  return ok({ sent: true, message: "Votre message a été transmis à l'équipe Kosalisa." });
}
