import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { billExtractions } from "@/lib/db/schema";
import { getDailyAiQuota, recordAiUsage } from "@/lib/quota";
import { AiServiceError, extractBillFromDocument } from "@/lib/ai";
import { BILL_OCR_PROMPT_VERSION } from "@/lib/prompts";

export const maxDuration = 60;

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

type AllowedMime = "image/jpeg" | "image/png" | "application/pdf";

function detectNormalizedMime(
  declaredType: string,
  fileName: string
): AllowedMime | null {
  const lowerType = declaredType.toLowerCase().trim();
  const lowerName = fileName.toLowerCase().trim();

  if (
    lowerType === "image/jpeg" ||
    lowerType === "image/jpg" ||
    (lowerType === "" &&
      (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")))
  ) {
    return "image/jpeg";
  }

  if (
    lowerType === "image/png" ||
    (lowerType === "" && lowerName.endsWith(".png"))
  ) {
    return "image/png";
  }

  if (
    lowerType === "application/pdf" ||
    (lowerType === "" && lowerName.endsWith(".pdf"))
  ) {
    return "application/pdf";
  }

  return null;
}

function verifyMagicBytes(buf: Buffer, expected: AllowedMime): boolean {
  if (buf.length < 4) return false;

  if (expected === "image/jpeg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }

  if (expected === "image/png") {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }

  if (expected === "application/pdf") {
    // "%PDF"
    return (
      buf[0] === 0x25 &&
      buf[1] === 0x50 &&
      buf[2] === 0x44 &&
      buf[3] === 0x46
    );
  }

  return false;
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  try {
    // 1. Auth check
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to upload and analyze a bill." },
        { status: 401 }
      );
    }

    // 2. Parse multipart form & validate file type, size, and magic bytes BEFORE calling AI
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return NextResponse.json(
        { error: "Invalid multipart file upload request." },
        { status: 400 }
      );
    }

    const uploaded = formData.get("file");
    if (!uploaded || !(uploaded instanceof File)) {
      return NextResponse.json(
        { error: "Please select a JPG, PNG, or PDF bill file to upload." },
        { status: 400 }
      );
    }

    if (uploaded.size === 0) {
      return NextResponse.json(
        { error: "The selected file is empty. Please choose a valid bill." },
        { status: 400 }
      );
    }

    if (uploaded.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        {
          error:
            "File size exceeds the 5 MB maximum limit. Please compress or crop the bill and try again.",
        },
        { status: 400 }
      );
    }

    const normalizedMime = detectNormalizedMime(uploaded.type, uploaded.name);
    if (!normalizedMime) {
      return NextResponse.json(
        {
          error:
            "Unsupported file format. Only JPG, PNG, and PDF files (up to 5 MB) are accepted.",
        },
        { status: 400 }
      );
    }

    const arrayBuffer = await uploaded.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (!verifyMagicBytes(buffer, normalizedMime)) {
      return NextResponse.json(
        {
          error:
            "File signature does not match a valid JPG, PNG, or PDF document. Please upload an authentic image or PDF bill.",
        },
        { status: 400 }
      );
    }

    // 3. Enforce per-user daily limit of 20 AI requests
    const preQuota = await getDailyAiQuota(auth.user.id);
    if (preQuota.remaining <= 0) {
      return NextResponse.json(
        {
          code: "DAILY_LIMIT_REACHED",
          error:
            "Daily limit of 20 AI requests reached. Your quota resets tomorrow — you can still add bills via Manual Entry.",
          quota: preQuota,
        },
        { status: 429 }
      );
    }

    // 4. Call Gemini Vision on the server (with automatic 1x Zod retry inside lib/ai.ts)
    const base64Data = buffer.toString("base64");
    let aiResult;
    try {
      aiResult = await extractBillFromDocument({
        mimeType: normalizedMime,
        base64Data,
      });
    } catch (err) {
      const elapsedMs = Date.now() - startedAt;
      if (err instanceof AiServiceError) {
        console.error(
          `[POST /api/bills/upload] AI extraction failed in ${elapsedMs}ms (code=${err.code}, status=${err.statusCode}): ${err.message}`
        );

        // Count a request against the daily limit ONLY if extraction succeeds
        return NextResponse.json(
          {
            code: err.code,
            error: err.message,
            quota: preQuota,
          },
          { status: err.statusCode }
        );
      }
      throw err;
    }

    const { extraction, modelUsed, promptVersion, attempts } = aiResult;

    const db = await getDb();
    const extractionId = crypto.randomUUID();
    const safeFileName = (uploaded.name || "electricity-bill").slice(0, 155);
    const now = new Date();

    // 5A. Not an electricity bill (do not deduct daily quota)
    if (!extraction.isElectricityBill) {
      console.warn(
        `[POST /api/bills/upload] Rejected non-bill upload: ${extraction.documentSummary}`
      );
      await db.insert(billExtractions).values({
        id: extractionId,
        userId: auth.user.id,
        status: "rejected",
        rejectionReason: "not_a_bill",
        fileName: safeFileName,
        mimeType: normalizedMime,
        fileSizeBytes: uploaded.size,
        model: modelUsed,
        promptVersion: promptVersion || BILL_OCR_PROMPT_VERSION,
        attempts,
        isElectricityBill: false,
        imageQuality: extraction.imageQuality,
        overallConfidence: extraction.overallConfidence,
        extractedJson: JSON.stringify(extraction),
        warningsJson: JSON.stringify(extraction.warnings ?? []),
        createdAt: now,
      });

      return NextResponse.json(
        {
          code: "NOT_A_BILL",
          error: `Not an electricity bill (${extraction.documentSummary}). Please upload a valid LESCO/DISCO electricity bill.`,
          extractionId,
          extraction,
          quota: preQuota,
        },
        { status: 422 }
      );
    }

    // 5B. Unreadable / severely blurry image (do not deduct daily quota)
    const hasAnyCoreField =
      extraction.fields.billingMonth.value !== null ||
      extraction.fields.unitsConsumed.value !== null ||
      extraction.fields.totalAmountPkr.value !== null ||
      extraction.fields.dueDate.value !== null;

    if (
      extraction.imageQuality === "unreadable" ||
      (extraction.imageQuality === "blurry" && !hasAnyCoreField)
    ) {
      console.warn(
        `[POST /api/bills/upload] Rejected blurry/unreadable bill image (quality=${extraction.imageQuality}, confidence=${extraction.overallConfidence})`
      );
      await db.insert(billExtractions).values({
        id: extractionId,
        userId: auth.user.id,
        status: "rejected",
        rejectionReason: "blurry_image",
        fileName: safeFileName,
        mimeType: normalizedMime,
        fileSizeBytes: uploaded.size,
        model: modelUsed,
        promptVersion: promptVersion || BILL_OCR_PROMPT_VERSION,
        attempts,
        isElectricityBill: true,
        imageQuality: extraction.imageQuality,
        overallConfidence: extraction.overallConfidence,
        extractedJson: JSON.stringify(extraction),
        warningsJson: JSON.stringify(extraction.warnings ?? []),
        createdAt: now,
      });

      return NextResponse.json(
        {
          code: "BLURRY_IMAGE",
          error:
            "Image unreadable — the photo is too blurry or low-resolution. Retake in bright lighting with digits in focus, or enter manually.",
          extractionId,
          extraction,
          quota: preQuota,
        },
        { status: 422 }
      );
    }

    // 6. Extraction succeeded! Count 1 request against the user's 20/day limit & store pending_review
    const quota = await recordAiUsage(auth.user.id, "bill_ocr", "success");
    await db.insert(billExtractions).values({
      id: extractionId,
      userId: auth.user.id,
      status: "pending_review",
      rejectionReason: null,
      fileName: safeFileName,
      mimeType: normalizedMime,
      fileSizeBytes: uploaded.size,
      model: modelUsed,
      promptVersion: promptVersion || BILL_OCR_PROMPT_VERSION,
      attempts,
      isElectricityBill: true,
      imageQuality: extraction.imageQuality,
      overallConfidence: extraction.overallConfidence,
      extractedJson: JSON.stringify(extraction),
      warningsJson: JSON.stringify(extraction.warnings ?? []),
      createdAt: now,
    });

    // 7. Return structured data for the Side-by-Side User Review Screen
    console.info(
      `[POST /api/bills/upload] Extraction succeeded in ${
        Date.now() - startedAt
      }ms (model=${modelUsed}, attempts=${attempts}, confidence=${extraction.overallConfidence})`
    );
    return NextResponse.json(
      {
        extractionId,
        modelUsed,
        attempts,
        extraction,
        quota,
      },
      { status: 200 }
    );
  } catch (error) {
    const elapsedMs = Date.now() - startedAt;
    const safeMsg =
      error instanceof Error ? error.message : "Unexpected server exception";
    console.error(
      `[POST /api/bills/upload] Unexpected error after ${elapsedMs}ms: ${safeMsg}`
    );
    return NextResponse.json(
      {
        code: "SERVER_ERROR",
        error: `Unexpected error while analyzing your bill (${safeMsg}). Please try again or use manual bill entry.`,
      },
      { status: 500 }
    );
  }
}
