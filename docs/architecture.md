# WattWise System Architecture

This document describes the end-to-end technical architecture of **WattWise**, built directly from the production codebase.

---

## 1. High-Level Overview

WattWise is a full-stack **Next.js 15 (App Router)** web application written in **TypeScript**, combining:
1. **Deterministic Engineering & Financial Engines** (`lib/tariff-engine.ts`, `lib/forecast.ts`, `lib/solar.ts`) backed by versioned PostgreSQL tables (`tariffs`, `equipment`).
2. **Level-3 Guarded AI Pipelines** (`lib/ai.ts`, `lib/prompts.ts`, `lib/validators.ts`, `lib/advisor-context.ts`) using **Google Gemini** strictly for:
   - **Vision Bill OCR** (with human-in-the-loop review before database insertion), and
   - **Bilingual (English + Urdu) Grounded Explanation** of deterministic backend numbers (never inventing or recalculating figures).

---

## 2. Component & Layer Diagram

```mermaid
flowchart TD
    subgraph Client["Browser Client (React 19 + Tailwind VOLT Theme + Recharts)"]
        LP["Public Pages: / , /login , /register"]
        DASH["/dashboard (KPIs, Alerts, Charts, Forecast)"]
        UPLOAD["/bills/upload (1280px/0.7 JPEG Resize + Side-by-Side Review)"]
        BILLS["/bills & /bills/new (Manual Entry + Paginated CRUD)"]
        EST["/estimator (DB Tariff Slab Simulator)"]
        SOLAR["/solar & /compare (NASA POWER Sizing + On-Grid vs Hybrid)"]
        ADV["/advisor (EN / Urdu Toggle + Helpful Feedback)"]
        PROF["/profile (Household Settings & Alert Limit)"]
    end

    subgraph Edge["Next.js Edge Middleware (middleware.ts)"]
        MW["HS256 JWT Cookie Verification (wattwise_session)"]
    end

    subgraph Server["Next.js Node.js API Route Handlers (app/api/*)"]
        AUTH_API["/api/auth/* & /api/profile"]
        BILL_API["/api/bills/* (CRUD + /upload + /confirm + /feedback)"]
        TARIFF_API["/api/tariffs & /api/tariffs/calculate"]
        PRED_API["/api/dashboard & /api/predict"]
        SOLAR_API["/api/solar/estimate & /api/solar/compare"]
        ADV_API["/api/advisor & /api/advisor/feedback & /api/ai/quota"]
    end

    subgraph Domain["Core Domain & Validation Modules (lib/*)"]
        VAL["lib/validators.ts (Zod Schemas)"]
        TE["lib/tariff-engine.ts (calculateBill)"]
        FC["lib/forecast.ts (3-Mo Moving Avg + Seasonal Index)"]
        SE["lib/solar.ts (Solar Sizing + Equipment Payback)"]
        AI["lib/ai.ts + lib/prompts.ts + lib/quota.ts (20/day)"]
    end

    subgraph External["External Cloud Services"]
        NEON[("PostgreSQL (Neon Serverless / Local PGlite Dev)")]
        GEMINI["Google Gemini API (v1beta generateContent)"]
        NASA["NASA POWER API (Daily ALLSKY_SFC_SW_DWN, 5s Timeout)"]
    end

    Client --> MW --> Server
    Server --> VAL
    BILL_API --> AI --> GEMINI
    TARIFF_API --> TE --> NEON
    PRED_API --> FC --> TE
    SOLAR_API --> SE --> NASA
    SE --> TE
    ADV_API --> AI
    AUTH_API & BILL_API & PRED_API & SOLAR_API & ADV_API --> NEON
```

---

## 3. Repository Directory Structure

