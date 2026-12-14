import React from "react";
import { requireAuth } from "@/lib/auth";
import { BillEstimatorClient } from "@/components/estimator/BillEstimatorClient";

export const metadata = {
  title: "Bill Estimator — WattWise",
};

export default async function BillEstimatorPage({
  searchParams,
}: {
  searchParams: Promise<{ units?: string; tariffId?: string }>;
}) {
  await requireAuth("/estimator");
  const resolvedParams = await searchParams;

  const parsedUnits =
    resolvedParams.units !== undefined && resolvedParams.units !== ""
      ? Number(resolvedParams.units)
      : null;

  const initialUnitsParam =
    parsedUnits !== null &&
    !Number.isNaN(parsedUnits) &&
    parsedUnits >= 0 &&
    parsedUnits <= 50000
      ? Math.round(parsedUnits)
      : null;

  const initialTariffIdParam =
    typeof resolvedParams.tariffId === "string" &&
    resolvedParams.tariffId.trim().length > 0
      ? resolvedParams.tariffId.trim()
      : null;

  return (
    <BillEstimatorClient
      initialUnitsParam={initialUnitsParam}
      initialTariffIdParam={initialTariffIdParam}
    />
  );
}
