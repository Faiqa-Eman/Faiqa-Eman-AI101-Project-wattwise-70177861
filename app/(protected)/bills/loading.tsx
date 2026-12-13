import React from "react";
import { Loader2 } from "lucide-react";

export default function BillsLoading() {
  return (
    <div className="space-y-6">
      <div className="h-14 animate-pulse rounded-[22px] border border-ww-border bg-ww-card" />
      <div className="ww-card flex min-h-[300px] flex-col items-center justify-center gap-3 p-8 text-ww-secondary">
        <Loader2 className="h-7 w-7 animate-spin text-ww-text" />
        <p className="text-sm font-medium">Loading your bill history...</p>
      </div>
    </div>
  );
}
