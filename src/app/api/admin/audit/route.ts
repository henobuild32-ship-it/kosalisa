export const dynamic = "force-dynamic";
// Kosalisa - Journal d'audit (consultation administration)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { toAuditDTO, toNum } from "@/app/api/_utils/serialize";

export async function GET(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const limitParam = toNum(req.nextUrl.searchParams.get("limit")) ?? 100;
  const limit = Math.min(Math.max(1, Math.floor(limitParam)), 500);

  const logs = await db.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return ok({ audits: logs.map(toAuditDTO) });
}
