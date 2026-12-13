import { billOcrOutputSchema, type BillOcrOutput } from "./validators";
import {
  BILL_OCR_PROMPT_VERSION,
  BILL_OCR_SYSTEM_PROMPT,
  buildBillOcrRetryPrompt,
} from "./prompts";

export type AiErrorCode =
  | "MISSING_API_KEY"
  | "INVALID_API_KEY"
  | "MODEL_NOT_FOUND"
  | "PROVIDER_QUOTA"
  | "SERVICE_BUSY"
  | "BAD_IMAGE"
  | "PROVIDER_ERROR"
  | "INVALID_AI_JSON"
  | "TIMEOUT";

export class AiServiceError extends Error {
  code: AiErrorCode;
  statusCode: number;
  retryable: boolean;

  constructor(
    code: AiErrorCode,
    message: string,
    statusCode = 502,
    retryable = false
  ) {
    super(message);
    this.name = "AiServiceError";
    this.code = code;
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

interface GeminiInlineFile {
  mimeType: string;
  base64Data: string;
}

interface CallGeminiArgs {
  systemPrompt: string;
  userPrompt: string;
  file?: GeminiInlineFile;
}

const REQUEST_TIMEOUT_MS = 30_000; // 30 seconds per request
const MAX_TRANSPORT_ATTEMPTS = 3; // Up to 3 attempts total
const RETRY_DELAYS_MS = [2000, 4000]; // 2s, then 4s backoff

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Scrubs API keys so secrets can never appear in server logs or responses. */
export function sanitizeErrorMessage(raw: string, apiKey?: string): string {
  let cleaned = raw || "Unknown AI service error.";
  if (apiKey && apiKey.length > 6) {
    cleaned = cleaned.split(apiKey).join("[REDACTED_KEY]");
  }
  cleaned = cleaned
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_KEY]")
    .replace(/AQ\.[0-9A-Za-z_-]{20,}/g, "[REDACTED_KEY]")
    .replace(/key=[^&\s]+/gi, "key=[REDACTED]");
  return cleaned.trim();
}

function getConfiguredModel(): string {
  const configured = (process.env.GEMINI_MODEL || "").trim();
  const stripped = configured.replace(/^models\//i, "");
  return stripped || "gemini-3.8-flash";
}

function extractJsonObjectString(rawText: string): string {
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new SyntaxError("Model response did not contain a JSON object.");
  }
  return candidate.slice(firstBrace, lastBrace + 1);
}

/**
 * Single HTTP attempt against Gemini with a strict 30-second timeout.
 * Flags 429, 500, 502, 503, 504, and timeouts as retryable;
 * flags 400, 401, 403, and 404 as non-retryable.
 */
async function executeSingleGeminiHttpCall({
  url,
  apiKey,
  model,
  requestBody,
  attemptNumber,
}: {
  url: string;
  apiKey: string;
  model: string;
  requestBody: string;
  attemptNumber: number;
}): Promise<{ rawText: string; modelUsed: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: requestBody,
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      const errBody = (await res.json().catch(() => null)) as {
        error?: { message?: string; status?: string };
      } | null;
      const rawProviderMsg =
        errBody?.error?.message || `HTTP ${res.status} from Gemini API.`;
      const safeDetail = sanitizeErrorMessage(rawProviderMsg, apiKey);

      console.error(
        `[lib/ai] Gemini HTTP ${res.status} (attempt ${attemptNumber}/${MAX_TRANSPORT_ATTEMPTS}, model="${model}"): ${safeDetail}`
      );

      // Non-retryable client / config errors: 400, 401, 403, 404
      if (res.status === 400) {
        if (/API key not valid/i.test(safeDetail)) {
          throw new AiServiceError(
            "INVALID_API_KEY",
            "Gemini API key is invalid. Check GEMINI_API_KEY in .env.local.",
            502,
            false
          );
        }
        throw new AiServiceError(
          "BAD_IMAGE",
          "Image unreadable — please upload a clearer JPG, PNG, or PDF bill.",
          400,
          false
        );
      }

      if (res.status === 401 || res.status === 403) {
        throw new AiServiceError(
          "INVALID_API_KEY",
          "Gemini API key rejected or unauthorized. Check GEMINI_API_KEY in .env.local.",
          502,
          false
        );
      }

      if (res.status === 404) {
        throw new AiServiceError(
          "MODEL_NOT_FOUND",
          `AI model "${model}" not found. Check GEMINI_MODEL in .env.local.`,
          502,
          false
        );
      }

      // Retryable errors: 429, 500, 502, 503, 504
      if (res.status === 429) {
        throw new AiServiceError(
          "PROVIDER_QUOTA",
          "Too many requests, wait a minute and try again.",
          429,
          true
        );
      }

      if (
        res.status === 500 ||
        res.status === 502 ||
        res.status === 503 ||
        res.status === 504
      ) {
        throw new AiServiceError(
          "SERVICE_BUSY",
          "AI service busy, retry in a moment.",
          503,
          true
        );
      }

      throw new AiServiceError(
        "PROVIDER_ERROR",
        `AI service error (HTTP ${res.status}). Please retry.`,
        502,
        false
      );
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        finishReason?: string;
        content?: {
          parts?: Array<{ text?: string; thought?: boolean }>;
        };
      }>;
      promptFeedback?: { blockReason?: string };
    };

    const candidate = json.candidates?.[0];
    const text =
      candidate?.content?.parts
        ?.filter((p) => !p.thought && typeof p.text === "string")
        .map((p) => p.text ?? "")
        .join("")
        .trim() ?? "";

    if (!text) {
      const reason =
        json.promptFeedback?.blockReason ||
        candidate?.finishReason ||
        "empty output";
      console.error(
        `[lib/ai] Gemini returned empty text (attempt ${attemptNumber}/${MAX_TRANSPORT_ATTEMPTS}, model="${model}", reason="${reason}")`
      );

      const blockedOrBadImage =
        Boolean(json.promptFeedback?.blockReason) ||
        candidate?.finishReason === "SAFETY" ||
        candidate?.finishReason === "OTHER";

      if (blockedOrBadImage) {
        throw new AiServiceError(
          "BAD_IMAGE",
          "Image unreadable — please upload a clearer, unobstructed electricity bill.",
          422,
          false
        );
      }

      throw new AiServiceError(
        "SERVICE_BUSY",
        "AI service busy, retry in a moment.",
        503,
        true
      );
    }

    return { rawText: text, modelUsed: model };
  } catch (err) {
    clearTimeout(timer);

    if (err instanceof AiServiceError) {
      throw err;
    }

    if (err instanceof Error && err.name === "AbortError") {
      console.error(
        `[lib/ai] Gemini request timed out after 30s (attempt ${attemptNumber}/${MAX_TRANSPORT_ATTEMPTS}, model="${model}")`
      );
      throw new AiServiceError(
        "TIMEOUT",
        "AI request timed out after 30 seconds. Please retry.",
        504,
        true
      );
    }

    const netMsg = sanitizeErrorMessage(
      err instanceof Error ? err.message : String(err),
      apiKey
    );
    console.error(
      `[lib/ai] Network failure calling Gemini (attempt ${attemptNumber}/${MAX_TRANSPORT_ATTEMPTS}, model="${model}"): ${netMsg}`
    );
    throw new AiServiceError(
      "SERVICE_BUSY",
      "AI service busy or unreachable, retry in a moment.",
      503,
      true
    );
  }
}

