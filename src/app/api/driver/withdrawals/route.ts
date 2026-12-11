export const dynamic = "force-dynamic";
// Kosalisa - Historique des demandes de retrait du chauffeur connecte
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser } from "@/lib/api";
import type { WithdrawalDTO } from "@/types";

export async function GET(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  if (user.role !== "DRIVER") return fail("Acces reserve aux chauffeurs.", 403);

  const rows = await db.withdrawal.findMany({
    where: { driverId: user.id },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  const withdrawals: WithdrawalDTO[] = rows.map((w) => ({
    id: w.id,
    driverId: w.driverId,
    driverName: user.name,
    amount: w.amount,
    method: w.method,
    phone: w.phone,
    status: w.status,
    note: w.note,
    createdAt: w.createdAt.toISOString(),
  }));

  return ok({ withdrawals });
}
