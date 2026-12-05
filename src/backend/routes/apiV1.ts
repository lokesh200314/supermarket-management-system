import { Response, Router } from 'express';
import { z } from 'zod';
import {
  AuthRequest,
  requireAuth,
  requirePermission,
} from '../middleware/auth.ts';
import { hasPermission } from '../rbac/permissions.ts';
import {
  checkoutSale,
  closeCashSession,
  createCategory,
  createCustomer,
  createExpense,
  createProduct,
  createPurchaseOrder,
  createSaleReturn,
  createStaffUser,
  createStockAdjustment,
  createSupplier,
  deactivateProduct,
  findProductByBarcode,
  getCurrentCashSession,
  getDashboardOverview,
  getFinancialReport,
  getInventoryOverview,
  getSaleWithDetails,
  getStoreSettings,
  listAuditLogs,
  listCategories,
  listCustomers,
  listExpenses,
  listExpiringBatches,
  listProducts,
  listSalesHistory,
  listSuppliersAndPurchases,
  listUsers,
  openCashSession,
  receivePurchaseOrder,
  ServiceError,
  updateProduct,
  updateStaffUser,
  updateStoreSettings,
} from '../services/supermarketService.ts';

export const apiV1Router = Router();

function sendError(res: Response, error: unknown) {
  if (error instanceof z.ZodError) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed.',
      errors: error.issues.map((i) => ({
        field: i.path.join('.'),
        message: i.message,
      })),
    });
  }
  if (error instanceof ServiceError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
      ...(error.errors ? { errors: error.errors } : {}),
    });
  }
  console.error('Unhandled API error:', error);
  return res.status(500).json({
    success: false,
    message: 'An unexpected server error occurred.',
  });
}

// All /api/v1 endpoints require verified Firebase Auth Bearer token
apiV1Router.use(requireAuth);

// 1. Auth & Current Profile
apiV1Router.get('/auth/me', async (req: AuthRequest, res) => {
  try {
    const store = await getStoreSettings();
    res.json({
      success: true,
      message: 'Authenticated session loaded.',
      data: {
        user: req.dbUser,
        store,
      },
    });
  } catch (error) {
    sendError(res, error);
  }
});

