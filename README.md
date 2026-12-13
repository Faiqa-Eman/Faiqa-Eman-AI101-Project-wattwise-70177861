# WattWise — AI-Powered Electricity Consumption & Solar Savings Advisor

**One-line pitch:** For Pakistani households (starting in Lahore / LESCO) struggling with confusing electricity bills, steep NEPRA slab jumps, and solar uncertainty, **WattWise** is a full-stack AI energy advisor that extracts and verifies bill data, forecasts next month's consumption and bill, and compares On-Grid vs. Hybrid solar payback in PKR with grounded English and Urdu explanations.

---

## Tech Stack (Path A — Next.js Full-Stack on Vercel)

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Recharts, Lucide Icons, Custom SVG Brand Logo (`public/logo.svg` & `components/WattWiseLogo.tsx`)
- **Backend:** Next.js Node.js API Route Handlers (`app/api/*`)
- **Database:** PostgreSQL (**Neon** via Vercel Storage) with **Drizzle ORM** (`lib/db/`), plus automatic local embedded PostgreSQL (**PGlite**) fallback when `DATABASE_URL` is blank locally
- **Authentication:** `bcryptjs` (cost 12) + signed `HS256` HTTP-only JWT session cookies (`jose`) + Edge `middleware.ts`
- **Validation & Security:** Zod server-side input/output schemas (`lib/validators.ts`), auth rate limiting (`lib/rate-limit.ts`), strict per-user record isolation (`{ id, userId }` on every query)
- **AI & ML:** Google Gemini API (`gemini-2.5-flash`) for Bill Vision/OCR & Bilingual Energy Advisor + `/ml` Python Jupyter experiment starter for LUMS REWD-P time-series forecasting

---

## Pre-Seeded Evaluator Test Account

- **Email:** `ahsan@wattwise.pk`
- **Password:** `Password123!`
- **Sample Data:** Automatically seeded on first boot with **6 months of realistic Lahore (LESCO) electricity bills** (`2026-07` through `2026-12`, covering peak summer AC usage through mild autumn and winter geyser months). Newly registered accounts start empty (`"No bills yet"`).

---

## Running Locally

1. Copy `.env.example` to `.env.local` and configure variables:
   ```bash
   cp .env.example .env.local
   ```
   - `DATABASE_URL`: Paste your **Neon PostgreSQL** URL (from Vercel Storage), or leave empty locally to automatically use persistent embedded PostgreSQL (`.data/wattwise-pg`).
   - `AUTH_SECRET`: 32+ character secret string for signing session cookies.
   - `GEMINI_API_KEY`: Free-tier Google Gemini API key from Google AI Studio.
   - `GEMINI_MODEL`: e.g. `gemini-2.5-flash`.

2. Install dependencies and start the development server:
   ```bash
   npm install
   npm run dev
   ```
3. Open `http://localhost:3000` in your browser.

---

## Build Status

- **Phase 1 (Complete):** Project setup, custom SVG logo (sun + lightning bolt), responsive landing page, sign-up / login / logout, persistent household profile, protected routes, and `/ml` REWD-P starter notebook.
- **Phase 2 (Complete):** Manual bill entry form with server-side Zod validation, paginated Bill History with Edit & Delete and strict per-user isolation, Recharts monthly kWh bar chart + PKR amount trend line + "This Month vs. Last Month" comparison, loading/empty/error states on every page, and 6 months of seeded sample bills for the test account.
- **Upcoming Phases (Awaiting Approval):**
  - Phase 3+: Bill upload (JPG/PNG/PDF ≤ 5 MB) with Gemini Vision OCR + Review/Correction UI, moving-average + seasonal consumption forecast, configurable NEPRA tariff table, solar capacity estimator, On-Grid vs. Hybrid comparison, grounded English/Urdu AI Advisor, and formal project report.
