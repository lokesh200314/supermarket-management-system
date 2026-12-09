import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  formatINR,
  StockConditionReportData,
} from '../../types/supermarket';
import {
  exportToExcelCsv,
  exportToPrintablePdf,
} from '../../utils/exportReports';
import { ConditionBadge } from '../common/ConditionBadge';
import {
  DataTable,
  DataTableColumn,
  SelectInput,
  TextInput,
  toast,
} from '../ui';

type ReportKey =
  | 'current'
  | 'good'
  | 'damaged'
  | 'expired'
  | 'near_expiry'
  | 'quarantine'
  | 'batch'
  | 'movements'
  | 'transfers'
  | 'adjustments'
  | 'purchase_returns'
  | 'expiry_history'
  | 'valuation'
  | 'discrepancy';

const REPORT_OPTIONS: { value: ReportKey; label: string }[] = [
  { value: 'current', label: '1. Current Inventory Report' },
  { value: 'good', label: '2. Good Stock Report' },
  { value: 'damaged', label: '3. Damaged Stock Report' },
  { value: 'expired', label: '4. Expired Product Report' },
  { value: 'near_expiry', label: '5. Near Expiry Report' },
  { value: 'quarantine', label: '6. Quarantine Stock Report' },
  { value: 'batch', label: '7. Batch-wise Inventory Report' },
  { value: 'movements', label: '8. Stock Movement Report' },
  { value: 'transfers', label: '9. Stock Condition Transfer Report' },
  { value: 'adjustments', label: '10. Stock Adjustment Report' },
  { value: 'purchase_returns', label: '11. Purchase Return Report' },
  { value: 'expiry_history', label: '12. Product Expiry History' },
  { value: 'valuation', label: '13. Condition Inventory Valuation Report' },
  { value: 'discrepancy', label: '14. Stock Discrepancy Report' },
];

