import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { neon } from "@neondatabase/serverless";

// Load .env.local in local CLI runs if env vars are not already injected (never logs values)
function loadLocalEnvIfNeeded() {
  if (process.env.VERCEL) return;
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (!(key in process.env) || !process.env[key]) {
      process.env[key] = val;
    }
  }
}

const MIGRATION_KEYS = [
  "POSTGRES_URL_NON_POOLING",
  "STORAGE_POSTGRES_URL_NON_POOLING",
  "DATABASE_URL_UNPOOLED",
  "STORAGE_DATABASE_URL_UNPOOLED",
  "DATABASE_URL",
  "POSTGRES_URL",
  "STORAGE_DATABASE_URL",
  "STORAGE_POSTGRES_URL",
];

function pickPostgresUrl(keys) {
  for (const key of keys) {
    const val = (process.env[key] || "").trim();
    if (val.startsWith("postgres://") || val.startsWith("postgresql://")) {
      return { url: val, key };
    }
  }
  return { url: null, key: null };
}

const DDL_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS users_email_idx ON users (email)`,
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
  )`,
  `CREATE INDEX IF NOT EXISTS household_profiles_user_idx ON household_profiles (user_id)`,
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
    tariff_text VARCHAR(120),
    previous_reading INTEGER,
    current_reading INTEGER,
    extraction_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS bills_user_month_unique_idx ON bills (user_id, billing_month)`,
  `CREATE INDEX IF NOT EXISTS bills_user_created_idx ON bills (user_id, created_at)`,
  `ALTER TABLE bills ADD COLUMN IF NOT EXISTS tariff_text VARCHAR(120)`,
  `ALTER TABLE bills ADD COLUMN IF NOT EXISTS previous_reading INTEGER`,
  `ALTER TABLE bills ADD COLUMN IF NOT EXISTS current_reading INTEGER`,
  `ALTER TABLE bills ADD COLUMN IF NOT EXISTS extraction_id TEXT`,
  `CREATE TABLE IF NOT EXISTS ai_usage (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    feature VARCHAR(40) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'success',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS ai_usage_user_created_idx ON ai_usage (user_id, created_at)`,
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
  )`,
  `CREATE INDEX IF NOT EXISTS bill_extractions_user_created_idx ON bill_extractions (user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS app_meta (
    key VARCHAR(100) PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS tariffs (
    id TEXT PRIMARY KEY,
    disco VARCHAR(40) NOT NULL,
    consumer_category VARCHAR(80) NOT NULL,
    display_name VARCHAR(160) NOT NULL,
    slabs_json TEXT NOT NULL,
    fixed_charges_pkr DOUBLE PRECISION NOT NULL DEFAULT 0,
    tax_percentage DOUBLE PRECISION NOT NULL DEFAULT 19.5,
    tv_fee_pkr DOUBLE PRECISION NOT NULL DEFAULT 35,
    effective_from VARCHAR(10) NOT NULL,
    effective_to VARCHAR(10),
    source_note TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS tariffs_disco_category_idx ON tariffs (disco, consumer_category, effective_from)`,
  `CREATE TABLE IF NOT EXISTS equipment (
    id TEXT PRIMARY KEY,
    category VARCHAR(40) NOT NULL,
    name VARCHAR(160) NOT NULL,
    unit_spec VARCHAR(120) NOT NULL,
    capacity_value DOUBLE PRECISION NOT NULL DEFAULT 1,
    price_pkr DOUBLE PRECISION NOT NULL,
    pricing_unit VARCHAR(40) NOT NULL,
    quotation_date VARCHAR(10) NOT NULL,
    source_note TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS equipment_category_idx ON equipment (category)`,
  `CREATE TABLE IF NOT EXISTS predictions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    forecast_month VARCHAR(7) NOT NULL,
    predicted_units INTEGER NOT NULL,
    estimated_amount_pkr DOUBLE PRECISION NOT NULL,
    method VARCHAR(80) NOT NULL,
    metadata_json TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS predictions_user_created_idx ON predictions (user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS solar_estimates (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    city VARCHAR(80) NOT NULL,
    monthly_units_kwh DOUBLE PRECISION NOT NULL,
    peak_sun_hours DOUBLE PRECISION NOT NULL,
    solar_data_source VARCHAR(40) NOT NULL,
    performance_ratio DOUBLE PRECISION NOT NULL,
    recommended_kw DOUBLE PRECISION NOT NULL,
    panel_count INTEGER NOT NULL,
    yearly_generation_kwh INTEGER NOT NULL,
    comparison_json TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS solar_estimates_user_created_idx ON solar_estimates (user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS advisor_reports (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    model VARCHAR(80) NOT NULL,
    prompt_version VARCHAR(40) NOT NULL,
    verified_context_json TEXT NOT NULL,
    advice_en_json TEXT NOT NULL,
    advice_ur_json TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS advisor_reports_user_created_idx ON advisor_reports (user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS feedback (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    feature VARCHAR(40) NOT NULL DEFAULT 'advisor',
    reference_id TEXT,
    language VARCHAR(10) NOT NULL DEFAULT 'en',
    was_helpful BOOLEAN NOT NULL,
    comment TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS feedback_user_created_idx ON feedback (user_id, created_at)`,
];

