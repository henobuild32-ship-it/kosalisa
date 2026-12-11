export const dynamic = "force-dynamic";
// Kosalisa - Suivi du statut d'une commande (acheteur ou vendeur)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { readJson, toOrderDTO } from "@/app/api/_utils/serialize";

const VALID_TARGETS = ["IN_TRANSIT", "DELIVERED", "CANCELLED"];

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  const order = await db.order.findUnique({
    where: { id },
    include: { car: { select: { title: true, imageUrl: true, sellerId: true } } },
  });
  if (!order) return fail("Commande introuvable.", 404);
  if (order.buyerId !== user.id && order.car.sellerId !== user.id) {
    return fail("Acces refuse.", 403);
  }

  const next = typeof body.status === "string" ? body.status : "";
  if (!VALID_TARGETS.includes(next)) return fail("Statut invalide.", 400);

  const current = order.status;
  if (next === "IN_TRANSIT" && current !== "PAID") {
    return fail("Transition de statut invalide.", 409);
  }
  if (next === "DELIVERED" && current !== "IN_TRANSIT") {
    return fail("Transition de statut invalide.", 409);
  }
  if (next === "CANCELLED" && current !== "PENDING_PAYMENT" && current !== "PAID") {
    return fail("Transition de statut invalide.", 409);
  }

  const updated = await db.order.update({
    where: { id },
    data: { status: next },
    include: { car: { select: { title: true, imageUrl: true } } },
  });

  // Annulation : le vehicule redevient disponible
  if (next === "CANCELLED") {
    await db.car.update({ where: { id: order.carId }, data: { status: "AVAILABLE" } });
  }

  // Remboursement simule si la commande etait deja payee
  if (next === "CANCELLED" && current === "PAID") {
    await audit(user.email, "ORDER_REFUND", order.id, `amount=${order.amount}`, req);
    await db.notification.create({
      data: {
        userId: order.buyerId,
        title: "Remboursement effectue",
        body: `Votre paiement de ${Math.round(order.amount)} FC a ete rembourse.`,
        type: "ORDER",
      },
    });
  }

  await audit(user.email, "ORDER_UPDATE", order.id, next, req);
  return ok({ order: toOrderDTO(updated) });
}
