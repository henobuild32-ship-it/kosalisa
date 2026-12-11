export const dynamic = "force-dynamic";
// Kosalisa - depot de photos d'annonces dans Supabase Storage via S3
// (c) HenoBuild Entreprise - Tous droits reserves.
// Securite : session requise, MIME whitelistee, taille bornee, nom genere.
import { NextRequest } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { ok, fail, requireUser, audit } from "@/lib/api";
import { readJson } from "@/app/api/_utils/serialize";

const ALLOWED: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const MAX_BYTES = 3_500_000; // ~3.5 Mo apres decodage
const MAX_DATAURL = 5_000_000; // garde-fou sur la chaine base64
let storageS3Client: S3Client | undefined;

function getStorageS3Client(accessKeyId: string, secretAccessKey: string, endpoint: string, region: string) {
  storageS3Client ??= new S3Client({
    endpoint,
    region,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  });
  return storageS3Client;
}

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
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || "kosalisa-uploads";
  const s3AccessKeyId = process.env.SUPABASE_S3_ACCESS_KEY_ID?.trim();
  const s3SecretAccessKey = process.env.SUPABASE_S3_SECRET_ACCESS_KEY?.trim();
  const hasAnyS3Credential = Boolean(s3AccessKeyId || s3SecretAccessKey);

  if (hasAnyS3Credential) {
    if (!s3AccessKeyId || !s3SecretAccessKey) {
      return fail("Les deux identifiants S3 Supabase doivent être renseignés.", 503);
    }
    if (!supabaseUrl) return fail("L'URL Supabase n'est pas configurée.", 503);
    const endpoint = process.env.SUPABASE_S3_ENDPOINT?.replace(/\/+$/, "")
      || `${supabaseUrl.replace(/\.supabase\.co$/i, ".storage.supabase.co")}/storage/v1/s3`;
    const region = process.env.SUPABASE_S3_REGION || "eu-central-2";
    try {
      const client = getStorageS3Client(s3AccessKeyId, s3SecretAccessKey, endpoint, region);
      await client.send(new PutObjectCommand({
        Bucket: bucket,
        Key: fileName,
        Body: buffer,
        ContentType: mime,
        CacheControl: "max-age=31536000",
      }));
    } catch {
      return fail("Le stockage des images est temporairement indisponible.", 502);
    }

    await audit(user.email, "UPLOAD_IMAGE", fileName, `${Math.round(buffer.length / 1024)} Ko`, req);
    return ok({
      url: `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodeURIComponent(fileName)}`,
    });
  }

  // Local development can still preview uploads. Vercel's filesystem is ephemeral,
  // so production requires both server-only Supabase S3 credentials.
  if (process.env.NODE_ENV === "production") {
    return fail("Les identifiants S3 du stockage Supabase ne sont pas configurés.", 503);
  }

  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, fileName), buffer);

  await audit(user.email, "UPLOAD_IMAGE", fileName, `${Math.round(buffer.length / 1024)} Ko`, req);
  return ok({ url: `/uploads/${fileName}` });
}
