import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAuth } from "@/lib/auth";
import { ProfileForm } from "@/components/profile/ProfileForm";

export const metadata = {
  title: "Household Profile & Settings — WattWise",
};

export default async function ProfilePage() {
  const { user, profile } = await requireAuth("/profile");

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ww-secondary hover:text-ww-text transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to dashboard</span>
        </Link>
        <h1 className="ww-heading-display mt-2 text-3xl sm:text-4xl">
          HOUSEHOLD <span className="ww-serif-accent">profile &amp; tariff.</span>
        </h1>
        <p className="mt-1.5 text-sm text-ww-secondary">
          Configure your city, DISCO provider, NEPRA tariff category, roof area,
          and alert thresholds.
        </p>
      </div>

      <ProfileForm
        initialName={user.name}
        email={user.email}
        initialProfile={profile}
      />
    </div>
  );
}
