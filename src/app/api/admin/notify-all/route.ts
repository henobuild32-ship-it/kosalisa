export const dynamic = "force-dynamic";
// Kosalisa - Diffusion d'une notification a tous les utilisateurs actifs
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, audit, sanitize } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { readJson } from "@/app/api/_utils/serialize";

const NOTIFICATION_TYPES = ["INFO", "ORDER", "RENTAL", "RIDE", "KYC", "ALERT", "MARKETING"];

export async function POST(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);
  const body = await readJson(req);

  const title = sanitize(body.title, 150);
  const content = sanitize(body.body, 1000);
  if (!title || !content) return fail("Titre et message requis.", 400);

  const type =
    typeof body.type === "string" && NOTIFICATION_TYPES.includes(body.type) ? body.type : "MARKETING";

  // Diffusion = relance/promotion : priorite low, jamais reveillante, categorie
  // marketing (consentement explicite requis cote client — conformite stores).
  const users = await db.user.findMany({ where: { status: "ACTIVE" }, select: { id: true } });
  let count = 0;
  if (users.length > 0) {
    const created = await db.notification.createMany({
      data: users.map((u) => ({
        userId: u.id,
        title,
        body: content,
        type,
        priority: type === "MARKETING" || type === "INFO" ? "low" : "normal",
        link: "home",
      })),
    });
    count = created.count;
  }

  await audit("admin", "BROADCAST", undefined, title, req);
  return ok({ count });
}
