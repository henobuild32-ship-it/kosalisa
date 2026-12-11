export const dynamic = "force-dynamic";
// Kosalisa - Session administrateur
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);
  return ok({ ok: true, username: admin.sub });
}