// 2. Dashboard
apiV1Router.get(
  '/dashboard',
  requirePermission('dashboard:view'),
  async (_req, res) => {
    try {
      const data = await getDashboardOverview();
      res.json({ success: true, message: 'Dashboard loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

// 3. Categories & Products
apiV1Router.get(
  '/categories',
  requirePermission('products:view'),
  async (_req, res) => {
    try {
      const data = await listCategories();
      res.json({ success: true, message: 'Categories loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const createCategorySchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(240).optional().default(''),
});

apiV1Router.post(
  '/categories',
  requirePermission('products:manage'),
  async (req, res) => {
    try {
      const body = createCategorySchema.parse(req.body);
      const data = await createCategory(body.name, body.description);
      res.status(201).json({
        success: true,
        message: 'Category created successfully.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

apiV1Router.get(
  '/products',
  requirePermission('products:view'),
  async (req, res) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      const includeInactive = req.query.includeInactive === 'true';
      const data = await listProducts(search, includeInactive);
      res.json({ success: true, message: 'Products loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

apiV1Router.get(
  '/products/barcode/:code',
  requirePermission('products:view'),
  async (req, res) => {
    try {
      const data = await findProductByBarcode(String(req.params.code || ''));
      res.json({ success: true, message: 'Product found.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const createProductSchema = z.object({
  categoryId: z.coerce.number().int().positive(),
  name: z.string().min(2).max(160),
  sku: z.string().min(2).max(40),
  barcode: z.string().min(4).max(40),
  brand: z.string().max(80).optional().default('Generic'),
  unit: z.enum(['pcs', 'kg', 'g', 'ltr', 'ml', 'pack', 'box']).default('pcs'),
  hsnCode: z.string().min(2).max(16).default('2106'),
  gstRate: z.coerce.number().min(0).max(28),
  costPrice: z.coerce.number().positive(),
  sellingPrice: z.coerce.number().positive(),
  mrp: z.coerce.number().positive(),
  openingStock: z.coerce.number().min(0).default(0),
  reorderLevel: z.coerce.number().min(0).default(10),
  batchNumber: z.string().max(40).optional(),
  expiryDate: z.string().max(20).optional(),
});

apiV1Router.post(
  '/products',
  requirePermission('products:manage'),
  async (req: AuthRequest, res) => {
    try {
      const body = createProductSchema.parse(req.body);
      const data = await createProduct(req.dbUser!.id, body);
      res.status(201).json({
        success: true,
        message: 'Product created successfully.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const updateProductSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  brand: z.string().max(80).optional(),
  unit: z.enum(['pcs', 'kg', 'g', 'ltr', 'ml', 'pack', 'box']).optional(),
  hsnCode: z.string().min(2).max(16).optional(),
  gstRate: z.coerce.number().min(0).max(28).optional(),
  costPrice: z.coerce.number().positive().optional(),
  sellingPrice: z.coerce.number().positive().optional(),
  mrp: z.coerce.number().positive().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  reorderLevel: z.coerce.number().min(0).optional(),
});

apiV1Router.patch(
  '/products/:id',
  requirePermission('products:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new ServiceError('Invalid product ID.', 400);
      }
      const body = updateProductSchema.parse(req.body);
      const data = await updateProduct(req.dbUser!.id, id, body);
      res.json({ success: true, message: 'Product updated.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

apiV1Router.delete(
  '/products/:id',
  requirePermission('products:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new ServiceError('Invalid product ID.', 400);
      }
      const data = await deactivateProduct(req.dbUser!.id, id);
      res.json({ success: true, message: 'Product deactivated.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

// 4. Inventory & Stock Ledger
apiV1Router.get(
  '/inventory',
  requirePermission('inventory:view'),
  async (_req, res) => {
    try {
      const data = await getInventoryOverview();
      res.json({ success: true, message: 'Inventory loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

apiV1Router.get(
  '/inventory/expiry',
  requirePermission('inventory:view'),
  async (_req, res) => {
    try {
      const data = await listExpiringBatches(30);
      res.json({ success: true, message: 'Expiry report loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const stockAdjustmentSchema = z.object({
  productId: z.coerce.number().int().positive(),
  quantityDelta: z.coerce.number().refine((v) => v !== 0, 'Cannot be zero'),
  reason: z.string().min(3).max(200),
  batchNumber: z.string().max(40).optional(),
  expiryDate: z.string().max(20).optional(),
});

apiV1Router.post(
  '/inventory/adjustments',
  requirePermission('inventory:adjust'),
  async (req: AuthRequest, res) => {
    try {
      const body = stockAdjustmentSchema.parse(req.body);
      const data = await createStockAdjustment(req.dbUser!.id, body);
      res.status(201).json({
        success: true,
        message: 'Stock adjustment recorded.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

// 5. Suppliers & Purchasing
apiV1Router.get(
  '/purchases',
  requirePermission('purchases:view'),
  async (_req, res) => {
    try {
      const data = await listSuppliersAndPurchases();
      res.json({ success: true, message: 'Purchasing data loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const createSupplierSchema = z.object({
  name: z.string().min(2).max(120),
  phone: z.string().min(7).max(24),
  email: z.string().max(120).optional().default(''),
  address: z.string().max(240).optional().default(''),
  gstin: z.string().max(20).optional().default(''),
});

apiV1Router.post(
  '/suppliers',
  requirePermission('suppliers:manage'),
  async (req: AuthRequest, res) => {
    try {
      const body = createSupplierSchema.parse(req.body);
      const data = await createSupplier(req.dbUser!.id, body);
      res.status(201).json({
        success: true,
        message: 'Supplier created successfully.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const createPoSchema = z.object({
  supplierId: z.coerce.number().int().positive(),
  supplierInvoiceNo: z.string().max(60).optional(),
  receiveImmediately: z.boolean().optional().default(false),
  items: z
    .array(
      z.object({
        productId: z.coerce.number().int().positive(),
        orderedQty: z.coerce.number().positive(),
        unitCost: z.coerce.number().positive(),
        batchNumber: z.string().max(40).optional(),
        expiryDate: z.string().max(20).optional(),
      })
    )
    .min(1),
});

apiV1Router.post(
  '/purchases',
  requirePermission('purchases:manage'),
  async (req: AuthRequest, res) => {
    try {
      const body = createPoSchema.parse(req.body);
      const data = await createPurchaseOrder(req.dbUser!.id, body);
      res.status(201).json({
        success: true,
        message: 'Purchase order created.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

apiV1Router.post(
  '/purchases/:id/receive',
  requirePermission('purchases:receive'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new ServiceError('Invalid purchase order ID.', 400);
      }
      const invoiceNo =
        typeof req.body?.supplierInvoiceNo === 'string'
          ? req.body.supplierInvoiceNo
          : undefined;
      const data = await receivePurchaseOrder(req.dbUser!.id, id, invoiceNo);
      res.json({
        success: true,
        message: 'Goods received and inventory updated.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

// 6. POS Cash Sessions & Sales Checkout
apiV1Router.get(
  '/pos/sessions/current',
  requirePermission('pos:session'),
  async (req: AuthRequest, res) => {
    try {
      const data = await getCurrentCashSession(req.dbUser!.id);
      res.json({ success: true, message: 'Session status loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const openSessionSchema = z.object({
  registerName: z.string().min(2).max(60).default('Counter 01'),
  openingCash: z.coerce.number().min(0),
});

apiV1Router.post(
  '/pos/sessions/open',
  requirePermission('pos:session'),
  async (req: AuthRequest, res) => {
    try {
      const body = openSessionSchema.parse(req.body);
      const data = await openCashSession(
        req.dbUser!.id,
        body.registerName,
        body.openingCash
      );
      res.status(201).json({
        success: true,
        message: 'Register session opened.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const closeSessionSchema = z.object({
  closingCash: z.coerce.number().min(0),
});

apiV1Router.post(
  '/pos/sessions/close',
  requirePermission('pos:session'),
  async (req: AuthRequest, res) => {
    try {
      const body = closeSessionSchema.parse(req.body);
      const data = await closeCashSession(req.dbUser!.id, body.closingCash);
      res.json({
        success: true,
        message: 'Register session closed and reconciled.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const checkoutSchema = z.object({
  idempotencyKey: z.string().min(8).max(120),
  customerId: z.coerce.number().int().positive().nullable().optional(),
  items: z
    .array(
      z.object({
        productId: z.coerce.number().int().positive(),
        quantity: z.coerce.number().positive(),
        discount: z.coerce.number().min(0).optional().default(0),
      })
    )
    .min(1),
  payments: z
    .array(
      z.object({
        method: z.enum(['CASH', 'UPI', 'CARD']),
        amount: z.coerce.number().positive(),
        transactionReference: z.string().max(80).optional(),
      })
    )
    .min(1),
});

apiV1Router.post(
  '/sales/checkout',
  requirePermission('pos:checkout'),
  async (req: AuthRequest, res) => {
    try {
      const body = checkoutSchema.parse(req.body);
      const hasDiscountOverride = body.items.some((item) => (item.discount || 0) > 0);
      if (
        hasDiscountOverride &&
        !hasPermission(req.dbUser!.role, 'pos:price_override')
      ) {
        throw new ServiceError(
          'Price overrides and manual discounts require Admin or Owner permission.',
          403
        );
      }
      const result = await checkoutSale(req.dbUser!.id, body);
      res.status(result.idempotentReplay ? 200 : 201).json({
        success: true,
        message: result.idempotentReplay
          ? 'Existing invoice retrieved (idempotent replay).'
          : 'Sale completed successfully.',
        data: result.sale,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

apiV1Router.get(
  '/sales',
  requirePermission('sales:view'),
  async (_req, res) => {
    try {
      const data = await listSalesHistory();
      res.json({ success: true, message: 'Sales loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

apiV1Router.get(
  '/sales/:id',
  requirePermission('sales:view'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new ServiceError('Invalid sale ID.', 400);
      }
      const data = await getSaleWithDetails(id);
      res.json({ success: true, message: 'Invoice loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const returnSchema = z.object({
  reason: z.string().min(3).max(200),
  refundMethod: z.enum(['CASH', 'UPI', 'CARD', 'CREDIT_NOTE']).default('CASH'),
  restock: z.boolean().default(true),
  items: z
    .array(
      z.object({
        saleItemId: z.coerce.number().int().positive(),
        quantity: z.coerce.number().positive(),
      })
    )
    .min(1),
});

apiV1Router.post(
  '/sales/:id/returns',
  requirePermission('returns:process'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new ServiceError('Invalid sale ID.', 400);
      }
      const body = returnSchema.parse(req.body);
      const data = await createSaleReturn(req.dbUser!.id, id, body);
      res.status(201).json({
        success: true,
        message: 'Return and refund recorded.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

// 7. Customers & Expenses
apiV1Router.get(
  '/customers',
  requirePermission('customers:manage'),
  async (_req, res) => {
    try {
      const data = await listCustomers();
      res.json({ success: true, message: 'Customers loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const createCustomerSchema = z.object({
  name: z.string().min(2).max(120),
  phone: z.string().min(7).max(20),
  email: z.string().max(120).optional().default(''),
  gstin: z.string().max(20).optional().default(''),
});

apiV1Router.post(
  '/customers',
  requirePermission('customers:manage'),
  async (req, res) => {
    try {
      const body = createCustomerSchema.parse(req.body);
      const data = await createCustomer(body);
      res.status(201).json({
        success: true,
        message: 'Customer added.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

apiV1Router.get(
  '/expenses',
  requirePermission('expenses:manage'),
  async (_req, res) => {
    try {
      const data = await listExpenses();
      res.json({ success: true, message: 'Expenses loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const createExpenseSchema = z.object({
  category: z.string().min(2).max(60),
  amount: z.coerce.number().positive(),
  description: z.string().min(3).max(240),
  referenceNo: z.string().max(60).optional().default(''),
  expenseDate: z.string().min(8).max(12),
});

apiV1Router.post(
  '/expenses',
  requirePermission('expenses:manage'),
  async (req: AuthRequest, res) => {
    try {
      const body = createExpenseSchema.parse(req.body);
      const data = await createExpense(req.dbUser!.id, body);
      res.status(201).json({
        success: true,
        message: 'Expense recorded.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

// 8. Financial Reports
apiV1Router.get(
  '/reports/summary',
  requirePermission('reports:financial'),
  async (_req, res) => {
    try {
      const data = await getFinancialReport();
      res.json({ success: true, message: 'Financial report generated.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

// 9. Users, Store Settings & Audit Logs
apiV1Router.get(
  '/users',
  requirePermission('users:manage'),
  async (_req, res) => {
    try {
      const data = await listUsers();
      res.json({ success: true, message: 'Users loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const createUserSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  role: z.enum(['owner', 'admin', 'cashier', 'inventory_staff']),
});

apiV1Router.post(
  '/users',
  requirePermission('users:manage'),
  async (req: AuthRequest, res) => {
    try {
      const body = createUserSchema.parse(req.body);
      if (body.role === 'owner' && req.dbUser!.role !== 'owner') {
        throw new ServiceError('Only the Store Owner can assign the Owner role.', 403);
      }
      const data = await createStaffUser(req.dbUser!.id, body);
      res.status(201).json({
        success: true,
        message: 'Staff user added.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const updateUserSchema = z.object({
  role: z.enum(['owner', 'admin', 'cashier', 'inventory_staff']).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  name: z.string().min(2).max(100).optional(),
});

apiV1Router.patch(
  '/users/:id',
  requirePermission('users:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new ServiceError('Invalid user ID.', 400);
      }
      const body = updateUserSchema.parse(req.body);
      if (body.role === 'owner' && req.dbUser!.role !== 'owner') {
        throw new ServiceError('Only the Store Owner can grant Owner access.', 403);
      }
      const data = await updateStaffUser(req.dbUser!.id, id, body);
      res.json({ success: true, message: 'User updated.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

apiV1Router.get('/settings', async (_req, res) => {
  try {
    const data = await getStoreSettings();
    res.json({ success: true, message: 'Settings loaded.', data });
  } catch (error) {
    sendError(res, error);
  }
});

const updateSettingsSchema = z.object({
  storeName: z.string().min(2).max(120).optional(),
  legalName: z.string().min(2).max(160).optional(),
  address: z.string().min(5).max(300).optional(),
  stateName: z.string().min(2).max(80).optional(),
  phone: z.string().min(7).max(30).optional(),
  gstin: z.string().max(20).optional(),
  invoicePrefix: z.string().min(2).max(20).optional(),
  receiptFooter: z.string().max(300).optional(),
  blockExpiredSale: z.boolean().optional(),
});

apiV1Router.patch(
  '/settings',
  requirePermission('settings:manage'),
  async (req: AuthRequest, res) => {
    try {
      const body = updateSettingsSchema.parse(req.body);
      const data = await updateStoreSettings(req.dbUser!.id, body);
      res.json({ success: true, message: 'Store settings updated.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

apiV1Router.get(
  '/audit-logs',
  requirePermission('audit:view'),
  async (_req, res) => {
    try {
      const data = await listAuditLogs();
      res.json({ success: true, message: 'Audit logs loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);
