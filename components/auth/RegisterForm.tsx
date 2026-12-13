"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
} from "lucide-react";
import {
  DISCO_OPTIONS,
  PAKISTAN_CITIES,
  TARIFF_CATEGORIES,
  getCityInfo,
  type TariffCategoryCode,
} from "@/lib/constants";

export function RegisterForm() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [city, setCity] = useState("Lahore");
  const [disco, setDisco] = useState("LESCO");
  const [tariffCategory, setTariffCategory] =
    useState<TariffCategoryCode>("A-1a_unprotected");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleCityChange(newCity: string) {
    setCity(newCity);
    const info = getCityInfo(newCity);
    setDisco(info.defaultDisco);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
          city,
          disco,
          tariffCategory,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create your account.");
        setLoading(false);
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error. Please check your connection and try again.");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-300 bg-ww-danger-bg p-3.5 text-sm font-medium text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-ww-danger" />
          <span>{error}</span>
        </div>
      )}

      <div>
        <label
          htmlFor="name"
          className="block text-sm font-semibold text-ww-text"
        >
          Full Name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ahsan Iqbal"
          className="ww-input mt-1"
        />
      </div>

      <div>
        <label
          htmlFor="email"
          className="block text-sm font-semibold text-ww-text"
        >
          Email Address
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="ahsan@example.com"
          className="ww-input mt-1"
        />
      </div>

      <div>
        <label
          htmlFor="password"
          className="block text-sm font-semibold text-ww-text"
        >
          Password{" "}
          <span className="font-normal text-ww-secondary">(min 8 chars)</span>
        </label>
        <div className="relative mt-1">
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            className="ww-input pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-ww-secondary hover:text-ww-text transition-colors"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Initial Household Profile Setup */}
      <div className="rounded-2xl border border-ww-border bg-ww-canvas/70 p-4 space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-ww-text">
          Household Connection Defaults
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="city"
              className="block text-xs font-semibold text-ww-text"
            >
              City
            </label>
            <select
              id="city"
              value={city}
              onChange={(e) => handleCityChange(e.target.value)}
              className="ww-input mt-1 py-2"
            >
              {PAKISTAN_CITIES.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.peakSunHours}h sun)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="disco"
              className="block text-xs font-semibold text-ww-text"
            >
              Provider (DISCO)
            </label>
            <select
              id="disco"
              value={disco}
              onChange={(e) => setDisco(e.target.value)}
              className="ww-input mt-1 py-2"
            >
              {DISCO_OPTIONS.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.code}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="tariffCategory"
            className="block text-xs font-semibold text-ww-text"
          >
            NEPRA Tariff Category
          </label>
          <select
            id="tariffCategory"
            value={tariffCategory}
            onChange={(e) =>
              setTariffCategory(e.target.value as TariffCategoryCode)
            }
            className="ww-input mt-1 py-2"
          >
            {TARIFF_CATEGORIES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="ww-btn-primary w-full py-3"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Creating household account...</span>
          </>
        ) : (
          <>
            <span>Get Started Free</span>
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </button>

      <p className="text-center text-sm text-ww-secondary">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-bold text-ww-text underline decoration-ww-lime decoration-2 underline-offset-4 hover:opacity-80"
        >
          Sign in
        </Link>
      </p>
    </form>
  );
}
