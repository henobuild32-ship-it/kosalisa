export const dynamic = "force-dynamic";
// Kosalisa - Statistiques globales pour le back-office
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import type { AdminStatsDTO } from "@/types";

const DAY_LABELS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];

export async function GET(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const now = new Date();
  const seriesStart = new Date(now);
  seriesStart.setHours(0, 0, 0, 0);
  seriesStart.setDate(seriesStart.getDate() - 6);

  const [
    users,
    clients,
    drivers,
    sellers,
    cars,
    pendingCars,
    pendingKyc,
    pendingWithdrawals,
    orders,
    ordersAggregate,
    rentals,
    rentalsAggregate,
    rides,
    ridesAggregate,
    ordersWeek,
    rentalsWeek,
    ridesWeek,
    settings,
  ] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { role: "CLIENT" } }),
    db.user.count({ where: { role: "DRIVER" } }),
    db.user.count({ where: { role: "SELLER" } }),
    db.car.count(),
    db.car.count({ where: { moderationStatus: "PENDING" } }),
    db.user.count({ where: { kycStatus: "PENDING" } }),
    db.withdrawal.count({ where: { status: "PENDING" } }),
    db.order.count(),
    db.order.aggregate({
      where: { status: { in: ["PAID", "IN_TRANSIT", "DELIVERED"] } },
      _sum: { amount: true },
    }),
    db.rental.count(),
    db.rental.aggregate({
      where: { status: { in: ["CONFIRMED", "ACTIVE", "COMPLETED"] } },
      _sum: { totalAmount: true },
    }),
    db.ride.count(),
    db.ride.aggregate({ where: { status: "COMPLETED" }, _sum: { price: true } }),
    db.order.findMany({
      where: { createdAt: { gte: seriesStart }, status: { in: ["PAID", "IN_TRANSIT", "DELIVERED"] } },
      select: { createdAt: true },
    }),
    db.rental.findMany({ where: { createdAt: { gte: seriesStart } }, select: { createdAt: true } }),
    db.ride.findMany({
      where: { createdAt: { gte: seriesStart }, status: "COMPLETED" },
      select: { createdAt: true },
    }),
    getSettings(),
  ]);

  const revenueOrders = ordersAggregate._sum.amount ?? 0;
  const revenueRentals = rentalsAggregate._sum.totalAmount ?? 0;
  const revenueRides = ridesAggregate._sum.price ?? 0;
  const commissionTotal = Math.round(
    (revenueRides * settings.commissionPct) / 100 + (revenueOrders * settings.commissionPct) / 100
  );

  const revenueSeries: AdminStatsDTO["revenueSeries"] = [];
  for (let i = 6; i >= 0; i--) {
    const day = new Date(now);
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - i);
    const nextDay = new Date(day);
    nextDay.setDate(day.getDate() + 1);
    const inDay = (t: Date) => t >= day && t < nextDay;
    revenueSeries.push({
      label: DAY_LABELS[day.getDay()],
      orders: ordersWeek.filter((o) => inDay(o.createdAt)).length,
      rentals: rentalsWeek.filter((r) => inDay(r.createdAt)).length,
      rides: ridesWeek.filter((r) => inDay(r.createdAt)).length,
    });
  }

  const stats: AdminStatsDTO = {
    users,
    clients,
    drivers,
    sellers,
    cars,
    pendingCars,
    pendingKyc,
    pendingWithdrawals,
    orders,
    revenueOrders,
    rentals,
    revenueRentals,
    rides,
    revenueRides,
    commissionTotal,
    revenueSeries,
  };

  return ok(stats);
}
