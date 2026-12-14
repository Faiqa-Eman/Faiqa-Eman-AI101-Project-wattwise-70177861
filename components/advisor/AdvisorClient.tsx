"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Database,
  FilePlus2,
  Globe,
  Info,
  Lightbulb,
  Loader2,
  RotateCcw,
  Scale,
  ShieldAlert,
  Sparkles,
  Sun,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type { VerifiedAdvisorContext } from "@/lib/advisor-context";
import type { DailyAiQuota } from "@/lib/quota";
import type { AdvisorSingleLanguageOutput } from "@/lib/validators";
import { formatBillingMonth, formatPkr } from "@/lib/format";

interface StoredAdviceBundle {
  adviceId: string;
  modelUsed: string;
  createdAt: string;
  bilingual: {
    en: AdvisorSingleLanguageOutput;
    ur: AdvisorSingleLanguageOutput;
  };
  existingFeedback: { wasHelpful: boolean; comment: string } | null;
}

interface AdvisorGetPayload {
  preferredLanguage: "en" | "ur";
  quota: DailyAiQuota;
  verifiedContext: VerifiedAdvisorContext;
  latestAdvice: StoredAdviceBundle | null;
}

export function AdvisorClient() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [language, setLanguage] = useState<"en" | "ur">("en");
  const [quota, setQuota] = useState<DailyAiQuota | null>(null);
  const [verifiedContext, setVerifiedContext] =
    useState<VerifiedAdvisorContext | null>(null);

  const [adviceBundle, setAdviceBundle] = useState<StoredAdviceBundle | null>(
    null
  );
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  // "Was this helpful?" feedback state
  const [wasHelpful, setWasHelpful] = useState<boolean | null>(null);
  const [feedbackSaving, setFeedbackSaving] = useState(false);
  const [feedbackSaved, setFeedbackSaved] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const loadAdvisorData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/advisor", { cache: "no-store" });
      const json = (await res.json()) as AdvisorGetPayload & { error?: string };
      if (!res.ok) {
        setLoadError(json.error || "Unable to load AI Energy Advisor.");
        setLoading(false);
        return;
      }

      setLanguage(json.preferredLanguage ?? "en");
      setQuota(json.quota);
      setVerifiedContext(json.verifiedContext);
      setAdviceBundle(json.latestAdvice);
      setWasHelpful(
        json.latestAdvice?.existingFeedback
          ? json.latestAdvice.existingFeedback.wasHelpful
          : null
      );
      setFeedbackSaved(Boolean(json.latestAdvice?.existingFeedback));
      setLoading(false);
    } catch {
      setLoadError(
        "Network error while loading AI Energy Advisor. Please check your connection and retry."
      );
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdvisorData();
  }, [loadAdvisorData]);

  async function handleGenerateAdvice() {
    setGenerating(true);
    setGenError(null);
    setFeedbackSaved(false);
    setFeedbackError(null);

    try {
      const res = await fetch("/api/advisor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language }),
      });
      const json = await res.json();
      if (json.quota) {
        setQuota(json.quota);
      }

      if (!res.ok) {
        setGenError(
          json.error || "AI service busy — please wait a moment and retry."
        );
        setGenerating(false);
        return;
      }

      setAdviceBundle({
        adviceId: json.adviceId,
        modelUsed: json.modelUsed,
        createdAt: json.createdAt,
        bilingual: json.bilingual,
        existingFeedback: null,
      });
      if (json.verifiedContext) {
        setVerifiedContext(json.verifiedContext);
      }
      setWasHelpful(null);
      setGenerating(false);
    } catch {
      setGenError(
        "Network error while contacting AI Energy Advisor. Please retry."
      );
      setGenerating(false);
    }
  }

  async function handleFeedback(choice: boolean) {
    if (!adviceBundle) return;
    setWasHelpful(choice);
    setFeedbackSaving(true);
    setFeedbackError(null);

    try {
      const res = await fetch("/api/advisor/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adviceId: adviceBundle.adviceId,
          wasHelpful: choice,
          language,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedbackError(json.error || "Could not save feedback.");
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

  // 1. Loading State
  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-28 animate-pulse rounded-[22px] border border-ww-border bg-ww-card" />
        <div className="ww-card flex min-h-[320px] flex-col items-center justify-center gap-3 p-8 text-ww-secondary">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-ww-ink/15 bg-ww-lime text-ww-ink">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
          <p className="text-sm font-medium">
            Collecting your verified backend numbers for AI Advisor...
          </p>
        </div>
      </div>
    );
  }

  // 2. Error State
  if (loadError || !verifiedContext || !quota) {
    return (
      <div
        role="alert"
        className="ww-card mx-auto max-w-2xl border-red-300 p-8 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-300 bg-ww-danger-bg text-ww-danger">
          <AlertCircle className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-ww-text">
          Unable to Load AI Energy Advisor
        </h2>
        <p className="mt-1 text-sm text-ww-secondary">
          {loadError ?? "Unexpected error loading advisor."}
        </p>
        <button
          type="button"
          onClick={loadAdvisorData}
          className="ww-btn-primary mt-5"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const isUrdu = language === "ur";
  const activeAdvice = adviceBundle ? adviceBundle.bilingual[language] : null;

  return (
    <div className="space-y-6">
      {/* Editorial Header + Language Toggle + Quota Strip */}
      <div className="ww-card p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-ww-ink/15 bg-ww-lime px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-ww-ink">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Grounded AI · Zero Invented Numbers</span>
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold tabular-nums ${
                  quota.remaining === 0
                    ? "border-red-300 bg-ww-danger-bg text-red-900"
                    : quota.remaining <= 4
                    ? "border-amber-300 bg-ww-amber-bg text-amber-950"
                    : "border-ww-border bg-ww-canvas text-ww-text"
                }`}
              >
                {quota.remaining} / {quota.limit} AI Requests Left Today
              </span>
            </div>

            <h1 className="ww-heading-display mt-3 text-3xl sm:text-4xl">
              AI ENERGY <span className="ww-serif-accent">Advisor.</span>
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-ww-secondary">
              Explains your exact backend-calculated bills, slab estimates,
              forecast, and On-Grid vs. Hybrid solar numbers in plain{" "}
              <strong className="text-ww-text">English</strong> and{" "}
              <strong className="text-ww-text">اردو (Urdu)</strong>.
            </p>
          </div>

          {/* English / Urdu Toggle + Generate Button */}
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Select Advisor Language"
              className="inline-flex items-center rounded-full border border-ww-border bg-ww-canvas p-1"
            >
              <button
                type="button"
                onClick={() => setLanguage("en")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
                  language === "en"
                    ? "border border-ww-ink/15 bg-ww-lime text-ww-ink shadow-xs"
                    : "text-ww-secondary hover:text-ww-text"
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                <span>English</span>
              </button>
              <button
                type="button"
                onClick={() => setLanguage("ur")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
                  language === "ur"
                    ? "border border-ww-ink/15 bg-ww-lime text-ww-ink shadow-xs"
                    : "text-ww-secondary hover:text-ww-text"
                }`}
              >
                <span>اردو (Urdu)</span>
              </button>
            </div>

            <button
              type="button"
              disabled={generating || quota.remaining === 0}
              onClick={handleGenerateAdvice}
              className="ww-btn-primary"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>
                {adviceBundle ? "Refresh AI Advice" : "Generate AI Advice"}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Mandatory Estimate Disclaimer Banner */}
      <div className="flex items-start gap-3 rounded-[22px] border border-amber-300 bg-ww-amber-bg p-4 text-xs text-amber-950">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-ww-amber" />
        <div>
          <p className="text-sm font-bold">
            Planning Estimates Only — Not an Official Bill or Engineering Site
            Survey
          </p>
          <p className="mt-0.5 leading-relaxed text-amber-900">
            The AI Advisor strictly explains numbers computed by WattWise&apos;s
            backend tariff, forecast, and solar engines and never invents or
            recalculates figures. Always verify tariffs against official NEPRA /{" "}
            {verifiedContext.householdProfile.disco} schedules and obtain an
            on-site solar survey before installation.
          </p>
        </div>
      </div>

      {/* Verified Backend Numbers Strip (Ground Truth Sent to Gemini) */}
      <div className="ww-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ww-border pb-3">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-ww-text" />
            <h2 className="font-display text-base font-black uppercase tracking-tight text-ww-text">
              Verified Backend Numbers Sent to Gemini
            </h2>
          </div>
          <span className="text-xs text-ww-secondary">
            {verifiedContext.householdProfile.city} (
            {verifiedContext.householdProfile.disco}) ·{" "}
            {verifiedContext.billsSummary.totalBillsCount} Saved Bill(s)
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-2xl border border-ww-border bg-ww-canvas/75 p-3.5">
            <p className="font-bold uppercase tracking-wider text-ww-secondary">
              Latest Recorded Bill
            </p>
            {verifiedContext.billsSummary.latestBill ? (
              <>
                <p className="mt-1 font-display text-lg font-black tabular-nums text-ww-text">
                  {verifiedContext.billsSummary.latestBill.unitsConsumedKwh.toLocaleString()}{" "}
                  kWh ·{" "}
                  {formatPkr(
                    verifiedContext.billsSummary.latestBill.totalAmountPkr
                  )}
                </p>
                <p className="mt-0.5 text-ww-secondary">
                  {formatBillingMonth(
                    verifiedContext.billsSummary.latestBill.billingMonth
                  )}{" "}
                  (Avg: {verifiedContext.billsSummary.averageMonthlyUnitsKwh}{" "}
                  kWh/mo)
                </p>
              </>
            ) : (
              <p className="mt-1 font-semibold text-ww-secondary">
                No bills saved yet
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-ww-border bg-ww-canvas/75 p-3.5">
            <p className="font-bold uppercase tracking-wider text-ww-secondary">
              Next-Month Forecast
            </p>
            {verifiedContext.nextMonthForecast.available ? (
              <>
                <p className="mt-1 font-display text-lg font-black tabular-nums text-ww-text">
                  {verifiedContext.nextMonthForecast.predictedUnitsKwh.toLocaleString()}{" "}
                  kWh ·{" "}
                  {formatPkr(
                    verifiedContext.nextMonthForecast.estimatedBillPkr
                  )}
                </p>
                <p className="mt-0.5 text-ww-secondary">
                  {formatBillingMonth(
                    verifiedContext.nextMonthForecast.forecastMonth
                  )}{" "}
                  (Estimate)
                </p>
              </>
            ) : (
              <p className="mt-1 font-semibold text-ww-secondary">
                Needs 3+ bills ({verifiedContext.nextMonthForecast.currentBillsCount}
                /3 saved)
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-ww-border bg-ww-canvas/75 p-3.5">
            <p className="font-bold uppercase tracking-wider text-ww-secondary">
              Recommended Solar
            </p>
            <p className="mt-1 font-display text-lg font-black tabular-nums text-ww-text">
              {verifiedContext.solarSizingEstimate.recommendedKw} kW (
              {verifiedContext.solarSizingEstimate.panelCount550W} × 550W)
            </p>
            <p className="mt-0.5 text-ww-secondary">
              {verifiedContext.solarSizingEstimate.estimatedYearlyGenerationKwh.toLocaleString()}{" "}
              kWh/yr · Roof:{" "}
              {verifiedContext.solarSizingEstimate.roofAreaNeededSqFt}/
              {verifiedContext.solarSizingEstimate.userRoofAreaSqFt} sq.ft.
            </p>
          </div>

          <div className="rounded-2xl border border-ww-border bg-ww-canvas/75 p-3.5">
            <p className="font-bold uppercase tracking-wider text-ww-secondary">
              On-Grid vs. Hybrid
            </p>
            {verifiedContext.onGridVsHybridComparison ? (
              <>
                <p className="mt-1 font-display text-lg font-black tabular-nums text-ww-text">
                  {formatPkr(
                    verifiedContext.onGridVsHybridComparison.onGrid
                      .initialCostPkr
                  )}{" "}
                  vs.{" "}
                  {formatPkr(
                    verifiedContext.onGridVsHybridComparison.hybrid
                      .initialCostPkr
                  )}
                </p>
                <p className="mt-0.5 text-ww-secondary">
                  Payback:{" "}
                  {
                    verifiedContext.onGridVsHybridComparison.onGrid
                      .simplePaybackYears
                  }
                  y vs.{" "}
                  {
                    verifiedContext.onGridVsHybridComparison.hybrid
                      .simplePaybackYears
                  }
                  y ({verifiedContext.onGridVsHybridComparison.hybrid.estimatedBackupHours}h backup)
                </p>
              </>
            ) : (
              <p className="mt-1 font-semibold text-ww-secondary">
                Equipment comparison unavailable
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Generation Error State */}
      {genError && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-[22px] border border-red-300 bg-ww-danger-bg p-5 text-sm text-red-900 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-ww-danger" />
            <div>
              <p className="font-bold">Could not generate AI advice</p>
              <p className="mt-0.5 text-xs">{genError}</p>
            </div>
          </div>
          {quota.remaining > 0 && (
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerateAdvice}
              className="ww-btn-secondary shrink-0"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Active Generating State */}
      {generating && (
        <div className="ww-card flex min-h-[260px] flex-col items-center justify-center gap-3 p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-ww-ink/15 bg-ww-lime text-ww-ink">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <p className="text-sm font-bold text-ww-text">
            Generating bilingual English &amp; Urdu advice from your verified
            numbers...
          </p>
          <p className="max-w-md text-xs text-ww-secondary">
            Validating structured JSON output with Zod so no numbers can be
            invented or miscalculated.
          </p>
        </div>
      )}

      {/* Empty State: Before First Advisor Report */}
      {!generating && !activeAdvice && (
        <div className="ww-card border-dashed border-ww-border-strong p-10 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-ww-ink/15 bg-ww-lime text-ww-ink">
            <Bot className="h-7 w-7" />
          </div>
          <h2 className="ww-heading-display mt-5 text-2xl sm:text-3xl">
            READY TO ANALYZE <span className="ww-serif-accent">your numbers.</span>
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-ww-secondary">
            {verifiedContext.billsSummary.totalBillsCount === 0
              ? "You currently have 0 saved bills. You can add bills first for personalized consumption history, or generate baseline tariff & solar advice from your household profile right now."
              : "Click below to generate a plain-language summary, practical slab-reduction steps, and On-Grid vs. Hybrid solar guidance in both English and Urdu."}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={quota.remaining === 0}
              onClick={handleGenerateAdvice}
              className="ww-btn-primary"
            >
              <Sparkles className="h-4 w-4" />
              <span>Generate Bilingual AI Advice</span>
            </button>
            {verifiedContext.billsSummary.totalBillsCount === 0 && (
              <Link href="/bills/new" className="ww-btn-secondary">
                <FilePlus2 className="h-4 w-4" />
                <span>Add First Bill</span>
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Rendered Bilingual Validated Advice Output: { summary, tips[], solarAdvice, warnings[] } */}
      {!generating && activeAdvice && adviceBundle && (
        <div
          dir={isUrdu ? "rtl" : "ltr"}
          lang={isUrdu ? "ur" : "en"}
          className="space-y-5"
        >
          {/* 1. Summary Card (Lime Highlight) */}
          <div className="ww-card-lime p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ww-ink px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-ww-lime">
                <Bot className="h-3.5 w-3.5" />
                <span>
                  {isUrdu ? "بجلی کے استعمال کا خلاصہ" : "Household Consumption Summary"}
                </span>
              </span>
              <span className="rounded-full border border-ww-ink/20 bg-white/75 px-3 py-1 text-xs font-bold text-ww-ink">
                {isUrdu ? "صرف تخمینہ (Estimate)" : "Estimate · Grounded on Backend Data"}
              </span>
            </div>

            <p
              className={`mt-4 text-ww-ink font-semibold ${
                isUrdu ? "text-base leading-loose" : "text-base leading-relaxed"
              }`}
            >
              {activeAdvice.summary}
            </p>
          </div>

          {/* 2. Practical Tips & 3. Solar Advice Grid */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Practical Next Steps (tips[]) */}
            <div className="ww-card p-6 sm:p-7 space-y-4 lg:col-span-7">
              <div className="flex items-center gap-2 border-b border-ww-border pb-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-ww-ink/15 bg-ww-lime text-ww-ink">
                  <Lightbulb className="h-4 w-4" />
                </span>
                <h3 className="font-display text-lg font-black uppercase tracking-tight text-ww-text">
                  {isUrdu
                    ? "بل اور سلیب کم کرنے کے عملی اقدامات"
                    : "Practical Next Steps & Slab Tips"}
                </h3>
              </div>

              <ul className="space-y-3">
                {activeAdvice.tips.map((tip, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 rounded-2xl border border-ww-border bg-ww-canvas/75 p-3.5 text-sm text-ww-text"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ww-ink" />
                    <span className={isUrdu ? "leading-loose" : "leading-relaxed"}>
                      {tip}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Solar Advice + Warnings */}
            <div className="space-y-5 lg:col-span-5">
              {/* solarAdvice */}
              <div className="ww-card p-6 space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-ww-border pb-3">
                  <div className="flex items-center gap-2">
                    <Sun className="h-5 w-5 text-ww-text" />
                    <h3 className="font-display text-lg font-black uppercase tracking-tight text-ww-text">
                      {isUrdu
                        ? "سولر اور بیٹری مشورہ"
                        : "Solar & Battery Recommendation"}
                    </h3>
                  </div>
                </div>

                <p
                  className={`text-sm text-ww-secondary ${
                    isUrdu ? "leading-loose" : "leading-relaxed"
                  }`}
                >
                  {activeAdvice.solarAdvice}
                </p>

                <div className="pt-2 flex flex-wrap gap-2" dir="ltr">
                  <Link href="/solar" className="ww-btn-secondary text-xs">
                    <Sun className="h-3.5 w-3.5" />
                    <span>Open Solar Sizing</span>
                  </Link>
                  <Link href="/compare" className="ww-btn-secondary text-xs">
                    <Scale className="h-3.5 w-3.5" />
                    <span>Compare On-Grid vs. Hybrid</span>
                  </Link>
                </div>
              </div>

              {/* warnings[] */}
              {activeAdvice.warnings.length > 0 && (
                <div className="rounded-[22px] border border-amber-300 bg-ww-amber-bg p-5 space-y-2.5 text-amber-950">
                  <div className="flex items-center gap-2 font-bold">
                    <ShieldAlert className="h-5 w-5 shrink-0 text-ww-amber" />
                    <span>
                      {isUrdu
                        ? "اہم انتباہات اور حدود"
                        : "Important Warnings & Disclaimers"}
                    </span>
                  </div>
                  <ul
                    className={`list-disc space-y-1.5 text-xs text-amber-900 ${
                      isUrdu ? "pr-5 leading-loose" : "pl-5 leading-relaxed"
                    }`}
                  >
                    {activeAdvice.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* "Was this helpful?" Feedback Card (Saved to PostgreSQL `feedback` Table) */}
          <div
            dir="ltr"
            className="ww-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
          >
            <div>
              <p className="text-sm font-bold text-ww-text">
                Was this helpful?
              </p>
              <p className="text-xs text-ww-secondary">
                Saved to the PostgreSQL{" "}
                <code className="rounded bg-ww-elevated px-1 py-0.5 font-semibold text-ww-text">
                  feedback
                </code>{" "}
                table to evaluate advisor quality ({adviceBundle.modelUsed}).
              </p>
              {feedbackSaved && (
                <p className="mt-1.5 text-xs font-bold text-ww-text">
                  ✓ Feedback recorded. Thank you!
                </p>
              )}
              {feedbackError && (
                <p className="mt-1.5 text-xs font-semibold text-ww-danger">
                  {feedbackError}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={feedbackSaving}
                onClick={() => handleFeedback(true)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold transition-all ${
                  wasHelpful === true
                    ? "border-ww-ink bg-ww-lime text-ww-ink shadow-xs"
                    : "border-ww-border-strong bg-ww-card text-ww-text hover:border-ww-ink"
                }`}
              >
                <ThumbsUp className="h-3.5 w-3.5" />
                <span>Yes, helpful</span>
              </button>

              <button
                type="button"
                disabled={feedbackSaving}
                onClick={() => handleFeedback(false)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold transition-all ${
                  wasHelpful === false
                    ? "border-amber-500 bg-ww-amber-bg text-amber-950 shadow-xs"
                    : "border-ww-border-strong bg-ww-card text-ww-text hover:border-ww-ink"
                }`}
              >
                <ThumbsDown className="h-3.5 w-3.5" />
                <span>Needs improvement</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
