import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FilePlus2,
  ImagePlus,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  formatINR,
  GoodsReceiptRecord,
  Product,
  PurchaseOrder,
  StoreLocation,
  Supplier,
} from '../../types/supermarket';
import { readImageFileAsDataUrl } from '../../utils/exportReports';
import {
  ConfirmModal,
  DataTable,
  DataTableColumn,
  SelectInput,
  TextInput,
  toast,
} from '../ui';

interface GoodsReceivingViewProps {
  onStockChanged: () => void;
}

interface GrnFormLine {
  purchaseItemId: string;
  productId: string;
  batchNumber: string;
  manufacturingDate: string;
  expiryDate: string;
  purchasePrice: string;
  mrp: string;
  sellingPrice: string;
  receivedQty: string;
  acceptedQty: string;
  damagedQty: string;
  quarantineQty: string;
  rejectedQty: string;
  remarks: string;
  images: string[];
}

const STATUS_BADGES: Record<GoodsReceiptRecord['status'], string> = {
  DRAFT: 'border-slate-200 bg-slate-100 text-slate-700',
  SUBMITTED: 'border-amber-200 bg-amber-50 text-amber-800',
  APPROVED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  REJECTED: 'border-rose-200 bg-rose-50 text-rose-700',
};

const STATUS_LABELS: Record<GoodsReceiptRecord['status'], string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

const emptyLine = (): GrnFormLine => ({
  purchaseItemId: '',
  productId: '',
  batchNumber: `BCH-${Date.now().toString().slice(-5)}`,
  manufacturingDate: '',
  expiryDate: '',
  purchasePrice: '',
  mrp: '',
  sellingPrice: '',
  receivedQty: '',
  acceptedQty: '',
  damagedQty: '0',
  quarantineQty: '0',
  rejectedQty: '0',
  remarks: '',
  images: [],
});

