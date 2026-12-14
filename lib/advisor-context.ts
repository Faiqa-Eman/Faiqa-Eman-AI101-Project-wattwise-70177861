import { asc, eq } from "drizzle-orm";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./db/schema";
import {
  bills,
  type HouseholdProfileRecord,
} from "./db/schema";
import { calculateBill, resolveActiveTariff } from "./tariff-engine";
import { buildUserConsumptionForecast } from "./forecast";
import {
  buildOnGridVsHybridComparison,
  calculateSolarSizing,
  DEFAULT_PERFORMANCE_RATIO,
  fetchSolarIrradianceForCity,
  listActiveEquipment,
} from "./solar";

type AppDatabase =
  | NeonHttpDatabase<typeof schema>
  | PgliteDatabase<typeof schema>;

export interface VerifiedAdvisorContext {
  householdProfile: {
    city: string;
    disco: string;
    tariffCategory: string;
    propertySizeLabel: string;
    roofAreaSqFt: number;
    occupants: number;
    acCount: number;
    highUsageAlertKwh: number;
  };
  billsSummary: {
    totalBillsCount: number;
    averageMonthlyUnitsKwh: number;
    averageMonthlyAmountPkr: number;
    latestBill: {
      billingMonth: string;
      unitsConsumedKwh: number;
      totalAmountPkr: number;
      crosses200ProtectedCap: boolean;
      crossesUserAlertLimit: boolean;
    } | null;
    recentSixBills: Array<{
      billingMonth: string;
      unitsConsumedKwh: number;
      totalAmountPkr: number;
    }>;
  };
  tariffEstimateForBaselineUnits: {
    evaluatedUnitsKwh: number;
    tariffScheduleName: string;
    energyChargesPkr: number;
    fixedChargesPkr: number;
    taxPercentage: number;
    taxAmountPkr: number;
    tvFeePkr: number;
    totalEstimatedPkr: number;
    effectiveRatePerKwh: number;
    highestActiveSlabLabel: string | null;
    highestActiveRatePerKwh: number;
    sourceNote: string;
  } | null;
  nextMonthForecast:
    | {
        available: true;
        forecastMonth: string;
        method: string;
        movingAverageUnitsKwh: number;
        seasonalAdjustmentPct: number;
        predictedUnitsKwh: number;
        estimatedBillPkr: number;
        crosses200ProtectedThreshold: boolean;
        crossesUserAlertLimit: boolean;
      }
    | {
        available: false;
        requiredBills: number;
        currentBillsCount: number;
        note: string;
      };
  solarSizingEstimate: {
    monthlyUnitsBasisKwh: number;
    dailyKwh: number;
    peakSunHours: number;
    solarDataSource: string;
    performanceRatio: number;
    recommendedKw: number;
    installedArrayKw: number;
    panelCount550W: number;
    roofAreaNeededSqFt: number;
    userRoofAreaSqFt: number;
    fitsOnRoof: boolean;
    estimatedYearlyGenerationKwh: number;
  };
  onGridVsHybridComparison: {
    equipmentQuotationDate: string;
    equipmentSourceNote: string;
    onGrid: {
      installedKw: number;
      initialCostPkr: number;
      yearlyGenerationKwh: number;
      yearlySavingsPkr: number;
      residualMonthlyBillPkr: number;
      simplePaybackYears: number | null;
      hasOutageBackup: false;
    };
    hybrid: {
      installedKw: number;
      initialCostPkr: number;
      yearlyGenerationKwh: number;
      yearlySavingsPkr: number;
      residualMonthlyBillPkr: number;
      simplePaybackYears: number | null;
      hasOutageBackup: true;
      batteryNominalKwh: number;
      batteryUsableKwh: number;
      essentialLoadWatts: number;
      estimatedBackupHours: number;
    };
  } | null;
}

/**
 * Collects ONLY verified, deterministic backend calculations for the logged-in user
 * so Gemini explains real numbers and never invents or recalculates values.
 */
