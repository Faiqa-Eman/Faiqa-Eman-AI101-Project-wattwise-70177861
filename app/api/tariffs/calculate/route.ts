import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { calculateBill, resolveActiveTariff } from "@/lib/tariff-engine";
import { formatZodError, tariffCalculateSchema } from "@/lib/validators";

export async function POST(req: Request) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to calculate bill estimates." },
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

    const validated = tariffCalculateSchema.safeParse(body);
    if (!validated.success) {
      return NextResponse.json(
        { error: formatZodError(validated.error) },
        { status: 400 }
      );
    }

    const { units, tariffId, disco, consumerCategory } = validated.data;
    const db = await getDb();

    const resolved = await resolveActiveTariff(db, {
      tariffId,
      disco: disco ?? auth.profile.disco,
      consumerCategory: consumerCategory ?? auth.profile.tariffCategory,
    });

    if (!resolved) {
      return NextResponse.json(
        {
          error:
            "No active tariff schedule was found in the database. Please run database seed first.",
        },
        { status: 404 }
      );
    }

    // If caller passed an explicit tariffId that did not match any active DB row, return 404
    if (tariffId && resolved.schedule.id !== tariffId) {
      return NextResponse.json(
        { error: "Selected tariff schedule was not found or is inactive." },
        { status: 404 }
      );
    }

    const estimate = calculateBill(units, resolved.schedule, {
      usedFallbackDisco: resolved.usedFallbackDisco,
    });

    return NextResponse.json({ estimate }, { status: 200 });
  } catch (error) {
    console.error("[POST /api/tariffs/calculate] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to calculate bill estimate right now." },
      { status: 500 }
    );
  }
}
