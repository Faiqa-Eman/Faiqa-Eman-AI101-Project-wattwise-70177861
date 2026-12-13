import React from "react";
import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";
import { WattWiseLogo } from "@/components/WattWiseLogo";

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-ww-canvas px-4 text-center">
      <WattWiseLogo size="md" showTagline />
      <div className="mt-8 flex h-14 w-14 items-center justify-center rounded-2xl border border-ww-ink/15 bg-ww-lime text-ww-ink">
        <SearchX className="h-7 w-7" />
      </div>
      <h1 className="ww-heading-display mt-5 text-3xl sm:text-4xl">
        PAGE <span className="ww-serif-accent">not found.</span>
      </h1>
      <p className="mt-2 max-w-md text-sm text-ww-secondary">
        The page or record you requested does not exist or belongs to another
        household account.
      </p>
      <Link href="/" className="ww-btn-primary mt-6">
        <ArrowLeft className="h-4 w-4" />
        <span>Return to WattWise</span>
      </Link>
    </div>
  );
}
