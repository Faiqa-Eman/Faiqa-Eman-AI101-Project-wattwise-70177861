"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Save,
  Sun,
} from "lucide-react";
import {
  DISCO_OPTIONS,
  PAKISTAN_CITIES,
  PROPERTY_SIZE_PRESETS,
  TARIFF_CATEGORIES,
  getCityInfo,
} from "@/lib/constants";
import type { HouseholdProfileRecord } from "@/lib/db/schema";

interface ProfileFormProps {
  initialName: string;
  email: string;
  initialProfile: HouseholdProfileRecord;
}

export function ProfileForm({
  initialName,
  email,
  initialProfile,
}: ProfileFormProps) {
  const router = useRouter();

  const [name, setName] = useState(initialName);
  const [city, setCity] = useState(initialProfile.city);
  const [disco, setDisco] = useState(initialProfile.disco);
  const [tariffCategory, setTariffCategory] = useState(
    initialProfile.tariffCategory
  );
  const [connectionPhase, setConnectionPhase] = useState(
    initialProfile.connectionPhase
  );
  const [sanctionedLoadKw, setSanctionedLoadKw] = useState(
    initialProfile.sanctionedLoadKw
  );
  const [propertySizeLabel, setPropertySizeLabel] = useState(
    initialProfile.propertySizeLabel
  );
  const [roofAreaSqFt, setRoofAreaSqFt] = useState(initialProfile.roofAreaSqFt);
  const [occupants, setOccupants] = useState(initialProfile.occupants);
  const [acCount, setAcCount] = useState(initialProfile.acCount);
  const [highUsageAlertKwh, setHighUsageAlertKwh] = useState(
    initialProfile.highUsageAlertKwh
  );
  const [preferredLanguage, setPreferredLanguage] = useState(
    initialProfile.preferredLanguage
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedCityInfo = getCityInfo(city);
  const estimatedMaxKw = Math.max(
    1,
    Math.round((Number(roofAreaSqFt || 0) / 100) * 10) / 10
  );

  function handleCityChange(nextCity: string) {
    setCity(nextCity);
    const info = getCityInfo(nextCity);
    setDisco(info.defaultDisco);
  }

  function handlePropertyPresetChange(presetLabel: string) {
    setPropertySizeLabel(presetLabel);
    const found = PROPERTY_SIZE_PRESETS.find((p) => p.label === presetLabel);
    if (found && presetLabel !== "Custom") {
      setRoofAreaSqFt(found.defaultRoofSqFt);
    }
  }

  function handleTariffChange(nextTariff: string) {
    setTariffCategory(nextTariff);
    if (nextTariff === "A-1a_protected" && highUsageAlertKwh > 200) {
      setHighUsageAlertKwh(190);
    } else if (nextTariff === "A-1b_tou") {
      setConnectionPhase("three");
      if (sanctionedLoadKw < 5) setSanctionedLoadKw(10);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSaving(true);

    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          city,
          disco,
          tariffCategory,
          connectionPhase,
          sanctionedLoadKw: Number(sanctionedLoadKw),
          propertySizeLabel,
          roofAreaSqFt: Number(roofAreaSqFt),
          occupants: Number(occupants),
          acCount: Number(acCount),
          highUsageAlertKwh: Number(highUsageAlertKwh),
          preferredLanguage,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not update household profile.");
        setSaving(false);
        return;
      }

      setSuccessMsg("Household profile saved successfully.");
      setSaving(false);
      router.refresh();
    } catch {
      setError("Network error while saving profile. Please try again.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-7" noValidate>
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-300 bg-ww-danger-bg p-4 text-sm font-medium text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-ww-danger" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl border border-ww-ink/20 bg-ww-lime p-4 text-sm font-bold text-ww-ink"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Section 1: Account Identity */}
      <section className="ww-card p-6 sm:p-7">
        <h2 className="font-display text-lg font-black uppercase tracking-tight text-ww-text">
          Account Details
        </h2>
        <p className="mt-1 text-xs text-ww-secondary">
          Your personal sign-in identity associated with all verified household
          records.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="profile-name"
              className="block text-sm font-semibold text-ww-text"
            >
              Full Name
            </label>
            <input
              id="profile-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="ww-input mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="profile-email"
              className="block text-sm font-semibold text-ww-text"
            >
              Registered Email
            </label>
            <input
              id="profile-email"
              type="email"
              value={email}
              disabled
              className="mt-1.5 block w-full cursor-not-allowed rounded-2xl border border-ww-border bg-ww-elevated px-4 py-2.5 text-sm text-ww-secondary"
            />
          </div>
        </div>
      </section>

      {/* Section 2: Location, DISCO & NEPRA Tariff */}
      <section className="ww-card p-6 sm:p-7">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-lg font-black uppercase tracking-tight text-ww-text">
              Location, Provider (DISCO) &amp; Tariff
            </h2>
            <p className="mt-1 text-xs text-ww-secondary">
              Drives your NEPRA slab bill calculation and location-specific NASA
              POWER peak sun hours.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-ww-ink/15 bg-ww-lime px-3.5 py-1 text-xs font-bold text-ww-ink">
            <Sun className="h-3.5 w-3.5" />
            <span>
              {selectedCityInfo.name}: {selectedCityInfo.peakSunHours} Peak Sun
              Hrs/day
            </span>
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="profile-city"
              className="block text-sm font-semibold text-ww-text"
            >
              City
            </label>
            <select
              id="profile-city"
              value={city}
              onChange={(e) => handleCityChange(e.target.value)}
              className="ww-input mt-1.5"
            >
              {PAKISTAN_CITIES.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.province} — {c.peakSunHours}h sun/day)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="profile-disco"
              className="block text-sm font-semibold text-ww-text"
            >
              Distribution Company (DISCO)
            </label>
            <select
              id="profile-disco"
              value={disco}
              onChange={(e) => setDisco(e.target.value)}
              className="ww-input mt-1.5"
            >
              {DISCO_OPTIONS.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Tariff Category Radio Cards */}
        <div className="mt-5">
          <span className="block text-sm font-semibold text-ww-text">
            NEPRA Residential Tariff Category
          </span>
          <div className="mt-2.5 grid grid-cols-1 gap-3 md:grid-cols-3">
            {TARIFF_CATEGORIES.map((item) => {
              const checked = tariffCategory === item.value;
              return (
                <label
                  key={item.value}
                  className={`cursor-pointer rounded-2xl border p-4 transition-all duration-200 ${
                    checked
                      ? "border-ww-ink bg-ww-lime text-ww-ink shadow-xs"
                      : "border-ww-border bg-ww-input hover:border-ww-border-strong"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="tariffCategory"
                      value={item.value}
                      checked={checked}
                      onChange={() => handleTariffChange(item.value)}
                      className="h-4 w-4 accent-[#0A0A0A]"
                    />
                    <span className="text-sm font-bold text-ww-text">
                      {item.label}
                    </span>
                  </div>
                  <p
                    className={`mt-2 text-xs leading-relaxed ${
                      checked ? "text-ww-ink/85 font-medium" : "text-ww-secondary"
                    }`}
                  >
                    {item.description}
                  </p>
                </label>
              );
            })}
          </div>
        </div>

        {/* Phase & Sanctioned Load */}
        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="connection-phase"
              className="block text-sm font-semibold text-ww-text"
            >
              Meter Connection Phase
            </label>
            <select
              id="connection-phase"
              value={connectionPhase}
              onChange={(e) => setConnectionPhase(e.target.value)}
              className="ww-input mt-1.5"
            >
              <option value="single">Single Phase (Standard Domestic)</option>
              <option value="three">
                Three Phase (Required for Net Metering / ToU)
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="sanctioned-load"
              className="block text-sm font-semibold text-ww-text"
            >
              Sanctioned Load (kW)
            </label>
            <input
              id="sanctioned-load"
              type="number"
              min={1}
              max={100}
              step={0.5}
              value={sanctionedLoadKw}
              onChange={(e) => setSanctionedLoadKw(Number(e.target.value))}
              className="ww-input mt-1.5"
            />
          </div>
        </div>
      </section>

      {/* Section 3: Property, Roof & Appliances */}
      <section className="ww-card p-6 sm:p-7">
        <h2 className="font-display text-lg font-black uppercase tracking-tight text-ww-text">
          Property Size, Roof Constraints &amp; Household Usage
        </h2>
        <p className="mt-1 text-xs text-ww-secondary">
          Used to verify whether recommended solar panel capacity fits on your
          unshaded roof area.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="property-size"
              className="block text-sm font-semibold text-ww-text"
            >
              House Size Preset
            </label>
            <select
              id="property-size"
              value={propertySizeLabel}
              onChange={(e) => handlePropertyPresetChange(e.target.value)}
              className="ww-input mt-1.5"
            >
              {PROPERTY_SIZE_PRESETS.map((p) => (
                <option key={p.label} value={p.label}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="roof-area"
              className="block text-sm font-semibold text-ww-text"
            >
              Usable Roof Area (sq. ft.)
            </label>
            <input
              id="roof-area"
              type="number"
              min={50}
              max={20000}
              value={roofAreaSqFt}
              onChange={(e) => setRoofAreaSqFt(Number(e.target.value))}
              className="ww-input mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="occupants"
              className="block text-sm font-semibold text-ww-text"
            >
              Household Occupants
            </label>
            <input
              id="occupants"
              type="number"
              min={1}
              max={50}
              value={occupants}
              onChange={(e) => setOccupants(Number(e.target.value))}
              className="ww-input mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="ac-count"
              className="block text-sm font-semibold text-ww-text"
            >
              Air Conditioners (ACs)
            </label>
            <input
              id="ac-count"
              type="number"
              min={0}
              max={30}
              value={acCount}
              onChange={(e) => setAcCount(Number(e.target.value))}
              className="ww-input mt-1.5"
            />
          </div>
        </div>

        <p className="mt-4 rounded-2xl border border-ww-border bg-ww-canvas px-4 py-3 text-xs leading-relaxed text-ww-secondary">
          <strong className="text-ww-text">Roof Solar Capacity Check:</strong>{" "}
          {roofAreaSqFt} sq. ft. of unshaded roof space can physically
          accommodate up to approximately{" "}
          <strong className="rounded bg-ww-lime px-1.5 py-0.5 text-ww-ink">
            ~{estimatedMaxKw} kW
          </strong>{" "}
          of modern 550W–585W solar panels (~100 sq. ft. per kW including tilt
          spacing).
        </p>
      </section>

      {/* Section 4: High-Usage Alerts & Bilingual AI Preferences */}
      <section className="ww-card p-6 sm:p-7">
        <h2 className="font-display text-lg font-black uppercase tracking-tight text-ww-text">
          Consumption Alerts &amp; AI Advisor Language
        </h2>
        <p className="mt-1 text-xs text-ww-secondary">
          Set when WattWise should warn you about slab-crossing consumption and
          choose your preferred language for AI recommendations.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="alert-kwh"
              className="block text-sm font-semibold text-ww-text"
            >
              Monthly High-Consumption Alert Threshold (kWh / Units)
            </label>
            <input
              id="alert-kwh"
              type="number"
              min={50}
              max={10000}
              value={highUsageAlertKwh}
              onChange={(e) => setHighUsageAlertKwh(Number(e.target.value))}
              className="ww-input mt-1.5"
            />
            <p className="mt-1.5 text-xs text-ww-secondary">
              Tip: Use <strong className="text-ww-text">190 kWh</strong> if
              protecting A-1a ≤200-unit status, or{" "}
              <strong className="text-ww-text">300 kWh</strong> to avoid higher
              unprotected slabs.
            </p>
          </div>

          <div>
            <label
              htmlFor="preferred-language"
              className="block text-sm font-semibold text-ww-text"
            >
              Preferred AI Advisor Language
            </label>
            <select
              id="preferred-language"
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              className="ww-input mt-1.5"
            >
              <option value="en">English</option>
              <option value="ur">اردو (Urdu)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Submit Bar */}
      <div className="flex items-center justify-end gap-3">
        <button
          type="submit"
          disabled={saving}
          className="ww-btn-primary px-7 py-3"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Saving Profile...</span>
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              <span>Save Household Profile</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
