export const dynamic = "force-dynamic";
// Kosalisa - Notifications utilisateur : liste, diff incrementale, comptage
// (c) HenoBuild Entreprise - Tous droits reserves.
//
// GET          : liste recente (filtres ?type= ?unread=1) + compteur non lus
// GET ?since=  : diff incrementale (polling leger - reseaux instables RDC)
// GET ?count=1 : uniquement le compteur (poll leger, corps minimal)
// PATCH        : marquage lu (id unique, liste, ou tout)
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, requireUser } from "@/lib/api";
import { readJson, toNotificationDTO } from "@/app/api/_utils/serialize";

const VALID_TYPES = ["INFO", "ORDER", "RENTAL", "RIDE", "KYC", "ALERT", "MESSAGE", "PAYMENT"];

export async function GET(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;

  const sp = req.nextUrl.searchParams;
  const since = sp.get("since");
  const type = sp.get("type");
  const unreadOnly = sp.get("unread") === "1";
  const countOnly = sp.get("count") === "1";

  const unread = await db.notification.count({ where: { userId: user.id, read: false } });

  if (countOnly) {
    // serverTime est indispensable : le moteur client l'utilise comme point
    // de depart du diff incrementale (sinon lastIso reste null et les
    // bannieres in-app ne se declenchent jamais).
    return ok({ unread, notifications: [], serverTime: new Date().toISOString() });
  }

  // Diff incrementale : uniquement les notifications posterieures au dernier vu.
  if (since) {
    const ts = new Date(since);
    if (Number.isNaN(ts.getTime())) return fail("Parametre since invalide.", 400);
    const fresh = await db.notification.findMany({
      where: { userId: user.id, createdAt: { gt: ts } },
      orderBy: { createdAt: "asc" },
      take: 10,
    });
    return ok({
      notifications: fresh.map(toNotificationDTO),
      unread,
      serverTime: new Date().toISOString(),
    });
  }

  const where: { userId: string; read?: boolean; type?: string } = { userId: user.id };
  if (unreadOnly) where.read = false;
  if (type && VALID_TYPES.includes(type)) where.type = type;

  const notifications = await db.notification.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 60,
  });

  return ok({
    notifications: notifications.map(toNotificationDTO),
    unread,
    serverTime: new Date().toISOString(),
  });
}

export async function PATCH(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;
  const body = await readJson(req);

  if (body.all === true) {
    await db.notification.updateMany({
      where: { userId: user.id, read: false },
      data: { read: true },
    });
    return ok({ ok: true, unread: 0 });
  }

  const ids = Array.isArray(body.ids)
    ? body.ids.filter((v): v is string => typeof v === "string")
    : typeof body.id === "string"
      ? [body.id]
      : [];
  if (ids.length === 0) return fail("Aucune notification a marquer.", 400);

  await db.notification.updateMany({
    where: { userId: user.id, id: { in: ids } },
    data: { read: true },
  });

  const unread = await db.notification.count({ where: { userId: user.id, read: false } });
  return ok({ ok: true, unread });
}