const SAMPLE_BILLS = [
  ["2026-07", 540, 31850, "2026-07-24", "Peak July summer heat — bedroom + lounge inverter ACs"],
  ["2026-08", 495, 28640, "2026-08-24", "Humid August monsoon — heavy evening AC and fan usage"],
  ["2026-09", 380, 20420, "2026-09-24", "Late summer transition — lower daytime cooling load"],
  ["2026-10", 245, 11350, "2026-10-23", "ACs turned off mid-October; fans and routine appliances"],
  ["2026-11", 185, 7680, "2026-11-24", "Mild November weather — stayed below 200-unit threshold"],
  ["2026-12", 230, 10490, "2026-12-24", "Winter water geyser and occasional electric heater usage"],
];

const SAMPLE_TARIFFS = [
  {
    id: "tariff-lesco-a1a-protected-2026-07",
    disco: "LESCO",
    cat: "A-1a_protected",
    name: "LESCO A-1a Residential (Protected <= 200 Units)",
    slabs: JSON.stringify([
      { fromUnits: 1, toUnits: 100, ratePerKwh: 14.48 },
      { fromUnits: 101, toUnits: 200, ratePerKwh: 17.65 },
      { fromUnits: 201, toUnits: 300, ratePerKwh: 34.26 },
      { fromUnits: 301, toUnits: null, ratePerKwh: 41.36 },
    ]),
    fixed: 200,
    tax: 19.5,
  },
  {
    id: "tariff-lesco-a1a-unprotected-2026-07",
    disco: "LESCO",
    cat: "A-1a_unprotected",
    name: "LESCO A-1a Residential (Unprotected Progressive Slabs)",
    slabs: JSON.stringify([
      { fromUnits: 1, toUnits: 100, ratePerKwh: 23.59 },
      { fromUnits: 101, toUnits: 200, ratePerKwh: 30.07 },
      { fromUnits: 201, toUnits: 300, ratePerKwh: 34.26 },
      { fromUnits: 301, toUnits: 400, ratePerKwh: 39.15 },
      { fromUnits: 401, toUnits: 500, ratePerKwh: 41.36 },
      { fromUnits: 501, toUnits: 600, ratePerKwh: 42.78 },
      { fromUnits: 601, toUnits: 700, ratePerKwh: 43.92 },
      { fromUnits: 701, toUnits: null, ratePerKwh: 48.84 },
    ]),
    fixed: 400,
    tax: 19.5,
  },
  {
    id: "tariff-lesco-a1b-tou-2026-07",
    disco: "LESCO",
    cat: "A-1b_tou",
    name: "LESCO A-1b Residential Time-of-Use (Blended Peak/Off-Peak)",
    slabs: JSON.stringify([{ fromUnits: 1, toUnits: null, ratePerKwh: 43.4 }]),
    fixed: 1000,
    tax: 19.5,
  },
];

const SAMPLE_EQUIPMENT = [
  ["equip-panel-550w-bifacial", "panel", "Tier-1 550W N-Type Bifacial Mono PERC Solar Panel", "550W per panel (~35 sq. ft. incl. tilt spacing)", 0.55, 19250, "per_panel"],
  ["equip-inverter-ongrid-kw", "on_grid_inverter", "On-Grid Grid-Tied String Inverter (IP65 Wi-Fi)", "Rated per kW AC inverter capacity", 1, 32000, "per_kw"],
  ["equip-inverter-hybrid-kw", "hybrid_inverter", "Hybrid Dual-MPPT Pure-Sine Solar Inverter (IP65)", "Rated per kW AC hybrid inverter capacity", 1, 56000, "per_kw"],
  ["equip-battery-lifepo4-kwh", "lithium_battery", "LiFePO4 51.2V Wall-Mount Lithium Battery (6,000 Cycles)", "Price per kWh nominal storage (85% usable DoD)", 5, 62000, "per_kwh"],
  ["equip-install-bos-kw", "installation", "Elevated Galvanized Structure, DC/AC Breakers, Earthing & Labor", "Balance-of-system & installation per kW", 1, 26000, "per_kw"],
  ["equip-net-metering-fixed", "net_metering", "Bidirectional Green Meter & DISCO Net-Billing Documentation", "One-time 3-phase green meter & licensing package", 1, 65000, "fixed"],
];

