// Kosalisa - Configuration centrale (grille tarifaire, commissions, cautions)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { db } from "@/lib/db";

export interface KosalisaSettings {
  currency: string;
  commissionPct: number;
  depositPct: number;
  cancellationHours: number;
  ride: {
    STANDARD: { base: number; perKm: number };
    CONFORT: { base: number; perKm: number };
    VAN: { base: number; perKm: number };
  };
}

export const DEFAULT_SETTINGS: KosalisaSettings = {
  currency: "CDF",
  commissionPct: 8,
  depositPct: 20,
  cancellationHours: 24,
  ride: {
    STANDARD: { base: 2000, perKm: 350 },
    CONFORT: { base: 3000, perKm: 500 },
    VAN: { base: 3500, perKm: 600 },
  },
};

export async function getSettings(): Promise<KosalisaSettings> {
  try {
    const row = await db.setting.findUnique({ where: { id: "global" } });
    if (!row) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(row.data) as Partial<KosalisaSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      ride: { ...DEFAULT_SETTINGS.ride, ...(parsed.ride || {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(patch: Partial<KosalisaSettings>): Promise<KosalisaSettings> {
  const current = await getSettings();
  const next: KosalisaSettings = {
    ...current,
    ...patch,
    ride: { ...current.ride, ...(patch.ride || {}) },
  };
  await db.setting.upsert({
    where: { id: "global" },
    update: { data: JSON.stringify(next) },
    create: { id: "global", data: JSON.stringify(next) },
  });
  return next;
}

/** Formatage monnaie : "12 500 FC" */
export function formatCDF(amount: number): string {
  return `${Math.round(amount).toLocaleString("fr-FR").replace(/\u202f/g, " ")} FC`;
}
