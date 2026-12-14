# WattWise API Endpoints Reference

All API endpoints are implemented as Next.js App Router Route Handlers under `app/api/**/route.ts`.
- **Content Type:** `application/json` (except `POST /api/bills/upload` and `POST /api/bills/analyze`, which accept `multipart/form-data`).
- **Authentication:** Protected endpoints require the HTTP-only `wattwise_session` JWT cookie and verify user existence via `getCurrentAuth()`.
- **Validation:** Request bodies and query parameters are validated on the server with **Zod** (`lib/validators.ts`).

---

## Summary Table

| Method | Endpoint | Auth | Zod Schema | Description |
| :--- | :--- | :---: | :--- | :--- |
| `POST` | `/api/auth/register` | Public | `registerSchema` | Create user + default household profile & set session cookie |
| `POST` | `/api/auth/login` | Public | `loginSchema` | Verify credentials & set session cookie |
| `POST` | `/api/auth/logout` | Public | — | Clear `wattwise_session` cookie |
| `GET` | `/api/auth/me` | Cookie | — | Return current `{ user, profile }` |
| `GET` | `/api/profile` | Cookie | — | Return current user & household profile |
| `PUT` | `/api/profile` | Cookie | `householdProfileSchema` | Update user name & household profile settings |
| `GET` | `/api/bills` | Cookie | Query (`page`, `limit`) | Paginated list of authenticated user's bills |
| `POST` | `/api/bills` | Cookie | `manualBillSchema` | Create a verified manual bill (`409` if duplicate month) |
| `POST` | `/api/bills/manual` | Cookie | `manualBillSchema` | Alias of `POST /api/bills` |
| `GET` | `/api/bills/[id]` | Cookie | — | Fetch a single bill owned by current user |
| `PUT` | `/api/bills/[id]` | Cookie | `manualBillSchema` | Update a bill owned by current user |
| `DELETE` | `/api/bills/[id]` | Cookie | — | Delete a bill owned by current user |
| `POST` | `/api/bills/upload` | Cookie | Multipart + Magic Bytes + `billOcrOutputSchema` | Upload JPG/PNG/PDF (`<= 5 MB`) for Gemini Vision OCR (`maxDuration = 60`) |
| `POST` | `/api/bills/analyze` | Cookie | Multipart + Magic Bytes + `billOcrOutputSchema` | Alias of `POST /api/bills/upload` (`maxDuration = 60`) |
| `POST` | `/api/bills/confirm` | Cookie | `confirmBillExtractionSchema` | Confirm & save reviewed OCR bill + record corrected field count |
| `POST` | `/api/bills/extractions/[id]/feedback` | Cookie | `extractionFeedbackSchema` | Save `"Was this correct?"` OCR accuracy feedback |
| `GET` | `/api/ai/quota` | Cookie | — | Return remaining daily AI requests (`20/day` UTC limit) |
| `GET` | `/api/dashboard` | Cookie | — | Summary KPIs, month-over-month diff, 12-mo charts, and next-month forecast |
| `GET` | `/api/tariffs` | Cookie | `tariffsQuerySchema` | Active DB tariff schedules + user's default resolved tariff & initial estimate |
| `POST` | `/api/tariffs/calculate` | Cookie | `tariffCalculateSchema` | Run `calculateBill(units, tariff)` and return itemized slab/tax breakdown |
| `GET` | `/api/predict` | Cookie | `predictQuerySchema` | Compute 3-mo moving average + seasonal forecast & sync `predictions` snapshot |
| `GET` | `/api/solar/estimate` | Cookie | — | NASA POWER (5s timeout + fallback) solar sizing + user's saved estimates |
| `POST` | `/api/solar/estimate` | Cookie | `solarEstimateInputSchema` | Custom solar capacity sizing & save to `solar_estimates` |
| `GET` | `/api/solar/compare` | Cookie | — | Load DB `equipment` + `tariffs` and compute On-Grid vs. Hybrid comparison |
| `POST` | `/api/solar/compare` | Cookie | `solarCompareInputSchema` | Custom On-Grid vs. Hybrid simulation & save to `solar_estimates` |
| `GET` | `/api/advisor` | Cookie | — | Load verified backend numbers, daily quota, and latest bilingual advice |
| `POST` | `/api/advisor` | Cookie | `advisorGenerateRequestSchema` + `advisorBilingualOutputSchema` | Generate grounded English + Urdu Gemini advice (`maxDuration = 60`) |
| `POST` | `/api/advisor/feedback` | Cookie | `advisorFeedbackSchema` | Save `"Was this helpful?"` rating to `feedback` table |

---

## 1. Authentication & Profile Endpoints

