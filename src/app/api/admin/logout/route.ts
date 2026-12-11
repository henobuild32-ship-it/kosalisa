export const dynamic = "force-dynamic";
// Kosalisa - Deconnexion administrateur
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { ok, fail, audit } from "@/lib/api";
import { getAdminSession, ADMIN_COOKIE } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);

  await audit("admin", "LOGOUT_ADMIN", undefined, undefined, req);
  const res = ok({ ok: true });
  res.cookies.delete({ name: ADMIN_COOKIE, path: "/" });
  return res;
}
