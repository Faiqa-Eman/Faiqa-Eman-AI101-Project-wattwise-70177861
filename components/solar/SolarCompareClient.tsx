"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BatteryCharging,
  Database,
  FilePlus2,
  History,
  Info,
  Loader2,
  PowerOff,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sun,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SolarEstimateRecord } from "@/lib/db/schema";
import type {
  OnGridVsHybridComparisonResult,
  SolarSystemOptionSummary,
} from "@/lib/solar";
import type { ParsedTariffSchedule } from "@/lib/tariff-engine";
import { formatPkr, formatPkrCompact } from "@/lib/format";

interface CompareGetPayload {
  billsCount: number;
  averageMonthlyUnits: number | null;
  equipmentCount: number;
  tariffs: ParsedTariffSchedule[];
  defaultTariffId: string | null;
  profileContext: {
    city: string;
    disco: string;
    tariffCategory: string;
    roofAreaSqFt: number;
  };
  initialComparison: OnGridVsHybridComparisonResult | null;
  recentEstimates: SolarEstimateRecord[];
}

interface SolarCompareClientProps {
  initialMonthlyUnitsParam: number | null;
  initialPrParam: number | null;
}

export function SolarCompareClient({
  initialMonthlyUnitsParam,
  initialPrParam,
}: SolarCompareClientProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [billsCount, setBillsCount] = useState<number>(0);
  const [averageMonthlyUnits, setAverageMonthlyUnits] = useState<number | null>(
    null
  );
  const [equipmentCount, setEquipmentCount] = useState<number>(0);
  const [tariffs, setTariffs] = useState<ParsedTariffSchedule[]>([]);
  const [profileContext, setProfileContext] =
    useState<CompareGetPayload["profileContext"] | null>(null);

  // Form controls
  const [monthlyUnitsInput, setMonthlyUnitsInput] = useState<string>(
    initialMonthlyUnitsParam !== null ? String(initialMonthlyUnitsParam) : "345"
  );
  const [selectedTariffId, setSelectedTariffId] = useState<string>("");
  const [essentialLoadInput, setEssentialLoadInput] = useState<string>("800");
  const [batteryKwhInput, setBatteryKwhInput] = useState<string>("");
  const [systemKwInput, setSystemKwInput] = useState<string>("");
  const [prValue, setPrValue] = useState<number>(initialPrParam ?? 0.75);

  const [calculating, setCalculating] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [comparison, setComparison] =
    useState<OnGridVsHybridComparisonResult | null>(null);
  const [recentEstimates, setRecentEstimates] = useState<SolarEstimateRecord[]>(
    []
  );

  const runComparisonPost = useCallback(
    async (args: {
      monthlyUnitsKwh: number;
      performanceRatio: number;
      tariffId?: string;
      essentialLoadWatts: number;
      batteryKwhOverride?: number;
      systemKwOverride?: number;
    }) => {
      setCalculating(true);
      setCalcError(null);
      try {
        const res = await fetch("/api/solar/compare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...args,
            saveEstimate: true,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setCalcError(
            json.error || "Unable to compute On-Grid vs. Hybrid comparison."
          );
          setCalculating(false);
          return;
        }
        setComparison(json.comparison);
        if (json.recentEstimates) {
          setRecentEstimates(json.recentEstimates);
        }
        setCalculating(false);
      } catch {
        setCalcError(
          "Network error while comparing solar systems. Please retry."
        );
        setCalculating(false);
      }
    },
    []
  );

  const loadComparison = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/solar/compare", { cache: "no-store" });
      const json = (await res.json()) as CompareGetPayload & { error?: string };
      if (!res.ok) {
        setLoadError(json.error || "Unable to load solar comparison.");
        setLoading(false);
        return;
      }

      setBillsCount(json.billsCount);
      setAverageMonthlyUnits(json.averageMonthlyUnits);
      setEquipmentCount(json.equipmentCount);
      setTariffs(json.tariffs ?? []);
      setProfileContext(json.profileContext);
      setRecentEstimates(json.recentEstimates ?? []);

      const chosenTariff =
        json.defaultTariffId || json.tariffs[0]?.id || "";
      setSelectedTariffId(chosenTariff);

      const effectiveUnits =
        initialMonthlyUnitsParam ??
        json.averageMonthlyUnits ??
        json.initialComparison?.sizing.inputs.monthlyUnitsKwh ??
        345;
      setMonthlyUnitsInput(String(effectiveUnits));

      const effectivePr = initialPrParam ?? 0.75;
      setPrValue(effectivePr);

      if (
        initialMonthlyUnitsParam !== null ||
        initialPrParam !== null
      ) {
        setLoading(false);
        if (json.equipmentCount > 0 && chosenTariff) {
          await runComparisonPost({
            monthlyUnitsKwh: effectiveUnits,
            performanceRatio: effectivePr,
            tariffId: chosenTariff,
            essentialLoadWatts: 800,
          });
        }
      } else {
        setComparison(json.initialComparison);
        setLoading(false);
      }
    } catch {
      setLoadError(
        "Network error while loading solar equipment & tariff data. Please retry."
      );
      setLoading(false);
    }
  }, [initialMonthlyUnitsParam, initialPrParam, runComparisonPost]);

  useEffect(() => {
    loadComparison();
  }, [loadComparison]);

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const unitsNum = Number(monthlyUnitsInput);
    const loadNum = Number(essentialLoadInput);

    if (
      monthlyUnitsInput.trim() === "" ||
      Number.isNaN(unitsNum) ||
      unitsNum < 1 ||
      unitsNum > 50000
    ) {
      setCalcError("Monthly consumption must be between 1 and 50,000 kWh.");
      return;
    }

    if (
      essentialLoadInput.trim() === "" ||
      Number.isNaN(loadNum) ||
      loadNum < 100 ||
      loadNum > 15000
    ) {
      setCalcError("Essential backup load must be between 100 W and 15,000 W.");
      return;
    }

    const sysKw =
      systemKwInput.trim() === "" ? undefined : Number(systemKwInput);
    if (sysKw !== undefined && (Number.isNaN(sysKw) || sysKw < 1 || sysKw > 100)) {
      setCalcError("Optional system capacity must be between 1 and 100 kW.");
      return;
    }

    const batKwh =
      batteryKwhInput.trim() === "" ? undefined : Number(batteryKwhInput);
    if (
      batKwh !== undefined &&
      (Number.isNaN(batKwh) || batKwh < 2.5 || batKwh > 100)
    ) {
      setCalcError("Optional battery size must be between 2.5 and 100 kWh.");
      return;
    }

    runComparisonPost({
      monthlyUnitsKwh: unitsNum,
      performanceRatio: prValue,
      tariffId: selectedTariffId || undefined,
      essentialLoadWatts: Math.round(loadNum),
      systemKwOverride: sysKw,
      batteryKwhOverride: batKwh,
    });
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
            Comparing On-Grid vs. Hybrid equipment costs &amp; tariff savings...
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
          Unable to Load Comparison
        </h2>
        <p className="mt-1 text-sm text-ww-secondary">{loadError}</p>
        <button
          type="button"
          onClick={loadComparison}
          className="ww-btn-primary mt-5"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  // 3. Empty State (if equipment or tariffs table is empty)
  if (equipmentCount === 0 || tariffs.length === 0 || !comparison) {
    return (
      <div className="ww-card border-dashed border-ww-border-strong p-10 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-ww-ink/15 bg-ww-lime text-ww-ink">
          <Database className="h-7 w-7" />
        </div>
        <h2 className="ww-heading-display mt-5 text-2xl sm:text-3xl">
          EQUIPMENT OR TARIFF DATA <span className="ww-serif-accent">empty.</span>
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ww-secondary">
          Active rows in both the{" "}
          <code className="rounded bg-ww-elevated px-1.5 py-0.5 font-semibold text-ww-text">
            equipment
          </code>{" "}
          and{" "}
          <code className="rounded bg-ww-elevated px-1.5 py-0.5 font-semibold text-ww-text">
            tariffs
          </code>{" "}
          PostgreSQL tables are required to compare On-Grid and Hybrid systems.
        </p>
        <button
          type="button"
          onClick={loadComparison}
          className="ww-btn-primary mt-6"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Reload Data</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Editorial Header Card */}
      <div className="ww-card p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-ww-ink/15 bg-ww-lime px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-ww-ink">
                <Scale className="h-3.5 w-3.5" />
                <span>Estimate · Dated DB Equipment Prices</span>
              </span>
              <span className="inline-flex items-center rounded-full border border-ww-border bg-ww-canvas px-3 py-1 text-xs font-semibold text-ww-secondary">
                Quotation Date: {comparison.equipmentQuotationDate} ·{" "}
                {comparison.city} ({comparison.irradiance.peakSunHours} Peak Sun
                Hrs)
              </span>
            </div>

            <h1 className="ww-heading-display mt-3 text-3xl sm:text-4xl">
              ON-GRID <span className="ww-serif-accent">vs. Hybrid.</span>
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-ww-secondary">
              Side-by-side financial payback, tariff-engine bill savings, and
              battery backup comparison powered by PostgreSQL{" "}
              <strong className="text-ww-text">equipment</strong> &amp;{" "}
              <strong className="text-ww-text">tariffs</strong> tables.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link href="/solar" className="ww-btn-secondary">
              <Sun className="h-4 w-4" />
              <span>Solar Sizing</span>
            </Link>
            <Link href="/estimator" className="ww-btn-secondary">
              <span>Tariff Estimator</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>

      {/* No Bills Notice when billsCount === 0 */}
      {billsCount === 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-[22px] border border-amber-300 bg-ww-amber-bg p-4 text-xs text-amber-950 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-ww-amber" />
            <div>
              <p className="text-sm font-bold">
                No saved bills yet — comparing with sample monthly consumption
              </p>
              <p className="mt-0.5 text-amber-900">
                Add your household bills to compare using your actual average
                kWh, or adjust monthly units below.
              </p>
            </div>
          </div>
          <Link href="/bills/new" className="ww-btn-secondary shrink-0">
            <FilePlus2 className="h-4 w-4" />
            <span>Add Bill</span>
          </Link>
        </div>
      )}

      {/* Critical Outage Backup Callout Banner */}
      <div className="flex items-start gap-3 rounded-[22px] border border-amber-300 bg-ww-amber-bg p-4 text-xs text-amber-950">
        <PowerOff className="mt-0.5 h-5 w-5 shrink-0 text-ww-amber" />
        <div className="space-y-0.5">
          <p className="text-sm font-bold">
            Important Grid Outage &amp; Load-Shedding Difference
          </p>
          <p className="leading-relaxed text-amber-900">
            <strong>On-Grid solar provides NO backup power during a grid outage</strong>{" "}
            — safety regulations (anti-islanding) automatically shut off an
            on-grid inverter whenever DISCO power goes down, even in bright
            midday sun. Choose <strong>Hybrid Solar + LiFePO4 Battery</strong> if
            your area experiences load-shedding and you need continuous backup.
          </p>
        </div>
      </div>

      {/* Parameter Control Bar */}
      <form onSubmit={handleFormSubmit} className="ww-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-ww-secondary">
              Simulation Inputs
            </span>
            <h2 className="font-display text-lg font-black uppercase tracking-tight text-ww-text">
              Customize Usage, Tariff &amp; Backup Load
            </h2>
          </div>
          {averageMonthlyUnits !== null && (
            <button
              type="button"
              onClick={() => setMonthlyUnitsInput(String(averageMonthlyUnits))}
              className="text-xs font-bold text-ww-text underline hover:opacity-80"
            >
              Reset to My Bill Avg ({averageMonthlyUnits} kWh/mo)
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="cmp-units" className="ww-label">
              Monthly Usage (kWh)
            </label>
            <input
              id="cmp-units"
              type="number"
              min={1}
              max={50000}
              value={monthlyUnitsInput}
              onChange={(e) => setMonthlyUnitsInput(e.target.value)}
              className="ww-input tabular-nums font-bold"
            />
          </div>

          <div>
            <label htmlFor="cmp-tariff" className="ww-label">
              Tariff Schedule
            </label>
            <select
              id="cmp-tariff"
              value={selectedTariffId}
              onChange={(e) => setSelectedTariffId(e.target.value)}
              className="ww-input"
            >
              {tariffs.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.displayName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="cmp-load-watts" className="ww-label">
              Backup Load (Watts)
            </label>
            <input
              id="cmp-load-watts"
              type="number"
              min={100}
              max={15000}
              step={50}
              value={essentialLoadInput}
              onChange={(e) => setEssentialLoadInput(e.target.value)}
              className="ww-input tabular-nums font-semibold"
            />
          </div>

          <div>
            <label htmlFor="cmp-sys-kw" className="ww-label">
              System kW (Auto if blank)
            </label>
            <input
              id="cmp-sys-kw"
              type="number"
              min={1}
              max={100}
              step="0.55"
              placeholder={`Auto (${comparison.onGrid.installedKw} kW)`}
              value={systemKwInput}
              onChange={(e) => setSystemKwInput(e.target.value)}
              className="ww-input tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="cmp-bat-kwh" className="ww-label">
              Hybrid Battery kWh (Optional)
            </label>
            <input
              id="cmp-bat-kwh"
              type="number"
              min={2.5}
              max={100}
              step="2.5"
              placeholder={`Auto (${comparison.hybrid.battery.nominalCapacityKwh} kWh)`}
              value={batteryKwhInput}
              onChange={(e) => setBatteryKwhInput(e.target.value)}
              className="ww-input tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-ww-secondary">
            Current Baseline Bill (without solar):{" "}
            <strong className="text-ww-text">
              {formatPkr(comparison.baselineBill.totalEstimatedPkr)}/month
            </strong>{" "}
            ({formatPkr(comparison.baselineYearlyBillPkr)}/year est.) ·{" "}
            {profileContext?.city}
          </p>

          <button
            type="submit"
            disabled={calculating}
            className="ww-btn-primary"
          >
            {calculating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Scale className="h-4 w-4" />
            )}
            <span>Update &amp; Save Comparison</span>
          </button>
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
      </form>

      {/* Side-by-Side Comparison Cards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SystemOptionCard
          option={comparison.onGrid}
          highlightLime={false}
          baselineMonthlyPkr={comparison.baselineBill.totalEstimatedPkr}
        />
        <SystemOptionCard
          option={comparison.hybrid}
          highlightLime
          baselineMonthlyPkr={comparison.baselineBill.totalEstimatedPkr}
        />
      </div>

      {/* Recharts Bar Chart: On-Grid vs Hybrid Financial Comparison */}
      <div className="ww-card p-6 sm:p-7">
        <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-ww-secondary">
              Visual Cost &amp; Savings Comparison (PKR)
            </span>
            <h2 className="mt-0.5 flex items-center gap-2 font-display text-xl font-black uppercase tracking-tight text-ww-text">
              <BarChart3 className="h-5 w-5" />
              <span>On-Grid vs. Hybrid Financial Profile</span>
            </h2>
          </div>

          <span className="text-xs font-semibold text-ww-secondary">
            Hybrid Battery + Inverter Premium:{" "}
            <strong className="text-ww-text">
              +{formatPkr(comparison.costDifferencePkr)}
            </strong>
          </span>
        </div>

        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={comparison.chartData}
              margin={{ top: 12, right: 16, left: 8, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#E5E2D9"
              />
              <XAxis
                dataKey="metric"
                tick={{ fontSize: 12, fill: "#0A0A0A", fontWeight: 700 }}
                axisLine={{ stroke: "#E2DFD5" }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(val: number) => formatPkrCompact(val)}
                tick={{ fontSize: 12, fill: "#4A4A46" }}
                axisLine={false}
                tickLine={false}
                width={68}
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
                formatter={(value: number, name: string) => [
                  `${formatPkr(value)} (Est.)`,
                  name,
                ]}
              />
              <Legend
                wrapperStyle={{ fontSize: "12px", fontWeight: 700 }}
              />
              <Bar
                dataKey="onGridPkr"
                name="On-Grid Solar"
                fill="#0A0A0A"
                radius={[8, 8, 0, 0]}
                maxBarSize={52}
              />
              <Bar
                dataKey="hybridPkr"
                name="Hybrid + Battery"
                fill="#D9FF3F"
                stroke="#0A0A0A"
                strokeWidth={1.5}
                radius={[8, 8, 0, 0]}
                maxBarSize={52}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Equipment Source Note & Estimate Disclaimer */}
        <div className="mt-4 flex flex-col justify-between gap-2 rounded-xl border border-ww-border bg-ww-canvas/75 px-4 py-3 text-xs text-ww-secondary sm:flex-row sm:items-center">
          <p className="inline-flex items-center gap-1.5">
            <Info className="h-4 w-4 shrink-0 text-ww-amber" />
            <span>
              Equipment Table Note:{" "}
              <strong className="text-ww-text">
                {comparison.equipmentSourceNote}
              </strong>{" "}
              (Dated {comparison.equipmentQuotationDate}).
            </span>
          </p>
          <span className="font-semibold text-ww-text">
            {comparison.estimateDisclaimer}
          </span>
        </div>
      </div>

      {/* User's Saved Solar & Comparison History */}
      {recentEstimates.length > 0 && (
        <div className="ww-card p-6">
          <div className="flex items-center justify-between border-b border-ww-border pb-3">
            <h3 className="flex items-center gap-2 font-display text-base font-black uppercase tracking-tight text-ww-text">
              <History className="h-4 w-4" />
              <span>Your Saved Solar &amp; Comparison Snapshots</span>
            </h3>
            <span className="text-xs text-ww-secondary">
              Stored per user in{" "}
              <code className="rounded bg-ww-elevated px-1 py-0.5 font-semibold text-ww-text">
                solar_estimates
              </code>
            </span>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-ww-border font-bold uppercase tracking-wider text-ww-secondary">
                  <th className="py-2 pr-3">City</th>
                  <th className="py-2 px-3 text-right">Usage</th>
                  <th className="py-2 px-3 text-right">System Size</th>
                  <th className="py-2 px-3 text-right">On-Grid Cost</th>
                  <th className="py-2 pl-3 text-right">Hybrid Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ww-border/60">
                {recentEstimates.map((est) => {
                  let parsedCmp: {
                    onGridCostPkr?: number;
                    hybridCostPkr?: number;
                  } | null = null;
                  if (est.comparisonJson) {
                    try {
                      parsedCmp = JSON.parse(est.comparisonJson);
                    } catch {
                      parsedCmp = null;
                    }
                  }
                  return (
                    <tr key={est.id} className="text-ww-text">
                      <td className="py-2 pr-3 font-semibold">{est.city}</td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {Math.round(est.monthlyUnitsKwh).toLocaleString()} kWh/mo
                      </td>
                      <td className="py-2 px-3 text-right font-bold tabular-nums">
                        {est.recommendedKw} kW ({est.panelCount} panels)
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {parsedCmp?.onGridCostPkr
                          ? formatPkr(parsedCmp.onGridCostPkr)
                          : "—"}
                      </td>
                      <td className="py-2 pl-3 text-right tabular-nums">
                        {parsedCmp?.hybridCostPkr
                          ? formatPkr(parsedCmp.hybridCostPkr)
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function SystemOptionCard({
  option,
  highlightLime,
  baselineMonthlyPkr,
}: {
  option: SolarSystemOptionSummary;
  highlightLime: boolean;
  baselineMonthlyPkr: number;
}) {
  return (
    <div className="ww-card flex flex-col justify-between overflow-hidden p-6 sm:p-7 space-y-5">
      <div className="space-y-4">
        {/* Card Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${
                highlightLime
                  ? "border-ww-ink/20 bg-ww-lime text-ww-ink"
                  : "border-ww-border-strong bg-ww-canvas text-ww-text"
              }`}
            >
              {option.hasOutageBackup ? (
                <BatteryCharging className="h-3.5 w-3.5" />
              ) : (
                <Sun className="h-3.5 w-3.5" />
              )}
              <span>
                {option.installedKw} kW Array ({option.panelCount} × 550W) ·
                Estimate
              </span>
            </span>
            <h3 className="mt-2 font-display text-2xl font-black uppercase tracking-tight text-ww-text">
              {option.title}
            </h3>
            <p className="mt-0.5 text-xs text-ww-secondary">{option.subtitle}</p>
          </div>
        </div>

        {/* Initial Cost Highlight Box */}
        <div
          className={`rounded-2xl border p-4 ${
            highlightLime
              ? "border-ww-ink/20 bg-ww-lime text-ww-ink"
              : "border-ww-border bg-ww-canvas/90 text-ww-text"
          }`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider opacity-80">
              Estimated Initial Cost
            </span>
            <span className="text-xs font-bold tabular-nums">
              Simple Payback:{" "}
              {option.simplePaybackYears !== null
                ? `${option.simplePaybackYears} yrs`
                : "N/A"}
            </span>
          </div>
          <p className="mt-1 font-display text-3xl font-black tabular-nums sm:text-4xl">
            {formatPkr(option.initialCostPkr)}
          </p>
        </div>

        {/* Key Performance & Financial Grid */}
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-ww-border bg-ww-canvas/60 p-3">
            <p className="font-semibold text-ww-secondary">Yearly Generation</p>
            <p className="mt-1 font-display text-lg font-black tabular-nums text-ww-text">
              {option.yearlyGenerationKwh.toLocaleString()} kWh
            </p>
            <p className="text-[11px] text-ww-muted">
              ~{option.monthlyGenerationKwh.toLocaleString()} kWh/mo
            </p>
          </div>

          <div className="rounded-xl border border-ww-border bg-ww-canvas/60 p-3">
            <p className="font-semibold text-ww-secondary">
              Est. Yearly Savings
            </p>
            <p className="mt-1 font-display text-lg font-black tabular-nums text-ww-text">
              {formatPkr(option.yearlySavingsPkr)}
            </p>
            <p className="text-[11px] text-ww-muted">
              {formatPkr(option.monthlySavingsPkr)}/mo saved
            </p>
          </div>

          <div className="rounded-xl border border-ww-border bg-ww-canvas/60 p-3">
            <p className="font-semibold text-ww-secondary">
              Residual Monthly Bill
            </p>
            <p className="mt-1 font-display text-lg font-black tabular-nums text-ww-text">
              {formatPkr(option.residualMonthlyBillPkr)}
            </p>
            <p className="text-[11px] text-ww-muted">
              down from {formatPkr(baselineMonthlyPkr)}/mo ({option.residualMonthlyUnits}{" "}
              grid units)
            </p>
          </div>

          <div className="rounded-xl border border-ww-border bg-ww-canvas/60 p-3">
            <p className="font-semibold text-ww-secondary">Simple Payback</p>
            <p className="mt-1 font-display text-lg font-black tabular-nums text-ww-text">
              {option.simplePaybackYears !== null
                ? `${option.simplePaybackYears} Years`
                : "—"}
            </p>
            <p className="text-[11px] text-ww-muted">
              5-yr savings: {formatPkrCompact(option.fiveYearGrossSavingsPkr)}
            </p>
          </div>
        </div>

        {/* Battery & Grid Outage Backup Section */}
        <div
          className={`rounded-2xl border p-4 text-xs ${
            option.hasOutageBackup
              ? "border-ww-ink/15 bg-ww-canvas"
              : "border-amber-300 bg-ww-amber-bg text-amber-950"
          }`}
        >
          <div className="flex items-center justify-between font-bold">
            <span className="inline-flex items-center gap-1.5">
              {option.hasOutageBackup ? (
                <ShieldCheck className="h-4 w-4 text-ww-ink" />
              ) : (
                <PowerOff className="h-4 w-4 text-ww-amber" />
              )}
              <span>Grid Outage &amp; Battery Backup</span>
            </span>
            <span>
              {option.hasOutageBackup
                ? `~${option.battery.estimatedBackupHours} hrs Backup`
                : "0 hrs (No Backup)"}
            </span>
          </div>

          {option.battery.included ? (
            <div className="mt-2 grid grid-cols-3 gap-2 border-t border-ww-border pt-2 text-[11px]">
              <div>
                <p className="text-ww-secondary">Battery Size</p>
                <p className="font-bold tabular-nums text-ww-text">
                  {option.battery.nominalCapacityKwh} kWh LiFePO4
                </p>
              </div>
              <div>
                <p className="text-ww-secondary">
                  Usable ({option.battery.dodPct}% DoD)
                </p>
                <p className="font-bold tabular-nums text-ww-text">
                  {option.battery.usableCapacityKwh} kWh
                </p>
              </div>
              <div>
                <p className="text-ww-secondary">
                  @ {option.battery.essentialLoadWatts} W Load
                </p>
                <p className="font-bold tabular-nums text-ww-text">
                  ~{option.battery.estimatedBackupHours} Hours
                </p>
              </div>
            </div>
          ) : null}

          <p className="mt-2 leading-relaxed opacity-90">
            {option.outageBackupNote}
          </p>
        </div>
      </div>

      {/* Itemized DB Equipment Breakdown */}
      <div className="border-t border-ww-border pt-4">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-ww-secondary">
          Itemized Equipment Breakdown (PostgreSQL{" "}
          <code className="font-semibold text-ww-text">equipment</code> Table)
        </p>
        <div className="space-y-1.5 text-xs">
          {option.equipmentLines.map((line) => (
            <div
              key={line.equipmentId}
              className="flex items-start justify-between gap-2 text-ww-secondary"
            >
              <span className="leading-snug">
                <strong className="text-ww-text">{line.name}</strong> (
                {line.quantityLabel})
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-ww-text">
                {formatPkr(line.lineTotalPkr)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
