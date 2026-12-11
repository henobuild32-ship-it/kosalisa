export const dynamic = "force-dynamic";
// Kosalisa - Locations recues sur mes vehicules (vue proprietaire)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, requireUser } from "@/lib/api";
import { toRentalDTO } from "@/app/api/_utils/serialize";

export async function GET(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;

  const rentals = await db.rental.findMany({
    where: { ownerId: user.id },
    orderBy: { createdAt: "desc" },
    include: {
      car: { select: { title: true, imageUrl: true, brand: true, model: true, year: true } },
      client: { select: { name: true } },
    },
  });

  return ok({ rentals: rentals.map(toRentalDTO) });
}