### `POST /api/auth/register`
- **Rate Limit:** 10 requests per 15 minutes per IP (`429` when exceeded).
- **Request Body:**
  ```json
  {
    "name": "Faiqa Eman",
    "email": "faiqa@example.com",
    "password": "StrongPassword123!",
    "city": "Lahore",
    "disco": "LESCO",
    "tariffCategory": "A-1a_unprotected"
  }
  ```
- **Responses:**
  - `201 Created`: `{ user, profile }` + sets `wattwise_session` HTTP-only cookie.
  - `400 Bad Request`: `{ error }` (Zod validation message).
  - `409 Conflict`: `{ error: "An account with this email already exists." }`.

### `POST /api/auth/login`
- **Rate Limit:** 12 requests per 15 minutes per IP (`429` when exceeded).
- **Request Body:** `{ "email": "ahsan@wattwise.pk", "password": "Password123!" }`
- **Responses:** `200 OK` (`{ user, profile }` + session cookie), `400`, `401` (`"Invalid email or password."`).

### `POST /api/auth/logout`
- **Responses:** `200 OK` (`{ "ok": true }` + expires `wattwise_session`).

### `GET /api/auth/me` & `GET /api/profile`
- **Responses:** `200 OK` (`{ user, profile }`), `401 Unauthorized`.

### `PUT /api/profile`
- **Request Body (`householdProfileSchema`):**
  ```json
  {
    "name": "Ahsan Iqbal",
    "city": "Lahore",
    "disco": "LESCO",
    "tariffCategory": "A-1a_unprotected",
    "connectionPhase": "single",
    "sanctionedLoadKw": 5,
    "propertySizeLabel": "10 Marla",
    "roofAreaSqFt": 1050,
    "occupants": 5,
    "acCount": 2,
    "highUsageAlertKwh": 300,
    "preferredLanguage": "en"
  }
  ```
- **Responses:** `200 OK` (`{ user, profile }`; refreshes JWT cookie if `name` changed), `400`, `401`.

---

## 2. Bills & AI Vision OCR Endpoints

### `GET /api/bills?page=1&limit=5`
- **Isolation:** Queries `WHERE bills.user_id = auth.user.id`.
- **Responses:** `200 OK` (`{ bills: BillRecord[], pagination: { page, limit, totalCount, totalPages, hasNextPage, hasPrevPage } }`), `401`.

### `POST /api/bills` (and `POST /api/bills/manual`)
- **Request Body (`manualBillSchema`):**
  ```json
  {
    "billingMonth": "2026-12",
    "unitsConsumed": 230,
    "totalAmountPkr": 10490,
    "dueDate": "2026-12-24",
    "notes": "Winter geyser usage"
  }
  ```
- **Responses:** `201 Created` (`{ bill }`), `400`, `401`, `409 Conflict` (duplicate `billingMonth` for this user).

### `GET /api/bills/[id]`, `PUT /api/bills/[id]`, `DELETE /api/bills/[id]`
- **Isolation:** Every operation enforces `AND(bills.id = id, bills.user_id = auth.user.id)`; cross-user IDs return `404 Not Found`.
- **Responses:** `200 OK` (`{ bill }` or `{ ok: true }`), `400`, `401`, `404`, `409`.

### `POST /api/bills/upload` (and `POST /api/bills/analyze`)
- **Serverless Config:** `export const maxDuration = 60;`
- **Request:** `multipart/form-data` with field `file` (`image/jpeg`, `image/png`, or `application/pdf`, `<= 5 MB`, magic bytes verified).
- **Quota Behavior:** Checks `getDailyAiQuota(userId)` (`20/day`). Deducts 1 request via `recordAiUsage(userId, "bill_ocr", "success")` **only** when extraction succeeds for a readable electricity bill.
- **Responses:**
  - `200 OK`: `{ extractionId, modelUsed, attempts, extraction, quota }` (status stored as `pending_review` in `bill_extractions`).
  - `400 Bad Request`: Invalid format, empty file, `> 5 MB`, or mismatched magic bytes.
  - `422 Unprocessable Entity`: `code: "NOT_A_BILL"` or `code: "BLURRY_IMAGE"` / `"BAD_IMAGE"`.
  - `429 Too Many Requests`: `code: "DAILY_LIMIT_REACHED"` or `code: "PROVIDER_QUOTA"`.
  - `503` / `504`: `SERVICE_BUSY` or `TIMEOUT` (`25 s` per attempt).

### `POST /api/bills/confirm`
- **Request Body (`confirmBillExtractionSchema`):** Reviewed bill fields + `extractionId`, optional `tariffCategory`, `tariffText`, `previousReading`, `currentReading`, `overwriteExisting`, `wasCorrect`.
- **Behavior:** Inserts (or updates when `overwriteExisting: true`) the verified row in `bills`, computes exact field diffs (`correctedFields`, `fieldsCorrectedCount`), and marks `bill_extractions.status = "confirmed"`.
- **Responses:** `201 Created` (`{ bill, extractionSummary }`), `400`, `401`, `404`, `409` (`code: "DUPLICATE_MONTH"`).

