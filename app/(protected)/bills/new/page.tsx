import React from "react";
import Link from "next/link";
import { ArrowLeft, History, ScanLine } from "lucide-react";
import { requireAuth } from "@/lib/auth";
import { ManualBillForm } from "@/components/bills/ManualBillForm";

export const metadata = {
  title: "Add Electricity Bill — WattWise",
};

export default async function AddManualBillPage() {
  const { profile } = await requireAuth("/bills/new");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ww-secondary hover:text-ww-text transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to dashboard</span>
          </Link>
          <h1 className="ww-heading-display mt-2 text-3xl sm:text-4xl">
            ADD MANUAL <span className="ww-serif-accent">electricity bill.</span>
          </h1>
          <p className="mt-1.5 text-sm text-ww-secondary">
            Enter your monthly{" "}
            <strong className="text-ww-text">{profile.disco}</strong> bill
            details for <strong className="text-ww-text">{profile.city}</strong>
            . Every record is validated on the server and linked privately to
            your account.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Link href="/bills/upload" className="ww-btn-primary text-xs">
            <ScanLine className="h-4 w-4" />
            <span>Scan Bill with AI</span>
          </Link>
          <Link href="/bills" className="ww-btn-secondary text-xs">
            <History className="h-4 w-4" />
            <span>Bill History</span>
          </Link>
        </div>
      </div>

      <div className="ww-card p-6 sm:p-8">
        <ManualBillForm highUsageAlertKwh={profile.highUsageAlertKwh} />
      </div>
    </div>
  );
}
