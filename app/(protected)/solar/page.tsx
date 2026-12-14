import React from "react";
import { requireAuth } from "@/lib/auth";
import { SolarEstimatorClient } from "@/components/solar/SolarEstimatorClient";

export const metadata = {
  title: "Solar Capacity Estimator — WattWise",
};

export default async function SolarEstimatorPage() {
  await requireAuth("/solar");
  return <SolarEstimatorClient />;
}
