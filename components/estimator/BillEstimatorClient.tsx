"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calculator,
  Calendar,
  Database,
  Info,
  Layers,
  Loader2,
  Receipt,
  RotateCcw,
  Zap,
} from "lucide-react";
import type {
  BillCalculationResult,
  ParsedTariffSchedule,
} from "@/lib/tariff-engine";
import { formatPkr } from "@/lib/format";

interface TariffsApiPayload {
  tariffs: ParsedTariffSchedule[];
  defaultTariffId: string | null;
  usedFallbackDisco: boolean;
  userContext: {
    city: string;
    disco: string;
    tariffCategory: string;
    highUsageAlertKwh: number;
    latestUnits: number | null;
    averageUnits: number | null;
  };
  initialEstimate: BillCalculationResult | null;
}

interface BillEstimatorClientProps {
  initialUnitsParam: number | null;
  initialTariffIdParam: string | null;
}

const STANDARD_UNIT_PRESETS = [
  { label: "100 kWh", units: 100 },
  { label: "180 kWh", units: 180 },
  { label: "200 kWh (Protected Cap)", units: 200 },
  { label: "210 kWh (Slab Jump)", units: 210 },
  { label: "350 kWh", units: 350 },
  { label: "500 kWh", units: 500 },
];

export function BillEstimatorClient({
  initialUnitsParam,
  initialTariffIdParam,
}: BillEstimatorClientProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [tariffs, setTariffs] = useState<ParsedTariffSchedule[]>([]);
  const [userContext, setUserContext] =
    useState<TariffsApiPayload["userContext"] | null>(null);

  const [selectedTariffId, setSelectedTariffId] = useState<string>("");
  const [unitsInput, setUnitsInput] = useState<string>(
    initialUnitsParam !== null ? String(initialUnitsParam) : "230"
  );

  const [calculating, setCalculating] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<BillCalculationResult | null>(null);

  const runCalculation = useCallback(
    async (unitsValue: number, tariffIdValue: string) => {
      setCalculating(true);
      setCalcError(null);
      try {
        const res = await fetch("/api/tariffs/calculate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            units: unitsValue,
            tariffId: tariffIdValue || undefined,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setCalcError(json.error || "Could not calculate bill estimate.");
          setCalculating(false);
          return;
        }
        setEstimate(json.estimate);
        setCalculating(false);
      } catch {
        setCalcError(
          "Network error while calculating estimate. Please check your connection and retry."
        );
        setCalculating(false);
      }
    },
    []
  );

  const loadTariffs = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/tariffs", { cache: "no-store" });
      const json = (await res.json()) as TariffsApiPayload & { error?: string };
      if (!res.ok) {
        setLoadError(json.error || "Unable to load database tariff schedules.");
        setLoading(false);
        return;
      }

      setTariffs(json.tariffs ?? []);
      setUserContext(json.userContext ?? null);

      const chosenTariffId =
        (initialTariffIdParam &&
          json.tariffs.some((t) => t.id === initialTariffIdParam) &&
          initialTariffIdParam) ||
        json.defaultTariffId ||
        json.tariffs[0]?.id ||
        "";

      setSelectedTariffId(chosenTariffId);

      const chosenUnits =
        initialUnitsParam !== null
          ? initialUnitsParam
          : json.userContext?.latestUnits ?? 230;
      setUnitsInput(String(chosenUnits));

      if (
        initialUnitsParam === null &&
        (!initialTariffIdParam ||
          initialTariffIdParam === json.defaultTariffId) &&
        json.initialEstimate
      ) {
        setEstimate(json.initialEstimate);
        setLoading(false);
      } else if (chosenTariffId) {
        setLoading(false);
        await runCalculation(chosenUnits, chosenTariffId);
      } else {
        setLoading(false);
      }
    } catch {
      setLoadError(
        "Network error while loading tariff schedules. Please check your connection and retry."
      );
      setLoading(false);
    }
  }, [initialTariffIdParam, initialUnitsParam, runCalculation]);

  useEffect(() => {
    loadTariffs();
  }, [loadTariffs]);

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Number(unitsInput);
    if (unitsInput.trim() === "" || Number.isNaN(numeric)) {
      setCalcError("Please enter a valid number of kWh units (0 – 50,000).");
      return;
    }
    if (numeric < 0 || numeric > 50000) {
      setCalcError("Units must be between 0 and 50,000 kWh.");
      return;
    }
    runCalculation(numeric, selectedTariffId);
  }

  function handlePresetClick(presetUnits: number) {
    setUnitsInput(String(presetUnits));
    runCalculation(presetUnits, selectedTariffId);
  }

  function handleTariffChange(nextTariffId: string) {
    setSelectedTariffId(nextTariffId);
    const numeric = Number(unitsInput);
    if (!Number.isNaN(numeric) && numeric >= 0 && numeric <= 50000) {
      runCalculation(numeric, nextTariffId);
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
            Loading tariff schedules &amp; slab rates from PostgreSQL...
          </p>
        </div>
      </div>
    );
  }

  // 2. Error State
  if (loadError) {
    return (
      <div
        role="alert"
        className="ww-card mx-auto max-w-2xl border-red-300 p-8 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-300 bg-ww-danger-bg text-ww-danger">
          <AlertCircle className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-ww-text">
          Unable to Load Tariff Engine
        </h2>
        <p className="mt-1 text-sm text-ww-secondary">{loadError}</p>
        <button
          type="button"
          onClick={loadTariffs}
          className="ww-btn-primary mt-5"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  // 3. Empty State (no tariff schedules in database)
  if (tariffs.length === 0) {
    return (
      <div className="ww-card border-dashed border-ww-border-strong p-10 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-ww-ink/15 bg-ww-lime text-ww-ink">
          <Database className="h-7 w-7" />
        </div>
        <h2 className="ww-heading-display mt-5 text-2xl sm:text-3xl">
          NO TARIFF SCHEDULES <span className="ww-serif-accent">found.</span>
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ww-secondary">
          No active tariff slabs are currently stored in the{" "}
          <code className="rounded bg-ww-elevated px-1.5 py-0.5 font-semibold text-ww-text">
            tariffs
          </code>{" "}
          PostgreSQL table.
        </p>
        <button
          type="button"
          onClick={loadTariffs}
          className="ww-btn-primary mt-6"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Reload Schedules</span>
        </button>
      </div>
    );
  }

  const activeSchedule =
    tariffs.find((t) => t.id === selectedTariffId) ?? tariffs[0];

  return (
    <div className="space-y-6">
      {/* Editorial Header Card */}
      <div className="ww-card p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-ww-ink/15 bg-ww-lime px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-ww-ink">
                <Calculator className="h-3.5 w-3.5" />
                <span>Estimate Only · DB Tariff Engine</span>
              </span>
              {userContext && (
                <span className="inline-flex items-center rounded-full border border-ww-border bg-ww-canvas px-3 py-1 text-xs font-semibold text-ww-secondary">
                  Profile: {userContext.city} ({userContext.disco})
                </span>
              )}
            </div>
            <h1 className="ww-heading-display mt-3 text-3xl sm:text-4xl">
              BILL <span className="ww-serif-accent">Estimator.</span>
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-ww-secondary">
              Simulate progressive electricity slab charges, fixed charges, and
              taxes directly from stored PostgreSQL tariff schedules—no
              hard-coded rates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link href="/dashboard" className="ww-btn-secondary">
              <span>View Dashboard Forecast</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>

      {/* Main Two-Column Grid: Left = Calculator Controls, Right = Itemized Estimate */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Units & Tariff Schedule Form */}
        <div className="ww-card space-y-5 p-6 sm:p-7 lg:col-span-5">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-ww-secondary">
              Input Parameters
            </span>
            <h2 className="mt-1 font-display text-xl font-black uppercase tracking-tight text-ww-text">
              Configure Units &amp; Schedule
            </h2>
          </div>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="tariff-schedule-select"
                className="ww-label"
              >
                Tariff Schedule (from Database)
              </label>
              <select
                id="tariff-schedule-select"
                value={selectedTariffId}
                onChange={(e) => handleTariffChange(e.target.value)}
                className="ww-input"
              >
                {tariffs.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.displayName} (Eff. {t.effectiveFrom})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="units-input" className="ww-label">
                Monthly Units Consumed (kWh)
              </label>
              <div className="flex items-center gap-2.5">
                <input
                  id="units-input"
                  type="number"
                  min={0}
                  max={50000}
                  step="1"
                  value={unitsInput}
                  onChange={(e) => setUnitsInput(e.target.value)}
                  placeholder="e.g. 230"
                  className="ww-input tabular-nums text-base font-bold"
                />
                <button
                  type="submit"
                  disabled={calculating}
                  className="ww-btn-primary shrink-0"
                >
                  {calculating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Calculator className="h-4 w-4" />
                  )}
                  <span>Calculate</span>
                </button>
              </div>
            </div>
          </form>

          {/* Quick Presets */}
          <div className="space-y-2.5 border-t border-ww-border pt-4">
            <p className="text-xs font-bold uppercase tracking-wider text-ww-secondary">
              Quick Slab &amp; Household Presets
            </p>
            <div className="flex flex-wrap gap-2">
              {userContext?.latestUnits !== null &&
                userContext?.latestUnits !== undefined && (
                  <button
                    type="button"
                    onClick={() => handlePresetClick(userContext.latestUnits!)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                      Number(unitsInput) === userContext.latestUnits
                        ? "border-ww-ink bg-ww-lime text-ww-ink"
                        : "border-ww-border-strong bg-ww-canvas text-ww-text hover:border-ww-ink"
                    }`}
                  >
                    Latest Bill ({userContext.latestUnits} kWh)
                  </button>
                )}

              {userContext?.averageUnits !== null &&
                userContext?.averageUnits !== undefined && (
                  <button
                    type="button"
                    onClick={() => handlePresetClick(userContext.averageUnits!)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                      Number(unitsInput) === userContext.averageUnits
                        ? "border-ww-ink bg-ww-lime text-ww-ink"
                        : "border-ww-border-strong bg-ww-canvas text-ww-text hover:border-ww-ink"
                    }`}
                  >
                    My Avg ({userContext.averageUnits} kWh)
                  </button>
                )}

              {STANDARD_UNIT_PRESETS.map((preset) => (
                <button
                  key={preset.units}
                  type="button"
                  onClick={() => handlePresetClick(preset.units)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                    Number(unitsInput) === preset.units
                      ? "border-ww-ink bg-ww-lime text-ww-ink"
                      : "border-ww-border bg-ww-card text-ww-secondary hover:border-ww-ink hover:text-ww-text"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Active Tariff Metadata Box */}
          {activeSchedule && (
            <div className="rounded-2xl border border-ww-border bg-ww-canvas/80 p-4 text-xs text-ww-secondary space-y-1.5">
              <div className="flex items-center justify-between font-bold text-ww-text">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" />
                  Effective From: {activeSchedule.effectiveFrom}
                </span>
                <span>
                  {activeSchedule.effectiveTo
                    ? `To ${activeSchedule.effectiveTo}`
                    : "Active"}
                </span>
              </div>
              <p>
                Fixed Charges:{" "}
                <strong className="text-ww-text">
                  {formatPkr(activeSchedule.fixedChargesPkr)}
                </strong>{" "}
                · Tax:{" "}
                <strong className="text-ww-text">
                  {activeSchedule.taxPercentage}%
                </strong>{" "}
                · PTV Fee:{" "}
                <strong className="text-ww-text">
                  {formatPkr(activeSchedule.tvFeePkr)}
                </strong>
              </p>
              <p className="inline-flex items-start gap-1.5 pt-1 text-[11px] font-semibold text-amber-900">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ww-amber" />
                <span>{activeSchedule.sourceNote}</span>
              </p>
            </div>
          )}

          {calcError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-red-300 bg-ww-danger-bg p-4 text-xs font-semibold text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-ww-danger" />
              <span>{calcError}</span>
            </div>
          )}
        </div>

        {/* Right Column: Itemized Breakdown & Estimate Output */}
        <div className="space-y-5 lg:col-span-7">
          {!estimate ? (
            <div className="ww-card flex min-h-[340px] flex-col items-center justify-center gap-3 p-8 text-center text-ww-secondary">
              <Receipt className="h-8 w-8 text-ww-text" />
              <p className="text-sm font-semibold text-ww-text">
                Enter monthly units and press Calculate
              </p>
              <p className="max-w-sm text-xs">
                Your itemized slab-by-slab energy breakdown, fixed charges, and
                taxes will appear here as an estimate.
              </p>
            </div>
          ) : (
            <>
              {/* Top Total Estimate Card (Lime Highlight) */}
              <div className="ww-card-lime p-6 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-ww-ink/20 bg-ww-ink px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-ww-lime">
                    <Zap className="h-3 w-3" />
                    <span>Estimated Monthly Bill</span>
                  </span>
                  <span className="rounded-full border border-ww-ink/20 bg-white/70 px-3 py-1 text-xs font-bold text-ww-ink tabular-nums">
                    {estimate.units.toLocaleString()} kWh · Effective Rs.{" "}
                    {estimate.effectiveRatePerKwh.toFixed(2)} / kWh
                  </span>
                </div>

                <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                  <div>
                    <p className="font-display tabular-nums text-4xl font-black text-ww-ink sm:text-5xl">
                      {formatPkr(estimate.totalEstimatedPkr)}
                    </p>
                    <p className="mt-1.5 text-xs font-bold text-ww-ink/80">
                      {estimate.tariff.displayName} (Estimate)
                    </p>
                  </div>

                  {estimate.highestActiveSlabLabel && (
                    <div className="rounded-2xl border border-ww-ink/15 bg-white/75 px-4 py-2.5 text-xs text-ww-ink">
                      <p className="font-semibold text-ww-ink/70">
                        Top Marginal Slab Reached
                      </p>
                      <p className="mt-0.5 font-bold tabular-nums">
                        {estimate.highestActiveSlabLabel} @ Rs.{" "}
                        {estimate.highestActiveRatePerKwh.toFixed(2)}/kWh
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* 200-Unit / Alert Threshold Warning */}
              {(estimate.units > 200 ||
                (userContext &&
                  estimate.units > userContext.highUsageAlertKwh)) && (
                <div className="flex items-start gap-3 rounded-[22px] border border-amber-300 bg-ww-amber-bg p-4 text-xs text-amber-950">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-ww-amber" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold">
                      Slab &amp; Consumption Threshold Notice
                    </p>
                    {estimate.units > 200 && (
                      <p className="leading-relaxed text-amber-900">
                        <strong>{estimate.units.toLocaleString()} kWh</strong>{" "}
                        exceeds the <strong>200-unit Protected A-1a cap</strong>.
                        Crossing 200 units shifts domestic consumers out of
                        protected subsidies into steeper progressive slabs.
                      </p>
                    )}
                    {userContext &&
                      estimate.units > userContext.highUsageAlertKwh && (
                        <p className="leading-relaxed text-amber-900">
                          This estimate also crosses your personal alert
                          threshold of{" "}
                          <strong>{userContext.highUsageAlertKwh} kWh</strong>.
                        </p>
                      )}
                  </div>
                </div>
              )}

              {/* Fallback DISCO info if user's profile DISCO used seeded LESCO schedule */}
              {estimate.tariff.usedFallbackDisco && userContext && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-ww-border bg-ww-card px-4 py-3 text-xs text-ww-secondary">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-ww-text" />
                  <span>
                    Your profile DISCO is <strong>{userContext.disco}</strong>;
                    using the matching{" "}
                    <strong>{estimate.tariff.displayName}</strong> NEPRA uniform
                    schedule currently seeded in PostgreSQL.
                  </span>
                </div>
              )}

              {/* Itemized Breakdown Card */}
              <div className="ww-card overflow-hidden p-6 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ww-border pb-4">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-widest text-ww-secondary">
                      Itemized Calculation (Estimate)
                    </span>
                    <h3 className="mt-0.5 flex items-center gap-2 font-display text-lg font-black uppercase tracking-tight text-ww-text">
                      <Layers className="h-4 w-4" />
                      <span>Progressive Slab &amp; Tax Breakdown</span>
                    </h3>
                  </div>
                  <span className="rounded-full border border-amber-300 bg-ww-amber-bg px-3 py-1 text-[11px] font-bold text-amber-950">
                    ESTIMATE
                  </span>
                </div>

                {/* Slabs Table */}
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-ww-border text-[11px] font-bold uppercase tracking-wider text-ww-secondary">
                        <th className="py-2.5 pr-3">Slab Range</th>
                        <th className="py-2.5 px-3 text-right">Units Billed</th>
                        <th className="py-2.5 px-3 text-right">
                          Rate (Rs./kWh)
                        </th>
                        <th className="py-2.5 pl-3 text-right">
                          Slab Charge (Est.)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ww-border/70">
                      {estimate.slabBreakdown.map((slab) => {
                        const active = slab.unitsInSlab > 0;
                        return (
                          <tr
                            key={slab.slabIndex}
                            className={
                              active
                                ? "bg-ww-canvas/60 font-semibold text-ww-text"
                                : "text-ww-muted"
                            }
                          >
                            <td className="py-2.5 pr-3">
                              <span className="inline-flex items-center gap-2">
                                <span
                                  className={`inline-block h-2 w-2 rounded-full ${
                                    active ? "bg-ww-ink" : "bg-ww-border-strong"
                                  }`}
                                />
                                <span>{slab.label}</span>
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              {slab.unitsInSlab.toLocaleString()} kWh
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              Rs. {slab.ratePerKwh.toFixed(2)}
                            </td>
                            <td className="py-2.5 pl-3 text-right tabular-nums">
                              {formatPkr(slab.energyChargePkr)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Charges & Taxes Summary Lines */}
                <div className="mt-5 space-y-2.5 border-t border-ww-border pt-4 text-sm">
                  <div className="flex items-center justify-between text-ww-secondary">
                    <span>Energy Charges Subtotal</span>
                    <span className="font-bold tabular-nums text-ww-text">
                      {formatPkr(estimate.energyChargesPkr)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-ww-secondary">
                    <span>Fixed Monthly Charges</span>
                    <span className="font-semibold tabular-nums text-ww-text">
                      {formatPkr(estimate.fixedChargesPkr)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-dashed border-ww-border pt-2 text-ww-secondary">
                    <span>Subtotal Before Taxes</span>
                    <span className="font-semibold tabular-nums text-ww-text">
                      {formatPkr(estimate.subtotalBeforeTaxPkr)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-ww-secondary">
                    <span>
                      Taxes &amp; Surcharges ({estimate.taxPercentage}%)
                    </span>
                    <span className="font-semibold tabular-nums text-ww-text">
                      {formatPkr(estimate.taxAmountPkr)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-ww-secondary">
                    <span>PTV License Fee</span>
                    <span className="font-semibold tabular-nums text-ww-text">
                      {formatPkr(estimate.tvFeePkr)}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between rounded-2xl border border-ww-ink/15 bg-ww-lime px-4 py-3 text-base font-black text-ww-ink">
                    <span>Total Estimated Bill</span>
                    <span className="font-display text-xl tabular-nums">
                      {formatPkr(estimate.totalEstimatedPkr)}
                    </span>
                  </div>
                </div>

                {/* Explicit Estimate Disclaimer & Source Note */}
                <div className="mt-4 rounded-xl border border-ww-border bg-ww-canvas/75 px-4 py-3 text-xs leading-relaxed text-ww-secondary">
                  <p className="font-semibold text-ww-text">
                    Estimate Disclaimer: {estimate.estimateNotice}
                  </p>
                  <p className="mt-0.5">
                    Schedule Source: <strong>{estimate.tariff.sourceNote}</strong>{" "}
                    (Effective {estimate.tariff.effectiveFrom}).
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
