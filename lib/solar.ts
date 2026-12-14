import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./db/schema";
import {
  equipment,
  solarEstimates,
  type EquipmentRecord,
} from "./db/schema";
import { getCityInfo } from "./constants";
import {
  calculateBill,
  type BillCalculationResult,
  type ParsedTariffSchedule,
} from "./tariff-engine";

type AppDatabase =
  | NeonHttpDatabase<typeof schema>
  | PgliteDatabase<typeof schema>;

const NASA_POWER_TIMEOUT_MS = 5_000; // Strict 5-second timeout before fallback
const SOLAR_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const DEFAULT_PERFORMANCE_RATIO = 0.75;
export const DEFAULT_PANEL_WATTAGE_W = 550;
export const PANEL_FOOTPRINT_SQ_FT = 35; // 550W panel (~27.8 sq ft) + tilt/walkway spacing
export const BATTERY_DOD_USABLE_RATIO = 0.85; // 85% usable Depth of Discharge for LiFePO4
export const HYBRID_BATTERY_LOSS_FACTOR = 0.96; // ~4% round-trip battery conversion/float overhead

export interface SolarIrradianceData {
  city: string;
  lat: number;
  lon: number;
  peakSunHours: number;
  storedFallbackHours: number;
  source: "nasa_power" | "stored_fallback";
  sourceLabel: string;
  sampleDaysCount: number | null;
  note: string;
}

const irradianceCache = new Map<
  string,
  { expiresAt: number; data: SolarIrradianceData }
>();

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Fetches daily surface shortwave downward irradiance (`ALLSKY_SFC_SW_DWN`, in kWh/m²/day,
 * equivalent to Peak Sun Hours/day at 1 kW/m² STC) from NASA POWER for the user's city.
 * Enforces a strict 5-second timeout and automatically falls back to stored city peak sun hours.
 */
