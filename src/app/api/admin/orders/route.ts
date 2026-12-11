export const dynamic = "force-dynamic";
// Kosalisa - Supervision des commandes d'achat
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { toOrderDTO } from "@/app/api/_utils/serialize";
import type { OrderDTO } from "@/types";

export async function GET(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const orders = await db.order.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      car: { select: { title: true, imageUrl: true } },
      buyer: { select: { name: true } },
    },
  });

  const dtos: (OrderDTO & { buyerName: string | null })[] = orders.map((o) => ({
    ...toOrderDTO(o),
    buyerName: o.buyer?.name ?? null,
  }));

  return ok({ orders: dtos });
}
