export const dynamic = "force-dynamic";
// Kosalisa - Supervision des locations
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { toRentalDTO } from "@/app/api/_utils/serialize";

export async function GET(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const rentals = await db.rental.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      car: { select: { title: true, imageUrl: true, brand: true, model: true, year: true } },
      client: { select: { name: true } },
    },
  });

  return ok({ rentals: rentals.map(toRentalDTO) });
}
