import React from "react";
import Link from "next/link";
import { ArrowLeft, FilePlus2, History } from "lucide-react";
import { requireAuth } from "@/lib/auth";
import { getDailyAiQuota } from "@/lib/quota";
import { BillUploadClient } from "@/components/bills/BillUploadClient";

export const metadata = {
  title: "Scan Bill with AI — WattWise",
};

export default async function BillUploadPage() {
  const { user, profile } = await requireAuth("/bills/upload");
  const initialQuota = await getDailyAiQuota(user.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ww-secondary hover:text-ww-text transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to dashboard</span>
          </Link>
          <h1 className="ww-heading-display mt-2 text-3xl sm:text-4xl">
            AI BILL <span className="ww-serif-accent">scan &amp; review.</span>
          </h1>
          <p className="mt-1.5 text-sm text-ww-secondary">
            Upload a JPG, PNG, or PDF electricity bill (max 5 MB). Review and
            edit every extracted value side-by-side before saving.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/bills/new" className="ww-btn-secondary text-xs">
            <FilePlus2 className="h-4 w-4" />
            <span>Manual Entry</span>
          </Link>
          <Link href="/bills" className="ww-btn-secondary text-xs">
            <History className="h-4 w-4" />
            <span>Bill History</span>
          </Link>
        </div>
      </div>

      <BillUploadClient
        initialQuota={initialQuota}
        defaultTariffCategory={profile.tariffCategory}
        disco={profile.disco}
        city={profile.city}
      />
    </div>
  );
}
