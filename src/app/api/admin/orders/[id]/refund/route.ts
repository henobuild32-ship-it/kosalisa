export const dynamic = "force-dynamic";
// Kosalisa - Remboursement administratif d'une commande
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, audit } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { toOrderDTO } from "@/app/api/_utils/serialize";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const { id } = await ctx.params;
  const order = await db.order.findUnique({
    where: { id },
    include: { car: { select: { title: true, imageUrl: true } } },
  });
  if (!order) return fail("Commande introuvable.", 404);

  const updated = await db.order.update({
    where: { id },
    data: { status: "CANCELLED" },
    include: { car: { select: { title: true, imageUrl: true } } },
  });
  await db.car.update({ where: { id: order.carId }, data: { status: "AVAILABLE" } });

  await audit("admin", "ORDER_REFUND_ADMIN", order.id, `amount=${order.amount}`, req);
  await db.notification.create({
    data: {
      userId: order.buyerId,
      title: "Remboursement effectue",
      body: `Votre paiement de ${Math.round(order.amount)} FC pour "${order.car.title}" a ete rembourse.`,
      type: "ORDER",
    },
  });

  return ok({ order: toOrderDTO(updated) });
}