export async function collectVerifiedAdvisorContext(
  db: AppDatabase,
  userId: string,
  profile: HouseholdProfileRecord
): Promise<VerifiedAdvisorContext> {
  const [userBills, resolvedTariff, equipmentRows, irradiance] =
    await Promise.all([
      db
        .select()
        .from(bills)
        .where(eq(bills.userId, userId))
        .orderBy(asc(bills.billingMonth)),
      resolveActiveTariff(db, {
        disco: profile.disco,
        consumerCategory: profile.tariffCategory,
      }),
      listActiveEquipment(db),
      fetchSolarIrradianceForCity(profile.city),
    ]);

  const totalBillsCount = userBills.length;
  const averageMonthlyUnitsKwh =
    totalBillsCount > 0
      ? Math.round(
          userBills.reduce((s, b) => s + b.unitsConsumed, 0) / totalBillsCount
        )
      : 0;
  const averageMonthlyAmountPkr =
    totalBillsCount > 0
      ? Math.round(
          userBills.reduce((s, b) => s + b.totalAmountPkr, 0) / totalBillsCount
        )
      : 0;

  const latestRaw =
    totalBillsCount > 0 ? userBills[totalBillsCount - 1] : null;

  const recentSixBills = userBills.slice(-6).map((b) => ({
    billingMonth: b.billingMonth,
    unitsConsumedKwh: b.unitsConsumed,
    totalAmountPkr: Math.round(b.totalAmountPkr),
  }));

  const baselineUnitsForTariff =
    latestRaw?.unitsConsumed ??
    (averageMonthlyUnitsKwh > 0 ? averageMonthlyUnitsKwh : 230);

  const tariffCalc = resolvedTariff
    ? calculateBill(baselineUnitsForTariff, resolvedTariff.schedule, {
        usedFallbackDisco: resolvedTariff.usedFallbackDisco,
      })
    : null;

  const rawForecast = resolvedTariff
    ? buildUserConsumptionForecast({
        userBills,
        tariff: resolvedTariff.schedule,
        usedFallbackDisco: resolvedTariff.usedFallbackDisco,
        highUsageAlertKwh: profile.highUsageAlertKwh,
        tariffCategory: profile.tariffCategory,
      })
    : null;

  const nextMonthForecast: VerifiedAdvisorContext["nextMonthForecast"] =
    rawForecast && rawForecast.available
      ? {
          available: true,
          forecastMonth: rawForecast.forecastMonth,
          method: rawForecast.methodLabel,
          movingAverageUnitsKwh: rawForecast.movingAverageUnits,
          seasonalAdjustmentPct: rawForecast.seasonalAdjustmentPct,
          predictedUnitsKwh: rawForecast.predictedUnits,
          estimatedBillPkr: Math.round(
            rawForecast.estimatedBill.totalEstimatedPkr
          ),
          crosses200ProtectedThreshold:
            rawForecast.alerts.crosses200ProtectedThreshold,
          crossesUserAlertLimit: rawForecast.alerts.crossesUserAlertLimit,
        }
      : {
          available: false,
          requiredBills: 3,
          currentBillsCount: totalBillsCount,
          note: "At least 3 saved monthly bills are needed to compute a moving-average + seasonal forecast.",
        };

  const solarUnitsBasis =
    averageMonthlyUnitsKwh > 0 ? averageMonthlyUnitsKwh : 300;

  const solarSizing = calculateSolarSizing({
    monthlyUnitsKwh: solarUnitsBasis,
    irradiance,
    performanceRatio: DEFAULT_PERFORMANCE_RATIO,
    profileRoofAreaSqFt: profile.roofAreaSqFt,
  });

  let onGridVsHybridComparison: VerifiedAdvisorContext["onGridVsHybridComparison"] =
    null;

  if (resolvedTariff && equipmentRows.length >= 5) {
    try {
      const cmp = buildOnGridVsHybridComparison({
        monthlyUnitsKwh: solarUnitsBasis,
        irradiance,
        performanceRatio: DEFAULT_PERFORMANCE_RATIO,
        profileRoofAreaSqFt: profile.roofAreaSqFt,
        tariff: resolvedTariff.schedule,
        usedFallbackDisco: resolvedTariff.usedFallbackDisco,
        equipmentRows,
        essentialLoadWatts: 800,
      });

      onGridVsHybridComparison = {
        equipmentQuotationDate: cmp.equipmentQuotationDate,
        equipmentSourceNote: cmp.equipmentSourceNote,
        onGrid: {
          installedKw: cmp.onGrid.installedKw,
          initialCostPkr: cmp.onGrid.initialCostPkr,
          yearlyGenerationKwh: cmp.onGrid.yearlyGenerationKwh,
          yearlySavingsPkr: cmp.onGrid.yearlySavingsPkr,
          residualMonthlyBillPkr: cmp.onGrid.residualMonthlyBillPkr,
          simplePaybackYears: cmp.onGrid.simplePaybackYears,
          hasOutageBackup: false,
        },
        hybrid: {
          installedKw: cmp.hybrid.installedKw,
          initialCostPkr: cmp.hybrid.initialCostPkr,
          yearlyGenerationKwh: cmp.hybrid.yearlyGenerationKwh,
          yearlySavingsPkr: cmp.hybrid.yearlySavingsPkr,
          residualMonthlyBillPkr: cmp.hybrid.residualMonthlyBillPkr,
          simplePaybackYears: cmp.hybrid.simplePaybackYears,
          hasOutageBackup: true,
          batteryNominalKwh: cmp.hybrid.battery.nominalCapacityKwh,
          batteryUsableKwh: cmp.hybrid.battery.usableCapacityKwh,
          essentialLoadWatts: cmp.hybrid.battery.essentialLoadWatts,
          estimatedBackupHours: cmp.hybrid.battery.estimatedBackupHours,
        },
      };
    } catch (err) {
      console.warn("[lib/advisor-context] Comparison build warning:", err);
    }
  }

  return {
    householdProfile: {
      city: profile.city,
      disco: profile.disco,
      tariffCategory: profile.tariffCategory,
      propertySizeLabel: profile.propertySizeLabel,
      roofAreaSqFt: profile.roofAreaSqFt,
      occupants: profile.occupants,
      acCount: profile.acCount,
      highUsageAlertKwh: profile.highUsageAlertKwh,
    },
    billsSummary: {
      totalBillsCount,
      averageMonthlyUnitsKwh,
      averageMonthlyAmountPkr,
      latestBill: latestRaw
        ? {
            billingMonth: latestRaw.billingMonth,
            unitsConsumedKwh: latestRaw.unitsConsumed,
            totalAmountPkr: Math.round(latestRaw.totalAmountPkr),
            crosses200ProtectedCap: latestRaw.unitsConsumed > 200,
            crossesUserAlertLimit:
              latestRaw.unitsConsumed > profile.highUsageAlertKwh,
          }
        : null,
      recentSixBills,
    },
    tariffEstimateForBaselineUnits: tariffCalc
      ? {
          evaluatedUnitsKwh: tariffCalc.units,
          tariffScheduleName: tariffCalc.tariff.displayName,
          energyChargesPkr: Math.round(tariffCalc.energyChargesPkr),
          fixedChargesPkr: Math.round(tariffCalc.fixedChargesPkr),
          taxPercentage: tariffCalc.taxPercentage,
          taxAmountPkr: Math.round(tariffCalc.taxAmountPkr),
          tvFeePkr: Math.round(tariffCalc.tvFeePkr),
          totalEstimatedPkr: Math.round(tariffCalc.totalEstimatedPkr),
          effectiveRatePerKwh: tariffCalc.effectiveRatePerKwh,
          highestActiveSlabLabel: tariffCalc.highestActiveSlabLabel,
          highestActiveRatePerKwh: tariffCalc.highestActiveRatePerKwh,
          sourceNote: tariffCalc.tariff.sourceNote,
        }
      : null,
    nextMonthForecast,
    solarSizingEstimate: {
      monthlyUnitsBasisKwh: solarSizing.inputs.monthlyUnitsKwh,
      dailyKwh: solarSizing.inputs.dailyKwh,
      peakSunHours: solarSizing.inputs.peakSunHours,
      solarDataSource: solarSizing.irradiance.sourceLabel,
      performanceRatio: solarSizing.inputs.performanceRatio,
      recommendedKw: solarSizing.outputs.recommendedKw,
      installedArrayKw: solarSizing.outputs.installedArrayKw,
      panelCount550W: solarSizing.outputs.panelCount,
      roofAreaNeededSqFt: solarSizing.outputs.roofAreaNeededSqFt,
      userRoofAreaSqFt: solarSizing.inputs.profileRoofAreaSqFt,
      fitsOnRoof: solarSizing.outputs.fitsOnRoof,
      estimatedYearlyGenerationKwh:
        solarSizing.outputs.estimatedYearlyGenerationKwh,
    },
    onGridVsHybridComparison,
  };
}
