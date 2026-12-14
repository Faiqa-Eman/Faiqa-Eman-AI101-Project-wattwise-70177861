import { NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { getCurrentAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { bills, predictions } from "@/lib/db/schema";
import {
  buildUserConsumptionForecast,
  syncUserPredictionSnapshot,
} from "@/lib/forecast";
import { resolveActiveTariff } from "@/lib/tariff-engine";
import { formatZodError, predictQuerySchema } from "@/lib/validators";

export async function GET(req: Request) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to view your consumption forecast." },
        { status: 401 }
      );
    }

    const url = new URL(req.url);
    const parsedQuery = predictQuerySchema.safeParse({
      saveSnapshot: url.searchParams.get("saveSnapshot") ?? "true",
    });

    if (!parsedQuery.success) {
      return NextResponse.json(
        { error: formatZodError(parsedQuery.error) },
        { status: 400 }
      );
    }

    const db = await getDb();

    // Per-user data isolation: fetch ONLY bills owned by auth.user.id
    const userBills = await db
      .select()
      .from(bills)
      .where(eq(bills.userId, auth.user.id))
      .orderBy(asc(bills.billingMonth));

    const resolvedTariff = await resolveActiveTariff(db, {
      disco: auth.profile.disco,
      consumerCategory: auth.profile.tariffCategory,
    });

    if (!resolvedTariff) {
      return NextResponse.json(
        { error: "No active tariff schedule is available in the database." },
        { status: 404 }
      );
    }

    const forecast = buildUserConsumptionForecast({
      userBills,
      tariff: resolvedTariff.schedule,
      usedFallbackDisco: resolvedTariff.usedFallbackDisco,
      highUsageAlertKwh: auth.profile.highUsageAlertKwh,
      tariffCategory: auth.profile.tariffCategory,
    });

    if (forecast.available && parsedQuery.data.saveSnapshot) {
      await syncUserPredictionSnapshot(db, auth.user.id, forecast);
    }

    // Per-user data isolation: fetch ONLY predictions owned by auth.user.id
    const recentSnapshots = await db
      .select()
      .from(predictions)
      .where(eq(predictions.userId, auth.user.id))
      .orderBy(desc(predictions.createdAt))
      .limit(5);

    return NextResponse.json(
      {
        forecast,
        recentSnapshots,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[GET /api/predict] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to generate consumption forecast right now." },
      { status: 500 }
    );
  }
}
