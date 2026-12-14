import {
  advisorBilingualOutputSchema,
  billOcrOutputSchema,
  type AdvisorBilingualOutput,
  type BillOcrOutput,
} from "./validators";
import {
  ADVISOR_PROMPT_VERSION,
  ADVISOR_SYSTEM_PROMPT,
  BILL_OCR_PROMPT_VERSION,
  BILL_OCR_SYSTEM_PROMPT,
  buildAdvisorRetryPrompt,
  buildAdvisorUserPrompt,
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
  deadlineMs: number;
  maxOutputTokens?: number;
}

const REQUEST_TIMEOUT_MS = 25_000; // 25 seconds max per attempt
const TOTAL_BUDGET_MS = 54_000; // Keep total under Vercel 60s maxDuration
const MAX_ATTEMPTS = 2; // Max 2 attempts total (25s + 2s + 25s = 52s < 60s)
const RETRY_DELAY_MS = 2_000;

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

function buildThinkingConfig(
  model: string,
  disableThinkingField = false
): Record<string, unknown> | undefined {
  if (disableThinkingField) return undefined;
  if (/^gemini-3/i.test(model)) {
    return { thinkingLevel: "LOW" };
  }
  if (/^gemini-2\.5/i.test(model)) {
    return { thinkingBudget: 0 };
  }
  return undefined;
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

async function executeSingleGeminiHttpCall({
  url,
  apiKey,
  model,
  requestBody,
  attemptNumber,
  timeoutMs,
}: {
  url: string;
  apiKey: string;
  model: string;
  requestBody: string;
  attemptNumber: number;
  timeoutMs: number;
}): Promise<{
  rawText: string;
  modelUsed: string;
  unsupportedThinking?: boolean;
}> {
  const attemptStart = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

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
    const elapsedMs = Date.now() - attemptStart;

    if (!res.ok) {
      const errBody = (await res.json().catch(() => null)) as {
        error?: { message?: string; status?: string };
      } | null;
      const rawProviderMsg =
        errBody?.error?.message || `HTTP ${res.status} from Gemini API.`;
      const safeDetail = sanitizeErrorMessage(rawProviderMsg, apiKey);

      console.error(
        `[lib/ai] Gemini HTTP ${res.status} in ${elapsedMs}ms (attempt ${attemptNumber}/${MAX_ATTEMPTS}, model="${model}"): ${safeDetail}`
      );

      if (
        res.status === 400 &&
        /thinkingConfig|thinkingLevel|thinkingBudget|Thinking level/i.test(
          safeDetail
        )
      ) {
        return {
          rawText: "",
          modelUsed: model,
          unsupportedThinking: true,
        };
      }

      // Non-retryable client / config errors: 400, 401, 403, 404
      if (res.status === 400) {
        if (/API key not valid/i.test(safeDetail)) {
          throw new AiServiceError(
            "INVALID_API_KEY",
            "Gemini API key is invalid. Check GEMINI_API_KEY.",
            502,
            false
          );
        }
        throw new AiServiceError(
          "BAD_IMAGE",
          `Image unreadable (${safeDetail}).`,
          400,
          false
        );
      }

      if (res.status === 401 || res.status === 403) {
        throw new AiServiceError(
          "INVALID_API_KEY",
          `Gemini API key rejected (${safeDetail}).`,
          502,
          false
        );
      }

      if (res.status === 404) {
        throw new AiServiceError(
          "MODEL_NOT_FOUND",
          `AI model "${model}" not found (${safeDetail}).`,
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
        `AI service error (HTTP ${res.status}): ${safeDetail}`,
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
      usageMetadata?: { thoughtsTokenCount?: number; totalTokenCount?: number };
    };

    const candidate = json.candidates?.[0];
    const text =
      candidate?.content?.parts
        ?.filter((p) => !p.thought && typeof p.text === "string")
        .map((p) => p.text ?? "")
        .join("")
        .trim() ?? "";

    console.info(
      `[lib/ai] Gemini HTTP 200 in ${elapsedMs}ms (attempt ${attemptNumber}/${MAX_ATTEMPTS}, model="${model}", finish=${
        candidate?.finishReason ?? "n/a"
      }, thoughtTokens=${json.usageMetadata?.thoughtsTokenCount ?? 0})`
    );

    if (!text) {
      const reason =
        json.promptFeedback?.blockReason ||
        candidate?.finishReason ||
        "empty output";
      console.error(
        `[lib/ai] Gemini returned empty text in ${elapsedMs}ms (model="${model}", reason="${reason}")`
      );

      const blockedOrBadImage =
        Boolean(json.promptFeedback?.blockReason) ||
        candidate?.finishReason === "SAFETY" ||
        candidate?.finishReason === "OTHER";

      if (blockedOrBadImage) {
        throw new AiServiceError(
          "BAD_IMAGE",
          "Image unreadable — please upload a clearer electricity bill.",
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
    const elapsedMs = Date.now() - attemptStart;

    if (err instanceof AiServiceError) {
      throw err;
    }

    if (err instanceof Error && err.name === "AbortError") {
      console.error(
        `[lib/ai] Gemini request timed out after ${elapsedMs}ms (limit=${timeoutMs}ms, attempt ${attemptNumber}/${MAX_ATTEMPTS}, model="${model}")`
      );
      throw new AiServiceError(
        "TIMEOUT",
        "AI request timed out (25s). Please retry with a clearer, smaller image.",
        504,
        true
      );
    }

    const netMsg = sanitizeErrorMessage(
      err instanceof Error ? err.message : String(err),
      apiKey
    );
    console.error(
      `[lib/ai] Network error after ${elapsedMs}ms (attempt ${attemptNumber}/${MAX_ATTEMPTS}, model="${model}"): ${netMsg}`
    );
    throw new AiServiceError(
      "SERVICE_BUSY",
      `AI service busy or unreachable (${netMsg}). Please retry.`,
      503,
      true
    );
  }
}

function buildRequestBody({
  systemPrompt,
  userPrompt,
  file,
  model,
  disableThinkingField,
  maxOutputTokens = 1500,
}: {
  systemPrompt: string;
  userPrompt: string;
  file?: GeminiInlineFile;
  model: string;
  disableThinkingField: boolean;
  maxOutputTokens?: number;
}): string {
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

  const thinkingConfig = buildThinkingConfig(model, disableThinkingField);

  return JSON.stringify({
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
      maxOutputTokens,
      responseMimeType: "application/json",
      ...(thinkingConfig ? { thinkingConfig } : {}),
    },
  });
}

async function callGeminiWithRetry({
  systemPrompt,
  userPrompt,
  file,
  deadlineMs,
  maxOutputTokens = 1500,
}: CallGeminiArgs): Promise<{
  rawText: string;
  modelUsed: string;
  attemptsUsed: number;
}> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    console.error("[lib/ai] GEMINI_API_KEY is missing in environment.");
    throw new AiServiceError(
      "MISSING_API_KEY",
      "GEMINI_API_KEY is missing on the server.",
      503,
      false
    );
  }

  const model = getConfiguredModel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  let disableThinkingField = false;
  let lastError: AiServiceError | null = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const remainingBudget = deadlineMs - Date.now();
    if (remainingBudget < 3000) {
      throw (
        lastError ??
        new AiServiceError(
          "TIMEOUT",
          "AI request timed out before completing. Please retry.",
          504,
          false
        )
      );
    }

    const timeoutMs = Math.min(REQUEST_TIMEOUT_MS, remainingBudget);
    const requestBody = buildRequestBody({
      systemPrompt,
      userPrompt,
      file,
      model,
      disableThinkingField,
      maxOutputTokens,
    });

    try {
      const result = await executeSingleGeminiHttpCall({
        url,
        apiKey,
        model,
        requestBody,
        attemptNumber: attempt,
        timeoutMs,
      });

      if (result.unsupportedThinking && !disableThinkingField) {
        disableThinkingField = true;
        const fallbackBody = buildRequestBody({
          systemPrompt,
          userPrompt,
          file,
          model,
          disableThinkingField: true,
          maxOutputTokens,
        });
        const retryResult = await executeSingleGeminiHttpCall({
          url,
          apiKey,
          model,
          requestBody: fallbackBody,
          attemptNumber: attempt,
          timeoutMs: Math.min(REQUEST_TIMEOUT_MS, Math.max(4000, deadlineMs - Date.now())),
        });
        return {
          rawText: retryResult.rawText,
          modelUsed: retryResult.modelUsed,
          attemptsUsed: attempt,
        };
      }

      return {
        rawText: result.rawText,
        modelUsed: result.modelUsed,
        attemptsUsed: attempt,
      };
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

      const canRetry =
        aiErr.retryable &&
        attempt < MAX_ATTEMPTS &&
        deadlineMs - Date.now() > RETRY_DELAY_MS + 5000;

      if (!canRetry) {
        throw aiErr;
      }

      console.warn(
        `[lib/ai] Transient error (${aiErr.code}) on attempt ${attempt}/${MAX_ATTEMPTS}. Retrying in ${RETRY_DELAY_MS}ms...`
      );
      await sleep(RETRY_DELAY_MS);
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
  const pipelineStart = Date.now();
  const deadlineMs = pipelineStart + TOTAL_BUDGET_MS;
  let firstIssue = "Invalid JSON structure";

  const firstCall = await callGeminiWithRetry({
    systemPrompt: BILL_OCR_SYSTEM_PROMPT,
    userPrompt:
      "Return ONLY the JSON object for visible fields on this Pakistani electricity bill. No explanations. Use null if a field is not clearly visible.",
    file,
    deadlineMs,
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
        attempts: firstCall.attemptsUsed,
      };
    }
    firstIssue = validated.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    console.warn(
      `[lib/ai] Pass 1 failed Zod schema after ${
        Date.now() - pipelineStart
      }ms (${firstIssue}).`
    );
  } catch (err) {
    firstIssue = err instanceof Error ? err.message : "Malformed JSON syntax";
    console.warn(
      `[lib/ai] Pass 1 failed JSON parse after ${
        Date.now() - pipelineStart
      }ms (${firstIssue}).`
    );
  }

  // Only attempt schema-repair retry if we haven't already used 2 HTTP calls and still have time budget
  if (firstCall.attemptsUsed < MAX_ATTEMPTS && deadlineMs - Date.now() >= 8000) {
    const retryCall = await callGeminiWithRetry({
      systemPrompt: BILL_OCR_SYSTEM_PROMPT,
      userPrompt: buildBillOcrRetryPrompt(firstIssue),
      file,
      deadlineMs,
    });

    try {
      const jsonStr = extractJsonObjectString(retryCall.rawText);
      const parsedJson = JSON.parse(jsonStr);
      const validated = billOcrOutputSchema.safeParse(parsedJson);
      if (validated.success) {
        return {
          extraction: validated.data,
          modelUsed: retryCall.modelUsed,
          promptVersion: BILL_OCR_PROMPT_VERSION,
          attempts: firstCall.attemptsUsed + retryCall.attemptsUsed,
        };
      }
      firstIssue = validated.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
    } catch (err) {
      firstIssue = err instanceof Error ? err.message : "Malformed JSON syntax";
    }
  }

  console.error(
    `[lib/ai] Extraction failed JSON/Zod validation after ${
      Date.now() - pipelineStart
    }ms: ${firstIssue}`
  );
  throw new AiServiceError(
    "BAD_IMAGE",
    "Image unreadable — could not extract reliable bill fields. Try a clearer photo or manual entry.",
    422,
    false
  );
}

/**
 * Generates bilingual (English + Urdu) energy and solar advice strictly explaining
 * pre-computed backend numbers without inventing or recalculating any values.
 */
export async function generateBilingualEnergyAdvice(
  verifiedNumbersPayload: Record<string, unknown>
): Promise<{
  advice: AdvisorBilingualOutput;
  modelUsed: string;
  promptVersion: string;
  attempts: number;
}> {
  const pipelineStart = Date.now();
  const deadlineMs = pipelineStart + TOTAL_BUDGET_MS;
  const serializedPayload = JSON.stringify(verifiedNumbersPayload);
  let firstIssue = "Invalid advisor JSON structure";

  const firstCall = await callGeminiWithRetry({
    systemPrompt: ADVISOR_SYSTEM_PROMPT,
    userPrompt: buildAdvisorUserPrompt(serializedPayload),
    deadlineMs,
    maxOutputTokens: 2800,
  });

  try {
    const jsonStr = extractJsonObjectString(firstCall.rawText);
    const parsedJson = JSON.parse(jsonStr);
    const validated = advisorBilingualOutputSchema.safeParse(parsedJson);
    if (validated.success) {
      return {
        advice: validated.data,
        modelUsed: firstCall.modelUsed,
        promptVersion: ADVISOR_PROMPT_VERSION,
        attempts: firstCall.attemptsUsed,
      };
    }
    firstIssue = validated.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    console.warn(
      `[lib/ai] Advisor pass 1 failed Zod schema after ${
        Date.now() - pipelineStart
      }ms (${firstIssue}).`
    );
  } catch (err) {
    firstIssue = err instanceof Error ? err.message : "Malformed JSON syntax";
    console.warn(
      `[lib/ai] Advisor pass 1 failed JSON parse after ${
        Date.now() - pipelineStart
      }ms (${firstIssue}).`
    );
  }

  if (firstCall.attemptsUsed < MAX_ATTEMPTS && deadlineMs - Date.now() >= 8000) {
    const retryCall = await callGeminiWithRetry({
      systemPrompt: ADVISOR_SYSTEM_PROMPT,
      userPrompt: buildAdvisorRetryPrompt(serializedPayload, firstIssue),
      deadlineMs,
      maxOutputTokens: 2800,
    });

    try {
      const jsonStr = extractJsonObjectString(retryCall.rawText);
      const parsedJson = JSON.parse(jsonStr);
      const validated = advisorBilingualOutputSchema.safeParse(parsedJson);
      if (validated.success) {
        return {
          advice: validated.data,
          modelUsed: retryCall.modelUsed,
          promptVersion: ADVISOR_PROMPT_VERSION,
          attempts: firstCall.attemptsUsed + retryCall.attemptsUsed,
        };
      }
      firstIssue = validated.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
    } catch (err) {
      firstIssue = err instanceof Error ? err.message : "Malformed JSON syntax";
    }
  }

  console.error(
    `[lib/ai] Advisor failed JSON/Zod validation after ${
      Date.now() - pipelineStart
    }ms: ${firstIssue}`
  );
  throw new AiServiceError(
    "INVALID_AI_JSON",
    "AI advisor returned an incomplete response. Please click Generate Advice to retry.",
    502,
    false
  );
}
