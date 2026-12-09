import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  CheckCircle2,
  ClipboardList,
  ImagePlus,
  Plus,
  Undo2,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  formatINR,
  GoodsReceiptRecord,
  InventoryData,
  PurchaseOrder,
  PurchaseReturnRecord,
  StockAdjustmentRecord,
  StockTransferRecord,
  Supplier,
} from '../../types/supermarket';
import { readImageFileAsDataUrl } from '../../utils/exportReports';
import { ConditionBadge } from '../common/ConditionBadge';
import {
  ConfirmModal,
  DataTable,
  DataTableColumn,
  SelectInput,
  TextInput,
  toast,
} from '../ui';

export type StockOperationsTab = 'transfers' | 'adjustments' | 'purchase_returns';

interface StockOperationsViewProps {
  onStockChanged: () => void;
}

const ADJUSTMENT_REASONS = [
  { value: 'Physical stock mismatch', label: 'Physical stock mismatch' },
  { value: 'Missing products', label: 'Missing products' },
  { value: 'Incorrect receiving entry', label: 'Incorrect receiving entry' },
  { value: 'Incorrect sales entry', label: 'Incorrect sales entry' },
  {
    value: 'Inventory counting correction',
    label: 'Inventory counting correction',
  },
  { value: 'Other', label: 'Other' },
];

const REFUND_STATUS_OPTIONS = [
  { value: 'PENDING', label: 'Pending Settlement' },
  { value: 'REFUNDED', label: 'Refunded by Supplier' },
  { value: 'REPLACED', label: 'Replaced by Supplier' },
];

