import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { eq, count } from "drizzle-orm";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./schema";
import {
  users,
  householdProfiles,
  bills,
  appMeta,
  tariffs,
  equipment,
} from "./schema";

type AppDatabase =
  | NeonHttpDatabase<typeof schema>
  | PgliteDatabase<typeof schema>;

const SEED_META_KEY = "phase2_demo_bills_seeded_v1";
const TARIFF_EQUIP_SEED_KEY = "phase4_tariffs_equipment_seeded_v1";

const SAMPLE_TARIFF_NOTE =
  "Sample — verify against NEPRA before final submission";
const SAMPLE_EQUIPMENT_NOTE = "Sample — update with real quotations";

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

const SAMPLE_LESCO_TARIFFS = [
  {
    id: "tariff-lesco-a1a-protected-2026-07",
    disco: "LESCO",
    consumerCategory: "A-1a_protected",
    displayName: "LESCO A-1a Residential (Protected ≤ 200 Units)",
    slabs: [
      { fromUnits: 1, toUnits: 100, ratePerKwh: 14.48 },
      { fromUnits: 101, toUnits: 200, ratePerKwh: 17.65 },
      { fromUnits: 201, toUnits: 300, ratePerKwh: 34.26 },
      { fromUnits: 301, toUnits: null, ratePerKwh: 41.36 },
    ],
    fixedChargesPkr: 200,
    taxPercentage: 19.5,
    tvFeePkr: 35,
    effectiveFrom: "2026-07-01",
    effectiveTo: null,
    sourceNote: SAMPLE_TARIFF_NOTE,
  },
  {
    id: "tariff-lesco-a1a-unprotected-2026-07",
    disco: "LESCO",
    consumerCategory: "A-1a_unprotected",
    displayName: "LESCO A-1a Residential (Unprotected Progressive Slabs)",
    slabs: [
      { fromUnits: 1, toUnits: 100, ratePerKwh: 23.59 },
      { fromUnits: 101, toUnits: 200, ratePerKwh: 30.07 },
      { fromUnits: 201, toUnits: 300, ratePerKwh: 34.26 },
      { fromUnits: 301, toUnits: 400, ratePerKwh: 39.15 },
      { fromUnits: 401, toUnits: 500, ratePerKwh: 41.36 },
      { fromUnits: 501, toUnits: 600, ratePerKwh: 42.78 },
      { fromUnits: 601, toUnits: 700, ratePerKwh: 43.92 },
      { fromUnits: 701, toUnits: null, ratePerKwh: 48.84 },
    ],
    fixedChargesPkr: 400,
    taxPercentage: 19.5,
    tvFeePkr: 35,
    effectiveFrom: "2026-07-01",
    effectiveTo: null,
    sourceNote: SAMPLE_TARIFF_NOTE,
  },
  {
    id: "tariff-lesco-a1b-tou-2026-07",
    disco: "LESCO",
    consumerCategory: "A-1b_tou",
    displayName: "LESCO A-1b Residential Time-of-Use (Blended Peak/Off-Peak)",
    slabs: [{ fromUnits: 1, toUnits: null, ratePerKwh: 43.4 }],
    fixedChargesPkr: 1000,
    taxPercentage: 19.5,
    tvFeePkr: 35,
    effectiveFrom: "2026-07-01",
    effectiveTo: null,
    sourceNote: SAMPLE_TARIFF_NOTE,
  },
];

