import { Router } from 'express';
import { z } from 'zod';
import { AuthRequest, requirePermission } from '../middleware/auth.ts';
import { hasPermission } from '../rbac/permissions.ts';
import {
  checkoutSale,
  closeCashSession,
  createCustomer,
  createSaleReturn,
  getCurrentCashSession,
  getSaleWithDetails,
  listCustomers,
  listSalesHistory,
  openCashSession,
  ServiceError,
} from '../services/supermarketService.ts';
import { parsePositiveId, sendError } from '../utils/http.ts';

export const salesRouter = Router();

// POS Cash Register Sessions
salesRouter.get(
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

salesRouter.post(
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

salesRouter.post(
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

// Checkout, Sales History & Returns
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

salesRouter.post(
  '/sales/checkout',
  requirePermission('pos:checkout'),
  async (req: AuthRequest, res) => {
    try {
      const body = checkoutSchema.parse(req.body);
      const hasDiscountOverride = body.items.some(
        (item) => (item.discount || 0) > 0
      );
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

salesRouter.get(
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

salesRouter.get(
  '/sales/:id',
  requirePermission('sales:view'),
  async (req, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'sale ID');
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

salesRouter.post(
  '/sales/:id/returns',
  requirePermission('returns:process'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'sale ID');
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

// Customers
salesRouter.get(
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

salesRouter.post(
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