async function run() {
  loadLocalEnvIfNeeded();
  const { url, key } = pickPostgresUrl(MIGRATION_KEYS);

  if (!url) {
    console.log(
      "[db:migrate] No remote PostgreSQL env var set — skipping build-time remote migration (no local files created)."
    );
    return;
  }

  console.log(
    `[db:migrate] Running idempotent Neon PostgreSQL schema migrations & seed via ${key}...`
  );

  try {
    const sql = neon(url);

    for (const ddl of DDL_STATEMENTS) {
      await sql.query(ddl);
    }

    // Seed tariffs & equipment idempotently
    for (const t of SAMPLE_TARIFFS) {
      await sql.query(
        `INSERT INTO tariffs (id, disco, consumer_category, display_name, slabs_json, fixed_charges_pkr, tax_percentage, tv_fee_pkr, effective_from, effective_to, source_note, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 35, '2026-07-01', NULL, 'Sample — verify against NEPRA before final submission', TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [t.id, t.disco, t.cat, t.name, t.slabs, t.fixed, t.tax]
      );
    }

    for (const e of SAMPLE_EQUIPMENT) {
      await sql.query(
        `INSERT INTO equipment (id, category, name, unit_spec, capacity_value, price_pkr, pricing_unit, quotation_date, source_note, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, '2026-11-15', 'Sample — update with real quotations', TRUE)
         ON CONFLICT (id) DO NOTHING`,
        e
      );
    }

    await sql.query(
      `INSERT INTO app_meta (key, value) VALUES ('phase4_tariffs_equipment_seeded_v1', 'true') ON CONFLICT (key) DO NOTHING`
    );

    // Seed demo evaluator account & 6 sample bills once
    const demoSeeded = await sql.query(
      `SELECT value FROM app_meta WHERE key = 'phase2_demo_bills_seeded_v1' LIMIT 1`
    );

    if (demoSeeded.length === 0) {
      const demoEmail = "ahsan@wattwise.pk";
      const passwordHash = await bcrypt.hash("Password123!", 12);
      const candidateId = crypto.randomUUID();

      await sql.query(
        `INSERT INTO users (id, name, email, password_hash, role)
         VALUES ($1, 'Ahsan Iqbal', $2, $3, 'user')
         ON CONFLICT (email) DO NOTHING`,
        [candidateId, demoEmail, passwordHash]
      );

      const userRows = await sql.query(
        `SELECT id FROM users WHERE email = $1 LIMIT 1`,
        [demoEmail]
      );
      const demoUserId = userRows[0]?.id;

      if (demoUserId) {
        await sql.query(
          `INSERT INTO household_profiles (id, user_id, city, disco, tariff_category, connection_phase, sanctioned_load_kw, property_size_label, roof_area_sq_ft, occupants, ac_count, high_usage_alert_kwh, preferred_language, onboarding_completed)
           VALUES ($1, $2, 'Lahore', 'LESCO', 'A-1a_unprotected', 'single', 5, '10 Marla', 1050, 5, 2, 300, 'en', TRUE)
           ON CONFLICT (user_id) DO NOTHING`,
          [crypto.randomUUID(), demoUserId]
        );

        for (const [month, units, amount, due, notes] of SAMPLE_BILLS) {
          await sql.query(
            `INSERT INTO bills (id, user_id, billing_month, units_consumed, total_amount_pkr, due_date, notes, disco, tariff_category, source, verification_status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'LESCO', 'A-1a_unprotected', 'manual', 'verified')
             ON CONFLICT (user_id, billing_month) DO NOTHING`,
            [crypto.randomUUID(), demoUserId, month, units, amount, due, notes]
          );
        }
      }

      await sql.query(
        `INSERT INTO app_meta (key, value) VALUES ('phase2_demo_bills_seeded_v1', 'true') ON CONFLICT (key) DO NOTHING`
      );
    }

    console.log("[db:migrate] Neon PostgreSQL schema & seed verified.");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(
      `[db:migrate] Build-time migration warning (${key}): ${msg}. Runtime bootstrap will retry automatically.`
    );
  }
}

run();