/**
 * Calls Gemini with up to 3 attempts (delays: 2s, 4s) on 429, 500, 503, or timeout.
 * Never retries on 400, 401, 403, or 404.
 */
async function callGeminiWithRetry({
  systemPrompt,
  userPrompt,
  file,
}: CallGeminiArgs): Promise<{ rawText: string; modelUsed: string }> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    console.error("[lib/ai] GEMINI_API_KEY is missing in environment.");
    throw new AiServiceError(
      "MISSING_API_KEY",
      "GEMINI_API_KEY is missing on the server. Add it to .env.local and restart.",
      503,
      false
    );
  }

  const model = getConfiguredModel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const userParts: Array<Record<string, unknown>> = [];
  if (file) {
    userParts.push({
      inlineData: {
        mimeType: file.mimeType,
        data: file.base64Data,
      },
    });
  }
  userParts.push({ text: userPrompt });

  const requestBody = JSON.stringify({
    systemInstruction: {
      role: "system",
      parts: [{ text: systemPrompt }],
    },
    contents: [
      {
        role: "user",
        parts: userParts,
      },
    ],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
    },
  });

  let lastError: AiServiceError | null = null;

  for (let attempt = 1; attempt <= MAX_TRANSPORT_ATTEMPTS; attempt++) {
    try {
      return await executeSingleGeminiHttpCall({
        url,
        apiKey,
        model,
        requestBody,
        attemptNumber: attempt,
      });
    } catch (err) {
      const aiErr =
        err instanceof AiServiceError
          ? err
          : new AiServiceError(
              "PROVIDER_ERROR",
              "AI service busy, retry.",
              503,
              false
            );
      lastError = aiErr;

      const canRetry = aiErr.retryable && attempt < MAX_TRANSPORT_ATTEMPTS;
      if (!canRetry) {
        throw aiErr;
      }

      const delayMs = RETRY_DELAYS_MS[attempt - 1] ?? 4000;
      console.warn(
        `[lib/ai] Transient error (${aiErr.code}) on attempt ${attempt}/${MAX_TRANSPORT_ATTEMPTS}. Waiting ${delayMs}ms before retry...`
      );
      await sleep(delayMs);
    }
  }

  throw (
    lastError ??
    new AiServiceError("SERVICE_BUSY", "AI service busy, retry.", 503, false)
  );
}

