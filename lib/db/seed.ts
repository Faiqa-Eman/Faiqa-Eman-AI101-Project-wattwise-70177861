import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { eq, count } from "drizzle-orm";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./schema";
import { users, householdProfiles, bills, appMeta } from "./schema";

type AppDatabase =
  | NeonHttpDatabase<typeof schema>
  | PgliteDatabase<typeof schema>;

const SEED_META_KEY = "phase2_demo_bills_seeded_v1";

const SAMPLE_6_MONTH_BILLS = [
  {
    billingMonth: "2026-07",
    unitsConsumed: 540,
    totalAmountPkr: 31850,
    dueDate: "2026-07-24",
    notes: "Peak July summer heat — bedroom + lounge inverter ACs",
  },
  {
    billingMonth: "2026-08",
    unitsConsumed: 495,
    totalAmountPkr: 28640,
    dueDate: "2026-08-24",
    notes: "Humid August monsoon — heavy evening AC and fan usage",
  },
  {
    billingMonth: "2026-09",
    unitsConsumed: 380,
    totalAmountPkr: 20420,
    dueDate: "2026-09-24",
    notes: "Late summer transition — lower daytime cooling load",
  },
  {
    billingMonth: "2026-10",
    unitsConsumed: 245,
    totalAmountPkr: 11350,
    dueDate: "2026-10-23",
    notes: "ACs turned off mid-October; fans and routine appliances",
  },
  {
    billingMonth: "2026-11",
    unitsConsumed: 185,
    totalAmountPkr: 7680,
    dueDate: "2026-11-24",
    notes: "Mild November weather — stayed below 200-unit threshold",
  },
  {
    billingMonth: "2026-12",
    unitsConsumed: 230,
    totalAmountPkr: 10490,
    dueDate: "2026-12-24",
    notes: "Winter water geyser and occasional electric heater usage",
  },
];

export async function seedDemoDataIfNeeded(db: AppDatabase): Promise<void> {
  const existingSeedFlag = await db
    .select()
    .from(appMeta)
    .where(eq(appMeta.key, SEED_META_KEY))
    .limit(1);

  if (existingSeedFlag.length > 0) {
    return;
  }

  const now = new Date();
  const demoEmail = "ahsan@wattwise.pk";

  // 1. Ensure the primary evaluator/demo test account exists
  const foundDemo = await db
    .select()
    .from(users)
    .where(eq(users.email, demoEmail))
    .limit(1);

  if (foundDemo.length === 0) {
    const demoUserId = crypto.randomUUID();
    const passwordHash = await bcrypt.hash("Password123!", 12);

    await db.insert(users).values({
      id: demoUserId,
      name: "Ahsan Iqbal",
      email: demoEmail,
      passwordHash,
      role: "user",
      createdAt: now,
      updatedAt: now,
    });

    await db.insert(householdProfiles).values({
      id: crypto.randomUUID(),
      userId: demoUserId,
      city: "Lahore",
      disco: "LESCO",
      tariffCategory: "A-1a_unprotected",
      connectionPhase: "single",
      sanctionedLoadKw: 5,
      propertySizeLabel: "10 Marla",
      roofAreaSqFt: 1050,
      occupants: 5,
      acCount: 2,
      highUsageAlertKwh: 300,
      preferredLanguage: "en",
      onboardingCompleted: true,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 2. Seed 6 months of sample bills for existing Phase-1 / test account(s) that have 0 bills
  const allExistingUsers = await db.select().from(users);

  for (const u of allExistingUsers) {
    const billCountRows = await db
      .select({ value: count() })
      .from(bills)
      .where(eq(bills.userId, u.id));

    const currentCount = Number(billCountRows[0]?.value ?? 0);
    if (currentCount > 0) continue;

    const profileRows = await db
      .select()
      .from(householdProfiles)
      .where(eq(householdProfiles.userId, u.id))
      .limit(1);

    const disco = profileRows[0]?.disco ?? "LESCO";
    const tariffCategory =
      profileRows[0]?.tariffCategory ?? "A-1a_unprotected";

    for (const sample of SAMPLE_6_MONTH_BILLS) {
      await db.insert(bills).values({
        id: crypto.randomUUID(),
        userId: u.id,
        billingMonth: sample.billingMonth,
        unitsConsumed: sample.unitsConsumed,
        totalAmountPkr: sample.totalAmountPkr,
        dueDate: sample.dueDate,
        notes: sample.notes,
        disco,
        tariffCategory,
        source: "manual",
        verificationStatus: "verified",
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  // 3. Mark one-time seed complete so newly registered accounts start empty ("No bills yet")
  await db.insert(appMeta).values({
    key: SEED_META_KEY,
    value: "true",
    updatedAt: now,
  });
}
