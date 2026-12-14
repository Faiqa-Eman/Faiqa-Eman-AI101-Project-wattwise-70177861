# WattWise Testing & Evaluation Plan

This document provides the end-to-end functional, security, AI validation, and responsive UI test plan for **WattWise**, along with ready-to-fill **Test-Case** and **OCR Field Accuracy** evaluation tables for final project submission.

---

## 1. Testing Scope & Environments

- **Local Development:** `npm run dev` (`http://localhost:3000`) against Neon PostgreSQL (or local PGlite fallback when no PostgreSQL URL is set).
- **Production Build Check:** `npm run build` (`node scripts/migrate-and-seed.mjs && next build`) verifying TypeScript compilation, ESLint rules, and zero `.data` local file writes.
- **Cloud Production:** Vercel deployment connected to Neon Serverless PostgreSQL (`DATABASE_URL` / `POSTGRES_URL`) and Google Gemini (`GEMINI_API_KEY`, `GEMINI_MODEL`).
- **Pre-Seeded Evaluator Account:** `ahsan@wattwise.pk` / `Password123!` (Lahore, `LESCO`, `10 Marla`, `1050 sq. ft.` roof, 6 sample bills `2026-07`..`2026-12`).

---

## 2. Functional, Security & AI Test-Case Table Template

Fill in the **Actual Result** and **Status (`PASS` / `FAIL`)** columns when executing final verification on the live Vercel URL.

