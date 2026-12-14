# WattWise ⚡☀️

> **One-Line Pitch:** An AI-powered electricity bill intelligence, slab-jump forecasting, and On-Grid vs. Hybrid solar savings advisor for Pakistani households (starting in Lahore / LESCO).

- **Live Deployment URL:** `https://YOUR-WATTWISE-DEPLOYMENT.vercel.app` *(replace with live Vercel URL before final submission)*
- **GitHub Repository:** `https://github.com/Faiqa-Eman/Faiqa-Eman-AI101-Project-wattwise-70177861`

---

## 1. Problem Statement

Residential electricity consumers in Lahore and across Pakistan struggle with three connected daily-life challenges:
1. **Opaque Electricity Bills & Progressive Slab Jumps:** Crossing key domestic thresholds (especially the **200-unit Protected A-1a cap**) abruptly shifts a household into higher unprotected NEPRA/DISCO slabs, causing disproportionately large bill spikes from just a few extra kWh.
2. **No Next-Month Visibility:** Families only discover high consumption after receiving their printed bill, when it is too late to reduce AC, geyser, or heater usage.
3. **Confusing Solar Investment Decisions:** Homeowners receive conflicting vendor quotes and cannot easily calculate what solar capacity (`kW`) fits their roof and usage, or whether **On-Grid** (cheaper, faster payback, **no backup during grid outages**) or **Hybrid + LiFePO4 Battery** (higher cost, seamless load-shedding backup) makes financial sense.

---

## 2. Target Users

- **Primary Users:** Urban and suburban residential households in **Lahore (LESCO)** and major Pakistani DISCO regions (`IESCO`, `FESCO`, `MEPCO`, `GEPCO`, `PESCO`, `K-Electric`, `QESCO`, `HESCO`, `SEPCO`).
- **Typical Profile:** Single-phase or three-phase domestic consumers (`3 Marla` to `1 Kanal` homes and apartments) managing monthly bills between `100` and `1,000+ kWh` and evaluating `3 kW`–`15 kW` rooftop solar systems.
- **Language Accessibility:** Supports both **English** and **اردو (Urdu)** in the AI Energy Advisor so non-technical family members can understand their numbers.

---

## 3. Key Features

- **Authentication & Household Profile (`/register`, `/login`, `/profile`):**
  - `bcryptjs` (cost factor 12) password hashing + HTTP-only signed JWT session cookies (`jose`) + Edge route protection (`middleware.ts`).
  - Household profile storing city, DISCO, tariff category (`A-1a_protected`, `A-1a_unprotected`, `A-1b_tou`), connection phase, sanctioned load, property size, usable roof area (`sq. ft.`), occupants, AC count, personal high-usage alert threshold (`kWh`), and preferred language (`en`/`ur`).
- **AI Bill Scanner & Human-in-the-Loop Review (`/bills/upload`):**
  - Server-validated `JPG`, `PNG`, and `PDF` uploads (max `5 MB`, magic-byte signature verification, browser-side resize to `1280 px` / `0.7` JPEG compression).
  - Extracts only visibly printed fields via Google Gemini Vision (`null` when absent—never guessed), displays per-field confidence badges alongside a live bill preview, requires user review & confirmation before saving, and logs `"Was this correct?"` OCR accuracy feedback.
- **Manual Bill Entry & Paginated History (`/bills/new`, `/bills`):**
  - Full CRUD (create, paginated list, edit, delete) with server-side Zod validation and strict `{ id, userId }` per-user data isolation.
- **Analytics Dashboard & High-Consumption Alerts (`/dashboard`):**
  - KPI summary cards, month-over-month comparison (units, PKR, and effective `Rs./kWh`), Recharts monthly units bar chart & PKR trend line, **History + Next-Month Forecast** chart, and unified **High-Consumption & 200-Unit Slab Alert Card** linking directly to the AI Energy Advisor.
- **Database-Driven Tariff Engine & Bill Estimator (`/estimator`):**
  - `calculateBill(units, tariff)` reads progressive slabs, fixed charges, tax percentage, TV fee, and effective dates from the PostgreSQL `tariffs` table (zero hard-coded rates). Every result is clearly marked as an **Estimate**.
- **Solar Capacity Estimator (`/solar`):**
  - Fetches daily solar insolation (`ALLSKY_SFC_SW_DWN`) from the **NASA POWER API** for the user's city (5-second timeout with automatic fallback to stored city peak sun hours). Computes recommended `kW`, `550 W` panel count, required roof area vs. profile roof area, yearly generation, and explicit engineering assumptions (**Estimate · Not a Site Survey**).
- **On-Grid vs. Hybrid Comparison (`/compare`):**
  - Uses dated equipment prices from the PostgreSQL `equipment` table and `calculateBill` tariff savings to compare initial cost, yearly generation, yearly savings, residual bill, simple payback, and Hybrid `LiFePO4` battery size, usable capacity (`85% DoD`), and outage backup hours—highlighting that **On-Grid provides no backup during a grid outage**. Saves snapshots per user to `solar_estimates`.
