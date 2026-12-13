import React from "react";
import { Loader2 } from "lucide-react";

export default function ProtectedLoading() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-ww-secondary">
      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-ww-ink/15 bg-ww-lime text-ww-ink">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
      <p className="text-sm font-medium">Loading your household workspace...</p>
    </div>
  );
}
