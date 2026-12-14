"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Calculator,
  FilePlus2,
  History,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Scale,
  ScanLine,
  Settings,
  Sparkles,
  Sun,
} from "lucide-react";
import { WattWiseLogo } from "./WattWiseLogo";

interface AppNavbarProps {
  userName: string;
  userEmail: string;
  city: string;
  disco: string;
}

export function AppNavbar({
  userName,
  userEmail,
  city,
  disco,
}: AppNavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  const navItems = [
    {
      href: "/dashboard",
      label: "Dashboard",
      shortLabel: "Home",
      icon: LayoutDashboard,
      exact: false,
    },
    {
      href: "/bills/upload",
      label: "Scan AI",
      shortLabel: "Scan",
      icon: ScanLine,
      exact: true,
    },
    {
      href: "/bills/new",
      label: "Manual",
      shortLabel: "Manual",
      icon: FilePlus2,
      exact: true,
    },
    {
      href: "/bills",
      label: "Bills",
      shortLabel: "Bills",
      icon: History,
      exact: true,
    },
    {
      href: "/estimator",
      label: "Estimator",
      shortLabel: "Tariff",
      icon: Calculator,
      exact: false,
    },
    {
      href: "/solar",
      label: "Solar",
      shortLabel: "Solar",
      icon: Sun,
      exact: false,
    },
    {
      href: "/compare",
      label: "Compare",
      shortLabel: "Compare",
      icon: Scale,
      exact: false,
    },
    {
      href: "/advisor",
      label: "Advisor",
      shortLabel: "Advisor",
      icon: Sparkles,
      exact: false,
    },
    {
      href: "/profile",
      label: "Profile",
      shortLabel: "Profile",
      icon: Settings,
      exact: false,
    },
  ];

  function isNavActive(href: string, exact: boolean): boolean {
    if (exact) return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } catch {
      setLoggingOut(false);
    }
  }

  return (
    <>
      {/* Sticky Warm-Cream Top Header */}
      <header className="sticky top-0 z-40 border-b border-ww-border bg-ww-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2.5 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" aria-label="WattWise Dashboard">
              <WattWiseLogo size="sm" />
            </Link>

            {/* Desktop Pill Navigation */}
            <nav
              aria-label="Primary Navigation"
              className="hidden items-center gap-0.5 rounded-full border border-ww-border bg-ww-card p-1 xl:flex"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.href, item.exact);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-bold transition-all duration-200 2xl:px-3 ${
                      active
                        ? "border border-ww-ink/15 bg-ww-lime text-ww-ink shadow-xs"
                        : "border border-transparent text-ww-secondary hover:bg-ww-elevated/70 hover:text-ww-text"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right User Context + Logout */}
          <div className="flex items-center gap-2">
            <span className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-ww-border bg-ww-card px-3 py-1.5 text-xs font-bold text-ww-text sm:inline-flex">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-ww-text" />
              <span>
                {city} · {disco}
              </span>
            </span>

            <div className="hidden text-right leading-tight whitespace-nowrap md:block xl:hidden 2xl:block">
              <p className="text-sm font-bold text-ww-text">{userName}</p>
              <p className="text-xs text-ww-secondary">{userEmail}</p>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              aria-label="Log Out"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-ww-border-strong bg-ww-card px-3.5 py-1.5 text-xs font-bold text-ww-text transition-all duration-200 hover:border-red-400 hover:bg-ww-danger-bg hover:text-red-800 disabled:opacity-50"
            >
              {loggingOut ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
              <span>Log Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile & Tablet Fixed Bottom Navigation Bar (< 1280px, 360px friendly 5-col grid, 9-col single row on >=640px) */}
      <nav
        aria-label="Mobile Primary Navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-ww-border bg-ww-card/95 backdrop-blur-md xl:hidden"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-5 gap-1 px-1.5 py-1.5 sm:grid-cols-9 sm:gap-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-bold transition-colors sm:py-1.5 ${
                  active
                    ? "border border-ww-ink/15 bg-ww-lime text-ww-ink"
                    : "text-ww-secondary hover:bg-ww-elevated/60 hover:text-ww-text"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                <span className="max-w-[64px] truncate">{item.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
