# WattWise PostgreSQL Database Schema

Defined in `lib/db/schema.ts` (Drizzle ORM) and bootstrapped idempotently via `lib/db/migrations.ts` and `scripts/migrate-and-seed.mjs`.

- **Production Engine:** Neon Serverless PostgreSQL (`@neondatabase/serverless` + `drizzle-orm/neon-http`) resolved via the first available of `DATABASE_URL`, `POSTGRES_URL`, `STORAGE_DATABASE_URL`, or `STORAGE_POSTGRES_URL` (using `POSTGRES_URL_NON_POOLING` / `STORAGE_POSTGRES_URL_NON_POOLING` for DDL migrations when set).
- **Local Dev Fallback:** Embedded PGlite (`@electric-sql/pglite`) used **only** in non-production local development when no PostgreSQL URL is configured.

---

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--|| household_profiles : "1:1 (ON DELETE CASCADE)"
    users ||--o{ bills : "1:N (ON DELETE CASCADE)"
    users ||--o{ bill_extractions : "1:N (ON DELETE CASCADE)"
    users ||--o{ ai_usage : "1:N (ON DELETE CASCADE)"
    users ||--o{ predictions : "1:N (ON DELETE CASCADE)"
    users ||--o{ solar_estimates : "1:N (ON DELETE CASCADE)"
    users ||--o{ advisor_reports : "1:N (ON DELETE CASCADE)"
    users ||--o{ feedback : "1:N (ON DELETE CASCADE)"

    users {
        text id PK
        varchar name
        varchar email UK
        text password_hash
        varchar role
        timestamptz created_at
        timestamptz updated_at
    }

    household_profiles {
        text id PK
        text user_id FK
        varchar city
        varchar disco
        varchar tariff_category
        varchar connection_phase
        double sanctioned_load_kw
        varchar property_size_label
        int roof_area_sq_ft
        int occupants
        int ac_count
        int high_usage_alert_kwh
        varchar preferred_language
        boolean onboarding_completed
    }

    bills {
        text id PK
        text user_id FK
        varchar billing_month
        int units_consumed
        double total_amount_pkr
        varchar due_date
        varchar disco
        varchar tariff_category
        varchar source
        varchar verification_status
        double ocr_confidence
        text extraction_id
    }

    bill_extractions {
        text id PK
        text user_id FK
        varchar status
        varchar model
        varchar prompt_version
        int attempts
        boolean is_electricity_bill
        varchar image_quality
        double overall_confidence
        text extracted_json
        int fields_corrected_count
        varchar user_feedback
    }

    tariffs {
        text id PK
        varchar disco
        varchar consumer_category
        varchar display_name
        text slabs_json
        double fixed_charges_pkr
        double tax_percentage
        double tv_fee_pkr
        varchar effective_from
        varchar effective_to
        text source_note
        boolean is_active
    }

    equipment {
        text id PK
        varchar category
        varchar name
        double capacity_value
        double price_pkr
        varchar pricing_unit
        varchar quotation_date
        text source_note
        boolean is_active
    }

    predictions {
        text id PK
        text user_id FK
        varchar forecast_month
        int predicted_units
        double estimated_amount_pkr
        varchar method
        text metadata_json
    }

    solar_estimates {
        text id PK
        text user_id FK
        varchar city
        double monthly_units_kwh
        double peak_sun_hours
        varchar solar_data_source
        double performance_ratio
        double recommended_kw
        int panel_count
        int yearly_generation_kwh
        text comparison_json
    }

    advisor_reports {
        text id PK
        text user_id FK
        varchar model
        varchar prompt_version
        text verified_context_json
        text advice_en_json
        text advice_ur_json
    }

    feedback {
        text id PK
        text user_id FK
        varchar feature
        text reference_id
        varchar language
        boolean was_helpful
        text comment
    }
```

---

## 2. Table Specifications (12 Tables)

### 2.1 `users`
Stores authenticated user accounts.
- `id` (`TEXT`, PK) — UUID v4.
- `name` (`VARCHAR(120)`, NOT NULL) — Full name.
- `email` (`VARCHAR(255)`, NOT NULL, UNIQUE) — Lowercase email; indexed via `users_email_idx`.
- `password_hash` (`TEXT`, NOT NULL) — `bcryptjs` hash (cost factor 12).
- `role` (`VARCHAR(20)`, NOT NULL, default `'user'`).
- `created_at`, `updated_at` (`TIMESTAMPTZ`, NOT NULL, default `NOW()`).

### 2.2 `household_profiles`
One-to-one household configuration per user.
- `id` (`TEXT`, PK) — UUID v4.
- `user_id` (`TEXT`, NOT NULL, UNIQUE, FK → `users.id ON DELETE CASCADE`); indexed via `household_profiles_user_idx`.
- `city` (`VARCHAR(80)`, default `'Lahore'`), `disco` (`VARCHAR(40)`, default `'LESCO'`).
- `tariff_category` (`VARCHAR(80)`, default `'A-1a_unprotected'`) — `'A-1a_protected' | 'A-1a_unprotected' | 'A-1b_tou'`.
- `connection_phase` (`VARCHAR(20)`, default `'single'`), `sanctioned_load_kw` (`DOUBLE PRECISION`, default `5`).
- `property_size_label` (`VARCHAR(40)`, default `'5 Marla'`), `roof_area_sq_ft` (`INTEGER`, default `550`).
- `occupants` (`INTEGER`, default `5`), `ac_count` (`INTEGER`, default `1`).
- `high_usage_alert_kwh` (`INTEGER`, default `300`) — Personal consumption alert threshold.
- `preferred_language` (`VARCHAR(10)`, default `'en'`) — `'en' | 'ur'`.
- `onboarding_completed` (`BOOLEAN`, default `FALSE`), `created_at`, `updated_at`.

### 2.3 `bills`
Verified monthly electricity bills (manual or user-confirmed OCR).
- `id` (`TEXT`, PK), `user_id` (`TEXT`, NOT NULL, FK → `users.id ON DELETE CASCADE`).
- `billing_month` (`VARCHAR(7)`, NOT NULL) — `YYYY-MM`.
- `units_consumed` (`INTEGER`, NOT NULL), `total_amount_pkr` (`DOUBLE PRECISION`, NOT NULL).
- `due_date` (`VARCHAR(10)`, NOT NULL) — `YYYY-MM-DD`, `notes` (`TEXT`, default `''`).
- `disco` (`VARCHAR(40)`), `tariff_category` (`VARCHAR(80)`), `tariff_text` (`VARCHAR(120)`).
- `source` (`VARCHAR(20)`, default `'manual'`) — `'manual' | 'ocr'`.
- `verification_status` (`VARCHAR(20)`, default `'verified'`), `ocr_confidence` (`DOUBLE PRECISION`).
- `previous_reading`, `current_reading` (`INTEGER`, nullable), `file_url` (`TEXT`), `extraction_id` (`TEXT`).
- **Indexes:** Unique composite index `bills_user_month_unique_idx (user_id, billing_month)` prevents duplicate monthly entries per user; `bills_user_created_idx (user_id, created_at)`.

### 2.4 `bill_extractions`
Audit log of every AI Bill Vision OCR scan, user corrections during review, and `"Was this correct?"` accuracy feedback.
- `id` (`TEXT`, PK), `user_id` (`TEXT`, NOT NULL, FK → `users.id ON DELETE CASCADE`).
- `status` (`VARCHAR(20)`, NOT NULL) — `'pending_review' | 'confirmed' | 'rejected'`.
- `rejection_reason` (`VARCHAR(40)` — `'not_a_bill' | 'blurry_image'`), `file_name`, `mime_type`, `file_size_bytes`.
- `model` (`VARCHAR(80)`), `prompt_version` (`VARCHAR(40)`), `attempts` (`INTEGER`).
- `is_electricity_bill` (`BOOLEAN`), `image_quality` (`VARCHAR(20)`), `overall_confidence` (`DOUBLE PRECISION`).
- `extracted_json` (`TEXT`, raw validated OCR JSON), `warnings_json` (`TEXT`).
- `confirmed_bill_id` (`TEXT`), `corrected_fields_json` (`TEXT`), `fields_corrected_count` (`INTEGER`).
- `user_feedback` (`VARCHAR(20)` — `'correct' | 'incorrect'`), `feedback_comment` (`TEXT`), `created_at`, `confirmed_at`, `feedback_at`.
- **Index:** `bill_extractions_user_created_idx (user_id, created_at)`.

### 2.5 `ai_usage`
Tracks successful AI invocations per user for the **20 AI requests/day** UTC quota (`lib/quota.ts`).
- `id` (`TEXT`, PK), `user_id` (`TEXT`, NOT NULL, FK → `users.id ON DELETE CASCADE`).
- `feature` (`VARCHAR(40)`, NOT NULL) — `'bill_ocr' | 'advisor'`.
- `status` (`VARCHAR(20)`, default `'success'`), `created_at` (`TIMESTAMPTZ`).
- **Index:** `ai_usage_user_created_idx (user_id, created_at)`.

### 2.6 `tariffs`
Versioned, configurable DISCO/NEPRA tariff schedules read by `calculateBill(units, tariff)`.
- `id` (`TEXT`, PK), `disco` (`VARCHAR(40)`), `consumer_category` (`VARCHAR(80)`), `display_name` (`VARCHAR(160)`).
- `slabs_json` (`TEXT`, NOT NULL) — JSON array of `{ fromUnits: number, toUnits: number | null, ratePerKwh: number }`.
- `fixed_charges_pkr` (`DOUBLE PRECISION`), `tax_percentage` (`DOUBLE PRECISION`), `tv_fee_pkr` (`DOUBLE PRECISION`).
- `effective_from` (`VARCHAR(10)`), `effective_to` (`VARCHAR(10)`, nullable).
- `source_note` (`TEXT`, NOT NULL) — Seeded with `"Sample — verify against NEPRA before final submission"`.
- `is_active` (`BOOLEAN`, default `TRUE`), `created_at`, `updated_at`.
- **Index:** `tariffs_disco_category_idx (disco, consumer_category, effective_from)`.

### 2.7 `equipment`
Dated solar component and installation prices read by `buildOnGridVsHybridComparison`.
- `id` (`TEXT`, PK), `category` (`VARCHAR(40)`) — `'panel' | 'on_grid_inverter' | 'hybrid_inverter' | 'lithium_battery' | 'installation' | 'net_metering'`.
- `name` (`VARCHAR(160)`), `unit_spec` (`VARCHAR(120)`), `capacity_value` (`DOUBLE PRECISION`).
- `price_pkr` (`DOUBLE PRECISION`), `pricing_unit` (`VARCHAR(40)`) — `'per_panel' | 'per_kw' | 'per_kwh' | 'fixed'`.
- `quotation_date` (`VARCHAR(10)`), `source_note` (`TEXT` — `"Sample — update with real quotations"`), `is_active` (`BOOLEAN`).
- **Index:** `equipment_category_idx (category)`.

### 2.8 `predictions`
Per-user monthly consumption forecast snapshots (`lib/forecast.ts`).
- `id` (`TEXT`, PK), `user_id` (`TEXT`, NOT NULL, FK → `users.id ON DELETE CASCADE`).
- `forecast_month` (`VARCHAR(7)`), `predicted_units` (`INTEGER`), `estimated_amount_pkr` (`DOUBLE PRECISION`).
- `method` (`VARCHAR(80)` — `'moving_average_3m_seasonal'`), `metadata_json` (`TEXT`), `created_at`.
- **Index:** `predictions_user_created_idx (user_id, created_at)`.

### 2.9 `solar_estimates`
Per-user solar sizing & On-Grid vs. Hybrid comparison snapshots (`lib/solar.ts`).
- `id` (`TEXT`, PK), `user_id` (`TEXT`, NOT NULL, FK → `users.id ON DELETE CASCADE`).
- `city` (`VARCHAR(80)`), `monthly_units_kwh` (`DOUBLE PRECISION`), `peak_sun_hours` (`DOUBLE PRECISION`).
- `solar_data_source` (`VARCHAR(40)` — `'nasa_power' | 'stored_fallback'`), `performance_ratio` (`DOUBLE PRECISION`).
- `recommended_kw` (`DOUBLE PRECISION`), `panel_count` (`INTEGER`), `yearly_generation_kwh` (`INTEGER`).
- `comparison_json` (`TEXT`, nullable), `created_at`.
- **Index:** `solar_estimates_user_created_idx (user_id, created_at)`.

### 2.10 `advisor_reports`
Persisted bilingual (`en` + `ur`) grounded AI Energy Advisor outputs per user.
- `id` (`TEXT`, PK), `user_id` (`TEXT`, NOT NULL, FK → `users.id ON DELETE CASCADE`).
- `model` (`VARCHAR(80)`), `prompt_version` (`VARCHAR(40)`).
- `verified_context_json` (`TEXT`), `advice_en_json` (`TEXT`), `advice_ur_json` (`TEXT`), `created_at`.
- **Index:** `advisor_reports_user_created_idx (user_id, created_at)`.

### 2.11 `feedback`
Stores `"Was this helpful?"` user ratings on AI Energy Advisor reports.
- `id` (`TEXT`, PK), `user_id` (`TEXT`, NOT NULL, FK → `users.id ON DELETE CASCADE`).
- `feature` (`VARCHAR(40)`, default `'advisor'`), `reference_id` (`TEXT` → `advisor_reports.id`).
- `language` (`VARCHAR(10)` — `'en' | 'ur'`), `was_helpful` (`BOOLEAN`), `comment` (`TEXT`), `created_at`.
- **Index:** `feedback_user_created_idx (user_id, created_at)`.

### 2.12 `app_meta`
Key-value flags (`phase2_demo_bills_seeded_v1`, `phase4_tariffs_equipment_seeded_v1`) ensuring sample data seeding runs idempotently once (`ON CONFLICT DO NOTHING`).
