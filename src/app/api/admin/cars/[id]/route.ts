export const dynamic = "force-dynamic";
// Kosalisa - Decision de moderation d'une annonce (validation / refus)
// (c) HenoBuild Entreprise - Tous droits reserves.
// Toute decision est notifiee au vendeur et journalisee dans l'audit.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, audit } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { readJson, toCarDTO } from "@/app/api/_utils/serialize";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const { id } = await ctx.params;
  const body = await readJson(req);

  const car = await db.car.findUnique({ where: { id } });
  if (!car) return fail("Vehicule introuvable.", 404);

  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";

  /* ---------- Actions de validation ---------- */
  if (body.action === "APPROVE" || body.action === "REJECT") {
    const approve = body.action === "APPROVE";
    if (!approve && !note) {
      return fail("Un motif de refus est requis pour rejeter une annonce.", 400);
    }

    const updated = await db.car.update({
      where: { id },
      data: {
        moderationStatus: approve ? "APPROVED" : "REJECTED",
        moderationNote: approve ? note || null : note,
        reviewedAt: new Date(),
        status: approve ? "AVAILABLE" : "HIDDEN",
        verified: approve,
      },
      include: { seller: { select: { name: true } } },
    });

    await db.notification.create({
      data: {
        userId: car.sellerId,
        title: approve ? "Annonce validée" : "Annonce refusée",
        body: approve
          ? `Votre annonce "${car.title}" a été validée par l'équipe Kosalisa. Elle est désormais visible dans le catalogue.`
          : `Votre annonce "${car.title}" a été refusée. Motif : ${note}. Corrigez les informations puis soumettez-la à nouveau.`,
        type: approve ? "ORDER" : "ALERT",
        priority: "normal",
        link: approve ? "market" : "activities",
        refId: car.id,
        groupKey: `car:${car.id}`,
        actionLabel: approve ? "Voir l'annonce" : "Corriger",
      },
    });

    await audit(
      "admin",
      approve ? "CAR_APPROVE" : "CAR_REJECT",
      car.id,
      note || undefined,
      req
    );

    return ok({ car: toCarDTO(updated, undefined, true) });
  }

  /* ---------- Actions complementaires (affichage / verification) ---------- */
  const data: { verified?: boolean; status?: string } = {};
  if (typeof body.verified === "boolean") data.verified = body.verified;
  if (body.status !== undefined) {
    if (body.status !== "AVAILABLE" && body.status !== "HIDDEN") {
      return fail("Statut d'annonce invalide.", 400);
    }
    data.status = body.status;
  }
  if (Object.keys(data).length === 0) return fail("Aucune modification fournie.", 400);

  const updated = await db.car.update({
    where: { id },
    data,
    include: { seller: { select: { name: true } } },
  });

  await audit(
    "admin",
    "MODERATION_CAR",
    car.id,
    Object.keys(data)
      .map((k) => `${k}=${(data as Record<string, unknown>)[k]}`)
      .join(","),
    req
  );

  if (data.status === "HIDDEN") {
    await db.notification.create({
      data: {
        userId: car.sellerId,
        title: "Annonce masquée",
        body: `Votre annonce "${car.title}" a été masquée par la modération Kosalisa.`,
        type: "ALERT",
        priority: "normal",
        link: "activities",
        refId: car.id,
        groupKey: `car:${car.id}`,
        actionLabel: "Voir mes annonces",
      },
    });
  }

  return ok({ car: toCarDTO(updated, undefined, true) });
}

// DELETE : retrait definitif par l'administrateur (annonce non conforme)
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const { id } = await ctx.params;
  const car = await db.car.findUnique({ where: { id } });
  if (!car) return fail("Vehicule introuvable.", 404);

  const activeOrder = await db.order.findFirst({
    where: { carId: id, status: { notIn: ["CANCELLED"] } },
    select: { id: true },
  });
  const activeRental = await db.rental.findFirst({
    where: { carId: id, status: { in: ["PENDING", "CONFIRMED", "ACTIVE"] } },
    select: { id: true },
  });
  if (activeOrder || activeRental) {
    return fail("Suppression impossible : commandes ou locations actives liees a ce vehicule.", 409);
  }

  await db.car.delete({ where: { id } });
  await db.notification.create({
    data: {
      userId: car.sellerId,
      title: "Annonce retirée",
      body: `Votre annonce "${car.title}" a été retirée du catalogue par la modération Kosalisa.`,
      type: "ALERT",
      priority: "normal",
      link: "activities",
      refId: car.id,
      groupKey: `car:${car.id}`,
    },
  });
  await audit("admin", "CAR_DELETE", car.id, car.title, req);

  return ok({ ok: true });
}