### `POST /api/bills/extractions/[id]/feedback`
- **Request Body (`extractionFeedbackSchema`):** `{ "wasCorrect": true, "comment": "" }`
- **Responses:** `200 OK` (`{ ok: true, userFeedback: "correct" | "incorrect" }`), `400`, `401`, `404`.

---

## 3. Tariff Engine, Forecast & Dashboard Endpoints

### `GET /api/tariffs?disco=LESCO&consumerCategory=A-1a_unprotected`
- **Responses:** `200 OK` (`{ tariffs, defaultTariffId, usedFallbackDisco, userContext, initialEstimate }`), `400`, `401`.

### `POST /api/tariffs/calculate`
- **Request Body (`tariffCalculateSchema`):** `{ "units": 230, "tariffId": "tariff-lesco-a1a-unprotected-2026-07" }`
- **Responses:** `200 OK` (`{ estimate: BillCalculationResult }` with `isEstimate: true`, progressive `slabBreakdown[]`, `fixedChargesPkr`, `taxPercentage`, `taxAmountPkr`, `tvFeePkr`, `totalEstimatedPkr`, `effectiveRatePerKwh`), `400`, `401`, `404`.

### `GET /api/predict?saveSnapshot=true`
- **Behavior:** Requires `>= 3` user bills (`available: false` with clear progress message otherwise). Computes 3-month moving average × seasonal multiplier, runs `calculateBill`, checks `> 200` and `> highUsageAlertKwh` alerts, and syncs to `predictions`.
- **Responses:** `200 OK` (`{ forecast, recentSnapshots }`), `400`, `401`, `404`.

### `GET /api/dashboard`
- **Responses:** `200 OK` (`{ user, profile, dbMode, quota, summary, monthComparison, chartData, forecast }`), `401`.

---

## 4. Solar Sizing & On-Grid vs. Hybrid Endpoints

### `GET /api/solar/estimate` & `POST /api/solar/estimate`
- **`POST` Request Body (`solarEstimateInputSchema`):**
  ```json
  {
    "monthlyUnitsKwh": 345,
    "performanceRatio": 0.75,
    "roofAreaSqFt": 1050,
    "saveEstimate": true
  }
  ```
- **Responses:** `200 OK` (`{ sizing, savedEstimateId, recentEstimates }` on `POST`; `{ billsCount, averageMonthlyUnits, profileContext, irradiance, initialSizing, recentEstimates }` on `GET`), `400`, `401`.

### `GET /api/solar/compare` & `POST /api/solar/compare`
- **`POST` Request Body (`solarCompareInputSchema`):**
  ```json
  {
    "monthlyUnitsKwh": 345,
    "performanceRatio": 0.75,
    "tariffId": "tariff-lesco-a1a-unprotected-2026-07",
    "essentialLoadWatts": 800,
    "systemKwOverride": 3.3,
    "batteryKwhOverride": 5,
    "saveEstimate": true
  }
  ```
- **Responses:** `200 OK` (`{ comparison, savedEstimateId, recentEstimates }` including side-by-side `onGrid` and `hybrid` equipment lines, payback years, battery backup hours, and Recharts `chartData`), `400`, `401`, `404`.

---

## 5. Bilingual AI Energy Advisor & Quota Endpoints

### `GET /api/ai/quota`
- **Responses:** `200 OK` (`{ quota: { used, limit: 20, remaining, resetsAt } }`), `401`.

### `GET /api/advisor`
- **Responses:** `200 OK` (`{ preferredLanguage, quota, verifiedContext, latestAdvice }`), `401`.

### `POST /api/advisor`
- **Serverless Config:** `export const maxDuration = 60;`
- **Request Body (`advisorGenerateRequestSchema`):** `{ "language": "en" }` (`"en"` or `"ur"`).
- **Behavior:** Collects deterministic `verifiedContext` (`lib/advisor-context.ts`), calls Gemini for bilingual `{ en: { summary, tips[], solarAdvice, warnings[] }, ur: { summary, tips[], solarAdvice, warnings[] } }`, validates with `advisorBilingualOutputSchema`, deducts 1 quota request on success, and stores in `advisor_reports`.
- **Responses:** `200 OK` (`{ adviceId, modelUsed, createdAt, language, activeAdvice, bilingual, verifiedContext, quota }`), `400`, `401`, `429`, `502`, `503`, `504`.

### `POST /api/advisor/feedback`
- **Request Body (`advisorFeedbackSchema`):**
  ```json
  {
    "adviceId": "uuid-of-advisor-report",
    "wasHelpful": true,
    "language": "en",
    "comment": ""
  }
  ```
- **Responses:** `200 OK` (`{ ok: true, feedbackId, wasHelpful }`), `400`, `401`, `404`.
