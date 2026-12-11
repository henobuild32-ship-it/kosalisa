export const dynamic = "force-dynamic";
// Kosalisa - Candidature vendeur verifie (dossier KYC) : depot et suivi
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { readJson, parseRoles, safeUserShape } from "@/app/api/_utils/serialize";
import type { UserRow } from "@/app/api/_utils/serialize";

/** Garde d'acces : le compte doit porter le role vendeur (cumulable). */
async function requireSeller(req: Request) {
  const { user, res } = await requireUser(req);
  if (res) return { user: null, res };
  const full = await db.user.findUnique({
    where: { id: user.id },
    select: { role: true, roles: true },
  });
  if (!full) return { user: null, res: fail("Compte introuvable.", 404) };
  const roles = parseRoles(full.roles, full.role);
  if (!roles.includes("SELLER") && full.role !== "SELLER") {
    return { user: null, res: fail("Espace reserve aux vendeurs.", 403) };
  }
  return { user, res: null };
}

// POST : depot du dossier de verification vendeur (KYC)
export async function POST(req: NextRequest) {
  const { user, res } = await requireSeller(req);
  if (res) return res;

  const body = await readJson(req);

  // Documents : au moins 2 pieces justificatives
  const rawDocs = Array.isArray(body.documents) ? body.documents : [];
  const documents = rawDocs
    .filter((d): d is Record<string, unknown> => !!d && typeof d === "object" && !Array.isArray(d))
    .map((d) => ({
      type: sanitize(d.type, 60),
      fileName: sanitize(d.fileName, 200),
      uploadedAt: new Date().toISOString(),
    }))
    .filter((d) => d.type !== "" && d.fileName !== "");
  if (documents.length < 2) {
    return fail("Joignez au moins 2 documents pour constituer votre dossier.", 400);
  }

  // Numero Mobile Money de reception : minimum 8 chiffres
  const payoutPhone = sanitize(body.payoutPhone, 30);
  if (payoutPhone.replace(/\D/g, "").length < 8) {
    return fail("Saisissez un numero Mobile Money de reception valide (8 chiffres minimum).", 400);
  }

  const updated = await db.user.update({
    where: { id: user.id },
    data: {
      kycStatus: "PENDING",
      kycDocuments: JSON.stringify(documents),
      kycNote: null,
    },
  });

  await db.notification.create({
    data: {
      userId: user.id,
      title: "Dossier vendeur reçu — vérification en cours sous 24 h",
      body: "L'equipe Kosalisa examine vos documents. Vous serez notifie des que votre badge Vendeur verifie sera actif.",
      type: "KYC",
    },
  });

  await audit(user.email, "SELLER_APPLY", user.id, `${documents.length} document(s)`, req);

  return ok({ user: safeUserShape(updated as UserRow) });
}
