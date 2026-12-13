"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  FileSpreadsheet,
  Loader2,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type { BillRecord } from "@/lib/db/schema";
import { formatBillingMonth, formatPkr } from "@/lib/format";
import { ManualBillForm } from "./ManualBillForm";

interface PaginationMeta {
  page: number;
  limit: number;
  totalCount: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

interface BillHistoryClientProps {
  highUsageAlertKwh: number;
}

export function BillHistoryClient({
  highUsageAlertKwh,
}: BillHistoryClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(5);
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(
    searchParams.get("saved") === "1"
      ? "Verified bill saved to your household history."
      : null
  );

  const [editingBill, setEditingBill] = useState<BillRecord | null>(null);
  const [deletingBill, setDeletingBill] = useState<BillRecord | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const fetchBills = useCallback(
    async (targetPage: number, targetLimit: number) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/bills?page=${targetPage}&limit=${targetLimit}`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Unable to load your bills.");
          setLoading(false);
          return;
        }
        setBills(data.bills ?? []);
        setPagination(data.pagination ?? null);
        if (data.pagination?.page && data.pagination.page !== targetPage) {
          setPage(data.pagination.page);
        }
        setLoading(false);
      } catch {
        setError(
          "Network error while loading bill history. Check your connection and retry."
        );
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchBills(page, limit);
  }, [page, limit, fetchBills]);

  async function confirmDelete() {
    if (!deletingBill) return;
    setDeleteLoading(true);
    setDeleteError(null);

    try {
      const res = await fetch(`/api/bills/${deletingBill.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setDeleteError(data.error || "Could not delete this bill.");
        setDeleteLoading(false);
        return;
      }

      const deletedLabel = formatBillingMonth(deletingBill.billingMonth);
      setDeletingBill(null);
      setDeleteLoading(false);
      setBanner(`Deleted bill for ${deletedLabel}.`);
      await fetchBills(page, limit);
      router.refresh();
    } catch {
      setDeleteError("Network error while deleting bill. Please try again.");
      setDeleteLoading(false);
    }
  }

