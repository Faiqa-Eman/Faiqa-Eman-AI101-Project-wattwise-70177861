# WattWise — System Design & Architecture (`/docs`)

## 1. Architecture Overview (Path A — Next.js Full-Stack on Vercel)

- **Frontend:** Next.js App Router (React 19, TypeScript, Tailwind CSS, Lucide Icons, custom SVG WattWise logo).
- **Backend:** Next.js Node.js Route Handlers (`app/api/...`) handling authentication, per-user authorization, Zod validation, rate limiting, deterministic tariff/solar engines, and Google Gemini AI orchestration.
- **Database:** PostgreSQL via **Neon** (Vercel Storage integration) accessed through **Drizzle ORM**, with automatic global connection reuse (`lib/db/index.ts`) and local persistent embedded PostgreSQL (**PGlite**) fallback when `DATABASE_URL` is blank during local offline development.
- **Authentication:** `bcryptjs` (cost 12) password hashing + signed `HS256` HTTP-only JWT cookies (`jose`), enforced via both Edge `middleware.ts` and server-side `requireAuth()`.
- **AI Services (Phases 2–4):** Google Gemini API (`gemini-2.5-flash`) isolated in `lib/ai.ts` with versioned prompts in `lib/prompts.ts`, Zod JSON schema verification, confidence display, `"Was this correct?"` user feedback loop, and a strict **20 AI requests/user/day** limit.

## 2. Phase Implementation Plan

- **Phase 1 (Complete):** Project foundation, custom SVG logo (sun + lightning bolt), responsive landing page, sign-up/login/logout, persistent household profile (City, DISCO, NEPRA Tariff Category, Roof Area, Alert Threshold, Language), protected routes, and `/ml` REWD-P notebook starter.
- **Phase 2 (Next):** Bill upload (JPG/PNG/PDF ≤ 5 MB) with Gemini Vision OCR + Zod validation + human review/correction screen, manual bill entry, CRUD bill history, and monthly consumption trend dashboard.
- **Phase 3:** Next-month consumption forecast (weighted moving average + Lahore seasonal adjustment) + configurable versioned NEPRA tariff table & bill estimator + high-consumption slab alerts.
- **Phase 4:** Solar capacity estimator (`kW = daily kWh / (peak sun hours × performance ratio)`), On-Grid vs. Hybrid battery/cost/payback comparison, and grounded English/Urdu AI Energy Advisor + formal project report.
