export const dynamic = "force-dynamic";
// Kosalisa - Validation financiere d'un retrait Mobile Money
// (c) HenoBuild Entreprise - Tous droits reserves.
// PAID  : debit atomique du portefeuille (condition gte) puis transfert declare.
// REJECTED : motif obligatoire, communique au chauffeur. Le solde reste intact.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, audit, sanitize } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { readJson } from "@/app/api/_utils/serialize";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const { id } = await ctx.params;
  const body = await readJson(req);

  const action = typeof body.action === "string" ? body.action : "";
  if (action !== "PAID" && action !== "REJECTED") {
    return fail("Action invalide (PAID ou REJECTED).", 400);
  }

  const withdrawal = await db.withdrawal.findUnique({ where: { id } });
  if (!withdrawal) return fail("Demande de retrait introuvable.", 404);
  if (withdrawal.status !== "PENDING") {
    return fail("Cette demande de retrait a deja ete traitee.", 400);
  }

  if (action === "PAID") {
    // Debit conditionnel : ne s'applique que si le solde couvre encore le montant
    const debit = await db.user.updateMany({
      where: { id: withdrawal.driverId, walletBalance: { gte: withdrawal.amount } },
      data: { walletBalance: { decrement: withdrawal.amount } },
    });
    if (debit.count === 0) {
      return fail("Solde du chauffeur insuffisant.", 400);
    }

    await db.withdrawal.update({
      where: { id },
      data: { status: "PAID" },
    });

    await db.notification.create({
      data: {
        userId: withdrawal.driverId,
        title: "Retrait valide",
        body: `Retrait validé : ${Math.round(withdrawal.amount)} FC envoyés vers votre Mobile Money ${withdrawal.phone}.`,
        type: "INFO",
      },
    });
    await audit(
      "admin",
      "WITHDRAWAL_PAID",
      id,
      `driver=${withdrawal.driverId};amount=${withdrawal.amount};phone=${withdrawal.phone}`,
      req
    );
  } else {
    const note = sanitize(body.note, 500);
    if (!note) {
      return fail("Le motif du rejet est obligatoire (il sera communique au chauffeur).", 400);
    }

    await db.withdrawal.update({
      where: { id },
      data: { status: "REJECTED", note },
    });

    await db.notification.create({
      data: {
        userId: withdrawal.driverId,
        title: "Retrait rejete",
        body: `Votre demande de retrait de ${Math.round(withdrawal.amount)} FC a ete rejetee. Motif : ${note}. Votre solde reste disponible.`,
        type: "ALERT",
      },
    });
    await audit(
      "admin",
      "WITHDRAWAL_REJECTED",
      id,
      `driver=${withdrawal.driverId};amount=${withdrawal.amount};note=${note}`,
      req
    );
  }

  return ok({ ok: true });
}
