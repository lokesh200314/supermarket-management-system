import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Printer, RotateCcw, Search, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  formatINR,
  SaleDetail,
  SaleSummary,
} from '../../types/supermarket';
import { DataTable, DataTableColumn, SelectInput, TextInput } from '../ui';

interface SalesReturnsViewProps {
  onReturnProcessed: () => void;
}

const REFUND_METHOD_OPTIONS = [
  { value: 'CASH', label: 'Cash Refund' },
  { value: 'UPI', label: 'UPI Refund' },
  { value: 'CARD', label: 'Card Refund' },
  { value: 'CREDIT_NOTE', label: 'Credit Note' },
];

export const SalesReturnsView: React.FC<SalesReturnsViewProps> = ({
  onReturnProcessed,
}) => {
  const { apiFetch, hasPermission } = useAuth();
  const { saleId: routeSaleId } = useParams<{ saleId?: string }>();
  const navigate = useNavigate();
  const canReturn = hasPermission('returns:process');

  const [sales, setSales] = useState<SaleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [selectedSale, setSelectedSale] = useState<SaleDetail | null>(null);
  const [showReturnForm, setShowReturnForm] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [refundMethod, setRefundMethod] = useState<
    'CASH' | 'UPI' | 'CARD' | 'CREDIT_NOTE'
  >('CASH');
  const [restock, setRestock] = useState(true);
  const [returnQtys, setReturnQtys] = useState<Record<number, number>>({});
  const [returnErrors, setReturnErrors] = useState<{
    items?: string;
    reason?: string;
  }>({});
  const [submittingReturn, setSubmittingReturn] = useState(false);

  const loadSales = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiFetch<SaleSummary[]>('/sales');
      setSales(list);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load sales history.'
      );
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  const openSaleDetail = useCallback(
    async (saleId: number) => {
      try {
        const detail = await apiFetch<SaleDetail>(`/sales/${saleId}`);
        setSelectedSale(detail);
        setShowReturnForm(false);
        setReturnReason('');
        setReturnErrors({});
        const initial: Record<number, number> = {};
        detail.items.forEach((item) => {
          initial[item.id] = 0;
        });
        setReturnQtys(initial);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to load invoice details.'
        );
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  useEffect(() => {
    const parsedId = routeSaleId ? Number(routeSaleId) : NaN;
    if (Number.isInteger(parsedId) && parsedId > 0) {
      openSaleDetail(parsedId);
    } else {
      setSelectedSale(null);
    }
  }, [routeSaleId, openSaleDetail]);

  const closeSaleDetail = useCallback(() => {
    setSelectedSale(null);
    if (routeSaleId) {
      navigate('/sales');
    }
  }, [routeSaleId, navigate]);

  const handleProcessReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSale) return;

    const items = Object.entries(returnQtys)
      .filter(([, qty]) => qty > 0)
      .map(([saleItemId, quantity]) => ({
        saleItemId: Number(saleItemId),
        quantity,
      }));

    const nextErrors: { items?: string; reason?: string } = {};
    if (items.length === 0) {
      nextErrors.items = 'Enter a return quantity for at least one line item.';
    }
    const trimmedReason = returnReason.trim();
    if (!trimmedReason) {
      nextErrors.reason = 'Return reason is required.';
    } else if (trimmedReason.length < 3) {
      nextErrors.reason = 'Return reason must be at least 3 characters.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setReturnErrors(nextErrors);
      return;
    }

    setReturnErrors({});
    setSubmittingReturn(true);
    setError(null);
    try {
      await apiFetch(`/sales/${selectedSale.id}/returns`, {
        method: 'POST',
        body: JSON.stringify({
          reason: trimmedReason,
          refundMethod,
          restock,
          items,
        }),
      });
      setReturnReason('');
      setReturnErrors({});
      setShowReturnForm(false);
      await openSaleDetail(selectedSale.id);
      await loadSales();
      onReturnProcessed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process return.');
    } finally {
      setSubmittingReturn(false);
    }
  };

  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      sales.filter(
        (s) =>
          !q ||
          s.invoiceNumber.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          s.cashierName.toLowerCase().includes(q) ||
          s.paymentMethods.toLowerCase().includes(q)
      ),
    [sales, q]
  );

  const saleColumns = useMemo<DataTableColumn<SaleSummary>[]>(
    () => [
      {
        key: 'invoice',
        header: 'Invoice #',
        cellClassName: 'font-semibold text-[#4E6EF2] tabular-nums',
        render: (s) => s.invoiceNumber,
      },
      {
        key: 'date',
        header: 'Date & Time',
        cellClassName: 'text-slate-500 tabular-nums whitespace-nowrap',
        render: (s) =>
          new Date(s.createdAt).toLocaleString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }),
      },
      {
        key: 'customer',
        header: 'Customer',
        cellClassName: 'text-slate-700',
        render: (s) => s.customerName,
      },
      {
        key: 'cashier',
        header: 'Cashier',
        cellClassName: 'text-slate-600',
        render: (s) => s.cashierName,
      },
      {
        key: 'payment',
        header: 'Payment',
        cellClassName: 'font-medium text-slate-700',
        render: (s) => s.paymentMethods,
      },
      {
        key: 'gst',
        header: 'GST',
        align: 'right',
        cellClassName: 'text-slate-500 tabular-nums',
        render: (s) => formatINR(s.taxTotal),
      },
      {
        key: 'total',
        header: 'Grand Total',
        align: 'right',
        cellClassName: 'font-bold text-slate-900 tabular-nums',
        render: (s) => formatINR(s.grandTotal),
      },
      {
        key: 'status',
        header: 'Status',
        align: 'right',
        render: (s) => (
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              s.status === 'COMPLETED'
                ? 'bg-[#CDE89B] text-[#3F6212]'
                : s.status === 'RETURNED'
                  ? 'bg-[#FBB5B1] text-[#8E2222]'
                  : 'bg-[#FDE68A] text-[#7C5808]'
            }`}
          >
            {s.status.replace('_', ' ')}
          </span>
        ),
      },
    ],
    []
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TextInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search invoice #, customer, cashier"
          leftIcon={<Search className="h-4 w-4 text-[#C4A035]" />}
          containerClassName="w-full sm:w-[290px]"
          className="h-[38px] rounded-full"
        />
        <span className="text-[12.5px] text-slate-500 tabular-nums">
          {filtered.length} invoice{filtered.length === 1 ? '' : 's'}
        </span>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-[12.5px] text-rose-700">
          {error}
        </div>
      )}

      <DataTable
        columns={saleColumns}
        data={filtered}
        rowKey={(s) => s.id}
        loading={loading}
        emptyMessage="No sales invoices recorded yet."
        minWidthClassName="min-w-[820px]"
        onRowClick={(s) => navigate(`/sales/${s.id}`)}
      />

      {/* Invoice Detail, Reprint & Return Drawer */}
      {selectedSale && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[2px]"
          onClick={closeSaleDetail}
        >
          <div
            className="flex h-full w-full max-w-[480px] flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 sm:px-6 sm:py-4">
              <div>
                <p className="text-[11.5px] font-medium text-[#4E6EF2]">
                  GST Tax Invoice
                </p>
                <h2 className="text-[16px] font-bold text-[#1D1F28] tabular-nums sm:text-[17px]">
                  {selectedSale.invoiceNumber}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeSaleDetail}
                aria-label="Close invoice drawer"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-500 sm:h-8 sm:w-8"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 text-[12.5px] sm:space-y-5 sm:px-6 sm:py-5">
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                <div>
                  <p className="text-[11px] text-slate-400">Customer</p>
                  <p className="font-semibold text-slate-800">
                    {selectedSale.customer?.name || 'Walk-in Customer'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-400">Cashier</p>
                  <p className="font-semibold text-slate-800">
                    {selectedSale.cashierName}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-400">Date</p>
                  <p className="font-medium text-slate-700 tabular-nums">
                    {new Date(selectedSale.createdAt).toLocaleString('en-IN')}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-400">Store GSTIN</p>
                  <p className="font-mono text-[11.5px] text-slate-700">
                    {selectedSale.store.gstin}
                  </p>
                </div>
              </div>

              {/* Line Items Snapshot */}
              <div>
                <p className="mb-2 font-semibold text-slate-700">
                  Purchased Items (Immutable Snapshot)
                </p>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
                  {selectedSale.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-800">
                          {item.descriptionSnapshot}
                        </p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          HSN {item.hsnSnapshot} · {item.quantity}{' '}
                          {item.unitSnapshot} × {formatINR(item.unitPrice)} · GST{' '}
                          {item.taxRateSnapshot}%
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold text-slate-900 tabular-nums">
                        {formatINR(item.lineTotal)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals & Payments */}
              <div className="space-y-1.5 rounded-2xl border border-slate-200/70 p-4 tabular-nums">
                <div className="flex justify-between text-slate-500">
                  <span>Taxable Subtotal</span>
                  <span>{formatINR(selectedSale.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>CGST + SGST</span>
                  <span>
                    {formatINR(selectedSale.cgstTotal)} +{' '}
                    {formatINR(selectedSale.sgstTotal)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-2 text-[14.5px] font-bold text-slate-900">
                  <span>Grand Total</span>
                  <span>{formatINR(selectedSale.grandTotal)}</span>
                </div>
                <div className="mt-2 border-t border-slate-100 pt-2 text-[11.5px] text-slate-500">
                  {selectedSale.payments.map((p) => (
                    <div key={p.id} className="flex justify-between">
                      <span>
                        {p.method}
                        {p.transactionReference
                          ? ` · Ref ${p.transactionReference}`
                          : ''}
                      </span>
                      <span className="font-medium text-slate-700">
                        {formatINR(p.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Previous Returns */}
              {selectedSale.returns.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                  <p className="text-[12px] font-semibold text-amber-900">
                    Recorded Returns
                  </p>
                  {selectedSale.returns.map((r) => (
                    <div
                      key={r.id}
                      className="mt-1.5 flex justify-between text-[11.5px] text-amber-800"
                    >
                      <span>
                        {r.returnNumber} · {r.reason} ({r.refundMethod})
                      </span>
                      <span className="font-bold tabular-nums">
                        -{formatINR(r.totalAmount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Return Form */}
              {showReturnForm && (
                <form
                  onSubmit={handleProcessReturn}
                  noValidate
                  className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/40 p-4"
                >
                  <p className="font-semibold text-slate-800">
                    Return & Refund Items
                  </p>
                  <div>
                    <p className="mb-1.5 text-[12px] font-medium text-slate-700">
                      Return Quantities
                      <span
                        className="ml-0.5 font-semibold text-red-600"
                        aria-hidden="true"
                      >
                        *
                      </span>
                    </p>
                    <div
                      className={`space-y-2 rounded-xl border p-2.5 ${
                        returnErrors.items
                          ? 'border-red-500 bg-red-50/40'
                          : 'border-rose-200/60 bg-white/60'
                      }`}
                    >
                      {selectedSale.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 text-[12px]"
                        >
                          <span className="truncate text-slate-700">
                            {item.descriptionSnapshot} (Max {item.quantity})
                          </span>
                          <TextInput
                            size="sm"
                            type="number"
                            min="0"
                            max={item.quantity}
                            step="1"
                            value={returnQtys[item.id] || 0}
                            onChange={(e) => {
                              const nextQty = Math.min(
                                item.quantity,
                                Math.max(0, Number(e.target.value) || 0)
                              );
                              setReturnQtys((prev) => ({
                                ...prev,
                                [item.id]: nextQty,
                              }));
                              if (nextQty > 0 && returnErrors.items) {
                                setReturnErrors((prev) => ({
                                  ...prev,
                                  items: undefined,
                                }));
                              }
                            }}
                            containerClassName="w-16"
                            className="text-right tabular-nums"
                          />
                        </div>
                      ))}
                    </div>
                    {returnErrors.items && (
                      <p
                        role="alert"
                        className="mt-1 text-[11.5px] font-medium text-red-600"
                      >
                        {returnErrors.items}
                      </p>
                    )}
                  </div>
                  <TextInput
                    label="Return Reason"
                    required
                    minLength={3}
                    placeholder="e.g., Damaged seal, Wrong pack"
                    value={returnReason}
                    onChange={(e) => {
                      setReturnReason(e.target.value);
                      if (returnErrors.reason) {
                        setReturnErrors((prev) => ({
                          ...prev,
                          reason: undefined,
                        }));
                      }
                    }}
                    error={returnErrors.reason}
                  />
                  <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-2">
                    <SelectInput
                      label="Refund Method"
                      required
                      value={refundMethod}
                      onChange={(e) =>
                        setRefundMethod(
                          e.target.value as
                            | 'CASH'
                            | 'UPI'
                            | 'CARD'
                            | 'CREDIT_NOTE'
                        )
                      }
                      options={REFUND_METHOD_OPTIONS}
                    />
                    <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] sm:h-[38px] sm:min-h-0">
                      <input
                        type="checkbox"
                        checked={restock}
                        onChange={(e) => setRestock(e.target.checked)}
                        className="h-4 w-4 accent-[#4E6EF2]"
                      />
                      Restock items
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={submittingReturn}
                    className="min-h-[42px] w-full rounded-full bg-rose-600 py-2 text-[12.5px] font-medium text-white hover:bg-rose-700 disabled:opacity-50 sm:min-h-0"
                  >
                    {submittingReturn
                      ? 'Processing...'
                      : 'Confirm Return & Refund'}
                  </button>
                </form>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-slate-100 px-4 py-3.5 sm:flex sm:items-center sm:justify-between sm:px-6 sm:py-4">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full border border-slate-200 px-3.5 py-2 text-[12px] font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0 sm:px-4"
              >
                <Printer className="h-3.5 w-3.5" />
                Reprint
              </button>

              {canReturn && selectedSale.status !== 'RETURNED' && (
                <button
                  type="button"
                  onClick={() => {
                    setReturnErrors({});
                    setShowReturnForm((v) => !v);
                  }}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full bg-[#18181B] px-3.5 py-2 text-[12px] font-medium text-white hover:bg-[#27272A] sm:min-h-0 sm:px-4"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {showReturnForm ? 'Hide Return' : 'Return'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
