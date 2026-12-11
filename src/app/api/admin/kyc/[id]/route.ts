export const dynamic = "force-dynamic";
// Kosalisa - Decision KYC (approbation ou rejet)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, audit, sanitize } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { readJson, safeUserShape } from "@/app/api/_utils/serialize";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const { id } = await ctx.params;
  const body = await readJson(req);

  const decision = typeof body.decision === "string" ? body.decision : "";
  if (decision !== "APPROVED" && decision !== "REJECTED") {
    return fail("Decision invalide (APPROVED ou REJECTED).", 400);
  }

  const target = await db.user.findUnique({ where: { id } });
  if (!target) return fail("Utilisateur introuvable.", 404);
  if (target.role !== "DRIVER" && target.role !== "SELLER") {
    return fail("La verification KYC concerne les chauffeurs et les vendeurs.", 400);
  }

  const note = sanitize(body.note, 500) || null;
  const updated = await db.user.update({
    where: { id },
    data: { kycStatus: decision, kycNote: note },
  });

  await audit("admin", "KYC_DECISION", target.id, `role=${target.role};decision=${decision}`, req);
  await db.notification.create({
    data: {
      userId: target.id,
      title: decision === "APPROVED" ? "Vérification KYC approuvée" : "Vérification KYC rejetée",
      body:
        decision === "APPROVED"
          ? target.role === "SELLER"
            ? "Votre profil vendeur est validé. Vous pouvez publier vos annonces."
            : "Votre profil chauffeur est validé. Vous pouvez passer en ligne."
          : note
            ? `Votre dossier a été rejeté : ${note}`
            : "Votre dossier n'a pas été retenu. Corrigez vos documents et recommencez.",
      type: "KYC",
      priority: "normal",
      link: "profile",
      refId: target.id,
      actionLabel: "Voir mon profil",
    },
  });

  return ok({ user: safeUserShape(updated) });
}
