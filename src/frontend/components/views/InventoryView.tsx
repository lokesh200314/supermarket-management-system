import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Plus, Search, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatINR, InventoryData } from '../../../shared/types/supermarket';
import { DataTable, DataTableColumn, SelectInput, TextInput } from '../ui';

interface InventoryViewProps {
  onInventoryChanged: () => void;
}

type BalanceRow = InventoryData['balances'][number];
type BatchRow = InventoryData['batches'][number];
type MovementRow = InventoryData['movements'][number];

export const InventoryView: React.FC<InventoryViewProps> = ({
  onInventoryChanged,
}) => {
  const { apiFetch, hasPermission } = useAuth();
  const canAdjust = hasPermission('inventory:adjust');

  const [data, setData] = useState<InventoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<'balances' | 'batches' | 'movements'>(
    'balances'
  );
  const [search, setSearch] = useState('');

  // Adjustment modal
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjProductId, setAdjProductId] = useState('');
  const [adjDirection, setAdjDirection] = useState<'in' | 'out'>('in');
  const [adjQty, setAdjQty] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjExpiry, setAdjExpiry] = useState('');
  const [adjErrors, setAdjErrors] = useState<{
    productId?: string;
    qty?: string;
    reason?: string;
  }>({});
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<InventoryData>('/inventory');
      setData(res);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load inventory.'
      );
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const closeAdjModal = () => {
    setAdjOpen(false);
    setAdjErrors({});
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: { productId?: string; qty?: string; reason?: string } =
      {};
    if (!adjProductId) {
      nextErrors.productId = 'Please select a product.';
    }
    const qtyNum = Number(adjQty);
    if (!adjQty.trim() || Number.isNaN(qtyNum) || qtyNum <= 0) {
      nextErrors.qty = 'Enter a quantity greater than 0.';
    }
    const trimmedReason = adjReason.trim();
    if (!trimmedReason) {
      nextErrors.reason = 'Audit reason is required.';
    } else if (trimmedReason.length < 3) {
      nextErrors.reason = 'Reason must be at least 3 characters.';
    } else if (trimmedReason.length > 200) {
      nextErrors.reason = 'Reason must be 200 characters or fewer.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setAdjErrors(nextErrors);
      return;
    }

    setAdjErrors({});
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/inventory/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          productId: Number(adjProductId),
          quantityDelta: adjDirection === 'in' ? qtyNum : -qtyNum,
          reason: trimmedReason,
          expiryDate:
            adjDirection === 'in' && adjExpiry ? adjExpiry : undefined,
        }),
      });
      setAdjOpen(false);
      setAdjQty('');
      setAdjReason('');
      setAdjExpiry('');
      setAdjErrors({});
      await loadData();
      onInventoryChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Stock adjustment failed.'
      );
    } finally {
      setSaving(false);
    }
  };

  const todayStr = new Date().toISOString().slice(0, 10);
  const q = search.trim().toLowerCase();

  const filteredBalances = useMemo(
    () =>
      (data?.balances ?? []).filter(
        (b) =>
          !q ||
          b.name.toLowerCase().includes(q) ||
          b.sku.toLowerCase().includes(q) ||
          b.barcode.toLowerCase().includes(q)
      ),
    [data, q]
  );

  const filteredBatches = useMemo(
    () =>
      (data?.batches ?? []).filter(
        (b) =>
          !q ||
          b.productName.toLowerCase().includes(q) ||
          b.batchNumber.toLowerCase().includes(q)
      ),
    [data, q]
  );

  const filteredMovements = useMemo(
    () =>
      (data?.movements ?? []).filter(
        (m) =>
          !q ||
          m.productName.toLowerCase().includes(q) ||
          m.referenceId.toLowerCase().includes(q)
      ),
    [data, q]
  );

  const balanceColumns = useMemo<DataTableColumn<BalanceRow>[]>(
    () => [
      {
        key: 'name',
        header: 'Product',
        cellClassName: 'font-semibold text-slate-900',
        render: (b) => b.name,
      },
      {
        key: 'sku',
        header: 'SKU / Barcode',
        cellClassName: 'text-slate-500 tabular-nums',
        render: (b) => `${b.sku} · ${b.barcode}`,
      },
      {
        key: 'category',
        header: 'Category',
        cellClassName: 'text-slate-600',
        render: (b) => b.category,
      },
      {
        key: 'onHand',
        header: 'On Hand',
        align: 'right',
        cellClassName: 'font-semibold text-slate-900 tabular-nums',
        render: (b) => `${b.quantityOnHand} ${b.unit}`,
      },
      {
        key: 'reorder',
        header: 'Reorder Level',
        align: 'right',
        cellClassName: 'text-slate-500 tabular-nums',
        render: (b) => `${b.reorderLevel} ${b.unit}`,
      },
      {
        key: 'value',
        header: 'Stock Value',
        align: 'right',
        cellClassName: 'font-medium text-slate-700 tabular-nums',
        render: (b) => formatINR(b.quantityOnHand * b.costPrice),
      },
      {
        key: 'status',
        header: 'Status',
        align: 'right',
        render: (b) => (
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              b.quantityOnHand <= 0
                ? 'bg-[#FBB5B1] text-[#8E2222]'
                : b.isLowStock
                  ? 'bg-[#FEF3DE] text-[#B87212]'
                  : 'bg-[#CDE89B] text-[#3F6212]'
            }`}
          >
            {b.quantityOnHand <= 0
              ? 'Out of Stock'
              : b.isLowStock
                ? 'Low Stock'
                : 'Healthy'}
          </span>
        ),
      },
    ],
    []
  );

  const batchColumns = useMemo<DataTableColumn<BatchRow>[]>(
    () => [
      {
        key: 'product',
        header: 'Product',
        cellClassName: 'font-semibold text-slate-900',
        render: (b) => (
          <>
            {b.productName}
            <span className="ml-2 text-[11px] font-normal text-slate-400">
              {b.sku}
            </span>
          </>
        ),
      },
      {
        key: 'batch',
        header: 'Batch #',
        cellClassName: 'font-medium text-slate-700 tabular-nums',
        render: (b) => b.batchNumber,
      },
      {
        key: 'expiry',
        header: 'Expiry Date',
        cellClassName: 'tabular-nums text-slate-700',
        render: (b) => b.expiryDate,
      },
      {
        key: 'qty',
        header: 'Qty Remaining',
        align: 'right',
        cellClassName: 'font-semibold tabular-nums',
        render: (b) => b.quantityRemaining,
      },
      {
        key: 'status',
        header: 'Expiry Status',
        align: 'right',
        render: (b) => {
          const expired = b.expiryDate < todayStr;
          const daysLeft = Math.ceil(
            (new Date(b.expiryDate).getTime() - Date.now()) /
              (1000 * 60 * 60 * 24)
          );
          const expiringSoon = !expired && daysLeft <= 30;
          return (
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                expired
                  ? 'bg-[#FBB5B1] text-[#8E2222]'
                  : expiringSoon
                    ? 'bg-[#FEF3DE] text-[#B87212]'
                    : 'bg-[#E9F9EE] text-[#1D8A43]'
              }`}
            >
              {expired
                ? 'Expired'
                : expiringSoon
                  ? `Expiring in ${daysLeft}d`
                  : 'Valid'}
            </span>
          );
        },
      },
    ],
    [todayStr]
  );

  const movementColumns = useMemo<DataTableColumn<MovementRow>[]>(
    () => [
      {
        key: 'time',
        header: 'Timestamp',
        cellClassName: 'text-slate-500 tabular-nums whitespace-nowrap',
        render: (m) =>
          new Date(m.createdAt).toLocaleString('en-IN', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          }),
      },
      {
        key: 'product',
        header: 'Product',
        cellClassName: 'font-medium text-slate-800',
        render: (m) => m.productName,
      },
      {
        key: 'type',
        header: 'Type',
        cellClassName: 'text-[11.5px] font-semibold text-[#4E6EF2]',
        render: (m) => m.movementType,
      },
      {
        key: 'delta',
        header: 'Delta',
        align: 'right',
        render: (m) => (
          <span
            className={`font-bold tabular-nums ${
              m.quantity >= 0 ? 'text-emerald-600' : 'text-rose-600'
            }`}
          >
            {m.quantity >= 0 ? `+${m.quantity}` : m.quantity}
          </span>
        ),
      },
      {
        key: 'ref',
        header: 'Reference',
        cellClassName: 'font-mono text-[11.5px] text-slate-600',
        render: (m) => m.referenceId,
      },
      {
        key: 'note',
        header: 'Note',
        cellClassName: 'max-w-[220px] truncate text-slate-500',
        render: (m) => m.note,
      },
      {
        key: 'staff',
        header: 'Staff',
        cellClassName: 'text-slate-600',
        render: (m) => m.actorName,
      },
    ],
    []
  );

  const productSelectOptions = useMemo(
    () =>
      (data?.balances ?? []).map((b) => ({
        value: String(b.productId),
        label: `${b.name} (Current: ${b.quantityOnHand} ${b.unit})`,
      })),
    [data]
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <div className="no-scrollbar flex max-w-full items-center overflow-x-auto rounded-full border border-slate-200/70 bg-[#F5F7FB] p-1">
            {(
              [
                { id: 'balances', label: 'Stock Balances' },
                { id: 'batches', label: 'Batches & Expiry' },
                { id: 'movements', label: 'Stock Ledger' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`min-h-[36px] shrink-0 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all whitespace-nowrap sm:min-h-0 sm:px-4 ${
                  subTab === t.id
                    ? 'bg-[#4E6EF2] text-white shadow-[0_3px_10px_rgba(78,110,242,0.3)]'
                    : 'text-[#525866] hover:text-[#1D1F28]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <TextInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search SKU, item, batch"
            leftIcon={<Search className="h-4 w-4 text-[#C4A035]" />}
            containerClassName="w-full sm:w-[240px]"
            className="h-[40px] rounded-full sm:h-[38px]"
          />
        </div>

        {canAdjust && (
          <button
            type="button"
            onClick={() => {
              if (!adjProductId && data?.balances[0]) {
                setAdjProductId(String(data.balances[0].productId));
              }
              setAdjErrors({});
              setAdjOpen(true);
            }}
            className="inline-flex h-[40px] w-full items-center justify-center gap-1.5 rounded-full bg-[#18181B] px-4 text-[12.5px] font-medium text-white shadow-sm hover:bg-[#27272A] whitespace-nowrap sm:h-[38px] sm:w-auto"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            Stock Adjustment
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-[12.5px] text-rose-700">
          {error}
        </div>
      )}

      {subTab === 'balances' ? (
        <DataTable
          columns={balanceColumns}
          data={filteredBalances}
          rowKey={(b) => b.productId}
          loading={loading && !data}
          emptyMessage="No matching stock balances found."
          minWidthClassName="min-w-[780px]"
        />
      ) : subTab === 'batches' ? (
        <DataTable
          columns={batchColumns}
          data={filteredBatches}
          rowKey={(b) => b.id}
          loading={loading && !data}
          emptyMessage="No matching batches found."
          minWidthClassName="min-w-[700px]"
        />
      ) : (
        <DataTable
          columns={movementColumns}
          data={filteredMovements}
          rowKey={(m) => m.id}
          loading={loading && !data}
          emptyMessage="No stock movements recorded yet."
          minWidthClassName="min-w-[780px]"
        />
      )}

      {/* Controlled Stock Adjustment Modal */}
      {adjOpen && data && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={closeAdjModal}
        >
          <div
            className="max-h-[90dvh] w-full max-w-[440px] overflow-y-auto rounded-t-[24px] bg-white p-5 shadow-2xl sm:rounded-[24px] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[#1D1F28]">
                Record Stock Adjustment
              </h3>
              <button
                type="button"
                onClick={closeAdjModal}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleAdjustSubmit}
              noValidate
              className="space-y-3.5"
            >
              <SelectInput
                label="Product"
                required
                placeholder="Select product"
                value={adjProductId}
                onChange={(e) => {
                  setAdjProductId(e.target.value);
                  if (adjErrors.productId) {
                    setAdjErrors((prev) => ({ ...prev, productId: undefined }));
                  }
                }}
                error={adjErrors.productId}
                options={productSelectOptions}
              />

              <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-slate-700">
                    Direction
                    <span
                      className="ml-0.5 font-semibold text-red-600"
                      aria-hidden="true"
                    >
                      *
                    </span>
                  </label>
                  <div className="flex rounded-xl bg-slate-100 p-1 text-[12px]">
                    <button
                      type="button"
                      onClick={() => setAdjDirection('in')}
                      className={`flex-1 rounded-lg py-1.5 font-medium ${
                        adjDirection === 'in'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600'
                      }`}
                    >
                      + Stock In
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdjDirection('out')}
                      className={`flex-1 rounded-lg py-1.5 font-medium ${
                        adjDirection === 'out'
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-600'
                      }`}
                    >
                      - Stock Out
                    </button>
                  </div>
                </div>
                <TextInput
                  label="Quantity"
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  value={adjQty}
                  onChange={(e) => {
                    setAdjQty(e.target.value);
                    if (adjErrors.qty) {
                      setAdjErrors((prev) => ({ ...prev, qty: undefined }));
                    }
                  }}
                  error={adjErrors.qty}
                  className="tabular-nums"
                />
              </div>

              {adjDirection === 'in' && (
                <TextInput
                  label="Batch Expiry Date (Optional)"
                  type="date"
                  value={adjExpiry}
                  onChange={(e) => setAdjExpiry(e.target.value)}
                  className="tabular-nums"
                />
              )}

              <TextInput
                label="Audit Reason"
                required
                minLength={3}
                value={adjReason}
                onChange={(e) => {
                  setAdjReason(e.target.value);
                  if (adjErrors.reason) {
                    setAdjErrors((prev) => ({ ...prev, reason: undefined }));
                  }
                }}
                error={adjErrors.reason}
                placeholder="e.g., Damaged carton write-off / Physical audit recount"
              />

              <div className="grid grid-cols-2 gap-2 pt-2 sm:flex sm:justify-end">
                <button
                  type="button"
                  onClick={closeAdjModal}
                  className="min-h-[42px] rounded-full border border-slate-200 px-4 py-2 text-[12.5px] font-medium text-slate-600 sm:min-h-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full bg-[#18181B] px-5 py-2 text-[12.5px] font-medium text-white sm:min-h-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {saving ? 'Recording...' : 'Apply'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
