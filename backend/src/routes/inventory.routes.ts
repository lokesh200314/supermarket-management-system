import { Router } from 'express';
import { z } from 'zod';
import { AuthRequest, requirePermission } from '../middleware/auth.ts';
import {
  createStockAdjustment,
  getInventoryOverview,
  listExpiringBatches,
} from '../services/supermarketService.ts';
import { sendError } from '../utils/http.ts';

export const inventoryRouter = Router();

inventoryRouter.get(
  '/',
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

inventoryRouter.get(
  '/expiry',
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

inventoryRouter.post(
  '/adjustments',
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
