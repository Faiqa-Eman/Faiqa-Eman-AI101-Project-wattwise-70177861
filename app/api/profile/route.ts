import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getCurrentAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { users, householdProfiles } from "@/lib/db/schema";
import { householdProfileSchema, formatZodError } from "@/lib/validators";
import {
  buildSessionCookieOptions,
  signSessionToken,
} from "@/lib/session";

export async function GET() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to view your household profile." },
        { status: 401 }
      );
    }
    return NextResponse.json(auth, { status: 200 });
  } catch (error) {
    console.error("[GET /api/profile] Unexpected error:", error);
    return NextResponse.json(
      { error: "Failed to load household profile." },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to update your household profile." },
        { status: 401 }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const parsed = householdProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const now = new Date();
    const db = await getDb();

    await db
      .update(users)
      .set({
        name: data.name,
        updatedAt: now,
      })
      .where(eq(users.id, auth.user.id));

    await db
      .update(householdProfiles)
      .set({
        city: data.city,
        disco: data.disco,
        tariffCategory: data.tariffCategory,
        connectionPhase: data.connectionPhase,
        sanctionedLoadKw: data.sanctionedLoadKw,
        propertySizeLabel: data.propertySizeLabel,
        roofAreaSqFt: data.roofAreaSqFt,
        occupants: data.occupants,
        acCount: data.acCount,
        highUsageAlertKwh: data.highUsageAlertKwh,
        preferredLanguage: data.preferredLanguage,
        onboardingCompleted: true,
        updatedAt: now,
      })
      .where(eq(householdProfiles.userId, auth.user.id));

    const updatedProfileRows = await db
      .select()
      .from(householdProfiles)
      .where(eq(householdProfiles.userId, auth.user.id))
      .limit(1);

    const updatedProfile = updatedProfileRows[0] ?? auth.profile;

    const response = NextResponse.json(
      {
        user: {
          ...auth.user,
          name: data.name,
        },
        profile: updatedProfile,
      },
      { status: 200 }
    );

    if (data.name !== auth.user.name) {
      const token = await signSessionToken({
        sub: auth.user.id,
        email: auth.user.email,
        name: data.name,
        role: auth.user.role,
      });
      response.cookies.set({
        ...buildSessionCookieOptions(),
        value: token,
      });
    }

    return response;
  } catch (error) {
    console.error("[PUT /api/profile] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to save household profile. Please try again." },
      { status: 500 }
    );
  }
}
