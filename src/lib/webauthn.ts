import { db } from "@/lib/db";

export function webAuthnConfig(req: Request) {
  const url = new URL(req.url);
  return {
    rpID: process.env.WEBAUTHN_RP_ID || url.hostname,
    origin: process.env.WEBAUTHN_ORIGIN || url.origin,
  };
}

export async function storeWebAuthnChallenge(userId: string, purpose: string, challenge: string) {
  const now = new Date();
  await db.webAuthnChallenge.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { userId, purpose }] } });
  return db.webAuthnChallenge.create({
    data: { userId, purpose, challenge, expiresAt: new Date(now.getTime() + 5 * 60_000) },
    select: { id: true },
  });
}
