"use client";

// Kosalisa - Traitement d'images cote client (compression avant depot)
// (c) HenoBuild Entreprise - Tous droits reserves.
// Les photos d'annonces sont redimensionnees puis compressees avant envoi,
// pour des depots rapides meme en reseau mobile 3G.

const MAX_DIM = 1280;
const QUALITY = 0.82;
/** Profil economique du mode Donnees reduites (contexte reseau RDC). */
const MAX_DIM_DATA_SAVER = 820;
const QUALITY_DATA_SAVER = 0.62;
const OUTPUT_MIME = "image/jpeg";

/** Mode Donnees reduites actif (preference locale, cohérente avec le store). */
function isDataSaver(): boolean {
  try {
    return (
      localStorage.getItem("kosalisa.dataSaver") === "1" ||
      document.documentElement.classList.contains("ksl-data-saver")
    );
  } catch {
    return false;
  }
}

/** Compresse une image locale en data URL JPEG (max 1280 px, qualite 0.82). */
export async function compressImageFile(file: File): Promise<string> {
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(dataUrl);

  const saver = isDataSaver();
  const maxDim = saver ? MAX_DIM_DATA_SAVER : MAX_DIM;
  const quality = saver ? QUALITY_DATA_SAVER : QUALITY;

  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL(OUTPUT_MIME, quality);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Lecture du fichier impossible."));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image illisible."));
    img.src = src;
  });
}

/** Depots d'une photo compressee vers le serveur ; renvoie l'URL publique. */
export async function uploadImage(dataUrl: string): Promise<string> {
  const { api } = await import("./api");
  const d = await api<{ url: string }>("/api/uploads", { method: "POST", body: { dataUrl } });
  return d.url;
}
