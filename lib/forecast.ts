import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./db/schema";
import { predictions, type BillRecord } from "./db/schema";
import {
  calculateBill,
  type BillCalculationResult,
  type ParsedTariffSchedule,
} from "./tariff-engine";
import { formatBillingMonth, formatBillingMonthShort } from "./format";

type AppDatabase =
  | NeonHttpDatabase<typeof schema>
  | PgliteDatabase<typeof schema>;

export const MIN_BILLS_FOR_FORECAST = 3;
export const PROTECTED_SLAB_THRESHOLD_UNITS = 200;

/**
 * Normalized monthly residential electricity seasonal profile for Lahore / Punjab
 * (mean across 12 months = 1.00). Captures winter base load, spring fan transition,
 * summer AC peak (May–Aug), and mild autumn trough.
 */
const PAKISTAN_MONTHLY_SEASONAL_INDEX: Record<number, number> = {
  1: 0.72, // Jan — winter geyser / occasional heater
  2: 0.68, // Feb — mild late winter
  3: 0.82, // Mar — fans begin
  4: 0.98, // Apr — early cooling transition
  5: 1.28, // May — early summer ACs
  6: 1.44, // Jun — peak pre-monsoon heat
  7: 1.48, // Jul — peak humid summer
  8: 1.38, // Aug — monsoon humidity + ACs
  9: 1.14, // Sep — late summer
  10: 0.84, // Oct — autumn fan usage
  11: 0.64, // Nov — mild weather trough
  12: 0.74, // Dec — winter geyser / heater
};

export interface ForecastAlertInfo {
  crosses200ProtectedThreshold: boolean;
  crossesUserAlertLimit: boolean;
  userAlertLimitKwh: number;
  protectedThresholdKwh: number;
  hasAnyAlert: boolean;
  messages: string[];
}

export interface HistoryForecastChartPoint {
  key: string;
  billingMonth: string;
  monthLabel: string;
  monthShort: string;
  kind: "history" | "forecast";
  actualUnits: number | null;
  forecastUnits: number | null;
  displayUnits: number;
  amountPkr: number;
}

export interface ForecastUnavailableResult {
  available: false;
  isEstimate: true;
  requiredBills: number;
  currentBillsCount: number;
  remainingBillsNeeded: number;
  message: string;
  historyForecastChart: HistoryForecastChartPoint[];
}

export interface ForecastAvailableResult {
  available: true;
  isEstimate: true;
  method: "moving_average_3m_seasonal";
  methodLabel: string;
  basedOnBillsCount: number;
  windowMonths: string[];
  forecastMonth: string;
  forecastMonthLabel: string;
  forecastMonthShort: string;
  movingAverageUnits: number;
  seasonalMultiplier: number;
  seasonalAdjustmentPct: number;
  predictedUnits: number;
  estimatedBill: BillCalculationResult;
  alerts: ForecastAlertInfo;
  historyForecastChart: HistoryForecastChartPoint[];
}

export type ConsumptionForecastResult =
  | ForecastUnavailableResult
  | ForecastAvailableResult;

function getMonthNumber(yyyyMm: string): number {
  const parts = yyyyMm.split("-");
  const m = Number(parts[1]);
  if (Number.isNaN(m) || m < 1 || m > 12) return 1;
  return m;
}

export function getNextBillingMonth(yyyyMm: string): string {
  const [yStr, mStr] = yyyyMm.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  if (Number.isNaN(year) || Number.isNaN(month) || month < 1 || month > 12) {
    const now = new Date();
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
  }

  if (month === 12) {
    return `${year + 1}-01`;
  }
  return `${year}-${String(month + 1).padStart(2, "0")}`;
}

