export const dynamic = "force-dynamic";
// Kosalisa - Moderation du catalogue de vehicules
// (c) HenoBuild Entreprise - Tous droits reserves.
// Chaque annonce soumise par un vendeur est examinee ici avant publication.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { toCarDTO, fetchSellerRatings } from "@/app/api/_utils/serialize";

const MODERATION_FILTERS = ["PENDING", "APPROVED", "REJECTED"];

export async function GET(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const sp = req.nextUrl.searchParams;
  const moderation = sp.get("moderationStatus") ?? "";
  const status = sp.get("status") ?? "";
  const q = (sp.get("q") ?? "").trim();

  const where: Record<string, unknown> = {};
  if (MODERATION_FILTERS.includes(moderation)) where.moderationStatus = moderation;
  if (["AVAILABLE", "SOLD", "RENTED", "HIDDEN"].includes(status)) where.status = status;
  if (q) {
    where.OR = [
      { title: { contains: q } },
      { brand: { contains: q } },
      { model: { contains: q } },
      { commune: { contains: q } },
    ];
  }

  const cars = await db.car.findMany({
    where,
    orderBy: [{ moderationStatus: "asc" }, { createdAt: "desc" }],
    take: 150,
    include: { seller: { select: { name: true, email: true, phone: true, kycStatus: true } } },
  });
  const ratings = await fetchSellerRatings(cars.map((c) => c.sellerId));

  const grouped = await db.car.groupBy({ by: ["moderationStatus"], _count: { _all: true } });
  const counts = { PENDING: 0, APPROVED: 0, REJECTED: 0, ALL: 0 };
  for (const g of grouped) {
    counts[g.moderationStatus as "PENDING" | "APPROVED" | "REJECTED"] = g._count._all;
    counts.ALL += g._count._all;
  }

  return ok({
    cars: cars.map((c) =>
      toCarDTO(
        { ...c, moderationStatus: c.moderationStatus, moderationNote: c.moderationNote, reviewedAt: c.reviewedAt },
        ratings.get(c.sellerId),
        true
      )
    ),
    counts,
  });
}
