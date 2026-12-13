import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getCurrentAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { bills, billExtractions } from "@/lib/db/schema";
import {
  confirmBillExtractionSchema,
  formatZodError,
  type BillOcrOutput,
} from "@/lib/validators";
import { formatBillingMonth } from "@/lib/format";

function computeCorrectedFields(
  original: BillOcrOutput | null,
  confirmed: {
    billingMonth: string;
    unitsConsumed: number;
    totalAmountPkr: number;
    dueDate: string;
    tariffCategory: string;
    previousReading: number | null;
    currentReading: number | null;
  }
): string[] {
  if (!original) return [];
  const diffs: string[] = [];

  if (original.fields.billingMonth.value !== confirmed.billingMonth) {
    diffs.push("billingMonth");
  }
  if (original.fields.unitsConsumed.value !== confirmed.unitsConsumed) {
    diffs.push("unitsConsumed");
  }
  if (
    original.fields.totalAmountPkr.value === null ||
    Math.abs(original.fields.totalAmountPkr.value - confirmed.totalAmountPkr) >
      0.5
  ) {
    diffs.push("totalAmountPkr");
  }
  if (original.fields.dueDate.value !== confirmed.dueDate) {
    diffs.push("dueDate");
  }
  if (
    original.fields.tariffCategory.mappedCode !== null &&
    original.fields.tariffCategory.mappedCode !== confirmed.tariffCategory
  ) {
    diffs.push("tariffCategory");
  }
  if ((original.fields.previousReading.value ?? null) !== confirmed.previousReading) {
    diffs.push("previousReading");
  }
  if ((original.fields.currentReading.value ?? null) !== confirmed.currentReading) {
    diffs.push("currentReading");
  }

  return diffs;
}

export async function POST(req: Request) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to confirm and save this bill." },
        { status: 401 }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const parsed = confirmBillExtractionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const db = await getDb();

    // Strict per-user ownership check on the extraction record
    const foundExtractions = await db
      .select()
      .from(billExtractions)
      .where(
        and(
          eq(billExtractions.id, data.extractionId),
          eq(billExtractions.userId, auth.user.id)
        )
      )
      .limit(1);

    const extractionRow = foundExtractions[0];
    if (!extractionRow) {
      return NextResponse.json(
        { error: "Extraction session not found." },
        { status: 404 }
      );
    }

    let originalParsed: BillOcrOutput | null = null;
    try {
      originalParsed = JSON.parse(extractionRow.extractedJson) as BillOcrOutput;
    } catch {
      originalParsed = null;
    }

    const chosenTariff = data.tariffCategory ?? auth.profile.tariffCategory;
    const chosenDisco =
      originalParsed?.discoDetected &&
      originalParsed.discoDetected.length <= 40
        ? originalParsed.discoDetected
        : auth.profile.disco;

    // Check existing bill for the same user + billingMonth
    const existingBills = await db
      .select()
      .from(bills)
      .where(
        and(
          eq(bills.userId, auth.user.id),
          eq(bills.billingMonth, data.billingMonth)
        )
      )
      .limit(1);

    if (existingBills[0] && !data.overwriteExisting) {
      return NextResponse.json(
        {
          code: "DUPLICATE_MONTH",
          error: `A bill for ${formatBillingMonth(
            data.billingMonth
          )} already exists in your history. Enable "Replace existing bill for this month" or adjust the billing month to confirm.`,
        },
        { status: 409 }
      );
    }

    const now = new Date();
    const roundedAmount = Math.round(data.totalAmountPkr * 100) / 100;
    let savedBillId: string;

    if (existingBills[0] && data.overwriteExisting) {
      savedBillId = existingBills[0].id;
      await db
        .update(bills)
        .set({
          unitsConsumed: data.unitsConsumed,
          totalAmountPkr: roundedAmount,
          dueDate: data.dueDate,
          notes: data.notes ?? "",
          disco: chosenDisco,
          tariffCategory: chosenTariff,
          tariffText:
            data.tariffText ??
            originalParsed?.fields.tariffCategory.value ??
            null,
          previousReading: data.previousReading ?? null,
          currentReading: data.currentReading ?? null,
          source: "ocr",
          verificationStatus: "verified",
          ocrConfidence: extractionRow.overallConfidence,
          extractionId: extractionRow.id,
          updatedAt: now,
        })
        .where(
          and(eq(bills.id, savedBillId), eq(bills.userId, auth.user.id))
        );
    } else {
      savedBillId = crypto.randomUUID();
      await db.insert(bills).values({
        id: savedBillId,
        userId: auth.user.id,
        billingMonth: data.billingMonth,
        unitsConsumed: data.unitsConsumed,
        totalAmountPkr: roundedAmount,
        dueDate: data.dueDate,
        notes: data.notes ?? "",
        disco: chosenDisco,
        tariffCategory: chosenTariff,
        tariffText:
          data.tariffText ??
          originalParsed?.fields.tariffCategory.value ??
          null,
        previousReading: data.previousReading ?? null,
        currentReading: data.currentReading ?? null,
        source: "ocr",
        verificationStatus: "verified",
        ocrConfidence: extractionRow.overallConfidence,
        fileUrl: null,
        extractionId: extractionRow.id,
        createdAt: now,
        updatedAt: now,
      });
    }

    const correctedFields = computeCorrectedFields(originalParsed, {
      billingMonth: data.billingMonth,
      unitsConsumed: data.unitsConsumed,
      totalAmountPkr: roundedAmount,
      dueDate: data.dueDate,
      tariffCategory: chosenTariff,
      previousReading: data.previousReading ?? null,
      currentReading: data.currentReading ?? null,
    });

    const explicitFeedback =
      typeof data.wasCorrect === "boolean"
        ? data.wasCorrect
          ? "correct"
          : "incorrect"
        : extractionRow.userFeedback;

    await db
      .update(billExtractions)
      .set({
        status: "confirmed",
        confirmedBillId: savedBillId,
        correctedFieldsJson: JSON.stringify(correctedFields),
        fieldsCorrectedCount: correctedFields.length,
        userFeedback: explicitFeedback,
        feedbackAt:
          typeof data.wasCorrect === "boolean"
            ? now
            : extractionRow.feedbackAt,
        confirmedAt: now,
      })
      .where(
        and(
          eq(billExtractions.id, extractionRow.id),
          eq(billExtractions.userId, auth.user.id)
        )
      );

    const savedRows = await db
      .select()
      .from(bills)
      .where(and(eq(bills.id, savedBillId), eq(bills.userId, auth.user.id)))
      .limit(1);

    return NextResponse.json(
      {
        bill: savedRows[0],
        extractionSummary: {
          extractionId: extractionRow.id,
          correctedFields,
          fieldsCorrectedCount: correctedFields.length,
          hadUserCorrections: correctedFields.length > 0,
          userFeedback: explicitFeedback ?? null,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[POST /api/bills/confirm] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to confirm and save this bill right now." },
      { status: 500 }
    );
  }
}
