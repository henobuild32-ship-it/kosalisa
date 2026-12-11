export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { verifyRegistrationResponse, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { db } from "@/lib/db";
import { fail, ok, requireUser } from "@/lib/api";
import { readJson } from "@/app/api/_utils/serialize";
import { webAuthnConfig } from "@/lib/webauthn";

export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);
  const challengeId = typeof body.challengeId === "string" ? body.challengeId : "";
  const response = body.response as RegistrationResponseJSON | undefined;
  if (!challengeId || !response?.id) return fail("Réponse biométrique invalide. Recommencez l'enregistrement.", 400);

  const challenge = await db.webAuthnChallenge.findFirst({ where: { id: challengeId, userId: user.id, purpose: "REGISTER", expiresAt: { gt: new Date() } } });
  if (!challenge) return fail("La demande d'enregistrement a expiré. Recommencez.", 400);
  // Consomme le défi avant toute vérification : une réponse capturée ne peut pas être rejouée.
  const claimed = await db.webAuthnChallenge.deleteMany({ where: { id: challenge.id, userId: user.id } });
  if (claimed.count !== 1) return fail("Cette demande a déjà été utilisée. Recommencez.", 409);

  try {
    const { rpID, origin } = webAuthnConfig(req);
    const verification = await verifyRegistrationResponse({ response, expectedChallenge: challenge.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
    if (!verification.verified || !verification.registrationInfo) return fail("La vérification Face ID / empreinte a échoué.", 400);
    const credential = verification.registrationInfo.credential;
    await db.webAuthnCredential.create({
      data: {
        userId: user.id,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString("base64url"),
        counter: credential.counter,
        transports: credential.transports ? JSON.stringify(credential.transports) : null,
        deviceType: verification.registrationInfo.credentialDeviceType,
        backedUp: verification.registrationInfo.credentialBackedUp,
        label: "Face ID / empreinte",
      },
    });
    return ok({ verified: true });
  } catch {
    return fail("Impossible d'enregistrer cette clé biométrique. Vérifiez le verrouillage de votre appareil et réessayez.", 400);
  }
}
