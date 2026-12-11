export const dynamic = "force-dynamic";
// Kosalisa - Annonces du vendeur connecte (statut de moderation inclus)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ok, fail, requireUser, audit, sanitize } from "@/lib/api";
import { toCarDTO, readJson } from "@/app/api/_utils/serialize";

export async function GET(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;

  const cars = await db.car.findMany({
    where: { sellerId: user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { seller: { select: { name: true } } },
  });

  return ok({
    cars: cars.map((c) => toCarDTO(c, undefined, true)),
    counts: {
      total: cars.length,
      pending: cars.filter((c) => c.moderationStatus === "PENDING").length,
      approved: cars.filter((c) => c.moderationStatus === "APPROVED").length,
      rejected: cars.filter((c) => c.moderationStatus === "REJECTED").length,
    },
  });
}

// Gestion rapide du cycle de vie d'une annonce par son proprietaire :
// PAUSE | RESUME | SOLD | RELIST | DELETE
const ACTIONS = ["PAUSE", "RESUME", "SOLD", "RELIST", "DELETE"] as const;
type ManageAction = (typeof ACTIONS)[number];

const NOTIFY: Record<ManageAction, { title: string; body: (title: string) => string }> = {
  PAUSE: {
    title: "Annonce mise en pause",
    body: (t) => `Votre annonce "${t}" est desormais masquee du catalogue.`,
  },
  RESUME: {
    title: "Annonce reactivee",
    body: (t) => `Votre annonce "${t}" est de nouveau visible dans le catalogue.`,
  },
  SOLD: {
    title: "Annonce marquee vendue",
    body: (t) => `Votre annonce "${t}" est marquee comme vendue. Felicitations !`,
  },
  RELIST: {
    title: "Annonce relancee 30 jours",
    body: (t) => `Votre annonce "${t}" est prolongee de 30 jours dans le catalogue.`,
  },
  DELETE: {
    title: "Annonce supprimee",
    body: (t) => `Votre annonce "${t}" a ete supprimee definitivement.`,
  },
};

export async function PATCH(req: NextRequest) {
  const { user, res } = await requireUser(req);
  if (res) return res;

  const body = await readJson(req);
  const carId = sanitize(body.carId, 100);
  const action = sanitize(body.action, 20).toUpperCase() as ManageAction;

  if (!carId) return fail("Annonce introuvable.", 400);
  if (!ACTIONS.includes(action)) {
    return fail("Action non autorisee sur cette annonce.", 400);
  }

  const car = await db.car.findUnique({
    where: { id: carId },
    select: {
      id: true,
      title: true,
      status: true,
      moderationStatus: true,
      sellerId: true,
    },
  });
  if (!car) return fail("Annonce introuvable ou deja supprimee.", 404);
  if (car.sellerId !== user.id) {
    return fail("Vous n'etes pas autorise a gerer cette annonce.", 403);
  }

  // Suppression definitive (interdite sur une annonce vendue)
  if (action === "DELETE") {
    if (car.status === "SOLD") {
      return fail("Une annonce vendue ne peut pas etre supprimee.", 409);
    }
    try {
      await db.car.delete({ where: { id: car.id } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        return fail("Impossible de supprimer : commandes ou locations reliees a cette annonce.", 409);
      }
      return fail("Suppression impossible pour le moment.", 500);
    }
    await audit(user.email, "CAR_MANAGE", car.id, "DELETE", req);
    await db.notification.create({
      data: { userId: user.id, title: NOTIFY.DELETE.title, body: NOTIFY.DELETE.body(car.title), type: "INFO" },
    });
    return ok({ ok: true });
  }

  const data: Prisma.CarUncheckedUpdateInput = {};

  if (action === "PAUSE") {
    if (car.moderationStatus !== "APPROVED") {
      return fail("Action possible uniquement apres validation de l'annonce par l'equipe Kosalisa.", 409);
    }
    if (car.status !== "AVAILABLE") {
      return fail("Seule une annonce disponible peut etre mise en pause.", 409);
    }
    data.status = "PAUSED";
  } else if (action === "RESUME") {
    if (car.status !== "PAUSED") {
      return fail("Seule une annonce en pause peut etre reactivee.", 409);
    }
    data.status = "AVAILABLE";
  } else if (action === "SOLD") {
    if (car.status === "SOLD") {
      return fail("Cette annonce est deja marquee comme vendue.", 409);
    }
    data.status = "SOLD";
  } else if (action === "RELIST") {
    data.expiresAt = new Date(Date.now() + 30 * 86_400_000);
    if (car.status === "PAUSED") data.status = "AVAILABLE";
  }

  const updated = await db.car.update({ where: { id: car.id }, data, select: { id: true } });

  await audit(user.email, "CAR_MANAGE", car.id, action, req);
  await db.notification.create({
    data: { userId: user.id, title: NOTIFY[action].title, body: NOTIFY[action].body(car.title), type: "INFO" },
  });

  return ok({ ok: true, carId: updated.id });
}
