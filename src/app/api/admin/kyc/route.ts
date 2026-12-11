export const dynamic = "force-dynamic";
// Kosalisa - File de verification KYC (chauffeurs ET vendeurs)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { parseKycDocuments } from "@/app/api/_utils/serialize";

export async function GET(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const status = req.nextUrl.searchParams.get("status") ?? "PENDING";
  if (!["PENDING", "APPROVED", "REJECTED"].includes(status)) {
    return fail("Statut KYC invalide.", 400);
  }

  // File commune : tout compte (chauffeur ou vendeur) portant le statut demande
  const users = await db.user.findMany({
    where: { kycStatus: status },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return ok({
    pending: users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      username: u.username,
      role: u.role,
      kycStatus: u.kycStatus,
      kycNote: u.kycNote,
      documents: parseKycDocuments(u.kycDocuments),
      createdAt: u.createdAt.toISOString(),
    })),
  });
}
