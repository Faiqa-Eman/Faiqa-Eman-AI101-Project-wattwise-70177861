import React from "react";
import { Loader2 } from "lucide-react";

export default function ProfileLoading() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="h-16 animate-pulse rounded-[22px] border border-ww-border bg-ww-card" />
      <div className="ww-card flex min-h-[320px] flex-col items-center justify-center gap-3 p-8 text-ww-secondary">
        <Loader2 className="h-6 w-6 animate-spin text-ww-text" />
        <p className="text-sm font-medium">Loading household profile...</p>
      </div>
    </div>
  );
}
