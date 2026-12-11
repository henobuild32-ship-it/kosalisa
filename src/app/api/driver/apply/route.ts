export const dynamic = "force-dynamic";
// Kosalisa - Candidature chauffeur avec documents KYC
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { readJson, safeUserShape } from "@/app/api/_utils/serialize";
import type { KycDocument } from "@/app/api/_utils/serialize";

const DOC_TYPES = ["PERMIS", "CARTE_GRISE", "ASSURANCE", "CASIER_JUDICIAIRE", "IDENTITE"];

export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  const licenseNumber = sanitize(body.licenseNumber, 60);
  const rawDocs = Array.isArray(body.documents) ? body.documents : [];

  const documents: KycDocument[] = [];
  for (const item of rawDocs) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return fail("Type de document invalide.", 400);
    }
    const doc = item as Record<string, unknown>;
    const type = typeof doc.type === "string" ? doc.type : "";
    const fileName = sanitize(doc.fileName, 200);
    if (!DOC_TYPES.includes(type) || !fileName) {
      return fail("Type de document invalide.", 400);
    }
    documents.push({ type, fileName, uploadedAt: new Date().toISOString() });
  }
  if (documents.length < 2) return fail("Veuillez joindre au moins deux documents.", 400);

  // Le numero de permis est conserve dans le dossier KYC
  if (licenseNumber && !documents.some((d) => d.type === "PERMIS")) {
    documents.push({ type: "PERMIS", fileName: licenseNumber, uploadedAt: new Date().toISOString() });
  }

  const updated = await db.user.update({
    where: { id: user.id },
    data: {
      role: "DRIVER",
      kycStatus: "PENDING",
      kycDocuments: JSON.stringify(documents),
    },
  });

  await audit(user.email, "KYC_SUBMIT", user.id, `${documents.length} document(s)`, req);
  await db.notification.create({
    data: {
      userId: user.id,
      title: "Demande chauffeur envoyee",
      body: "Votre candidature a ete transmise. Verification sous 24 a 48 heures.",
      type: "KYC",
    },
  });

  return ok({ user: safeUserShape(updated) });
}
