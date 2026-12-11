export const dynamic = "force-dynamic";
// Kosalisa - Commandes d'achat de vehicules (vente)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { readJson, toOrderDTO } from "@/app/api/_utils/serialize";

const PAYMENT_METHODS = ["MOBILE_MONEY", "CARD", "CASH"];

// POST : nouvelle commande d'achat
export async function POST(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  const carId = sanitize(body.carId, 50);
  if (!carId) return fail("Vehicule introuvable.", 404);

  const paymentMethod =
    typeof body.paymentMethod === "string" && PAYMENT_METHODS.includes(body.paymentMethod)
      ? body.paymentMethod
      : "";
  if (!paymentMethod) return fail("Mode de paiement invalide.", 400);

  const car = await db.car.findUnique({ where: { id: carId } });
  if (!car) return fail("Vehicule introuvable.", 404);
  if (car.sellerId === user.id) {
    return fail("Vous ne pouvez pas acheter votre propre annonce.", 403);
  }
  if (!car.forSale || car.status !== "AVAILABLE") {
    return fail("Ce vehicule n'est plus disponible.", 409);
  }
  if (car.price === null) {
    return fail("Ce vehicule n'est pas disponible a la vente.", 409);
  }

  const settings = await getSettings();
  const amount = car.price;
  const commission = Math.round((amount * settings.commissionPct) / 100);
  const paymentRef = `KSL-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

  const order = await db.order.create({
    data: {
      carId,
      buyerId: user.id,
      amount,
      commission,
      status: "PENDING_PAYMENT",
      paymentMethod,
      paymentRef,
    },
    include: { car: { select: { title: true, imageUrl: true } } },
  });

  await audit(user.email, "ORDER_CREATE", order.id, paymentRef, req);
  return ok({ order: toOrderDTO(order) });
}

// GET : mes commandes en tant qu'acheteur
export async function GET(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;

  const orders = await db.order.findMany({
    where: { buyerId: user.id },
    orderBy: { createdAt: "desc" },
    include: { car: { select: { title: true, imageUrl: true } } },
  });

  return ok({ orders: orders.map(toOrderDTO) });
}