export const StockConditionReportsPanel: React.FC = () => {
  const { apiFetch } = useAuth();
  const [reportKey, setReportKey] = useState<ReportKey>('current');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [batchNumber, setBatchNumber] = useState('');
  const [conditionCode, setConditionCode] = useState('all');

  const [data, setData] = useState<StockConditionReportData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (categoryId !== 'all') params.set('categoryId', categoryId);
      if (batchNumber.trim()) params.set('batchNumber', batchNumber.trim());
      if (conditionCode !== 'all') params.set('conditionCode', conditionCode);

      const q = params.toString() ? `?${params.toString()}` : '';
      const res = await apiFetch<StockConditionReportData>(
        `/reports/stock-conditions${q}`
      );
      setData(res);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to load stock reports.'
      );
    } finally {
      setLoading(false);
    }
  }, [apiFetch, dateFrom, dateTo, categoryId, batchNumber, conditionCode]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const activeTitle =
    REPORT_OPTIONS.find((r) => r.value === reportKey)?.label || 'Stock Report';

  const exportDataset = useMemo(() => {
    if (!data) return { headers: [] as string[], rows: [] as (string | number)[][] };

    if (reportKey === 'current') {
      return {
        headers: [
          'Product',
          'SKU',
          'Category',
          'Total',
          'Good',
          'Near Expiry',
          'Damaged',
          'Quarantine',
          'Expired',
          'Returned',
          'POS Sellable',
        ],
        rows: data.currentInventory.map((r) => [
          r.name,
          r.sku,
          r.category,
          r.totalQuantity,
          r.goodQuantity,
          r.nearExpiryQuantity,
          r.damagedQuantity,
          r.quarantineQuantity,
          r.expiredQuantity,
          r.returnedQuantity,
          r.availableSellingQuantity,
        ]),
      };
    }

    if (
      reportKey === 'good' ||
      reportKey === 'damaged' ||
      reportKey === 'expired' ||
      reportKey === 'near_expiry' ||
      reportKey === 'quarantine' ||
      reportKey === 'batch'
    ) {
      const list =
        reportKey === 'good'
          ? data.goodStock
          : reportKey === 'damaged'
            ? data.damagedStock
            : reportKey === 'expired'
              ? data.expiredStock
              : reportKey === 'near_expiry'
                ? data.nearExpiryStock
                : reportKey === 'quarantine'
                  ? data.quarantineStock
                  : data.batchInventory;
      return {
        headers: [
          'Product',
          'SKU',
          'Batch #',
          'Supplier',
          'Expiry Date',
          'Total',
          'Good',
          'Near Exp',
          'Damaged',
          'Quarantine',
          'Expired',
        ],
        rows: list.map((b) => [
          b.productName,
          b.sku,
          b.batchNumber,
          b.supplierName,
          b.expiryDate,
          b.totalQuantity,
          b.goodQuantity,
          b.nearExpiryQuantity,
          b.damagedQuantity,
          b.quarantineQuantity,
          b.expiredQuantity,
        ]),
      };
    }

    if (reportKey === 'movements' || reportKey === 'expiry_history') {
      const list =
        reportKey === 'expiry_history' ? data.expiryHistory : data.movements;
      return {
        headers: [
          'Date',
          'Product',
          'Batch',
          'Type',
          'From Condition',
          'To Condition',
          'Qty',
          'Reference',
          'Reason',
          'Performed By',
        ],
        rows: list.map((m) => [
          new Date(m.createdAt).toLocaleString('en-IN'),
          m.productName,
          m.batchNumber,
          m.movementType,
          m.fromConditionName || '-',
          m.toConditionName || '-',
          m.quantity,
          m.referenceId,
          m.reason || m.note,
          m.actorName,
        ]),
      };
    }

    if (reportKey === 'transfers') {
      return {
        headers: [
          'Transfer #',
          'Date',
          'Product',
          'Batch',
          'From',
          'To',
          'Qty',
          'Status',
          'Reason',
        ],
        rows: data.transfers.flatMap((t) =>
          t.items.map((i) => [
            t.transferNumber,
            new Date(t.createdAt).toLocaleDateString('en-IN'),
            i.productName,
            i.batchNumber,
            i.fromConditionName,
            i.toConditionName,
            i.quantity,
            t.status,
            t.reason,
          ])
        ),
      };
    }

    if (reportKey === 'adjustments') {
      return {
        headers: [
          'Adjustment #',
          'Date',
          'Product',
          'Batch',
          'Condition',
          'System Qty',
          'Physical Qty',
          'Diff',
          'Status',
          'Reason',
        ],
        rows: data.adjustments.flatMap((a) =>
          a.items.map((i) => [
            a.adjustmentNumber,
            new Date(a.createdAt).toLocaleDateString('en-IN'),
            i.productName,
            i.batchNumber,
            i.conditionName,
            i.systemQty,
            i.physicalQty,
            i.differenceQty,
            a.status,
            a.reason,
          ])
        ),
      };
    }

    if (reportKey === 'purchase_returns') {
      return {
        headers: [
          'Return #',
          'Supplier',
          'Product',
          'Batch',
          'Condition',
          'Qty',
          'Total ₹',
          'Status',
          'Credit Note',
        ],
        rows: data.purchaseReturns.flatMap((r) =>
          r.items.map((i) => [
            r.returnNumber,
            r.supplierName,
            i.productName,
            i.batchNumber,
            i.conditionName,
            i.quantity,
            i.lineTotal,
            r.status,
            r.creditNoteNo || '-',
          ])
        ),
      };
    }

    if (reportKey === 'valuation') {
      return {
        headers: ['Condition', 'Quantity', 'Cost Valuation (₹)', 'Retail Value (₹)'],
        rows: Object.entries(data.valuationByCondition).map(([cond, vals]) => [
          cond,
          vals.qty,
          vals.costValue,
          vals.retailValue,
        ]),
      };
    }

    return {
      headers: [
        'Adjustment #',
        'Product',
        'Batch',
        'Condition',
        'System Qty',
        'Physical Qty',
        'Variance',
        'Reason',
      ],
      rows: data.discrepancies.map((d) => [
        d.adjustmentNumber,
        d.productName,
        d.batchNumber,
        d.conditionName,
        d.systemQty,
        d.physicalQty,
        d.differenceQty,
        d.reason,
      ]),
    };
  }, [data, reportKey]);

  const genericColumns: DataTableColumn<{ id: number; cells: (string | number)[] }>[] =
    useMemo(
      () =>
        exportDataset.headers.map((h, idx) => ({
          key: `col-${idx}`,
          header: h,
          render: (row) => (
            <span className="text-[12px] text-slate-700">{row.cells[idx]}</span>
          ),
        })),
      [exportDataset.headers]
    );

  const tableRows = useMemo(
    () =>
      exportDataset.rows.map((cells, idx) => ({
        id: idx + 1,
        cells,
      })),
    [exportDataset.rows]
  );

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-[18px] border border-slate-200/80 bg-[#F8FAFF] p-4">
        <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <SelectInput
            size="sm"
            label="Report Type"
            containerClassName="lg:col-span-2"
            value={reportKey}
            onChange={(e) => setReportKey(e.target.value as ReportKey)}
            options={REPORT_OPTIONS}
          />
          <TextInput
            size="sm"
            label="From Date"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
          <TextInput
            size="sm"
            label="To Date"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
          <SelectInput
            size="sm"
            label="Category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            options={[
              { value: 'all', label: 'All Categories' },
              ...(data?.categories || []).map((c) => ({
                value: String(c.id),
                label: c.name,
              })),
            ]}
          />
          <SelectInput
            size="sm"
            label="Condition"
            value={conditionCode}
            onChange={(e) => setConditionCode(e.target.value)}
            options={[
              { value: 'all', label: 'All Conditions' },
              { value: 'GOOD', label: 'Good Quality' },
              { value: 'NEAR_EXPIRY', label: 'Near Expiry' },
              { value: 'DAMAGED', label: 'Damaged' },
              { value: 'QUARANTINE', label: 'Quarantine' },
              { value: 'EXPIRED', label: 'Expired' },
              { value: 'RETURNED', label: 'Returned' },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TextInput
            size="sm"
            placeholder="Filter batch #..."
            containerClassName="w-36"
            value={batchNumber}
            onChange={(e) => setBatchNumber(e.target.value)}
          />
          <button
            type="button"
            onClick={loadReports}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-[12px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            disabled={!data}
            onClick={() =>
              exportToExcelCsv(
                `fresh-mart-${reportKey}-report`,
                exportDataset.headers,
                exportDataset.rows
              )
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 text-[12px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel
          </button>
          <button
            type="button"
            disabled={!data}
            onClick={() =>
              exportToPrintablePdf(
                activeTitle,
                'Fresh Mart Supermarket Condition & Inventory Analytics',
                exportDataset.headers,
                exportDataset.rows
              )
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#18181B] px-3.5 text-[12px] font-semibold text-white hover:bg-[#27272A] disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5" />
            PDF
          </button>
        </div>
      </div>

      {/* Valuation Quick Strip */}
      {data && reportKey === 'valuation' && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {Object.entries(data.valuationByCondition).map(([code, vals]) => (
            <div
              key={code}
              className="rounded-2xl border border-slate-200/80 bg-white p-3.5"
            >
              <ConditionBadge code={code} />
              <p className="mt-2 text-[16px] font-bold text-slate-900 tabular-nums">
                {formatINR(vals.costValue)}
              </p>
              <p className="text-[11px] text-slate-500">
                Qty: {vals.qty} · Retail: {formatINR(vals.retailValue)}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between px-1">
        <h3 className="flex items-center gap-2 text-[14px] font-bold text-slate-800">
          <Download className="h-4 w-4 text-[#4E6EF2]" />
          {activeTitle} ({tableRows.length} rows)
        </h3>
      </div>

      <DataTable
        columns={genericColumns}
        data={tableRows}
        rowKey={(r) => r.id}
        loading={loading}
        emptyMessage="No records match the selected report filters."
      />
    </div>
  );
};
