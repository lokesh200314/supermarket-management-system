export type RoleKey = 'owner' | 'admin' | 'cashier' | 'inventory_staff';

export type NavSectionId =
  | 'dashboard'
  | 'pos'
  | 'products'
  | 'inventory'
  | 'purchasing'
  | 'sales'
  | 'reports'
  | 'ai';

export interface AuthUser {
  id: number;
  uid: string;
  name: string;
  email: string;
  role: RoleKey;
  status: string;
  permissions: string[];
}

export interface StoreSettings {
  id: number;
  storeName: string;
  legalName: string;
  address: string;
  stateName: string;
  phone: string;
  gstin: string;
  invoicePrefix: string;
  receiptFooter: string;
  timezone: string;
  blockExpiredSale: boolean;
}

export interface Category {
  id: number;
  name: string;
  description: string;
  status: string;
}

export interface Product {
  id: number;
  categoryId: number;
  categoryName: string;
  name: string;
  sku: string;
  barcode: string;
  brand: string;
  unit: string;
  hsnCode: string;
  gstRate: number;
  costPrice: number;
  sellingPrice: number;
  mrp: number;
  status: string;
  quantityOnHand: number;
  reorderLevel: number;
  earliestExpiry: string | null;
  hasExpiredStock: boolean;
}

export interface CashSession {
  id: number;
  registerName: string;
  cashierId: number;
  openingCash: number;
  expectedCash: number;
  closingCash?: number | null;
  variance?: number | null;
  status: 'OPEN' | 'CLOSED';
  openedAt: string;
  salesCount: number;
  cashReceived: number;
  upiReceived: number;
  cardReceived: number;
  cashRefunds: number;
}

export interface Customer {
  id: number;
  name: string;
  phone: string;
  email: string;
  gstin: string;
}

export interface SaleSummary {
  id: number;
  invoiceNumber: string;
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  taxTotal: number;
  discountTotal: number;
  grandTotal: number;
  status: string;
  createdAt: string;
  cashierName: string;
  customerName: string;
  itemCount: number;
  paymentMethods: string;
}

export interface SaleDetail {
  id: number;
  invoiceNumber: string;
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  taxTotal: number;
  discountTotal: number;
  grandTotal: number;
  status: string;
  createdAt: string;
  cashierName: string;
  customer: Customer | null;
  items: {
    id: number;
    productId: number;
    descriptionSnapshot: string;
    hsnSnapshot: string;
    unitSnapshot: string;
    quantity: number;
    unitPrice: number;
    discount: number;
    taxRateSnapshot: number;
    taxAmount: number;
    lineTotal: number;
  }[];
  payments: {
    id: number;
    method: string;
    amount: number;
    status: string;
    transactionReference: string;
  }[];
  returns: {
    id: number;
    returnNumber: string;
    reason: string;
    totalAmount: number;
    refundMethod: string;
    createdAt: string;
  }[];
  store: StoreSettings;
}

export interface DashboardData {
  kpis: {
    todaySales: number;
    totalSales: number;
    todayTransactions: number;
    totalTransactions: number;
    lowStockCount: number;
    expiringCount: number;
    totalTax: number;
    totalRefunds: number;
    totalExpenses: number;
    inventoryValuation: number;
    activeProducts: number;
  };
  paymentTotals: {
    CASH: number;
    UPI: number;
    CARD: number;
  };
  lowStockItems: {
    productId: number;
    name: string;
    sku: string;
    barcode: string;
    category: string;
    unit: string;
    quantityOnHand: number;
    reorderLevel: number;
  }[];
  expiringBatches: {
    id: number;
    productId: number;
    productName: string;
    sku: string;
    batchNumber: string;
    expiryDate: string;
    quantityRemaining: number;
    isExpired: boolean;
  }[];
  recentSales: {
    id: number;
    invoiceNumber: string;
    grandTotal: number;
    taxTotal: number;
    status: string;
    createdAt: string;
  }[];
}

export interface InventoryData {
  balances: {
    productId: number;
    name: string;
    sku: string;
    barcode: string;
    category: string;
    unit: string;
    status: string;
    costPrice: number;
    sellingPrice: number;
    quantityOnHand: number;
    reorderLevel: number;
    isLowStock: boolean;
    updatedAt: string;
  }[];
  batches: {
    id: number;
    productId: number;
    productName: string;
    sku: string;
    batchNumber: string;
    expiryDate: string;
    quantityRemaining: number;
    costPrice: number;
  }[];
  movements: {
    id: number;
    productId: number;
    productName: string;
    sku: string;
    movementType: string;
    quantity: number;
    referenceType: string;
    referenceId: string;
    note: string;
    actorName: string;
    createdAt: string;
  }[];
}

export interface Supplier {
  id: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  status: string;
}

export interface PurchaseOrder {
  id: number;
  supplierId: number;
  supplierName: string;
  orderNumber: string;
  supplierInvoiceNo: string;
  status: 'ORDERED' | 'RECEIVED';
  totalAmount: number;
  orderedAt: string;
  receivedAt: string | null;
  items: {
    id: number;
    productId: number;
    productName: string;
    sku: string;
    orderedQty: number;
    receivedQty: number;
    unitCost: number;
    batchNumber: string;
    expiryDate: string;
  }[];
}

export interface ExpenseRecord {
  id: number;
  category: string;
  amount: number;
  description: string;
  referenceNo: string;
  expenseDate: string;
  createdByName: string;
}

export interface FinancialReport {
  grossSales: number;
  taxableSales: number;
  totalGstCollected: number;
  cgstCollected: number;
  sgstCollected: number;
  totalReturns: number;
  totalPurchases: number;
  totalExpenses: number;
  estimatedCogs: number;
  estimatedGrossMargin: number;
  marginPercent: number;
  netOperatingProfit: number;
  inventoryCostValue: number;
  inventoryRetailValue: number;
  paymentBreakdown: { method: string; count: number; total: number }[];
  expensesByCategory: { category: string; total: number }[];
}

export interface StaffUserRecord {
  id: number;
  uid: string;
  name: string;
  email: string;
  role: RoleKey;
  status: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: number;
  action: string;
  entity: string;
  entityId: string;
  details: string;
  actorName: string;
  createdAt: string;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
