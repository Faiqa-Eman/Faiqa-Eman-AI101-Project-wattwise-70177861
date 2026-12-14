export const BILL_OCR_PROMPT_VERSION = "bill-ocr-v1.1";

export const BILL_OCR_SYSTEM_PROMPT = `Extract visible fields from a Pakistani household electricity bill (LESCO, IESCO, FESCO, MEPCO, GEPCO, PESCO, K-Electric, QESCO, HESCO, SEPCO).
Output JSON ONLY. No explanations, no prose, no markdown fences.

RULES:
1. If NOT an electricity bill, set "isElectricityBill": false, all field "value" to null, "confidence" to 0, and a short 10-word "documentSummary".
2. Set "imageQuality" to "clear" | "acceptable" | "blurry" | "unreadable".
3. Extract ONLY visibly printed digits/text. NEVER guess or calculate missing fields: if unreadable or absent, set "value": null and "confidence": 0.
4. Formats:
   - "billingMonth": "YYYY-MM" (e.g. "DEC 26" -> "2026-12") or null.
   - "unitsConsumed": integer billed kWh units or null.
   - "totalAmountPkr": number payable within due date (no commas) or null.
   - "dueDate": "YYYY-MM-DD" or null.
   - "tariffCategory": { "value": exact printed string or null, "mappedCode": "A-1a_protected" | "A-1a_unprotected" | "A-1b_tou" | null, "confidence": 0..1 }.
   - "previousReading" & "currentReading": integer meter reading or null.

EXACT JSON SCHEMA:
{"isElectricityBill":true,"imageQuality":"clear","documentSummary":"LESCO residential bill Dec 2026","discoDetected":"LESCO","overallConfidence":0.95,"warnings":[],"fields":{"billingMonth":{"value":"2026-12","rawText":"DEC 26","confidence":0.97},"unitsConsumed":{"value":230,"rawText":"230","confidence":0.96},"totalAmountPkr":{"value":10490,"rawText":"10,490","confidence":0.95},"dueDate":{"value":"2026-12-24","rawText":"24 DEC 26","confidence":0.94},"tariffCategory":{"value":"A-1a(01)","mappedCode":"A-1a_unprotected","confidence":0.91},"previousReading":{"value":14210,"rawText":"14210","confidence":0.89},"currentReading":{"value":14440,"rawText":"14440","confidence":0.89}}}`;

export function buildBillOcrRetryPrompt(validationIssue: string): string {
  return `JSON ONLY, no explanations. Fix schema issue (${validationIssue}). Use "YYYY-MM" or null for billingMonth, "YYYY-MM-DD" or null for dueDate, integers or null for units/readings, number or null for totalAmountPkr, and 0..1 for confidence. Never guess; use null if not visible.`;
}