- **Grounded Bilingual AI Energy Advisor (`/advisor`):**
  - Sends **only** deterministic backend-computed numbers to Gemini, returning Zod-validated `{ summary, tips[], solarAdvice, warnings[] }` in both **English** and **Urdu**, enforcing a **20 AI requests/user/day** quota and storing `"Was this helpful?"` ratings in the `feedback` table.

---

## 4. Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js 15 (App Router, Full-Stack Node.js Route Handlers, TypeScript) |
| **Styling & UI** | Tailwind CSS, Custom Theme Variables (`app/globals.css`), `lucide-react`, Recharts |
| **Database & ORM** | PostgreSQL (**Neon Serverless** in production; embedded **PGlite** fallback in local dev only) + **Drizzle ORM** |
| **AI & External APIs** | **Google Gemini API** (Vision OCR + Bilingual Grounded Advisor), **NASA POWER REST API** (Daily Solar Irradiance) |
| **Validation & Security** | **Zod** (all API inputs & AI JSON outputs), `bcryptjs` (cost 12), `jose` (HTTP-only JWT cookies), magic-byte file verification |
| **Deployment** | Vercel (`maxDuration = 60` on AI serverless routes, zero local disk writes in production) |

---

## 5. System Architecture

```text
Browser (Next.js React Client — VOLT Cream/Lime Responsive UI, 360px–Desktop)
   │
   ├── Middleware (Edge JWT Session Verification — Protects /dashboard, /bills, /estimator, /solar, /compare, /advisor, /profile)
   │
   ▼
Next.js App Router API Route Handlers (Node.js Runtime + Server-Side Zod Validation)
   ├── /api/auth/*               → bcryptjs + HTTP-only JWT Session Cookie
   ├── /api/bills/*              → Manual CRUD + Gemini Vision OCR (/upload, /analyze, /confirm, /feedback)
   ├── /api/tariffs/*            → PostgreSQL Tariff Engine calculateBill(units, tariff)
   ├── /api/predict & /dashboard → Moving-Average + Seasonal Forecast & High-Usage Alerts
   ├── /api/solar/*              → NASA POWER (5s timeout + fallback) Sizing & On-Grid vs Hybrid Payback
   └── /api/advisor/*            → Grounded Bilingual (EN/UR) Gemini Advisor + 20/day Quota + Feedback
   │
   ▼
PostgreSQL Database (Neon Serverless via DATABASE_URL / POSTGRES_URL)
   Tables: users, household_profiles, bills, bill_extractions, ai_usage,
           tariffs, equipment, predictions, solar_estimates, advisor_reports, feedback, app_meta
```

Detailed documentation is available in [`/docs`](./docs):
- [`docs/architecture.md`](./docs/architecture.md)
- [`docs/api-endpoints.md`](./docs/api-endpoints.md)
- [`docs/database-schema.md`](./docs/database-schema.md)
- [`docs/ai-pipeline.md`](./docs/ai-pipeline.md)
- [`docs/testing-plan.md`](./docs/testing-plan.md)

---

## 6. How the AI & Calculation Pipelines Work

1. **Bill Vision OCR Pipeline (`lib/ai.ts`, `app/api/bills/upload/route.ts`):**
   - Client resizes images to max `1280 px` width (`0.7` JPEG quality) before upload; server verifies MIME type, `<= 5 MB` size, and file magic bytes (`JPEG`, `PNG`, `PDF`).
   - Backend calls Google Gemini Vision (`GEMINI_API_KEY` stays strictly server-side) with `responseMimeType: "application/json"`, `thinkingLevel: "LOW"`, `25 s` per-attempt timeout, up to `2` attempts under a `54 s` budget (`maxDuration = 60`).
   - Prompt instructs Gemini to extract **only** visible printed fields (`billingMonth`, `unitsConsumed`, `totalAmountPkr`, `dueDate`, `tariffCategory`, `previousReading`, `currentReading`) and return `null` if unseen.
   - Output is validated against `billOcrOutputSchema` (Zod) with an automatic schema-repair retry if malformed. Nothing is saved to `bills` until the user reviews, edits if needed, and clicks **Confirm**.
2. **Consumption Forecast (`lib/forecast.ts`):**
   - Requires at least **3 saved bills** for the logged-in user (shows a clear progress message otherwise).
   - Computes a **3-month trailing moving average** multiplied by a **Pakistan residential monthly seasonal adjustment ratio** (clamped to `[0.65, 1.55]`), then passes predicted units into `calculateBill(predictedUnits, tariff)` and checks `> 200` protected slab and user alert thresholds.
   - An extensible offline ML experimentation starter is also included in [`/ml`](./ml/README.md) for future REWD-P dataset benchmarking.
