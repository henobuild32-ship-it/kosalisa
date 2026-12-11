export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { db } from "@/lib/db";
import { fail, ok, requireUser } from "@/lib/api";
import { storeWebAuthnChallenge, webAuthnConfig } from "@/lib/webauthn";

export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  if (!user.emailVerified) return fail("Vérifiez votre adresse Gmail avant d'ajouter une clé biométrique.", 403);
  const existing = await db.webAuthnCredential.findMany({ where: { userId: user.id }, select: { credentialId: true, transports: true } });
  const { rpID } = webAuthnConfig(req);
  const options = await generateRegistrationOptions({
    rpName: "Kosalisa",
    rpID,
    userID: new TextEncoder().encode(user.id),
    userName: user.email,
    userDisplayName: user.name || user.email,
    attestationType: "none",
    excludeCredentials: existing.map((credential) => ({
      id: credential.credentialId,
      transports: credential.transports ? JSON.parse(credential.transports) as string[] : undefined,
    })),
    authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" },
    timeout: 60_000,
  });
  const challenge = await storeWebAuthnChallenge(user.id, "REGISTER", options.challenge);
  return ok({ options, challengeId: challenge.id });
}
