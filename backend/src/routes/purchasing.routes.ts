import { Router } from 'express';
import { z } from 'zod';
import { AuthRequest, requirePermission } from '../middleware/auth.ts';
import {
  createPurchaseOrder,
  createSupplier,
  listSuppliersAndPurchases,
  receivePurchaseOrder,
} from '../services/supermarketService.ts';
import { parsePositiveId, sendError } from '../utils/http.ts';

export const purchasingRouter = Router();

purchasingRouter.get(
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

purchasingRouter.post(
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

purchasingRouter.post(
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

purchasingRouter.post(
  '/purchases/:id/receive',
  requirePermission('purchases:receive'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'purchase order ID');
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
