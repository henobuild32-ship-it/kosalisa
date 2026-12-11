export const dynamic = "force-dynamic";
// Kosalisa - Liste des utilisateurs (recherche et filtres)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ok, fail, sanitize } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { safeUserShape } from "@/app/api/_utils/serialize";
import type { AdminUserDTO } from "@/types";

export async function GET(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const sp = req.nextUrl.searchParams;
  const where: Prisma.UserWhereInput = {};

  const q = sanitize(sp.get("q"), 100);
  if (q) {
    where.OR = [
      { email: { contains: q } },
      { name: { contains: q } },
      { username: { contains: q } },
      { phone: { contains: q } },
    ];
  }
  const role = sp.get("role");
  if (role && ["CLIENT", "DRIVER", "SELLER", "ADMIN"].includes(role)) where.role = role;
  const status = sp.get("status");
  if (status && ["ACTIVE", "SUSPENDED", "BANNED"].includes(status)) where.status = status;

  const users = await db.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { _count: { select: { cars: true } } },
  });

  const dtos: AdminUserDTO[] = users.map((u) => ({
    ...safeUserShape(u),
    createdAt: u.createdAt.toISOString(),
    carsCount: u._count.cars,
  }));

  return ok({ users: dtos });
}
