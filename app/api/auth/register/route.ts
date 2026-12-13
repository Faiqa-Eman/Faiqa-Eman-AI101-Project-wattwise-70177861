import crypto from "node:crypto";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users, householdProfiles } from "@/lib/db/schema";
import { registerSchema, formatZodError } from "@/lib/validators";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  buildSessionCookieOptions,
  signSessionToken,
} from "@/lib/session";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`auth:register:${ip}`, 10, 15 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many registration attempts. Please try again in ${limit.retryAfterSeconds} seconds.`,
        },
        { status: 429 }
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

    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { name, email, password, city, disco, tariffCategory } = parsed.data;
    const db = await getDb();

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing.length > 0) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const userId = crypto.randomUUID();
    const profileId = crypto.randomUUID();
    const now = new Date();

    await db.insert(users).values({
      id: userId,
      name,
      email,
      passwordHash,
      role: "user",
      createdAt: now,
      updatedAt: now,
    });

    const profileValues = {
      id: profileId,
      userId,
      city,
      disco,
      tariffCategory,
      connectionPhase: tariffCategory === "A-1b_tou" ? "three" : "single",
      sanctionedLoadKw: tariffCategory === "A-1b_tou" ? 10 : 5,
      propertySizeLabel: "5 Marla",
      roofAreaSqFt: 550,
      occupants: 5,
      acCount: 1,
      highUsageAlertKwh: tariffCategory === "A-1a_protected" ? 190 : 300,
      preferredLanguage: "en",
      onboardingCompleted: true,
      createdAt: now,
      updatedAt: now,
    };

    await db.insert(householdProfiles).values(profileValues);

    const token = await signSessionToken({
      sub: userId,
      email,
      name,
      role: "user",
    });

    const response = NextResponse.json(
      {
        user: {
          id: userId,
          name,
          email,
          role: "user",
          createdAt: now,
        },
        profile: profileValues,
      },
      { status: 201 }
    );

    response.cookies.set({
      ...buildSessionCookieOptions(),
      value: token,
    });

    return response;
  } catch (error) {
    console.error("[POST /api/auth/register] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to create account right now. Please try again shortly." },
      { status: 500 }
    );
  }
}
