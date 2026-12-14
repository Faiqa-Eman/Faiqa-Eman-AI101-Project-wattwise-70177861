import React from "react";
import { requireAuth } from "@/lib/auth";
import { AdvisorClient } from "@/components/advisor/AdvisorClient";

export const metadata = {
  title: "AI Energy & Solar Advisor — WattWise",
};

export default async function AdvisorPage() {
  await requireAuth("/advisor");
  return <AdvisorClient />;
}
