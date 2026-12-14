import { NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { getCurrentAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { bills, solarEstimates } from "@/lib/db/schema";
import {
  buildOnGridVsHybridComparison,
  DEFAULT_PERFORMANCE_RATIO,
  fetchSolarIrradianceForCity,
  listActiveEquipment,
  saveSolarEstimateForUser,
} from "@/lib/solar";
import { listActiveTariffs, resolveActiveTariff } from "@/lib/tariff-engine";
import { formatZodError, solarCompareInputSchema } from "@/lib/validators";

export async function GET() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to compare On-Grid vs. Hybrid solar options." },
        { status: 401 }
      );
    }

    const db = await getDb();

    const [userBills, equipmentRows, tariffs, resolvedTariff, irradiance] =
      await Promise.all([
        db
          .select({ unitsConsumed: bills.unitsConsumed })
          .from(bills)
          .where(eq(bills.userId, auth.user.id))
          .orderBy(asc(bills.billingMonth)),
        listActiveEquipment(db),
        listActiveTariffs(db),
        resolveActiveTariff(db, {
          disco: auth.profile.disco,
          consumerCategory: auth.profile.tariffCategory,
        }),
        fetchSolarIrradianceForCity(auth.profile.city),
      ]);

    const billsCount = userBills.length;
    const averageMonthlyUnits =
      billsCount > 0
        ? Math.round(
            userBills.reduce((s, b) => s + b.unitsConsumed, 0) / billsCount
          )
        : null;

    if (equipmentRows.length === 0 || !resolvedTariff) {
      const recentEstimates = await db
        .select()
        .from(solarEstimates)
        .where(eq(solarEstimates.userId, auth.user.id))
        .orderBy(desc(solarEstimates.createdAt))
        .limit(5);

      return NextResponse.json(
        {
          billsCount,
          averageMonthlyUnits,
          equipmentCount: equipmentRows.length,
          tariffs,
          defaultTariffId: resolvedTariff?.schedule.id ?? null,
          profileContext: {
            city: auth.profile.city,
            disco: auth.profile.disco,
            tariffCategory: auth.profile.tariffCategory,
            roofAreaSqFt: auth.profile.roofAreaSqFt,
          },
          initialComparison: null,
          recentEstimates,
        },
        { status: 200 }
      );
    }

    const defaultUnits =
      averageMonthlyUnits && averageMonthlyUnits > 0
        ? averageMonthlyUnits
        : 345;

    const initialComparison = buildOnGridVsHybridComparison({
      monthlyUnitsKwh: defaultUnits,
      irradiance,
      performanceRatio: DEFAULT_PERFORMANCE_RATIO,
      profileRoofAreaSqFt: auth.profile.roofAreaSqFt,
      tariff: resolvedTariff.schedule,
      usedFallbackDisco: resolvedTariff.usedFallbackDisco,
      equipmentRows,
      essentialLoadWatts: 800,
    });

    await saveSolarEstimateForUser(db, {
      userId: auth.user.id,
      city: irradiance.city,
      monthlyUnitsKwh: defaultUnits,
      peakSunHours: irradiance.peakSunHours,
      solarDataSource: irradiance.source,
      performanceRatio: DEFAULT_PERFORMANCE_RATIO,
      recommendedKw: initialComparison.onGrid.installedKw,
      panelCount: initialComparison.onGrid.panelCount,
      yearlyGenerationKwh: initialComparison.onGrid.yearlyGenerationKwh,
      comparisonSummary: {
        onGridCostPkr: initialComparison.onGrid.initialCostPkr,
        onGridPaybackYrs: initialComparison.onGrid.simplePaybackYears,
        hybridCostPkr: initialComparison.hybrid.initialCostPkr,
        hybridPaybackYrs: initialComparison.hybrid.simplePaybackYears,
        batteryKwh: initialComparison.hybrid.battery.nominalCapacityKwh,
        backupHours: initialComparison.hybrid.battery.estimatedBackupHours,
      },
    }).catch((err) =>
      console.warn("[GET /api/solar/compare] Snapshot save warning:", err)
    );

    const recentEstimates = await db
      .select()
      .from(solarEstimates)
      .where(eq(solarEstimates.userId, auth.user.id))
      .orderBy(desc(solarEstimates.createdAt))
      .limit(5);

    return NextResponse.json(
      {
        billsCount,
        averageMonthlyUnits,
        equipmentCount: equipmentRows.length,
        tariffs,
        defaultTariffId: resolvedTariff.schedule.id,
        profileContext: {
          city: auth.profile.city,
          disco: auth.profile.disco,
          tariffCategory: auth.profile.tariffCategory,
          roofAreaSqFt: auth.profile.roofAreaSqFt,
        },
        initialComparison,
        recentEstimates,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[GET /api/solar/compare] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to load On-Grid vs. Hybrid solar comparison." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to compare solar system options." },
        { status: 401 }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request payload." },
        { status: 400 }
      );
    }

    const validated = solarCompareInputSchema.safeParse(body);
    if (!validated.success) {
      return NextResponse.json(
        { error: formatZodError(validated.error) },
        { status: 400 }
      );
    }

    const {
      monthlyUnitsKwh,
      performanceRatio,
      systemKwOverride,
      batteryKwhOverride,
      essentialLoadWatts,
      city,
      tariffId,
      saveEstimate,
    } = validated.data;

    const db = await getDb();

    const [equipmentRows, resolvedTariff, irradiance] = await Promise.all([
      listActiveEquipment(db),
      resolveActiveTariff(db, {
        tariffId,
        disco: auth.profile.disco,
        consumerCategory: auth.profile.tariffCategory,
      }),
      fetchSolarIrradianceForCity(city || auth.profile.city),
    ]);

    if (equipmentRows.length === 0) {
      return NextResponse.json(
        { error: "No active solar equipment prices found in the database." },
        { status: 404 }
      );
    }

    if (!resolvedTariff) {
      return NextResponse.json(
        { error: "No active tariff schedule found in the database." },
        { status: 404 }
      );
    }

    const comparison = buildOnGridVsHybridComparison({
      monthlyUnitsKwh,
      irradiance,
      performanceRatio,
      profileRoofAreaSqFt: auth.profile.roofAreaSqFt,
      tariff: resolvedTariff.schedule,
      usedFallbackDisco: resolvedTariff.usedFallbackDisco,
      equipmentRows,
      systemKwOverride,
      batteryKwhOverride,
      essentialLoadWatts,
    });

    let savedEstimateId: string | null = null;
    if (saveEstimate) {
      savedEstimateId = await saveSolarEstimateForUser(db, {
        userId: auth.user.id,
        city: irradiance.city,
        monthlyUnitsKwh,
        peakSunHours: irradiance.peakSunHours,
        solarDataSource: irradiance.source,
        performanceRatio,
        recommendedKw: comparison.onGrid.installedKw,
        panelCount: comparison.onGrid.panelCount,
        yearlyGenerationKwh: comparison.onGrid.yearlyGenerationKwh,
        comparisonSummary: {
          onGridCostPkr: comparison.onGrid.initialCostPkr,
          onGridPaybackYrs: comparison.onGrid.simplePaybackYears,
          hybridCostPkr: comparison.hybrid.initialCostPkr,
          hybridPaybackYrs: comparison.hybrid.simplePaybackYears,
          batteryKwh: comparison.hybrid.battery.nominalCapacityKwh,
          backupHours: comparison.hybrid.battery.estimatedBackupHours,
        },
      });
    }

    const recentEstimates = await db
      .select()
      .from(solarEstimates)
      .where(eq(solarEstimates.userId, auth.user.id))
      .orderBy(desc(solarEstimates.createdAt))
      .limit(5);

    return NextResponse.json(
      {
        comparison,
        savedEstimateId,
        recentEstimates,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[POST /api/solar/compare] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to compare On-Grid vs. Hybrid solar options right now." },
      { status: 500 }
    );
  }
}