| Test ID | Module / Route | Test Scenario & Input | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **TC-01** | Auth (`POST /api/auth/register`) | Register new user with valid email & 8+ char password | `201 Created`, `bcryptjs` hash stored, `household_profiles` row created, `wattwise_session` HTTP-only cookie set, redirected to `/dashboard` | *(Record result)* | `[ ]` |
| **TC-02** | Auth (`POST /api/auth/login`) | Login with wrong password or unregistered email | `401 Unauthorized` with generic `"Invalid email or password."` (no account enumeration) | *(Record result)* | `[ ]` |
| **TC-03** | Edge Protection (`middleware.ts`) | Visit `/dashboard`, `/bills`, `/estimator`, `/solar`, `/compare`, or `/advisor` while logged out | Redirected (`307`) to `/login?callbackUrl=<path>` | *(Record result)* | `[ ]` |
| **TC-04** | Per-User Isolation (`/api/bills/[id]`) | User B attempts `GET`, `PUT`, or `DELETE` on a bill ID owned by User A | `404 Not Found`; User A's bill remains untouched in PostgreSQL | *(Record result)* | `[ ]` |
| **TC-05** | Manual Bill (`POST /api/bills`) | Submit bill with negative units (`-10`) or invalid month (`2026-15`) | `400 Bad Request` returned by server-side Zod `manualBillSchema` | *(Record result)* | `[ ]` |
| **TC-06** | Duplicate Month (`POST /api/bills`) | Submit second manual bill for an existing `(userId, billingMonth)` | `409 Conflict` instructing user to edit or replace existing bill | *(Record result)* | `[ ]` |
| **TC-07** | Bill OCR Upload (`POST /api/bills/upload`) | Upload clear LESCO JPG/PNG/PDF bill (`<= 5 MB`) | Browser resizes image to `<= 1280 px` (`0.7` JPEG), Gemini extracts visible fields with confidence badges, status=`pending_review` (not yet in `bills`), 1 quota deducted | *(Record result)* | `[ ]` |
| **TC-08** | Bill OCR File Guard (`POST /api/bills/upload`) | Upload `> 5 MB` file or `.exe`/`.txt` renamed to `.jpg` | Rejected with `400 Bad Request` via size check / binary magic-byte check before calling Gemini; `0` quota deducted | *(Record result)* | `[ ]` |
| **TC-09** | Bill OCR Non-Bill / Blurry (`/bills/upload`) | Upload random non-bill photo or unreadable blurry image | `422 Unprocessable Entity` (`NOT_A_BILL` or `BLURRY_IMAGE`) with clear UI alert; `0` quota deducted | *(Record result)* | `[ ]` |
| **TC-10** | Human-in-the-Loop Confirm (`POST /api/bills/confirm`) | Edit 1 extracted field on Review Screen, click **Confirm**, then click **"Was this correct?"** | Bill saved to `bills` (`source='ocr'`), `fields_corrected_count = 1` & `user_feedback` recorded in `bill_extractions` | *(Record result)* | `[ ]` |
| **TC-11** | Daily AI Quota (`lib/quota.ts`) | Exceed 20 successful AI requests (OCR + Advisor) in one UTC day | 21st request blocked with `429 DAILY_LIMIT_REACHED`; Manual Bill Entry & calculators remain usable | *(Record result)* | `[ ]` |
| **TC-12** | Tariff Engine (`/estimator`, `POST /api/tariffs/calculate`) | Calculate `200 kWh` vs `210 kWh` on `LESCO A-1a` schedules | Progressive slabs, fixed charges, tax %, and PTV fee match DB `tariffs` row; `> 200` warning & `ESTIMATE` badge shown | *(Record result)* | `[ ]` |
| **TC-13** | Forecast Minimum Gate (`/dashboard`, `GET /api/predict`) | View dashboard for a new account with `0`, `1`, or `2` saved bills | Shows clear `"At least 3 saved bills required"` message (`X / 3 Bills Saved`) without crashing | *(Record result)* | `[ ]` |
| **TC-14** | Forecast & Alerts (`/dashboard`) | Login as `ahsan@wattwise.pk` (6 bills `2026-07`..`2026-12`) | Displays `2027-01` forecast (`kWh` + estimated `PKR`), History + Forecast chart, and High-Consumption / 200-Unit Alert Card linking to `/advisor` | *(Record result)* | `[ ]` |
| **TC-15** | Solar Estimator (`/solar`, `GET/POST /api/solar/estimate`) | Calculate solar sizing for Lahore household (`PR = 0.75`) | Uses NASA POWER daily `ALLSKY_SFC_SW_DWN` (or 5s stored fallback), outputs `kW`, `550 W` panel count, roof needed vs profile roof, yearly `kWh`, assumptions box, and `"Not a Site Survey"` badge | *(Record result)* | `[ ]` |
| **TC-16** | On-Grid vs. Hybrid (`/compare`, `GET/POST /api/solar/compare`) | Compare On-Grid and Hybrid systems | Side-by-side cards + Recharts bar chart using DB `equipment` prices & tariff savings; notes On-Grid has `0 hrs` outage backup; saves row in `solar_estimates` | *(Record result)* | `[ ]` |
| **TC-17** | Bilingual AI Advisor (`/advisor`, `POST /api/advisor`) | Generate AI advice and toggle **English ↔ اردو (Urdu)** | Zod-validated `{ summary, tips[], solarAdvice, warnings[] }` in both languages; cites **only** verified backend numbers; Urdu renders RTL; `"Was this helpful?"` saves to `feedback` | *(Record result)* | `[ ]` |
| **TC-18** | Responsive Layout (`360 px` & `1440 px`) | Inspect all pages at `360 px` mobile width and `1440 px` desktop width | Desktop shows top pill navbar; mobile shows fixed bottom navigation bar; readable contrast everywhere, no horizontal overflow | *(Record result)* | `[ ]` |

---

## 3. Bill Vision OCR Accuracy Evaluation Table Template

Use this table to benchmark Gemini Vision (`BILL_OCR_PROMPT_VERSION = "bill-ocr-v1.1"`) across **10–15 real or sample Pakistani electricity bills** (clear daylight photos, tilted photos, PDF e-bills, partially cropped bills, and blurry stress-test images).

### 3.1 Per-Bill Field Extraction Log

Mark each field `✓` (exact match), `✗` (wrong value), `∅-OK` (correctly returned `null` because field was not visible), or `∅-MISS` (returned `null` even though field was visible).

