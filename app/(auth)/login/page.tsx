import React, { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { WattWiseLogo } from "@/components/WattWiseLogo";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata = {
  title: "Sign In — WattWise",
};

export default function LoginPage() {
  return (
    <div className="relative min-h-screen flex flex-col justify-center overflow-hidden bg-ww-canvas px-4 py-12 sm:px-6 lg:px-8">
      <div
        aria-hidden="true"
        className="ww-watermark absolute inset-x-0 top-1/3 text-center text-[20vw]"
      >
        LOGIN
      </div>

      <div className="relative mx-auto w-full max-w-md">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ww-secondary hover:text-ww-text transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to home</span>
        </Link>

        <div className="ww-card mt-4 rounded-[24px] p-6 sm:p-8">
          <div className="mb-6 text-center">
            <Link href="/" className="inline-block">
              <WattWiseLogo size="md" />
            </Link>
            <h1 className="ww-heading-display mt-5 text-3xl">
              WELCOME <span className="ww-serif-accent">back.</span>
            </h1>
            <p className="mt-1.5 text-sm text-ww-secondary">
              Sign in to manage your household bills &amp; solar estimates
            </p>
          </div>

          <Suspense
            fallback={
              <div className="py-8 text-center text-sm text-ww-secondary">
                Loading sign-in form...
              </div>
            }
          >
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
