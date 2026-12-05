import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Minus,
  Plus,
  Printer,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  CashSession,
  Customer,
  formatINR,
  Product,
  SaleDetail,
} from '../../../shared/types/supermarket';
import { SelectInput, TextInput } from '../ui';

const PAYMENT_METHOD_OPTIONS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'CARD', label: 'Card' },
];

interface CartLine {
  product: Product;
  quantity: number;
  discount: number;
}

interface PaymentEntry {
  id: string;
  method: 'CASH' | 'UPI' | 'CARD';
  amount: string;
  transactionReference: string;
}

interface PosViewProps {
  onSaleCompleted: () => void;
}

function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function createIdempotencyKey() {
  return `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const PosView: React.FC<PosViewProps> = ({ onSaleCompleted }) => {
  const { apiFetch, hasPermission } = useAuth();
  const canPriceOverride = hasPermission('pos:price_override');
  const barcodeRef = useRef<HTMLInputElement>(null);

  const [session, setSession] = useState<CashSession | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);

  // Register open / close forms
  const [registerName, setRegisterName] = useState('Counter 01');
  const [openingCash, setOpeningCash] = useState('2000');
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [countedCash, setCountedCash] = useState('');
  const [closedSummary, setClosedSummary] = useState<CashSession | null>(null);

  // Barcode & catalog search
  const [barcodeInput, setBarcodeInput] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');

  // Cart & Customer
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');

  // Split Payments & Checkout
  const [paymentEntries, setPaymentEntries] = useState<PaymentEntry[]>([
    { id: 'p-1', method: 'CASH', amount: '', transactionReference: '' },
  ]);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    createIdempotencyKey()
  );
  const [checkingOut, setCheckingOut] = useState(false);
  const [receiptSale, setReceiptSale] = useState<SaleDetail | null>(null);
  const [mobilePane, setMobilePane] = useState<'catalog' | 'cart'>('catalog');

  // Inline per-field validation errors
  const [openErrors, setOpenErrors] = useState<{
    registerName?: string;
    openingCash?: string;
  }>({});
  const [closeError, setCloseError] = useState<string>('');
  const [barcodeError, setBarcodeError] = useState<string>('');
  const [custErrors, setCustErrors] = useState<{
    name?: string;
    phone?: string;
  }>({});

  const loadPosData = useCallback(async () => {
    setLoading(true);
    try {
      const [sess, prods, custs] = await Promise.all([
        apiFetch<CashSession | null>('/pos/sessions/current'),
        apiFetch<Product[]>('/products'),
        apiFetch<Customer[]>('/customers'),
      ]);
      setSession(sess);
      setProducts(prods);
      setCustomers(custs);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load POS counter.',
      });
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadPosData();
  }, [loadPosData]);

  // Computed live GST breakdown (authoritative recalculation happens on server too)
  const totals = useMemo(() => {
    let subtotal = 0;
    let taxTotal = 0;
    let discountTotal = 0;
    let grandTotal = 0;

    for (const line of cart) {
      const gross = round2(line.product.sellingPrice * line.quantity);
      const disc = round2(Math.min(Math.max(line.discount, 0), gross));
      const lineTotal = round2(gross - disc);
      const taxable = round2(lineTotal / (1 + line.product.gstRate / 100));
      const tax = round2(lineTotal - taxable);
      subtotal = round2(subtotal + taxable);
      taxTotal = round2(taxTotal + tax);
      discountTotal = round2(discountTotal + disc);
      grandTotal = round2(grandTotal + lineTotal);
    }
    const cgst = round2(taxTotal / 2);
    const sgst = round2(taxTotal - cgst);
    return { subtotal, cgst, sgst, taxTotal, discountTotal, grandTotal };
  }, [cart]);

  // Auto-sync first payment amount when single payment row & cart changes
  useEffect(() => {
    if (paymentEntries.length === 1) {
      setPaymentEntries((prev) => [
        {
          ...prev[0],
          amount: totals.grandTotal > 0 ? totals.grandTotal.toFixed(2) : '',
        },
      ]);
    }
  }, [totals.grandTotal, paymentEntries.length]);

  const addProductToCart = (prod: Product) => {
    setStatusMsg(null);
    if (prod.quantityOnHand <= 0) {
      setStatusMsg({
        type: 'error',
        text: `${prod.name} is currently out of stock.`,
      });
      return;
    }

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === prod.id);
      if (idx >= 0) {
        const nextQty = prev[idx].quantity + 1;
        if (nextQty > prod.quantityOnHand) {
          setStatusMsg({
            type: 'error',
            text: `Only ${prod.quantityOnHand} ${prod.unit} of ${prod.name} available.`,
          });
          return prev;
        }
        return prev.map((item, i) =>
          i === idx ? { ...item, quantity: nextQty } : item
        );
      }
      return [...prev, { product: prod, quantity: 1, discount: 0 }];
    });
  };

  const handleBarcodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = barcodeInput.trim();
    if (!code) {
      setBarcodeError('Please scan or enter a barcode.');
      return;
    }
    setBarcodeError('');
    setStatusMsg(null);

    try {
      const prod = await apiFetch<Product>(
        `/products/barcode/${encodeURIComponent(code)}`
      );
      addProductToCart(prod);
      setBarcodeInput('');
      barcodeRef.current?.focus();
    } catch (err) {
      setBarcodeError(
        err instanceof Error ? err.message : 'Barcode not found in catalog.'
      );
    }
  };

  const handleOpenSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const errs: { registerName?: string; openingCash?: string } = {};
    if (registerName.trim().length < 2) {
      errs.registerName = 'Register name is required (min 2 characters).';
    }
    if (
      openingCash.trim() === '' ||
      Number.isNaN(Number(openingCash)) ||
      Number(openingCash) < 0
    ) {
      errs.openingCash = 'Enter a valid opening cash amount (₹0 or more).';
    }
    if (Object.keys(errs).length > 0) {
      setOpenErrors(errs);
      return;
    }
    setOpenErrors({});

    try {
      const opened = await apiFetch<CashSession>('/pos/sessions/open', {
        method: 'POST',
        body: JSON.stringify({
          registerName: registerName.trim(),
          openingCash: Number(openingCash),
        }),
      });
      setSession(opened);
      setClosedSummary(null);
      setTimeout(() => barcodeRef.current?.focus(), 100);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to open session.',
      });
    }
  };

  const handleCloseSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      countedCash.trim() === '' ||
      Number.isNaN(Number(countedCash)) ||
      Number(countedCash) < 0
    ) {
      setCloseError('Enter a valid counted cash amount (₹0 or more).');
      return;
    }
    setCloseError('');
    try {
      const closed = await apiFetch<CashSession>('/pos/sessions/close', {
        method: 'POST',
        body: JSON.stringify({ closingCash: Number(countedCash) }),
      });
      setClosedSummary(closed);
      setSession(null);
      setCloseModalOpen(false);
      setCountedCash('');
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to close session.',
      });
    }
  };

  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: { name?: string; phone?: string } = {};
    if (newCustName.trim().length < 2) {
      errs.name = 'Customer name is required (min 2 characters).';
    }
    if (newCustPhone.trim().length < 7) {
      errs.phone = 'Enter a valid phone number (min 7 digits).';
    }
    if (Object.keys(errs).length > 0) {
      setCustErrors(errs);
      return;
    }
    setCustErrors({});

    try {
      const created = await apiFetch<Customer>('/customers', {
        method: 'POST',
        body: JSON.stringify({
          name: newCustName.trim(),
          phone: newCustPhone.trim(),
        }),
      });
      setCustomers((prev) => [created, ...prev]);
      setSelectedCustomerId(String(created.id));
      setNewCustName('');
      setNewCustPhone('');
      setShowQuickCustomer(false);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to add customer.',
      });
    }
  };

  const totalTendered = round2(
    paymentEntries.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
  );
  const changeDue = round2(Math.max(0, totalTendered - totals.grandTotal));
  const balanceShort = round2(Math.max(0, totals.grandTotal - totalTendered));

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    setCheckingOut(true);
    setStatusMsg(null);
    try {
      const sale = await apiFetch<SaleDetail>('/sales/checkout', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey,
          customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
          items: cart.map((c) => ({
            productId: c.product.id,
            quantity: c.quantity,
            discount: c.discount,
          })),
          payments: paymentEntries
            .filter((p) => Number(p.amount) > 0)
            .map((p) => ({
              method: p.method,
              amount: Number(p.amount),
              transactionReference: p.transactionReference,
            })),
        }),
      });

      setReceiptSale(sale);
      setCart([]);
      setMobilePane('catalog');
      setSelectedCustomerId('');
      setPaymentEntries([
        { id: 'p-1', method: 'CASH', amount: '', transactionReference: '' },
      ]);
      setIdempotencyKey(createIdempotencyKey());
      await loadPosData();
      onSaleCompleted();
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Checkout failed.',
      });
    } finally {
      setCheckingOut(false);
    }
  };

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
    );
  }, [products, catalogSearch]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="h-[520px] animate-pulse rounded-[18px] bg-slate-100 lg:col-span-7" />
        <div className="h-[520px] animate-pulse rounded-[18px] bg-slate-100 lg:col-span-5" />
      </div>
    );
  }

  // Register Closed Gate
  if (!session) {
    return (
      <div className="mx-auto max-w-[560px] py-3 sm:py-8">
        {closedSummary && (
          <div className="mb-4 rounded-[18px] border border-emerald-200 bg-emerald-50 p-4 text-[12.5px] text-emerald-900 sm:mb-5">
            <p className="font-semibold">
              Register Closed & Reconciled ({closedSummary.registerName})
            </p>
            <div className="mt-2.5 grid grid-cols-1 gap-2.5 tabular-nums sm:grid-cols-3">
              <div className="flex items-center justify-between sm:block">
                <p className="text-[11px] text-emerald-700">Expected Cash</p>
                <p className="font-bold">
                  {formatINR(closedSummary.expectedCash || 0)}
                </p>
              </div>
              <div className="flex items-center justify-between sm:block">
                <p className="text-[11px] text-emerald-700">Counted Cash</p>
                <p className="font-bold">
                  {formatINR(closedSummary.closingCash || 0)}
                </p>
              </div>
              <div className="flex items-center justify-between sm:block">
                <p className="text-[11px] text-emerald-700">Variance</p>
                <p className="font-bold">
                  {formatINR(closedSummary.variance || 0)}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="rounded-[20px] border border-slate-200/80 bg-[#FAFBFD] p-5 sm:rounded-[24px] sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#4E6EF2] text-white">
              <Wallet className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-[17px] font-semibold text-[#1D1F28]">
                Open Cashier Register Session
              </h2>
              <p className="text-[12.5px] text-slate-500">
                Record opening cash float to enable POS barcode billing and till tracking.
              </p>
            </div>
          </div>

          {statusMsg && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] text-rose-700">
              {statusMsg.text}
            </div>
          )}

          <form onSubmit={handleOpenSession} noValidate className="mt-6 space-y-4">
            <TextInput
              label="Register / Counter Name"
              type="text"
              value={registerName}
              onChange={(e) => {
                setRegisterName(e.target.value);
                if (openErrors.registerName) {
                  setOpenErrors((prev) => ({ ...prev, registerName: undefined }));
                }
              }}
              error={openErrors.registerName}
              required
            />

            <TextInput
              label="Opening Cash Float (₹)"
              type="number"
              step="0.01"
              min="0"
              value={openingCash}
              onChange={(e) => {
                setOpeningCash(e.target.value);
                if (openErrors.openingCash) {
                  setOpenErrors((prev) => ({ ...prev, openingCash: undefined }));
                }
              }}
              error={openErrors.openingCash}
              required
              className="tabular-nums"
            />

            <button
              type="submit"
              className="w-full rounded-full bg-[#18181B] py-3 text-[13px] font-medium text-white shadow-sm hover:bg-[#27272A] transition-colors"
            >
              Open Counter & Start Billing
            </button>
          </form>
        </div>
      </div>
    );
  }

  const totalCartItems = cart.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <div className="flex flex-col gap-3.5 sm:gap-4">
      {/* Active Register Session Ribbon */}
      <div className="flex flex-col gap-2.5 rounded-[16px] border border-[#9AE6FA] bg-gradient-to-r from-[#F0FCFF] via-[#E5F9FF] to-[#EEF3FF] px-3.5 py-3 text-[12px] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-4 sm:text-[12.5px]">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 tabular-nums sm:gap-4">
          <span className="font-semibold text-[#1D1F28]">
            {session.registerName} · Open
          </span>
          <span className="text-slate-600">
            Bills: <strong className="text-slate-900">{session.salesCount}</strong>
          </span>
          <span className="text-slate-600">
            Cash:{' '}
            <strong className="text-slate-900">
              {formatINR(session.expectedCash)}
            </strong>
          </span>
          <span className="text-slate-600">
            UPI:{' '}
            <strong className="text-slate-900">
              {formatINR(session.upiReceived)}
            </strong>
          </span>
          <span className="text-slate-600">
            Card:{' '}
            <strong className="text-slate-900">
              {formatINR(session.cardReceived)}
            </strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            setCountedCash(session.expectedCash.toFixed(2));
            setCloseModalOpen(true);
          }}
          className="w-full rounded-full border border-slate-300 bg-white px-3.5 py-2 text-[12px] font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap sm:w-auto sm:py-1.5"
        >
          Close Register
        </button>
      </div>

      {/* Mobile & Tablet POS Mode Switcher (< xl) */}
      <div className="grid grid-cols-2 gap-1 rounded-full border border-slate-200/80 bg-[#F5F7FB] p-1 xl:hidden">
        <button
          type="button"
          onClick={() => setMobilePane('catalog')}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold transition-all whitespace-nowrap ${
            mobilePane === 'catalog'
              ? 'bg-[#4E6EF2] text-white shadow-[0_3px_10px_rgba(78,110,242,0.3)]'
              : 'text-[#525866]'
          }`}
        >
          <ScanBarcode className="h-3.5 w-3.5" />
          <span>Products</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('cart')}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold transition-all whitespace-nowrap tabular-nums ${
            mobilePane === 'cart'
              ? 'bg-[#4E6EF2] text-white shadow-[0_3px_10px_rgba(78,110,242,0.3)]'
              : 'text-[#525866]'
          }`}
        >
          <ShoppingCart className="h-3.5 w-3.5" />
          <span>
            Bill ({totalCartItems}){totals.grandTotal > 0 ? ` · ${formatINR(totals.grandTotal)}` : ''}
          </span>
        </button>
      </div>

      {statusMsg && (
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-[12.5px] font-medium sm:px-4 ${
            statusMsg.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          <span>{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            aria-label="Dismiss notice"
            className="shrink-0 p-1"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* POS Split Workspace: Left Scanner + Catalog | Right Cart + Split Checkout */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Barcode Scanner + Product Quick Grid */}
        <div
          className={`flex-col gap-3.5 sm:gap-4 xl:col-span-7 ${
            mobilePane === 'catalog' ? 'flex' : 'hidden xl:flex'
          }`}
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
            {/* USB Barcode Scanner Form */}
            <form onSubmit={handleBarcodeSubmit} noValidate>
              <TextInput
                ref={barcodeRef}
                type="text"
                value={barcodeInput}
                onChange={(e) => {
                  setBarcodeInput(e.target.value);
                  if (barcodeError) setBarcodeError('');
                }}
                error={barcodeError || undefined}
                placeholder="Scan barcode & press Enter"
                aria-label="Barcode scanner input"
                leftIcon={<ScanBarcode className="h-4 w-4 text-[#4E6EF2]" />}
                rightAdornment={
                  <button
                    type="submit"
                    className="rounded-full bg-[#4E6EF2] px-3 py-1.5 text-[11.5px] font-medium text-white hover:bg-indigo-600"
                  >
                    Add
                  </button>
                }
                className="h-11 rounded-full border-[#4E6EF2]/40 bg-[#F7F9FF] pr-20 focus:bg-white sm:h-10"
              />
            </form>

            {/* Quick Catalog Search */}
            <TextInput
              type="text"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Filter catalog by name, SKU, category"
              aria-label="Search products"
              leftIcon={<Search className="h-4 w-4 text-[#C4A035]" />}
              className="h-11 rounded-full sm:h-10"
            />
          </div>

          {/* Product Quick-Tap Grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 xl:max-h-[540px] xl:overflow-y-auto xl:pr-1">
            {filteredCatalog.map((prod) => {
              const outOfStock = prod.quantityOnHand <= 0;
              const lowStock = prod.quantityOnHand <= prod.reorderLevel;
              const inCartQty =
                cart.find((c) => c.product.id === prod.id)?.quantity ?? 0;

              return (
                <button
                  key={prod.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addProductToCart(prod)}
                  className={`flex flex-col justify-between rounded-[16px] border p-3 text-left transition-all duration-150 sm:p-3.5 ${
                    outOfStock
                      ? 'cursor-not-allowed border-slate-100 bg-slate-50 opacity-55'
                      : inCartQty > 0
                        ? 'border-[#4E6EF2] bg-[#F7F9FF] shadow-xs active:scale-[0.98]'
                        : 'border-slate-200/80 bg-white hover:border-[#4E6EF2]/50 hover:bg-[#FAFBFD] hover:shadow-xs active:scale-[0.98]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="truncate text-[10.5px] font-medium text-slate-400 tabular-nums sm:text-[11px]">
                        {prod.barcode}
                      </span>
                      <span className="shrink-0 text-[10px] font-semibold text-[#4E6EF2] tabular-nums sm:text-[10.5px]">
                        {inCartQty > 0 ? `In bill ×${inCartQty}` : `GST ${prod.gstRate}%`}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[12.5px] font-semibold leading-snug text-[#1D1F28] sm:text-[13px]">
                      {prod.name}
                    </p>
                    <p className="mt-0.5 truncate text-[10.5px] text-slate-500 sm:text-[11px]">
                      {prod.categoryName} · {prod.unit}
                    </p>
                  </div>

                  <div className="mt-2.5 flex items-end justify-between gap-1 border-t border-slate-100 pt-2 tabular-nums sm:mt-3 sm:pt-2.5">
                    <div>
                      <p className="text-[14px] font-bold text-[#1D1F28] sm:text-[15px]">
                        {formatINR(prod.sellingPrice)}
                      </p>
                      {prod.mrp > prod.sellingPrice && (
                        <p className="text-[10px] text-slate-400 line-through sm:text-[10.5px]">
                          MRP {formatINR(prod.mrp)}
                        </p>
                      )}
                    </div>
                    <span
                      className={`text-[10.5px] font-semibold sm:text-[11px] ${
                        outOfStock
                          ? 'text-rose-600'
                          : lowStock
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                      }`}
                    >
                      {outOfStock
                        ? 'Out'
                        : `${prod.quantityOnHand} left`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Mobile Sticky Proceed-to-Bill Bar when items are in cart */}
          {cart.length > 0 && (
            <div className="sticky bottom-0 z-10 -mx-1 pt-2 xl:hidden">
              <button
                type="button"
                onClick={() => setMobilePane('cart')}
                className="flex h-12 w-full items-center justify-between rounded-full bg-[#18181B] px-5 text-[13px] font-semibold text-white shadow-[0_10px_24px_rgba(24,24,27,0.22)] active:scale-[0.99]"
              >
                <span className="inline-flex items-center gap-2 tabular-nums">
                  <ShoppingCart className="h-4 w-4" />
                  {totalCartItems} item{totalCartItems === 1 ? '' : 's'} in bill
                </span>
                <span className="tabular-nums">
                  Pay {formatINR(totals.grandTotal)} →
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Right: Active Bill Cart & Split Tender Checkout */}
        <div
          className={`flex-col rounded-[20px] border border-slate-200/85 bg-[#FAFBFD] p-3.5 sm:p-4 xl:col-span-5 ${
            mobilePane === 'cart' ? 'flex' : 'hidden xl:flex'
          }`}
        >
          {/* Cart Header & Customer Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-[#4E6EF2]" />
              <h2 className="text-[14px] font-semibold text-[#1D1F28]">
                Current Bill ({cart.length})
              </h2>
            </div>

            <div className="flex w-full items-center gap-1.5 sm:w-auto">
              <SelectInput
                size="sm"
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                aria-label="Select customer"
                placeholder="Walk-in Customer"
                options={customers.map((c) => ({
                  value: String(c.id),
                  label: `${c.name} (${c.phone})`,
                }))}
                containerClassName="min-w-0 flex-1 sm:max-w-[175px]"
                className="h-9 rounded-full sm:h-8"
              />
              <button
                type="button"
                onClick={() => setShowQuickCustomer((v) => !v)}
                title="Add new customer"
                aria-label="Add new customer"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 sm:h-8 sm:w-8"
              >
                <UserPlus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {showQuickCustomer && (
            <form
              onSubmit={handleQuickCreateCustomer}
              noValidate
              className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-indigo-100 bg-white p-3 sm:grid-cols-12 sm:items-start"
            >
              <TextInput
                size="sm"
                label="Customer Name"
                type="text"
                required
                value={newCustName}
                onChange={(e) => {
                  setNewCustName(e.target.value);
                  if (custErrors.name) {
                    setCustErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
                error={custErrors.name}
                placeholder="Full name"
                containerClassName="sm:col-span-5"
              />
              <TextInput
                size="sm"
                label="Phone"
                type="text"
                required
                value={newCustPhone}
                onChange={(e) => {
                  setNewCustPhone(e.target.value);
                  if (custErrors.phone) {
                    setCustErrors((prev) => ({ ...prev, phone: undefined }));
                  }
                }}
                error={custErrors.phone}
                placeholder="Phone number"
                containerClassName="sm:col-span-5"
              />
              <div className="sm:col-span-2 sm:pt-[22px]">
                <button
                  type="submit"
                  className="h-9 w-full rounded-xl bg-[#4E6EF2] px-3 text-[12px] font-medium text-white hover:bg-indigo-600"
                >
                  Save
                </button>
              </div>
            </form>
          )}

          {/* Cart Items */}
          <div className="my-3 flex flex-col gap-2 pr-0.5 xl:max-h-[240px] xl:overflow-y-auto">
            {cart.length === 0 ? (
              <div className="py-10 text-center text-[12.5px] text-slate-400">
                <p>Scan a barcode or tap products to add items.</p>
                <button
                  type="button"
                  onClick={() => setMobilePane('catalog')}
                  className="mt-3 rounded-full bg-[#EEF3FF] px-4 py-2 text-[12px] font-semibold text-[#4E6EF2] xl:hidden"
                >
                  Browse Products
                </button>
              </div>
            ) : (
              cart.map((line) => {
                const lineNet = round2(
                  line.product.sellingPrice * line.quantity - line.discount
                );
                return (
                  <div
                    key={line.product.id}
                    className="rounded-xl border border-slate-200/75 bg-white p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-semibold text-slate-800">
                          {line.product.name}
                        </p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          {formatINR(line.product.sellingPrice)} × {line.quantity}{' '}
                          · GST {line.product.gstRate}%
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev.filter((c) => c.product.id !== line.product.id)
                          )
                        }
                        aria-label="Remove item"
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev
                                .map((c) =>
                                  c.product.id === line.product.id
                                    ? { ...c, quantity: c.quantity - 1 }
                                    : c
                                )
                                .filter((c) => c.quantity > 0)
                            )
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 sm:h-7 sm:w-7"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-7 text-center text-[12.5px] font-semibold tabular-nums">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => addProductToCart(line.product)}
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 sm:h-7 sm:w-7"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        {canPriceOverride && (
                          <div className="flex items-center gap-1 text-[11px] text-slate-500">
                            <span>Disc ₹</span>
                            <TextInput
                              size="sm"
                              type="number"
                              min="0"
                              step="1"
                              aria-label={`Discount for ${line.product.name}`}
                              value={line.discount || ''}
                              onChange={(e) => {
                                const val = Math.max(
                                  0,
                                  Number(e.target.value) || 0
                                );
                                setCart((prev) =>
                                  prev.map((c) =>
                                    c.product.id === line.product.id
                                      ? { ...c, discount: val }
                                      : c
                                  )
                                );
                              }}
                              containerClassName="w-16"
                              className="h-7 px-2 text-right text-[11.5px] tabular-nums"
                            />
                          </div>
                        )}
                        <span className="min-w-[68px] text-right text-[13px] font-bold text-slate-900 tabular-nums">
                          {formatINR(lineNet)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* GST Summary Box */}
          <div className="space-y-1.5 rounded-2xl border border-slate-200/75 bg-white p-3.5 text-[12px] tabular-nums">
            <div className="flex justify-between text-slate-500">
              <span>Taxable Subtotal</span>
              <span>{formatINR(totals.subtotal)}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>CGST + SGST</span>
              <span>
                {formatINR(totals.cgst)} + {formatINR(totals.sgst)}
              </span>
            </div>
            {totals.discountTotal > 0 && (
              <div className="flex justify-between text-emerald-600">
                <span>Discount Applied</span>
                <span>-{formatINR(totals.discountTotal)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-100 pt-2 text-[15.5px] font-bold text-[#1D1F28]">
              <span>Grand Total</span>
              <span>{formatINR(totals.grandTotal)}</span>
            </div>
          </div>

          {/* Split Tender Payment Section */}
          <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-700">
                <CreditCard className="h-3.5 w-3.5 text-[#4E6EF2]" />
                Payment Tender (Cash / UPI / Card)
              </span>
              {paymentEntries.length < 3 && (
                <button
                  type="button"
                  onClick={() =>
                    setPaymentEntries((prev) => [
                      ...prev,
                      {
                        id: `p-${Date.now()}`,
                        method: prev[0]?.method === 'UPI' ? 'CASH' : 'UPI',
                        amount: balanceShort > 0 ? balanceShort.toFixed(2) : '',
                        transactionReference: '',
                      },
                    ])
                  }
                  className="text-[11.5px] font-medium text-[#4E6EF2] hover:text-indigo-700"
                >
                  + Split Payment
                </button>
              )}
            </div>

            {paymentEntries.map((entry, idx) => (
              <div
                key={entry.id}
                className="grid grid-cols-12 items-center gap-2 sm:flex"
              >
                <SelectInput
                  size="sm"
                  aria-label="Payment method"
                  value={entry.method}
                  onChange={(e) =>
                    setPaymentEntries((prev) =>
                      prev.map((p, i) =>
                        i === idx
                          ? {
                              ...p,
                              method: e.target.value as 'CASH' | 'UPI' | 'CARD',
                            }
                          : p
                      )
                    )
                  }
                  options={PAYMENT_METHOD_OPTIONS}
                  containerClassName="col-span-5 sm:w-[96px] sm:shrink-0"
                  className="font-medium"
                />
                <TextInput
                  size="sm"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Amount ₹"
                  value={entry.amount}
                  onChange={(e) =>
                    setPaymentEntries((prev) =>
                      prev.map((p, i) =>
                        i === idx ? { ...p, amount: e.target.value } : p
                      )
                    )
                  }
                  containerClassName={
                    paymentEntries.length > 1
                      ? 'col-span-6 sm:w-28 sm:shrink-0'
                      : 'col-span-7 sm:w-28 sm:shrink-0'
                  }
                  className="tabular-nums"
                />
                {paymentEntries.length > 1 && (
                  <button
                    type="button"
                    aria-label="Remove payment split"
                    onClick={() =>
                      setPaymentEntries((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 flex h-9 items-center justify-center text-slate-400 hover:text-rose-600 sm:order-last"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
                {entry.method !== 'CASH' && (
                  <TextInput
                    size="sm"
                    type="text"
                    placeholder="UTR / Ref #"
                    value={entry.transactionReference}
                    onChange={(e) =>
                      setPaymentEntries((prev) =>
                        prev.map((p, i) =>
                          i === idx
                            ? { ...p, transactionReference: e.target.value }
                            : p
                        )
                      )
                    }
                    containerClassName="col-span-12 min-w-0 sm:flex-1"
                  />
                )}
              </div>
            ))}

            {totals.grandTotal > 0 && (
              <div className="flex flex-wrap justify-between gap-2 px-1 text-[11.5px] tabular-nums">
                {balanceShort > 0 ? (
                  <span className="font-medium text-rose-600">
                    Remaining Due: {formatINR(balanceShort)}
                  </span>
                ) : (
                  <span className="font-medium text-emerald-700">
                    Change to Return: {formatINR(changeDue)}
                  </span>
                )}
                <span className="text-slate-400">
                  Tendered: {formatINR(totalTendered)}
                </span>
              </div>
            )}
          </div>

          {/* Complete Sale CTA */}
          <button
            type="button"
            disabled={cart.length === 0 || balanceShort > 0.01 || checkingOut}
            onClick={handleCheckout}
            className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#18181B] text-[13.5px] font-semibold text-white shadow-sm transition-all hover:bg-[#27272A] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 sm:h-11 sm:text-[13px]"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {checkingOut
                ? 'Completing Sale...'
                : `Complete Sale · ${formatINR(totals.grandTotal)}`}
            </span>
          </button>
        </div>
      </div>

      {/* Close Register Modal */}
      {closeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setCloseModalOpen(false)}
        >
          <div
            className="max-h-[90dvh] w-full max-w-[420px] overflow-y-auto rounded-t-[24px] bg-white p-5 shadow-2xl sm:rounded-[24px] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-[16px] font-semibold text-[#1D1F28]">
              Close & Reconcile Register
            </h3>
            <p className="mt-1 text-[12.5px] text-slate-500">
              Count physical cash in the drawer to record shift variance.
            </p>

            <div className="mt-4 rounded-xl bg-slate-50 p-3.5 text-[12.5px] tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-500">Opening Float</span>
                <span className="font-medium">{formatINR(session.openingCash)}</span>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-slate-500">Cash Sales</span>
                <span className="font-medium">{formatINR(session.cashReceived)}</span>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-slate-500">Cash Refunds</span>
                <span className="font-medium text-rose-600">
                  -{formatINR(session.cashRefunds)}
                </span>
              </div>
              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 font-bold text-slate-900">
                <span>Expected Cash</span>
                <span>{formatINR(session.expectedCash)}</span>
              </div>
            </div>

            <form onSubmit={handleCloseSession} noValidate className="mt-4 space-y-4">
              <TextInput
                label="Actual Counted Cash (₹)"
                type="number"
                step="0.01"
                min="0"
                required
                value={countedCash}
                onChange={(e) => {
                  setCountedCash(e.target.value);
                  if (closeError) setCloseError('');
                }}
                error={closeError || undefined}
                className="tabular-nums"
              />

              <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setCloseModalOpen(false);
                    setCloseError('');
                  }}
                  className="min-h-[42px] rounded-full border border-slate-200 px-4 py-2 text-[12.5px] font-medium text-slate-600 sm:min-h-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-full bg-[#18181B] px-5 py-2 text-[12.5px] font-medium text-white sm:min-h-0"
                >
                  Confirm & Close
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Indian GST Tax Receipt Modal */}
      {receiptSale && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setReceiptSale(null)}
        >
          <div
            className="w-full max-w-[440px] rounded-t-[24px] bg-white p-5 shadow-2xl sm:rounded-[24px] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
                <span className="text-[14px] font-semibold">
                  Sale Completed · {receiptSale.invoiceNumber}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setReceiptSale(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 80mm Thermal-Style Indian GST Receipt */}
            <div className="mt-4 max-h-[60vh] overflow-y-auto rounded-2xl border border-dashed border-slate-300 bg-[#FCFDFE] p-4 font-mono text-[11.5px] text-slate-800">
              <div className="text-center">
                <p className="text-[14px] font-bold">{receiptSale.store.storeName}</p>
                <p className="text-[10.5px] text-slate-500">
                  {receiptSale.store.legalName}
                </p>
                <p className="text-[10.5px] text-slate-500">
                  {receiptSale.store.address}
                </p>
                <p className="mt-1 font-semibold">
                  GSTIN: {receiptSale.store.gstin}
                </p>
                <p className="text-[10.5px] text-slate-500">TAX INVOICE</p>
              </div>

              <div className="my-3 border-y border-dashed border-slate-300 py-2 text-[11px]">
                <div className="flex justify-between">
                  <span>Inv: {receiptSale.invoiceNumber}</span>
                  <span>
                    {new Date(receiptSale.createdAt).toLocaleDateString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Cashier: {receiptSale.cashierName}</span>
                  <span>
                    Cust: {receiptSale.customer?.name || 'Walk-in'}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                {receiptSale.items.map((item) => (
                  <div key={item.id} className="flex justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">
                        {item.descriptionSnapshot}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        HSN {item.hsnSnapshot} · {item.quantity} {item.unitSnapshot} ×{' '}
                        {formatINR(item.unitPrice)} (GST {item.taxRateSnapshot}%)
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {formatINR(item.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-3 space-y-1 border-t border-dashed border-slate-300 pt-2 tabular-nums">
                <div className="flex justify-between">
                  <span>Taxable Value</span>
                  <span>{formatINR(receiptSale.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>CGST</span>
                  <span>{formatINR(receiptSale.cgstTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>SGST</span>
                  <span>{formatINR(receiptSale.sgstTotal)}</span>
                </div>
                <div className="flex justify-between pt-1 text-[13px] font-bold">
                  <span>GRAND TOTAL</span>
                  <span>{formatINR(receiptSale.grandTotal)}</span>
                </div>
              </div>

              <div className="mt-2.5 border-t border-dashed border-slate-300 pt-2 text-[10.5px]">
                {receiptSale.payments.map((p) => (
                  <div key={p.id} className="flex justify-between">
                    <span>
                      Paid via {p.method}
                      {p.transactionReference ? ` (${p.transactionReference})` : ''}
                    </span>
                    <span>{formatINR(p.amount)}</span>
                  </div>
                ))}
              </div>

              <p className="mt-3 text-center text-[10px] text-slate-500">
                {receiptSale.store.receiptFooter}
              </p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-end">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full border border-slate-200 px-4 py-2 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50 sm:min-h-0"
              >
                <Printer className="h-4 w-4" />
                Print Receipt
              </button>
              <button
                type="button"
                onClick={() => setReceiptSale(null)}
                className="min-h-[42px] rounded-full bg-[#18181B] px-5 py-2 text-[12.5px] font-medium text-white sm:min-h-0"
              >
                New Bill
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
