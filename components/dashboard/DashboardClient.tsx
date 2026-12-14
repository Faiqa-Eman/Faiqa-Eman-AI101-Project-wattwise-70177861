"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Calculator,
  FilePlus2,
  FileSpreadsheet,
  History,
  LineChart as LineChartIcon,
  Loader2,
  MapPin,
  Minus,
  RotateCcw,
  ScanLine,
  Sparkles,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { BillRecord, HouseholdProfileRecord } from "@/lib/db/schema";
import type { ConsumptionForecastResult } from "@/lib/forecast";
import { getCityInfo, TARIFF_CATEGORIES } from "@/lib/constants";
import {
  formatBillingMonth,
  formatPkr,
  formatPkrCompact,
} from "@/lib/format";

interface ChartPoint {
  id: string;
  billingMonth: string;
  monthLabel: string;
  monthShort: string;
  unitsConsumed: number;
  totalAmountPkr: number;
  effectiveRate: number;
}

interface MonthComparison {
  latestMonth: string;
  latestMonthLabel: string;
  latestUnits: number;
  latestAmountPkr: number;
  latestRatePerUnit: number;
  previousMonth: string;
  previousMonthLabel: string;
  previousUnits: number;
  previousAmountPkr: number;
  previousRatePerUnit: number;
  unitsDiff: number;
  unitsPctChange: number | null;
  amountDiffPkr: number;
  amountPctChange: number | null;
}

interface DashboardPayload {
  user: { id: string; name: string; email: string };
  profile: HouseholdProfileRecord;
  dbMode: "neon" | "pglite";
  quota?: { used: number; limit: number; remaining: number };
  summary: {
    totalBillsCount: number;
    averageUnits: number;
    averageAmountPkr: number;
    latestBill: BillRecord | null;
    highUsageThresholdExceeded: boolean;
    protectedSlabExceeded: boolean;
  };
  monthComparison: MonthComparison | null;
  chartData: ChartPoint[];
  forecast: ConsumptionForecastResult | null;
}