function getSeasonalIndexForMonth(
  monthNum: number,
  sortedUserBills: BillRecord[]
): number {
  const baselineIndex = PAKISTAN_MONTHLY_SEASONAL_INDEX[monthNum] ?? 1.0;

  // If the user has >= 6 bills and at least one bill from this exact calendar month,
  // gently blend their empirical seasonal ratio (30%) with the regional profile (70%).
  if (sortedUserBills.length >= 6) {
    const overallMean =
      sortedUserBills.reduce((acc, b) => acc + b.unitsConsumed, 0) /
      sortedUserBills.length;
    const sameMonthBills = sortedUserBills.filter(
      (b) => getMonthNumber(b.billingMonth) === monthNum
    );
    if (overallMean > 0 && sameMonthBills.length > 0) {
      const sameMonthMean =
        sameMonthBills.reduce((acc, b) => acc + b.unitsConsumed, 0) /
        sameMonthBills.length;
      const empiricalRatio = sameMonthMean / overallMean;
      return baselineIndex * 0.7 + empiricalRatio * 0.3;
    }
  }

  return baselineIndex;
}

/**
 * Generates next month's kWh consumption forecast and estimated PKR bill
 * from the user's saved bills using a 3-month moving average + seasonal adjustment.
 * Requires at least 3 saved bills.
 */
export function buildUserConsumptionForecast(params: {
  userBills: BillRecord[];
  tariff: ParsedTariffSchedule;
  usedFallbackDisco?: boolean;
  highUsageAlertKwh: number;
  tariffCategory: string;
}): ConsumptionForecastResult {
  const sorted = [...params.userBills].sort((a, b) =>
    a.billingMonth.localeCompare(b.billingMonth)
  );

  const historyPoints: HistoryForecastChartPoint[] = sorted
    .slice(-11)
    .map((b) => ({
      key: b.id,
      billingMonth: b.billingMonth,
      monthLabel: formatBillingMonth(b.billingMonth),
      monthShort: formatBillingMonthShort(b.billingMonth),
      kind: "history" as const,
      actualUnits: b.unitsConsumed,
      forecastUnits: null,
      displayUnits: b.unitsConsumed,
      amountPkr: Math.round(b.totalAmountPkr),
    }));

  if (sorted.length < MIN_BILLS_FOR_FORECAST) {
    const remaining = MIN_BILLS_FOR_FORECAST - sorted.length;
    return {
      available: false,
      isEstimate: true,
      requiredBills: MIN_BILLS_FOR_FORECAST,
      currentBillsCount: sorted.length,
      remainingBillsNeeded: remaining,
      message:
        sorted.length === 0
          ? "Save at least 3 monthly electricity bills to unlock your next-month units forecast and estimated bill."
          : `You have ${sorted.length} saved bill${
              sorted.length === 1 ? "" : "s"
            }. Add ${remaining} more monthly bill${
              remaining === 1 ? "" : "s"
            } (at least 3 total) to generate a moving-average + seasonal forecast.`,
      historyForecastChart: historyPoints,
    };
  }

  const trailingWindow = sorted.slice(-3);
  const windowMonths = trailingWindow.map((b) => b.billingMonth);

  const movingAverageRaw =
    trailingWindow.reduce((sum, b) => sum + b.unitsConsumed, 0) /
    trailingWindow.length;
  const movingAverageUnits = Math.round(movingAverageRaw * 10) / 10;

  const latestMonth = sorted[sorted.length - 1].billingMonth;
  const forecastMonth = getNextBillingMonth(latestMonth);
  const targetMonthNum = getMonthNumber(forecastMonth);

  const trailingSeasonalAvg =
    trailingWindow.reduce(
      (sum, b) =>
        sum + getSeasonalIndexForMonth(getMonthNumber(b.billingMonth), sorted),
      0
    ) / trailingWindow.length;

  const targetSeasonalIndex = getSeasonalIndexForMonth(targetMonthNum, sorted);

  const rawMultiplier =
    trailingSeasonalAvg > 0 ? targetSeasonalIndex / trailingSeasonalAvg : 1;
  // Clamp multiplier to prevent extreme swings on sparse histories
  const seasonalMultiplier =
    Math.round(Math.min(1.55, Math.max(0.65, rawMultiplier)) * 1000) / 1000;
  const seasonalAdjustmentPct =
    Math.round((seasonalMultiplier - 1) * 1000) / 10;

  const predictedUnits = Math.max(
    0,
    Math.round(movingAverageRaw * seasonalMultiplier)
  );

  const estimatedBill = calculateBill(predictedUnits, params.tariff, {
    usedFallbackDisco: params.usedFallbackDisco,
  });

  const crosses200ProtectedThreshold =
    predictedUnits > PROTECTED_SLAB_THRESHOLD_UNITS;
  const crossesUserAlertLimit = predictedUnits > params.highUsageAlertKwh;

  const alertMessages: string[] = [];
  if (crosses200ProtectedThreshold) {
    alertMessages.push(
      params.tariffCategory === "A-1a_protected"
        ? `Forecast (${predictedUnits} kWh) crosses the 200-unit Protected A-1a threshold — crossing 200 units can move your connection into higher Unprotected slab rates.`
        : `Forecast (${predictedUnits} kWh) exceeds the 200-unit domestic protected threshold, billing marginal units in higher progressive slabs.`
    );
  }
  if (crossesUserAlertLimit) {
    alertMessages.push(
      `Forecast (${predictedUnits} kWh) exceeds your personal high-consumption alert limit of ${params.highUsageAlertKwh} kWh.`
    );
  }

  const forecastMonthLabel = formatBillingMonth(forecastMonth);
  const forecastMonthShort = `${formatBillingMonthShort(forecastMonth)} (Est.)`;

  const historyForecastChart: HistoryForecastChartPoint[] = [
    ...historyPoints,
    {
      key: `forecast-${forecastMonth}`,
      billingMonth: forecastMonth,
      monthLabel: `${forecastMonthLabel} (Forecast Estimate)`,
      monthShort: forecastMonthShort,
      kind: "forecast",
      actualUnits: null,
      forecastUnits: predictedUnits,
      displayUnits: predictedUnits,
      amountPkr: Math.round(estimatedBill.totalEstimatedPkr),
    },
  ];

  return {
    available: true,
    isEstimate: true,
    method: "moving_average_3m_seasonal",
    methodLabel: "3-Month Moving Average + Seasonal Adjustment",
    basedOnBillsCount: sorted.length,
    windowMonths,
    forecastMonth,
    forecastMonthLabel,
    forecastMonthShort,
    movingAverageUnits,
    seasonalMultiplier,
    seasonalAdjustmentPct,
    predictedUnits,
    estimatedBill,
    alerts: {
      crosses200ProtectedThreshold,
      crossesUserAlertLimit,
      userAlertLimitKwh: params.highUsageAlertKwh,
      protectedThresholdKwh: PROTECTED_SLAB_THRESHOLD_UNITS,
      hasAnyAlert: crosses200ProtectedThreshold || crossesUserAlertLimit,
      messages: alertMessages,
    },
    historyForecastChart,
  };
}

