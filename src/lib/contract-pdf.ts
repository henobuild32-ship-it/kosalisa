// Kosalisa - Generation du contrat de location en PDF (logo, articles, signature manuscrite)
// (c) HenoBuild Entreprise - Tous droits reserves.
"use client";

import { formatCDF } from "@/lib/client/api";

export interface RentalContractData {
  reference: string;
  vehicle: {
    title: string;
    year: number;
    transmission: string;
    fuel: string;
    commune: string;
  };
  ownerName?: string | null;
  clientName: string;
  clientCity?: string | null;
  period: { start: string; end: string; days: number };
  pricing: { daily: number; total: number; deposit: number };
  signatureName: string;
  signatureImage: string | null; // PNG dataURL
  generatedAt: Date;
}

const NAVY = [10, 19, 48] as const;
const GOLD = [245, 179, 1] as const;
const INK = [35, 42, 58] as const;
const GREY = [110, 118, 138] as const;
const LINE = [222, 226, 235] as const;

function frDate(d: string | Date): string {
  return new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

/** Charge une image, la reechantillonne (perf PDF) et renvoie un dataURL (jpeg pour logo opaque, png pour signature) */
function loadImageDataUrl(
  src: string,
  opts: { maxWidth?: number; format?: "image/jpeg" | "image/png"; quality?: number; backColor?: string } = {}
): Promise<{ dataUrl: string; w: number; h: number } | null> {
  const { maxWidth = 480, format = "image/png", quality = 0.9, backColor } = opts;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const scale = Math.min(1, maxWidth / img.naturalWidth);
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        if (!ctx) return resolve(null);
        if (backColor) {
          ctx.fillStyle = backColor;
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve({ dataUrl: c.toDataURL(format, quality), w, h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Rend la signature manuscrite (police cursive auto-hebergee) sur un canevas haute definition */
function renderSignature(text: string): Promise<string | null> {
  return new Promise((resolve) => {
    const family = getComputedStyle(document.body).getPropertyValue("--font-script").trim();
    const fontSpec = family ? `48px ${family}` : "italic 44px Georgia";
    const done = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 760;
        c.height = 200;
        const ctx = c.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.fillStyle = "#182136";
        ctx.font = fontSpec;
        ctx.textBaseline = "middle";
        ctx.textAlign = "center";
        ctx.save();
        ctx.translate(c.width / 2, c.height / 2 - 8);
        ctx.rotate(-0.015);
        ctx.fillText(text, 0, 0);
        ctx.restore();
        resolve(c.toDataURL("image/png"));
      } catch {
        resolve(null);
      }
    };
    if (family && document.fonts) {
      document.fonts
        .load(fontSpec)
        .then(done)
        .catch(() => setTimeout(done, 120));
      setTimeout(done, 900); // garde-fou
    } else {
      setTimeout(done, 60);
    }
  });
}

export async function generateRentalContractPdf(data: RentalContractData): Promise<void> {
  const [{ jsPDF }, logo, sig] = await Promise.all([
    import("jspdf"),
    loadImageDataUrl("/logo.png", { maxWidth: 480, format: "image/jpeg", quality: 0.88, backColor: "#0a1330" }),
    data.signatureImage ? Promise.resolve(data.signatureImage) : renderSignature(data.signatureName),
  ]);

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210;
  const M = 16;

  /* ---------- Bandeau d'en-tete ---------- */
  doc.setFillColor(NAVY[0], NAVY[1], NAVY[2]);
  doc.rect(0, 0, W, 36, "F");
  if (logo) {
    const h = 20;
    const w = Math.round((h * logo.w) / logo.h);
    doc.addImage(logo.dataUrl, "PNG", M, 8, w, h);
  }
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("CONTRAT DE LOCATION DE VEHICULE", W - M, 15, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(205, 210, 228);
  doc.text("Kosalisa - une solution de HenoBuild Entreprise", W - M, 21.5, { align: "right" });
  doc.setFontSize(8);
  doc.text(`Reference : ${data.reference}`, W - M, 28, { align: "right" });
  doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.rect(0, 36, W, 1.6, "F");

  /* ---------- contexte ---------- */
  let y = 46;
  doc.setTextColor(...GREY);
  doc.setFontSize(8.5);
  doc.text(`Document genere electroniquement le ${frDate(data.generatedAt)} par la plateforme Kosalisa.`, M, y);
  y += 8;

  /* ---------- Parties ---------- */
  doc.setDrawColor(...LINE);
  doc.setFillColor(246, 248, 252);
  doc.roundedRect(M, y, (W - 2 * M - 4) / 2, 26, 2.5, 2.5, "FD");
  doc.roundedRect(M + (W - 2 * M - 4) / 2 + 4, y, (W - 2 * M - 4) / 2, 26, 2.5, 2.5, "FD");
  doc.setTextColor(...GREY);
  doc.setFontSize(8);
  doc.text("LE LOUEUR", M + 4, y + 6);
  doc.text("LE LOCATAIRE", M + (W - 2 * M - 4) / 2 + 8, y + 6);
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(data.ownerName ? data.ownerName.slice(0, 30) : "Propriétaire via Kosalisa", M + 4, y + 12.5);
  doc.text(data.clientName, M + (W - 2 * M - 4) / 2 + 8, y + 12.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...GREY);
  doc.text("Proprietaire du vehicule", M + 4, y + 18);
  doc.text(`Ville : ${data.clientCity || "Kinshasa"}`, M + (W - 2 * M - 4) / 2 + 8, y + 18);
  doc.text("Presente par Kosalisa (intermediaire)", M + 4, y + 22);
  y += 34;

  /* ---------- Vehicule & periode ---------- */
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
  doc.text("1. Vehicule et periode", M, y);
  y += 7;

  const rows: [string, string][] = [
    ["Vehicule", data.vehicle.title],
    ["Annee", String(data.vehicle.year)],
    ["Transmission", data.vehicle.transmission],
    ["Carburant", data.vehicle.fuel],
    ["Localisation", `${data.vehicle.commune}, Kinshasa`],
    ["Periode de location", `${frDate(data.period.start)} au ${frDate(data.period.end)} (${data.period.days} jour${data.period.days > 1 ? "s" : ""})`],
  ];
  rows.forEach((r, i) => {
    const ry = y + i * 7;
    if (i % 2 === 0) {
      doc.setFillColor(248, 249, 252);
      doc.rect(M, ry - 4.6, W - 2 * M, 6.6, "F");
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...GREY);
    doc.text(r[0], M + 3, ry);
    doc.setTextColor(...INK);
    doc.setFont("helvetica", "bold");
    doc.text(r[1].slice(0, 78), M + 52, ry);
  });
  y += rows.length * 7 + 4;

  /* ---------- Tarifs ---------- */
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
  doc.text("2. Conditions financieres", M, y);
  y += 7;

  const money: [string, string, boolean][] = [
    ["Prix journalier", formatCDF(data.pricing.daily), false],
    ["Total location", formatCDF(data.pricing.total), false],
    ["Caution bloquee (20%)", formatCDF(data.pricing.deposit), true],
  ];
  money.forEach((m, i) => {
    const ry = y + i * 7.2;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(...INK);
    doc.text(m[0], M + 3, ry);
    doc.setFont("helvetica", "bold");
    if (m[2]) doc.setTextColor(158, 106, 0);
    doc.text(m[1], W - M - 3, ry, { align: "right" });
    if (m[2]) doc.setTextColor(...INK);
    doc.setDrawColor(...LINE);
    doc.line(M, ry + 2.6, W - M, ry + 2.6);
  });
  y += money.length * 7.2 + 4;

  /* ---------- Articles ---------- */
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
  doc.text("3. Clauses du contrat", M, y);
  y += 6;

  const articles: [string, string][] = [
    ["Art. 1 - Objet", "Le loueur met a disposition du locataire le vehicule designe ci-dessus, en etat de circuler, muni de ses documents obligatoires (carte grise, assurance, controle technique)."],
    ["Art. 2 - Duree", "La location court sur la periode indiquee. Toute prolongation doit etre validee dans l'application Kosalisa avant l'echeance."],
    ["Art. 3 - Caution", "Une caution est bloquee a la remise des cles et restituee sous 72 heures apres verification de l'etat du vehicule."],
    ["Art. 4 - Annulation", "Annulation gratuite jusqu'a 24 heures avant le depart. Pass ce delai, le premier jour de location est du."],
    ["Art. 5 - Responsabilite", "Le locataire s'engage a respecter le code de la route congolais. Les amendes et contraventions encourues pendant la periode restent a sa charge."],
    ["Art. 6 - Donnees et suivi", "Le suivi GPS est desactive par defaut ; toute activation requiert le consentement explicite du locataire, revoquable a tout moment (RGPD)."],
    ["Art. 7 - Litiges", "Le support Kosalisa intervient en premiere ligne comme mediateur ; les journaux d'audit de la plateforme font foi."],
  ];
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  articles.forEach((a) => {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...INK);
    doc.text(a[0], M, y + 3.6);
    y += 3.8;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...GREY);
    const lines = doc.splitTextToSize(a[1], W - 2 * M) as string[];
    doc.text(lines, M, y + 3.6);
    y += 3.8 + lines.length * 3.9 + 2.2;
  });

  /* ---------- Signatures (page 2 si necessaire) ---------- */
  let sigPage = doc.getNumberOfPages();
  let sigY: number;
  if (y + 50 > 272) {
    doc.addPage();
    sigPage = doc.getNumberOfPages();
    sigY = 34;
  } else {
    sigY = Math.max(y + 8, 224);
  }
  doc.setDrawColor(...LINE);
  doc.setFillColor(250, 250, 252);
  doc.roundedRect(M, sigY, (W - 2 * M - 6) / 2, 42, 2.5, 2.5, "FD");
  doc.roundedRect(M + (W - 2 * M - 6) / 2 + 6, sigY, (W - 2 * M - 6) / 2, 42, 2.5, 2.5, "FD");

  doc.setFontSize(8);
  doc.setTextColor(...GREY);
  doc.setFont("helvetica", "normal");
  doc.text("SIGNATURE DU LOCATAIRE", M + 4, sigY + 7);
  doc.text("LE LOUEUR (via Kosalisa)", M + (W - 2 * M - 6) / 2 + 10, sigY + 7);

  if (sig) {
    doc.addImage(sig, "PNG", M + 6, sigY + 10, 64, 16.8);
  }
  doc.setDrawColor(...INK);
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.text(data.signatureName, M + 4, sigY + 34);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...GREY);
  doc.text(`Fait le ${frDate(data.generatedAt)}`, M + 4, sigY + 39);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  doc.text(data.ownerName ? data.ownerName.slice(0, 30) : "Kosalisa", M + (W - 2 * M - 6) / 2 + 10, sigY + 34);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...GREY);
  doc.text("Validation via l'application", M + (W - 2 * M - 6) / 2 + 10, sigY + 39);

  /* ---------- Pied de page (chaque page) ---------- */
  const drawFooter = (page: number) => {
    doc.setPage(page);
    doc.setDrawColor(...LINE);
    doc.line(M, 285, W - M, 285);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...GREY);
    doc.text("© HenoBuild Entreprise — Tous droits réservés. Kosalisa™ est une marque déposée de HenoBuild Entreprise.", W / 2, 289.5, { align: "center" });
    doc.text("Contrat electronique signe via la plateforme Kosalisa — document valant preuve d'engagement.", W / 2, 293, { align: "center" });
  };
  drawFooter(1);
  if (sigPage > 1) drawFooter(sigPage);
  doc.setPage(sigPage);

  const filename = `Contrat-Location-Kosalisa-${data.reference}.pdf`;

  // Telechargement explicite (compatible PWA/webview) — le blob reste
  // accessible en development pour les diagnostics (window.__kosalisaLastPdf).
  const blob = doc.output("blob");
  if (process.env.NODE_ENV !== "production") {
    (window as unknown as { __kosalisaLastPdf?: Blob }).__kosalisaLastPdf = blob;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Fabrique une reference lisible pour le contrat */
export function contractReference(rentalId: string, createdAt?: string): string {
  const stamp = createdAt
    ? new Date(createdAt).toISOString().slice(2, 10).replace(/-/g, "")
    : new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const tail = rentalId.replace(/[^a-z0-9]/gi, "").slice(-4).toUpperCase();
  return `KSL-LOC-${stamp}-${tail}`;
}