3. **Solar Capacity Formula (`lib/solar.ts`):**
   - Fetches daily `ALLSKY_SFC_SW_DWN` (`kWh/m²/day`, equivalent to Peak Sun Hours) from NASA POWER with a 5-second timeout and stored city fallback (`5.3 hrs/day` for Lahore).
   - Applies:
     $$\text{Capacity (kW)} = \frac{\text{Daily kWh}}{\text{Peak Sun Hours} \times \text{Performance Ratio (0.75)}}, \quad \text{where } \text{Daily kWh} = \frac{\text{Average Monthly Units}}{30}$$
   - Sizes `550 W` panels (`35 sq. ft.` per panel including tilt/walkway clearance) against the user's profile roof area.
4. **Grounded Bilingual AI Energy Advisor (`lib/advisor-context.ts`, `lib/ai.ts`):**
   - Backend gathers deterministic numbers from PostgreSQL, `calculateBill`, `buildUserConsumptionForecast`, `calculateSolarSizing`, and `buildOnGridVsHybridComparison`, passing **only** that JSON object to Gemini.
   - Gemini is strictly forbidden from inventing or recalculating numbers and returns Zod-validated `{ summary, tips[], solarAdvice, warnings[] }` in both **English (`en`)** and **Urdu (`ur`)**.
   - Shares the per-user **20 AI requests/day** quota (`ai_usage` table, charged only on successful responses).

---

## 7. Running Locally

### Prerequisites
- **Node.js** `v20+` (tested on `v22.14.0`) and `npm`
- A **Google Gemini API Key** (Google AI Studio free tier)
- Optional: A **Neon PostgreSQL** connection string (if omitted locally, WattWise automatically uses embedded persistent PGlite in `.data/pglite` during local development)

### Setup Steps

```bash
# 1. Clone the repository
git clone https://github.com/Faiqa-Eman/Faiqa-Eman-AI101-Project-wattwise-70177861.git
cd Faiqa-Eman-AI101-Project-wattwise-70177861

# 2. Install dependencies
npm install

# 3. Create .env.local from .env.example and fill in your values
cp .env.example .env.local

# 4. (Optional, when using Neon Postgres) Run idempotent schema migrations & sample seed
npm run db:migrate

# 5. Start the development server
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## 8. Environment Variables (`.env.example`)

All secrets are stored in `.env.local` (excluded by `.gitignore`) or Vercel Project Settings. Only variable names are listed below:

| Variable Name | Required | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | Prod (1st priority) | Primary PostgreSQL connection URL (Neon / Vercel Postgres). |
| `POSTGRES_URL` | Alternative | Fallback PostgreSQL connection URL injected by Vercel Storage. |
| `STORAGE_DATABASE_URL` | Alternative | Fallback PostgreSQL URL for custom Vercel Storage prefix. |
| `STORAGE_POSTGRES_URL` | Alternative | Fallback PostgreSQL URL for custom Vercel Storage prefix. |
| `POSTGRES_URL_NON_POOLING` | Optional | Direct non-pooling PostgreSQL URL used for DDL schema migrations when set. |
| `AUTH_SECRET` | **Yes** | Random 32+ character secret used to sign HTTP-only session JWTs. |
| `GEMINI_API_KEY` | **Yes** | Server-only Google Gemini API key for Bill Vision OCR and AI Energy Advisor. |
| `GEMINI_MODEL` | **Yes** | Vision-capable Gemini model identifier (e.g., `gemini-3.8-flash`). |
| `BLOB_READ_WRITE_TOKEN` | Optional | Optional Vercel Blob read/write token if cloud file persistence is enabled. |

---

## 9. Demo / Evaluator Test Account

The database seed automatically provisions a test account pre-loaded with a Lahore (`10 Marla`, `LESCO`) household profile and **6 months of sample electricity bills (`2026-07` to `2026-12`)**:

- **Email:** `ahsan@wattwise.pk`
- **Password:** `Password123!`

*(You can also register a brand-new account on `/register`; each user's bills, extractions, predictions, solar estimates, advisor reports, and feedback are strictly isolated.)*

---

## 10. Important Data & Planning Disclaimer

> **Sample Tariff & Equipment Data Notice:**
> - All seeded DISCO/LESCO slab rates, fixed charges, and tax percentages in the `tariffs` table are marked **"Sample — verify against NEPRA before final submission"** and are intended as configurable reference data rather than official utility billing schedules.
> - All seeded solar panel, inverter, `LiFePO4` battery, BOS installation, and net-metering costs in the `equipment` table are marked **"Sample — update with real quotations"** (`2026-11-15`).
> - Every bill calculation, next-month forecast, solar capacity output, payback figure, and AI Energy Advisor explanation in WattWise is an **estimate for decision-support** and does **not** replace an official DISCO bill or an on-site structural/electrical engineering survey.
