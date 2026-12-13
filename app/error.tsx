"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-ww-canvas px-4 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-red-300 bg-ww-danger-bg text-ww-danger">
        <AlertTriangle className="h-7 w-7" />
      </div>
      <h1 className="ww-heading-display mt-5 text-3xl sm:text-4xl">
        SOMETHING <span className="ww-serif-accent">went wrong.</span>
      </h1>
      <p className="mt-2 max-w-md text-sm text-ww-secondary">
        An unexpected error occurred while loading this page. No sensitive
        details were exposed. Please try again.
      </p>
      <div className="mt-6 flex items-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="ww-btn-primary"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Try Again</span>
        </button>
        <Link href="/" className="ww-btn-secondary">
          Go Home
        </Link>
      </div>
    </div>
  );
}
