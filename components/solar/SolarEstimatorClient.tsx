"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  FilePlus2,
  Grid,
  History,
  Info,
  Loader2,
  Maximize2,
  RotateCcw,
  Satellite,
  Scale,
  Sun,
  Zap,
} from "lucide-react";
import type { SolarEstimateRecord } from "@/lib/db/schema";
import type { SolarIrradianceData, SolarSizingResult } from "@/lib/solar";

interface SolarEstimateGetPayload {
  billsCount: number;
  averageMonthlyUnits: number | null;
  profileContext: {
    city: string;
    disco: string;
    propertySizeLabel: string;
    roofAreaSqFt: number;
    sanctionedLoadKw: number;
  };
  irradiance: SolarIrradianceData;
  initialSizing: SolarSizingResult;
  recentEstimates: SolarEstimateRecord[];
}

export function SolarEstimatorClient() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [billsCount, setBillsCount] = useState<number>(0);
  const [averageMonthlyUnits, setAverageMonthlyUnits] = useState<number | null>(
    null
  );
  const [profileContext, setProfileContext] =
    useState<SolarEstimateGetPayload["profileContext"] | null>(null);

  const [monthlyUnitsInput, setMonthlyUnitsInput] = useState<string>("300");
  const [prInput, setPrInput] = useState<string>("0.75");
  const [roofAreaInput, setRoofAreaInput] = useState<string>("550");

  const [calculating, setCalculating] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [sizing, setSizing] = useState<SolarSizingResult | null>(null);
  const [recentEstimates, setRecentEstimates] = useState<SolarEstimateRecord[]>(
    []
  );

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/solar/estimate", { cache: "no-store" });
      const json = (await res.json()) as SolarEstimateGetPayload & {
        error?: string;
      };
      if (!res.ok) {
        setLoadError(json.error || "Unable to load Solar Estimator.");
        setLoading(false);
        return;
      }

      setBillsCount(json.billsCount);
      setAverageMonthlyUnits(json.averageMonthlyUnits);
      setProfileContext(json.profileContext);
      setSizing(json.initialSizing);
      setRecentEstimates(json.recentEstimates ?? []);

      setMonthlyUnitsInput(String(json.initialSizing.inputs.monthlyUnitsKwh));
      setPrInput(String(json.initialSizing.inputs.performanceRatio));
      setRoofAreaInput(String(json.profileContext.roofAreaSqFt));
      setLoading(false);
    } catch {
      setLoadError(
        "Network error while loading solar estimator data. Please check your connection and retry."
      );
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  async function handleCalculate(e: React.FormEvent) {
    e.preventDefault();
    setCalcError(null);

    const unitsNum = Number(monthlyUnitsInput);
    const prNum = Number(prInput);
    const roofNum = Number(roofAreaInput);

    if (
      monthlyUnitsInput.trim() === "" ||
      Number.isNaN(unitsNum) ||
      unitsNum < 1 ||
      unitsNum > 50000
    ) {
      setCalcError("Monthly units must be between 1 and 50,000 kWh.");
      return;
    }

    if (Number.isNaN(prNum) || prNum < 0.5 || prNum > 0.95) {
      setCalcError("Performance ratio must be between 0.50 and 0.95.");
      return;
    }

    if (Number.isNaN(roofNum) || roofNum < 50 || roofNum > 20000) {
      setCalcError("Usable roof area must be between 50 and 20,000 sq. ft.");
      return;
    }

    setCalculating(true);
    try {
      const res = await fetch("/api/solar/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          monthlyUnitsKwh: unitsNum,
          performanceRatio: prNum,
          roofAreaSqFt: Math.round(roofNum),
          saveEstimate: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setCalcError(json.error || "Could not compute solar estimate.");
        setCalculating(false);
        return;
      }

      setSizing(json.sizing);
      if (json.recentEstimates) {
        setRecentEstimates(json.recentEstimates);
      }
      setCalculating(false);
    } catch {
      setCalcError("Network error while calculating solar sizing.");
      setCalculating(false);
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
            Fetching NASA POWER daily solar data &amp; calculating capacity...
          </p>
        </div>
      </div>
    );
  }

  // 2. Error State
  if (loadError || !sizing || !profileContext) {
    return (
      <div
        role="alert"
        className="ww-card mx-auto max-w-2xl border-red-300 p-8 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-300 bg-ww-danger-bg text-ww-danger">
          <AlertCircle className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-ww-text">
          Unable to Load Solar Estimator
        </h2>
        <p className="mt-1 text-sm text-ww-secondary">
          {loadError ?? "Unexpected error loading solar sizing."}
        </p>
        <button
          type="button"
          onClick={loadInitialData}
          className="ww-btn-primary mt-5"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const { irradiance, inputs, outputs, assumptions } = sizing;
  const roofBarPct = Math.min(100, Math.max(4, outputs.roofUtilizationPct));

  return (
    <div className="space-y-6">
      {/* Editorial Header Card */}
      <div className="ww-card p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-ww-ink/15 bg-ww-lime px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-ww-ink">
                <Sun className="h-3.5 w-3.5" />
                <span>Estimate · Not a Site Survey</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-ww-border bg-ww-canvas px-3 py-1 text-xs font-semibold text-ww-text">
                <Satellite className="h-3.5 w-3.5" />
                <span>
                  {irradiance.city}: {irradiance.peakSunHours} Peak Sun Hrs/day (
                  {irradiance.source === "nasa_power"
                    ? "NASA POWER Live"
                    : "Stored Fallback"}
                  )
                </span>
              </span>
            </div>

            <h1 className="ww-heading-display mt-3 text-3xl sm:text-4xl">
              SOLAR <span className="ww-serif-accent">Estimator.</span>
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-ww-secondary">
              Sizes your recommended PV system using{" "}
              <strong className="text-ww-text">
                kW = Daily kWh ÷ (Peak Sun Hours × Performance Ratio)
              </strong>
              , matched against your {profileContext.city} household roof area.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/compare?monthlyUnits=${encodeURIComponent(
                String(inputs.monthlyUnitsKwh)
              )}&pr=${encodeURIComponent(String(inputs.performanceRatio))}`}
              className="ww-btn-primary"
            >
              <Scale className="h-4 w-4" />
              <span>Compare On-Grid vs. Hybrid</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>

      {/* Empty Bills Notice (when user has 0 saved bills) */}
      {billsCount === 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-[22px] border border-amber-300 bg-ww-amber-bg p-4 text-xs text-amber-950 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-ww-amber" />
            <div>
              <p className="text-sm font-bold">
                No saved electricity bills yet — showing 300 kWh/month sample
                baseline
              </p>
              <p className="mt-0.5 text-amber-900">
                Save your monthly bills to auto-populate your real average
                monthly units, or enter any monthly kWh amount below.
              </p>
            </div>
          </div>
          <Link href="/bills/new" className="ww-btn-secondary shrink-0">
            <FilePlus2 className="h-4 w-4" />
            <span>Add First Bill</span>
          </Link>
        </div>
      )}

      {/* Main Grid: Left = Sizing Inputs, Right = Sizing Outputs & Roof Comparison */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Solar Sizing Inputs */}
        <div className="ww-card space-y-5 p-6 sm:p-7 lg:col-span-5">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-ww-secondary">
              Sizing Parameters
            </span>
            <h2 className="mt-1 font-display text-xl font-black uppercase tracking-tight text-ww-text">
              Consumption &amp; Roof Inputs
            </h2>
          </div>

          <form onSubmit={handleCalculate} className="space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="solar-monthly-units" className="ww-label">
                  Average Monthly Units (kWh)
                </label>
                {averageMonthlyUnits !== null && (
                  <button
                    type="button"
                    onClick={() =>
                      setMonthlyUnitsInput(String(averageMonthlyUnits))
                    }
                    className="mb-1.5 text-[11px] font-bold text-ww-text underline hover:opacity-80"
                  >
                    Use My Bill Avg ({averageMonthlyUnits} kWh)
                  </button>
                )}
              </div>
              <input
                id="solar-monthly-units"
                type="number"
                min={1}
                max={50000}
                step="1"
                value={monthlyUnitsInput}
                onChange={(e) => setMonthlyUnitsInput(e.target.value)}
                className="ww-input tabular-nums font-bold"
              />
              <p className="mt-1 text-xs text-ww-secondary">
                Daily consumption ={" "}
                <strong className="text-ww-text tabular-nums">
                  {(Math.max(0, Number(monthlyUnitsInput) || 0) / 30).toFixed(
                    2
                  )}{" "}
                  kWh/day
                </strong>{" "}
                (monthly units ÷ 30).
              </p>
            </div>

            <div>
              <label htmlFor="solar-pr" className="ww-label">
                Performance Ratio (Default 0.75)
              </label>
              <input
                id="solar-pr"
                type="number"
                min={0.5}
                max={0.95}
                step="0.01"
                value={prInput}
                onChange={(e) => setPrInput(e.target.value)}
                className="ww-input tabular-nums font-semibold"
              />
              <p className="mt-1 text-xs text-ww-secondary">
                Accounts for inverter, cabling, heat, and dust losses (0.75 =
                75% net yield).
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="solar-roof-sqft" className="ww-label">
                  Usable Unshaded Roof Area (sq. ft.)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setRoofAreaInput(String(profileContext.roofAreaSqFt))
                  }
                  className="mb-1.5 text-[11px] font-bold text-ww-text underline hover:opacity-80"
                >
                  Profile ({profileContext.roofAreaSqFt} sq. ft.)
                </button>
              </div>
              <input
                id="solar-roof-sqft"
                type="number"
                min={50}
                max={20000}
                step="10"
                value={roofAreaInput}
                onChange={(e) => setRoofAreaInput(e.target.value)}
                className="ww-input tabular-nums font-semibold"
              />
              <p className="mt-1 text-xs text-ww-secondary">
                Profile property: {profileContext.propertySizeLabel} (
                {profileContext.roofAreaSqFt} sq. ft. saved in profile).
              </p>
            </div>

            {calcError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl border border-red-300 bg-ww-danger-bg p-3.5 text-xs font-semibold text-red-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-ww-danger" />
                <span>{calcError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={calculating}
              className="ww-btn-primary w-full justify-center"
            >
              {calculating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
              <span>Calculate &amp; Save Solar Estimate</span>
            </button>
          </form>

          {/* NASA POWER Source Details Box */}
          <div className="rounded-2xl border border-ww-border bg-ww-canvas/80 p-4 text-xs text-ww-secondary space-y-1.5">
            <div className="flex items-center justify-between font-bold text-ww-text">
              <span className="inline-flex items-center gap-1.5">
                <Compass className="h-3.5 w-3.5" />
                Solar Data ({irradiance.city})
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${
                  irradiance.source === "nasa_power"
                    ? "border-ww-ink/15 bg-ww-lime text-ww-ink"
                    : "border-amber-300 bg-ww-amber-bg text-amber-950"
                }`}
              >
                {irradiance.source === "nasa_power"
                  ? "NASA POWER API"
                  : "Stored Fallback"}
              </span>
            </div>
            <p className="font-semibold text-ww-text">
              Peak Sun Hours: {irradiance.peakSunHours} hrs/day (kWh/m²/day)
            </p>
            <p className="leading-relaxed">{irradiance.note}</p>
          </div>
        </div>

        {/* Right: Sizing Outputs, Roof Fit Check & Assumptions */}
        <div className="space-y-5 lg:col-span-7">
          {/* 4 Output Metric Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Recommended Capacity (Lime Highlight) */}
            <div className="ww-card-lime p-5">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ww-ink/80">
                <span>Recommended Capacity</span>
                <span className="rounded-full bg-ww-ink px-2.5 py-0.5 text-[10px] font-bold text-ww-lime">
                  ESTIMATE
                </span>
              </div>
              <p className="mt-2 font-display tabular-nums text-3xl font-black text-ww-ink sm:text-4xl">
                {outputs.recommendedKw.toFixed(2)} kW
              </p>
              <p className="mt-1 text-xs font-semibold text-ww-ink/80">
                Practical Array:{" "}
                <strong>{outputs.installedArrayKw.toFixed(2)} kW</strong> (
                {inputs.dailyKwh} kWh/day ÷ ({inputs.peakSunHours} ×{" "}
                {inputs.performanceRatio}))
              </p>
            </div>

            {/* Number of 550W Panels */}
            <div className="ww-card ww-card-hover p-5">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ww-secondary">
                <span>Solar Panels (550 W)</span>
                <Grid className="h-4 w-4 text-ww-text" />
              </div>
              <p className="mt-2 font-display tabular-nums text-3xl font-black text-ww-text sm:text-4xl">
                {outputs.panelCount} Panels
              </p>
              <p className="mt-1 text-xs text-ww-secondary">
                {inputs.panelWattageW} W Tier-1 N-Type Bifacial modules
              </p>
            </div>

            {/* Roof Area Needed vs Available */}
            <div className="ww-card ww-card-hover p-5">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ww-secondary">
                <span>Roof Area Needed</span>
                <Maximize2 className="h-4 w-4 text-ww-text" />
              </div>
              <p className="mt-2 font-display tabular-nums text-3xl font-black text-ww-text sm:text-4xl">
                {outputs.roofAreaNeededSqFt.toLocaleString()} sq. ft.
              </p>
              <p className="mt-1 text-xs text-ww-secondary">
                vs.{" "}
                <strong className="text-ww-text">
                  {inputs.evaluatedRoofAreaSqFt.toLocaleString()} sq. ft.
                </strong>{" "}
                available ({outputs.roofUtilizationPct}% used)
              </p>
            </div>

            {/* Estimated Yearly Generation */}
            <div className="ww-card ww-card-hover p-5">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ww-secondary">
                <span>Est. Yearly Generation</span>
                <Zap className="h-4 w-4 text-ww-text" />
              </div>
              <p className="mt-2 font-display tabular-nums text-3xl font-black text-ww-text sm:text-4xl">
                {outputs.estimatedYearlyGenerationKwh.toLocaleString()} kWh
              </p>
              <p className="mt-1 text-xs text-ww-secondary">
                ~{outputs.estimatedMonthlyGenerationKwh.toLocaleString()}{" "}
                kWh/month average yield
              </p>
            </div>
          </div>

          {/* Roof Fit Assessment Card */}
          <div className="ww-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-black uppercase tracking-tight text-ww-text">
                Roof Area Check (Needed vs. Profile Roof)
              </h3>
              {outputs.fitsOnRoof ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-ww-ink/15 bg-ww-lime px-3 py-1 text-xs font-bold text-ww-ink">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Fits Within Available Roof</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-ww-amber-bg px-3 py-1 text-xs font-bold text-amber-950">
                  <AlertTriangle className="h-3.5 w-3.5 text-ww-amber" />
                  <span>Exceeds Available Roof Space</span>
                </span>
              )}
            </div>

            {/* Visual Roof Bar */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-ww-secondary">
                <span>
                  Required: {outputs.roofAreaNeededSqFt.toLocaleString()} sq. ft.
                  ({outputs.panelCount} × {inputs.sqFtPerPanel} sq. ft.)
                </span>
                <span>
                  Your Roof: {inputs.evaluatedRoofAreaSqFt.toLocaleString()} sq.
                  ft. (Profile:{" "}
                  {inputs.profileRoofAreaSqFt.toLocaleString()} sq. ft.)
                </span>
              </div>
              <div className="h-3.5 w-full overflow-hidden rounded-full border border-ww-border bg-ww-canvas">
                <div
                  style={{ width: `${roofBarPct}%` }}
                  className={`h-full transition-all duration-300 ${
                    outputs.fitsOnRoof ? "bg-ww-ink" : "bg-amber-500"
                  }`}
                />
              </div>
            </div>

            {outputs.fitsOnRoof ? (
              <p className="text-xs leading-relaxed text-ww-secondary">
                Your roof has{" "}
                <strong className="text-ww-text">
                  {outputs.roofRemainingOrDeficitSqFt.toLocaleString()} sq. ft.
                </strong>{" "}
                to spare (can accommodate up to{" "}
                <strong className="text-ww-text">
                  {outputs.maxPanelsOnRoof} panels / {outputs.maxKwOnRoof} kW
                </strong>
                ).
              </p>
            ) : (
              <div className="rounded-xl border border-amber-300 bg-ww-amber-bg p-3.5 text-xs text-amber-950">
                <strong>Roof Constraint Alert:</strong> The recommended{" "}
                {outputs.panelCount}-panel array needs{" "}
                <strong>
                  {Math.abs(
                    outputs.roofRemainingOrDeficitSqFt
                  ).toLocaleString()}{" "}
                  sq. ft.
                </strong>{" "}
                more than your{" "}
                {inputs.evaluatedRoofAreaSqFt.toLocaleString()} sq. ft. roof.
                Your roof fits up to{" "}
                <strong>
                  {outputs.maxPanelsOnRoof} panels ({outputs.maxKwOnRoof} kW)
                </strong>{" "}
                unless an elevated pergola frame is installed.
              </div>
            )}
          </div>

          {/* Clear Assumptions & Not-a-Site-Survey Disclaimer Box */}
          <div className="ww-card p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ww-border pb-3">
              <h3 className="flex items-center gap-2 font-display text-base font-black uppercase tracking-tight text-ww-text">
                <Info className="h-4 w-4" />
                <span>Sizing Assumptions &amp; Estimate Disclaimer</span>
              </h3>
              <span className="rounded-full border border-amber-300 bg-ww-amber-bg px-3 py-0.5 text-[10.5px] font-bold uppercase text-amber-950">
                Estimate · Not a Site Survey
              </span>
            </div>

            <ul className="list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-ww-secondary">
              {assumptions.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>

            <p className="rounded-xl border border-ww-border bg-ww-canvas/80 px-3.5 py-2.5 text-xs font-semibold text-ww-text">
              {sizing.estimateDisclaimer}
            </p>
          </div>
        </div>
      </div>

      {/* User's Saved Solar Estimates History (Per-User Isolation) */}
      {recentEstimates.length > 0 && (
        <div className="ww-card p-6">
          <div className="flex items-center justify-between border-b border-ww-border pb-3">
            <h3 className="flex items-center gap-2 font-display text-base font-black uppercase tracking-tight text-ww-text">
              <History className="h-4 w-4" />
              <span>Your Saved Solar Estimates</span>
            </h3>
            <span className="text-xs text-ww-secondary">
              Saved privately to your account in PostgreSQL
            </span>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-ww-border font-bold uppercase tracking-wider text-ww-secondary">
                  <th className="py-2 pr-3">City</th>
                  <th className="py-2 px-3 text-right">Monthly Usage</th>
                  <th className="py-2 px-3 text-right">Peak Sun Hrs</th>
                  <th className="py-2 px-3 text-right">Recommended</th>
                  <th className="py-2 px-3 text-right">Panels (550W)</th>
                  <th className="py-2 pl-3 text-right">Yearly Gen. (Est.)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ww-border/60">
                {recentEstimates.map((est) => (
                  <tr key={est.id} className="text-ww-text">
                    <td className="py-2 pr-3 font-semibold">{est.city}</td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {Math.round(est.monthlyUnitsKwh).toLocaleString()} kWh
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {est.peakSunHours}h ({est.solarDataSource === "nasa_power" ? "NASA" : "Fallback"})
                    </td>
                    <td className="py-2 px-3 text-right font-bold tabular-nums">
                      {est.recommendedKw} kW
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {est.panelCount}
                    </td>
                    <td className="py-2 pl-3 text-right tabular-nums">
                      {est.yearlyGenerationKwh.toLocaleString()} kWh/yr
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
