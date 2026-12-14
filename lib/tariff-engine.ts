import { and, desc, eq } from "drizzle-orm";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./db/schema";
import { tariffs, type TariffRecord } from "./db/schema";
import { tariffSlabsArraySchema } from "./validators";

type AppDatabase =
  | NeonHttpDatabase<typeof schema>
  | PgliteDatabase<typeof schema>;

export interface TariffSlab {
  fromUnits: number;
  toUnits: number | null;
  ratePerKwh: number;
}

export interface ParsedTariffSchedule {
  id: string;
  disco: string;
  consumerCategory: string;
  displayName: string;
  slabs: TariffSlab[];
  fixedChargesPkr: number;
  taxPercentage: number;
  tvFeePkr: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  sourceNote: string;
  isActive: boolean;
}

export interface SlabBreakdownItem {
  slabIndex: number;
  label: string;
  fromUnits: number;
  toUnits: number | null;
  unitsInSlab: number;
  ratePerKwh: number;
  energyChargePkr: number;
}

export interface BillCalculationResult {
  isEstimate: true;
  estimateNotice: string;
  units: number;
  tariff: {
    id: string;
    disco: string;
    consumerCategory: string;
    displayName: string;
    effectiveFrom: string;
    effectiveTo: string | null;
    sourceNote: string;
    usedFallbackDisco: boolean;
  };
  slabBreakdown: SlabBreakdownItem[];
  highestActiveSlabLabel: string | null;
  highestActiveRatePerKwh: number;
  energyChargesPkr: number;
  fixedChargesPkr: number;
  subtotalBeforeTaxPkr: number;
  taxPercentage: number;
  taxAmountPkr: number;
  tvFeePkr: number;
  totalEstimatedPkr: number;
  effectiveRatePerKwh: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Parses a raw `tariffs` row from PostgreSQL into a typed schedule with validated JSON slabs.
 */
export function parseTariffRecord(record: TariffRecord): ParsedTariffSchedule {
  let rawSlabs: unknown;
  try {
    rawSlabs = JSON.parse(record.slabsJson);
  } catch {
    throw new Error(`Tariff schedule "${record.id}" contains malformed slabs_json.`);
  }

  const parsedSlabs = tariffSlabsArraySchema.safeParse(rawSlabs);
  if (!parsedSlabs.success) {
    throw new Error(`Tariff schedule "${record.id}" failed slab schema validation.`);
  }

  const sortedSlabs = [...parsedSlabs.data].sort(
    (a, b) => a.fromUnits - b.fromUnits
  );

  return {
    id: record.id,
    disco: record.disco,
    consumerCategory: record.consumerCategory,
    displayName: record.displayName,
    slabs: sortedSlabs,
    fixedChargesPkr: Number(record.fixedChargesPkr ?? 0),
    taxPercentage: Number(record.taxPercentage ?? 0),
    tvFeePkr: Number(record.tvFeePkr ?? 0),
    effectiveFrom: record.effectiveFrom,
    effectiveTo: record.effectiveTo ?? null,
    sourceNote: record.sourceNote,
    isActive: record.isActive,
  };
}

/**
 * Pure, database-driven bill calculation function.
 * Uses ONLY the slabs, fixed charges, tax percentage, and TV fee from the passed tariff row.
 * Zero rates or charges are hard-coded in logic.
 */
export function calculateBill(
  unitsInput: number,
  tariffInput: TariffRecord | ParsedTariffSchedule,
  options?: { usedFallbackDisco?: boolean }
): BillCalculationResult {
  const safeUnits = Math.max(0, round2(Number(unitsInput) || 0));
  const tariff: ParsedTariffSchedule =
    "slabs" in tariffInput ? tariffInput : parseTariffRecord(tariffInput);

  const slabBreakdown: SlabBreakdownItem[] = [];
  let energyChargesPkr = 0;
  let highestActiveSlabLabel: string | null = null;
  let highestActiveRatePerKwh = 0;

  tariff.slabs.forEach((slab, idx) => {
    const lowerPrev = slab.fromUnits <= 1 ? 0 : slab.fromUnits - 1;
    const upperBound = slab.toUnits ?? Number.POSITIVE_INFINITY;

    const rawUnitsInSlab =
      safeUnits > lowerPrev
        ? Math.min(safeUnits, upperBound) - lowerPrev
        : 0;
    const unitsInSlab = round2(Math.max(0, rawUnitsInSlab));
    const energyChargePkr = round2(unitsInSlab * slab.ratePerKwh);

    const label =
      slab.toUnits !== null
        ? `${slab.fromUnits} – ${slab.toUnits} units`
        : `${slab.fromUnits}+ units`;

    if (unitsInSlab > 0) {
      highestActiveSlabLabel = label;
      highestActiveRatePerKwh = slab.ratePerKwh;
    }

    energyChargesPkr = round2(energyChargesPkr + energyChargePkr);

    slabBreakdown.push({
      slabIndex: idx + 1,
      label,
      fromUnits: slab.fromUnits,
      toUnits: slab.toUnits,
      unitsInSlab,
      ratePerKwh: slab.ratePerKwh,
      energyChargePkr,
    });
  });

  const fixedChargesPkr = round2(tariff.fixedChargesPkr);
  const subtotalBeforeTaxPkr = round2(energyChargesPkr + fixedChargesPkr);
  const taxPercentage = round2(tariff.taxPercentage);
  const taxAmountPkr = round2(subtotalBeforeTaxPkr * (taxPercentage / 100));
  const tvFeePkr = round2(tariff.tvFeePkr);
  const totalEstimatedPkr = round2(
    subtotalBeforeTaxPkr + taxAmountPkr + tvFeePkr
  );
  const effectiveRatePerKwh =
    safeUnits > 0 ? round2(totalEstimatedPkr / safeUnits) : 0;

  return {
    isEstimate: true,
    estimateNotice:
      "Estimate only — calculated from the stored database tariff schedule (excludes variable monthly Fuel Price Adjustments & quarterly surcharges).",
    units: safeUnits,
    tariff: {
      id: tariff.id,
      disco: tariff.disco,
      consumerCategory: tariff.consumerCategory,
      displayName: tariff.displayName,
      effectiveFrom: tariff.effectiveFrom,
      effectiveTo: tariff.effectiveTo,
      sourceNote: tariff.sourceNote,
      usedFallbackDisco: Boolean(options?.usedFallbackDisco),
    },
    slabBreakdown,
    highestActiveSlabLabel,
    highestActiveRatePerKwh,
    energyChargesPkr,
    fixedChargesPkr,
    subtotalBeforeTaxPkr,
    taxPercentage,
    taxAmountPkr,
    tvFeePkr,
    totalEstimatedPkr,
    effectiveRatePerKwh,
  };
}

function isEffectiveOnDate(tariff: ParsedTariffSchedule, isoDate: string): boolean {
  if (tariff.effectiveFrom && tariff.effectiveFrom > isoDate) {
    return false;
  }
  if (tariff.effectiveTo && tariff.effectiveTo < isoDate) {
    return false;
  }
  return true;
}

/**
 * Loads all active tariff schedules from PostgreSQL, ordered by effectiveFrom descending.
 */
export async function listActiveTariffs(
  db: AppDatabase
): Promise<ParsedTariffSchedule[]> {
  const rows = await db
    .select()
    .from(tariffs)
    .where(eq(tariffs.isActive, true))
    .orderBy(desc(tariffs.effectiveFrom));

  return rows.map(parseTariffRecord);
}

/**
 * Resolves the appropriate active tariff schedule from PostgreSQL by ID or (disco, consumerCategory).
 * Falls back to a matching consumerCategory schedule in the database if the user's DISCO does not have its own seeded row yet.
 */
export async function resolveActiveTariff(
  db: AppDatabase,
  params: {
    tariffId?: string;
    disco?: string;
    consumerCategory?: string;
    asOfDate?: string;
  }
): Promise<{
  schedule: ParsedTariffSchedule;
  usedFallbackDisco: boolean;
} | null> {
  const asOfDate = params.asOfDate ?? new Date().toISOString().slice(0, 10);

  if (params.tariffId) {
    const byId = await db
      .select()
      .from(tariffs)
      .where(and(eq(tariffs.id, params.tariffId), eq(tariffs.isActive, true)))
      .limit(1);
    if (byId[0]) {
      return {
        schedule: parseTariffRecord(byId[0]),
        usedFallbackDisco: false,
      };
    }
  }

  const allActive = await listActiveTariffs(db);
  if (allActive.length === 0) {
    return null;
  }

  const targetDisco = (params.disco || "LESCO").toUpperCase();
  const targetCategory = params.consumerCategory || "A-1a_unprotected";

  // 1. Exact DISCO + category + currently effective
  const exactEffective = allActive.find(
    (t) =>
      t.disco.toUpperCase() === targetDisco &&
      t.consumerCategory === targetCategory &&
      isEffectiveOnDate(t, asOfDate)
  );
  if (exactEffective) {
    return { schedule: exactEffective, usedFallbackDisco: false };
  }

  // 2. Exact DISCO + category (latest effectiveFrom)
  const exactAnyDate = allActive.find(
    (t) =>
      t.disco.toUpperCase() === targetDisco &&
      t.consumerCategory === targetCategory
  );
  if (exactAnyDate) {
    return { schedule: exactAnyDate, usedFallbackDisco: false };
  }

  // 3. Fallback DISCO (e.g. LESCO schedule in DB) with exact consumerCategory
  const categoryFallback = allActive.find(
    (t) => t.consumerCategory === targetCategory
  );
  if (categoryFallback) {
    return { schedule: categoryFallback, usedFallbackDisco: true };
  }

  // 4. First active tariff in DB
  return {
    schedule: allActive[0],
    usedFallbackDisco: allActive[0].disco.toUpperCase() !== targetDisco,
  };
}
