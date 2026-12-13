import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  AlertTriangle,
  BatteryCharging,
  Check,
  FileSpreadsheet,
  Languages,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
} from "lucide-react";
import { WattWiseLogo } from "@/components/WattWiseLogo";
import { getCurrentAuth } from "@/lib/auth";

export default async function LandingPage() {
  const auth = await getCurrentAuth();

  return (
    <div className="min-h-screen flex flex-col bg-ww-canvas text-ww-text overflow-x-hidden">
      {/* Editorial Top Bar */}
      <header className="sticky top-0 z-40 border-b border-ww-border bg-ww-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <Link href="/" aria-label="WattWise Home">
            <WattWiseLogo size="md" showTagline />
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-semibold text-ww-secondary md:flex">
            <a
              href="#features"
              className="hover:text-ww-text transition-colors"
            >
              Features
            </a>
            <a
              href="#workflow"
              className="hover:text-ww-text transition-colors"
            >
              How It Works
            </a>
            <a
              href="#engineering"
              className="hover:text-ww-text transition-colors"
            >
              Solar Math
            </a>
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {auth ? (
              <Link
                href="/dashboard"
                className="group inline-flex items-center gap-2.5 rounded-full border border-ww-ink/15 bg-ww-lime pl-5 pr-2 py-1.5 text-sm font-bold text-ww-ink shadow-sm transition-all hover:bg-ww-lime-hover"
              >
                <span>Dashboard</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ww-ink text-ww-lime transition-transform group-hover:translate-x-0.5">
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-full px-4 py-2 text-sm font-semibold text-ww-text hover:bg-ww-elevated transition-colors"
                >
                  Log In
                </Link>
                <Link
                  href="/register"
                  className="group inline-flex items-center gap-2.5 rounded-full border border-ww-ink/15 bg-ww-lime pl-5 pr-2 py-1.5 text-sm font-bold text-ww-ink shadow-sm transition-all hover:bg-ww-lime-hover"
                >
                  <span>Get Started</span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ww-ink text-ww-lime transition-transform group-hover:translate-x-0.5">
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* HERO SECTION with Giant Faint "ENERGY" Watermark */}
        <section className="relative overflow-hidden pt-12 pb-20 sm:pt-20 sm:pb-28">
          <div
            aria-hidden="true"
            className="ww-watermark absolute inset-x-0 top-10 text-center text-[22vw] sm:top-6"
          >
            ENERGY
          </div>

          <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-4xl text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-ww-border bg-ww-card px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-ww-text shadow-xs">
                <span className="h-2.5 w-2.5 rounded-full border border-ww-ink/30 bg-ww-lime" />
                <span>Lahore (LESCO) &amp; Pakistan Household Energy AI</span>
              </div>

              <h1 className="ww-heading-display mt-7 text-4xl sm:text-6xl lg:text-[5.15rem]">
                UNDERSTAND YOUR BILL.
                <span className="mt-1 block ww-serif-accent text-ww-text">
                  Power your savings.
                </span>
              </h1>

              <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-ww-secondary sm:text-lg">
                Decode confusing DISCO charges, prevent expensive NEPRA 200-unit
                slab jumps, forecast next month&apos;s bill, and compare On-Grid
                vs. Hybrid solar payback in PKR — clearly explained in English
                and Urdu.
              </p>

              {/* Signature Lime Pill CTA + Secondary Pill */}
              <div className="mt-9 flex flex-col items-center justify-center gap-3.5 sm:flex-row">
                <Link
                  href={auth ? "/dashboard" : "/register"}
                  className="group inline-flex w-full items-center justify-between gap-4 rounded-full border border-ww-ink/15 bg-ww-lime pl-7 pr-2.5 py-2.5 text-base font-bold text-ww-ink shadow-sm transition-all duration-200 hover:bg-ww-lime-hover hover:shadow-md sm:w-auto"
                >
                  <span>{auth ? "Open Dashboard" : "Get Started"}</span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ww-ink text-ww-lime transition-transform duration-200 group-hover:translate-x-0.5">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </Link>

                <Link
                  href={auth ? "/profile" : "/login"}
                  className="ww-btn-secondary w-full px-7 py-3.5 text-base sm:w-auto"
                >
                  <span>
                    {auth ? "Household Profile" : "Sign In to Account"}
                  </span>
                </Link>
              </div>

              {/* Trust Badges */}
              <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-semibold uppercase tracking-wider text-ww-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-ww-lime text-ww-ink">
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                  Human-Verified OCR
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-ww-lime text-ww-ink">
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                  Configurable NEPRA Slabs
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-ww-lime text-ww-ink">
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                  English &amp; اردو Advice
                </span>
              </div>
            </div>

            {/* Hero Bento Preview Strip */}
            <div className="mt-14 grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left Card: Slab Watch */}
              <div className="rounded-[24px] border border-ww-border bg-ww-card p-6 sm:p-7 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-ww-secondary">
                    5 Marla · LESCO A-1a
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-ww-amber-bg px-3 py-1 text-xs font-bold text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5 text-ww-amber" />
                    Slab Watch
                  </span>
                </div>

                <p className="mt-4 font-display text-3xl font-black tracking-tight text-ww-text tabular-nums">
                  194 <span className="text-lg font-bold text-ww-secondary">/ 200 kWh</span>
                </p>

                <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-ww-elevated p-0.5">
                  <div className="h-full w-[96%] rounded-full bg-ww-ink" />
                </div>

                <p className="mt-3 text-xs leading-relaxed text-ww-secondary">
                  Only <strong className="text-ww-text">6 units</strong> away
                  from crossing the 200-unit Protected A-1a limit and triggering
                  steep unprotected slab charges.
                </p>
              </div>

              {/* Middle Card: Next Month Forecast */}
              <div className="rounded-[24px] border border-ww-border bg-ww-card p-6 sm:p-7 lg:col-span-3 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-ww-secondary">
                    Next-Month Forecast
                  </span>
                  <TrendingUp className="h-4 w-4 text-ww-text" />
                </div>

                <div className="my-4">
                  <p className="font-display text-3xl font-black tracking-tight text-ww-text tabular-nums">
                    315 kWh
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ww-secondary">
                    Est. Bill:{" "}
                    <strong className="text-ww-text tabular-nums">
                      Rs. 15,480
                    </strong>
                  </p>
                </div>

                <span className="inline-block self-start rounded-full bg-ww-elevated px-3 py-1 text-[11px] font-semibold text-ww-secondary">
                  Moving Avg + Lahore Seasonality
                </span>
              </div>

              {/* Right Card: Highlighted Lime Solar Card */}
              <div className="rounded-[24px] border border-ww-ink/15 bg-ww-lime p-6 sm:p-7 text-ww-ink lg:col-span-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-ww-ink/80">
                    Lahore Solar Sizing
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ww-ink text-ww-lime">
                    <Sun className="h-4 w-4" />
                  </span>
                </div>

                <div className="my-4">
                  <p className="font-display text-3xl font-black tracking-tight text-ww-ink tabular-nums">
                    3.5 kW SYSTEM
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ww-ink/85">
                    5.3 Peak Sun Hrs ·{" "}
                    <strong className="underline decoration-ww-ink/40">
                      ~3.2 Yr Payback
                    </strong>
                  </p>
                </div>

                <p className="text-xs font-medium leading-relaxed text-ww-ink/85">
                  Grounded AI Advisor explains On-Grid vs. Hybrid battery trade-offs
                  in English &amp; اردو.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* "Small fixes. BIG POSSIBILITIES." 4-Card Feature Row */}
        <section
          id="features"
          className="relative overflow-hidden border-t border-ww-border py-20 sm:py-28"
        >
          <div
            aria-hidden="true"
            className="ww-watermark absolute inset-x-0 top-10 text-center text-[23vw]"
          >
            SOLAR
          </div>

          <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
              <div>
                <span className="text-xs font-bold uppercase tracking-widest text-ww-secondary">
                  Core Platform Capabilities
                </span>
                <h2 className="ww-heading-display mt-2 text-3xl sm:text-5xl">
                  <span className="ww-serif-accent mr-3">Small fixes.</span>
                  BIG POSSIBILITIES.
                </h2>
              </div>
              <p className="max-w-md text-sm leading-relaxed text-ww-secondary">
                Four connected engineering and AI modules built specifically for
                Pakistani electricity bills, NEPRA slabs, and rooftop solar
                decisions.
              </p>
            </div>

            {/* 4 Feature Cards in a Row (Card 3 highlighted in Lime) */}
            <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {/* Card 1: Bill Scan */}
              <div className="rounded-[24px] border border-ww-border bg-ww-card p-7 flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:border-ww-ink/30">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-ww-border bg-ww-canvas text-ww-text">
                      <ScanLine className="h-5 w-5" />
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider text-ww-muted">
                      01
                    </span>
                  </div>
                  <h3 className="mt-7 font-display text-xl font-black uppercase tracking-tight text-ww-text">
                    BILL SCAN
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-ww-secondary">
                    Upload a JPG, PNG, or PDF bill (up to 5 MB) or enter units
                    manually. Vision AI extracts fields with confidence scores
                    for your review before saving.
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-ww-border flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ww-text">
                  <span>Vision OCR + Review</span>
                  <ArrowUpRight className="h-4 w-4" />
                </div>
              </div>

              {/* Card 2: Forecast */}
              <div className="rounded-[24px] border border-ww-border bg-ww-card p-7 flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:border-ww-ink/30">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-ww-border bg-ww-canvas text-ww-text">
                      <TrendingUp className="h-5 w-5" />
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider text-ww-muted">
                      02
                    </span>
                  </div>
                  <h3 className="mt-7 font-display text-xl font-black uppercase tracking-tight text-ww-text">
                    FORECAST
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-ww-secondary">
                    Predict next month&apos;s kWh consumption using your bill
                    history and seasonal curves, paired with a versioned,
                    configurable NEPRA slab calculator.
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-ww-border flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ww-text">
                  <span>Units &amp; PKR Estimate</span>
                  <ArrowUpRight className="h-4 w-4" />
                </div>
              </div>

              {/* Card 3: Solar Estimator (HIGHLIGHTED IN LIME) */}
              <div className="rounded-[24px] border border-ww-ink/20 bg-ww-lime p-7 text-ww-ink flex flex-col justify-between shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-md">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-ww-ink text-ww-lime">
                      <Sun className="h-5 w-5" />
                    </span>
                    <span className="rounded-full border border-ww-ink/25 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-ww-ink">
                      Featured
                    </span>
                  </div>
                  <h3 className="mt-7 font-display text-xl font-black uppercase tracking-tight text-ww-ink">
                    SOLAR ESTIMATOR
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-ww-ink/85">
                    Size the ideal system using Lahore&apos;s 5.3 peak sun hours,
                    performance ratio, and your Marla roof space so you never
                    under- or over-install.
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-ww-ink/15 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ww-ink">
                  <span>Lahore Irradiance Data</span>
                  <ArrowUpRight className="h-4 w-4" />
                </div>
              </div>

              {/* Card 4: On-Grid vs Hybrid */}
              <div className="rounded-[24px] border border-ww-border bg-ww-card p-7 flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:border-ww-ink/30">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-ww-border bg-ww-canvas text-ww-text">
                      <BatteryCharging className="h-5 w-5" />
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider text-ww-muted">
                      04
                    </span>
                  </div>
                  <h3 className="mt-7 font-display text-xl font-black uppercase tracking-tight text-ww-text">
                    ON-GRID VS HYBRID
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-ww-secondary">
                    Compare upfront PKR cost, annual savings, payback years, and
                    battery load-shedding backup — explained in English and Urdu
                    with zero invented math.
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-ww-border flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ww-text">
                  <span>Cost, Battery &amp; Payback</span>
                  <ArrowUpRight className="h-4 w-4" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS SECTION with Faint "SAVINGS" Watermark */}
        <section
          id="workflow"
          className="relative overflow-hidden border-t border-ww-border py-20 sm:py-28"
        >
          <div
            aria-hidden="true"
            className="ww-watermark absolute inset-x-0 top-10 text-center text-[20vw]"
          >
            SAVINGS
          </div>

          <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <span className="text-xs font-bold uppercase tracking-widest text-ww-secondary">
                Step-by-Step Flow
              </span>
              <h2 className="ww-heading-display mt-2 text-3xl sm:text-5xl">
                CLEAR NUMBERS.{" "}
                <span className="ww-serif-accent">Smarter decisions.</span>
              </h2>
            </div>

            <div className="mt-14 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  step: "01",
                  title: "HOUSEHOLD PROFILE",
                  desc: "Set your city (Lahore), DISCO (LESCO), NEPRA tariff category, and roof size in Marlas.",
                  icon: ShieldCheck,
                },
                {
                  step: "02",
                  title: "ADD OR SCAN BILLS",
                  desc: "Upload a bill image/PDF or enter monthly kWh and PKR manually with instant validation.",
                  icon: FileSpreadsheet,
                },
                {
                  step: "03",
                  title: "TRACK & FORECAST",
                  desc: "Monitor monthly units bars, PKR trend lines, slab warnings, and next-month forecasts.",
                  icon: Sparkles,
                },
                {
                  step: "04",
                  title: "SOLAR & AI ADVICE",
                  desc: "Compare On-Grid vs Hybrid solar and read grounded recommendations in English or اردو.",
                  icon: Languages,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.step}
                    className="rounded-[24px] border border-ww-border bg-ww-card p-7"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center justify-center rounded-full border border-ww-ink/15 bg-ww-lime px-3 py-1 font-display text-xs font-black text-ww-ink">
                        STEP {item.step}
                      </span>
                      <Icon className="h-5 w-5 text-ww-text" />
                    </div>
                    <h3 className="mt-5 font-display text-lg font-black uppercase tracking-tight text-ww-text">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-ww-secondary">
                      {item.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ENGINEERING FORMULA & CTA BANNER */}
        <section
          id="engineering"
          className="border-t border-ww-border py-16 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="rounded-[28px] border border-ww-border bg-ww-card p-8 sm:p-14">
              <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
                <div className="lg:col-span-8">
                  <span className="inline-block rounded-full border border-ww-ink/15 bg-ww-lime px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-ww-ink">
                    Zero Hallucinated Math
                  </span>
                  <h2 className="ww-heading-display mt-4 text-3xl sm:text-5xl">
                    VERIFIED BACKEND MATH.{" "}
                    <span className="ww-serif-accent block sm:inline">
                      Plain-language advice.
                    </span>
                  </h2>
                  <p className="mt-4 text-sm leading-relaxed text-ww-secondary sm:text-base">
                    Every rupee and kilowatt is computed deterministically on our
                    server:{" "}
                    <code className="rounded-lg border border-ww-border bg-ww-canvas px-2.5 py-1 text-xs font-bold text-ww-text">
                      Capacity (kW) = Daily kWh ÷ (Peak Sun Hours × Performance
                      Ratio)
                    </code>
                    . Our AI Advisor never invents numbers — it only explains
                    your verified calculations.
                  </p>
                </div>

                <div className="flex lg:col-span-4 lg:justify-end">
                  <Link
                    href={auth ? "/dashboard" : "/register"}
                    className="group inline-flex w-full items-center justify-between gap-4 rounded-full border border-ww-ink/15 bg-ww-lime pl-7 pr-2.5 py-2.5 text-base font-bold text-ww-ink shadow-sm transition-all hover:bg-ww-lime-hover sm:w-auto"
                  >
                    <span>{auth ? "Go to Dashboard" : "Get Started"}</span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ww-ink text-ww-lime transition-transform group-hover:translate-x-0.5">
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Clean Editorial Footer */}
      <footer className="border-t border-ww-border bg-ww-card py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <WattWiseLogo size="sm" showTagline />
            <div className="flex flex-wrap gap-6 text-sm font-semibold text-ww-secondary">
              <Link
                href="/login"
                className="hover:text-ww-text transition-colors"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="hover:text-ww-text transition-colors"
              >
                Get Started
              </Link>
              <Link
                href="/dashboard"
                className="hover:text-ww-text transition-colors"
              >
                Dashboard
              </Link>
              <Link
                href="/profile"
                className="hover:text-ww-text transition-colors"
              >
                Household Profile
              </Link>
            </div>
          </div>
          <p className="mt-8 border-t border-ww-border pt-6 text-xs leading-relaxed text-ww-secondary">
            <strong className="text-ww-text">Disclaimer:</strong> WattWise is an
            educational decision-support tool for Pakistani households. Tariff
            and solar payback calculations are estimates based on visible
            assumptions and do not replace official DISCO/NEPRA bills or an
            on-site structural and electrical survey by a licensed solar
            engineer.
          </p>
        </div>
      </footer>
    </div>
  );
}
