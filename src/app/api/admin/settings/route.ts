export const dynamic = "force-dynamic";
// Kosalisa - Configuration centrale (commissions, cautions, tarifs VTC)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { NextRequest } from "next/server";
import { ok, fail, audit } from "@/lib/api";
import { getAdminSession } from "@/lib/auth";
import { getSettings, saveSettings } from "@/lib/settings";
import type { KosalisaSettings } from "@/lib/settings";
import { readJson, toNum } from "@/app/api/_utils/serialize";

const VEHICLE_TYPES = ["STANDARD", "CONFORT", "VAN"] as const;

export async function GET(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);
  return ok({ settings: await getSettings() });
}

export async function PUT(req: NextRequest) {
  const admin = getAdminSession(req);
  if (!admin) return fail("Acces administrateur requis.", 401);
  const body = await readJson(req);

  const patch: Partial<KosalisaSettings> = {};

  if (body.commissionPct !== undefined) {
    const n = toNum(body.commissionPct);
    if (n === null || n < 0 || n > 100) return fail("Commission invalide (0-100).", 400);
    patch.commissionPct = n;
  }
  if (body.depositPct !== undefined) {
    const n = toNum(body.depositPct);
    if (n === null || n < 0 || n > 100) return fail("Caution invalide (0-100).", 400);
    patch.depositPct = n;
  }
  if (body.cancellationHours !== undefined) {
    const n = toNum(body.cancellationHours);
    if (n === null || n < 0 || n > 720) return fail("Delai d'annulation invalide.", 400);
    patch.cancellationHours = n;
  }
  if (body.ride !== undefined && body.ride !== null && typeof body.ride === "object" && !Array.isArray(body.ride)) {
    const rideInput = body.ride as Record<string, unknown>;
    const ridePatch: Partial<KosalisaSettings["ride"]> = {};
    for (const vehicleType of VEHICLE_TYPES) {
      const entry = rideInput[vehicleType];
      if (entry === undefined || entry === null) continue;
      if (typeof entry !== "object" || Array.isArray(entry)) {
        return fail("Tarif VTC invalide.", 400);
      }
      const o = entry as Record<string, unknown>;
      const base = toNum(o.base);
      const perKm = toNum(o.perKm);
      if (base === null || base < 0 || perKm === null || perKm < 0) {
        return fail("Tarif VTC invalide.", 400);
      }
      ridePatch[vehicleType] = { base, perKm };
    }
    if (Object.keys(ridePatch).length > 0) {
      patch.ride = ridePatch as KosalisaSettings["ride"];
    }
  }

  if (Object.keys(patch).length === 0) return fail("Aucun parametre fourni.", 400);

  const settings = await saveSettings(patch);
  await audit("admin", "SETTINGS_UPDATE", "global", Object.keys(patch).join(","), req);
  return ok({ settings });
}
