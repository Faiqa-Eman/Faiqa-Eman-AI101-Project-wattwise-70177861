# WattWise AI & Engineering Calculation Pipeline

WattWise implements a **Level-3 Guarded AI Architecture**: deterministic mathematical engines compute every financial and engineering number in TypeScript/PostgreSQL, while **Google Gemini** is restricted to (1) structured visual OCR extraction with mandatory human confirmation and (2) plain-language bilingual explanation of pre-computed numbers.

---

## 1. Pipeline 1 — Gemini Vision Bill OCR (`lib/ai.ts`, `app/api/bills/upload/route.ts`)

```mermaid
sequenceDiagram
    participant U as Browser (BillUploadClient)
    participant API as POST /api/bills/upload (maxDuration=60)
    participant Q as lib/quota.ts (20/day)
    participant G as Google Gemini Vision API
    participant DB as PostgreSQL (bill_extractions / bills)

    U->>U: Resize JPG/PNG to <= 1280px wide, JPEG quality 0.7
    U->>API: multipart/form-data (file <= 5 MB)
    API->>API: Auth check + MIME check + Magic-Byte verification
    API->>Q: getDailyAiQuota(userId) -> reject 429 if remaining == 0
    API->>G: generateContent (JSON-only, thinkingLevel=LOW, 25s timeout, max 2 attempts)
    G-->>API: Structured JSON string
    API->>API: Zod billOcrOutputSchema.safeParse (1x schema-repair retry if invalid)
    alt Not a bill or unreadable/blurry
        API->>DB: INSERT bill_extractions (status='rejected', quota NOT charged)
        API-->>U: 422 Friendly rejection reason
    else Valid readable electricity bill
        API->>Q: recordAiUsage(userId, 'bill_ocr', 'success')
        API->>DB: INSERT bill_extractions (status='pending_review')
        API-->>U: 200 Extracted fields + per-field confidence
        U->>U: User reviews & edits fields side-by-side with bill preview
        U->>API: POST /api/bills/confirm (+ optional "Was this correct?")
        API->>DB: INSERT/UPDATE bills + UPDATE bill_extractions (correctedFieldsCount)
    end
```

### Reliability, Latency & Anti-Hallucination Controls
- **Client Image Optimization (`components/bills/BillUploadClient.tsx`):** Resizes uploaded images in an HTML5 `<canvas>` to max `1280 px` width and compresses to JPEG (`0.7` quality) before transmission; PDFs pass through unchanged.
- **Server-Side Binary Validation:** Verifies `<= 5 MB` file size and checks leading magic bytes (`FF D8 FF` for JPEG, `89 50 4E 47` for PNG, `25 50 44 46` for `%PDF`).
- **Strict Null-on-Missing Prompt (`BILL_OCR_SYSTEM_PROMPT`, `v1.1`):** Instructs Gemini to extract **only** visibly printed digits/text (`billingMonth`, `unitsConsumed`, `totalAmountPkr`, `dueDate`, `tariffCategory`, `previousReading`, `currentReading`) and output `value: null, confidence: 0` when any field is unseen—never guessing or calculating missing readings.
- **Bounded Serverless Execution (< 60s on Vercel):**
  - Route exports `export const maxDuration = 60;`.
  - `REQUEST_TIMEOUT_MS = 25_000` (25s `AbortController` per HTTP call), `MAX_ATTEMPTS = 2`, `RETRY_DELAY_MS = 2_000`, `TOTAL_BUDGET_MS = 54_000`.
  - Sets `thinkingConfig: { thinkingLevel: "LOW" }` on `gemini-3*` models (`thinkingBudget: 0` on `gemini-2.5*`, with automatic fallback if a model rejects `thinkingConfig`), reducing vision latency from >30s to <10s.
  - Retries **only** transient errors (`429`, `500`, `502`, `503`, `504`, `AbortError`); fails fast on `400`, `401`, `403`, `404`.
- **Zod Validation & Accuracy Tracking:** Validates against `billOcrOutputSchema` (with 1x repair prompt if budget permits). Stores `fields_corrected_count`, `corrected_fields_json`, and `"Was this correct?"` (`user_feedback`) in `bill_extractions` for empirical OCR accuracy evaluation.

---

## 2. Pipeline 2 — Database-Driven Tariff Engine (`lib/tariff-engine.ts`)

- `calculateBill(units, tariff)` contains **zero hard-coded rates**.
- Parses `slabs_json` from the active PostgreSQL `tariffs` row (`tariffSlabsArraySchema`), sorting slabs ascending by `fromUnits`.
- Computes progressive units per slab:
  $$\text{unitsInSlab}_i = \max\!\left(0,\; \min(\text{units},\; \text{toUnits}_i) - \text{lowerPrev}_i\right)$$