  // 1. Loading State
  if (loading && !pagination) {
    return (
      <div className="ww-card p-8">
        <div className="flex flex-col items-center justify-center gap-3 py-8 text-ww-secondary">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-ww-ink/15 bg-ww-lime text-ww-ink">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
          <p className="text-sm font-medium">Loading your bill history...</p>
        </div>
        <div className="space-y-3">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-14 animate-pulse rounded-2xl border border-ww-border bg-ww-canvas"
            />
          ))}
        </div>
      </div>
    );
  }

  // 2. Error State
  if (error) {
    return (
      <div role="alert" className="ww-card border-red-300 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-300 bg-ww-danger-bg text-ww-danger">
          <AlertCircle className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-ww-text">
          Could Not Load Bill History
        </h2>
        <p className="mt-1 text-sm text-ww-secondary">{error}</p>
        <button
          type="button"
          onClick={() => fetchBills(page, limit)}
          className="ww-btn-primary mt-5"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  // 3. Empty State ("No bills yet")
  if (!loading && bills.length === 0) {
    return (
      <div className="space-y-4">
        {banner && (
          <div
            role="status"
            className="flex items-center justify-between rounded-2xl border border-ww-ink/20 bg-ww-lime px-4 py-3 text-sm font-bold text-ww-ink"
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {banner}
            </span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-ww-ink/70 hover:text-ww-ink"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="ww-card border-dashed border-ww-border-strong p-10 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-ww-ink/15 bg-ww-lime text-ww-ink">
            <FileSpreadsheet className="h-7 w-7" />
          </div>
          <h2 className="ww-heading-display mt-5 text-2xl sm:text-3xl">
            NO BILLS <span className="ww-serif-accent">yet.</span>
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ww-secondary">
            You haven&apos;t added any electricity bills to your account yet.
            Enter your monthly DISCO units and bill amount to view trends and
            month-over-month comparisons.
          </p>
          <Link href="/bills/new" className="ww-btn-primary mt-6">
            <FilePlus2 className="h-4 w-4" />
            <span>Add Your First Bill</span>
          </Link>
        </div>
      </div>
    );
  }

  const startItem = pagination
    ? (pagination.page - 1) * pagination.limit + 1
    : 1;
  const endItem = pagination
    ? Math.min(pagination.totalCount, startItem + bills.length - 1)
    : bills.length;

  return (
    <div className="space-y-5">
      {banner && (
        <div
          role="status"
          className="flex items-center justify-between rounded-2xl border border-ww-ink/20 bg-ww-lime px-4 py-3 text-sm font-bold text-ww-ink"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{banner}</span>
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-ww-ink/70 hover:text-ww-ink"
            aria-label="Dismiss message"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Desktop Table */}
      <div className="ww-card hidden overflow-hidden lg:block">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-ww-border text-left text-sm">
            <thead className="bg-ww-canvas/70 text-xs font-bold uppercase tracking-wider text-ww-secondary">
              <tr>
                <th className="px-6 py-4">Billing Month</th>
                <th className="px-6 py-4">Units (kWh)</th>
                <th className="px-6 py-4">Total Amount</th>
                <th className="px-6 py-4">Due Date</th>
                <th className="px-6 py-4">Notes</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ww-border">
              {bills.map((bill) => {
                const rate =
                  bill.unitsConsumed > 0
                    ? (bill.totalAmountPkr / bill.unitsConsumed).toFixed(2)
                    : "0.00";
                const isHigh = bill.unitsConsumed >= highUsageAlertKwh;
                const isProtected = bill.unitsConsumed <= 200;

                return (
                  <tr
                    key={bill.id}
                    className="transition-colors hover:bg-ww-canvas/55"
                  >
                    <td className="whitespace-nowrap px-6 py-4">
                      <p className="font-bold text-ww-text">
                        {formatBillingMonth(bill.billingMonth)}
                      </p>
                      <span className="text-xs text-ww-secondary">
                        {bill.disco} ·{" "}
                        {bill.source === "ocr" ? "AI OCR" : "Manual"}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-6 py-4">
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums font-bold text-ww-text">
                          {bill.unitsConsumed.toLocaleString()} kWh
                        </span>
                        {isHigh ? (
                          <span className="rounded-full border border-amber-300 bg-ww-amber-bg px-2.5 py-0.5 text-[11px] font-bold text-amber-950">
                            High Usage
                          </span>
                        ) : isProtected ? (
                          <span className="rounded-full border border-ww-ink/15 bg-ww-lime px-2.5 py-0.5 text-[11px] font-bold text-ww-ink">
                            ≤200u
                          </span>
                        ) : null}
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-6 py-4">
                      <p className="tabular-nums font-bold text-ww-text">
                        {formatPkr(bill.totalAmountPkr)}
                      </p>
                      <span className="tabular-nums text-xs text-ww-secondary">
                        Rs. {rate} / kWh
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-6 py-4 text-ww-secondary">
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Calendar className="h-3.5 w-3.5 text-ww-text" />
                        {bill.dueDate}
                      </span>
                    </td>

                    <td className="max-w-xs px-6 py-4 text-xs text-ww-secondary">
                      {bill.notes ? (
                        <span className="line-clamp-2">{bill.notes}</span>
                      ) : (
                        <span className="italic text-ww-muted">No notes</span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-6 py-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingBill(bill)}
                          className="inline-flex items-center gap-1 rounded-full border border-ww-border-strong bg-ww-card px-3 py-1.5 text-xs font-bold text-ww-text transition-colors hover:border-ww-ink hover:bg-ww-lime"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeletingBill(bill);
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-ww-danger-bg px-3 py-1.5 text-xs font-bold text-red-900 transition-colors hover:bg-red-200"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-ww-danger" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile & Tablet Cards (360px - 1023px friendly) */}
      <div className="space-y-3.5 lg:hidden">
        {bills.map((bill) => {
          const rate =
            bill.unitsConsumed > 0
              ? (bill.totalAmountPkr / bill.unitsConsumed).toFixed(2)
              : "0.00";
          const isHigh = bill.unitsConsumed >= highUsageAlertKwh;

          return (
            <div
              key={bill.id}
              className="ww-card ww-card-hover space-y-3.5 p-5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-black uppercase tracking-tight text-ww-text">
                    {formatBillingMonth(bill.billingMonth)}
                  </h3>
                  <p className="tabular-nums text-xs text-ww-secondary">
                    Due {bill.dueDate} · {bill.disco}
                  </p>
                </div>
                {isHigh ? (
                  <span className="rounded-full border border-amber-300 bg-ww-amber-bg px-2.5 py-0.5 text-xs font-bold text-amber-950">
                    High Usage
                  </span>
                ) : bill.unitsConsumed <= 200 ? (
                  <span className="rounded-full border border-ww-ink/15 bg-ww-lime px-2.5 py-0.5 text-xs font-bold text-ww-ink">
                    ≤200u
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-ww-border bg-ww-canvas/80 p-3.5 text-sm">
                <div>
                  <span className="text-xs font-semibold text-ww-secondary">
                    Units Consumed
                  </span>
                  <p className="font-display tabular-nums text-xl font-black text-ww-text">
                    {bill.unitsConsumed} kWh
                  </p>
                </div>
                <div>
                  <span className="text-xs font-semibold text-ww-secondary">
                    Total Amount
                  </span>
                  <p className="font-display tabular-nums text-xl font-black text-ww-text">
                    {formatPkr(bill.totalAmountPkr)}
                  </p>
                  <span className="tabular-nums text-[11px] text-ww-secondary">
                    Rs. {rate}/kWh
                  </span>
                </div>
              </div>

              {bill.notes && (
                <p className="text-xs leading-relaxed text-ww-secondary">
                  {bill.notes}
                </p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingBill(bill)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border border-ww-border-strong bg-ww-card py-2 text-xs font-bold text-ww-text transition-colors hover:border-ww-ink hover:bg-ww-lime"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setDeletingBill(bill);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border border-red-300 bg-ww-danger-bg py-2 text-xs font-bold text-red-900 transition-colors hover:bg-red-200"
                >
                  <Trash2 className="h-3.5 w-3.5 text-ww-danger" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination Footer */}
      {pagination && (
        <div className="ww-card flex flex-col items-center justify-between gap-3 px-5 py-4 sm:flex-row">
          <div className="flex flex-wrap items-center gap-3 text-xs text-ww-secondary">
            <span>
              Showing <strong className="text-ww-text">{startItem}</strong>–
              <strong className="text-ww-text">{endItem}</strong> of{" "}
              <strong className="text-ww-text">{pagination.totalCount}</strong>{" "}
              bills
            </span>
            <label className="inline-flex items-center gap-1.5">
              <span>Rows:</span>
              <select
                aria-label="Bills per page"
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded-full border border-ww-border-strong bg-ww-input px-3 py-1 text-xs font-bold text-ww-text focus:border-ww-ink focus:outline-none"
              >
                <option value={5}>5 / page</option>
                <option value={10}>10 / page</option>
                <option value={20}>20 / page</option>
              </select>
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!pagination.hasPrevPage || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-full border border-ww-border-strong bg-ww-card px-3.5 py-1.5 text-xs font-bold text-ww-text transition-colors hover:border-ww-ink hover:bg-ww-lime disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Previous</span>
            </button>

            <span className="tabular-nums px-2.5 text-xs font-semibold text-ww-secondary">
              Page <strong className="text-ww-text">{pagination.page}</strong>{" "}
              of <strong className="text-ww-text">{pagination.totalPages}</strong>
            </span>

            <button
              type="button"
              disabled={!pagination.hasNextPage || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded-full border border-ww-border-strong bg-ww-card px-3.5 py-1.5 text-xs font-bold text-ww-text transition-colors hover:border-ww-ink hover:bg-ww-lime disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Edit Bill Modal */}
      {editingBill && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-bill-heading"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
        >
          <div className="ww-card max-h-[90vh] w-full max-w-xl overflow-y-auto border-ww-border-strong p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-ww-border pb-3">
              <div>
                <h2
                  id="edit-bill-heading"
                  className="font-display text-xl font-black uppercase tracking-tight text-ww-text"
                >
                  Edit Bill — {formatBillingMonth(editingBill.billingMonth)}
                </h2>
                <p className="text-xs text-ww-secondary">
                  Update units, payable PKR amount, due date, or notes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBill(null)}
                aria-label="Close edit modal"
                className="rounded-full p-1.5 text-ww-secondary hover:bg-ww-elevated hover:text-ww-text"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <ManualBillForm
              mode="edit"
              initialBill={editingBill}
              highUsageAlertKwh={highUsageAlertKwh}
              onCancel={() => setEditingBill(null)}
              onSuccess={(updated) => {
                setEditingBill(null);
                setBanner(
                  `Updated bill for ${formatBillingMonth(
                    updated.billingMonth
                  )}.`
                );
                fetchBills(page, limit);
                router.refresh();
              }}
            />
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingBill && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-bill-heading"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
        >
          <div className="ww-card w-full max-w-md border-ww-border-strong p-6 shadow-2xl">
            <h2
              id="delete-bill-heading"
              className="font-display text-xl font-black uppercase tracking-tight text-ww-text"
            >
              Delete {formatBillingMonth(deletingBill.billingMonth)} Bill?
            </h2>
            <p className="mt-2 text-sm text-ww-secondary">
              This will permanently remove the{" "}
              <strong className="text-ww-text">
                {deletingBill.unitsConsumed} kWh
              </strong>{" "}
              (
              <strong className="text-ww-text">
                {formatPkr(deletingBill.totalAmountPkr)}
              </strong>
              ) record from your household history and dashboard charts.
            </p>

            {deleteError && (
              <div
                role="alert"
                className="mt-3 rounded-2xl border border-red-300 bg-ww-danger-bg p-3 text-xs font-medium text-red-900"
              >
                {deleteError}
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeletingBill(null)}
                disabled={deleteLoading}
                className="ww-btn-secondary px-4 py-2"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleteLoading}
                className="inline-flex items-center gap-2 rounded-full bg-red-600 px-5 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-red-700 disabled:opacity-60"
              >
                {deleteLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" />
                    <span>Delete Bill</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
