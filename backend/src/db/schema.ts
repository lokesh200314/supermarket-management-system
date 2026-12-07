import {
  boolean,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. Identity & RBAC
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('cashier'), // owner | admin | cashier | inventory_staff
  status: text('status').notNull().default('active'), // active | inactive
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 2. Catalog & Tax
export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').default(''),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  categoryId: integer('category_id')
    .references(() => categories.id)
    .notNull(),
  name: text('name').notNull(),
  sku: text('sku').notNull().unique(),
  barcode: text('barcode').notNull().unique(),
  brand: text('brand').notNull().default('Generic'),
  unit: text('unit').notNull().default('pcs'), // pcs | kg | g | ltr | ml | pack
  hsnCode: text('hsn_code').notNull().default('2106'),
  gstRate: numeric('gst_rate', { precision: 5, scale: 2 }).notNull().default('5.00'),
  costPrice: numeric('cost_price', { precision: 12, scale: 2 }).notNull(),
  sellingPrice: numeric('selling_price', { precision: 12, scale: 2 }).notNull(),
  mrp: numeric('mrp', { precision: 12, scale: 2 }).notNull(),
  status: text('status').notNull().default('active'), // active | inactive
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 3. Inventory, Batches & Auditable Stock Movements Ledger
export const inventory = pgTable('inventory', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull()
    .unique(),
  quantityOnHand: numeric('quantity_on_hand', { precision: 12, scale: 3 })
    .notNull()
    .default('0.000'),
  reorderLevel: numeric('reorder_level', { precision: 12, scale: 3 })
    .notNull()
    .default('10.000'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const stockBatches = pgTable('stock_batches', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  batchNumber: text('batch_number').notNull(),
  expiryDate: text('expiry_date').notNull(), // YYYY-MM-DD
  quantityRemaining: numeric('quantity_remaining', { precision: 12, scale: 3 })
    .notNull()
    .default('0.000'),
  costPrice: numeric('cost_price', { precision: 12, scale: 2 }).notNull().default('0.00'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const stockMovements = pgTable('stock_movements', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  movementType: text('movement_type').notNull(), // OPENING | PURCHASE_IN | SALE_OUT | RETURN_IN | ADJUSTMENT
  quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(), // signed delta
  referenceType: text('reference_type').notNull(), // SALE | PURCHASE | RETURN | ADJUSTMENT | OPENING
  referenceId: text('reference_id').notNull(),
  note: text('note').default(''),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 4. Suppliers & Purchasing
export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  email: text('email').default(''),
  address: text('address').default(''),
  gstin: text('gstin').default(''),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const purchaseOrders = pgTable('purchase_orders', {
  id: serial('id').primaryKey(),
  supplierId: integer('supplier_id')
    .references(() => suppliers.id)
    .notNull(),
  orderNumber: text('order_number').notNull().unique(),
  supplierInvoiceNo: text('supplier_invoice_no').default(''),
  status: text('status').notNull().default('ORDERED'), // ORDERED | RECEIVED
  totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  orderedAt: timestamp('ordered_at', { withTimezone: true }).defaultNow().notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }),
  createdBy: integer('created_by').references(() => users.id),
});

export const purchaseItems = pgTable('purchase_items', {
  id: serial('id').primaryKey(),
  purchaseOrderId: integer('purchase_order_id')
    .references(() => purchaseOrders.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  orderedQty: numeric('ordered_qty', { precision: 12, scale: 3 }).notNull(),
  receivedQty: numeric('received_qty', { precision: 12, scale: 3 }).notNull().default('0.000'),
  unitCost: numeric('unit_cost', { precision: 12, scale: 2 }).notNull(),
  batchNumber: text('batch_number').default(''),
  expiryDate: text('expiry_date').default(''),
});

// 5. POS Sessions, Customers, Sales, Payments & Returns
export const cashSessions = pgTable('cash_sessions', {
  id: serial('id').primaryKey(),
  registerName: text('register_name').notNull().default('Counter 01'),
  cashierId: integer('cashier_id')
    .references(() => users.id)
    .notNull(),
  openingCash: numeric('opening_cash', { precision: 12, scale: 2 }).notNull().default('0.00'),
  expectedCash: numeric('expected_cash', { precision: 12, scale: 2 }),
  closingCash: numeric('closing_cash', { precision: 12, scale: 2 }),
  variance: numeric('variance', { precision: 12, scale: 2 }),
  status: text('status').notNull().default('OPEN'), // OPEN | CLOSED
  openedAt: timestamp('opened_at', { withTimezone: true }).defaultNow().notNull(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
});

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone').notNull().unique(),
  email: text('email').default(''),
  gstin: text('gstin').default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const sales = pgTable('sales', {
  id: serial('id').primaryKey(),
  invoiceNumber: text('invoice_number').notNull().unique(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  customerId: integer('customer_id').references(() => customers.id),
  cashierId: integer('cashier_id')
    .references(() => users.id)
    .notNull(),
  cashSessionId: integer('cash_session_id')
    .references(() => cashSessions.id)
    .notNull(),
  subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull(),
  cgstTotal: numeric('cgst_total', { precision: 12, scale: 2 }).notNull(),
  sgstTotal: numeric('sgst_total', { precision: 12, scale: 2 }).notNull(),
  taxTotal: numeric('tax_total', { precision: 12, scale: 2 }).notNull(),
  discountTotal: numeric('discount_total', { precision: 12, scale: 2 }).notNull().default('0.00'),
  grandTotal: numeric('grand_total', { precision: 12, scale: 2 }).notNull(),
  status: text('status').notNull().default('COMPLETED'), // COMPLETED | PARTIAL_RETURN | RETURNED
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const saleItems = pgTable('sale_items', {
  id: serial('id').primaryKey(),
  saleId: integer('sale_id')
    .references(() => sales.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  descriptionSnapshot: text('description_snapshot').notNull(),
  hsnSnapshot: text('hsn_snapshot').notNull().default('2106'),
  unitSnapshot: text('unit_snapshot').notNull().default('pcs'),
  quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
  unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
  discount: numeric('discount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  taxRateSnapshot: numeric('tax_rate_snapshot', { precision: 5, scale: 2 }).notNull(),
  taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }).notNull(),
  lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  saleId: integer('sale_id')
    .references(() => sales.id)
    .notNull(),
  method: text('method').notNull(), // CASH | UPI | CARD
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  status: text('status').notNull().default('PAID'), // PAID | PENDING | FAILED
  transactionReference: text('transaction_reference').default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const returns = pgTable('returns', {
  id: serial('id').primaryKey(),
  saleId: integer('sale_id')
    .references(() => sales.id)
    .notNull(),
  returnNumber: text('return_number').notNull().unique(),
  reason: text('reason').notNull(),
  totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
  refundMethod: text('refund_method').notNull().default('CASH'), // CASH | UPI | CARD | CREDIT_NOTE
  restock: boolean('restock').notNull().default(true),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const returnItems = pgTable('return_items', {
  id: serial('id').primaryKey(),
  returnId: integer('return_id')
    .references(() => returns.id)
    .notNull(),
  saleItemId: integer('sale_item_id')
    .references(() => saleItems.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
  refundAmount: numeric('refund_amount', { precision: 12, scale: 2 }).notNull(),
  restock: boolean('restock').notNull().default(true),
});

// 6. Expenses, Store Settings & Audit Logs
export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  category: text('category').notNull(), // Utilities | Rent | Staff Welfare | Maintenance | Packaging | Misc
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  description: text('description').notNull(),
  referenceNo: text('reference_no').default(''),
  expenseDate: text('expense_date').notNull(), // YYYY-MM-DD
  createdBy: integer('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const storeSettings = pgTable('store_settings', {
  id: serial('id').primaryKey(),
  storeName: text('store_name').notNull().default('E.T.H.A.N Fresh Mart'),
  legalName: text('legal_name').notNull().default('Ethan Retail Private Limited'),
  address: text('address').notNull().default('42 Anna Salai, T. Nagar, Chennai, Tamil Nadu 600017'),
  stateName: text('state_name').notNull().default('Tamil Nadu'),
  phone: text('phone').notNull().default('+91 44 2815 4490'),
  gstin: text('gstin').notNull().default('33AABCE1234F1Z5'),
  invoicePrefix: text('invoice_prefix').notNull().default('INV-26'),
  receiptFooter: text('receipt_footer').notNull().default('Thank you for shopping with us! Goods once sold can be returned within 7 days with original receipt.'),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  blockExpiredSale: boolean('block_expired_sale').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  details: text('details').default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
