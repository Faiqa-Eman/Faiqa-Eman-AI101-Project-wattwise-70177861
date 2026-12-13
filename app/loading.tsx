import React from "react";
import { Loader2 } from "lucide-react";

export default function RootLoading() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-ww-canvas text-ww-secondary">
      <div className="flex h-11 w-11 items-center justify-center rounded-full border border-ww-ink/15 bg-ww-lime text-ww-ink">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
      <p className="text-sm font-medium">Loading WattWise...</p>
    </div>
  );
}
