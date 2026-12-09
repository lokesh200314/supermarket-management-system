import { Router } from 'express';
import { z } from 'zod';
import { AuthRequest, requirePermission } from '../middleware/auth.ts';
import {
  approveGoodsReceipt,
  createGoodsReceipt,
  getGoodsReceiptById,
  listGoodsReceipts,
  rejectGoodsReceipt,
  submitGoodsReceipt,
  updateGoodsReceipt,
} from '../services/grnInspectionService.ts';
import {
  approvePurchaseReturn,
  approveStockAdjustment,
  approveStockConditionTransfer,
  completePurchaseReturn,
  createPurchaseReturn,
  createStockAdjustmentRequest,
  createStockConditionTransfer,
  getPurchaseReturnById,
  getStockAdjustmentById,
  getStockConditionReports,
  getStockConditionTransferById,
  listPurchaseReturns,
  listStockAdjustments,
  listStockConditionTransfers,
  rejectStockAdjustment,
  rejectStockConditionTransfer,
} from '../services/stockWorkflowService.ts';
import { parsePositiveId, sendError } from '../utils/http.ts';

export const stockOperationsRouter = Router();

// ============================================================
// 1. GOODS RECEIVING (GRN)
// ============================================================
const grnItemSchema = z.object({
  purchaseItemId: z.coerce.number().int().positive().nullable().optional(),
  productId: z.coerce.number().int().positive(),
  batchNumber: z.string().min(1).max(60),
  manufacturingDate: z.string().max(20).optional().default(''),
  expiryDate: z.string().max(20).optional().default(''),
  purchasePrice: z.coerce.number().positive(),
  mrp: z.coerce.number().min(0).optional(),
  sellingPrice: z.coerce.number().min(0).optional(),
  receivedQty: z.coerce.number().positive(),
  acceptedQty: z.coerce.number().min(0),
  damagedQty: z.coerce.number().min(0).optional().default(0),
  quarantineQty: z.coerce.number().min(0).optional().default(0),
  rejectedQty: z.coerce.number().min(0).optional().default(0),
  remarks: z.string().max(300).optional().default(''),
  images: z.array(z.string().max(500000)).max(6).optional().default([]),
});

const createGrnSchema = z.object({
  supplierId: z.coerce.number().int().positive(),
  purchaseOrderId: z.coerce.number().int().positive().nullable().optional(),
  locationId: z.coerce.number().int().positive().nullable().optional(),
  supplierInvoiceNo: z.string().max(60).optional().default(''),
  receivedDate: z.string().max(20).optional(),
  remarks: z.string().max(400).optional().default(''),
  status: z.enum(['DRAFT', 'SUBMITTED']).optional().default('DRAFT'),
  items: z.array(grnItemSchema).min(1),
});

