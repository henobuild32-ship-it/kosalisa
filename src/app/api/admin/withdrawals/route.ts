export const dynamic = "force-dynamic";
// Kosalisa - File des retraits Mobile Money (console d'administration)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import type { WithdrawalDTO } from "@/types";

export async function GET(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const status = (req.nextUrl.searchParams.get("status") ?? "PENDING").toUpperCase();
  if (!["PENDING", "PAID", "REJECTED", "ALL"].includes(status)) {
    return fail("Statut de retrait invalide.", 400);
  }

  const rows = await db.withdrawal.findMany({
    where: status === "ALL" ? {} : { status },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { driver: { select: { name: true } } },
  });

  const withdrawals: WithdrawalDTO[] = rows.map((w) => ({
    id: w.id,
    driverId: w.driverId,
    driverName: w.driver?.name ?? null,
    amount: w.amount,
    method: w.method,
    phone: w.phone,
    status: w.status,
    note: w.note,
    createdAt: w.createdAt.toISOString(),
  }));

  return ok({ withdrawals });
}
