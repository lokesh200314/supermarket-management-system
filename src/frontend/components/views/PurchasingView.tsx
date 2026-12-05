import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Plus, Trash2, Truck, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  formatINR,
  Product,
  PurchaseOrder,
  Supplier,
} from '../../../shared/types/supermarket';
import { DataTable, DataTableColumn, SelectInput, TextInput } from '../ui';

interface PurchasingViewProps {
  onStockReceived: () => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface PoLineError {
  productId?: string;
  orderedQty?: string;
  unitCost?: string;
}

export const PurchasingView: React.FC<PurchasingViewProps> = ({
  onStockReceived,
}) => {
  const { apiFetch, hasPermission } = useAuth();
  const canManageSuppliers = hasPermission('suppliers:manage');
  const canManagePurchases = hasPermission('purchases:manage');
  const canReceivePurchases = hasPermission('purchases:receive');

  const [subTab, setSubTab] = useState<'orders' | 'suppliers'>('orders');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // New Supplier modal
  const [supModal, setSupModal] = useState(false);
  const [supForm, setSupForm] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    gstin: '',
  });
  const [supErrors, setSupErrors] = useState<{
    name?: string;
    phone?: string;
    email?: string;
  }>({});

  // New Purchase Order modal
  const [poModal, setPoModal] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poInvoiceNo, setPoInvoiceNo] = useState('');
  const [poReceiveNow, setPoReceiveNow] = useState(true);
  const [poItems, setPoItems] = useState<
    {
      productId: string;
      orderedQty: string;
      unitCost: string;
      batchNumber: string;
      expiryDate: string;
    }[]
  >([]);
  const [poErrors, setPoErrors] = useState<{
    supplierId?: string;
    items?: string;
  }>({});
  const [poLineErrors, setPoLineErrors] = useState<Record<number, PoLineError>>(
    {}
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [poData, prodList] = await Promise.all([
        apiFetch<{ suppliers: Supplier[]; purchaseOrders: PurchaseOrder[] }>(
          '/purchases'
        ),
        apiFetch<Product[]>('/products'),
      ]);
      setSuppliers(poData.suppliers);
      setOrders(poData.purchaseOrders);
      setProducts(prodList);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load purchasing data.'
      );
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openSupModal = () => {
    setSupErrors({});
    setSupModal(true);
  };

  const closeSupModal = () => {
    setSupModal(false);
    setSupErrors({});
  };

  const openPoModal = () => {
    const firstProd = products[0];
    setPoSupplierId(suppliers[0] ? String(suppliers[0].id) : '');
    setPoInvoiceNo('');
    setPoReceiveNow(true);
    setPoErrors({});
    setPoLineErrors({});
    setPoItems(
      firstProd
        ? [
            {
              productId: String(firstProd.id),
              orderedQty: '20',
              unitCost: String(firstProd.costPrice),
              batchNumber: `BCH-${Date.now().toString().slice(-4)}`,
              expiryDate: '2027-09-30',
            },
          ]
        : []
    );
    setPoModal(true);
  };

  const closePoModal = () => {
    setPoModal(false);
    setPoErrors({});
    setPoLineErrors({});
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: { name?: string; phone?: string; email?: string } = {};
    const trimmedName = supForm.name.trim();
    const trimmedPhone = supForm.phone.trim();
    const trimmedEmail = supForm.email.trim();

    if (!trimmedName) {
      nextErrors.name = 'Supplier name is required.';
    } else if (trimmedName.length < 2) {
      nextErrors.name = 'Supplier name must be at least 2 characters.';
    }

    if (!trimmedPhone) {
      nextErrors.phone = 'Phone number is required.';
    } else if (trimmedPhone.length < 7) {
      nextErrors.phone = 'Phone number must be at least 7 characters.';
    }

    if (trimmedEmail && !EMAIL_REGEX.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setSupErrors(nextErrors);
      return;
    }

    setSupErrors({});
    try {
      await apiFetch('/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          ...supForm,
          name: trimmedName,
          phone: trimmedPhone,
          email: trimmedEmail,
        }),
      });
      setSupForm({ name: '', phone: '', email: '', address: '', gstin: '' });
      setSupErrors({});
      setSupModal(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add supplier.');
    }
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextPoErrors: { supplierId?: string; items?: string } = {};
    const nextLineErrors: Record<number, PoLineError> = {};

    if (!poSupplierId) {
      nextPoErrors.supplierId = 'Please select a supplier.';
    }
    if (poItems.length === 0) {
      nextPoErrors.items = 'Add at least one order line item.';
    }

    poItems.forEach((item, idx) => {
      const lineErr: PoLineError = {};
      if (!item.productId) {
        lineErr.productId = 'Select a product.';
      }
      const qtyNum = Number(item.orderedQty);
      if (!item.orderedQty.trim() || Number.isNaN(qtyNum) || qtyNum <= 0) {
        lineErr.orderedQty = 'Qty must be > 0.';
      }
      const costNum = Number(item.unitCost);
      if (!item.unitCost.trim() || Number.isNaN(costNum) || costNum <= 0) {
        lineErr.unitCost = 'Cost must be > 0.';
      }
      if (Object.keys(lineErr).length > 0) {
        nextLineErrors[idx] = lineErr;
      }
    });

    if (
      Object.keys(nextPoErrors).length > 0 ||
      Object.keys(nextLineErrors).length > 0
    ) {
      setPoErrors(nextPoErrors);
      setPoLineErrors(nextLineErrors);
      return;
    }

    setPoErrors({});
    setPoLineErrors({});
    try {
      await apiFetch('/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: Number(poSupplierId),
          supplierInvoiceNo: poInvoiceNo,
          receiveImmediately: poReceiveNow,
          items: poItems.map((i) => ({
            productId: Number(i.productId),
            orderedQty: Number(i.orderedQty),
            unitCost: Number(i.unitCost),
            batchNumber: i.batchNumber,
            expiryDate: i.expiryDate,
          })),
        }),
      });
      setPoModal(false);
      await loadData();
      onStockReceived();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create PO.');
    }
  };

  const handleReceivePo = useCallback(
    async (poId: number) => {
      try {
        await apiFetch(`/purchases/${poId}/receive`, {
          method: 'POST',
          body: JSON.stringify({}),
        });
        await loadData();
        onStockReceived();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to receive purchase order.'
        );
      }
    },
    [apiFetch, loadData, onStockReceived]
  );

  const orderColumns = useMemo<DataTableColumn<PurchaseOrder>[]>(
    () => [
      {
        key: 'orderNumber',
        header: 'PO Number',
        cellClassName: 'font-semibold text-[#4E6EF2] tabular-nums',
        render: (po) => po.orderNumber,
      },
      {
        key: 'supplier',
        header: 'Supplier',
        cellClassName: 'font-medium text-slate-800',
        render: (po) => po.supplierName,
      },
      {
        key: 'invoice',
        header: 'Invoice #',
        cellClassName: 'text-slate-500 tabular-nums',
        render: (po) => po.supplierInvoiceNo || '-',
      },
      {
        key: 'items',
        header: 'Items',
        cellClassName: 'text-slate-600',
        render: (po) =>
          po.items
            .map((i) => `${i.productName} (×${i.orderedQty})`)
            .join(', '),
      },
      {
        key: 'total',
        header: 'Total Cost',
        align: 'right',
        cellClassName: 'font-semibold text-slate-900 tabular-nums',
        render: (po) => formatINR(po.totalAmount),
      },
      {
        key: 'status',
        header: 'Status',
        render: (po) => (
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              po.status === 'RECEIVED'
                ? 'bg-[#CDE89B] text-[#3F6212]'
                : 'bg-[#E5D3B8] text-[#6B502B]'
            }`}
          >
            {po.status}
          </span>
        ),
      },
      {
        key: 'action',
        header: 'Action',
        align: 'right',
        render: (po) =>
          po.status === 'ORDERED' && canReceivePurchases ? (
            <button
              type="button"
              onClick={() => handleReceivePo(po.id)}
              className="inline-flex items-center gap-1 rounded-full bg-[#18181B] px-3 py-1 text-[11.5px] font-medium text-white hover:bg-[#27272A]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Receive Goods
            </button>
          ) : (
            <span className="text-[11.5px] text-slate-400 tabular-nums">
              {po.receivedAt
                ? new Date(po.receivedAt).toLocaleDateString('en-IN')
                : po.status}
            </span>
          ),
      },
    ],
    [canReceivePurchases, handleReceivePo]
  );

  const supplierColumns = useMemo<DataTableColumn<Supplier>[]>(
    () => [
      {
        key: 'name',
        header: 'Supplier Name',
        cellClassName: 'font-semibold text-slate-900',
        render: (s) => s.name,
      },
      {
        key: 'phone',
        header: 'Phone',
        cellClassName: 'tabular-nums text-slate-600',
        render: (s) => s.phone,
      },
      {
        key: 'email',
        header: 'Email',
        cellClassName: 'text-slate-500',
        render: (s) => s.email || '-',
      },
      {
        key: 'gstin',
        header: 'GSTIN',
        cellClassName: 'font-mono text-[11.5px] text-slate-700',
        render: (s) => s.gstin || '-',
      },
      {
        key: 'address',
        header: 'Address',
        cellClassName: 'text-slate-500',
        render: (s) => s.address || '-',
      },
    ],
    []
  );

  const supplierOptions = useMemo(
    () => suppliers.map((s) => ({ value: String(s.id), label: s.name })),
    [suppliers]
  );

  const productOptions = useMemo(
    () => products.map((p) => ({ value: String(p.id), label: p.name })),
    [products]
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="grid grid-cols-2 rounded-full border border-slate-200/70 bg-[#F5F7FB] p-1 sm:inline-flex sm:items-center">
          <button
            type="button"
            onClick={() => setSubTab('orders')}
            className={`min-h-[36px] rounded-full px-3 py-1.5 text-[12px] font-medium transition-all whitespace-nowrap sm:min-h-0 sm:px-4 sm:text-[12.5px] ${
              subTab === 'orders'
                ? 'bg-[#4E6EF2] text-white shadow-[0_3px_10px_rgba(78,110,242,0.3)]'
                : 'text-[#525866] hover:text-[#1D1F28]'
            }`}
          >
            Orders ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('suppliers')}
            className={`min-h-[36px] rounded-full px-3 py-1.5 text-[12px] font-medium transition-all whitespace-nowrap sm:min-h-0 sm:px-4 sm:text-[12.5px] ${
              subTab === 'suppliers'
                ? 'bg-[#4E6EF2] text-white shadow-[0_3px_10px_rgba(78,110,242,0.3)]'
                : 'text-[#525866] hover:text-[#1D1F28]'
            }`}
          >
            Suppliers ({suppliers.length})
          </button>
        </div>

        {(canManageSuppliers || canManagePurchases) && (
          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
            {canManageSuppliers && (
              <button
                type="button"
                onClick={openSupModal}
                className="inline-flex h-[40px] items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap sm:h-[38px] sm:px-4"
              >
                <Truck className="h-4 w-4 text-[#4E6EF2]" />
                Add Supplier
              </button>
            )}
            {canManagePurchases && (
              <button
                type="button"
                onClick={openPoModal}
                className="inline-flex h-[40px] items-center justify-center gap-1.5 rounded-full bg-[#18181B] px-3.5 text-[12.5px] font-medium text-white shadow-sm hover:bg-[#27272A] whitespace-nowrap sm:h-[38px] sm:px-4"
              >
                <Plus className="h-4 w-4" />
                New PO
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-[12.5px] text-rose-700">
          {error}
        </div>
      )}

      {subTab === 'orders' ? (
        <DataTable
          columns={orderColumns}
          data={orders}
          rowKey={(po) => po.id}
          loading={loading}
          emptyMessage="No purchase orders created yet. Create a PO to receive supplier stock."
          minWidthClassName="min-w-[780px]"
        />
      ) : (
        <DataTable
          columns={supplierColumns}
          data={suppliers}
          rowKey={(s) => s.id}
          loading={loading}
          emptyMessage="No suppliers registered yet."
          minWidthClassName="min-w-[700px]"
        />
      )}

      {/* New Supplier Modal */}
      {supModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={closeSupModal}
        >
          <div
            className="max-h-[90dvh] w-full max-w-[440px] overflow-y-auto rounded-t-[24px] bg-white p-5 shadow-2xl sm:rounded-[24px] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[#1D1F28]">
                Add Supplier
              </h3>
              <button
                type="button"
                onClick={closeSupModal}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={handleCreateSupplier}
              noValidate
              className="space-y-3"
            >
              <TextInput
                label="Supplier Name"
                required
                placeholder="Supplier Name"
                value={supForm.name}
                onChange={(e) => {
                  setSupForm({ ...supForm, name: e.target.value });
                  if (supErrors.name) {
                    setSupErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
                error={supErrors.name}
              />
              <TextInput
                label="Phone Number"
                required
                placeholder="Phone Number"
                value={supForm.phone}
                onChange={(e) => {
                  setSupForm({ ...supForm, phone: e.target.value });
                  if (supErrors.phone) {
                    setSupErrors((prev) => ({ ...prev, phone: undefined }));
                  }
                }}
                error={supErrors.phone}
              />
              <TextInput
                label="Email"
                type="email"
                placeholder="Email"
                value={supForm.email}
                onChange={(e) => {
                  setSupForm({ ...supForm, email: e.target.value });
                  if (supErrors.email) {
                    setSupErrors((prev) => ({ ...prev, email: undefined }));
                  }
                }}
                error={supErrors.email}
              />
              <TextInput
                label="GSTIN"
                placeholder="e.g., 33AAACK9120B1Z2"
                value={supForm.gstin}
                onChange={(e) =>
                  setSupForm({ ...supForm, gstin: e.target.value })
                }
              />
              <TextInput
                label="Address"
                placeholder="Address"
                value={supForm.address}
                onChange={(e) =>
                  setSupForm({ ...supForm, address: e.target.value })
                }
              />
              <div className="grid grid-cols-2 gap-2 pt-2 sm:flex sm:justify-end">
                <button
                  type="button"
                  onClick={closeSupModal}
                  className="min-h-[42px] rounded-full border border-slate-200 px-4 py-2 text-[12.5px] font-medium text-slate-600 sm:min-h-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-full bg-[#18181B] px-5 py-2 text-[12.5px] font-medium text-white sm:min-h-0"
                >
                  Save Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Purchase Order Modal */}
      {poModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={closePoModal}
        >
          <div
            className="max-h-[92dvh] w-full max-w-[680px] overflow-y-auto rounded-t-[24px] bg-white p-5 shadow-2xl sm:rounded-[24px] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[#1D1F28]">
                Create Purchase Order & Stock Receiving
              </h3>
              <button
                type="button"
                onClick={closePoModal}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePo} noValidate className="space-y-4">
              <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
                <SelectInput
                  label="Supplier"
                  required
                  placeholder="Select supplier"
                  value={poSupplierId}
                  onChange={(e) => {
                    setPoSupplierId(e.target.value);
                    if (poErrors.supplierId) {
                      setPoErrors((prev) => ({
                        ...prev,
                        supplierId: undefined,
                      }));
                    }
                  }}
                  error={poErrors.supplierId}
                  options={supplierOptions}
                />
                <TextInput
                  label="Supplier Invoice # (Optional)"
                  value={poInvoiceNo}
                  onChange={(e) => setPoInvoiceNo(e.target.value)}
                  placeholder="SUP-INV-2026-88"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="font-semibold text-slate-700">
                    Order Items
                    <span
                      className="ml-0.5 font-semibold text-red-600"
                      aria-hidden="true"
                    >
                      *
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const p = products[0];
                      if (!p) return;
                      setPoItems((prev) => [
                        ...prev,
                        {
                          productId: String(p.id),
                          orderedQty: '10',
                          unitCost: String(p.costPrice),
                          batchNumber: `BCH-${Date.now().toString().slice(-4)}`,
                          expiryDate: '2027-09-30',
                        },
                      ]);
                      if (poErrors.items) {
                        setPoErrors((prev) => ({ ...prev, items: undefined }));
                      }
                    }}
                    className="text-[12px] font-medium text-[#4E6EF2]"
                  >
                    + Add Line Item
                  </button>
                </div>

                {poErrors.items && (
                  <p
                    role="alert"
                    className="text-[11.5px] font-medium text-red-600"
                  >
                    {poErrors.items}
                  </p>
                )}

                {poItems.map((line, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-2 items-start gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 sm:grid-cols-12 sm:p-2.5"
                  >
                    <SelectInput
                      size="sm"
                      label="Product"
                      required
                      placeholder="Select product"
                      labelClassName="text-[11px]"
                      value={line.productId}
                      onChange={(e) => {
                        const prod = products.find(
                          (p) => String(p.id) === e.target.value
                        );
                        setPoItems((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  productId: e.target.value,
                                  unitCost: prod
                                    ? String(prod.costPrice)
                                    : item.unitCost,
                                }
                              : item
                          )
                        );
                        if (poLineErrors[idx]?.productId) {
                          setPoLineErrors((prev) => ({
                            ...prev,
                            [idx]: { ...prev[idx], productId: undefined },
                          }));
                        }
                      }}
                      error={poLineErrors[idx]?.productId}
                      options={productOptions}
                      containerClassName="col-span-2 sm:col-span-5"
                    />
                    <TextInput
                      size="sm"
                      label="Qty"
                      labelClassName="text-[11px]"
                      type="number"
                      step="1"
                      min="1"
                      required
                      placeholder="Qty"
                      value={line.orderedQty}
                      onChange={(e) => {
                        setPoItems((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, orderedQty: e.target.value }
                              : item
                          )
                        );
                        if (poLineErrors[idx]?.orderedQty) {
                          setPoLineErrors((prev) => ({
                            ...prev,
                            [idx]: { ...prev[idx], orderedQty: undefined },
                          }));
                        }
                      }}
                      error={poLineErrors[idx]?.orderedQty}
                      containerClassName="col-span-1 sm:col-span-2"
                      className="tabular-nums"
                    />
                    <TextInput
                      size="sm"
                      label="Cost (₹)"
                      labelClassName="text-[11px]"
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      placeholder="Cost ₹"
                      value={line.unitCost}
                      onChange={(e) => {
                        setPoItems((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, unitCost: e.target.value }
                              : item
                          )
                        );
                        if (poLineErrors[idx]?.unitCost) {
                          setPoLineErrors((prev) => ({
                            ...prev,
                            [idx]: { ...prev[idx], unitCost: undefined },
                          }));
                        }
                      }}
                      error={poLineErrors[idx]?.unitCost}
                      containerClassName="col-span-1 sm:col-span-2"
                      className="tabular-nums"
                    />
                    <div className="col-span-2 flex items-start gap-2 sm:col-span-3">
                      <TextInput
                        size="sm"
                        label="Batch Expiry"
                        labelClassName="text-[11px]"
                        type="date"
                        value={line.expiryDate}
                        onChange={(e) =>
                          setPoItems((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, expiryDate: e.target.value }
                                : item
                            )
                          )
                        }
                        containerClassName="min-w-0 flex-1"
                        className="px-2 text-[11.5px] tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={poItems.length <= 1}
                        onClick={() => {
                          setPoItems((prev) =>
                            prev.filter((_, i) => i !== idx)
                          );
                          setPoLineErrors({});
                        }}
                        aria-label="Remove line item"
                        className="mt-[20px] flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400 hover:text-rose-600 disabled:opacity-30 sm:border-0 sm:bg-transparent"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-indigo-100 bg-[#F5F8FF] px-3.5 py-2.5 text-[12.5px]">
                <input
                  type="checkbox"
                  checked={poReceiveNow}
                  onChange={(e) => setPoReceiveNow(e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-[#4E6EF2]"
                />
                <span className="font-medium text-slate-700">
                  Receive stock immediately into inventory & batch ledger
                </span>
              </label>

              <div className="grid grid-cols-2 gap-2 pt-2 sm:flex sm:justify-end">
                <button
                  type="button"
                  onClick={closePoModal}
                  className="min-h-[42px] rounded-full border border-slate-200 px-4 py-2 text-[12.5px] font-medium text-slate-600 sm:min-h-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-full bg-[#18181B] px-5 py-2 text-[12.5px] font-medium text-white sm:min-h-0"
                >
                  {poReceiveNow ? 'Create & Receive' : 'Save PO'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
