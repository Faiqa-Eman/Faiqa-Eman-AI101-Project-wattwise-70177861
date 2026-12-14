import React from "react";
import { requireAuth } from "@/lib/auth";
import { AppNavbar } from "@/components/AppNavbar";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, profile } = await requireAuth();

  return (
    <div className="min-h-screen flex flex-col bg-ww-canvas text-ww-text">
      <AppNavbar
        userName={user.name}
        userEmail={user.email}
        city={profile.city}
        disco={profile.disco}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-32 sm:px-6 sm:pb-24 lg:px-8 xl:pb-12">
        {children}
      </main>

      <footer className="hidden border-t border-ww-border bg-ww-card py-5 text-center text-xs text-ww-secondary xl:block">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          WattWise Household Energy &amp; Solar Advisor · Estimates are for
          decision-support and do not replace official DISCO bills or site
          surveys.
        </div>
      </footer>
    </div>
  );
}
