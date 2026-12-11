export const dynamic = "force-dynamic";
// Kosalisa - Depot de photos d'annonces (stockage local du serveur)
// (c) HenoBuild Entreprise - Tous droits reserves.
// Securite : session requise, MIME whitelistee, taille bornee, nom genere.
import { NextRequest } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import { ok, fail, requireUser, audit } from "@/lib/api";
import { readJson } from "@/app/api/_utils/serialize";

const ALLOWED: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const MAX_BYTES = 3_500_000; // ~3.5 Mo apres decodage
const MAX_DATAURL = 5_000_000; // garde-fou sur la chaine base64

export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;

  const body = await readJson(req);
  const dataUrl = typeof body.dataUrl === "string" ? body.dataUrl : "";
  const match = /^data:([a-z]+\/[a-z0-9.+_-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) return fail("Format d'image invalide (data URL base64 attendue).", 400);

  const mime = match[1].toLowerCase();
  const ext = ALLOWED[mime];
  if (!ext) return fail("Format non supporte. Utilisez JPEG, PNG ou WebP.", 415);

  const base64 = match[2].replace(/\s+/g, "");
  if (base64.length > MAX_DATAURL) return fail("Image trop volumineuse (maximum 3.5 Mo).", 413);

  let buffer: Buffer;
  try {
    buffer = Buffer.from(base64, "base64");
  } catch {
    return fail("Image illisible.", 400);
  }
  if (buffer.length === 0) return fail("Image vide.", 400);
  if (buffer.length > MAX_BYTES) return fail("Image trop volumineuse (maximum 3.5 Mo).", 413);

  // Verification des signatures de fichiers (magic bytes) : pas de faux MIME
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isWebp = buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  const magicOk = (ext === "jpg" && isJpeg) || (ext === "png" && isPng) || (ext === "webp" && isWebp);
  if (!magicOk) return fail("Le contenu du fichier ne correspond pas a une image valide.", 415);

  const dir = path.join(process.cwd(), "public", "uploads");
  const fileName = `${Date.now()}-${randomBytes(6).toString("hex")}.${ext}`;

  const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || "kosalisa-uploads";

  if (supabaseUrl && serviceKey) {
    if (!serviceKey.startsWith("sb_secret_") && !serviceKey.startsWith("eyJ")) {
      return fail("La clé d'accès Supabase est invalide. Utilisez une clé Secret ou service_role.", 503);
    }
    let uploaded: Response;
    try {
      uploaded = await fetch(
        `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeURIComponent(fileName)}`,
        {
          method: "POST",
          headers: {
            apikey: serviceKey,
            ...(!serviceKey.startsWith("sb_secret_") ? { Authorization: `Bearer ${serviceKey}` } : {}),
            "Content-Type": mime,
            "x-upsert": "false",
            "cache-control": "max-age=31536000",
          },
          body: Uint8Array.from(buffer),
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
        },
      );
    } catch {
      return fail("Le stockage des images est temporairement indisponible.", 502);
    }

    if (!uploaded.ok) {
      console.error("Supabase Storage upload failed with status", uploaded.status);
      return fail("Le stockage des images est temporairement indisponible.", 502);
    }

    await audit(user.email, "UPLOAD_IMAGE", fileName, `${Math.round(buffer.length / 1024)} Ko`, req);
    return ok({
      url: `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodeURIComponent(fileName)}`,
    });
  }

  // Local development can still preview uploads. Vercel's filesystem is ephemeral,
  // so production fails clearly until the server-only Storage key is configured.
  if (process.env.NODE_ENV === "production") {
    return fail("Le stockage Supabase des images n'est pas configuré.", 503);
  }

  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, fileName), buffer);

  await audit(user.email, "UPLOAD_IMAGE", fileName, `${Math.round(buffer.length / 1024)} Ko`, req);
  return ok({ url: `/uploads/${fileName}` });
}
