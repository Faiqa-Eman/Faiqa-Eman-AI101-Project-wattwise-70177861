"use client";

import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function SolarCompareError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="ww-card mx-auto max-w-2xl border-red-300 p-8 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-300 bg-ww-danger-bg text-ww-danger">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h2 className="mt-4 text-lg font-bold text-ww-text">
        Unable to load On-Grid vs. Hybrid Comparison
      </h2>
      <p className="mt-1 text-sm text-ww-secondary">
        Something interrupted loading solar equipment and payback data. Please
        retry.
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="ww-btn-primary mt-5"
      >
        <RotateCcw className="h-4 w-4" />
        <span>Retry</span>
      </button>
    </div>
  );
}