const SAMPLE_SOLAR_EQUIPMENT = [
  {
    id: "equip-panel-550w-bifacial",
    category: "panel",
    name: "Tier-1 550W N-Type Bifacial Mono PERC Solar Panel",
    unitSpec: "550W per panel (~35 sq. ft. incl. tilt spacing)",
    capacityValue: 0.55,
    pricePkr: 19250,
    pricingUnit: "per_panel",
    quotationDate: "2026-11-15",
    sourceNote: SAMPLE_EQUIPMENT_NOTE,
  },
  {
    id: "equip-inverter-ongrid-kw",
    category: "on_grid_inverter",
    name: "On-Grid Grid-Tied String Inverter (IP65 Wi-Fi)",
    unitSpec: "Rated per kW AC inverter capacity",
    capacityValue: 1,
    pricePkr: 32000,
    pricingUnit: "per_kw",
    quotationDate: "2026-11-15",
    sourceNote: SAMPLE_EQUIPMENT_NOTE,
  },
  {
    id: "equip-inverter-hybrid-kw",
    category: "hybrid_inverter",
    name: "Hybrid Dual-MPPT Pure-Sine Solar Inverter (IP65)",
    unitSpec: "Rated per kW AC hybrid inverter capacity",
    capacityValue: 1,
    pricePkr: 56000,
    pricingUnit: "per_kw",
    quotationDate: "2026-11-15",
    sourceNote: SAMPLE_EQUIPMENT_NOTE,
  },
  {
    id: "equip-battery-lifepo4-kwh",
    category: "lithium_battery",
    name: "LiFePO4 51.2V Wall-Mount Lithium Battery (6,000 Cycles)",
    unitSpec: "Price per kWh nominal storage (85% usable DoD)",
    capacityValue: 5,
    pricePkr: 62000,
    pricingUnit: "per_kwh",
    quotationDate: "2026-11-15",
    sourceNote: SAMPLE_EQUIPMENT_NOTE,
  },
  {
    id: "equip-install-bos-kw",
    category: "installation",
    name: "Elevated Galvanized Structure, DC/AC Breakers, Earthing & Labor",
    unitSpec: "Balance-of-system & installation per kW",
    capacityValue: 1,
    pricePkr: 26000,
    pricingUnit: "per_kw",
    quotationDate: "2026-11-15",
    sourceNote: SAMPLE_EQUIPMENT_NOTE,
  },
  {
    id: "equip-net-metering-fixed",
    category: "net_metering",
    name: "Bidirectional Green Meter & DISCO Net-Billing Documentation",
    unitSpec: "One-time 3-phase green meter & licensing package",
    capacityValue: 1,
    pricePkr: 65000,
    pricingUnit: "fixed",
    quotationDate: "2026-11-15",
    sourceNote: SAMPLE_EQUIPMENT_NOTE,
  },
];

async function seedTariffsAndEquipmentIfNeeded(db: AppDatabase): Promise<void> {
  const existingFlag = await db
    .select()
    .from(appMeta)
    .where(eq(appMeta.key, TARIFF_EQUIP_SEED_KEY))
    .limit(1);

  if (existingFlag.length > 0) return;

  const now = new Date();

  const tariffCountRows = await db.select({ value: count() }).from(tariffs);
  if (Number(tariffCountRows[0]?.value ?? 0) === 0) {
    for (const t of SAMPLE_LESCO_TARIFFS) {
      await db
        .insert(tariffs)
        .values({
          id: t.id,
          disco: t.disco,
          consumerCategory: t.consumerCategory,
          displayName: t.displayName,
          slabsJson: JSON.stringify(t.slabs),
          fixedChargesPkr: t.fixedChargesPkr,
          taxPercentage: t.taxPercentage,
          tvFeePkr: t.tvFeePkr,
          effectiveFrom: t.effectiveFrom,
          effectiveTo: t.effectiveTo,
          sourceNote: t.sourceNote,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing();
    }
  }

  const equipCountRows = await db.select({ value: count() }).from(equipment);
  if (Number(equipCountRows[0]?.value ?? 0) === 0) {
    for (const item of SAMPLE_SOLAR_EQUIPMENT) {
      await db
        .insert(equipment)
        .values({
          id: item.id,
          category: item.category,
          name: item.name,
          unitSpec: item.unitSpec,
          capacityValue: item.capacityValue,
          pricePkr: item.pricePkr,
          pricingUnit: item.pricingUnit,
          quotationDate: item.quotationDate,
          sourceNote: item.sourceNote,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing();
    }
  }

  await db
    .insert(appMeta)
    .values({
      key: TARIFF_EQUIP_SEED_KEY,
      value: "true",
      updatedAt: now,
    })
    .onConflictDoNothing();
}

export async function seedDemoDataIfNeeded(db: AppDatabase): Promise<void> {
  await seedTariffsAndEquipmentIfNeeded(db);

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

  let foundDemo = await db
    .select()
    .from(users)
    .where(eq(users.email, demoEmail))
    .limit(1);

  if (foundDemo.length === 0) {
    const candidateUserId = crypto.randomUUID();
    const passwordHash = await bcrypt.hash("Password123!", 12);

    await db
      .insert(users)
      .values({
        id: candidateUserId,
        name: "Ahsan Iqbal",
        email: demoEmail,
        passwordHash,
        role: "user",
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();

    foundDemo = await db
      .select()
      .from(users)
      .where(eq(users.email, demoEmail))
      .limit(1);

    const actualDemoUser = foundDemo[0];
    if (actualDemoUser) {
      await db
        .insert(householdProfiles)
        .values({
          id: crypto.randomUUID(),
          userId: actualDemoUser.id,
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
        })
        .onConflictDoNothing();
    }
  }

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
      await db
        .insert(bills)
        .values({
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
        })
        .onConflictDoNothing();
    }
  }

  await db
    .insert(appMeta)
    .values({
      key: SEED_META_KEY,
      value: "true",
      updatedAt: now,
    })
    .onConflictDoNothing();
}
