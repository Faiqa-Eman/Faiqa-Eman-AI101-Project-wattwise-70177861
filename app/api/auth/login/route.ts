import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { loginSchema, formatZodError } from "@/lib/validators";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { ensureHouseholdProfile } from "@/lib/auth";
import {
  buildSessionCookieOptions,
  signSessionToken,
} from "@/lib/session";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`auth:login:${ip}`, 12, 15 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many login attempts. Please try again in ${limit.retryAfterSeconds} seconds.`,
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

    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;
    const db = await getDb();

    const found = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    const userRow = found[0];
    if (!userRow) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const validPassword = await bcrypt.compare(password, userRow.passwordHash);
    if (!validPassword) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const profile = await ensureHouseholdProfile(userRow.id);

    const token = await signSessionToken({
      sub: userRow.id,
      email: userRow.email,
      name: userRow.name,
      role: userRow.role,
    });

    const response = NextResponse.json(
      {
        user: {
          id: userRow.id,
          name: userRow.name,
          email: userRow.email,
          role: userRow.role,
          createdAt: userRow.createdAt,
        },
        profile,
      },
      { status: 200 }
    );

    response.cookies.set({
      ...buildSessionCookieOptions(),
      value: token,
    });

    return response;
  } catch (error) {
    console.error("[POST /api/auth/login] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to sign in right now. Please try again shortly." },
      { status: 500 }
    );
  }
}
