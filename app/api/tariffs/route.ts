import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getCurrentAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { bills } from "@/lib/db/schema";
import {
  calculateBill,
  listActiveTariffs,
  resolveActiveTariff,
} from "@/lib/tariff-engine";
import { formatZodError, tariffsQuerySchema } from "@/lib/validators";

export async function GET(req: Request) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to view tariff schedules." },
        { status: 401 }
      );
    }

    const url = new URL(req.url);
    const parsedQuery = tariffsQuerySchema.safeParse({
      disco: url.searchParams.get("disco") || undefined,
      consumerCategory: url.searchParams.get("consumerCategory") || undefined,
    });

    if (!parsedQuery.success) {
      return NextResponse.json(
        { error: formatZodError(parsedQuery.error) },
        { status: 400 }
      );
    }

    const db = await getDb();
    let schedules = await listActiveTariffs(db);

    if (parsedQuery.data.disco) {
      schedules = schedules.filter(
        (s) => s.disco.toUpperCase() === parsedQuery.data.disco!.toUpperCase()
      );
    }
    if (parsedQuery.data.consumerCategory) {
      schedules = schedules.filter(
        (s) => s.consumerCategory === parsedQuery.data.consumerCategory
      );
    }

    const resolved = await resolveActiveTariff(db, {
      disco: auth.profile.disco,
      consumerCategory: auth.profile.tariffCategory,
    });

    // Load only the authenticated user's bills to offer quick personal unit presets
    const userBills = await db
      .select({
        billingMonth: bills.billingMonth,
        unitsConsumed: bills.unitsConsumed,
      })
      .from(bills)
      .where(eq(bills.userId, auth.user.id))
      .orderBy(asc(bills.billingMonth));

    const latestUnits =
      userBills.length > 0
        ? userBills[userBills.length - 1].unitsConsumed
        : null;
    const averageUnits =
      userBills.length > 0
        ? Math.round(
            userBills.reduce((s, b) => s + b.unitsConsumed, 0) /
              userBills.length
          )
        : null;

    const initialUnits = latestUnits ?? 230;
    const initialEstimate = resolved
      ? calculateBill(initialUnits, resolved.schedule, {
          usedFallbackDisco: resolved.usedFallbackDisco,
        })
      : null;

    return NextResponse.json(
      {
        tariffs: schedules,
        defaultTariffId: resolved?.schedule.id ?? schedules[0]?.id ?? null,
        usedFallbackDisco: resolved?.usedFallbackDisco ?? false,
        userContext: {
          city: auth.profile.city,
          disco: auth.profile.disco,
          tariffCategory: auth.profile.tariffCategory,
          highUsageAlertKwh: auth.profile.highUsageAlertKwh,
          latestUnits,
          averageUnits,
        },
        initialEstimate,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[GET /api/tariffs] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to load tariff schedules from the database." },
      { status: 500 }
    );
  }
}
