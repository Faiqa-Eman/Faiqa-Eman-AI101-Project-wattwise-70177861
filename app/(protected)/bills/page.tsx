import React, { Suspense } from "react";
import Link from "next/link";
import { FilePlus2, Loader2, ScanLine } from "lucide-react";
import { requireAuth } from "@/lib/auth";
import { BillHistoryClient } from "@/components/bills/BillHistoryClient";

export const metadata = {
  title: "Bill History — WattWise",
};

export default async function BillHistoryPage() {
  const { profile } = await requireAuth("/bills");

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="ww-heading-display text-3xl sm:text-4xl">
            ELECTRICITY <span className="ww-serif-accent">bill history.</span>
          </h1>
          <p className="mt-1.5 text-sm text-ww-secondary">
            View, edit, or delete your verified{" "}
            <strong className="text-ww-text">{profile.disco}</strong> monthly
            records ({profile.city}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/bills/upload" className="ww-btn-primary shrink-0">
            <ScanLine className="h-4 w-4" />
            <span>Scan Bill (AI)</span>
          </Link>
          <Link href="/bills/new" className="ww-btn-secondary shrink-0">
            <FilePlus2 className="h-4 w-4" />
            <span>Add Manual Bill</span>
          </Link>
        </div>
      </div>

      <Suspense
        fallback={
          <div className="ww-card flex min-h-[240px] items-center justify-center gap-2 p-8 text-sm text-ww-secondary">
            <Loader2 className="h-5 w-5 animate-spin text-ww-text" />
            <span>Loading bill history...</span>
          </div>
        }
      >
        <BillHistoryClient highUsageAlertKwh={profile.highUsageAlertKwh} />
      </Suspense>
    </div>
  );
}