```text
wattwise/
├── app/
│   ├── (protected)/               # Authenticated layout (AppNavbar + requireAuth)
│   │   ├── advisor/               # Bilingual AI Energy Advisor (/advisor)
│   │   ├── bills/                 # Bill History (/bills), Manual (/bills/new), AI OCR (/bills/upload)
│   │   ├── compare/               # On-Grid vs. Hybrid Comparison (/compare)
│   │   ├── dashboard/             # Analytics, Forecast & High-Usage Alerts (/dashboard)
│   │   ├── estimator/             # Database Tariff Bill Estimator (/estimator)
│   │   ├── profile/               # Household Profile & Alert Settings (/profile)
│   │   └── solar/                 # NASA POWER Solar Capacity Estimator (/solar)
│   ├── api/                       # Server-side REST JSON API Route Handlers
│   │   ├── advisor/               # GET/POST /api/advisor, POST /api/advisor/feedback
│   │   ├── ai/quota/              # GET /api/ai/quota
│   │   ├── auth/                  # POST register, login, logout; GET me
│   │   ├── bills/                 # GET/POST bills, [id], manual, upload, analyze, confirm, extractions/[id]/feedback
│   │   ├── dashboard/             # GET /api/dashboard
│   │   ├── predict/               # GET /api/predict
│   │   ├── profile/               # GET/PUT /api/profile
│   │   ├── solar/                 # GET/POST estimate, compare
│   │   └── tariffs/               # GET /api/tariffs, POST /api/tariffs/calculate
│   ├── login/ & register/         # Public authentication pages
│   ├── globals.css                # VOLT cream (#F5F3EC) / lime (#D9FF3F) CSS variables
│   ├── layout.tsx                 # Root fonts (Inter, Inter Tight, Instrument Serif)
│   └── page.tsx                   # Public editorial landing page
├── components/                    # Modular client components per feature domain
├── docs/                          # System, API, database, AI pipeline, and testing docs
├── lib/
│   ├── db/
│   │   ├── env.ts                 # Multi-env PostgreSQL URL resolver (Neon / Vercel Storage)
│   │   ├── index.ts               # Drizzle connection manager (Neon HTTP in prod, PGlite in local dev)
│   │   ├── migrations.ts          # Idempotent CREATE TABLE / INDEX bootstrap DDL
│   │   ├── schema.ts              # 12 Drizzle ORM PostgreSQL table definitions
│   │   └── seed.ts                # Idempotent sample LESCO tariffs, equipment, and demo account seed
│   ├── advisor-context.ts         # Collects verified backend numbers for grounded Gemini advice
│   ├── ai.ts                      # Gemini HTTP client (25s timeout, max 2 attempts, LOW thinking, key scrubbing)
│   ├── auth.ts & session.ts       # Server auth helpers + jose HS256 HTTP-only JWT cookies
│   ├── constants.ts               # Pakistani cities, DISCOs, peak sun hours, tariff categories
│   ├── forecast.ts                # 3-month moving average + seasonal consumption forecasting
│   ├── format.ts                  # Billing month & PKR formatters
│   ├── prompts.ts                 # Versioned JSON-only OCR and bilingual Advisor prompts
│   ├── quota.ts                   # Per-user 20 AI requests/day UTC quota enforcement
│   ├── rate-limit.ts              # IP sliding-window auth rate limiter
│   ├── solar.ts                   # NASA POWER 5s fetcher + solar sizing + On-Grid vs Hybrid engine
│   ├── tariff-engine.ts           # Pure database-driven calculateBill(units, tariff)
│   └── validators.ts              # Server-side Zod validation schemas for all inputs & AI outputs
├── ml/                            # Offline Python notebook & README for REWD-P forecasting experiments
├── public/logo.svg                # Custom WattWise lightning bolt + lime sun SVG logo
├── scripts/migrate-and-seed.mjs   # Build-time idempotent Neon schema migration & seed script
└── middleware.ts                  # Edge route protection & authenticated redirects
```

---

## 4. Authentication, Security & Multi-Tenant Isolation

1. **Password Security:** Passwords are hashed with `bcryptjs` at **cost factor 12** (`app/api/auth/register/route.ts`) and never returned in API payloads.
2. **HTTP-Only JWT Session Cookie:** Signed with `HS256` via `jose` (`lib/session.ts`) using `AUTH_SECRET`, stored in cookie `wattwise_session` (`httpOnly: true`, `sameSite: "lax"`, `secure: true` in production, 7-day expiry).
3. **Defense-in-Depth Route Protection:**
   - **Edge Layer:** `middleware.ts` intercepts `/dashboard`, `/profile`, `/bills`, `/estimator`, `/solar`, `/compare`, `/advisor`, and `/settings`, redirecting unauthenticated visitors to `/login?callbackUrl=...`.
   - **Server Page & API Layer:** Every protected Server Component calls `requireAuth()` and every API route calls `getCurrentAuth()`, returning `401 Unauthorized` if no valid user row exists.
4. **Strict Per-User Data Isolation:** Every SQL `SELECT`, `UPDATE`, and `DELETE` on `bills`, `bill_extractions`, `ai_usage`, `predictions`, `solar_estimates`, `advisor_reports`, and `feedback` filters by `eq(table.userId, auth.user.id)`.
5. **Auth Rate Limiting & Upload Hardening:**
   - `/api/auth/register` (`10 req / 15 min / IP`) and `/api/auth/login` (`12 req / 15 min / IP`) via `lib/rate-limit.ts`.
   - `/api/bills/upload` enforces `<= 5 MB` size, allowed MIME whitelist (`image/jpeg`, `image/png`, `application/pdf`), and binary **magic-byte verification** (`FF D8 FF`, `89 50 4E 47`, `%PDF`) before invoking Gemini.
6. **Secret Hygiene:** `GEMINI_API_KEY` is read exclusively in Node.js server code (`lib/ai.ts`), passed in the `x-goog-api-key` HTTP header, and scrubbed by `sanitizeErrorMessage()` (`[REDACTED_KEY]`) before any server log output.

---

## 5. Dual-Mode Database & Vercel Serverless Design

- **Production (Vercel + Neon PostgreSQL):**
  - `lib/db/env.ts` resolves the first valid PostgreSQL URI from `DATABASE_URL`, `POSTGRES_URL`, `STORAGE_DATABASE_URL`, or `STORAGE_POSTGRES_URL` (and prefers `POSTGRES_URL_NON_POOLING` / `STORAGE_POSTGRES_URL_NON_POOLING` for DDL migrations).
  - Uses `@neondatabase/serverless` over stateless HTTP (`drizzle-orm/neon-http`) with zero filesystem writes and zero `.data` folder creation.
  - AI endpoints (`/api/bills/upload`, `/api/bills/analyze`, `/api/advisor`) export `maxDuration = 60` and bound total execution under `54 seconds` (`25 s × 2` attempts).
- **Local Development Fallback:**
  - Only when `NODE_ENV !== "production"`, `!process.env.VERCEL`, and no PostgreSQL URL is set, `lib/db/index.ts` dynamically imports `@electric-sql/pglite` into `.data/wattwise-pg` (gitignored) and runs identical Drizzle SQL migrations and sample seeds.
