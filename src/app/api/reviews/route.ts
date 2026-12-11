export const dynamic = "force-dynamic";
// Kosalisa - Avis publics sur un utilisateur (vendeur, chauffeur, passager)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api";
import { toReviewDTO } from "@/app/api/_utils/serialize";

export async function GET(req: NextRequest) {
  const targetId = req.nextUrl.searchParams.get("targetId") ?? "";
  if (!targetId) return fail("Parametre targetId requis.", 400);

  const reviews = await db.review.findMany({
    where: { targetId },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: { author: { select: { name: true } } },
  });

  return ok({ reviews: reviews.map(toReviewDTO) });
}