export const StockOperationsView: React.FC<StockOperationsViewProps> = ({
  onStockChanged,
}) => {
  const { apiFetch, hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const canViewTransfer = hasPermission('transfer:view');
  const canViewAdj = hasPermission('inventory:view');
  const canViewPurRet = hasPermission('purchase_return:view');

  const availableTabs = useMemo<
    { id: StockOperationsTab; label: string }[]
  >(() => {
    const list: { id: StockOperationsTab; label: string }[] = [];
    if (canViewTransfer) {
      list.push({ id: 'transfers', label: 'Condition Transfers' });
    }
    if (canViewAdj) {
      list.push({ id: 'adjustments', label: 'Stock Adjustments' });
    }
    if (canViewPurRet) {
      list.push({ id: 'purchase_returns', label: 'Purchase Returns' });
    }
    return list;
  }, [canViewAdj, canViewPurRet, canViewTransfer]);

  const requestedTab = searchParams.get('tab') as StockOperationsTab | null;
  const activeTab: StockOperationsTab =
    requestedTab && availableTabs.some((t) => t.id === requestedTab)
      ? requestedTab
      : (availableTabs[0]?.id ?? 'transfers');

  const setActiveTab = (nextTab: StockOperationsTab) => {
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  const canRequestTransfer = hasPermission('transfer:request');
  const canApproveTransfer = hasPermission('transfer:approve');
  const canRequestAdj = hasPermission('adjustment:request');
  const canApproveAdj = hasPermission('adjustment:approve');
  const canManagePurRet = hasPermission('purchase_return:manage');
  const canApprovePurRet = hasPermission('purchase_return:approve');

  const [invData, setInvData] = useState<InventoryData | null>(null);
  const [transfers, setTransfers] = useState<StockTransferRecord[]>([]);
  const [adjustments, setAdjustments] = useState<StockAdjustmentRecord[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<
    PurchaseReturnRecord[]
  >([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [grns, setGrns] = useState<GoodsReceiptRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Transfer Modal
  const [trOpen, setTrOpen] = useState(false);
  const [trProdId, setTrProdId] = useState('');
  const [trBatchId, setTrBatchId] = useState('');
  const [trFromCondId, setTrFromCondId] = useState('');
  const [trToCondId, setTrToCondId] = useState('');
  const [trQty, setTrQty] = useState('');
  const [trReason, setTrReason] = useState('');
  const [trRemarks, setTrRemarks] = useState('');
  const [trImages, setTrImages] = useState<string[]>([]);
  const [trError, setTrError] = useState<string | null>(null);

  // Adjustment Modal
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjProdId, setAdjProdId] = useState('');
  const [adjBatchId, setAdjBatchId] = useState('');
  const [adjCondId, setAdjCondId] = useState('');
  const [adjPhysicalQty, setAdjPhysicalQty] = useState('');
  const [adjReason, setAdjReason] = useState('Physical stock mismatch');
  const [adjRemarks, setAdjRemarks] = useState('');
  const [adjStatus, setAdjStatus] = useState<'PENDING' | 'DRAFT'>('PENDING');
  const [adjImages, setAdjImages] = useState<string[]>([]);
  const [adjError, setAdjError] = useState<string | null>(null);

  // Purchase Return Modal
  const [prOpen, setPrOpen] = useState(false);
  const [prSupplierId, setPrSupplierId] = useState('');
  const [prPoId, setPrPoId] = useState('');
  const [prGrnId, setPrGrnId] = useState('');
  const [prProdId, setPrProdId] = useState('');
  const [prBatchId, setPrBatchId] = useState('');
  const [prCondId, setPrCondId] = useState('');
  const [prQty, setPrQty] = useState('');
  const [prUnitCost, setPrUnitCost] = useState('');
  const [prReason, setPrReason] = useState('');
  const [prCreditNote, setPrCreditNote] = useState('');

  const [pendingAction, setPendingAction] = useState<{
    endpoint: string;
    confirmMsg: string;
    successMsg: string;
    body?: object;
  } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [prRefundStatus, setPrRefundStatus] = useState<
    'PENDING' | 'REFUNDED' | 'REPLACED'
  >('PENDING');
  const [prImages, setPrImages] = useState<string[]>([]);
  const [prError, setPrError] = useState<string | null>(null);

  // Reject Modal
  const [rejectModal, setRejectModal] = useState<{
    endpoint: string;
    label: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const canPurchases = hasPermission('purchases:view');
      const canGrn = hasPermission('grn:view');

      const [inv, trList, adjList, prList, poData, grnList] = await Promise.all(
        [
          apiFetch<InventoryData>('/inventory'),
          canViewTransfer
            ? apiFetch<StockTransferRecord[]>(
                '/stock-condition-transfers'
              ).catch(() => [])
            : Promise.resolve<StockTransferRecord[]>([]),
          canViewAdj
            ? apiFetch<StockAdjustmentRecord[]>('/stock-adjustments').catch(
                () => []
              )
            : Promise.resolve<StockAdjustmentRecord[]>([]),
          canViewPurRet
            ? apiFetch<PurchaseReturnRecord[]>('/purchase-returns').catch(
                () => []
              )
            : Promise.resolve<PurchaseReturnRecord[]>([]),
          canViewPurRet && canPurchases
            ? apiFetch<{
                suppliers: Supplier[];
                purchaseOrders: PurchaseOrder[];
              }>('/purchases').catch(() => ({
                suppliers: [],
                purchaseOrders: [],
              }))
            : Promise.resolve({
                suppliers: [] as Supplier[],
                purchaseOrders: [] as PurchaseOrder[],
              }),
          canViewPurRet && canGrn
            ? apiFetch<GoodsReceiptRecord[]>('/goods-receipts').catch(() => [])
            : Promise.resolve<GoodsReceiptRecord[]>([]),
        ]
      );
      setInvData(inv);
      setTransfers(trList);
      setAdjustments(adjList);
      setPurchaseReturns(prList);
      setSuppliers(poData.suppliers);
      setOrders(poData.purchaseOrders);
      setGrns(grnList);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to load stock operations.'
      );
    } finally {
      setLoading(false);
    }
  }, [apiFetch, canViewAdj, canViewPurRet, canViewTransfer, hasPermission]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const productOptions = useMemo(
    () =>
      (invData?.balances || []).map((p) => ({
        value: String(p.productId),
        label: `${p.name} (${p.sku})`,
      })),
    [invData]
  );

  const conditionOptions = useMemo(
    () =>
      (invData?.conditions || []).map((c) => ({
        value: String(c.id),
        label: c.name,
      })),
    [invData]
  );

  const batchesForProduct = useCallback(
    (pid: string) =>
      (invData?.batches || [])
        .filter((b) => !pid || String(b.productId) === pid)
        .map((b) => ({
          value: String(b.id),
          label: `${b.batchNumber} · Exp ${b.expiryDate} (Good:${b.goodQuantity}, Dmg:${b.damagedQuantity}, Quar:${b.quarantineQuantity}, Exp:${b.expiredQuantity})`,
        })),
    [invData]
  );

  const getConditionQty = useCallback(
    (batchIdStr: string, condIdStr: string): number => {
      const batch = invData?.batches.find((b) => String(b.id) === batchIdStr);
      const cond = invData?.conditions.find((c) => String(c.id) === condIdStr);
      if (!batch || !cond) return 0;
      if (cond.code === 'GOOD') return batch.goodQuantity;
      if (cond.code === 'DAMAGED') return batch.damagedQuantity;
      if (cond.code === 'EXPIRED') return batch.expiredQuantity;
      if (cond.code === 'NEAR_EXPIRY') return batch.nearExpiryQuantity;
      if (cond.code === 'QUARANTINE') return batch.quarantineQuantity;
      if (cond.code === 'RETURNED') return batch.returnedQuantity;
      return 0;
    },
    [invData]
  );

  const attachImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    errSetter: React.Dispatch<React.SetStateAction<string | null>>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await readImageFileAsDataUrl(file);
      setter((prev) => [...prev.slice(0, 3), url]);
    } catch (err) {
      errSetter(err instanceof Error ? err.message : 'Invalid image.');
    }
    e.target.value = '';
  };

  // --- Transfer Handlers ---
  const submitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrError(null);
    const qty = Number(trQty);
    if (!trProdId || !trBatchId || !trFromCondId || !trToCondId) {
      setTrError(
        'Select product, batch, source condition, and destination condition.'
      );
      return;
    }
    if (trFromCondId === trToCondId) {
      setTrError('Source and destination conditions cannot be the same.');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setTrError('Transfer quantity must be greater than zero.');
      return;
    }
    if (trReason.trim().length < 3) {
      setTrError('Reason must be at least 3 characters.');
      return;
    }

    try {
      await apiFetch('/stock-condition-transfers', {
        method: 'POST',
        body: JSON.stringify({
          reason: trReason.trim(),
          remarks: trRemarks.trim(),
          images: trImages,
          items: [
            {
              productId: Number(trProdId),
              batchId: Number(trBatchId),
              fromConditionId: Number(trFromCondId),
              toConditionId: Number(trToCondId),
              quantity: qty,
            },
          ],
        }),
      });
      setTrOpen(false);
      toast.success('Condition transfer request submitted for manager approval.');
      await loadData();
    } catch (err) {
      setTrError(
        err instanceof Error ? err.message : 'Failed to request transfer.'
      );
    }
  };

  const handleAction = (
    endpoint: string,
    confirmMsg: string,
    successMsg: string,
    body?: object
  ) => {
    setPendingAction({ endpoint, confirmMsg, successMsg, body });
  };

  const executePendingAction = async () => {
    if (!pendingAction) return;
    setActionLoading(true);
    try {
      await apiFetch(pendingAction.endpoint, {
        method: 'POST',
        body: pendingAction.body
          ? JSON.stringify(pendingAction.body)
          : undefined,
      });
      toast.success(pendingAction.successMsg);
      setPendingAction(null);
      await loadData();
      onStockChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed.');
      setPendingAction(null);
    } finally {
      setActionLoading(false);
    }
  };

  // --- Adjustment Handlers ---
  const adjSystemQty = getConditionQty(adjBatchId, adjCondId);
  const adjDiff =
    adjPhysicalQty !== '' && !Number.isNaN(Number(adjPhysicalQty))
      ? Number((Number(adjPhysicalQty) - adjSystemQty).toFixed(3))
      : 0;

  const submitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdjError(null);
    const phys = Number(adjPhysicalQty);
    if (!adjProdId || !adjBatchId || !adjCondId) {
      setAdjError('Select product, batch, and stock condition.');
      return;
    }
    if (!adjReason.trim()) {
      setAdjError('Select an adjustment reason.');
      return;
    }
    if (adjPhysicalQty === '' || Number.isNaN(phys) || phys < 0) {
      setAdjError('Enter a valid non-negative physical count.');
      return;
    }
    if (adjDiff === 0) {
      setAdjError('Physical count matches system quantity; no difference.');
      return;
    }

    try {
      await apiFetch('/stock-adjustments', {
        method: 'POST',
        body: JSON.stringify({
          status: adjStatus,
          reason: adjReason,
          remarks: adjRemarks.trim(),
          images: adjImages,
          items: [
            {
              productId: Number(adjProdId),
              batchId: Number(adjBatchId),
              conditionId: Number(adjCondId),
              physicalQty: phys,
            },
          ],
        }),
      });
      setAdjOpen(false);
      toast.success(
        'Stock adjustment request created. Inventory updates only after approval.'
      );
      await loadData();
    } catch (err) {
      setAdjError(
        err instanceof Error ? err.message : 'Failed to submit adjustment.'
      );
    }
  };

  // --- Purchase Return Handlers ---
  const submitPurchaseReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrError(null);
    const qty = Number(prQty);
    if (!prSupplierId || !prProdId || !prBatchId || !prCondId) {
      setPrError('Select supplier, product, batch, and stock condition.');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setPrError('Return quantity must be greater than zero.');
      return;
    }
    if (prReason.trim().length < 3) {
      setPrError('Return reason is required.');
      return;
    }

    try {
      await apiFetch('/purchase-returns', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: Number(prSupplierId),
          purchaseOrderId: prPoId ? Number(prPoId) : null,
          grnId: prGrnId ? Number(prGrnId) : null,
          reason: prReason.trim(),
          creditNoteNo: prCreditNote.trim(),
          refundStatus: prRefundStatus,
          images: prImages,
          items: [
            {
              productId: Number(prProdId),
              batchId: Number(prBatchId),
              conditionId: Number(prCondId),
              quantity: qty,
              ...(prUnitCost ? { unitCost: Number(prUnitCost) } : {}),
            },
          ],
        }),
      });
      setPrOpen(false);
      toast.success(
        'Purchase return created. Approve & complete to deduct stock.'
      );
      await loadData();
    } catch (err) {
      setPrError(
        err instanceof Error ? err.message : 'Failed to create purchase return.'
      );
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModal || rejectReason.trim().length < 3) return;
    try {
      await apiFetch(rejectModal.endpoint, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      toast.success(`${rejectModal.label} rejected.`);
      setRejectModal(null);
      setRejectReason('');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Rejection failed.');
    }
  };

  const transferCols: DataTableColumn<StockTransferRecord>[] = useMemo(
    () => [
      {
        key: 'num',
        header: 'Transfer #',
        render: (t) => (
          <div>
            <p className="font-semibold text-slate-800">{t.transferNumber}</p>
            <p className="text-[11px] text-slate-400">
              {new Date(t.createdAt).toLocaleDateString('en-IN')}
            </p>
          </div>
        ),
      },
      {
        key: 'items',
        header: 'Condition Move',
        render: (t) => (
          <div className="space-y-1">
            {t.items.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center gap-1.5 text-[12px]"
              >
                <span className="font-medium text-slate-700">
                  {item.productName} ({item.batchNumber}) × {item.quantity}
                </span>
                <ConditionBadge
                  code={item.fromConditionCode}
                  label={item.fromConditionName}
                />
                <span className="text-slate-400">→</span>
                <ConditionBadge
                  code={item.toConditionCode}
                  label={item.toConditionName}
                />
              </div>
            ))}
          </div>
        ),
      },
      {
        key: 'reason',
        header: 'Reason / Audit',
        render: (t) => (
          <div className="text-[12px]">
            <p className="text-slate-700">{t.reason}</p>
            <p className="text-[11px] text-slate-400">
              Req: {t.requestedByName}
              {t.approvedByName ? ` · Sign-off: ${t.approvedByName}` : ''}
            </p>
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        render: (t) => (
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              t.status === 'APPROVED'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : t.status === 'REJECTED'
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {t.status}
          </span>
        ),
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        render: (t) =>
          canApproveTransfer && t.status === 'PENDING' ? (
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() =>
                  handleAction(
                    `/stock-condition-transfers/${t.id}/approve`,
                    `Approve transfer ${t.transferNumber}? Condition quantities will update atomically.`,
                    `${t.transferNumber} approved and balances updated.`
                  )
                }
                className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-3 w-3" />
                Approve
              </button>
              <button
                type="button"
                onClick={() =>
                  setRejectModal({
                    endpoint: `/stock-condition-transfers/${t.id}/reject`,
                    label: t.transferNumber,
                  })
                }
                className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700"
              >
                <XCircle className="h-3 w-3" />
                Reject
              </button>
            </div>
          ) : (
            <span className="text-[11px] text-slate-400">—</span>
          ),
      },
    ],
    [canApproveTransfer]
  );

  const adjustmentCols: DataTableColumn<StockAdjustmentRecord>[] = useMemo(
    () => [
      {
        key: 'num',
        header: 'Adjustment #',
        render: (a) => (
          <div>
            <p className="font-semibold text-slate-800">{a.adjustmentNumber}</p>
            <p className="text-[11px] text-slate-400">
              {new Date(a.createdAt).toLocaleDateString('en-IN')}
            </p>
          </div>
        ),
      },
      {
        key: 'items',
        header: 'Variance Details',
        render: (a) => (
          <div className="space-y-1">
            {a.items.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center gap-1.5 text-[12px]"
              >
                <span className="font-medium text-slate-700">
                  {item.productName} ({item.batchNumber})
                </span>
                <ConditionBadge
                  code={item.conditionCode}
                  label={item.conditionName}
                />
                <span className="text-slate-500">
                  Sys: {item.systemQty} → Phys: {item.physicalQty} (
                  <strong
                    className={
                      item.differenceQty >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }
                  >
                    {item.differenceQty >= 0
                      ? `+${item.differenceQty}`
                      : item.differenceQty}
                  </strong>
                  )
                </span>
              </div>
            ))}
          </div>
        ),
      },
      {
        key: 'reason',
        header: 'Reason / Audit',
        render: (a) => (
          <div className="text-[12px]">
            <p className="text-slate-700">{a.reason}</p>
            <p className="text-[11px] text-slate-400">
              Req: {a.requestedByName}
              {a.approvedByName ? ` · Sign-off: ${a.approvedByName}` : ''}
            </p>
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        render: (a) => (
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              a.status === 'APPROVED'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : a.status === 'REJECTED'
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {a.status}
          </span>
        ),
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        render: (a) =>
          canApproveAdj &&
          (a.status === 'PENDING' || a.status === 'DRAFT') ? (
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() =>
                  handleAction(
                    `/stock-adjustments/${a.id}/approve`,
                    `Approve adjustment ${a.adjustmentNumber}? Inventory balances will be updated.`,
                    `${a.adjustmentNumber} approved.`
                  )
                }
                className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-3 w-3" />
                Approve
              </button>
              <button
                type="button"
                onClick={() =>
                  setRejectModal({
                    endpoint: `/stock-adjustments/${a.id}/reject`,
                    label: a.adjustmentNumber,
                  })
                }
                className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700"
              >
                <XCircle className="h-3 w-3" />
                Reject
              </button>
            </div>
          ) : (
            <span className="text-[11px] text-slate-400">—</span>
          ),
      },
    ],
    [canApproveAdj]
  );

  const prCols: DataTableColumn<PurchaseReturnRecord>[] = useMemo(
    () => [
      {
        key: 'num',
        header: 'Return #',
        render: (r) => (
          <div>
            <p className="font-semibold text-slate-800">{r.returnNumber}</p>
            <p className="text-[11px] text-slate-400">
              {r.supplierName}
              {r.grnNumber ? ` · ${r.grnNumber}` : ''}
            </p>
          </div>
        ),
      },
      {
        key: 'items',
        header: 'Returned Stock',
        render: (r) => (
          <div className="space-y-1">
            {r.items.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center gap-1.5 text-[12px]"
              >
                <span className="font-medium text-slate-700">
                  {item.productName} ({item.batchNumber}) × {item.quantity}
                </span>
                <ConditionBadge
                  code={item.conditionCode}
                  label={item.conditionName}
                />
              </div>
            ))}
          </div>
        ),
      },
      {
        key: 'settlement',
        header: 'Credit / Settlement',
        render: (r) => (
          <div className="text-[12px]">
            <p className="font-semibold text-slate-800">
              {formatINR(r.totalAmount)}
            </p>
            <p className="text-[11px] text-slate-500">
              {r.refundStatus}
              {r.creditNoteNo ? ` · CN: ${r.creditNoteNo}` : ''}
            </p>
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        render: (r) => (
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              r.status === 'COMPLETED'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : r.status === 'APPROVED'
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-slate-100 text-slate-700'
            }`}
          >
            {r.status}
          </span>
        ),
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        render: (r) => (
          <div className="flex justify-end gap-1.5">
            {canApprovePurRet && r.status === 'DRAFT' && (
              <button
                type="button"
                onClick={() =>
                  handleAction(
                    `/purchase-returns/${r.id}/approve`,
                    `Approve purchase return ${r.returnNumber}?`,
                    `${r.returnNumber} approved.`
                  )
                }
                className="rounded-full bg-[#EEF3FF] px-3 py-1 text-[11px] font-semibold text-[#4E6EF2]"
              >
                Approve
              </button>
            )}
            {canManagePurRet && r.status !== 'COMPLETED' && (
              <button
                type="button"
                onClick={() =>
                  handleAction(
                    `/purchase-returns/${r.id}/complete`,
                    `Complete return ${r.returnNumber}? Inventory will be deducted.`,
                    `${r.returnNumber} completed and stock deducted.`,
                    {}
                  )
                }
                className="rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
              >
                Complete Return
              </button>
            )}
          </div>
        ),
      },
    ],
    [canApprovePurRet, canManagePurRet]
  );

  const pendingTransfersCount = useMemo(
    () => transfers.filter((t) => t.status === 'PENDING').length,
    [transfers]
  );
  const pendingAdjustmentsCount = useMemo(
    () => adjustments.filter((a) => a.status === 'PENDING').length,
    [adjustments]
  );
  const openPurReturnsCount = useMemo(
    () => purchaseReturns.filter((r) => r.status !== 'COMPLETED').length,
    [purchaseReturns]
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Unified Stock Operations Tab Strip */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-1.5">
        {availableTabs.map((t) => {
          const isActive = activeTab === t.id;
          const badge =
            t.id === 'transfers'
              ? pendingTransfersCount
              : t.id === 'adjustments'
                ? pendingAdjustmentsCount
                : openPurReturnsCount;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[12.5px] font-semibold transition ${
                isActive
                  ? 'bg-[#1D1F28] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white hover:text-[#1D1F28]'
              }`}
            >
              <span>{t.label}</span>
              {badge > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-bold text-slate-800">
            {activeTab === 'transfers'
              ? 'Stock Condition Transfers'
              : activeTab === 'adjustments'
                ? 'Approval-Gated Stock Adjustments'
                : 'Supplier Purchase Returns'}
          </h2>
          <p className="text-[12.5px] text-slate-500">
            {activeTab === 'transfers'
              ? 'Move quantities atomically between Good, Damaged, Quarantine, Near Expiry, and Expired conditions with manager sign-off.'
              : activeTab === 'adjustments'
                ? 'Reconcile physical count discrepancies through Draft → Pending → Approved workflow.'
                : 'Return damaged, expired, or rejected stock back to suppliers and track credit notes.'}
          </p>
        </div>

        {activeTab === 'transfers' && canRequestTransfer && (
          <button
            type="button"
            onClick={() => {
              setTrProdId('');
              setTrBatchId('');
              setTrFromCondId('');
              setTrToCondId('');
              setTrQty('');
              setTrReason('');
              setTrRemarks('');
              setTrImages([]);
              setTrError(null);
              setTrOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#4E6EF2] px-4 py-2 text-[12.5px] font-semibold text-white shadow-[0_6px_16px_rgba(78,110,242,0.28)] hover:bg-[#3F5EE0]"
          >
            <ArrowLeftRight className="h-4 w-4" />
            New Condition Transfer
          </button>
        )}

        {activeTab === 'adjustments' && canRequestAdj && (
          <button
            type="button"
            onClick={() => {
              setAdjProdId('');
              setAdjBatchId('');
              setAdjCondId('');
              setAdjPhysicalQty('');
              setAdjReason('');
              setAdjRemarks('');
              setAdjStatus('PENDING');
              setAdjImages([]);
              setAdjError(null);
              setAdjOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#4E6EF2] px-4 py-2 text-[12.5px] font-semibold text-white shadow-[0_6px_16px_rgba(78,110,242,0.28)] hover:bg-[#3F5EE0]"
          >
            <ClipboardList className="h-4 w-4" />
            Request Stock Adjustment
          </button>
        )}

        {activeTab === 'purchase_returns' && canManagePurRet && (
          <button
            type="button"
            onClick={() => {
              setPrSupplierId('');
              setPrPoId('');
              setPrGrnId('');
              setPrProdId('');
              setPrBatchId('');
              setPrCondId('');
              setPrQty('');
              setPrUnitCost('');
              setPrReason('');
              setPrCreditNote('');
              setPrRefundStatus('PENDING');
              setPrImages([]);
              setPrError(null);
              setPrOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#18181B] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#27272A]"
          >
            <Undo2 className="h-4 w-4" />
            New Purchase Return
          </button>
        )}
      </div>

      {activeTab === 'transfers' && (
        <DataTable
          columns={transferCols}
          data={transfers}
          rowKey={(t) => t.id}
          loading={loading}
          emptyMessage="No stock condition transfers recorded."
        />
      )}

      {activeTab === 'adjustments' && (
        <DataTable
          columns={adjustmentCols}
          data={adjustments}
          rowKey={(a) => a.id}
          loading={loading}
          emptyMessage="No stock adjustment requests recorded."
        />
      )}

      {activeTab === 'purchase_returns' && (
        <DataTable
          columns={prCols}
          data={purchaseReturns}
          rowKey={(r) => r.id}
          loading={loading}
          emptyMessage="No supplier purchase returns recorded."
        />
      )}

      {/* Transfer Modal */}
      {trOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[2px]"
          onClick={() => setTrOpen(false)}
        >
          <form
            onSubmit={submitTransfer}
            className="max-h-[90dvh] w-full max-w-[520px] overflow-y-auto rounded-[24px] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-slate-800">
                Request Stock Condition Transfer
              </h3>
              <button
                type="button"
                onClick={() => setTrOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {trError && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
                {trError}
              </div>
            )}
            <div className="space-y-3">
              <SelectInput
                label="Product"
                required
                placeholder="Select product"
                value={trProdId}
                onChange={(e) => {
                  setTrProdId(e.target.value);
                  setTrBatchId('');
                }}
                options={productOptions}
              />
              <SelectInput
                label="Batch"
                required
                placeholder="Select batch"
                value={trBatchId}
                onChange={(e) => setTrBatchId(e.target.value)}
                options={batchesForProduct(trProdId)}
              />
              <div className="grid grid-cols-2 gap-3">
                <SelectInput
                  label="From Condition"
                  required
                  placeholder="Select source condition"
                  value={trFromCondId}
                  onChange={(e) => setTrFromCondId(e.target.value)}
                  options={conditionOptions}
                />
                <SelectInput
                  label="To Condition"
                  required
                  placeholder="Select target condition"
                  value={trToCondId}
                  onChange={(e) => setTrToCondId(e.target.value)}
                  options={conditionOptions}
                />
              </div>
              {trBatchId && trFromCondId && (
                <p className="text-[11.5px] font-semibold text-[#4E6EF2]">
                  Available in selected source condition:{' '}
                  {getConditionQty(trBatchId, trFromCondId)}
                </p>
              )}
              <TextInput
                label="Transfer Quantity"
                type="number"
                step="0.001"
                required
                value={trQty}
                onChange={(e) => setTrQty(e.target.value)}
              />
              <TextInput
                label="Reason"
                required
                placeholder="e.g. Torn packaging discovered on aisle shelf"
                value={trReason}
                onChange={(e) => setTrReason(e.target.value)}
              />
              <TextInput
                label="Remarks (Optional)"
                value={trRemarks}
                onChange={(e) => setTrRemarks(e.target.value)}
              />
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-[12px] font-semibold text-slate-700">
                <ImagePlus className="h-4 w-4 text-[#4E6EF2]" />
                <span>Upload Evidence ({trImages.length})</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => attachImage(e, setTrImages, setTrError)}
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTrOpen(false)}
                className="rounded-full border border-slate-200 px-4 py-2 text-[12.5px] font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#4E6EF2] px-5 py-2 text-[12.5px] font-semibold text-white"
              >
                Submit Transfer Request
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Adjustment Modal */}
      {adjOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[2px]"
          onClick={() => setAdjOpen(false)}
        >
          <form
            onSubmit={submitAdjustment}
            className="max-h-[90dvh] w-full max-w-[520px] overflow-y-auto rounded-[24px] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-slate-800">
                Create Stock Adjustment Request
              </h3>
              <button
                type="button"
                onClick={() => setAdjOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {adjError && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
                {adjError}
              </div>
            )}
            <div className="space-y-3">
              <SelectInput
                label="Product"
                required
                placeholder="Select product"
                value={adjProdId}
                onChange={(e) => {
                  setAdjProdId(e.target.value);
                  setAdjBatchId('');
                }}
                options={productOptions}
              />
              <SelectInput
                label="Batch"
                required
                placeholder="Select batch"
                value={adjBatchId}
                onChange={(e) => setAdjBatchId(e.target.value)}
                options={batchesForProduct(adjProdId)}
              />
              <SelectInput
                label="Stock Condition"
                required
                placeholder="Select condition"
                value={adjCondId}
                onChange={(e) => setAdjCondId(e.target.value)}
                options={conditionOptions}
              />
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center text-[12px]">
                <div>
                  <p className="text-slate-400">System Qty</p>
                  <p className="font-bold text-slate-800">{adjSystemQty}</p>
                </div>
                <div>
                  <p className="text-slate-400">Difference</p>
                  <p
                    className={`font-bold ${
                      adjDiff >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {adjDiff >= 0 ? `+${adjDiff}` : adjDiff}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Status</p>
                  <p className="font-bold text-amber-700">{adjStatus}</p>
                </div>
              </div>
              <TextInput
                label="Physical Count Quantity"
                type="number"
                step="0.001"
                required
                value={adjPhysicalQty}
                onChange={(e) => setAdjPhysicalQty(e.target.value)}
              />
              <SelectInput
                label="Adjustment Reason"
                required
                placeholder="Select reason"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                options={ADJUSTMENT_REASONS}
              />
              <SelectInput
                label="Submission Mode"
                value={adjStatus}
                onChange={(e) =>
                  setAdjStatus(e.target.value as 'PENDING' | 'DRAFT')
                }
                options={[
                  { value: 'PENDING', label: 'Submit for Approval (Pending)' },
                  { value: 'DRAFT', label: 'Save as Draft' },
                ]}
              />
              <TextInput
                label="Remarks"
                value={adjRemarks}
                onChange={(e) => setAdjRemarks(e.target.value)}
              />
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-[12px] font-semibold text-slate-700">
                <ImagePlus className="h-4 w-4 text-[#4E6EF2]" />
                <span>Upload Supporting Image ({adjImages.length})</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => attachImage(e, setAdjImages, setAdjError)}
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjOpen(false)}
                className="rounded-full border border-slate-200 px-4 py-2 text-[12.5px] font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#4E6EF2] px-5 py-2 text-[12.5px] font-semibold text-white"
              >
                Submit Adjustment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Purchase Return Modal */}
      {prOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[2px]"
          onClick={() => setPrOpen(false)}
        >
          <form
            onSubmit={submitPurchaseReturn}
            className="max-h-[90dvh] w-full max-w-[560px] overflow-y-auto rounded-[24px] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-slate-800">
                Create Supplier Purchase Return
              </h3>
              <button
                type="button"
                onClick={() => setPrOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {prError && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
                {prError}
              </div>
            )}
            <div className="space-y-3">
              <SelectInput
                label="Supplier"
                required
                placeholder="Select supplier"
                value={prSupplierId}
                onChange={(e) => setPrSupplierId(e.target.value)}
                options={suppliers.map((s) => ({
                  value: String(s.id),
                  label: s.name,
                }))}
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <SelectInput
                  label="Original PO (Optional)"
                  value={prPoId}
                  onChange={(e) => setPrPoId(e.target.value)}
                  options={[
                    { value: '', label: 'None' },
                    ...orders.map((o) => ({
                      value: String(o.id),
                      label: o.orderNumber,
                    })),
                  ]}
                />
                <SelectInput
                  label="Original GRN (Optional)"
                  value={prGrnId}
                  onChange={(e) => setPrGrnId(e.target.value)}
                  options={[
                    { value: '', label: 'None' },
                    ...grns.map((g) => ({
                      value: String(g.id),
                      label: g.grnNumber,
                    })),
                  ]}
                />
              </div>
              <SelectInput
                label="Product"
                required
                placeholder="Select product"
                value={prProdId}
                onChange={(e) => {
                  setPrProdId(e.target.value);
                  setPrBatchId('');
                }}
                options={productOptions}
              />
              <SelectInput
                label="Batch"
                required
                placeholder="Select batch"
                value={prBatchId}
                onChange={(e) => {
                  setPrBatchId(e.target.value);
                  const b = invData?.batches.find(
                    (x) => String(x.id) === e.target.value
                  );
                  if (b) setPrUnitCost(String(b.costPrice));
                }}
                options={batchesForProduct(prProdId)}
              />
              <div className="grid grid-cols-2 gap-3">
                <SelectInput
                  label="Stock Condition"
                  required
                  placeholder="Select condition"
                  value={prCondId}
                  onChange={(e) => setPrCondId(e.target.value)}
                  options={conditionOptions}
                />
                <TextInput
                  label="Return Quantity"
                  type="number"
                  step="0.001"
                  required
                  value={prQty}
                  onChange={(e) => setPrQty(e.target.value)}
                />
              </div>
              {prBatchId && prCondId && (
                <p className="text-[11.5px] font-semibold text-[#4E6EF2]">
                  Available in selected condition:{' '}
                  {getConditionQty(prBatchId, prCondId)}
                </p>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <TextInput
                  label="Unit Cost ₹"
                  type="number"
                  step="0.01"
                  value={prUnitCost}
                  onChange={(e) => setPrUnitCost(e.target.value)}
                />
                <TextInput
                  label="Credit Note #"
                  placeholder="CN-001"
                  value={prCreditNote}
                  onChange={(e) => setPrCreditNote(e.target.value)}
                />
                <SelectInput
                  label="Settlement"
                  value={prRefundStatus}
                  onChange={(e) =>
                    setPrRefundStatus(
                      e.target.value as 'PENDING' | 'REFUNDED' | 'REPLACED'
                    )
                  }
                  options={REFUND_STATUS_OPTIONS}
                />
              </div>
              <TextInput
                label="Return Reason"
                required
                placeholder="e.g. Received damaged in transit"
                value={prReason}
                onChange={(e) => setPrReason(e.target.value)}
              />
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-[12px] font-semibold text-slate-700">
                <ImagePlus className="h-4 w-4 text-[#4E6EF2]" />
                <span>Upload Evidence ({prImages.length})</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => attachImage(e, setPrImages, setPrError)}
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPrOpen(false)}
                className="rounded-full border border-slate-200 px-4 py-2 text-[12.5px] font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#18181B] px-5 py-2 text-[12.5px] font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                Create Purchase Return
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => setRejectModal(null)}
        >
          <form
            onSubmit={handleRejectSubmit}
            className="w-full max-w-[400px] rounded-[22px] bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-[15px] font-bold text-slate-800">
              Reject {rejectModal.label}
            </h4>
            <p className="mt-1 text-[12px] text-slate-500">
              Enter a reason for rejecting this request.
            </p>
            <div className="mt-3">
              <TextInput
                required
                placeholder="Rejection reason..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModal(null)}
                className="rounded-full border border-slate-200 px-4 py-1.5 text-[12px] font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-rose-600 px-4 py-1.5 text-[12px] font-semibold text-white"
              >
                Confirm Reject
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={pendingAction !== null}
        tone="primary"
        icon="approve"
        title="Confirm Stock Action"
        description={pendingAction?.confirmMsg || ''}
        confirmLabel="Confirm"
        loading={actionLoading}
        onConfirm={executePendingAction}
        onCancel={() => {
          if (!actionLoading) setPendingAction(null);
        }}
      />
    </div>
  );
};
