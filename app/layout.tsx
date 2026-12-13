import type { Metadata } from "next";
import { Inter, Inter_Tight, Instrument_Serif } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const interTight = Inter_Tight({
  subsets: ["latin"],
  weight: ["700", "800", "900"],
  variable: "--font-display",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: "WattWise — AI Electricity Bill & Solar Savings Advisor (Pakistan)",
  description:
    "Understand your LESCO & DISCO electricity bills, prevent NEPRA slab jumps, forecast next month's units, and compare On-Grid vs Hybrid solar payback in PKR.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${interTight.variable} ${instrumentSerif.variable}`}
    >
      <body className="min-h-screen flex flex-col bg-ww-canvas font-sans text-ww-text antialiased selection:bg-ww-lime selection:text-ww-ink">
        {children}
      </body>
    </html>
  );
}
