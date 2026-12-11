export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/api";
import { normalizeGmail } from "@/lib/otp";
import { readJson } from "@/app/api/_utils/serialize";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { storeWebAuthnChallenge, webAuthnConfig } from "@/lib/webauthn";

export async function POST(req: NextRequest) {
  const limit = rateLimit(`passkey-options:${getClientIp(req)}`, 8, 15 * 60_000);
  if (!limit.allowed) return fail("Trop de demandes. Réessayez plus tard.", 429);
  const body = await readJson(req);
  const email = normalizeGmail(body.identifier);
  if (!email) return fail("Pour vous connecter avec Face ID ou l'empreinte, saisissez d'abord votre Gmail.", 400);
  const user = await db.user.findUnique({ where: { email }, select: { id: true, emailVerified: true, status: true } });
  if (!user || user.status !== "ACTIVE" || !user.emailVerified) return fail("Aucune clé biométrique active pour ce compte.", 404);
  const credentials = await db.webAuthnCredential.findMany({ where: { userId: user.id }, select: { credentialId: true, transports: true } });
  if (!credentials.length) return fail("Aucune clé biométrique n'est enregistrée pour ce compte.", 404);
  const { rpID } = webAuthnConfig(req);
  const options = await generateAuthenticationOptions({
    rpID,
    allowCredentials: credentials.map((credential) => ({ id: credential.credentialId, transports: credential.transports ? JSON.parse(credential.transports) as string[] : undefined })),
    userVerification: "required",
    timeout: 60_000,
  });
  const challenge = await storeWebAuthnChallenge(user.id, "LOGIN", options.challenge);
  return ok({ options, challengeId: challenge.id });
}
