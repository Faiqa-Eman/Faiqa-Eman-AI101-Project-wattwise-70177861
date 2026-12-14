import React from "react";
import { Loader2 } from "lucide-react";

export default function SolarEstimatorLoading() {
  return (
    <div className="space-y-6">
      <div className="h-28 animate-pulse rounded-[22px] border border-ww-border bg-ww-card" />
      <div className="ww-card flex min-h-[340px] flex-col items-center justify-center gap-3 p-8 text-ww-secondary">
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-ww-ink/15 bg-ww-lime text-ww-ink">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
        <p className="text-sm font-medium">
          Fetching NASA POWER daily solar irradiance &amp; sizing array...
        </p>
      </div>
    </div>
  );
}
