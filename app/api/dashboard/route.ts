import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getCurrentAuth } from "@/lib/auth";
import { getDb, getDbMode } from "@/lib/db";
import { bills } from "@/lib/db/schema";
import { formatBillingMonth, formatBillingMonthShort } from "@/lib/format";
import { getDailyAiQuota } from "@/lib/quota";
import { resolveActiveTariff } from "@/lib/tariff-engine";
import {
  buildUserConsumptionForecast,
  syncUserPredictionSnapshot,
} from "@/lib/forecast";

export async function GET() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to view dashboard analytics." },
        { status: 401 }
      );
    }

    const db = await getDb();

    // Strict per-user isolation
    const allUserBills = await db
      .select()
      .from(bills)
      .where(eq(bills.userId, auth.user.id))
      .orderBy(asc(bills.billingMonth));

    const totalBillsCount = allUserBills.length;

    const totalUnits = allUserBills.reduce(
      (sum, b) => sum + b.unitsConsumed,
      0
    );
    const totalAmountPkr = allUserBills.reduce(
      (sum, b) => sum + b.totalAmountPkr,
      0
    );

    const averageUnits =
      totalBillsCount > 0 ? Math.round(totalUnits / totalBillsCount) : 0;
    const averageAmountPkr =
      totalBillsCount > 0 ? Math.round(totalAmountPkr / totalBillsCount) : 0;

    const latestBill =
      totalBillsCount > 0 ? allUserBills[totalBillsCount - 1] : null;
    const previousBill =
      totalBillsCount > 1 ? allUserBills[totalBillsCount - 2] : null;

    let monthComparison = null;
    if (latestBill && previousBill) {
      const unitsDiff = latestBill.unitsConsumed - previousBill.unitsConsumed;
      const unitsPctChange =
        previousBill.unitsConsumed > 0
          ? Math.round((unitsDiff / previousBill.unitsConsumed) * 1000) / 10
          : null;

      const amountDiffPkr =
        Math.round(
          (latestBill.totalAmountPkr - previousBill.totalAmountPkr) * 100
        ) / 100;
      const amountPctChange =
        previousBill.totalAmountPkr > 0
          ? Math.round((amountDiffPkr / previousBill.totalAmountPkr) * 1000) /
            10
          : null;

      const latestRatePerUnit =
        latestBill.unitsConsumed > 0
          ? Math.round(
              (latestBill.totalAmountPkr / latestBill.unitsConsumed) * 100
            ) / 100
          : 0;
      const previousRatePerUnit =
        previousBill.unitsConsumed > 0
          ? Math.round(
              (previousBill.totalAmountPkr / previousBill.unitsConsumed) * 100
            ) / 100
          : 0;

      monthComparison = {
        latestMonth: latestBill.billingMonth,
        latestMonthLabel: formatBillingMonth(latestBill.billingMonth),
        latestUnits: latestBill.unitsConsumed,
        latestAmountPkr: latestBill.totalAmountPkr,
        latestRatePerUnit,
        previousMonth: previousBill.billingMonth,
        previousMonthLabel: formatBillingMonth(previousBill.billingMonth),
        previousUnits: previousBill.unitsConsumed,
        previousAmountPkr: previousBill.totalAmountPkr,
        previousRatePerUnit,
        unitsDiff,
        unitsPctChange,
        amountDiffPkr,
        amountPctChange,
      };
    }

    const recentTwelve = allUserBills.slice(-12);
    const chartData = recentTwelve.map((b) => ({
      id: b.id,
      billingMonth: b.billingMonth,
      monthLabel: formatBillingMonth(b.billingMonth),
      monthShort: formatBillingMonthShort(b.billingMonth),
      unitsConsumed: b.unitsConsumed,
      totalAmountPkr: Math.round(b.totalAmountPkr),
      effectiveRate:
        b.unitsConsumed > 0
          ? Math.round((b.totalAmountPkr / b.unitsConsumed) * 100) / 100
          : 0,
    }));

    const quota = await getDailyAiQuota(auth.user.id);

    // Next-month consumption forecast + tariff-engine estimated bill
    const resolvedTariff = await resolveActiveTariff(db, {
      disco: auth.profile.disco,
      consumerCategory: auth.profile.tariffCategory,
    });

    let forecast = null;
    if (resolvedTariff) {
      forecast = buildUserConsumptionForecast({
        userBills: allUserBills,
        tariff: resolvedTariff.schedule,
        usedFallbackDisco: resolvedTariff.usedFallbackDisco,
        highUsageAlertKwh: auth.profile.highUsageAlertKwh,
        tariffCategory: auth.profile.tariffCategory,
      });

      if (forecast.available) {
        await syncUserPredictionSnapshot(db, auth.user.id, forecast).catch(
          (err) =>
            console.warn(
              "[GET /api/dashboard] Non-fatal prediction snapshot sync warning:",
              err
            )
        );
      }
    }

    return NextResponse.json(
      {
        user: auth.user,
        profile: auth.profile,
        dbMode: getDbMode(),
        quota,
        summary: {
          totalBillsCount,
          averageUnits,
          averageAmountPkr,
          latestBill,
          highUsageThresholdExceeded: latestBill
            ? latestBill.unitsConsumed >= auth.profile.highUsageAlertKwh
            : false,
          protectedSlabExceeded: latestBill
            ? latestBill.unitsConsumed > 200
            : false,
        },
        monthComparison,
        chartData,
        forecast,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[GET /api/dashboard] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to load dashboard analytics right now." },
      { status: 500 }
    );
  }
}
