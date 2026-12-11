export const dynamic = "force-dynamic";
// Kosalisa - Action administrative sur un utilisateur
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, audit, sanitize } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { readJson, safeUserShape } from "@/app/api/_utils/serialize";

const ACTIONS = ["suspend", "activate", "ban", "approve_seller"] as const;
type AdminAction = (typeof ACTIONS)[number];

const ACTION_LABELS: Record<AdminAction, string> = {
  suspend: "Votre compte a ete suspendu par l'administration Kosalisa.",
  activate: "Votre compte a ete reactive. Bienvenue a nouveau sur Kosalisa.",
  ban: "Votre compte a ete banni. Contactez le support Kosalisa.",
  approve_seller: "Votre compte vendeur a ete approuve. Publiez vos annonces.",
};

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  const { id } = await ctx.params;
  const body = await readJson(req);

  const actionRaw = typeof body.action === "string" ? body.action : "";
  const isKnownAction = (v: string): v is AdminAction => (ACTIONS as readonly string[]).includes(v);
  if (!isKnownAction(actionRaw)) return fail("Action inconnue.", 400);
  const action: AdminAction = actionRaw;

  const target = await db.user.findUnique({ where: { id } });
  if (!target) return fail("Utilisateur introuvable.", 404);
  if (target.role === "ADMIN") {
    return fail("Impossible de modifier un compte administrateur.", 403);
  }

  const data: { status?: string; role?: string } = {};
  if (action === "suspend") data.status = "SUSPENDED";
  if (action === "activate") data.status = "ACTIVE";
  if (action === "ban") data.status = "BANNED";
  if (action === "approve_seller") data.role = "SELLER";

  // Changement de role explicite (CLIENT | DRIVER | SELLER)
  let roleChanged = false;
  if (
    body.role !== undefined &&
    typeof body.role === "string" &&
    ["CLIENT", "DRIVER", "SELLER"].includes(body.role)
  ) {
    data.role = body.role;
    roleChanged = true;
  }

  const updated = await db.user.update({ where: { id }, data });

  await audit("admin", `USER_${action.toUpperCase()}`, target.id, roleChanged ? `role=${data.role}` : undefined, req);

  await db.notification.create({
    data: {
      userId: target.id,
      title: "Mise a jour de votre compte",
      body: roleChanged
        ? `Votre role a ete mis a jour : ${data.role}.`
        : ACTION_LABELS[action],
      type: "ALERT",
    },
  });

  return ok({ user: safeUserShape(updated) });
}
