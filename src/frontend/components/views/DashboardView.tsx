import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  CreditCard,
  IndianRupee,
  ReceiptText,
  ScanBarcode,
  Wallet,
} from 'lucide-react';
import {
  DashboardData,
  formatINR,
  NavSectionId,
} from '../../../shared/types/supermarket';
import { DataTable } from '../ui';

interface DashboardViewProps {
  data: DashboardData | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onNavigate: (section: NavSectionId) => void;
  onInspectSale: (saleId: number) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  data,
  loading,
  error,
  onRefresh,
  onNavigate,
  onInspectSale,
}) => {
  if (loading && !data) {
    return (
      <div className="space-y-4 sm:space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className={`h-[106px] animate-pulse rounded-[18px] bg-slate-100 sm:h-[118px] ${
                i === 4 ? 'col-span-2 md:col-span-1' : ''
              }`}
            />
          ))}
        </div>
        <div className="h-[300px] animate-pulse rounded-[16px] bg-slate-100" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-[18px] border border-rose-200 bg-rose-50 p-6 text-center">
        <p className="text-[14px] font-semibold text-rose-800">{error}</p>
        <button
          type="button"
          onClick={onRefresh}
          className="mt-3 rounded-full bg-[#18181B] px-4 py-2 text-[12px] font-medium text-white"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { kpis, paymentTotals, lowStockItems, expiringBatches, recentSales } =
    data;

  const cards = [
    {
      label: "Today's Sales",
      value: formatINR(kpis.todaySales),
      sub: `${kpis.todayTransactions} bills today`,
      gradient: 'bg-gradient-to-br from-[#F0FCFF] via-[#DDF8FF] to-[#C2F1FE]',
      border: 'border-[#9AE6FA]',
      iconBg: 'bg-[#22B8CF]/10 text-[#0E95AA]',
      Icon: IndianRupee,
      target: 'sales' as NavSectionId,
    },
    {
      label: 'Total Revenue',
      value: formatINR(kpis.totalSales),
      sub: `${kpis.totalTransactions} invoices`,
      gradient: 'bg-gradient-to-br from-[#F0FFF5] via-[#D6FCE2] to-[#B7F7CB]',
      border: 'border-[#8AE8AA]',
      iconBg: 'bg-[#22C55E]/10 text-[#1FA855]',
      Icon: ReceiptText,
      target: 'reports' as NavSectionId,
    },
    {
      label: 'Stock Value (Cost)',
      value: formatINR(kpis.inventoryValuation),
      sub: `${kpis.activeProducts} active SKUs`,
      gradient: 'bg-gradient-to-br from-[#FFFDF2] via-[#FFF3CC] to-[#FFE6A1]',
      border: 'border-[#F7D372]',
      iconBg: 'bg-[#EAB308]/12 text-[#C48B0E]',
      Icon: Wallet,
      target: 'inventory' as NavSectionId,
    },
    {
      label: 'Low Stock Alerts',
      value: String(kpis.lowStockCount).padStart(2, '0'),
      sub: 'Below reorder level',
      gradient: 'bg-gradient-to-br from-[#F9F4FF] via-[#E9DBFF] to-[#D6BCFF]',
      border: 'border-[#C19BFF]',
      iconBg: 'bg-[#8B5CF6]/12 text-[#7C3AED]',
      Icon: AlertTriangle,
      target: 'inventory' as NavSectionId,
    },
    {
      label: 'Expiring Batches',
      value: String(kpis.expiringCount).padStart(2, '0'),
      sub: 'Within 30 days',
      gradient: 'bg-gradient-to-br from-[#FFF4F5] via-[#FFDFE4] to-[#FFC3CC]',
      border: 'border-[#FAA2AF]',
      iconBg: 'bg-[#F43F5E]/10 text-[#E14362]',
      Icon: Clock,
      target: 'inventory' as NavSectionId,
    },
  ];

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {/* 5 Pastel Gradient KPI Cards (Exact signature Figma aesthetic) */}
      <section
        aria-label="Store overview metrics"
        className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-5"
      >
        {cards.map((card, idx) => {
          const { Icon } = card;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.target)}
              className={`group flex min-h-[106px] flex-col justify-between rounded-[18px] border p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(30,41,59,0.06)] active:scale-[0.98] sm:min-h-[118px] sm:p-4 ${
                idx === 4 ? 'col-span-2 md:col-span-1' : ''
              } ${card.gradient} ${card.border}`}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <span className="truncate text-[16.5px] font-bold tracking-[-0.02em] text-[#1D1F28] tabular-nums sm:text-[19px]">
                  {card.value}
                </span>
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl sm:h-9 sm:w-9 ${card.iconBg}`}
                >
                  <Icon className="h-4 w-4 sm:h-4.5 sm:w-4.5" strokeWidth={2} />
                </span>
              </div>
              <div className="mt-2.5 sm:mt-3">
                <p className="truncate text-[12px] font-semibold text-[#1E293B] sm:text-[12.5px]">
                  {card.label}
                </p>
                <p className="truncate text-[10.5px] text-[#475569] tabular-nums sm:text-[11px]">
                  {card.sub}
                </p>
              </div>
            </button>
          );
        })}
      </section>

      {/* Payment Mode Strip + Quick POS Launch */}
      <div className="flex flex-col gap-3 rounded-[16px] border border-slate-200/80 bg-[#F8FAFC] p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4 sm:py-3">
        <div className="flex flex-col gap-2 text-[12px] sm:flex-row sm:flex-wrap sm:items-center sm:gap-6 sm:text-[12.5px]">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-[#4E6EF2]" />
            <span className="font-semibold text-slate-700">Payment Totals:</span>
          </div>
          <div className="grid grid-cols-3 gap-2 tabular-nums sm:flex sm:items-center sm:gap-5">
            <span className="text-slate-600">
              <span className="block text-[10.5px] text-slate-400 sm:inline sm:text-[12.5px] sm:text-slate-600">Cash </span>
              <strong className="font-semibold text-slate-900">{formatINR(paymentTotals.CASH)}</strong>
            </span>
            <span className="hidden text-slate-300 sm:inline" aria-hidden="true">|</span>
            <span className="text-slate-600">
              <span className="block text-[10.5px] text-slate-400 sm:inline sm:text-[12.5px] sm:text-slate-600">UPI </span>
              <strong className="font-semibold text-slate-900">{formatINR(paymentTotals.UPI)}</strong>
            </span>
            <span className="hidden text-slate-300 sm:inline" aria-hidden="true">|</span>
            <span className="text-slate-600">
              <span className="block text-[10.5px] text-slate-400 sm:inline sm:text-[12.5px] sm:text-slate-600">Card </span>
              <strong className="font-semibold text-slate-900">{formatINR(paymentTotals.CARD)}</strong>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('pos')}
          className="inline-flex h-[42px] w-full items-center justify-center gap-2 rounded-full bg-[#18181B] px-4 text-[12.5px] font-medium text-white shadow-sm hover:bg-[#27272A] transition-colors whitespace-nowrap shrink-0 sm:h-[36px] sm:w-auto"
        >
          <ScanBarcode className="h-4 w-4" />
          <span>Open POS Counter</span>
        </button>
      </div>

      {/* Main Split: Recent Invoices + Low Stock / Expiry Alerts */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Recent Sales Invoices Table */}
        <div className="overflow-hidden rounded-[16px] border border-slate-200/80 bg-white xl:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 bg-[#F7F8FA] px-5 py-3.5">
            <h2 className="text-[13.5px] font-semibold text-[#1D1F28]">
              Recent POS Invoices
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#4E6EF2] hover:text-indigo-700"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {recentSales.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-[13.5px] font-semibold text-slate-700">
                No sales recorded yet
              </p>
              <p className="mt-1 text-[12px] text-slate-500">
                Open a register session in POS Billing to scan products and generate your first GST invoice.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('pos')}
                className="mt-4 rounded-full bg-[#4E6EF2] px-4 py-2 text-[12px] font-medium text-white hover:bg-indigo-600"
              >
                Start First Bill
              </button>
            </div>
          ) : (
            <DataTable
              columns={[
                {
                  key: 'invoice',
                  header: 'Invoice',
                  cellClassName: 'font-semibold text-[#4E6EF2] tabular-nums',
                  render: (s) => s.invoiceNumber,
                },
                {
                  key: 'time',
                  header: 'Time',
                  cellClassName: 'text-slate-500 tabular-nums',
                  render: (s) =>
                    new Date(s.createdAt).toLocaleString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                },
                {
                  key: 'gst',
                  header: 'GST',
                  align: 'right',
                  cellClassName: 'text-slate-600 tabular-nums',
                  render: (s) => formatINR(s.taxTotal),
                },
                {
                  key: 'total',
                  header: 'Total',
                  align: 'right',
                  cellClassName: 'font-semibold text-slate-900 tabular-nums',
                  render: (s) => formatINR(s.grandTotal),
                },
                {
                  key: 'status',
                  header: 'Status',
                  align: 'right',
                  render: (s) => (
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        s.status === 'COMPLETED'
                          ? 'bg-[#CDE89B] text-[#3F6212]'
                          : 'bg-[#FDE68A] text-[#7C5808]'
                      }`}
                    >
                      {s.status.replace('_', ' ')}
                    </span>
                  ),
                },
              ]}
              data={recentSales}
              rowKey={(s) => s.id}
              minWidthClassName="min-w-[520px]"
              containerClassName="rounded-none border-0"
              onRowClick={(s) => onInspectSale(s.id)}
            />
          )}
        </div>

        {/* Right Watchlists: Low Stock & Expiring Batches */}
        <div className="flex flex-col gap-5 xl:col-span-5">
          {/* Low Stock Watchlist */}
          <div className="overflow-hidden rounded-[16px] border border-slate-200/80 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 bg-[#F7F8FA] px-5 py-3">
              <h2 className="text-[13.5px] font-semibold text-[#1D1F28]">
                Low Stock Items
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('purchasing')}
                className="text-[12px] font-medium text-[#4E6EF2] hover:text-indigo-700"
              >
                Restock PO
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {lowStockItems.length === 0 ? (
                <p className="px-5 py-6 text-center text-[12px] text-slate-400">
                  No products below reorder level.
                </p>
              ) : (
                lowStockItems.slice(0, 4).map((item) => (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between gap-3 px-5 py-3 text-[12.5px]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {item.sku} · {item.category}
                      </p>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <span className="inline-flex rounded-full bg-[#FDECEC] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#D93848]">
                        {item.quantityOnHand} {item.unit}
                      </span>
                      <p className="mt-0.5 text-[10.5px] text-slate-400">
                        Min {item.reorderLevel}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Expiring Batches Watchlist */}
          <div className="overflow-hidden rounded-[16px] border border-slate-200/80 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 bg-[#F7F8FA] px-5 py-3">
              <h2 className="text-[13.5px] font-semibold text-[#1D1F28]">
                Batch Expiry Watch (30 Days)
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-[12px] font-medium text-[#4E6EF2] hover:text-indigo-700"
              >
                Manage
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {expiringBatches.length === 0 ? (
                <p className="px-5 py-6 text-center text-[12px] text-slate-400">
                  No batches expiring within 30 days.
                </p>
              ) : (
                expiringBatches.slice(0, 4).map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-3 px-5 py-3 text-[12.5px]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800">
                        {b.productName}
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        Batch {b.batchNumber} · Qty {b.quantityRemaining}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                        b.isExpired
                          ? 'bg-[#FBB5B1] text-[#8E2222]'
                          : 'bg-[#FEF3DE] text-[#B87212]'
                      }`}
                    >
                      {b.isExpired ? 'Expired ' : ''}
                      {b.expiryDate}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
