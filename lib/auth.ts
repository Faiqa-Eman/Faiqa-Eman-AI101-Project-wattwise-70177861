import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import {
  users,
  householdProfiles,
  type HouseholdProfileRecord,
} from "./db/schema";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./session";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: Date;
}

export interface AuthContext {
  user: AuthenticatedUser;
  profile: HouseholdProfileRecord;
}

export async function ensureHouseholdProfile(
  userId: string
): Promise<HouseholdProfileRecord> {
  const db = await getDb();
  const existing = await db
    .select()
    .from(householdProfiles)
    .where(eq(householdProfiles.userId, userId))
    .limit(1);

  if (existing[0]) {
    return existing[0];
  }

  const created: HouseholdProfileRecord = {
    id: crypto.randomUUID(),
    userId,
    city: "Lahore",
    disco: "LESCO",
    tariffCategory: "A-1a_unprotected",
    connectionPhase: "single",
    sanctionedLoadKw: 5,
    propertySizeLabel: "5 Marla",
    roofAreaSqFt: 550,
    occupants: 5,
    acCount: 1,
    highUsageAlertKwh: 300,
    preferredLanguage: "en",
    onboardingCompleted: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  await db.insert(householdProfiles).values(created);
  return created;
}

export async function getCurrentAuth(): Promise<AuthContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);
  if (!session) return null;

  const db = await getDb();
  const foundUsers = await db
    .select()
    .from(users)
    .where(eq(users.id, session.sub))
    .limit(1);

  const userRow = foundUsers[0];
  if (!userRow) return null;

  const profile = await ensureHouseholdProfile(userRow.id);

  return {
    user: {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role,
      createdAt: userRow.createdAt,
    },
    profile,
  };
}

export async function requireAuth(callbackUrl = "/dashboard"): Promise<AuthContext> {
  const auth = await getCurrentAuth();
  if (!auth) {
    redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  }
  return auth;
}
