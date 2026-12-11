// Generation des icones PWA Kosalisa depuis le logo officiel
// (c) HenoBuild Entreprise - Tous droits reserves.
import sharp from "sharp";
import path from "node:path";

const SRC = path.resolve("upload/Logo corporatif Kosalisa, mobilité congolaise.png");
const PUB = path.resolve("public");
const APP = path.resolve("src/app");

const NAVY = { r: 10, g: 19, b: 48, alpha: 1 };

async function main() {
  const meta = await sharp(SRC).metadata();
  console.log(`Source: ${meta.width}x${meta.height}`);

  // Logo maitre compresse pour l'interface
  await sharp(SRC).resize(1024, null, { withoutEnlargement: true }).png({ quality: 90, compressionLevel: 9 }).toFile(path.join(PUB, "logo.png"));
  await sharp(SRC).resize(512, null, { withoutEnlargement: true }).webp({ quality: 88 }).toFile(path.join(PUB, "logo.webp"));

  // Icones carrees (logo centre sur fond marine)
  for (const size of [192, 512]) {
    await sharp(SRC)
      .resize(size, size, { fit: "contain", background: NAVY })
      .png({ compressionLevel: 9 })
      .toFile(path.join(PUB, `icons/icon-${size}.png`));
  }

  // Icone maskable (zone securisee : logo a 72%)
  const inner = Math.round(512 * 0.72);
  const logo = await sharp(SRC).resize(inner, inner, { fit: "contain", background: NAVY }).png().toBuffer();
  await sharp({
    create: { width: 512, height: 512, channels: 4, background: NAVY },
  })
    .composite([{ input: logo, gravity: "center" }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(PUB, "icons/maskable-512.png"));

  // Apple touch icon 180
  await sharp(SRC)
    .resize(180, 180, { fit: "contain", background: NAVY })
    .png({ compressionLevel: 9 })
    .toFile(path.join(PUB, "icons/apple-touch-icon.png"));

  // Favicon (app/icon.png)
  await sharp(SRC)
    .resize(96, 96, { fit: "contain", background: NAVY })
    .png({ compressionLevel: 9 })
    .toFile(path.join(APP, "icon.png"));

  console.log("Icones generees : 192, 512, maskable-512, apple-touch-icon, app/icon.png, logo.png, logo.webp");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