export async function fetchSolarIrradianceForCity(
  cityName?: string
): Promise<SolarIrradianceData> {
  const cityInfo = getCityInfo(cityName || "Lahore");
  const cacheKey = cityInfo.name.toLowerCase();

  const cached = irradianceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // Use complete recent calendar year of daily NASA POWER observations (20240101..20241231)
  // so every day is finalized in NASA's satellite archive without -999 latency gaps.
  const nasaUrl = `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=ALLSKY_SFC_SW_DWN&community=RE&longitude=${cityInfo.lon}&latitude=${cityInfo.lat}&start=20240101&end=20241231&format=JSON`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NASA_POWER_TIMEOUT_MS);

  try {
    const res = await fetch(nasaUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`NASA POWER HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      properties?: {
        parameter?: {
          ALLSKY_SFC_SW_DWN?: Record<string, number>;
        };
      };
    };

    const dailyMap = json.properties?.parameter?.ALLSKY_SFC_SW_DWN;
    if (!dailyMap) {
      throw new Error("Missing ALLSKY_SFC_SW_DWN parameter in NASA response");
    }

    const validDailyValues = Object.values(dailyMap).filter(
      (v) => typeof v === "number" && v > 0 && v < 15
    );

    if (validDailyValues.length < 180) {
      throw new Error(
        `Insufficient valid daily observations (${validDailyValues.length})`
      );
    }

    const meanPsh = round2(
      validDailyValues.reduce((sum, v) => sum + v, 0) / validDailyValues.length
    );

    const result: SolarIrradianceData = {
      city: cityInfo.name,
      lat: cityInfo.lat,
      lon: cityInfo.lon,
      peakSunHours: meanPsh,
      storedFallbackHours: cityInfo.peakSunHours,
      source: "nasa_power",
      sourceLabel: "NASA POWER Daily Satellite Data (ALLSKY_SFC_SW_DWN)",
      sampleDaysCount: validDailyValues.length,
      note: `Averaged across ${validDailyValues.length} daily NASA POWER satellite insolation readings (${cityInfo.lat.toFixed(
        2
      )}°N, ${cityInfo.lon.toFixed(2)}°E).`,
    };

    irradianceCache.set(cacheKey, {
      expiresAt: Date.now() + SOLAR_CACHE_TTL_MS,
      data: result,
    });
    return result;
  } catch (err) {
    clearTimeout(timer);
    const reason =
      err instanceof Error && err.name === "AbortError"
        ? "NASA POWER request timed out (> 5s)"
        : err instanceof Error
        ? err.message
        : "NASA POWER unavailable";
    console.warn(
      `[lib/solar] Falling back to stored peak sun hours for ${cityInfo.name}: ${reason}`
    );

    const fallback: SolarIrradianceData = {
      city: cityInfo.name,
      lat: cityInfo.lat,
      lon: cityInfo.lon,
      peakSunHours: cityInfo.peakSunHours,
      storedFallbackHours: cityInfo.peakSunHours,
      source: "stored_fallback",
      sourceLabel: `Stored ${cityInfo.name} Reference Peak Sun Hours (Fallback)`,
      sampleDaysCount: null,
      note: `Using stored regional solar insolation (${cityInfo.peakSunHours} hrs/day for ${cityInfo.name}) because live NASA POWER fetch did not respond within 5s.`,
    };

    irradianceCache.set(cacheKey, {
      expiresAt: Date.now() + 15 * 60 * 1000, // Retry live NASA in 15 min
      data: fallback,
    });
    return fallback;
  }
}

export interface SolarSizingResult {
  isEstimate: true;
  estimateDisclaimer: string;
  city: string;
  irradiance: SolarIrradianceData;
  inputs: {
    monthlyUnitsKwh: number;
    dailyKwh: number;
    peakSunHours: number;
    performanceRatio: number;
    profileRoofAreaSqFt: number;
    evaluatedRoofAreaSqFt: number;
    panelWattageW: number;
    sqFtPerPanel: number;
  };
  outputs: {
    recommendedKw: number;
    panelCount: number;
    installedArrayKw: number;
    roofAreaNeededSqFt: number;
    roofUtilizationPct: number;
    fitsOnRoof: boolean;
    roofRemainingOrDeficitSqFt: number;
    maxPanelsOnRoof: number;
    maxKwOnRoof: number;
    estimatedYearlyGenerationKwh: number;
    formulaYearlyGenerationKwh: number;
    estimatedMonthlyGenerationKwh: number;
  };
  assumptions: string[];
}

/**
 * Computes solar system sizing using:
 *   capacity (kW) = daily kWh / (peak sun hours × performance ratio)
 * where daily kWh = monthly units / 30.
 */
export function calculateSolarSizing(params: {
  monthlyUnitsKwh: number;
  irradiance: SolarIrradianceData;
  performanceRatio?: number;
  profileRoofAreaSqFt: number;
  evaluatedRoofAreaSqFt?: number;
  panelWattageW?: number;
}): SolarSizingResult {
  const monthlyUnitsKwh = round2(Math.max(1, params.monthlyUnitsKwh));
  const dailyKwh = round2(monthlyUnitsKwh / 30);
  const performanceRatio = round2(
    params.performanceRatio ?? DEFAULT_PERFORMANCE_RATIO
  );
  const peakSunHours = params.irradiance.peakSunHours;
  const panelWattageW = params.panelWattageW ?? DEFAULT_PANEL_WATTAGE_W;
  const panelKw = panelWattageW / 1000;
  const profileRoofAreaSqFt = params.profileRoofAreaSqFt;
  const evaluatedRoofAreaSqFt =
    params.evaluatedRoofAreaSqFt ?? profileRoofAreaSqFt;

  // Core formula: capacity (kW) = daily kWh / (peak sun hours * performance ratio)
  const rawRecommendedKw = dailyKwh / (peakSunHours * performanceRatio);
  const recommendedKw = round2(Math.max(0.55, rawRecommendedKw));

  const panelCount = Math.max(1, Math.ceil(recommendedKw / panelKw));
  const installedArrayKw = round2(panelCount * panelKw);

  const roofAreaNeededSqFt = panelCount * PANEL_FOOTPRINT_SQ_FT;
  const roofUtilizationPct =
    evaluatedRoofAreaSqFt > 0
      ? round1((roofAreaNeededSqFt / evaluatedRoofAreaSqFt) * 100)
      : 0;
  const fitsOnRoof = roofAreaNeededSqFt <= evaluatedRoofAreaSqFt;
  const roofRemainingOrDeficitSqFt = evaluatedRoofAreaSqFt - roofAreaNeededSqFt;

  const maxPanelsOnRoof = Math.max(
    0,
    Math.floor(evaluatedRoofAreaSqFt / PANEL_FOOTPRINT_SQ_FT)
  );
  const maxKwOnRoof = round2(maxPanelsOnRoof * panelKw);

  const estimatedYearlyGenerationKwh = Math.round(
    installedArrayKw * peakSunHours * performanceRatio * 365
  );
  const formulaYearlyGenerationKwh = Math.round(
    recommendedKw * peakSunHours * performanceRatio * 365
  );
  const estimatedMonthlyGenerationKwh = Math.round(
    estimatedYearlyGenerationKwh / 12
  );

  const assumptions = [
    `Formula: Capacity (kW) = Daily kWh (${dailyKwh} kWh/day = ${monthlyUnitsKwh} ÷ 30) ÷ (${peakSunHours} Peak Sun Hours × ${performanceRatio} Performance Ratio) = ${recommendedKw} kW.`,
    `Panel sizing rounds up to whole ${panelWattageW} W (${panelKw.toFixed(
      2
    )} kW) Tier-1 N-Type monocrystalline panels (${panelCount} panels = ${installedArrayKw} kW array).`,
    `Roof footprint assumes ${PANEL_FOOTPRINT_SQ_FT} sq. ft. per ${panelWattageW} W panel, including ~30° south-facing tilt structure and maintenance walkway clearances.`,
    `Performance Ratio (${Math.round(
      performanceRatio * 100
    )}%) accounts for inverter efficiency, DC/AC cabling, Lahore summer cell temperature derating, and routine dust/soiling.`,
    `Solar irradiance source: ${params.irradiance.sourceLabel} (${peakSunHours} kWh/m²/day).`,
  ];

  return {
    isEstimate: true,
    estimateDisclaimer:
      "Planning estimate only — does not replace an on-site structural, shading, and electrical survey by an AEDB/NEPRA-certified installer.",
    city: params.irradiance.city,
    irradiance: params.irradiance,
    inputs: {
      monthlyUnitsKwh,
      dailyKwh,
      peakSunHours,
      performanceRatio,
      profileRoofAreaSqFt,
      evaluatedRoofAreaSqFt,
      panelWattageW,
      sqFtPerPanel: PANEL_FOOTPRINT_SQ_FT,
    },
    outputs: {
      recommendedKw,
      panelCount,
      installedArrayKw,
      roofAreaNeededSqFt,
      roofUtilizationPct,
      fitsOnRoof,
      roofRemainingOrDeficitSqFt,
      maxPanelsOnRoof,
      maxKwOnRoof,
      estimatedYearlyGenerationKwh,
      formulaYearlyGenerationKwh,
      estimatedMonthlyGenerationKwh,
    },
    assumptions,
  };
}

export interface EquipmentCostLine {
  equipmentId: string;
  category: string;
  name: string;
  unitSpec: string;
  quantityLabel: string;
  unitPricePkr: number;
  lineTotalPkr: number;
  quotationDate: string;
  sourceNote: string;
}

export interface SolarSystemOptionSummary {
  systemType: "on_grid" | "hybrid";
  title: string;
  subtitle: string;
  installedKw: number;
  inverterKw: number;
  panelCount: number;
  initialCostPkr: number;
  equipmentLines: EquipmentCostLine[];
  yearlyGenerationKwh: number;
  monthlyGenerationKwh: number;
  residualMonthlyUnits: number;
  residualMonthlyBillPkr: number;
  residualYearlyBillPkr: number;
  monthlySavingsPkr: number;
  yearlySavingsPkr: number;
  fiveYearGrossSavingsPkr: number;
  simplePaybackYears: number | null;
  hasOutageBackup: boolean;
  outageBackupNote: string;
  battery: {
    included: boolean;
    nominalCapacityKwh: number;
    usableCapacityKwh: number;
    dodPct: number;
    essentialLoadWatts: number;
    estimatedBackupHours: number;
  };
}

export interface ComparisonChartBarRow {
  metric: string;
  onGridPkr: number;
  hybridPkr: number;
}

export interface OnGridVsHybridComparisonResult {
  isEstimate: true;
  estimateDisclaimer: string;
  city: string;
  irradiance: SolarIrradianceData;
  sizing: SolarSizingResult;
  baselineBill: BillCalculationResult;
  baselineYearlyBillPkr: number;
  equipmentSourceNote: string;
  equipmentQuotationDate: string;
  onGrid: SolarSystemOptionSummary;
  hybrid: SolarSystemOptionSummary;
  costDifferencePkr: number;
  chartData: ComparisonChartBarRow[];
}

export async function listActiveEquipment(
  db: AppDatabase
): Promise<EquipmentRecord[]> {
  return db
    .select()
    .from(equipment)
    .where(eq(equipment.isActive, true));
}

function computeLineCost(
  item: EquipmentRecord,
  counts: {
    panelCount: number;
    installedKw: number;
    inverterKw: number;
    batteryKwh: number;
  }
): { totalPkr: number; quantityLabel: string } {
  switch (item.pricingUnit) {
    case "per_panel":
      return {
        totalPkr: Math.round(counts.panelCount * item.pricePkr),
        quantityLabel: `${counts.panelCount} panels`,
      };
    case "per_kw": {
      const kwBasis =
        item.category === "on_grid_inverter" ||
        item.category === "hybrid_inverter"
          ? counts.inverterKw
          : counts.installedKw;
      return {
        totalPkr: Math.round(kwBasis * item.pricePkr),
        quantityLabel: `${kwBasis} kW`,
      };
    }
    case "per_kwh":
      return {
        totalPkr: Math.round(counts.batteryKwh * item.pricePkr),
        quantityLabel: `${counts.batteryKwh} kWh`,
      };
    case "fixed":
    default:
      return {
        totalPkr: Math.round(item.pricePkr),
        quantityLabel: "1 package",
      };
  }
}

/**
 * Compares On-Grid vs Hybrid solar installations using dated prices from the `equipment`
 * database table and bill savings computed through `calculateBill(units, tariff)`.
 */
export function buildOnGridVsHybridComparison(params: {
  monthlyUnitsKwh: number;
  irradiance: SolarIrradianceData;
  performanceRatio?: number;
  profileRoofAreaSqFt: number;
  tariff: ParsedTariffSchedule;
  usedFallbackDisco?: boolean;
  equipmentRows: EquipmentRecord[];
  systemKwOverride?: number;
  batteryKwhOverride?: number;
  essentialLoadWatts?: number;
}): OnGridVsHybridComparisonResult {
  const byCategory = new Map<string, EquipmentRecord>();
  for (const row of params.equipmentRows) {
    if (!byCategory.has(row.category)) {
      byCategory.set(row.category, row);
    }
  }

  const panelEquip = byCategory.get("panel");
  const onGridInvEquip = byCategory.get("on_grid_inverter");
  const hybridInvEquip = byCategory.get("hybrid_inverter");
  const batteryEquip = byCategory.get("lithium_battery");
  const installEquip = byCategory.get("installation");
  const netMeterEquip = byCategory.get("net_metering");

  if (
    !panelEquip ||
    !onGridInvEquip ||
    !hybridInvEquip ||
    !batteryEquip ||
    !installEquip
  ) {
    throw new Error(
      "Required solar equipment categories are missing from the equipment table."
    );
  }

  const panelWattageW = Math.round((panelEquip.capacityValue || 0.55) * 1000);
  const baseSizing = calculateSolarSizing({
    monthlyUnitsKwh: params.monthlyUnitsKwh,
    irradiance: params.irradiance,
    performanceRatio: params.performanceRatio,
    profileRoofAreaSqFt: params.profileRoofAreaSqFt,
    panelWattageW,
  });

  const panelKw = panelEquip.capacityValue || 0.55;
  const targetKw = params.systemKwOverride ?? baseSizing.outputs.recommendedKw;
  const panelCount = Math.max(1, Math.ceil(targetKw / panelKw));
  const installedKw = round2(panelCount * panelKw);
  const inverterKw = Math.max(1, Math.ceil(installedKw));

  const essentialLoadWatts = params.essentialLoadWatts ?? 800;
  const moduleKwh = batteryEquip.capacityValue > 0 ? batteryEquip.capacityValue : 5;
  const defaultNominalBatteryKwh =
    installedKw <= 6
      ? moduleKwh
      : installedKw <= 12
      ? moduleKwh * 2
      : moduleKwh * 3;
  const nominalBatteryKwh = round2(
    params.batteryKwhOverride ?? defaultNominalBatteryKwh
  );
  const usableBatteryKwh = round2(
    nominalBatteryKwh * BATTERY_DOD_USABLE_RATIO
  );
  const estimatedBackupHours =
    essentialLoadWatts > 0
      ? round1((usableBatteryKwh * 1000) / essentialLoadWatts)
      : 0;

  // Baseline household bill without solar (via Tariff Engine)
  const baselineBill = calculateBill(params.monthlyUnitsKwh, params.tariff, {
    usedFallbackDisco: params.usedFallbackDisco,
  });
  const baselineYearlyBillPkr = Math.round(
    baselineBill.totalEstimatedPkr * 12
  );

  const counts = {
    panelCount,
    installedKw,
    inverterKw,
    batteryKwh: nominalBatteryKwh,
  };

  function makeEquipLine(item: EquipmentRecord): EquipmentCostLine {
    const { totalPkr, quantityLabel } = computeLineCost(item, counts);
    return {
      equipmentId: item.id,
      category: item.category,
      name: item.name,
      unitSpec: item.unitSpec,
      quantityLabel,
      unitPricePkr: item.pricePkr,
      lineTotalPkr: totalPkr,
      quotationDate: item.quotationDate,
      sourceNote: item.sourceNote,
    };
  }

  // --- 1. ON-GRID OPTION ---
  const onGridLines: EquipmentCostLine[] = [
    makeEquipLine(panelEquip),
    makeEquipLine(onGridInvEquip),
    makeEquipLine(installEquip),
    ...(netMeterEquip ? [makeEquipLine(netMeterEquip)] : []),
  ];
  const onGridInitialCostPkr = onGridLines.reduce(
    (s, l) => s + l.lineTotalPkr,
    0
  );

  const pr = baseSizing.inputs.performanceRatio;
  const psh = params.irradiance.peakSunHours;

  const onGridYearlyGenKwh = Math.round(installedKw * psh * pr * 365);
  const onGridMonthlyGenKwh = Math.round(onGridYearlyGenKwh / 12);
  const onGridResidualMonthlyUnits = Math.max(
    0,
    Math.round(params.monthlyUnitsKwh - onGridMonthlyGenKwh)
  );
  const onGridResidualBill = calculateBill(
    onGridResidualMonthlyUnits,
    params.tariff,
    { usedFallbackDisco: params.usedFallbackDisco }
  );
  const onGridResidualMonthlyPkr = Math.round(
    onGridResidualBill.totalEstimatedPkr
  );
  const onGridResidualYearlyPkr = onGridResidualMonthlyPkr * 12;
  const onGridMonthlySavingsPkr = Math.max(
    0,
    Math.round(baselineBill.totalEstimatedPkr - onGridResidualBill.totalEstimatedPkr)
  );
  const onGridYearlySavingsPkr = onGridMonthlySavingsPkr * 12;
  const onGridPaybackYears =
    onGridYearlySavingsPkr > 0
      ? round1(onGridInitialCostPkr / onGridYearlySavingsPkr)
      : null;

  // --- 2. HYBRID OPTION ---
  const hybridLines: EquipmentCostLine[] = [
    makeEquipLine(panelEquip),
    makeEquipLine(hybridInvEquip),
    makeEquipLine(batteryEquip),
    makeEquipLine(installEquip),
    ...(netMeterEquip ? [makeEquipLine(netMeterEquip)] : []),
  ];
  const hybridInitialCostPkr = hybridLines.reduce(
    (s, l) => s + l.lineTotalPkr,
    0
  );

  const hybridYearlyGenKwh = Math.round(
    installedKw * psh * (pr * HYBRID_BATTERY_LOSS_FACTOR) * 365
  );
  const hybridMonthlyGenKwh = Math.round(hybridYearlyGenKwh / 12);
  const hybridResidualMonthlyUnits = Math.max(
    0,
    Math.round(params.monthlyUnitsKwh - hybridMonthlyGenKwh)
  );
  const hybridResidualBill = calculateBill(
    hybridResidualMonthlyUnits,
    params.tariff,
    { usedFallbackDisco: params.usedFallbackDisco }
  );
  const hybridResidualMonthlyPkr = Math.round(
    hybridResidualBill.totalEstimatedPkr
  );
  const hybridResidualYearlyPkr = hybridResidualMonthlyPkr * 12;
  const hybridMonthlySavingsPkr = Math.max(
    0,
    Math.round(baselineBill.totalEstimatedPkr - hybridResidualBill.totalEstimatedPkr)
  );
  const hybridYearlySavingsPkr = hybridMonthlySavingsPkr * 12;
  const hybridPaybackYears =
    hybridYearlySavingsPkr > 0
      ? round1(hybridInitialCostPkr / hybridYearlySavingsPkr)
      : null;

  const onGridOption: SolarSystemOptionSummary = {
    systemType: "on_grid",
    title: "On-Grid (Grid-Tied) Solar",
    subtitle: "Lowest upfront cost & fastest payback via net metering",
    installedKw,
    inverterKw,
    panelCount,
    initialCostPkr: onGridInitialCostPkr,
    equipmentLines: onGridLines,
    yearlyGenerationKwh: onGridYearlyGenKwh,
    monthlyGenerationKwh: onGridMonthlyGenKwh,
    residualMonthlyUnits: onGridResidualMonthlyUnits,
    residualMonthlyBillPkr: onGridResidualMonthlyPkr,
    residualYearlyBillPkr: onGridResidualYearlyPkr,
    monthlySavingsPkr: onGridMonthlySavingsPkr,
    yearlySavingsPkr: onGridYearlySavingsPkr,
    fiveYearGrossSavingsPkr: onGridYearlySavingsPkr * 5,
    simplePaybackYears: onGridPaybackYears,
    hasOutageBackup: false,
    outageBackupNote:
      "No backup during a grid outage — anti-islanding safety shuts the inverter off whenever DISCO grid power fails.",
    battery: {
      included: false,
      nominalCapacityKwh: 0,
      usableCapacityKwh: 0,
      dodPct: 0,
      essentialLoadWatts,
      estimatedBackupHours: 0,
    },
  };

  const hybridOption: SolarSystemOptionSummary = {
    systemType: "hybrid",
    title: "Hybrid Solar + LiFePO4 Battery",
    subtitle: "Bill savings plus seamless battery backup during load-shedding",
    installedKw,
    inverterKw,
    panelCount,
    initialCostPkr: hybridInitialCostPkr,
    equipmentLines: hybridLines,
    yearlyGenerationKwh: hybridYearlyGenKwh,
    monthlyGenerationKwh: hybridMonthlyGenKwh,
    residualMonthlyUnits: hybridResidualMonthlyUnits,
    residualMonthlyBillPkr: hybridResidualMonthlyPkr,
    residualYearlyBillPkr: hybridResidualYearlyPkr,
    monthlySavingsPkr: hybridMonthlySavingsPkr,
    yearlySavingsPkr: hybridYearlySavingsPkr,
    fiveYearGrossSavingsPkr: hybridYearlySavingsPkr * 5,
    simplePaybackYears: hybridPaybackYears,
    hasOutageBackup: true,
    outageBackupNote: `Provides ~${estimatedBackupHours} hours of automatic outage backup at ${essentialLoadWatts.toLocaleString()} W essential load (${usableBatteryKwh} kWh usable LiFePO4 storage).`,
    battery: {
      included: true,
      nominalCapacityKwh: nominalBatteryKwh,
      usableCapacityKwh: usableBatteryKwh,
      dodPct: Math.round(BATTERY_DOD_USABLE_RATIO * 100),
      essentialLoadWatts,
      estimatedBackupHours,
    },
  };

  const chartData: ComparisonChartBarRow[] = [
    {
      metric: "Initial Cost",
      onGridPkr: onGridInitialCostPkr,
      hybridPkr: hybridInitialCostPkr,
    },
    {
      metric: "Yearly Savings",
      onGridPkr: onGridYearlySavingsPkr,
      hybridPkr: hybridYearlySavingsPkr,
    },
    {
      metric: "5-Yr Savings",
      onGridPkr: onGridOption.fiveYearGrossSavingsPkr,
      hybridPkr: hybridOption.fiveYearGrossSavingsPkr,
    },
    {
      metric: "Residual Bill/Yr",
      onGridPkr: onGridResidualYearlyPkr,
      hybridPkr: hybridResidualYearlyPkr,
    },
  ];

  return {
    isEstimate: true,
    estimateDisclaimer:
      "Planning estimate only — based on database equipment prices and tariff schedules; obtain 3 written installer quotations and a roof survey before purchasing.",
    city: params.irradiance.city,
    irradiance: params.irradiance,
    sizing: baseSizing,
    baselineBill,
    baselineYearlyBillPkr,
    equipmentSourceNote: panelEquip.sourceNote,
    equipmentQuotationDate: panelEquip.quotationDate,
    onGrid: onGridOption,
    hybrid: hybridOption,
    costDifferencePkr: hybridInitialCostPkr - onGridInitialCostPkr,
    chartData,
  };
}

/**
 * Saves or deduplicates a user's solar sizing / comparison snapshot in `solar_estimates`.
 * Strictly isolated to `userId`.
 */
export async function saveSolarEstimateForUser(
  db: AppDatabase,
  params: {
    userId: string;
    city: string;
    monthlyUnitsKwh: number;
    peakSunHours: number;
    solarDataSource: string;
    performanceRatio: number;
    recommendedKw: number;
    panelCount: number;
    yearlyGenerationKwh: number;
    comparisonSummary?: Record<string, unknown> | null;
  }
): Promise<string> {
  const recent = await db
    .select()
    .from(solarEstimates)
    .where(eq(solarEstimates.userId, params.userId))
    .orderBy(desc(solarEstimates.createdAt))
    .limit(1);

  const latest = recent[0];
  const nextComparisonJson = params.comparisonSummary
    ? JSON.stringify(params.comparisonSummary)
    : null;

  if (
    latest &&
    latest.city === params.city &&
    Math.round(latest.monthlyUnitsKwh) === Math.round(params.monthlyUnitsKwh) &&
    latest.recommendedKw === params.recommendedKw &&
    latest.panelCount === params.panelCount &&
    latest.performanceRatio === params.performanceRatio
  ) {
    if (nextComparisonJson && latest.comparisonJson !== nextComparisonJson) {
      await db
        .update(solarEstimates)
        .set({ comparisonJson: nextComparisonJson })
        .where(eq(solarEstimates.id, latest.id));
    }
    return latest.id;
  }

  const id = crypto.randomUUID();
  await db.insert(solarEstimates).values({
    id,
    userId: params.userId,
    city: params.city,
    monthlyUnitsKwh: params.monthlyUnitsKwh,
    peakSunHours: params.peakSunHours,
    solarDataSource: params.solarDataSource,
    performanceRatio: params.performanceRatio,
    recommendedKw: params.recommendedKw,
    panelCount: params.panelCount,
    yearlyGenerationKwh: params.yearlyGenerationKwh,
    comparisonJson: nextComparisonJson,
    createdAt: new Date(),
  });
  return id;
}