stockOperationsRouter.get(
  '/goods-receipts',
  requirePermission('grn:view'),
  async (_req, res) => {
    try {
      const data = await listGoodsReceipts();
      res.json({ success: true, message: 'Goods receipts loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.get(
  '/goods-receipts/:id',
  requirePermission('grn:view'),
  async (req, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'GRN ID');
      const data = await getGoodsReceiptById(id);
      res.json({ success: true, message: 'Goods receipt loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.post(
  '/goods-receipts',
  requirePermission('grn:create'),
  async (req: AuthRequest, res) => {
    try {
      const body = createGrnSchema.parse(req.body);
      const data = await createGoodsReceipt(req.dbUser!.id, body);
      res.status(201).json({
        success: true,
        message: 'Goods receipt (GRN) created.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.put(
  '/goods-receipts/:id',
  requirePermission('grn:create'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'GRN ID');
      const body = createGrnSchema.partial().parse(req.body);
      const data = await updateGoodsReceipt(req.dbUser!.id, id, body);
      res.json({ success: true, message: 'Goods receipt updated.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.post(
  '/goods-receipts/:id/submit',
  requirePermission('grn:create'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'GRN ID');
      const data = await submitGoodsReceipt(req.dbUser!.id, id);
      res.json({
        success: true,
        message: 'GRN submitted for inspection approval.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.post(
  '/goods-receipts/:id/approve',
  requirePermission('grn:approve'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'GRN ID');
      const data = await approveGoodsReceipt(req.dbUser!.id, id);
      res.json({
        success: true,
        message: 'GRN approved and condition-wise inventory updated.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.post(
  '/goods-receipts/:id/reject',
  requirePermission('grn:approve'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'GRN ID');
      const reason = z
        .object({ reason: z.string().min(3).max(300) })
        .parse(req.body).reason;
      const data = await rejectGoodsReceipt(req.dbUser!.id, id, reason);
      res.json({ success: true, message: 'GRN rejected.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

// ============================================================
// 2. STOCK CONDITION TRANSFERS
// ============================================================
const createTransferSchema = z.object({
  locationId: z.coerce.number().int().positive().nullable().optional(),
  reason: z.string().min(3).max(200),
  remarks: z.string().max(400).optional().default(''),
  images: z.array(z.string().max(500000)).max(6).optional().default([]),
  items: z
    .array(
      z.object({
        productId: z.coerce.number().int().positive(),
        batchId: z.coerce.number().int().positive(),
        fromConditionId: z.coerce.number().int().positive(),
        toConditionId: z.coerce.number().int().positive(),
        quantity: z.coerce.number().positive(),
      })
    )
    .min(1),
});

stockOperationsRouter.get(
  '/stock-condition-transfers',
  requirePermission('transfer:view'),
  async (_req, res) => {
    try {
      const data = await listStockConditionTransfers();
      res.json({
        success: true,
        message: 'Condition transfers loaded.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.get(
  '/stock-condition-transfers/:id',
  requirePermission('transfer:view'),
  async (req, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'transfer ID');
      const data = await getStockConditionTransferById(id);
      res.json({
        success: true,
        message: 'Condition transfer loaded.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.post(
  '/stock-condition-transfers',
  requirePermission('transfer:request'),
  async (req: AuthRequest, res) => {
    try {
      const body = createTransferSchema.parse(req.body);
      const data = await createStockConditionTransfer(req.dbUser!.id, body);
      res.status(201).json({
        success: true,
        message: 'Stock condition transfer request submitted.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.post(
  '/stock-condition-transfers/:id/approve',
  requirePermission('transfer:approve'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'transfer ID');
      const data = await approveStockConditionTransfer(req.dbUser!.id, id);
      res.json({
        success: true,
        message: 'Condition transfer approved and balances updated.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.post(
  '/stock-condition-transfers/:id/reject',
  requirePermission('transfer:approve'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'transfer ID');
      const reason = z
        .object({ reason: z.string().min(3).max(300) })
        .parse(req.body).reason;
      const data = await rejectStockConditionTransfer(
        req.dbUser!.id,
        id,
        reason
      );
      res.json({
        success: true,
        message: 'Condition transfer rejected.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

// ============================================================
// 4. APPROVAL-GATED STOCK ADJUSTMENTS
// ============================================================
const createAdjustmentSchema = z.object({
  locationId: z.coerce.number().int().positive().nullable().optional(),
  status: z.enum(['DRAFT', 'PENDING']).optional().default('PENDING'),
  reason: z.string().min(3).max(200),
  remarks: z.string().max(400).optional().default(''),
  images: z.array(z.string().max(500000)).max(6).optional().default([]),
  items: z
    .array(
      z.object({
        productId: z.coerce.number().int().positive(),
        batchId: z.coerce.number().int().positive(),
        conditionId: z.coerce.number().int().positive().nullable().optional(),
        physicalQty: z.coerce.number().min(0),
      })
    )
    .min(1),
});

stockOperationsRouter.get(
  '/stock-adjustments',
  requirePermission('inventory:view'),
  async (_req, res) => {
    try {
      const data = await listStockAdjustments();
      res.json({ success: true, message: 'Stock adjustments loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.get(
  '/stock-adjustments/:id',
  requirePermission('inventory:view'),
  async (req, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'adjustment ID');
      const data = await getStockAdjustmentById(id);
      res.json({ success: true, message: 'Stock adjustment loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.post(
  '/stock-adjustments',
  requirePermission('adjustment:request'),
  async (req: AuthRequest, res) => {
    try {
      const body = createAdjustmentSchema.parse(req.body);
      const data = await createStockAdjustmentRequest(req.dbUser!.id, body);
      res.status(201).json({
        success: true,
        message: 'Stock adjustment request created.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.post(
  '/stock-adjustments/:id/approve',
  requirePermission('adjustment:approve'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'adjustment ID');
      const data = await approveStockAdjustment(req.dbUser!.id, id);
      res.json({
        success: true,
        message: 'Stock adjustment approved and inventory updated.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.post(
  '/stock-adjustments/:id/reject',
  requirePermission('adjustment:approve'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'adjustment ID');
      const reason = z
        .object({ reason: z.string().min(3).max(300) })
        .parse(req.body).reason;
      const data = await rejectStockAdjustment(req.dbUser!.id, id, reason);
      res.json({
        success: true,
        message: 'Stock adjustment rejected.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

// ============================================================
// 5. PURCHASE RETURNS (TO SUPPLIER)
// ============================================================
const createPurchaseReturnSchema = z.object({
  supplierId: z.coerce.number().int().positive(),
  purchaseOrderId: z.coerce.number().int().positive().nullable().optional(),
  grnId: z.coerce.number().int().positive().nullable().optional(),
  locationId: z.coerce.number().int().positive().nullable().optional(),
  reason: z.string().min(3).max(200),
  remarks: z.string().max(400).optional().default(''),
  creditNoteNo: z.string().max(80).optional().default(''),
  refundStatus: z
    .enum(['PENDING', 'REFUNDED', 'REPLACED'])
    .optional()
    .default('PENDING'),
  images: z.array(z.string().max(500000)).max(6).optional().default([]),
  items: z
    .array(
      z.object({
        productId: z.coerce.number().int().positive(),
        batchId: z.coerce.number().int().positive(),
        conditionId: z.coerce.number().int().positive(),
        quantity: z.coerce.number().positive(),
        unitCost: z.coerce.number().positive().optional(),
      })
    )
    .min(1),
});

stockOperationsRouter.get(
  '/purchase-returns',
  requirePermission('purchase_return:view'),
  async (_req, res) => {
    try {
      const data = await listPurchaseReturns();
      res.json({ success: true, message: 'Purchase returns loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.get(
  '/purchase-returns/:id',
  requirePermission('purchase_return:view'),
  async (req, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'purchase return ID');
      const data = await getPurchaseReturnById(id);
      res.json({ success: true, message: 'Purchase return loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.post(
  '/purchase-returns',
  requirePermission('purchase_return:manage'),
  async (req: AuthRequest, res) => {
    try {
      const body = createPurchaseReturnSchema.parse(req.body);
      const data = await createPurchaseReturn(req.dbUser!.id, body);
      res.status(201).json({
        success: true,
        message: 'Purchase return created.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.post(
  '/purchase-returns/:id/approve',
  requirePermission('purchase_return:approve'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'purchase return ID');
      const data = await approvePurchaseReturn(req.dbUser!.id, id);
      res.json({
        success: true,
        message: 'Purchase return approved.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

stockOperationsRouter.post(
  '/purchase-returns/:id/complete',
  requirePermission('purchase_return:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'purchase return ID');
      const body = z
        .object({
          creditNoteNo: z.string().max(80).optional(),
          refundStatus: z.enum(['PENDING', 'REFUNDED', 'REPLACED']).optional(),
        })
        .optional()
        .parse(req.body);
      const data = await completePurchaseReturn(req.dbUser!.id, id, body);
      res.json({
        success: true,
        message: 'Purchase return completed and stock deducted.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

// ============================================================
// 6. CONDITION & EXPIRY ANALYTICS REPORTS
// ============================================================
stockOperationsRouter.get(
  '/reports/stock-conditions',
  requirePermission('inventory:view'),
  async (req, res) => {
    try {
      const q = req.query as Record<string, unknown>;
      const data = await getStockConditionReports({
        dateFrom: typeof q.dateFrom === 'string' ? q.dateFrom : undefined,
        dateTo: typeof q.dateTo === 'string' ? q.dateTo : undefined,
        productId: q.productId ? Number(q.productId) : undefined,
        categoryId: q.categoryId ? Number(q.categoryId) : undefined,
        batchNumber:
          typeof q.batchNumber === 'string' ? q.batchNumber : undefined,
        conditionCode:
          typeof q.conditionCode === 'string' ? q.conditionCode : undefined,
      });
      res.json({
        success: true,
        message: 'Stock condition reports generated.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);
