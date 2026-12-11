export const dynamic = "force-dynamic";
// Kosalisa - Statistiques vendeur : performance des annonces et portefeuille
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser } from "@/lib/api";
import { parseRoles } from "@/app/api/_utils/serialize";
import type { SellerStatsDTO } from "@/types";

/** Garde d'acces : le compte doit porter le role vendeur (cumulable). */
async function requireSeller(req: Request) {
  const { user, res } = await requireUser(req);
  if (res) return { user: null, kycNote: null, res };
  const full = await db.user.findUnique({
    where: { id: user.id },
    select: { role: true, roles: true, kycNote: true },
  });
  if (!full) return { user: null, kycNote: null, res: fail("Compte introuvable.", 404) };
  const roles = parseRoles(full.roles, full.role);
  if (!roles.includes("SELLER") && full.role !== "SELLER") {
    return { user: null, kycNote: null, res: fail("Espace reserve aux vendeurs.", 403) };
  }
  return { user, kycNote: full.kycNote, res: null };
}

// GET : aggregates sur les annonces du vendeur connecte + ventes + portefeuille
export async function GET(req: NextRequest) {
  const { user, res, kycNote } = await requireSeller(req);
  if (res) return res;

  const cars = await db.car.findMany({
    where: { sellerId: user.id },
    select: {
      id: true,
      title: true,
      status: true,
      moderationStatus: true,
      views: true,
      contactCount: true,
      expiresAt: true,
    },
    orderBy: { views: "desc" },
    take: 200,
  });

  const listingsTotal = cars.length;
  const listingsActive = cars.filter((c) => c.status === "AVAILABLE").length;
  const listingsPending = cars.filter((c) => c.moderationStatus === "PENDING").length;
  const listingsSold = cars.filter((c) => c.status === "SOLD").length;
  const totalViews = cars.reduce((sum, c) => sum + c.views, 0);
  const totalContacts = cars.reduce((sum, c) => sum + c.contactCount, 0);
  const conversionPct = totalViews > 0 ? Math.round((totalContacts / totalViews) * 1000) / 10 : 0;

  // Ventes finalisees (commandes liees aux annonces du vendeur)
  const paidOrders = await db.order.findMany({
    where: { car: { sellerId: user.id }, status: { in: ["PAID", "IN_TRANSIT", "DELIVERED"] } },
    select: { amount: true, commission: true, createdAt: true },
  });
  const salesCount = paidOrders.length;
  const salesRevenue = paidOrders.reduce((sum, o) => sum + o.amount, 0);
  const commissionPaid = paidOrders.reduce((sum, o) => sum + o.commission, 0);

  const owner = await db.user.findUnique({ where: { id: user.id }, select: { walletBalance: true } });
  const walletBalance = owner?.walletBalance ?? 0;

  // Serie des 7 derniers jours : commandes par jour (libelles fr courts)
  const dayFmt = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const weekStart = new Date(today.getTime() - 6 * 86_400_000);
  const series: { label: string; commandes: number }[] = [];
  for (let i = 0; i < 7; i++) {
    const dayStart = new Date(weekStart.getTime() + i * 86_400_000);
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);
    const commandes = paidOrders.filter(
      (o) => o.createdAt >= dayStart && o.createdAt < dayEnd
    ).length;
    series.push({ label: dayFmt.format(dayStart), commandes });
  }

  // Top 5 annonces par vues
  const topListings = cars.slice(0, 5).map((c) => ({
    id: c.id,
    title: c.title,
    views: c.views,
    contactCount: c.contactCount,
    status: c.status,
  }));

  // Annonces disponibles arrivant a expiration sous 5 jours
  const horizon = new Date(Date.now() + 5 * 86_400_000);
  const expiringSoon = cars
    .filter((c) => c.status === "AVAILABLE" && c.expiresAt && c.expiresAt < horizon)
    .sort((a, b) => (a.expiresAt?.getTime() ?? 0) - (b.expiresAt?.getTime() ?? 0))
    .slice(0, 10)
    .map((c) => ({
      id: c.id,
      title: c.title,
      expiresAt: (c.expiresAt as Date).toISOString(),
    }));

  const stats: SellerStatsDTO = {
    listingsTotal,
    listingsActive,
    listingsPending,
    listingsSold,
    totalViews,
    totalContacts,
    conversionPct,
    salesCount,
    salesRevenue,
    commissionPaid,
    walletBalance,
    series,
    topListings,
    expiringSoon,
  };

  // kycNote exposee au vendeur pour l'affichage du motif de rejet KYC
  return ok({ ...stats, kycNote: kycNote ?? null });
}
