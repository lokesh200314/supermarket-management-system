import { Router } from 'express';
import { z } from 'zod';
import { AuthRequest, requirePermission } from '../middleware/auth.ts';
import {
  createExpense,
  createStaffUser,
  getFinancialReport,
  getStoreSettings,
  listAuditLogs,
  listExpenses,
  listUsers,
  ServiceError,
  updateStaffUser,
  updateStoreSettings,
} from '../services/supermarketService.ts';
import { parsePositiveId, sendError } from '../utils/http.ts';

export const adminRouter = Router();

// Expenses
adminRouter.get(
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

adminRouter.post(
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

// Financial Reports
adminRouter.get(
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

// Staff & RBAC Users
adminRouter.get(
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
  password: z.string().min(6).max(128).optional(),
});

adminRouter.post(
  '/users',
  requirePermission('users:manage'),
  async (req: AuthRequest, res) => {
    try {
      const body = createUserSchema.parse(req.body);
      if (body.role === 'owner' && req.dbUser!.role !== 'owner') {
        throw new ServiceError(
          'Only the Store Owner can assign the Owner role.',
          403
        );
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

adminRouter.patch(
  '/users/:id',
  requirePermission('users:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'user ID');
      const body = updateUserSchema.parse(req.body);
      if (body.role === 'owner' && req.dbUser!.role !== 'owner') {
        throw new ServiceError(
          'Only the Store Owner can grant Owner access.',
          403
        );
      }
      const data = await updateStaffUser(req.dbUser!.id, id, body);
      res.json({ success: true, message: 'User updated.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

// Store Settings
adminRouter.get('/settings', async (_req, res) => {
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

adminRouter.patch(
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

// Audit Logs
adminRouter.get(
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
