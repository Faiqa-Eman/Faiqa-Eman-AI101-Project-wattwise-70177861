import { NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { getCurrentAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { bills, solarEstimates } from "@/lib/db/schema";
import {
  calculateSolarSizing,
  DEFAULT_PERFORMANCE_RATIO,
  fetchSolarIrradianceForCity,
  saveSolarEstimateForUser,
} from "@/lib/solar";
import { formatZodError, solarEstimateInputSchema } from "@/lib/validators";

export async function GET() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to use the Solar Estimator." },
        { status: 401 }
      );
    }

    const db = await getDb();

    // Per-user data isolation: fetch ONLY bills belonging to auth.user.id
    const userBills = await db
      .select({
        unitsConsumed: bills.unitsConsumed,
        billingMonth: bills.billingMonth,
      })
      .from(bills)
      .where(eq(bills.userId, auth.user.id))
      .orderBy(asc(bills.billingMonth));

    const billsCount = userBills.length;
    const averageMonthlyUnits =
      billsCount > 0
        ? Math.round(
            userBills.reduce((sum, b) => sum + b.unitsConsumed, 0) / billsCount
          )
        : null;

    const irradiance = await fetchSolarIrradianceForCity(auth.profile.city);

    const defaultUnits =
      averageMonthlyUnits && averageMonthlyUnits > 0
        ? averageMonthlyUnits
        : 300;

    const initialSizing = calculateSolarSizing({
      monthlyUnitsKwh: defaultUnits,
      irradiance,
      performanceRatio: DEFAULT_PERFORMANCE_RATIO,
      profileRoofAreaSqFt: auth.profile.roofAreaSqFt,
    });

    if (billsCount > 0) {
      await saveSolarEstimateForUser(db, {
        userId: auth.user.id,
        city: irradiance.city,
        monthlyUnitsKwh: initialSizing.inputs.monthlyUnitsKwh,
        peakSunHours: irradiance.peakSunHours,
        solarDataSource: irradiance.source,
        performanceRatio: initialSizing.inputs.performanceRatio,
        recommendedKw: initialSizing.outputs.recommendedKw,
        panelCount: initialSizing.outputs.panelCount,
        yearlyGenerationKwh:
          initialSizing.outputs.estimatedYearlyGenerationKwh,
      }).catch((err) =>
        console.warn("[GET /api/solar/estimate] Snapshot save warning:", err)
      );
    }

    // Per-user data isolation: fetch ONLY solar estimates owned by auth.user.id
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
        profileContext: {
          city: auth.profile.city,
          disco: auth.profile.disco,
          propertySizeLabel: auth.profile.propertySizeLabel,
          roofAreaSqFt: auth.profile.roofAreaSqFt,
          sanctionedLoadKw: auth.profile.sanctionedLoadKw,
        },
        irradiance,
        initialSizing,
        recentEstimates,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[GET /api/solar/estimate] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to load solar estimator data right now." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to calculate solar capacity." },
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

    const validated = solarEstimateInputSchema.safeParse(body);
    if (!validated.success) {
      return NextResponse.json(
        { error: formatZodError(validated.error) },
        { status: 400 }
      );
    }

    const {
      monthlyUnitsKwh,
      performanceRatio,
      roofAreaSqFt,
      city,
      saveEstimate,
    } = validated.data;

    const targetCity = city || auth.profile.city;
    const irradiance = await fetchSolarIrradianceForCity(targetCity);

    const sizing = calculateSolarSizing({
      monthlyUnitsKwh,
      irradiance,
      performanceRatio,
      profileRoofAreaSqFt: auth.profile.roofAreaSqFt,
      evaluatedRoofAreaSqFt: roofAreaSqFt ?? auth.profile.roofAreaSqFt,
    });

    const db = await getDb();
    let savedEstimateId: string | null = null;
    if (saveEstimate) {
      savedEstimateId = await saveSolarEstimateForUser(db, {
        userId: auth.user.id,
        city: irradiance.city,
        monthlyUnitsKwh: sizing.inputs.monthlyUnitsKwh,
        peakSunHours: irradiance.peakSunHours,
        solarDataSource: irradiance.source,
        performanceRatio: sizing.inputs.performanceRatio,
        recommendedKw: sizing.outputs.recommendedKw,
        panelCount: sizing.outputs.panelCount,
        yearlyGenerationKwh: sizing.outputs.estimatedYearlyGenerationKwh,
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
        sizing,
        savedEstimateId,
        recentEstimates,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[POST /api/solar/estimate] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to calculate solar capacity right now." },
      { status: 500 }
    );
  }
}
