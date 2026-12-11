export const dynamic = "force-dynamic";
// Kosalisa - Demande de retrait du solde chauffeur vers Mobile Money
// (c) HenoBuild Entreprise - Tous droits reserves.
// Le debit effectif du portefeuille n'intervient qu'a la validation financiere
// (voir /api/admin/withdrawals/[id]). Une seule demande PENDING a la fois.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { readJson, toNum } from "@/app/api/_utils/serialize";

export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  if (user.role !== "DRIVER") return fail("Acces reserve aux chauffeurs.", 403);
  const body = await readJson(req);

  const amount = toNum(body.amount);
  if (amount === null || amount <= 0) return fail("Montant invalide.", 400);
  if (typeof body.method !== "string" || body.method !== "MOBILE_MONEY") {
    return fail("Methode de retrait non supportee.", 400);
  }
  const phone = sanitize(body.phone, 30).replace(/\D/g, "");
  if (phone.length < 8) return fail("Numero Mobile Money requis (8 chiffres minimum).", 400);
  if (amount > user.walletBalance) {
    return fail("Le montant demande depasse votre solde disponible.", 400);
  }

  // Une seule demande de retrait en attente par chauffeur
  const existing = await db.withdrawal.findFirst({
    where: { driverId: user.id, status: "PENDING" },
  });
  if (existing) {
    return fail("Vous avez deja une demande de retrait en cours de validation.", 400);
  }

  const created = await db.withdrawal.create({
    data: {
      driverId: user.id,
      amount,
      method: "MOBILE_MONEY",
      phone,
      status: "PENDING",
    },
  });

  await db.notification.create({
    data: {
      userId: user.id,
      title: "Demande de retrait recue",
      body: "Demande de retrait reçue — validation en cours sous 24 h.",
      type: "INFO",
    },
  });

  await audit(user.email, "WITHDRAW_REQUEST", created.id, `amount=${amount};phone=${phone}`, req);
  return ok({
    ok: true,
    withdrawal: {
      id: created.id,
      amount: created.amount,
      method: created.method,
      phone: created.phone,
      status: "PENDING" as const,
      createdAt: created.createdAt.toISOString(),
    },
  });
}