export async function extractBillFromDocument(file: GeminiInlineFile): Promise<{
  extraction: BillOcrOutput;
  modelUsed: string;
  promptVersion: string;
  attempts: number;
}> {
  let firstIssue = "Invalid JSON structure";

  // Schema pass 1 (with built-in transport retry for 429/500/503/timeout)
  const firstCall = await callGeminiWithRetry({
    systemPrompt: BILL_OCR_SYSTEM_PROMPT,
    userPrompt:
      "Extract visible Pakistani electricity bill fields from this uploaded document into the required JSON structure. Return null for any field not clearly visible.",
    file,
  });

  try {
    const jsonStr = extractJsonObjectString(firstCall.rawText);
    const parsedJson = JSON.parse(jsonStr);
    const validated = billOcrOutputSchema.safeParse(parsedJson);
    if (validated.success) {
      return {
        extraction: validated.data,
        modelUsed: firstCall.modelUsed,
        promptVersion: BILL_OCR_PROMPT_VERSION,
        attempts: 1,
      };
    }
    firstIssue = validated.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    console.warn(
      `[lib/ai] Pass 1 JSON failed Zod validation (${firstIssue}). Retrying schema repair once...`
    );
  } catch (err) {
    firstIssue = err instanceof Error ? err.message : "Malformed JSON syntax";
    console.warn(
      `[lib/ai] Pass 1 failed JSON parsing (${firstIssue}). Retrying schema repair once...`
    );
  }

  // Schema repair retry once if JSON/Zod failed
  const retryCall = await callGeminiWithRetry({
    systemPrompt: BILL_OCR_SYSTEM_PROMPT,
    userPrompt: buildBillOcrRetryPrompt(firstIssue),
    file,
  });

  let secondIssue = "Invalid JSON structure";
  try {
    const jsonStr = extractJsonObjectString(retryCall.rawText);
    const parsedJson = JSON.parse(jsonStr);
    const validated = billOcrOutputSchema.safeParse(parsedJson);
    if (validated.success) {
      return {
        extraction: validated.data,
        modelUsed: retryCall.modelUsed,
        promptVersion: BILL_OCR_PROMPT_VERSION,
        attempts: 2,
      };
    }
    secondIssue = validated.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
  } catch (err) {
    secondIssue = err instanceof Error ? err.message : "Malformed JSON syntax";
  }

  console.error(
    `[lib/ai] Schema repair retry also failed JSON/Zod validation: ${secondIssue}`
  );
  throw new AiServiceError(
    "BAD_IMAGE",
    "Image unreadable — could not extract reliable bill fields. Try a clearer photo or manual entry.",
    422,
    false
  );
}