| Sample # | DISCO & Format (JPG/PNG/PDF) | Image Quality | `billingMonth` (`YYYY-MM`) | `unitsConsumed` (`kWh`) | `totalAmountPkr` (`PKR`) | `dueDate` (`YYYY-MM-DD`) | `tariffCategory` | Meter Readings (`prev` / `curr`) | Overall Confidence (`0..1`) | Fields Corrected (`0..7`) | `"Was this correct?"` Feedback |Latency (`ms`) |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **B-01** | LESCO (PDF e-bill) | Clear | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `0.__` | `__` | `Yes / No` | `____ ms` |
| **B-02** | LESCO (Phone JPG, daylight) | Clear | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `0.__` | `__` | `Yes / No` | `____ ms` |
| **B-03** | LESCO (Phone JPG, slight angle) | Acceptable | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `0.__` | `__` | `Yes / No` | `____ ms` |
| **B-04** | LESCO (Phone PNG, folded crease) | Acceptable | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `0.__` | `__` | `Yes / No` | `____ ms` |
| **B-05** | IESCO / FESCO (JPG) | Clear | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `0.__` | `__` | `Yes / No` | `____ ms` |
| **B-06** | MEPCO / GEPCO (JPG) | Acceptable | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `0.__` | `__` | `Yes / No` | `____ ms` |
| **B-07** | K-Electric (PDF / PNG) | Clear | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `0.__` | `__` | `Yes / No` | `____ ms` |
| **B-08** | Cropped Bill (readings cut off) | Acceptable | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `∅-OK?` | `0.__` | `__` | `Yes / No` | `____ ms` |
| **B-09** | Low-light / Blurry Bill | Blurry | *Expected `422 BLURRY_IMAGE` or low-confidence warning* | — | — | — | — | — | `0.__` | — | — | `____ ms` |
| **B-10** | Non-Bill Photo (receipt/desk) | Clear | *Expected `422 NOT_A_BILL` (`isElectricityBill: false`)* | — | — | — | — | — | `0.00` | — | — | `____ ms` |

### 3.2 Aggregate OCR Accuracy Metrics Summary

Compute these metrics from the table above (or directly from the PostgreSQL `bill_extractions` table):

| Metric | Formula | Target | Measured Value |
| :--- | :--- | :---: | :---: |
| **Zero-Edit Bill Accuracy (%)** | $\frac{\text{Confirmed bills with } \texttt{fields\_corrected\_count = 0}}{\text{Total confirmed bills}} \times 100$ | $\ge 80\%$ on clear bills | `____ %` |
| **Field-Level Exact Match (%)** | $\frac{\text{Correctly extracted visible fields}}{\text{Total visible fields across test bills}} \times 100$ | $\ge 90\%$ on core 4 fields | `____ %` |
| **Hallucination Rate on Missing Fields (%)** | $\frac{\text{Non-visible fields where model guessed a non-null value}}{\text{Total non-visible fields}} \times 100$ | $0\%$ | `____ %` |
| **Non-Bill Rejection Accuracy (%)** | $\frac{\text{Non-bill uploads rejected with } \texttt{isElectricityBill = false}}{\text{Total non-bill uploads}} \times 100$ | $100\%$ | `____ %` |
| **User-Reported Satisfaction (%)** | $\frac{\text{Extractions rated } \texttt{user\_feedback = 'correct'}}{\text{Total extractions with feedback}} \times 100$ | $\ge 85\%$ | `____ %` |

### SQL Query to Pull Live OCR Accuracy Metrics from PostgreSQL

```sql
SELECT
  COUNT(*) FILTER (WHERE status = 'confirmed') AS confirmed_bills,
  COUNT(*) FILTER (WHERE status = 'confirmed' AND fields_corrected_count = 0) AS zero_edit_bills,
  ROUND(AVG(fields_corrected_count) FILTER (WHERE status = 'confirmed')::numeric, 2) AS avg_fields_edited,
  ROUND(AVG(overall_confidence) FILTER (WHERE status = 'confirmed')::numeric, 3) AS avg_confidence,
  COUNT(*) FILTER (WHERE user_feedback = 'correct') AS feedback_correct,
  COUNT(*) FILTER (WHERE user_feedback = 'incorrect') AS feedback_incorrect,
  COUNT(*) FILTER (WHERE status = 'rejected') AS rejected_uploads
FROM bill_extractions;
```
