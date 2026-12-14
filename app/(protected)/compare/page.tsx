import React from "react";
import { requireAuth } from "@/lib/auth";
import { SolarCompareClient } from "@/components/solar/SolarCompareClient";

export const metadata = {
  title: "On-Grid vs. Hybrid Solar Comparison — WattWise",
};

export default async function SolarComparePage({
  searchParams,
}: {
  searchParams: Promise<{ monthlyUnits?: string; pr?: string }>;
}) {
  await requireAuth("/compare");
  const resolvedParams = await searchParams;

  const rawUnits =
    resolvedParams.monthlyUnits !== undefined &&
    resolvedParams.monthlyUnits !== ""
      ? Number(resolvedParams.monthlyUnits)
      : null;
  const initialMonthlyUnitsParam =
    rawUnits !== null && !Number.isNaN(rawUnits) && rawUnits >= 1 && rawUnits <= 50000
      ? Math.round(rawUnits)
      : null;

  const rawPr =
    resolvedParams.pr !== undefined && resolvedParams.pr !== ""
      ? Number(resolvedParams.pr)
      : null;
  const initialPrParam =
    rawPr !== null && !Number.isNaN(rawPr) && rawPr >= 0.5 && rawPr <= 0.95
      ? rawPr
      : null;

  return (
    <SolarCompareClient
      initialMonthlyUnitsParam={initialMonthlyUnitsParam}
      initialPrParam={initialPrParam}
    />
  );
}