/**
 * Persists a per-user forecast snapshot to `predictions` only when the user's
 * predicted units or estimated bill for `forecastMonth` is new or has changed.
 */
export async function syncUserPredictionSnapshot(
  db: AppDatabase,
  userId: string,
  forecast: ForecastAvailableResult
): Promise<void> {
  const existing = await db
    .select()
    .from(predictions)
    .where(
      and(
        eq(predictions.userId, userId),
        eq(predictions.forecastMonth, forecast.forecastMonth)
      )
    )
    .orderBy(desc(predictions.createdAt))
    .limit(1);

  const latest = existing[0];
  if (
    latest &&
    latest.predictedUnits === forecast.predictedUnits &&
    Math.round(latest.estimatedAmountPkr) ===
      Math.round(forecast.estimatedBill.totalEstimatedPkr)
  ) {
    return;
  }

  await db.insert(predictions).values({
    id: crypto.randomUUID(),
    userId,
    forecastMonth: forecast.forecastMonth,
    predictedUnits: forecast.predictedUnits,
    estimatedAmountPkr: forecast.estimatedBill.totalEstimatedPkr,
    method: forecast.method,
    metadataJson: JSON.stringify({
      basedOnBillsCount: forecast.basedOnBillsCount,
      windowMonths: forecast.windowMonths,
      movingAverageUnits: forecast.movingAverageUnits,
      seasonalMultiplier: forecast.seasonalMultiplier,
      tariffId: forecast.estimatedBill.tariff.id,
      alerts: forecast.alerts,
    }),
    createdAt: new Date(),
  });
}