export function DashboardClient() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to load dashboard analytics.");
        setLoading(false);
        return;
      }
      setData(json);
      setLoading(false);
    } catch {
      setError(
        "Network error while loading dashboard data. Please check your connection and retry."
      );
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // 1. Loading State
  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-28 animate-pulse rounded-[22px] border border-ww-border bg-ww-card" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-[22px] border border-ww-border bg-ww-card"
            />
          ))}
        </div>
        <div className="ww-card flex min-h-[300px] flex-col items-center justify-center gap-3 p-8 text-ww-secondary">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-ww-ink/15 bg-ww-lime text-ww-ink">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
          <p className="text-sm font-medium">
            Loading your consumption charts &amp; next-month forecast...
          </p>
        </div>
      </div>
    );
  }

  // 2. Error State
  if (error || !data) {
    return (
      <div
        role="alert"
        className="ww-card mx-auto max-w-2xl border-red-300 p-8 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-300 bg-ww-danger-bg text-ww-danger">
          <AlertCircle className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-ww-text">
          Unable to Load Dashboard
        </h2>
        <p className="mt-1 text-sm text-ww-secondary">
          {error ?? "An unexpected error occurred."}
        </p>
        <button
          type="button"
          onClick={loadDashboard}
          className="ww-btn-primary mt-5"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const {
    user,
    profile,
    dbMode,
    summary,
    monthComparison,
    chartData,
    forecast,
  } = data;
  const cityInfo = getCityInfo(profile.city);
  const tariffObj =
    TARIFF_CATEGORIES.find((t) => t.value === profile.tariffCategory) ??
    TARIFF_CATEGORIES[1];

  // Build unified High-Consumption & Slab Alert items across Latest Bill AND Next-Month Forecast
  const dashboardAlertItems: string[] = [];
  if (summary.latestBill) {
    const latestMonthName = formatBillingMonth(summary.latestBill.billingMonth);
    if (summary.latestBill.unitsConsumed > 200) {
      dashboardAlertItems.push(
        `Latest bill (${latestMonthName}: ${summary.latestBill.unitsConsumed.toLocaleString()} kWh, ${formatPkr(
          summary.latestBill.totalAmountPkr
        )}) crossed the 200-unit Protected A-1a slab threshold.`
      );
    }
    if (summary.latestBill.unitsConsumed > profile.highUsageAlertKwh) {
      dashboardAlertItems.push(
        `Latest bill (${latestMonthName}: ${summary.latestBill.unitsConsumed.toLocaleString()} kWh) exceeded your personal alert limit of ${profile.highUsageAlertKwh.toLocaleString()} kWh.`
      );
    }
  }
  if (forecast?.available) {
    if (forecast.alerts.crosses200ProtectedThreshold) {
      dashboardAlertItems.push(
        `Next-month forecast (${forecast.forecastMonthLabel}: ${forecast.predictedUnits.toLocaleString()} kWh, ${formatPkr(
          forecast.estimatedBill.totalEstimatedPkr
        )} est.) crosses the 200-unit Protected threshold.`
      );
    }
    if (forecast.alerts.crossesUserAlertLimit) {
      dashboardAlertItems.push(
        `Next-month forecast (${forecast.forecastMonthLabel}: ${forecast.predictedUnits.toLocaleString()} kWh) exceeds your ${profile.highUsageAlertKwh.toLocaleString()} kWh alert limit.`
      );
    }
  }

  return (
    <div className="space-y-7">
      {/* Editorial Welcome Header Card */}
      <div className="ww-card p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-ww-ink/15 bg-ww-lime px-3.5 py-1 text-xs font-bold text-ww-ink">
                <span className="h-2 w-2 rounded-full bg-ww-ink" />
                {profile.city} · {profile.disco}
              </span>
              <span className="inline-flex items-center rounded-full border border-ww-border bg-ww-canvas px-3 py-1 text-xs font-semibold text-ww-secondary">
                PostgreSQL (
                {dbMode === "neon" ? "Neon Cloud" : "Local Persistent PGlite"})
              </span>
              {data.quota && (
                <span className="inline-flex items-center rounded-full border border-ww-border bg-ww-canvas px-3 py-1 text-xs font-bold text-ww-text tabular-nums">
                  {data.quota.remaining}/{data.quota.limit} AI Requests Left Today
                </span>
              )}
            </div>
            <h1 className="ww-heading-display mt-3 text-3xl sm:text-4xl">
              WELCOME, <span className="ww-serif-accent">{user.name}.</span>
            </h1>
            <p className="mt-1.5 text-sm text-ww-secondary">
              {tariffObj.label} · {profile.propertySizeLabel} (
              {profile.roofAreaSqFt} sq. ft.) ·{" "}
              <strong className="text-ww-text">
                {cityInfo.peakSunHours} Peak Sun Hrs/day
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link href="/bills/upload" className="ww-btn-primary">
              <ScanLine className="h-4 w-4" />
              <span>Scan Bill (AI)</span>
            </Link>
            <Link href="/bills/new" className="ww-btn-secondary">
              <FilePlus2 className="h-4 w-4" />
              <span>Manual Bill</span>
            </Link>
            <Link href="/estimator" className="ww-btn-secondary">
              <Calculator className="h-4 w-4" />
              <span>Bill Estimator</span>
            </Link>
            <Link href="/bills" className="ww-btn-secondary">
              <History className="h-4 w-4" />
              <span>Bill History</span>
            </Link>
          </div>
        </div>
      </div>

      {/* 3. Empty State ("No bills yet") */}
      {summary.totalBillsCount === 0 ? (
        <div className="ww-card border-dashed border-ww-border-strong p-10 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-ww-ink/15 bg-ww-lime text-ww-ink">
            <FileSpreadsheet className="h-7 w-7" />
          </div>
          <h2 className="ww-heading-display mt-5 text-2xl sm:text-3xl">
            NO BILLS <span className="ww-serif-accent">yet.</span>
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ww-secondary">
            Add your monthly {profile.disco} electricity bills to visualize
            monthly kWh consumption bars, PKR bill trend lines, and
            month-to-month changes.{" "}
            <strong className="text-ww-text">
              Save at least 3 bills to unlock your next-month consumption
              forecast.
            </strong>
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href="/bills/upload" className="ww-btn-primary">
              <ScanLine className="h-4 w-4" />
              <span>Scan Bill with AI</span>
            </Link>
            <Link href="/bills/new" className="ww-btn-secondary">
              <FilePlus2 className="h-4 w-4" />
              <span>Enter Manually</span>
            </Link>
            <Link href="/estimator" className="ww-btn-secondary">
              <Calculator className="h-4 w-4" />
              <span>Open Bill Estimator</span>
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Unified High-Consumption & 200-Unit Slab Alert Card (Latest Bill + Forecast) */}
          {dashboardAlertItems.length > 0 && (
            <div
              role="alert"
              className="rounded-[22px] border border-amber-300 bg-ww-amber-bg p-5 text-amber-950 sm:p-6"
            >
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="flex items-start gap-3.5">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-400/70 bg-white/80 text-ww-amber">
                    <AlertTriangle className="h-5 w-5" />
                  </span>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-black uppercase tracking-tight text-amber-950">
                        High-Consumption &amp; Slab Alert
                      </h2>
                      <span className="rounded-full border border-amber-400/70 bg-white/75 px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-amber-950">
                        {dashboardAlertItems.length} Active Trigger
                        {dashboardAlertItems.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-amber-900">
                      {dashboardAlertItems.map((msg, idx) => (
                        <li key={idx}>{msg}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                  <Link href="/advisor" className="ww-btn-primary">
                    <Sparkles className="h-4 w-4" />
                    <span>Ask AI Energy Advisor</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/profile"
                    className="rounded-full border border-amber-400/80 bg-white/80 px-4 py-2 text-xs font-bold text-amber-950 transition-colors hover:bg-white"
                  >
                    Alert Settings
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* 4 Summary KPI Cards (First card highlighted in Lime) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="ww-card-lime p-5">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ww-ink/80">
                <span>Latest Units</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ww-ink text-ww-lime">
                  <Zap className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 font-display tabular-nums text-3xl font-black text-ww-ink">
                {summary.latestBill?.unitsConsumed.toLocaleString()} kWh
              </p>
              <p className="mt-1 text-xs font-semibold text-ww-ink/80">
                {summary.latestBill
                  ? formatBillingMonth(summary.latestBill.billingMonth)
                  : "—"}
              </p>
            </div>

            <div className="ww-card ww-card-hover p-5">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ww-secondary">
                <span>Latest Bill Amount</span>
                <FileSpreadsheet className="h-4 w-4 text-ww-text" />
              </div>
              <p className="mt-2 font-display tabular-nums text-3xl font-black text-ww-text">
                {summary.latestBill
                  ? formatPkr(summary.latestBill.totalAmountPkr)
                  : "Rs. 0"}
              </p>
              <p className="mt-1 text-xs text-ww-secondary">
                Due {summary.latestBill?.dueDate ?? "—"}
              </p>
            </div>

            <div className="ww-card ww-card-hover p-5">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ww-secondary">
                <span>Average Monthly</span>
                <BarChart3 className="h-4 w-4 text-ww-text" />
              </div>
              <p className="mt-2 font-display tabular-nums text-3xl font-black text-ww-text">
                {summary.averageUnits.toLocaleString()} kWh
              </p>
              <p className="mt-1 text-xs text-ww-secondary">
                Avg. {formatPkr(summary.averageAmountPkr)} across{" "}
                {summary.totalBillsCount} bill(s)
              </p>
            </div>

            <div className="ww-card ww-card-hover p-5">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ww-secondary">
                <span>Solar Potential</span>
                <MapPin className="h-4 w-4 text-ww-text" />
              </div>
              <p className="mt-2 font-display tabular-nums text-3xl font-black text-ww-text">
                {cityInfo.peakSunHours}h / day
              </p>
              <p className="mt-1 text-xs text-ww-secondary">
                {profile.city} · Alert at {profile.highUsageAlertKwh} kWh
              </p>
            </div>
          </div>

          {/* =================================================================
              NEXT-MONTH FORECAST & ESTIMATED BILL SECTION
             ================================================================= */}
          <div className="ww-card space-y-5 p-6 sm:p-7">
            <div className="flex flex-col justify-between gap-3 border-b border-ww-border pb-4 sm:flex-row sm:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-widest text-ww-secondary">
                    Next-Month Forecast &amp; Bill Estimate
                  </span>
                  <span className="rounded-full border border-ww-ink/15 bg-ww-lime px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-ww-ink">
                    Estimate
                  </span>
                </div>
                <h2 className="mt-1 flex items-center gap-2 font-display text-xl font-black uppercase tracking-tight text-ww-text sm:text-2xl">
                  <TrendingUp className="h-5 w-5 text-ww-text" />
                  {forecast?.available ? (
                    <span>
                      {forecast.forecastMonthLabel}{" "}
                      <span className="ww-serif-accent lowercase">
                        projection
                      </span>
                    </span>
                  ) : (
                    <span>
                      Moving-Average{" "}
                      <span className="ww-serif-accent lowercase">
                        forecast
                      </span>
                    </span>
                  )}
                </h2>
              </div>

              {forecast?.available && (
                <Link
                  href={`/estimator?units=${forecast.predictedUnits}&tariffId=${encodeURIComponent(
                    forecast.estimatedBill.tariff.id
                  )}`}
                  className="ww-btn-secondary self-start sm:self-auto"
                >
                  <Calculator className="h-4 w-4" />
                  <span>Inspect Itemized Slabs</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}
            </div>

            {/* Case A: Fewer than 3 bills saved */}
            {!forecast || !forecast.available ? (
              <div className="rounded-2xl border border-dashed border-ww-border-strong bg-ww-canvas/75 p-6">
                <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                  <div className="space-y-1.5">
                    <p className="text-sm font-bold text-ww-text">
                      At least 3 saved bills required for next-month forecasting
                    </p>
                    <p className="max-w-2xl text-xs leading-relaxed text-ww-secondary">
                      {forecast?.message ??
                        "Add at least 3 monthly bills so WattWise can calculate your 3-month moving average and seasonal consumption adjustment."}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <span className="rounded-full border border-ww-ink/15 bg-ww-lime px-3.5 py-1.5 text-xs font-bold text-ww-ink tabular-nums">
                      {summary.totalBillsCount} / 3 Bills Saved
                    </span>
                    <Link href="/bills/new" className="ww-btn-primary">
                      <FilePlus2 className="h-4 w-4" />
                      <span>Add Bill</span>
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Forecast Alert Banner: crosses 200 units OR crosses user's alert limit */}
                {forecast.alerts.hasAnyAlert && (
                  <div
                    role="alert"
                    className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-ww-amber-bg p-4 text-xs text-amber-950"
                  >
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-ww-amber" />
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-amber-950">
                        Forecast Consumption Alert (
                        {forecast.forecastMonthLabel})
                      </p>
                      <ul className="list-disc space-y-0.5 pl-4 leading-relaxed text-amber-900">
                        {forecast.alerts.messages.map((msg, idx) => (
                          <li key={idx}>{msg}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {/* Forecast KPI + History & Forecast Chart Grid */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  {/* Left: Forecast Numbers & Tariff Breakdown Summary */}
                  <div className="space-y-4 lg:col-span-5">
                    <div className="ww-card-lime p-5">
                      <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ww-ink/80">
                        <span>Forecasted Units (Est.)</span>
                        <span className="rounded-full bg-ww-ink px-2.5 py-0.5 text-[10px] font-bold text-ww-lime">
                          {forecast.forecastMonth}
                        </span>
                      </div>
                      <p className="mt-2 font-display tabular-nums text-3xl font-black text-ww-ink sm:text-4xl">
                        {forecast.predictedUnits.toLocaleString()} kWh
                      </p>
                      <p className="mt-1.5 text-xs font-semibold text-ww-ink/80">
                        3-Mo Avg:{" "}
                        <strong>{forecast.movingAverageUnits} kWh</strong> ·
                        Seasonal Adj:{" "}
                        <strong>
                          {forecast.seasonalAdjustmentPct > 0
                            ? `+${forecast.seasonalAdjustmentPct}%`
                            : `${forecast.seasonalAdjustmentPct}%`}
                        </strong>{" "}
                        (×{forecast.seasonalMultiplier.toFixed(2)})
                      </p>
                    </div>

                    <div className="rounded-2xl border border-ww-border bg-ww-canvas/75 p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-ww-secondary">
                          Estimated Bill (DB Tariff)
                        </span>
                        <span className="rounded-full border border-amber-300 bg-ww-amber-bg px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-950">
                          Estimate
                        </span>
                      </div>
                      <p className="font-display tabular-nums text-3xl font-black text-ww-text">
                        {formatPkr(forecast.estimatedBill.totalEstimatedPkr)}
                      </p>
                      <div className="space-y-1 border-t border-ww-border pt-2.5 text-xs text-ww-secondary">
                        <div className="flex justify-between">
                          <span>Energy Slabs Subtotal</span>
                          <span className="font-semibold tabular-nums text-ww-text">
                            {formatPkr(forecast.estimatedBill.energyChargesPkr)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Fixed Charges + PTV Fee</span>
                          <span className="font-semibold tabular-nums text-ww-text">
                            {formatPkr(
                              forecast.estimatedBill.fixedChargesPkr +
                                forecast.estimatedBill.tvFeePkr
                            )}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>
                            Taxes ({forecast.estimatedBill.taxPercentage}%)
                          </span>
                          <span className="font-semibold tabular-nums text-ww-text">
                            {formatPkr(forecast.estimatedBill.taxAmountPkr)}
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] leading-relaxed text-ww-muted">
                        Schedule: {forecast.estimatedBill.tariff.displayName} (
                        {forecast.estimatedBill.tariff.sourceNote}).
                      </p>
                    </div>
                  </div>

                  {/* Right: History + Forecast Combined Chart */}
                  <div className="rounded-2xl border border-ww-border bg-ww-card p-5 lg:col-span-7">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-black uppercase tracking-tight text-ww-text">
                          History + Next-Month Forecast (kWh)
                        </h3>
                        <p className="text-xs text-ww-secondary">
                          Solid black bars = recorded bills · Lime bar ={" "}
                          {forecast.forecastMonthLabel} forecast estimate.
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-bold text-ww-secondary">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-xs bg-ww-ink" />
                          History
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-ww-text">
                          <span className="h-2.5 w-2.5 rounded-xs border border-ww-ink bg-ww-lime" />
                          Forecast (Est.)
                        </span>
                      </div>
                    </div>

                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={forecast.historyForecastChart}
                          margin={{ top: 12, right: 12, left: -12, bottom: 4 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                            stroke="#E5E2D9"
                          />
                          <XAxis
                            dataKey="monthShort"
                            tick={{
                              fontSize: 11,
                              fill: "#4A4A46",
                              fontWeight: 600,
                            }}
                            axisLine={{ stroke: "#E2DFD5" }}
                            tickLine={false}
                          />
                          <YAxis
                            tick={{ fontSize: 12, fill: "#4A4A46" }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            cursor={{ fill: "rgba(10, 10, 10, 0.04)" }}
                            contentStyle={{
                              backgroundColor: "#FFFFFF",
                              borderRadius: "14px",
                              borderColor: "#E2DFD5",
                              color: "#0A0A0A",
                              fontSize: "12px",
                              boxShadow: "0 8px 24px rgba(10, 10, 10, 0.08)",
                            }}
                            itemStyle={{ color: "#0A0A0A", fontWeight: 700 }}
                            labelStyle={{
                              color: "#4A4A46",
                              fontWeight: 600,
                              marginBottom: "4px",
                            }}
                            formatter={(
                              value: number,
                              _name: string,
                              item: {
                                payload?: {
                                  kind?: "history" | "forecast";
                                  amountPkr?: number;
                                };
                              }
                            ) => {
                              const isForecast =
                                item?.payload?.kind === "forecast";
                              const amt = item?.payload?.amountPkr ?? 0;
                              return [
                                `${value.toLocaleString()} kWh (${formatPkr(
                                  amt
                                )}${isForecast ? " est." : ""})`,
                                isForecast
                                  ? "Forecast (Estimate)"
                                  : "Recorded Bill",
                              ];
                            }}
                            labelFormatter={(_label, payload) =>
                              payload?.[0]?.payload?.monthLabel ?? ""
                            }
                          />
                          <ReferenceLine
                            y={200}
                            stroke="#0A0A0A"
                            strokeOpacity={0.35}
                            strokeDasharray="4 4"
                          />
                          <ReferenceLine
                            y={profile.highUsageAlertKwh}
                            stroke="#D97706"
                            strokeOpacity={0.85}
                            strokeDasharray="4 4"
                          />
                          <Bar
                            dataKey="displayUnits"
                            name="Units (kWh)"
                            radius={[10, 10, 0, 0]}
                            maxBarSize={46}
                          >
                            {forecast.historyForecastChart.map((pt) => {
                              const isForecast = pt.kind === "forecast";
                              return (
                                <Cell
                                  key={pt.key}
                                  fill={isForecast ? "#D9FF3F" : "#0A0A0A"}
                                  stroke="#0A0A0A"
                                  strokeWidth={isForecast ? 2 : 0}
                                />
                              );
                            })}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* "This Month vs Last Month" Comparison Card */}
          <div className="ww-card p-6 sm:p-7">
            <div className="flex flex-col justify-between gap-2 border-b border-ww-border pb-4 sm:flex-row sm:items-center">
              <div>
                <span className="text-xs font-bold uppercase tracking-widest text-ww-secondary">
                  This Month vs. Last Month
                </span>
                <h2 className="mt-0.5 font-display text-xl font-black uppercase tracking-tight text-ww-text">
                  {monthComparison ? (
                    <>
                      {monthComparison.latestMonthLabel}{" "}
                      <span className="ww-serif-accent lowercase">vs.</span>{" "}
                      {monthComparison.previousMonthLabel}
                    </>
                  ) : (
                    "Month-over-Month Comparison"
                  )}
                </h2>
              </div>
              {monthComparison && (
                <span className="text-xs font-medium text-ww-secondary">
                  Based on your 2 most recent verified bills
                </span>
              )}
            </div>

            {!monthComparison ? (
              <p className="mt-4 text-sm text-ww-secondary">
                You currently have <strong className="text-ww-text">1 bill</strong>{" "}
                recorded (
                {summary.latestBill
                  ? formatBillingMonth(summary.latestBill.billingMonth)
                  : ""}
                ). Add at least one more month to see your month-over-month
                change in units and PKR.
              </p>
            ) : (
              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
                {/* Units Comparison */}
                <div className="rounded-2xl border border-ww-border bg-ww-canvas/75 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-ww-secondary">
                    Units Consumed Change
                  </p>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="font-display tabular-nums text-2xl font-black text-ww-text">
                      {monthComparison.latestUnits} kWh
                    </span>
                    <span className="tabular-nums text-xs font-medium text-ww-secondary">
                      vs {monthComparison.previousUnits} kWh
                    </span>
                  </div>
                  <div className="mt-3">
                    <DeltaBadge
                      diff={monthComparison.unitsDiff}
                      pct={monthComparison.unitsPctChange}
                      unitLabel="kWh"
                    />
                  </div>
                </div>

                {/* Amount Comparison */}
                <div className="rounded-2xl border border-ww-border bg-ww-canvas/75 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-ww-secondary">
                    Total Bill Amount Change
                  </p>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="font-display tabular-nums text-2xl font-black text-ww-text">
                      {formatPkr(monthComparison.latestAmountPkr)}
                    </span>
                    <span className="tabular-nums text-xs font-medium text-ww-secondary">
                      vs {formatPkr(monthComparison.previousAmountPkr)}
                    </span>
                  </div>
                  <div className="mt-3">
                    <DeltaBadge
                      diff={monthComparison.amountDiffPkr}
                      pct={monthComparison.amountPctChange}
                      isCurrency
                    />
                  </div>
                </div>

                {/* Effective Per-Unit Cost Comparison */}
                <div className="rounded-2xl border border-ww-border bg-ww-canvas/75 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-ww-secondary">
                    Effective Cost per Unit
                  </p>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="font-display tabular-nums text-2xl font-black text-ww-text">
                      Rs. {monthComparison.latestRatePerUnit.toFixed(2)}
                    </span>
                    <span className="tabular-nums text-xs font-medium text-ww-secondary">
                      vs Rs. {monthComparison.previousRatePerUnit.toFixed(2)} /
                      kWh
                    </span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-ww-secondary">
                    {monthComparison.latestRatePerUnit >
                    monthComparison.previousRatePerUnit
                      ? "Higher per-unit cost due to progressive slab / surcharges."
                      : monthComparison.latestRatePerUnit <
                        monthComparison.previousRatePerUnit
                      ? "Lower effective per-unit rate than the previous month."
                      : "Same effective per-unit rate as last month."}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Recharts Grid: Black Bars with One Lime Highlight + Black/Lime Trend Line */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Chart 1: Monthly Units Bar Chart (Black bars + Lime latest bar) */}
            <div className="ww-card ww-card-hover p-6 sm:p-7">
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 font-display text-lg font-black uppercase tracking-tight text-ww-text">
                    <BarChart3 className="h-5 w-5 text-ww-text" />
                    <span>Monthly Units Consumed (kWh)</span>
                  </h2>
                  <p className="mt-1 text-xs text-ww-secondary">
                    Latest billing month highlighted in lime; dashed amber line
                    marks your {profile.highUsageAlertKwh} kWh alert limit.
                  </p>
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    margin={{ top: 12, right: 12, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#E5E2D9"
                    />
                    <XAxis
                      dataKey="monthShort"
                      tick={{ fontSize: 12, fill: "#4A4A46", fontWeight: 600 }}
                      axisLine={{ stroke: "#E2DFD5" }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 12, fill: "#4A4A46" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(10, 10, 10, 0.04)" }}
                      contentStyle={{
                        backgroundColor: "#FFFFFF",
                        borderRadius: "14px",
                        borderColor: "#E2DFD5",
                        color: "#0A0A0A",
                        fontSize: "12px",
                        boxShadow: "0 8px 24px rgba(10, 10, 10, 0.08)",
                      }}
                      itemStyle={{ color: "#0A0A0A", fontWeight: 700 }}
                      labelStyle={{
                        color: "#4A4A46",
                        fontWeight: 600,
                        marginBottom: "4px",
                      }}
                      formatter={(value: number) => [
                        `${value.toLocaleString()} kWh`,
                        "Units Consumed",
                      ]}
                      labelFormatter={(_label, payload) =>
                        payload?.[0]?.payload?.monthLabel ?? ""
                      }
                    />
                    <ReferenceLine
                      y={200}
                      stroke="#0A0A0A"
                      strokeOpacity={0.3}
                      strokeDasharray="4 4"
                    />
                    <ReferenceLine
                      y={profile.highUsageAlertKwh}
                      stroke="#D97706"
                      strokeOpacity={0.8}
                      strokeDasharray="4 4"
                    />
                    <Bar
                      dataKey="unitsConsumed"
                      name="Units (kWh)"
                      radius={[10, 10, 0, 0]}
                      maxBarSize={48}
                    >
                      {chartData.map((entry, idx) => {
                        const isHighlighted = idx === chartData.length - 1;
                        return (
                          <Cell
                            key={entry.id}
                            fill={isHighlighted ? "#D9FF3F" : "#0A0A0A"}
                            stroke="#0A0A0A"
                            strokeWidth={isHighlighted ? 1.5 : 0}
                          />
                        );
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 2: Monthly Bill Amount Trend Line (Black line + Lime/Black dots + White tooltip) */}
            <div className="ww-card ww-card-hover p-6 sm:p-7">
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 font-display text-lg font-black uppercase tracking-tight text-ww-text">
                    <LineChartIcon className="h-5 w-5 text-ww-text" />
                    <span>Monthly Bill Amount Trend (PKR)</span>
                  </h2>
                  <p className="mt-1 text-xs text-ww-secondary">
                    Total payable bill trajectory in Pakistani Rupees across
                    recorded months.
                  </p>
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={chartData}
                    margin={{ top: 12, right: 16, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#E5E2D9"
                    />
                    <XAxis
                      dataKey="monthShort"
                      tick={{ fontSize: 12, fill: "#4A4A46", fontWeight: 600 }}
                      axisLine={{ stroke: "#E2DFD5" }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(val: number) => formatPkrCompact(val)}
                      tick={{ fontSize: 12, fill: "#4A4A46" }}
                      axisLine={false}
                      tickLine={false}
                      width={64}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#FFFFFF",
                        borderRadius: "14px",
                        borderColor: "#E2DFD5",
                        color: "#0A0A0A",
                        fontSize: "12px",
                        boxShadow: "0 8px 24px rgba(10, 10, 10, 0.08)",
                      }}
                      itemStyle={{ color: "#0A0A0A", fontWeight: 700 }}
                      labelStyle={{
                        color: "#4A4A46",
                        fontWeight: 600,
                        marginBottom: "4px",
                      }}
                      formatter={(value: number) => [
                        formatPkr(value),
                        "Total Bill",
                      ]}
                      labelFormatter={(_label, payload) =>
                        payload?.[0]?.payload?.monthLabel ?? ""
                      }
                    />
                    <Line
                      type="monotone"
                      dataKey="totalAmountPkr"
                      name="Bill Amount (PKR)"
                      stroke="#0A0A0A"
                      strokeWidth={2.75}
                      dot={{
                        r: 5,
                        fill: "#D9FF3F",
                        stroke: "#0A0A0A",
                        strokeWidth: 2,
                      }}
                      activeDot={{
                        r: 7,
                        fill: "#D9FF3F",
                        stroke: "#0A0A0A",
                        strokeWidth: 2.5,
                      }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function DeltaBadge({
  diff,
  pct,
  unitLabel = "",
  isCurrency = false,
}: {
  diff: number;
  pct: number | null;
  unitLabel?: string;
  isCurrency?: boolean;
}) {
  if (diff === 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-ww-border bg-ww-card px-3 py-1 text-xs font-bold text-ww-secondary">
        <Minus className="h-3.5 w-3.5" />
        <span>No change vs. last month</span>
      </span>
    );
  }

  const increased = diff > 0;
  const formattedAbs = isCurrency
    ? formatPkr(Math.abs(diff))
    : `${Math.abs(diff).toLocaleString()} ${unitLabel}`.trim();
  const sign = increased ? "+" : "-";
  const pctStr = pct !== null ? ` (${pct > 0 ? `+${pct}` : pct}%)` : "";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold ${
        increased
          ? "border-amber-300 bg-ww-amber-bg text-amber-950"
          : "border-ww-ink/15 bg-ww-lime text-ww-ink"
      }`}
    >
      {increased ? (
        <ArrowUpRight className="h-3.5 w-3.5 text-ww-amber" />
      ) : (
        <ArrowDownRight className="h-3.5 w-3.5 text-ww-ink" />
      )}
      <span className="tabular-nums">
        {sign}
        {formattedAbs}
        {pctStr}
      </span>
    </span>
  );
}