- Totals energy charges, adds `fixed_charges_pkr`, computes `tax_percentage` on `(energy + fixed)`, adds `tv_fee_pkr`, and tags every response with `isEstimate: true` and the schedule's `sourceNote`.

---

## 3. Pipeline 3 — Consumption Forecasting (`lib/forecast.ts`)

- **Minimum History Gate:** Requires at least **3 saved bills** belonging to `auth.user.id`. With `< 3` bills, returns `available: false` and a clear user-facing progress message.
- **3-Month Moving Average + Seasonal Adjustment:**
  1. Computes the 3-month trailing mean $\text{MA}_3 = \frac{u_t + u_{t-1} + u_{t-2}}{3}$.
  2. Computes the ratio between next month's Pakistani residential seasonal index $S_{t+1}$ (capturing May–Aug AC peaks and Nov–Feb winter lows, blended 70/30 with the user's empirical same-month ratio when `>= 6` bills exist) and the mean seasonal index of the 3 trailing months, clamped to $[0.65, 1.55]$:
     $$\hat{u}_{t+1} = \text{round}\!\left(\text{MA}_3 \times \text{clamp}\!\left(\frac{S_{t+1}}{\bar{S}_{t-2..t}},\; 0.65,\; 1.55\right)\right)$$
  3. Feeds $\hat{u}_{t+1}$ into `calculateBill` and triggers high-consumption alerts whenever $\hat{u}_{t+1} > 200$ (Protected A-1a threshold) or $\hat{u}_{t+1} > \text{highUsageAlertKwh}$.
- **Offline ML Benchmark Starter (`/ml`):** Includes `ml/rewd_p_forecasting_experiment.ipynb` and `ml/README.md` for offline evaluation once external REWD-P CSV datasets are added.

---

## 4. Pipeline 4 — NASA POWER Solar Sizing & On-Grid vs. Hybrid Engine (`lib/solar.ts`)

1. **NASA POWER Daily Irradiance Fetcher (`fetchSolarIrradianceForCity`):**
   - Queries `https://power.larc.nasa.gov/api/temporal/daily/point` (`ALLSKY_SFC_SW_DWN`, `community=RE`) for the user's city coordinates (`31.5204°N, 74.3587°E` for Lahore).
   - Enforces a **5-second `AbortController` timeout** and caches valid responses in memory for 6 hours. If NASA POWER times out or fails, falls back automatically to stored city peak sun hours (`5.3 hrs/day` for Lahore).
2. **Solar Capacity Sizing (`calculateSolarSizing`):**
   $$\text{Daily kWh} = \frac{\text{Average Monthly Units}}{30}, \qquad \text{Recommended kW} = \frac{\text{Daily kWh}}{\text{Peak Sun Hours} \times \text{PR (0.75)}}$$
   - Rounds up to whole `550 W` (`0.55 kW`) panels, checks required footprint (`35 sq. ft./panel`) against `profile.roofAreaSqFt`, and computes yearly generation ($\text{Installed kW} \times \text{PSH} \times \text{PR} \times 365$).
3. **On-Grid vs. Hybrid Comparison (`buildOnGridVsHybridComparison`):**
   - Prices panels, On-Grid vs. Hybrid inverters, `LiFePO4` battery storage (`85%` usable DoD), BOS installation, and net-metering dynamically from the PostgreSQL `equipment` table.
   - Computes baseline and post-solar residual bills via `calculateBill` to derive annual PKR savings and simple payback ($\text{Initial Cost} / \text{Annual Savings}$), explicitly flagging that **On-Grid provides 0 hours of backup during grid outages**.

---

## 5. Pipeline 5 — Grounded Bilingual AI Energy Advisor (`lib/advisor-context.ts`, `app/api/advisor/route.ts`)

- **Zero-Math-in-LLM Design:** `collectVerifiedAdvisorContext()` assembles a read-only JSON object (`VERIFIED_BACKEND_NUMBERS`) containing the user's verified profile, recent bills, tariff estimate, next-month forecast, solar sizing, and On-Grid vs. Hybrid comparison.
- **Strict Grounding Prompt (`ADVISOR_SYSTEM_PROMPT`, `v1.0`):** Instructs Gemini to explain **only** numbers present verbatim in `VERIFIED_BACKEND_NUMBERS`, never inventing or recalculating any value, and to return both English (`en`) and Pakistani Urdu (`ur`) slices in one call.
- **Zod Schema Enforcement (`advisorBilingualOutputSchema`):**
  ```ts
  {
    en: { summary: string, tips: string[], solarAdvice: string, warnings: string[] },
    ur: { summary: string, tips: string[], solarAdvice: string, warnings: string[] }
  }
  ```
- **Quota & Feedback Loop:** Shares the per-user **20 AI requests/day** limit (`ai_usage`, charged only on success) and records `"Was this helpful?"` votes in the PostgreSQL `feedback` table (`/api/advisor/feedback`).