export const GoodsReceivingView: React.FC<GoodsReceivingViewProps> = ({
  onStockChanged,
}) => {
  const { apiFetch, hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const canCreate = hasPermission('grn:create');
  const canApprove = hasPermission('grn:approve');

  const [grns, setGrns] = useState<GoodsReceiptRecord[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [locations, setLocations] = useState<StoreLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [confirmApproveGrn, setConfirmApproveGrn] =
    useState<GoodsReceiptRecord | null>(null);
  const [approvingGrn, setApprovingGrn] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [purchaseOrderId, setPurchaseOrderId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [receivedDate, setReceivedDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [remarks, setRemarks] = useState('');
  const [lines, setLines] = useState<GrnFormLine[]>([emptyLine()]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Detail / Reject modal
  const [selectedGrn, setSelectedGrn] = useState<GoodsReceiptRecord | null>(
    null
  );
  const [rejectTargetId, setRejectTargetId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [grnList, poData, prodList, locList] = await Promise.all([
        apiFetch<GoodsReceiptRecord[]>('/goods-receipts'),
        apiFetch<{ suppliers: Supplier[]; purchaseOrders: PurchaseOrder[] }>(
          '/purchases'
        ),
        apiFetch<Product[]>('/products'),
        apiFetch<StoreLocation[]>('/inventory/locations'),
      ]);
      setGrns(grnList);
      setSuppliers(poData.suppliers);
      setOrders(poData.purchaseOrders);
      setProducts(prodList);
      setLocations(locList);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to load goods receipts.'
      );
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const supplierOptions = useMemo(
    () => suppliers.map((s) => ({ value: String(s.id), label: s.name })),
    [suppliers]
  );

  const receivableOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== 'RECEIVED' &&
          (!supplierId || String(o.supplierId) === supplierId)
      ),
    [orders, supplierId]
  );

  const poOptions = useMemo(
    () => [
      { value: '', label: 'Direct / Standalone Receiving (No PO)' },
      ...receivableOrders.map((o) => ({
        value: String(o.id),
        label: `${o.orderNumber} · ${o.supplierName} (${o.status})`,
      })),
    ],
    [receivableOrders]
  );

  const productOptions = useMemo(
    () =>
      products.map((p) => ({
        value: String(p.id),
        label: `${p.name} (${p.sku})`,
      })),
    [products]
  );

  const locationOptions = useMemo(
    () => locations.map((l) => ({ value: String(l.id), label: l.name })),
    [locations]
  );

  const openCreateModal = () => {
    setEditingId(null);
    setSupplierId('');
    setPurchaseOrderId('');
    setLocationId('');
    setSupplierInvoiceNo('');
    setReceivedDate(new Date().toISOString().slice(0, 10));
    setRemarks('');
    setLines([emptyLine()]);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditDraft = useCallback((grn: GoodsReceiptRecord) => {
    setEditingId(grn.id);
    setSupplierId(String(grn.supplierId));
    setPurchaseOrderId(grn.purchaseOrderId ? String(grn.purchaseOrderId) : '');
    setLocationId(String(grn.locationId));
    setSupplierInvoiceNo(grn.supplierInvoiceNo || '');
    setReceivedDate(grn.receivedDate);
    setRemarks(grn.remarks || '');
    setLines(
      grn.items.length > 0
        ? grn.items.map((item) => ({
            purchaseItemId: item.purchaseItemId
              ? String(item.purchaseItemId)
              : '',
            productId: String(item.productId),
            batchNumber: item.batchNumber,
            manufacturingDate: item.manufacturingDate || '',
            expiryDate: item.expiryDate || '',
            purchasePrice: String(item.purchasePrice),
            mrp: item.mrp > 0 ? String(item.mrp) : '',
            sellingPrice:
              item.sellingPrice > 0 ? String(item.sellingPrice) : '',
            receivedQty: String(item.receivedQty),
            acceptedQty: String(item.acceptedQty),
            damagedQty: String(item.damagedQty),
            quarantineQty: String(item.quarantineQty),
            rejectedQty: String(item.rejectedQty),
            remarks: item.remarks || '',
            images: item.images || [],
          }))
        : [emptyLine()]
    );
    setFormError(null);
    setModalOpen(true);
  }, []);

  const handleSelectPo = useCallback(
    (nextPoId: string) => {
      setPurchaseOrderId(nextPoId);
      if (!nextPoId) return;
      const po = orders.find((o) => String(o.id) === nextPoId);
      if (!po) return;
      setSupplierId(String(po.supplierId));
      const remainingItems = po.items
        .filter((i) => i.orderedQty - i.receivedQty > 0)
        .map((i) => {
          const rem = Number((i.orderedQty - i.receivedQty).toFixed(3));
          const prod = products.find((p) => p.id === i.productId);
          return {
            purchaseItemId: String(i.id),
            productId: String(i.productId),
            batchNumber: i.batchNumber || `BCH-${po.id}-${i.productId}`,
            manufacturingDate: '',
            expiryDate: i.expiryDate || '',
            purchasePrice:
              i.unitCost > 0
                ? String(i.unitCost)
                : prod && prod.costPrice > 0
                  ? String(prod.costPrice)
                  : '',
            mrp: prod && prod.mrp > 0 ? String(prod.mrp) : '',
            sellingPrice:
              prod && prod.sellingPrice > 0 ? String(prod.sellingPrice) : '',
            receivedQty: String(rem),
            acceptedQty: String(rem),
            damagedQty: '0',
            quarantineQty: '0',
            rejectedQty: '0',
            remarks: '',
            images: [],
          };
        });
      if (remainingItems.length > 0) {
        setLines(remainingItems);
      }
    },
    [orders, products]
  );

  useEffect(() => {
    const prefillPoId = searchParams.get('poId');
    if (!prefillPoId || !canCreate || orders.length === 0) return;
    const po = orders.find((o) => String(o.id) === prefillPoId);
    if (po && po.status !== 'RECEIVED') {
      setEditingId(null);
      const defLoc = locations.find((l) => l.isDefault) || locations[0];
      setLocationId(defLoc ? String(defLoc.id) : '');
      setSupplierInvoiceNo('');
      setReceivedDate(new Date().toISOString().slice(0, 10));
      setRemarks('');
      setFormError(null);
      handleSelectPo(prefillPoId);
      setModalOpen(true);
    }
    setSearchParams({}, { replace: true });
  }, [
    canCreate,
    handleSelectPo,
    locations,
    orders,
    searchParams,
    setSearchParams,
  ]);

  const updateLine = (idx: number, patch: Partial<GrnFormLine>) => {
    setLines((prev) =>
      prev.map((line, i) => (i === idx ? { ...line, ...patch } : line))
    );
  };

  const handleImageUpload = async (
    idx: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      setLines((prev) =>
        prev.map((l, i) =>
          i === idx ? { ...l, images: [...l.images.slice(0, 3), dataUrl] } : l
        )
      );
      setFormError(null);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to attach image.'
      );
    }
    e.target.value = '';
  };

  const saveGrn = async (targetMode: 'DRAFT' | 'SUBMITTED' | 'APPROVED') => {
    setFormError(null);
    if (!supplierId) {
      setFormError('Please select a supplier.');
      return;
    }
    if (!locationId) {
      setFormError('Please select a store location.');
      return;
    }

    const parsedItems = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.productId) {
        setFormError(`Row ${i + 1}: Please select a product.`);
        return;
      }
      const received = Number(l.receivedQty);
      const accepted = Number(l.acceptedQty || 0);
      const damaged = Number(l.damagedQty || 0);
      const quarantine = Number(l.quarantineQty || 0);
      const rejected = Number(l.rejectedQty || 0);
      const price = Number(l.purchasePrice);
      const mrpVal = l.mrp ? Number(l.mrp) : 0;
      const sellingVal = l.sellingPrice ? Number(l.sellingPrice) : 0;

      if (!Number.isFinite(received) || received <= 0) {
        setFormError(`Row ${i + 1}: Received quantity must be greater than 0.`);
        return;
      }
      if (!Number.isFinite(price) || price <= 0) {
        setFormError(`Row ${i + 1}: Purchase cost must be greater than 0.`);
        return;
      }
      if (accepted > 0 && (!Number.isFinite(sellingVal) || sellingVal <= 0)) {
        setFormError(
          `Row ${i + 1}: Selling price (₹) is required when receiving sellable stock.`
        );
        return;
      }
      if (sellingVal > 0 && mrpVal > 0 && sellingVal > mrpVal) {
        setFormError(
          `Row ${i + 1}: Selling price (₹${sellingVal}) cannot exceed MRP (₹${mrpVal}).`
        );
        return;
      }
      const sum = Number((accepted + damaged + quarantine + rejected).toFixed(3));
      if (Math.abs(sum - received) > 0.005) {
        setFormError(
          `Row ${i + 1}: Accepted (${accepted}) + Damaged (${damaged}) + Quarantine (${quarantine}) + Rejected (${rejected}) = ${sum} must equal Received (${received}).`
        );
        return;
      }
      if (!l.batchNumber.trim()) {
        setFormError(`Row ${i + 1}: Batch number is required.`);
        return;
      }

      parsedItems.push({
        purchaseItemId: l.purchaseItemId ? Number(l.purchaseItemId) : null,
        productId: Number(l.productId),
        batchNumber: l.batchNumber.trim(),
        manufacturingDate: l.manufacturingDate.trim(),
        expiryDate: l.expiryDate.trim(),
        purchasePrice: price,
        mrp: mrpVal > 0 ? mrpVal : undefined,
        sellingPrice: sellingVal > 0 ? sellingVal : undefined,
        receivedQty: received,
        acceptedQty: accepted,
        damagedQty: damaged,
        quarantineQty: quarantine,
        rejectedQty: rejected,
        remarks: l.remarks.trim(),
        images: l.images,
      });
    }

    setSaving(true);
    try {
      const apiStatus = targetMode === 'DRAFT' ? 'DRAFT' : 'SUBMITTED';
      const payload = {
        supplierId: Number(supplierId),
        purchaseOrderId: purchaseOrderId ? Number(purchaseOrderId) : null,
        locationId: locationId ? Number(locationId) : null,
        supplierInvoiceNo: supplierInvoiceNo.trim(),
        receivedDate,
        remarks: remarks.trim(),
        status: apiStatus,
        items: parsedItems,
      };

      const saved = editingId
        ? await apiFetch<GoodsReceiptRecord>(`/goods-receipts/${editingId}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiFetch<GoodsReceiptRecord>('/goods-receipts', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      if (targetMode === 'APPROVED') {
        await apiFetch(`/goods-receipts/${saved.id}/approve`, {
          method: 'POST',
        });
        setModalOpen(false);
        toast.success(
          `${saved.grnNumber} approved! Stock batches & product prices updated.`
        );
        await loadData();
        onStockChanged();
      } else {
        setModalOpen(false);
        toast.success(
          targetMode === 'SUBMITTED'
            ? `${saved.grnNumber} submitted for manager approval.`
            : `${saved.grnNumber} saved to Draft.`
        );
        await loadData();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save GRN.';
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitDraft = async (id: number) => {
    try {
      await apiFetch(`/goods-receipts/${id}/submit`, { method: 'POST' });
      toast.success('GRN submitted for approval.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to submit GRN.');
    }
  };

  const handleApproveGrn = (grn: GoodsReceiptRecord) => {
    setConfirmApproveGrn(grn);
  };

  const executeApproveGrn = async () => {
    if (!confirmApproveGrn) return;
    setApprovingGrn(true);
    try {
      await apiFetch(`/goods-receipts/${confirmApproveGrn.id}/approve`, {
        method: 'POST',
      });
      toast.success(
        `${confirmApproveGrn.grnNumber} approved! Batches & condition-wise inventory updated.`
      );
      setSelectedGrn(null);
      setConfirmApproveGrn(null);
      await loadData();
      onStockChanged();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to approve GRN.'
      );
      setConfirmApproveGrn(null);
    } finally {
      setApprovingGrn(false);
    }
  };

  const handleRejectConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTargetId || rejectReason.trim().length < 3) return;
    try {
      await apiFetch(`/goods-receipts/${rejectTargetId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      setRejectTargetId(null);
      setRejectReason('');
      setSelectedGrn(null);
      toast.success('GRN rejected.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to reject GRN.');
    }
  };

  const statusCounts = useMemo(() => {
    const counts = { ALL: grns.length, DRAFT: 0, SUBMITTED: 0, APPROVED: 0, REJECTED: 0 };
    for (const g of grns) {
      if (g.status in counts) {
        counts[g.status] += 1;
      }
    }
    return counts;
  }, [grns]);

  const statusTabs = useMemo(() => {
    const tabs: { key: string; label: string; count: number }[] = [
      { key: 'ALL', label: 'All', count: statusCounts.ALL },
      { key: 'DRAFT', label: 'Draft', count: statusCounts.DRAFT },
    ];
    if (statusCounts.SUBMITTED > 0 || !canApprove) {
      tabs.push({
        key: 'SUBMITTED',
        label: 'Pending',
        count: statusCounts.SUBMITTED,
      });
    }
    tabs.push({
      key: 'APPROVED',
      label: 'Approved',
      count: statusCounts.APPROVED,
    });
    if (statusCounts.REJECTED > 0) {
      tabs.push({
        key: 'REJECTED',
        label: 'Rejected',
        count: statusCounts.REJECTED,
      });
    }
    return tabs;
  }, [canApprove, statusCounts]);

  const filteredGrns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return grns.filter((g) => {
      if (statusFilter !== 'ALL' && g.status !== statusFilter) return false;
      if (!q) return true;
      return (
        g.grnNumber.toLowerCase().includes(q) ||
        g.supplierName.toLowerCase().includes(q) ||
        (g.poOrderNumber || '').toLowerCase().includes(q)
      );
    });
  }, [grns, statusFilter, search]);

  const columns: DataTableColumn<GoodsReceiptRecord>[] = useMemo(
    () => [
      {
        key: 'grn',
        header: 'GRN #',
        render: (g) => (
          <div>
            <p className="font-semibold text-slate-800">{g.grnNumber}</p>
            <p className="text-[11px] text-slate-400">
              {g.poOrderNumber ? `PO: ${g.poOrderNumber}` : 'Direct Receipt'}
            </p>
          </div>
        ),
      },
      {
        key: 'supplier',
        header: 'Supplier',
        render: (g) => (
          <div>
            <p className="font-medium text-slate-700">{g.supplierName}</p>
            <p className="text-[11px] text-slate-400">
              {g.supplierInvoiceNo ? `Inv: ${g.supplierInvoiceNo}` : g.receivedDate}
            </p>
          </div>
        ),
      },
      {
        key: 'quantities',
        header: 'Condition Split',
        render: (g) => {
          const acc = g.items.reduce((s, i) => s + i.acceptedQty, 0);
          const dmg = g.items.reduce((s, i) => s + i.damagedQty, 0);
          const quar = g.items.reduce((s, i) => s + i.quarantineQty, 0);
          const rej = g.items.reduce((s, i) => s + i.rejectedQty, 0);
          return (
            <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
                Good: {acc}
              </span>
              {dmg > 0 && (
                <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700">
                  Dmg: {dmg}
                </span>
              )}
              {quar > 0 && (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">
                  Quar: {quar}
                </span>
              )}
              {rej > 0 && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                  Rej: {rej}
                </span>
              )}
            </div>
          );
        },
      },
      {
        key: 'status',
        header: 'Status',
        render: (g) => (
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_BADGES[g.status]}`}
          >
            {STATUS_LABELS[g.status]}
          </span>
        ),
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        render: (g) => (
          <div
            className="flex items-center justify-end gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            {canCreate && g.status === 'DRAFT' && (
              <button
                type="button"
                onClick={() => openEditDraft(g)}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-3 w-3" />
                Edit
              </button>
            )}
            {canCreate && !canApprove && g.status === 'DRAFT' && (
              <button
                type="button"
                onClick={() => handleSubmitDraft(g.id)}
                className="inline-flex items-center gap-1 rounded-full bg-[#EEF3FF] px-3 py-1 text-[11px] font-semibold text-[#4E6EF2] hover:bg-indigo-100"
              >
                <Send className="h-3 w-3" />
                Submit
              </button>
            )}
            {canApprove &&
              (g.status === 'SUBMITTED' || g.status === 'DRAFT') && (
                <>
                  <button
                    type="button"
                    onClick={() => handleApproveGrn(g)}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => setRejectTargetId(g.id)}
                    className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <XCircle className="h-3 w-3" />
                    Reject
                  </button>
                </>
              )}
            <button
              type="button"
              onClick={() => setSelectedGrn(g)}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:border-indigo-200 hover:bg-[#EEF3FF] hover:text-[#4E6EF2]"
            >
              <Eye className="h-3 w-3" />
              View
            </button>
          </div>
        ),
      },
    ],
    [canApprove, canCreate, openEditDraft]
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-bold text-slate-800">
            Goods Receiving Notes (GRN)
          </h2>
          <p className="text-[12.5px] text-slate-500">
            Receive PO or direct stock, inspect physical condition (Good /
            Damaged / Quarantine / Rejected), and create traceable batches.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#4E6EF2] px-4 py-2 text-[12.5px] font-semibold text-white shadow-[0_6px_16px_rgba(78,110,242,0.28)] hover:bg-[#3F5EE0]"
          >
            <FilePlus2 className="h-4 w-4" />
            New Goods Receipt (GRN)
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-full border border-slate-200/70 bg-[#F5F7FB] p-1">
          {statusTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rounded-full px-3 py-1 text-[11.5px] font-semibold transition ${
                statusFilter === tab.key
                  ? 'bg-white text-[#1D1F28] shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>

        <div className="w-full sm:w-[260px]">
          <TextInput
            placeholder="Search GRN #, PO #, Supplier..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        data={filteredGrns}
        rowKey={(g) => g.id}
        loading={loading}
        onRowClick={(g) => setSelectedGrn(g)}
        emptyMessage="No goods receipts recorded yet."
      />

      {/* Create / Edit GRN Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="max-h-[92dvh] w-full max-w-[920px] overflow-y-auto rounded-t-[24px] bg-white p-5 shadow-2xl sm:rounded-[24px] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[17px] font-bold text-slate-800">
                {editingId
                  ? 'Edit Draft Goods Receipt (GRN)'
                  : 'Receive Goods & Condition Split (GRN)'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-700">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <SelectInput
                label="Supplier"
                required
                placeholder="Select supplier"
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                options={supplierOptions}
              />
              <SelectInput
                label="Purchase Order (Optional)"
                value={purchaseOrderId}
                onChange={(e) => handleSelectPo(e.target.value)}
                options={poOptions}
              />
              <SelectInput
                label="Store Location"
                required
                placeholder="Select location"
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                options={locationOptions}
              />
              <TextInput
                label="Received Date"
                type="date"
                required
                value={receivedDate}
                onChange={(e) => setReceivedDate(e.target.value)}
              />
              <TextInput
                label="Supplier Invoice #"
                placeholder="INV-SUP-001"
                value={supplierInvoiceNo}
                onChange={(e) => setSupplierInvoiceNo(e.target.value)}
              />
              <TextInput
                label="Overall Remarks"
                placeholder="Delivery condition notes..."
                containerClassName="sm:col-span-1 lg:col-span-3"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
              />
            </div>

            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-[13px] font-bold text-slate-800">
                  Received Products &amp; Physical Condition Breakdown
                </h4>
                <button
                  type="button"
                  onClick={() => setLines((prev) => [...prev, emptyLine()])}
                  className="inline-flex items-center gap-1 rounded-full bg-[#EEF3FF] px-3 py-1 text-[11.5px] font-semibold text-[#4E6EF2]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Product Line
                </button>
              </div>

              {lines.map((line, idx) => {
                const sum =
                  Number(line.acceptedQty || 0) +
                  Number(line.damagedQty || 0) +
                  Number(line.quarantineQty || 0) +
                  Number(line.rejectedQty || 0);
                const rec = Number(line.receivedQty || 0);
                const matches = rec > 0 && Math.abs(sum - rec) <= 0.005;

                return (
                  <div
                    key={idx}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-bold text-slate-700">
                        Line #{idx + 1}
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            matches
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          Sum: {sum} / Received: {rec}
                        </span>
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setLines((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="text-rose-600 hover:text-rose-800"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                      <SelectInput
                        size="sm"
                        label="Product"
                        required
                        placeholder="Select product"
                        containerClassName="lg:col-span-2"
                        value={line.productId}
                        onChange={(e) => {
                          const p = products.find(
                            (x) => String(x.id) === e.target.value
                          );
                          updateLine(idx, {
                            productId: e.target.value,
                            purchasePrice:
                              p && p.costPrice > 0
                                ? String(p.costPrice)
                                : '',
                            mrp: p && p.mrp > 0 ? String(p.mrp) : '',
                            sellingPrice:
                              p && p.sellingPrice > 0
                                ? String(p.sellingPrice)
                                : '',
                          });
                        }}
                        options={productOptions}
                      />
                      <TextInput
                        size="sm"
                        label="Batch #"
                        required
                        value={line.batchNumber}
                        onChange={(e) =>
                          updateLine(idx, { batchNumber: e.target.value })
                        }
                      />
                      <TextInput
                        size="sm"
                        label="Mfg Date"
                        type="date"
                        value={line.manufacturingDate}
                        onChange={(e) =>
                          updateLine(idx, { manufacturingDate: e.target.value })
                        }
                      />
                      <TextInput
                        size="sm"
                        label="Expiry Date"
                        type="date"
                        value={line.expiryDate}
                        onChange={(e) =>
                          updateLine(idx, { expiryDate: e.target.value })
                        }
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
                      <TextInput
                        size="sm"
                        label="Cost ₹"
                        type="number"
                        step="0.01"
                        required
                        value={line.purchasePrice}
                        onChange={(e) =>
                          updateLine(idx, { purchasePrice: e.target.value })
                        }
                      />
                      <TextInput
                        size="sm"
                        label="MRP ₹"
                        type="number"
                        step="0.01"
                        value={line.mrp}
                        onChange={(e) =>
                          updateLine(idx, { mrp: e.target.value })
                        }
                      />
                      <TextInput
                        size="sm"
                        label="Selling ₹"
                        type="number"
                        step="0.01"
                        required
                        value={line.sellingPrice}
                        onChange={(e) =>
                          updateLine(idx, { sellingPrice: e.target.value })
                        }
                      />
                      <TextInput
                        size="sm"
                        label="Received Qty"
                        type="number"
                        step="0.001"
                        required
                        value={line.receivedQty}
                        onChange={(e) =>
                          updateLine(idx, {
                            receivedQty: e.target.value,
                            acceptedQty:
                              line.acceptedQty === '' ||
                              line.acceptedQty === line.receivedQty
                                ? e.target.value
                                : line.acceptedQty,
                          })
                        }
                      />
                      <TextInput
                        size="sm"
                        label="Good (Accept)"
                        type="number"
                        step="0.001"
                        required
                        value={line.acceptedQty}
                        onChange={(e) =>
                          updateLine(idx, { acceptedQty: e.target.value })
                        }
                      />
                      <TextInput
                        size="sm"
                        label="Damaged"
                        type="number"
                        step="0.001"
                        value={line.damagedQty}
                        onChange={(e) =>
                          updateLine(idx, { damagedQty: e.target.value })
                        }
                      />
                      <TextInput
                        size="sm"
                        label="Quarantine"
                        type="number"
                        step="0.001"
                        value={line.quarantineQty}
                        onChange={(e) =>
                          updateLine(idx, { quarantineQty: e.target.value })
                        }
                      />
                      <TextInput
                        size="sm"
                        label="Rejected"
                        type="number"
                        step="0.001"
                        value={line.rejectedQty}
                        onChange={(e) =>
                          updateLine(idx, { rejectedQty: e.target.value })
                        }
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <TextInput
                        size="sm"
                        placeholder="Line inspection remarks..."
                        containerClassName="flex-1 min-w-[200px]"
                        value={line.remarks}
                        onChange={(e) =>
                          updateLine(idx, { remarks: e.target.value })
                        }
                      />
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11.5px] font-semibold text-slate-600 hover:bg-slate-50">
                        <ImagePlus className="h-3.5 w-3.5 text-[#4E6EF2]" />
                        <span>Upload Photo ({line.images.length})</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(e) => handleImageUpload(idx, e)}
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="rounded-full border border-slate-200 px-4 py-2 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveGrn('DRAFT')}
                className="rounded-full bg-slate-800 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-slate-900 disabled:opacity-60"
              >
                Save as Draft
              </button>
              {canApprove ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveGrn('APPROVED')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-5 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Approve &amp; Add Stock
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveGrn('SUBMITTED')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#4E6EF2] px-5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#3F5EE0] disabled:opacity-60"
                >
                  <ClipboardCheck className="h-4 w-4" />
                  Submit for Approval
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* GRN Detail Modal */}
      {selectedGrn && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[2px]"
          onClick={() => setSelectedGrn(null)}
        >
          <div
            className="max-h-[90dvh] w-full max-w-[760px] overflow-y-auto rounded-[24px] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-[11.5px] font-semibold text-[#4E6EF2]">
                  {selectedGrn.grnNumber} · {STATUS_LABELS[selectedGrn.status]}
                </p>
                <h3 className="text-[18px] font-bold text-slate-800">
                  {selectedGrn.supplierName}
                </h3>
                <p className="text-[12px] text-slate-500">
                  Received {selectedGrn.receivedDate} by {selectedGrn.receivedByName}
                  {selectedGrn.approvedByName
                    ? ` · Approved by ${selectedGrn.approvedByName}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGrn(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedGrn.rejectionReason && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-[12px] text-rose-700">
                <strong>Rejection Reason:</strong> {selectedGrn.rejectionReason}
              </div>
            )}

            <div className="mt-4 space-y-2.5">
              {selectedGrn.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-[12px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">
                      {item.productName} ({item.sku}) · Batch {item.batchNumber}
                    </span>
                    <span className="text-slate-500">
                      Exp: {item.expiryDate || '-'} · Cost:{' '}
                      {formatINR(item.purchasePrice)} · MRP:{' '}
                      {item.mrp > 0 ? formatINR(item.mrp) : '-'} · Selling:{' '}
                      {item.sellingPrice > 0
                        ? formatINR(item.sellingPrice)
                        : '-'}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 font-semibold text-slate-700">
                      Received: {item.receivedQty}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                      Good: {item.acceptedQty}
                    </span>
                    <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700">
                      Damaged: {item.damagedQty}
                    </span>
                    <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
                      Quarantine: {item.quarantineQty}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600">
                      Rejected: {item.rejectedQty}
                    </span>
                  </div>
                  {item.images.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {item.images.map((src, i) => (
                        <img
                          key={i}
                          src={src}
                          alt="Inspection evidence"
                          className="h-14 w-14 rounded-lg border border-slate-200 object-cover"
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {canApprove &&
              (selectedGrn.status === 'SUBMITTED' ||
                selectedGrn.status === 'DRAFT') && (
                <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setRejectTargetId(selectedGrn.id)}
                    className="rounded-full bg-rose-50 px-4 py-2 text-[12.5px] font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    Reject GRN
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApproveGrn(selectedGrn)}
                    className="rounded-full bg-emerald-600 px-5 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-700"
                  >
                    Approve &amp; Post Inventory
                  </button>
                </div>
              )}
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTargetId !== null && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => setRejectTargetId(null)}
        >
          <form
            onSubmit={handleRejectConfirm}
            className="w-full max-w-[400px] rounded-[22px] bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-[15px] font-bold text-slate-800">
              Reject Goods Receipt
            </h4>
            <p className="mt-1 text-[12px] text-slate-500">
              Enter a mandatory reason for rejecting this GRN.
            </p>
            <div className="mt-3">
              <TextInput
                required
                placeholder="Reason for rejection..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTargetId(null)}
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
        open={confirmApproveGrn !== null}
        tone="primary"
        icon="approve"
        title={
          confirmApproveGrn
            ? `Approve ${confirmApproveGrn.grnNumber}?`
            : ''
        }
        description="Accepted, Damaged, and Quarantine quantities will be posted into condition-wise batch inventory."
        confirmLabel="Approve & Post"
        loading={approvingGrn}
        onConfirm={executeApproveGrn}
        onCancel={() => {
          if (!approvingGrn) setConfirmApproveGrn(null);
        }}
      />
    </div>
  );
};
