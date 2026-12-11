export const dynamic = "force-dynamic";
// Kosalisa - Paiement d'une commande (passerelle simulee)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { readJson, toOrderDTO } from "@/app/api/_utils/serialize";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  const order = await db.order.findUnique({
    where: { id },
    include: {
      car: { select: { title: true, imageUrl: true, sellerId: true } },
    },
  });
  if (!order) return fail("Commande introuvable.", 404);
  if (order.buyerId !== user.id) {
    return fail("Seul l'acheteur peut regler cette commande.", 403);
  }
  if (order.status !== "PENDING_PAYMENT") {
    return fail("Cette commande a deja ete traitee.", 409);
  }
  if (order.paymentMethod === "MOBILE_MONEY") {
    const digits = sanitize(body.phone, 30).replace(/\D/g, "");
    if (digits.length < 8) return fail("Numero Mobile Money requis.", 400);
  }

  // Passerelle securisee simulee : la commande passe en PAID et le vehicule en SOLD
  const [updatedOrder] = await db.$transaction([
    db.order.update({
      where: { id },
      data: { status: "PAID" },
      include: { car: { select: { title: true, imageUrl: true } } },
    }),
    db.car.update({ where: { id: order.carId }, data: { status: "SOLD" } }),
  ]);

  await db.notification.create({
    data: {
      userId: order.buyerId,
      title: "Paiement confirme",
      body: `Votre paiement pour "${order.car.title}" a ete recu. Preparation de la livraison.`,
      type: "ORDER",
    },
  });
  await db.notification.create({
    data: {
      userId: order.car.sellerId,
      title: "Nouvelle vente confirmee",
      body: `Votre vehicule "${order.car.title}" a ete vendu. Organisez la livraison.`,
      type: "ORDER",
    },
  });

  await audit(user.email, "ORDER_PAID", order.id, order.paymentRef ?? undefined, req);
  return ok({ order: toOrderDTO(updatedOrder) });
}
