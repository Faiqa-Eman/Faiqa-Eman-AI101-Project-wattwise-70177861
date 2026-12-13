import React from "react";
import { requireAuth } from "@/lib/auth";
import { DashboardClient } from "@/components/dashboard/DashboardClient";

export const metadata = {
  title: "Household Dashboard — WattWise",
};

export default async function DashboardPage() {
  await requireAuth("/dashboard");

  return <DashboardClient />;
}
