// Kosalisa - Chiffrement AES-256-GCM des donnees au repos (messages, contenus sensibles)
// (c) HenoBuild Entreprise - Tous droits reserves.
import crypto from "node:crypto";

function getKey(): Buffer {
  const raw = process.env.MESSAGE_ENC_KEY || "";
  if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, "hex");
  // Derivation de secours pour environnements de developpement sans cle configuree
  return crypto.scryptSync(raw || "kosalisa-dev-key", "kosalisa-msg-salt", 32, { N: 16384, r: 8, p: 1 });
}

/** Chiffre un texte : retourne "v1:iv:tag:cipher" en base64 */
export function encryptAtRest(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
}

/** Dechiffre un contenu "v1:iv:tag:cipher" (retourne "" si invalide) */
export function decryptAtRest(payload: string): string {
  try {
    const [version, ivB64, tagB64, dataB64] = payload.split(":");
    if (version !== "v1") return "";
    const decipher = crypto.createDecipheriv("aes-256-gcm", getKey(), Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const dec = Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]);
    return dec.toString("utf8");
  } catch {
    return "";
  }
}
