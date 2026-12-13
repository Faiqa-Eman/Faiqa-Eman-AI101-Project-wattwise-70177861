"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Save,
} from "lucide-react";
import type { BillRecord } from "@/lib/db/schema";

interface ManualBillFormProps {
  mode?: "create" | "edit";
  initialBill?: BillRecord;
  highUsageAlertKwh?: number;
  onSuccess?: (savedBill: BillRecord) => void;
  onCancel?: () => void;
}

function getDefaultMonthAndDue(): { month: string; dueDate: string } {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return {
    month: `${yyyy}-${mm}`,
    dueDate: `${yyyy}-${mm}-24`,
  };
}

export function ManualBillForm({
  mode = "create",
  initialBill,
  highUsageAlertKwh = 300,
  onSuccess,
  onCancel,
}: ManualBillFormProps) {
  const router = useRouter();
  const defaults = getDefaultMonthAndDue();

  const [billingMonth, setBillingMonth] = useState(
    initialBill?.billingMonth ?? defaults.month
  );
  const [unitsConsumed, setUnitsConsumed] = useState<string>(
    initialBill ? String(initialBill.unitsConsumed) : ""
  );
  const [totalAmountPkr, setTotalAmountPkr] = useState<string>(
    initialBill ? String(initialBill.totalAmountPkr) : ""
  );
  const [dueDate, setDueDate] = useState(
    initialBill?.dueDate ?? defaults.dueDate
  );
  const [dueDateTouched, setDueDateTouched] = useState(Boolean(initialBill));
  const [notes, setNotes] = useState(initialBill?.notes ?? "");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const numericUnits = Number(unitsConsumed);
  const numericAmount = Number(totalAmountPkr);
  const hasValidPreview =
    unitsConsumed.trim() !== "" &&
    totalAmountPkr.trim() !== "" &&
    Number.isFinite(numericUnits) &&
    Number.isFinite(numericAmount) &&
    numericUnits > 0 &&
    numericAmount >= 0;

  const effectiveRate = hasValidPreview
    ? Math.round((numericAmount / numericUnits) * 100) / 100
    : null;

  function handleMonthChange(nextMonth: string) {
    setBillingMonth(nextMonth);
    if (!dueDateTouched && /^\d{4}-\d{2}$/.test(nextMonth)) {
      setDueDate(`${nextMonth}-24`);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint =
        mode === "edit" && initialBill
          ? `/api/bills/${initialBill.id}`
          : "/api/bills";
      const method = mode === "edit" ? "PUT" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          billingMonth,
          unitsConsumed:
            unitsConsumed === "" ? undefined : Number(unitsConsumed),
          totalAmountPkr:
            totalAmountPkr === "" ? undefined : Number(totalAmountPkr),
          dueDate,
          notes,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Please check your bill fields and try again.");
        setSubmitting(false);
        return;
      }

      setSubmitting(false);
      if (onSuccess) {
        onSuccess(data.bill);
      } else {
        router.push("/bills?saved=1");
        router.refresh();
      }
    } catch {
      setError("Network error while saving bill. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-300 bg-ww-danger-bg p-3.5 text-sm font-medium text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-ww-danger" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="bill-month"
            className="block text-sm font-semibold text-ww-text"
          >
            Billing Month <span className="text-ww-danger">*</span>
          </label>
          <input
            id="bill-month"
            name="billingMonth"
            type="month"
            required
            value={billingMonth}
            onChange={(e) => handleMonthChange(e.target.value)}
            className="ww-input mt-1.5"
          />
          <p className="mt-1 text-xs text-ww-secondary">
            Format: YYYY-MM (e.g. 2026-12 for December 2026)
          </p>
        </div>

        <div>
          <label
            htmlFor="bill-due-date"
            className="block text-sm font-semibold text-ww-text"
          >
            Due Date <span className="text-ww-danger">*</span>
          </label>
          <input
            id="bill-due-date"
            name="dueDate"
            type="date"
            required
            value={dueDate}
            onChange={(e) => {
              setDueDate(e.target.value);
              setDueDateTouched(true);
            }}
            className="ww-input mt-1.5"
          />
          <p className="mt-1 text-xs text-ww-secondary">
            Payment due date printed on your DISCO bill
          </p>
        </div>

        <div>
          <label
            htmlFor="bill-units"
            className="block text-sm font-semibold text-ww-text"
          >
            Units Consumed (kWh) <span className="text-ww-danger">*</span>
          </label>
          <input
            id="bill-units"
            name="unitsConsumed"
            type="number"
            min={0}
            max={50000}
            step={1}
            required
            placeholder="e.g. 285"
            value={unitsConsumed}
            onChange={(e) => setUnitsConsumed(e.target.value)}
            className="ww-input mt-1.5"
          />
          <p className="mt-1 text-xs text-ww-secondary">
            Total kWh units billed for the month
          </p>
        </div>

        <div>
          <label
            htmlFor="bill-amount"
            className="block text-sm font-semibold text-ww-text"
          >
            Total Bill Amount (PKR / Rs.){" "}
            <span className="text-ww-danger">*</span>
          </label>
          <input
            id="bill-amount"
            name="totalAmountPkr"
            type="number"
            min={0}
            max={10000000}
            step="0.01"
            required
            placeholder="e.g. 13850"
            value={totalAmountPkr}
            onChange={(e) => setTotalAmountPkr(e.target.value)}
            className="ww-input mt-1.5"
          />
          <p className="mt-1 text-xs text-ww-secondary">
            Payable within due date including taxes &amp; adjustments
          </p>
        </div>
      </div>

      {/* Live Slab & Rate Preview */}
      {unitsConsumed.trim() !== "" &&
        Number.isFinite(numericUnits) &&
        numericUnits >= 0 && (
          <div
            className={`flex flex-col gap-1.5 rounded-2xl border p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between ${
              numericUnits > 200 || numericUnits >= highUsageAlertKwh
                ? "border-amber-300 bg-ww-amber-bg text-amber-950"
                : "border-ww-ink/15 bg-ww-lime text-ww-ink"
            }`}
          >
            <div className="flex items-center gap-2 font-bold">
              {numericUnits >= highUsageAlertKwh ? (
                <>
                  <AlertTriangle className="h-4 w-4 shrink-0 text-ww-amber" />
                  <span>
                    Exceeds your {highUsageAlertKwh} kWh high-consumption alert
                    {numericUnits > 200 ? " & 200-unit Protected slab" : ""}
                  </span>
                </>
              ) : numericUnits > 200 ? (
                <>
                  <AlertTriangle className="h-4 w-4 shrink-0 text-ww-amber" />
                  <span>
                    Above 200-unit Protected limit (within your{" "}
                    {highUsageAlertKwh} kWh alert limit)
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-ww-ink" />
                  <span>Within 200-unit Protected A-1a threshold</span>
                </>
              )}
            </div>
            {effectiveRate !== null && (
              <span className="tabular-nums font-bold">
                Effective Rate: Rs. {effectiveRate.toFixed(2)} / kWh
              </span>
            )}
          </div>
        )}

      <div>
        <div className="flex items-center justify-between">
          <label
            htmlFor="bill-notes"
            className="block text-sm font-semibold text-ww-text"
          >
            Optional Notes
          </label>
          <span className="tabular-nums text-xs text-ww-secondary">
            {notes.length} / 500
          </span>
        </div>
        <textarea
          id="bill-notes"
          name="notes"
          rows={3}
          maxLength={500}
          placeholder="e.g. Ran 1.5-ton inverter AC at night, guests visited for a week..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="ww-input mt-1.5"
        />
      </div>

      <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="ww-btn-secondary px-5"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="ww-btn-primary px-6"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>
                {mode === "edit" ? "Updating Bill..." : "Saving Bill..."}
              </span>
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              <span>
                {mode === "edit" ? "Update Bill" : "Save Verified Bill"}
              </span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
