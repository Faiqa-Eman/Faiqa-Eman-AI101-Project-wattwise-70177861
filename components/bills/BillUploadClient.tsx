"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Eye,
  FilePlus2,
  FileText,
  History,
  ImageIcon,
  Loader2,
  RotateCcw,
  ScanLine,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { TARIFF_CATEGORIES } from "@/lib/constants";
import type { BillOcrOutput } from "@/lib/validators";
import type { DailyAiQuota } from "@/lib/quota";
import type { BillRecord } from "@/lib/db/schema";
import { formatBillingMonth, formatPkr } from "@/lib/format";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED_MIMES = ["image/jpeg", "image/jpg", "image/png", "application/pdf"];
const MAX_IMAGE_WIDTH_PX = 1280;
const JPEG_QUALITY = 0.7;

/**
 * Resizes uploaded JPG/PNG images in the browser to max 1280px wide
 * and compresses them to JPEG (~0.7 quality) before sending to the backend.
 * PDF files are passed through untouched.
 */
async function prepareBillFileForUpload(file: File): Promise<File> {
  const lowerName = file.name.toLowerCase();
  const isPdf =
    file.type === "application/pdf" || lowerName.endsWith(".pdf");
  if (isPdf) {
    return file;
  }

  return new Promise<File>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;
        if (!origW || !origH) {
          resolve(file);
          return;
        }

        const scale =
          origW > MAX_IMAGE_WIDTH_PX ? MAX_IMAGE_WIDTH_PX / origW : 1;
        const targetW = Math.max(1, Math.round(origW * scale));
        const targetH = Math.max(1, Math.round(origH * scale));

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(file);
          return;
        }

        // Fill white background so transparent PNGs stay readable when converted to JPEG
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size === 0) {
              resolve(file);
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, "") || "bill";
            const compressed = new File([blob], `${baseName}.jpg`, {
              type: "image/jpeg",
              lastModified: Date.now(),
            });
            resolve(compressed);
          },
          "image/jpeg",
          JPEG_QUALITY
        );
      } catch {
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

interface BillUploadClientProps {
  initialQuota: DailyAiQuota;
  defaultTariffCategory: string;
  disco: string;
  city: string;
}

interface ConfirmedState {
  bill: BillRecord;
  extractionId: string;
  fieldsCorrectedCount: number;
  correctedFields: string[];
}

function ConfidenceBadge({
  value,
  confidence,
}: {
  value: unknown;
  confidence: number;
}) {
  if (value === null || value === undefined || value === "") {
    return (
      <span className="inline-flex items-center rounded-full border border-ww-border bg-ww-elevated px-2.5 py-0.5 text-[11px] font-semibold text-ww-secondary">
        Not visible (null)
      </span>
    );
  }

  const pct = Math.round(confidence * 100);
  if (confidence >= 0.85) {
    return (
      <span className="inline-flex items-center rounded-full border border-ww-ink/15 bg-ww-lime px-2.5 py-0.5 text-[11px] font-bold text-ww-ink tabular-nums">
        {pct}% High
      </span>
    );
  }

  if (confidence >= 0.6) {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-300 bg-ww-amber-bg px-2.5 py-0.5 text-[11px] font-bold text-amber-950 tabular-nums">
        {pct}% Medium · Verify
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-full border border-red-300 bg-ww-danger-bg px-2.5 py-0.5 text-[11px] font-bold text-red-900 tabular-nums">
      {pct}% Low · Check carefully
    </span>
  );
}

export function BillUploadClient({
  initialQuota,
  defaultTariffCategory,
  disco,
  city,
}: BillUploadClientProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [quota, setQuota] = useState<DailyAiQuota>(initialQuota);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);

  // Upload & extraction state
  const [analyzing, setAnalyzing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [rejectionKind, setRejectionKind] = useState<
    "NOT_A_BILL" | "BLURRY_IMAGE" | null
  >(null);

  // Active review state
  const [extractionId, setExtractionId] = useState<string | null>(null);
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<number>(1);
  const [extraction, setExtraction] = useState<BillOcrOutput | null>(null);

  // Editable review form state
  const [billingMonth, setBillingMonth] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [unitsConsumed, setUnitsConsumed] = useState("");
  const [totalAmountPkr, setTotalAmountPkr] = useState("");
  const [tariffCategory, setTariffCategory] = useState(defaultTariffCategory);
  const [tariffText, setTariffText] = useState("");
  const [previousReading, setPreviousReading] = useState("");
  const [currentReading, setCurrentReading] = useState("");
  const [notes, setNotes] = useState("");
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [needsOverwritePrompt, setNeedsOverwritePrompt] = useState(false);

  // Confirm & feedback state
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [confirmedState, setConfirmedState] = useState<ConfirmedState | null>(
    null
  );

  // "Was this correct?" feedback state
  const [wasCorrect, setWasCorrect] = useState<boolean | null>(null);
  const [feedbackComment, setFeedbackComment] = useState("");
  const [feedbackSaving, setFeedbackSaving] = useState(false);
  const [feedbackSaved, setFeedbackSaved] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  // Clean up object URL on unmount or file change
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function resetAll() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setZoomed(false);
    setAnalyzing(false);
    setUploadError(null);
    setErrorCode(null);
    setRejectionKind(null);
    setExtractionId(null);
    setModelUsed(null);
    setExtraction(null);
    setConfirmError(null);
    setConfirmedState(null);
    setNeedsOverwritePrompt(false);
    setOverwriteExisting(false);
    setWasCorrect(null);
    setFeedbackComment("");
    setFeedbackSaved(false);
    setFeedbackError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleFileChosen(file: File | undefined | null) {
    setUploadError(null);
    setErrorCode(null);
    setRejectionKind(null);
    setExtraction(null);
    setExtractionId(null);
    setConfirmedState(null);
    setConfirmError(null);
    setWasCorrect(null);
    setFeedbackSaved(false);

    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const validType =
      ACCEPTED_MIMES.includes(file.type.toLowerCase()) ||
      lowerName.endsWith(".jpg") ||
      lowerName.endsWith(".jpeg") ||
      lowerName.endsWith(".png") ||
      lowerName.endsWith(".pdf");

    if (!validType) {
      setUploadError(
        "Unsupported file format. Please choose a JPG, PNG, or PDF file only."
      );
      return;
    }

    if (file.size > MAX_BYTES) {
      setUploadError(
        `This file is ${(file.size / (1024 * 1024)).toFixed(
          2
        )} MB. Maximum allowed file size is 5 MB.`
      );
      return;
    }

    if (file.size === 0) {
      setUploadError("The selected file is empty.");
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const nextUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(nextUrl);
    setZoomed(false);
  }

  function populateReviewForm(ocr: BillOcrOutput) {
    setBillingMonth(ocr.fields.billingMonth.value ?? "");
    setDueDate(ocr.fields.dueDate.value ?? "");
    setUnitsConsumed(
      ocr.fields.unitsConsumed.value !== null
        ? String(ocr.fields.unitsConsumed.value)
        : ""
    );
    setTotalAmountPkr(
      ocr.fields.totalAmountPkr.value !== null
        ? String(ocr.fields.totalAmountPkr.value)
        : ""
    );
    setTariffCategory(
      ocr.fields.tariffCategory.mappedCode ?? defaultTariffCategory
    );
    setTariffText(ocr.fields.tariffCategory.value ?? "");
    setPreviousReading(
      ocr.fields.previousReading.value !== null
        ? String(ocr.fields.previousReading.value)
        : ""
    );
    setCurrentReading(
      ocr.fields.currentReading.value !== null
        ? String(ocr.fields.currentReading.value)
        : ""
    );
    setNotes(
      ocr.discoDetected
        ? `Extracted via AI OCR (${ocr.discoDetected})`
        : "Extracted via AI OCR"
    );
    setNeedsOverwritePrompt(false);
    setOverwriteExisting(false);
  }

  async function handleAnalyzeBill() {
    if (!selectedFile) {
      setUploadError("Please select a JPG, PNG, or PDF bill first.");
      return;
    }

    setAnalyzing(true);
    setUploadError(null);
    setErrorCode(null);
    setRejectionKind(null);

    try {
      const preparedFile = await prepareBillFileForUpload(selectedFile);
      const formData = new FormData();
      formData.append("file", preparedFile);

      const res = await fetch("/api/bills/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (data.quota) {
        setQuota(data.quota);
      }

      if (!res.ok) {
        const code = (data.code as string | undefined) ?? null;
        setErrorCode(code);
        if (
          code === "NOT_A_BILL" ||
          code === "BLURRY_IMAGE" ||
          code === "BAD_IMAGE"
        ) {
          setRejectionKind(
            code === "NOT_A_BILL" ? "NOT_A_BILL" : "BLURRY_IMAGE"
          );
        }
        setUploadError(
          data.error ||
            "AI service busy, retry or enter the bill manually."
        );
        setAnalyzing(false);
        return;
      }

      setExtractionId(data.extractionId);
      setModelUsed(data.modelUsed ?? null);
      setAttempts(data.attempts ?? 1);
      setExtraction(data.extraction);
      populateReviewForm(data.extraction);
      setAnalyzing(false);
    } catch {
      setUploadError(
        "Network error while uploading bill. Please check your connection and try again."
      );
      setAnalyzing(false);
    }
  }

  async function submitFeedbackChoice(
    choice: boolean,
    optionalComment?: string
  ) {
    const targetId = confirmedState?.extractionId ?? extractionId;
    setWasCorrect(choice);
    setFeedbackError(null);

    if (!targetId) return;

    setFeedbackSaving(true);
    try {
      const res = await fetch(`/api/bills/extractions/${targetId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wasCorrect: choice,
          comment: optionalComment ?? feedbackComment,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedbackError(data.error || "Could not record feedback.");
        setFeedbackSaving(false);
        return;
      }
      setFeedbackSaved(true);
      setFeedbackSaving(false);
    } catch {
      setFeedbackError("Network error while saving feedback.");
      setFeedbackSaving(false);
    }
  }

  async function handleConfirmAndSave(e: React.FormEvent) {
    e.preventDefault();
    if (!extractionId) return;

    setConfirmError(null);
    setConfirming(true);

    try {
      const res = await fetch("/api/bills/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          extractionId,
          billingMonth,
          dueDate,
          unitsConsumed:
            unitsConsumed.trim() === "" ? undefined : Number(unitsConsumed),
          totalAmountPkr:
            totalAmountPkr.trim() === "" ? undefined : Number(totalAmountPkr),
          tariffCategory,
          tariffText,
          previousReading:
            previousReading.trim() === "" ? null : Number(previousReading),
          currentReading:
            currentReading.trim() === "" ? null : Number(currentReading),
          notes,
          overwriteExisting,
          wasCorrect: wasCorrect === null ? undefined : wasCorrect,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409 && data.code === "DUPLICATE_MONTH") {
          setNeedsOverwritePrompt(true);
        }
        setConfirmError(
          data.error || "Please check all required fields before confirming."
        );
        setConfirming(false);
        return;
      }

      setConfirmedState({
        bill: data.bill,
        extractionId,
        fieldsCorrectedCount:
          data.extractionSummary?.fieldsCorrectedCount ?? 0,
        correctedFields: data.extractionSummary?.correctedFields ?? [],
      });
      setConfirming(false);
      router.refresh();
    } catch {
      setConfirmError("Network error while confirming bill. Please try again.");
      setConfirming(false);
    }
  }

  const isPdf =
    selectedFile?.type === "application/pdf" ||
    selectedFile?.name.toLowerCase().endsWith(".pdf");

  // Detect per-field user edits during review
  const editedFlags = extraction
    ? {
        billingMonth:
          (extraction.fields.billingMonth.value ?? "") !== billingMonth,
        dueDate: (extraction.fields.dueDate.value ?? "") !== dueDate,
        unitsConsumed:
          (extraction.fields.unitsConsumed.value !== null
            ? String(extraction.fields.unitsConsumed.value)
            : "") !== unitsConsumed.trim(),
        totalAmountPkr:
          (extraction.fields.totalAmountPkr.value !== null
            ? String(extraction.fields.totalAmountPkr.value)
            : "") !== totalAmountPkr.trim(),
        previousReading:
          (extraction.fields.previousReading.value !== null
            ? String(extraction.fields.previousReading.value)
            : "") !== previousReading.trim(),
        currentReading:
          (extraction.fields.currentReading.value !== null
            ? String(extraction.fields.currentReading.value)
            : "") !== currentReading.trim(),
      }
    : null;

  return (
    <div className="space-y-6">
      {/* Daily AI Quota Strip */}
      <div className="ww-card flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-ww-ink/15 bg-ww-lime text-ww-ink">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-ww-text">
              Gemini Vision Bill Scanner · {city} ({disco})
            </p>
            <p className="text-xs text-ww-secondary">
              Extracts only visible fields (missing fields return{" "}
              <code className="rounded bg-ww-elevated px-1 py-0.5 font-semibold text-ww-text">
                null
              </code>
              ) · Nothing saves until you review &amp; confirm.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold tabular-nums ${
              quota.remaining === 0
                ? "border-red-300 bg-ww-danger-bg text-red-900"
                : quota.remaining <= 4
                ? "border-amber-300 bg-ww-amber-bg text-amber-950"
                : "border-ww-ink/15 bg-ww-lime text-ww-ink"
            }`}
          >
            <span>
              {quota.remaining} / {quota.limit} AI Requests Remaining Today
            </span>
          </span>
        </div>
      </div>

      {/* =====================================================================
          STAGE C: CONFIRMED & SAVED SUCCESS VIEW
         ===================================================================== */}
      {confirmedState && (
        <div className="ww-card space-y-6 p-6 sm:p-8">
          <div className="flex flex-col items-start justify-between gap-4 border-b border-ww-border pb-5 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-ww-ink/15 bg-ww-lime text-ww-ink">
                <CheckCircle2 className="h-6 w-6" />
              </span>
              <div>
                <span className="text-xs font-bold uppercase tracking-widest text-ww-secondary">
                  Verified &amp; Saved to PostgreSQL
                </span>
                <h2 className="ww-heading-display mt-1 text-2xl sm:text-3xl">
                  {formatBillingMonth(confirmedState.bill.billingMonth)}{" "}
                  <span className="ww-serif-accent">confirmed.</span>
                </h2>
                <p className="mt-1 text-sm text-ww-secondary">
                  <strong>
                    {confirmedState.bill.unitsConsumed.toLocaleString()} kWh
                  </strong>{" "}
                  ·{" "}
                  <strong>
                    {formatPkr(confirmedState.bill.totalAmountPkr)}
                  </strong>{" "}
                  · Due {confirmedState.bill.dueDate} ·{" "}
                  {confirmedState.fieldsCorrectedCount === 0
                    ? "Saved with 0 field edits needed"
                    : `${confirmedState.fieldsCorrectedCount} field(s) edited during review`}
                </p>
              </div>
            </div>
          </div>

          {/* "Was this correct?" Accuracy Feedback Box */}
          <div className="rounded-2xl border border-ww-border bg-ww-canvas/80 p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-bold text-ww-text">
                  Was this AI extraction correct?
                </p>
                <p className="mt-0.5 text-xs text-ww-secondary">
                  Your answer is stored with the extraction log to measure real
                  OCR accuracy.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={feedbackSaving}
                  onClick={() => submitFeedbackChoice(true)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold transition-all ${
                    wasCorrect === true
                      ? "border-ww-ink bg-ww-lime text-ww-ink shadow-xs"
                      : "border-ww-border-strong bg-ww-card text-ww-text hover:border-ww-ink"
                  }`}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  <span>Yes, accurate</span>
                </button>

                <button
                  type="button"
                  disabled={feedbackSaving}
                  onClick={() => submitFeedbackChoice(false)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold transition-all ${
                    wasCorrect === false
                      ? "border-amber-500 bg-ww-amber-bg text-amber-950 shadow-xs"
                      : "border-ww-border-strong bg-ww-card text-ww-text hover:border-ww-ink"
                  }`}
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                  <span>No, I had to fix values</span>
                </button>
              </div>
            </div>

            {feedbackSaved && (
              <p className="mt-3 text-xs font-bold text-ww-text">
                ✓ Thank you! Extraction accuracy feedback saved.
              </p>
            )}
            {feedbackError && (
              <p className="mt-3 text-xs font-semibold text-ww-danger">
                {feedbackError}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={resetAll}
              className="ww-btn-primary"
            >
              <ScanLine className="h-4 w-4" />
              <span>Scan Another Bill</span>
            </button>
            <Link href="/bills" className="ww-btn-secondary">
              <History className="h-4 w-4" />
              <span>View Bill History</span>
            </Link>
            <Link href="/dashboard" className="ww-btn-secondary">
              <span>Open Dashboard Charts</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      )}

      {/* =====================================================================
          STAGE A: UPLOAD & PREVIEW SCREEN (before extraction succeeds)
         ===================================================================== */}
      {!confirmedState && !extraction && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Dropzone & Trigger */}
          <div className="ww-card space-y-5 p-6 sm:p-8 lg:col-span-6">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-ww-secondary">
                Step 1 · Select Bill Document
              </span>
              <h2 className="mt-1 font-display text-2xl font-black uppercase tracking-tight text-ww-text">
                Upload Electricity Bill
              </h2>
              <p className="mt-1 text-sm text-ww-secondary">
                Accepted formats: <strong>JPG, PNG, or PDF</strong> · Maximum
                size: <strong>5 MB</strong>.
              </p>
            </div>

            {/* Quota exhausted banner */}
            {quota.remaining === 0 && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-2xl border border-red-300 bg-ww-danger-bg p-4 text-sm text-red-900"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-ww-danger" />
                <div>
                  <p className="font-bold">
                    Daily limit of {quota.limit} AI requests reached
                  </p>
                  <p className="mt-0.5 text-xs">
                    Your AI quota resets at midnight UTC. You can still record
                    bills right now via{" "}
                    <Link
                      href="/bills/new"
                      className="font-bold underline hover:opacity-80"
                    >
                      Manual Bill Entry
                    </Link>
                    .
                  </p>
                </div>
              </div>
            )}

            {/* Specialized Blurry / Not-a-Bill / General Error Alert */}
            {uploadError && (
              <div
                role="alert"
                className={`rounded-2xl border p-4 text-sm ${
                  rejectionKind === "BLURRY_IMAGE" ||
                  rejectionKind === "NOT_A_BILL"
                    ? "border-amber-300 bg-ww-amber-bg text-amber-950"
                    : "border-red-300 bg-ww-danger-bg text-red-900"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {rejectionKind ? (
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-ww-amber" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-ww-danger" />
                  )}
                  <div className="space-y-1">
                    <p className="font-bold">
                      {rejectionKind === "NOT_A_BILL"
                        ? "Not an electricity bill"
                        : rejectionKind === "BLURRY_IMAGE" ||
                          errorCode === "BAD_IMAGE"
                        ? "Image unreadable"
                        : errorCode === "PROVIDER_QUOTA"
                        ? "Too many requests, wait a minute"
                        : errorCode === "DAILY_LIMIT_REACHED"
                        ? "Daily limit of 20 AI requests reached"
                        : errorCode === "SERVICE_BUSY" ||
                          errorCode === "PROVIDER_ERROR"
                        ? "AI service busy, retry"
                        : errorCode === "TIMEOUT"
                        ? "Request timed out (25s) — retry"
                        : errorCode === "MODEL_NOT_FOUND"
                        ? "AI model not found (check GEMINI_MODEL)"
                        : errorCode === "MISSING_API_KEY" ||
                          errorCode === "INVALID_API_KEY"
                        ? "Gemini API key invalid or missing"
                        : "Could not analyze upload"}
                    </p>
                    <p className="text-xs leading-relaxed">{uploadError}</p>
                    <div className="pt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-full border border-ww-ink/20 bg-ww-card px-3 py-1 text-xs font-bold text-ww-text hover:bg-ww-lime"
                      >
                        Choose Different File
                      </button>
                      <Link
                        href="/bills/new"
                        className="rounded-full border border-ww-ink/20 bg-ww-card px-3 py-1 text-xs font-bold text-ww-text hover:bg-ww-elevated"
                      >
                        Enter Bill Manually
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Dropzone */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (analyzing) return;
                const dropped = e.dataTransfer.files?.[0];
                handleFileChosen(dropped);
              }}
              onClick={() => {
                if (!analyzing) fileInputRef.current?.click();
              }}
              className={`cursor-pointer rounded-[22px] border-2 border-dashed p-8 text-center transition-all ${
                selectedFile
                  ? "border-ww-ink bg-ww-lime/25"
                  : "border-ww-border-strong bg-ww-input hover:border-ww-ink hover:bg-ww-elevated/50"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                onChange={(e) => handleFileChosen(e.target.files?.[0])}
                className="hidden"
              />

              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-ww-ink/15 bg-ww-lime text-ww-ink">
                <Upload className="h-6 w-6" />
              </div>

              {selectedFile ? (
                <div className="mt-4">
                  <p className="font-bold text-ww-text break-all">
                    {selectedFile.name}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-ww-secondary tabular-nums">
                    {(selectedFile.size / 1024).toFixed(1)} KB ·{" "}
                    {isPdf ? "PDF Document" : "Bill Image"} · Click to replace
                  </p>
                </div>
              ) : (
                <div className="mt-4">
                  <p className="text-base font-bold text-ww-text">
                    Drop your bill here, or click to browse
                  </p>
                  <p className="mt-1 text-xs text-ww-secondary">
                    Supports LESCO &amp; Pakistani DISCO bills in JPG, PNG, or
                    PDF (max 5 MB)
                  </p>
                </div>
              )}
            </div>

            {/* Loading Progress Card */}
            {analyzing ? (
              <div className="rounded-2xl border border-ww-ink/15 bg-ww-lime/35 p-5">
                <div className="flex items-center gap-3">
                  <Loader2 className="h-5 w-5 animate-spin text-ww-ink" />
                  <div>
                    <p className="text-sm font-bold text-ww-ink">
                      Analyzing bill with Google Gemini Vision...
                    </p>
                    <p className="text-xs text-ww-secondary">
                      Validating file signature, reading visible digits, and
                      verifying structured JSON with Zod.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  disabled={!selectedFile || quota.remaining === 0}
                  onClick={handleAnalyzeBill}
                  className="ww-btn-primary flex-1 py-3"
                >
                  <ScanLine className="h-4 w-4" />
                  <span>Extract Bill Fields with AI</span>
                </button>
                {selectedFile && (
                  <button
                    type="button"
                    onClick={resetAll}
                    className="ww-btn-secondary px-5 py-3"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Right: Live Preview or Empty Preview State */}
          <div className="ww-card flex flex-col justify-between p-6 sm:p-8 lg:col-span-6">
            <div className="flex items-center justify-between border-b border-ww-border pb-3">
              <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ww-secondary">
                <Eye className="h-4 w-4 text-ww-text" />
                <span>Uploaded Bill Preview</span>
              </span>
              {previewUrl && !isPdf && (
                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  className="inline-flex items-center gap-1 rounded-full border border-ww-border-strong bg-ww-canvas px-3 py-1 text-xs font-bold text-ww-text hover:bg-ww-lime"
                >
                  {zoomed ? (
                    <>
                      <ZoomOut className="h-3.5 w-3.5" />
                      <span>Fit</span>
                    </>
                  ) : (
                    <>
                      <ZoomIn className="h-3.5 w-3.5" />
                      <span>Zoom</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {!previewUrl ? (
              <div className="my-auto flex min-h-[280px] flex-col items-center justify-center py-10 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-ww-border bg-ww-canvas text-ww-secondary">
                  <ImageIcon className="h-6 w-6" />
                </div>
                <p className="mt-4 text-base font-bold text-ww-text">
                  No bill selected yet
                </p>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-ww-secondary">
                  Choose a clear photo or PDF of your electricity bill on the
                  left to preview it here before running AI extraction.
                </p>
              </div>
            ) : isPdf ? (
              <div className="mt-4 space-y-3">
                <iframe
                  src={previewUrl}
                  title="Uploaded PDF Bill Preview"
                  className="h-[380px] w-full rounded-2xl border border-ww-border bg-ww-canvas"
                />
                <div className="flex items-center justify-between text-xs text-ww-secondary">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-ww-text">
                    <FileText className="h-4 w-4" />
                    PDF Preview Ready
                  </span>
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-ww-text underline"
                  >
                    <span>Open full PDF</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ) : (
              <div className="mt-4 max-h-[420px] overflow-auto rounded-2xl border border-ww-border bg-ww-canvas p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Selected electricity bill preview"
                  className={`mx-auto rounded-xl transition-transform duration-200 ${
                    zoomed ? "w-[165%] max-w-none" : "max-h-[390px] w-auto"
                  }`}
                />
              </div>
            )}

            <div className="mt-4 rounded-2xl border border-ww-border bg-ww-canvas/75 px-4 py-3 text-xs text-ww-secondary">
              <strong className="text-ww-text">Tip for highest accuracy:</strong>{" "}
              Ensure Billing Month, Units Consumed, Due Date, and Payable Within
              Due Date are flat, well-lit, and uncropped.
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          STAGE B: SIDE-BY-SIDE REVIEW & CONFIRM SCREEN
         ===================================================================== */}
      {!confirmedState && extraction && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left Column: Sticky Bill Preview + Extraction Metadata */}
          <div className="ww-card space-y-4 p-5 sm:p-6 lg:sticky lg:top-24 lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ww-border pb-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-widest text-ww-secondary">
                  Uploaded Bill Document
                </span>
                <p className="text-sm font-bold text-ww-text truncate max-w-[230px]">
                  {selectedFile?.name ?? "Electricity Bill"}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {!isPdf && previewUrl && (
                  <button
                    type="button"
                    onClick={() => setZoomed((z) => !z)}
                    className="inline-flex items-center gap-1 rounded-full border border-ww-border-strong bg-ww-canvas px-3 py-1 text-xs font-bold text-ww-text hover:bg-ww-lime"
                  >
                    {zoomed ? (
                      <>
                        <ZoomOut className="h-3.5 w-3.5" />
                        <span>Fit</span>
                      </>
                    ) : (
                      <>
                        <ZoomIn className="h-3.5 w-3.5" />
                        <span>Zoom</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex items-center gap-1 rounded-full border border-ww-border-strong bg-ww-card px-3 py-1 text-xs font-bold text-ww-secondary hover:border-ww-ink hover:text-ww-text"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>New File</span>
                </button>
              </div>
            </div>

            {previewUrl &&
              (isPdf ? (
                <div className="space-y-2">
                  <iframe
                    src={previewUrl}
                    title="PDF Bill Review Preview"
                    className="h-[460px] w-full rounded-2xl border border-ww-border bg-ww-canvas"
                  />
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-bold text-ww-text underline"
                  >
                    <span>Open PDF in full tab</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              ) : (
                <div className="max-h-[500px] overflow-auto rounded-2xl border border-ww-border bg-ww-canvas p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Uploaded electricity bill for side-by-side verification"
                    className={`mx-auto rounded-xl ${
                      zoomed ? "w-[175%] max-w-none" : "w-full h-auto"
                    }`}
                  />
                </div>
              ))}

            {/* AI Extraction Metadata Strip */}
            <div className="rounded-2xl border border-ww-border bg-ww-canvas/80 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ww-secondary">
                  Overall AI Confidence
                </span>
                <span className="rounded-full border border-ww-ink/15 bg-ww-lime px-2.5 py-0.5 font-bold text-ww-ink tabular-nums">
                  {Math.round(extraction.overallConfidence * 100)}%
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ww-secondary">
                  Image Legibility
                </span>
                <span className="font-bold capitalize text-ww-text">
                  {extraction.imageQuality}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ww-secondary">
                  Model / Validation
                </span>
                <span className="font-semibold text-ww-text">
                  {modelUsed ?? "Gemini Vision"} · Zod Verified
                  {attempts > 1 ? " (1 Retry)" : ""}
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Editable Review Form + Per-Field Confidence + Feedback + Confirm */}
          <form
            onSubmit={handleConfirmAndSave}
            className="ww-card space-y-6 p-6 sm:p-8 lg:col-span-7"
            noValidate
          >
            <div className="border-b border-ww-border pb-4">
              <span className="inline-block rounded-full border border-ww-ink/15 bg-ww-lime px-3 py-1 text-xs font-bold uppercase tracking-wider text-ww-ink">
                Step 2 · Human Review Required
              </span>
              <h2 className="ww-heading-display mt-3 text-2xl sm:text-3xl">
                REVIEW &amp; CONFIRM{" "}
                <span className="ww-serif-accent">extracted bill.</span>
              </h2>
              <p className="mt-1 text-sm text-ww-secondary">
                {extraction.documentSummary}. Compare each extracted value
                against your bill preview on the left, edit any field if needed,
                and press <strong>Confirm &amp; Save</strong>.
              </p>
            </div>

            {/* Blurry or AI Warnings Banner */}
            {(extraction.imageQuality === "blurry" ||
              (extraction.warnings && extraction.warnings.length > 0)) && (
              <div className="rounded-2xl border border-amber-300 bg-ww-amber-bg p-4 text-xs text-amber-950 space-y-1.5">
                <p className="flex items-center gap-1.5 font-bold text-sm">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-ww-amber" />
                  <span>
                    {extraction.imageQuality === "blurry"
                      ? "Parts of this image look blurry — please double-check every digit"
                      : "Please verify flagged details"}
                  </span>
                </p>
                {extraction.warnings?.map((w, idx) => (
                  <p key={idx} className="pl-5 leading-relaxed">
                    • {w}
                  </p>
                ))}
              </div>
            )}

            {confirmError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-red-300 bg-ww-danger-bg p-4 text-sm font-medium text-red-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-ww-danger" />
                <span>{confirmError}</span>
              </div>
            )}

            {needsOverwritePrompt && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-amber-300 bg-ww-amber-bg p-4 text-xs font-semibold text-amber-950">
                <input
                  type="checkbox"
                  checked={overwriteExisting}
                  onChange={(e) => setOverwriteExisting(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#0A0A0A]"
                />
                <span>
                  Replace the existing saved bill for{" "}
                  <strong>{formatBillingMonth(billingMonth)}</strong> with these
                  confirmed values.
                </span>
              </label>
            )}

            {/* Core Bill Fields Grid */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              {/* 1. Billing Month */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <label
                    htmlFor="review-month"
                    className="text-sm font-bold text-ww-text"
                  >
                    Billing Month <span className="text-ww-danger">*</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    {editedFlags?.billingMonth && (
                      <span className="rounded-full bg-ww-ink px-2 py-0.5 text-[10px] font-bold text-ww-lime">
                        Edited
                      </span>
                    )}
                    <ConfidenceBadge
                      value={extraction.fields.billingMonth.value}
                      confidence={extraction.fields.billingMonth.confidence}
                    />
                  </div>
                </div>
                <input
                  id="review-month"
                  type="month"
                  required
                  value={billingMonth}
                  onChange={(e) => setBillingMonth(e.target.value)}
                  className="ww-input mt-1.5"
                />
                <p className="mt-1 text-[11px] text-ww-secondary">
                  {extraction.fields.billingMonth.rawText
                    ? `Printed on bill: "${extraction.fields.billingMonth.rawText}"`
                    : "Not visible on bill — please select month"}
                </p>
              </div>

              {/* 2. Due Date */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <label
                    htmlFor="review-due"
                    className="text-sm font-bold text-ww-text"
                  >
                    Due Date <span className="text-ww-danger">*</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    {editedFlags?.dueDate && (
                      <span className="rounded-full bg-ww-ink px-2 py-0.5 text-[10px] font-bold text-ww-lime">
                        Edited
                      </span>
                    )}
                    <ConfidenceBadge
                      value={extraction.fields.dueDate.value}
                      confidence={extraction.fields.dueDate.confidence}
                    />
                  </div>
                </div>
                <input
                  id="review-due"
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="ww-input mt-1.5"
                />
                <p className="mt-1 text-[11px] text-ww-secondary">
                  {extraction.fields.dueDate.rawText
                    ? `Printed on bill: "${extraction.fields.dueDate.rawText}"`
                    : "Not visible on bill — please enter due date"}
                </p>
              </div>

              {/* 3. Units Consumed */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <label
                    htmlFor="review-units"
                    className="text-sm font-bold text-ww-text"
                  >
                    Units Consumed (kWh) <span className="text-ww-danger">*</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    {editedFlags?.unitsConsumed && (
                      <span className="rounded-full bg-ww-ink px-2 py-0.5 text-[10px] font-bold text-ww-lime">
                        Edited
                      </span>
                    )}
                    <ConfidenceBadge
                      value={extraction.fields.unitsConsumed.value}
                      confidence={extraction.fields.unitsConsumed.confidence}
                    />
                  </div>
                </div>
                <input
                  id="review-units"
                  type="number"
                  min={0}
                  max={50000}
                  step={1}
                  required
                  placeholder="Enter billed kWh units"
                  value={unitsConsumed}
                  onChange={(e) => setUnitsConsumed(e.target.value)}
                  className="ww-input mt-1.5"
                />
                <p className="mt-1 text-[11px] text-ww-secondary">
                  {extraction.fields.unitsConsumed.rawText
                    ? `Printed on bill: "${extraction.fields.unitsConsumed.rawText}"`
                    : "Not visible on bill — enter total units"}
                </p>
              </div>

              {/* 4. Total Payable Amount */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <label
                    htmlFor="review-amount"
                    className="text-sm font-bold text-ww-text"
                  >
                    Total Amount (PKR) <span className="text-ww-danger">*</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    {editedFlags?.totalAmountPkr && (
                      <span className="rounded-full bg-ww-ink px-2 py-0.5 text-[10px] font-bold text-ww-lime">
                        Edited
                      </span>
                    )}
                    <ConfidenceBadge
                      value={extraction.fields.totalAmountPkr.value}
                      confidence={extraction.fields.totalAmountPkr.confidence}
                    />
                  </div>
                </div>
                <input
                  id="review-amount"
                  type="number"
                  min={0}
                  max={10000000}
                  step="0.01"
                  required
                  placeholder="Payable within due date (Rs.)"
                  value={totalAmountPkr}
                  onChange={(e) => setTotalAmountPkr(e.target.value)}
                  className="ww-input mt-1.5"
                />
                <p className="mt-1 text-[11px] text-ww-secondary">
                  {extraction.fields.totalAmountPkr.rawText
                    ? `Printed on bill: "${extraction.fields.totalAmountPkr.rawText}"`
                    : "Not visible on bill — enter PKR payable"}
                </p>
              </div>
            </div>

            {/* 5. Tariff Category */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <label
                  htmlFor="review-tariff"
                  className="text-sm font-bold text-ww-text"
                >
                  Tariff Category
                </label>
                <ConfidenceBadge
                  value={extraction.fields.tariffCategory.value}
                  confidence={extraction.fields.tariffCategory.confidence}
                />
              </div>
              <select
                id="review-tariff"
                value={tariffCategory}
                onChange={(e) => setTariffCategory(e.target.value)}
                className="ww-input mt-1.5"
              >
                {TARIFF_CATEGORIES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-ww-secondary">
                {extraction.fields.tariffCategory.value
                  ? `Visible tariff text on bill: "${extraction.fields.tariffCategory.value}"`
                  : "Tariff code not clearly visible — defaulted to your household profile tariff"}
              </p>
            </div>

            {/* 6. Meter Readings (Optional / Null if not visible) */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <label
                    htmlFor="review-prev-reading"
                    className="text-sm font-bold text-ww-text"
                  >
                    Previous Meter Reading
                  </label>
                  <div className="flex items-center gap-1.5">
                    {editedFlags?.previousReading && (
                      <span className="rounded-full bg-ww-ink px-2 py-0.5 text-[10px] font-bold text-ww-lime">
                        Edited
                      </span>
                    )}
                    <ConfidenceBadge
                      value={extraction.fields.previousReading.value}
                      confidence={extraction.fields.previousReading.confidence}
                    />
                  </div>
                </div>
                <input
                  id="review-prev-reading"
                  type="number"
                  min={0}
                  step={1}
                  placeholder="Optional (not visible)"
                  value={previousReading}
                  onChange={(e) => setPreviousReading(e.target.value)}
                  className="ww-input mt-1.5"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <label
                    htmlFor="review-curr-reading"
                    className="text-sm font-bold text-ww-text"
                  >
                    Current Meter Reading
                  </label>
                  <div className="flex items-center gap-1.5">
                    {editedFlags?.currentReading && (
                      <span className="rounded-full bg-ww-ink px-2 py-0.5 text-[10px] font-bold text-ww-lime">
                        Edited
                      </span>
                    )}
                    <ConfidenceBadge
                      value={extraction.fields.currentReading.value}
                      confidence={extraction.fields.currentReading.confidence}
                    />
                  </div>
                </div>
                <input
                  id="review-curr-reading"
                  type="number"
                  min={0}
                  step={1}
                  placeholder="Optional (not visible)"
                  value={currentReading}
                  onChange={(e) => setCurrentReading(e.target.value)}
                  className="ww-input mt-1.5"
                />
              </div>
            </div>

            {/* Optional Notes */}
            <div>
              <label
                htmlFor="review-notes"
                className="block text-sm font-bold text-ww-text"
              >
                Optional Notes
              </label>
              <input
                id="review-notes"
                type="text"
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add any household note for this month..."
                className="ww-input mt-1.5"
              />
            </div>

            {/* "Was this correct?" Accuracy Feedback Widget */}
            <div className="rounded-2xl border border-ww-border bg-ww-canvas/80 p-4 space-y-3">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-bold text-ww-text">
                    Was this extraction correct?
                  </p>
                  <p className="text-xs text-ww-secondary">
                    Click to record OCR accuracy before confirming (any field
                    edits are also logged automatically).
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={feedbackSaving}
                    onClick={() => submitFeedbackChoice(true)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all ${
                      wasCorrect === true
                        ? "border-ww-ink bg-ww-lime text-ww-ink"
                        : "border-ww-border-strong bg-ww-card text-ww-text hover:border-ww-ink"
                    }`}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    <span>Yes</span>
                  </button>
                  <button
                    type="button"
                    disabled={feedbackSaving}
                    onClick={() => submitFeedbackChoice(false)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all ${
                      wasCorrect === false
                        ? "border-amber-500 bg-ww-amber-bg text-amber-950"
                        : "border-ww-border-strong bg-ww-card text-ww-text hover:border-ww-ink"
                    }`}
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                    <span>Needs correction</span>
                  </button>
                </div>
              </div>

              {wasCorrect === false && (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    maxLength={300}
                    value={feedbackComment}
                    onChange={(e) => setFeedbackComment(e.target.value)}
                    placeholder="Optional: Which field did AI misread?"
                    className="ww-input py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={feedbackSaving}
                    onClick={() => submitFeedbackChoice(false, feedbackComment)}
                    className="ww-btn-secondary shrink-0 px-4 py-1.5 text-xs"
                  >
                    Save Note
                  </button>
                </div>
              )}

              {feedbackSaved && (
                <p className="text-xs font-bold text-ww-text">
                  ✓ Recorded your OCR accuracy feedback.
                </p>
              )}
              {feedbackError && (
                <p className="text-xs font-semibold text-ww-danger">
                  {feedbackError}
                </p>
              )}
            </div>

            {/* Confirm & Save Action Bar */}
            <div className="flex flex-col-reverse justify-end gap-3 border-t border-ww-border pt-4 sm:flex-row">
              <button
                type="button"
                onClick={resetAll}
                disabled={confirming}
                className="ww-btn-secondary px-5"
              >
                Discard &amp; Upload Another
              </button>

              <button
                type="submit"
                disabled={confirming}
                className="ww-btn-primary px-7 py-3"
              >
                {confirming ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Confirming &amp; Saving...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Confirm &amp; Save Verified Bill</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bottom shortcut to Manual Entry */}
      <div className="flex items-center justify-between rounded-2xl border border-ww-border bg-ww-card px-5 py-3.5 text-xs text-ww-secondary">
        <span>Prefer typing your bill values directly without using AI quota?</span>
        <Link
          href="/bills/new"
          className="inline-flex items-center gap-1.5 font-bold text-ww-text underline decoration-ww-lime decoration-2 underline-offset-4 hover:opacity-80"
        >
          <FilePlus2 className="h-3.5 w-3.5" />
          <span>Switch to Manual Bill Entry</span>
        </Link>
      </div>
    </div>
  );
}
