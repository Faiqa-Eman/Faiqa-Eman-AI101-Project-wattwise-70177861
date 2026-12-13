import path from "node:path";
import fs from "node:fs";
import { neon } from "@neondatabase/serverless";
import {
  drizzle as drizzleNeon,
  type NeonHttpDatabase,
} from "drizzle-orm/neon-http";
import { PGlite } from "@electric-sql/pglite";
import {
  drizzle as drizzlePglite,
  type PgliteDatabase,
} from "drizzle-orm/pglite";
import { sql } from "drizzle-orm";
import * as schema from "./schema";
import { seedDemoDataIfNeeded } from "./seed";

type AppDatabase =
  | NeonHttpDatabase<typeof schema>
  | PgliteDatabase<typeof schema>;

interface GlobalDbCache {
  db: AppDatabase | null;
  initPromise: Promise<AppDatabase> | null;
  mode: "neon" | "pglite" | null;
}

const globalForDb = globalThis as unknown as {
  __wattwiseDb?: GlobalDbCache;
};

const cache: GlobalDbCache =
  globalForDb.__wattwiseDb ??
  (globalForDb.__wattwiseDb = {
    db: null,
    initPromise: null,
    mode: null,
  });

const BOOTSTRAP_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS users_email_idx ON users (email);`,
  `CREATE TABLE IF NOT EXISTS household_profiles (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    city VARCHAR(80) NOT NULL DEFAULT 'Lahore',
    disco VARCHAR(40) NOT NULL DEFAULT 'LESCO',
    tariff_category VARCHAR(80) NOT NULL DEFAULT 'A-1a_unprotected',
    connection_phase VARCHAR(20) NOT NULL DEFAULT 'single',
    sanctioned_load_kw DOUBLE PRECISION NOT NULL DEFAULT 5,
    property_size_label VARCHAR(40) NOT NULL DEFAULT '5 Marla',
    roof_area_sq_ft INTEGER NOT NULL DEFAULT 550,
    occupants INTEGER NOT NULL DEFAULT 5,
    ac_count INTEGER NOT NULL DEFAULT 1,
    high_usage_alert_kwh INTEGER NOT NULL DEFAULT 300,
    preferred_language VARCHAR(10) NOT NULL DEFAULT 'en',
    onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS household_profiles_user_idx ON household_profiles (user_id);`,
  `CREATE TABLE IF NOT EXISTS bills (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    billing_month VARCHAR(7) NOT NULL,
    units_consumed INTEGER NOT NULL,
    total_amount_pkr DOUBLE PRECISION NOT NULL,
    due_date VARCHAR(10) NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    disco VARCHAR(40) NOT NULL DEFAULT 'LESCO',
    tariff_category VARCHAR(80) NOT NULL DEFAULT 'A-1a_unprotected',
    source VARCHAR(20) NOT NULL DEFAULT 'manual',
    verification_status VARCHAR(20) NOT NULL DEFAULT 'verified',
    ocr_confidence DOUBLE PRECISION,
    file_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS bills_user_month_unique_idx ON bills (user_id, billing_month);`,
  `CREATE INDEX IF NOT EXISTS bills_user_created_idx ON bills (user_id, created_at);`,
  `ALTER TABLE bills ADD COLUMN IF NOT EXISTS tariff_text VARCHAR(120);`,
  `ALTER TABLE bills ADD COLUMN IF NOT EXISTS previous_reading INTEGER;`,
  `ALTER TABLE bills ADD COLUMN IF NOT EXISTS current_reading INTEGER;`,
  `ALTER TABLE bills ADD COLUMN IF NOT EXISTS extraction_id TEXT;`,
  `CREATE TABLE IF NOT EXISTS ai_usage (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    feature VARCHAR(40) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'success',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS ai_usage_user_created_idx ON ai_usage (user_id, created_at);`,
  `CREATE TABLE IF NOT EXISTS bill_extractions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL,
    rejection_reason VARCHAR(40),
    file_name VARCHAR(160) NOT NULL,
    mime_type VARCHAR(40) NOT NULL,
    file_size_bytes INTEGER NOT NULL,
    model VARCHAR(80) NOT NULL,
    prompt_version VARCHAR(40) NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 1,
    is_electricity_bill BOOLEAN NOT NULL,
    image_quality VARCHAR(20) NOT NULL,
    overall_confidence DOUBLE PRECISION NOT NULL,
    extracted_json TEXT NOT NULL,
    warnings_json TEXT NOT NULL DEFAULT '[]',
    confirmed_bill_id TEXT,
    corrected_fields_json TEXT,
    fields_corrected_count INTEGER,
    user_feedback VARCHAR(20),
    feedback_comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    confirmed_at TIMESTAMPTZ,
    feedback_at TIMESTAMPTZ
  );`,
  `CREATE INDEX IF NOT EXISTS bill_extractions_user_created_idx ON bill_extractions (user_id, created_at);`,
  `CREATE TABLE IF NOT EXISTS app_meta (
    key VARCHAR(100) PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
];

function getNeonConnectionString(): string | null {
  const raw = (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    ""
  ).trim();
  if (raw.startsWith("postgres://") || raw.startsWith("postgresql://")) {
    return raw;
  }
  return null;
}

async function createAndBootstrapDb(): Promise<AppDatabase> {
  const neonUrl = getNeonConnectionString();

  if (neonUrl) {
    const client = neon(neonUrl);
    const db = drizzleNeon(client, { schema });
    for (const stmt of BOOTSTRAP_STATEMENTS) {
      await db.execute(sql.raw(stmt));
    }
    await seedDemoDataIfNeeded(db);
    cache.mode = "neon";
    return db;
  }

  if (process.env.VERCEL) {
    throw new Error(
      "DATABASE_URL is not configured on Vercel. Add a Neon PostgreSQL database from the Vercel Storage tab."
    );
  }

  // Local development fallback: persistent embedded PostgreSQL (PGlite)
  const dataDir = path.join(process.cwd(), ".data", "wattwise-pg");
  fs.mkdirSync(dataDir, { recursive: true });
  const pgClient = new PGlite(dataDir);
  await pgClient.waitReady;

  for (const stmt of BOOTSTRAP_STATEMENTS) {
    await pgClient.exec(stmt);
  }

  const db = drizzlePglite(pgClient, { schema });
  await seedDemoDataIfNeeded(db);
  cache.mode = "pglite";
  return db;
}

export async function getDb(): Promise<AppDatabase> {
  if (cache.db) return cache.db;
  if (!cache.initPromise) {
    cache.initPromise = createAndBootstrapDb().catch((err) => {
      cache.initPromise = null;
      throw err;
    });
  }
  cache.db = await cache.initPromise;
  return cache.db;
}

export function getDbMode(): "neon" | "pglite" {
  return getNeonConnectionString() ? "neon" : "pglite";
}
