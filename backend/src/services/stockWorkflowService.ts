import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  batchConditionInventory,
  categories,
  goodsReceipts,
  products,
  purchaseOrders,
  purchaseReturnItems,
  purchaseReturns,
  stockAdjustmentItems,
  stockAdjustments,
  stockBatches,
  stockConditionTransferItems,
  stockConditionTransfers,
  storeLocations,
  storeSettings,
  suppliers,
  users,
} from '../db/schema.ts';
import {
  fmtMoney,
  fmtQty,
  mapPgError,
  parseImagesJson,
  round2,
  ServiceError,
} from '../utils/errors.ts';
import {
  applyConditionStockDelta,
  ensureStockReferenceData,
  executeConditionTransfer,
  getConditionInventoryDashboard,
} from './stockConditionService.ts';

async function checkSelfApprovalPolicy(
  requesterId: number,
  approverId: number,
  entityLabel: string
) {
  if (requesterId !== approverId) return;
  const settingsRows = await db.select().from(storeSettings).limit(1);
  if (!settingsRows[0]?.allowSelfApproval) {
    throw new ServiceError(
      `Self-approval policy violation: you cannot approve your own ${entityLabel} request.`,
      403
    );
  }
}

// ============================================================
// 1. STOCK CONDITION TRANSFERS
// ============================================================
export async function listStockConditionTransfers() {
  try {
    const { conditionById } = await ensureStockReferenceData();
    const [allTransfers, allItems, allProds, allBatches, allLocs, allUsers] =
      await Promise.all([
        db
          .select()
          .from(stockConditionTransfers)
          .orderBy(desc(stockConditionTransfers.createdAt)),
        db.select().from(stockConditionTransferItems),
        db.select().from(products),
        db.select().from(stockBatches),
        db.select().from(storeLocations),
        db.select({ id: users.id, name: users.name }).from(users),
      ]);

    const prodMap = new Map(allProds.map((p) => [p.id, p]));
    const batchMap = new Map(allBatches.map((b) => [b.id, b]));
    const locMap = new Map(allLocs.map((l) => [l.id, l.name]));
    const userMap = new Map(allUsers.map((u) => [u.id, u.name]));

    return allTransfers.map((tr) => {
      const items = allItems
        .filter((i) => i.transferId === tr.id)
        .map((i) => {
          const prod = prodMap.get(i.productId);
          const batch = batchMap.get(i.batchId);
          const fromCond = conditionById.get(i.fromConditionId);
          const toCond = conditionById.get(i.toConditionId);
          return {
            ...i,
            productName: prod?.name || 'Unknown',
            sku: prod?.sku || '-',
            unit: prod?.unit || 'pcs',
            batchNumber: batch?.batchNumber || '-',
            expiryDate: batch?.expiryDate || '',
            fromConditionCode: fromCond?.code || '',
            fromConditionName: fromCond?.name || '',
            toConditionCode: toCond?.code || '',
            toConditionName: toCond?.name || '',
            quantity: Number(i.quantity),
          };
        });

      return {
        ...tr,
        images: parseImagesJson(tr.imagesJson),
        locationName: locMap.get(tr.locationId) || 'Main Store Floor',
        requestedByName: userMap.get(tr.requestedBy) || 'Staff',
        approvedByName: tr.approvedBy
          ? userMap.get(tr.approvedBy) || 'Manager'
          : null,
        items,
      };
    });
  } catch (error) {
    throw mapPgError(error, 'Failed to fetch condition transfers.');
  }
}

export async function getStockConditionTransferById(id: number) {
  const all = await listStockConditionTransfers();
  const found = all.find((t) => t.id === id);
  if (!found) {
    throw new ServiceError('Stock condition transfer not found.', 404);
  }
  return found;
}

export async function createStockConditionTransfer(
  userId: number,
  input: {
    locationId?: number | null;
    reason: string;
    remarks?: string;
    images?: string[];
    items: {
      productId: number;
      batchId: number;
      fromConditionId: number;
      toConditionId: number;
      quantity: number;
    }[];
  }
) {
  try {
    if (!input.items.length) {
      throw new ServiceError(
        'At least one transfer item is required.',
        400
      );
    }

    const transferId = await db.transaction(async (tx) => {
      const { conditionById, defaultLocation } = await ensureStockReferenceData(tx);
      const locationId = input.locationId || defaultLocation.id;
      const todayStr = new Date().toISOString().slice(0, 10);

      for (const item of input.items) {
        if (item.quantity <= 0) {
          throw new ServiceError(
            'Transfer quantity must be greater than zero.',
            400
          );
        }
        if (item.fromConditionId === item.toConditionId) {
          throw new ServiceError(
            'Source and destination conditions cannot be identical.',
            400
          );
        }

        const fromCond = conditionById.get(item.fromConditionId);
        const toCond = conditionById.get(item.toConditionId);
        if (!fromCond || !toCond) {
          throw new ServiceError('Invalid condition selected.', 400);
        }

        const batchRows = await tx
          .select()
          .from(stockBatches)
          .where(eq(stockBatches.id, item.batchId))
          .limit(1);
        if (batchRows.length === 0) {
          throw new ServiceError(`Batch #${item.batchId} not found.`, 404);
        }
        const batch = batchRows[0];

        if (
          (fromCond.code === 'EXPIRED' || batch.expiryDate < todayStr) &&
          (toCond.code === 'GOOD' || toCond.code === 'NEAR_EXPIRY')
        ) {
          throw new ServiceError(
            'Expired products or batches cannot be moved into Good stock.',
            400
          );
        }

        const balRows = await tx
          .select()
          .from(batchConditionInventory)
          .where(
            and(
              eq(batchConditionInventory.productId, item.productId),
              eq(batchConditionInventory.batchId, item.batchId),
              eq(batchConditionInventory.locationId, locationId),
              eq(batchConditionInventory.conditionId, item.fromConditionId)
            )
          )
          .limit(1);

        const available = balRows[0] ? Number(balRows[0].quantity) : 0;
        if (available < item.quantity) {
          throw new ServiceError(
            `Insufficient ${fromCond.name} stock on batch ${batch.batchNumber}. Available: ${available}.`,
            409
          );
        }
      }

      const transferNumber = `TRF-${Date.now().toString().slice(-6)}`;
      const [created] = await tx
        .insert(stockConditionTransfers)
        .values({
          transferNumber,
          locationId,
          status: 'PENDING',
          reason: input.reason.trim(),
          remarks: input.remarks?.trim() || '',
          imagesJson: JSON.stringify(input.images ?? []),
          requestedBy: userId,
        })
        .returning();

      for (const item of input.items) {
        await tx.insert(stockConditionTransferItems).values({
          transferId: created.id,
          productId: item.productId,
          batchId: item.batchId,
          fromConditionId: item.fromConditionId,
          toConditionId: item.toConditionId,
          quantity: fmtQty(item.quantity),
        });
      }

      await tx.insert(auditLogs).values({
        userId,
        action: 'REQUEST_CONDITION_TRANSFER',
        entity: 'stock_condition_transfers',
        entityId: String(created.id),
        details: `${transferNumber} (${input.items.length} item(s)) — ${input.reason.trim()}`,
      });

      return created.id;
    });

    return await getStockConditionTransferById(transferId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to create stock condition transfer.');
  }
}

export async function approveStockConditionTransfer(
  approverId: number,
  transferId: number
) {
  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(stockConditionTransfers)
        .where(eq(stockConditionTransfers.id, transferId))
        .for('update')
        .limit(1);

      if (rows.length === 0) {
        throw new ServiceError('Stock condition transfer not found.', 404);
      }
      const tr = rows[0];
      if (tr.status === 'APPROVED') {
        throw new ServiceError('Transfer has already been approved.', 409);
      }
      if (tr.status === 'REJECTED') {
        throw new ServiceError('Cannot approve a rejected transfer.', 400);
      }

      await checkSelfApprovalPolicy(
        tr.requestedBy,
        approverId,
        'condition transfer'
      );

      const items = await tx
        .select()
        .from(stockConditionTransferItems)
        .where(eq(stockConditionTransferItems.transferId, transferId));

      for (const item of items) {
        await executeConditionTransfer(tx, {
          productId: item.productId,
          batchId: item.batchId,
          locationId: tr.locationId,
          fromConditionId: item.fromConditionId,
          toConditionId: item.toConditionId,
          quantity: Number(item.quantity),
          movementType: 'CONDITION_TRANSFER',
          referenceType: 'TRANSFER',
          referenceId: tr.transferNumber,
          reason: tr.reason,
          remarks: tr.remarks || '',
          createdBy: tr.requestedBy,
          approvedBy: approverId,
          allowQuarantineRelease: true,
        });
      }

      await tx
        .update(stockConditionTransfers)
        .set({
          status: 'APPROVED',
          approvedBy: approverId,
          approvedAt: new Date(),
        })
        .where(eq(stockConditionTransfers.id, transferId));

      await tx.insert(auditLogs).values({
        userId: approverId,
        action: 'APPROVE_CONDITION_TRANSFER',
        entity: 'stock_condition_transfers',
        entityId: String(transferId),
        details: `Approved ${tr.transferNumber}`,
      });
    });

    return await getStockConditionTransferById(transferId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to approve condition transfer.');
  }
}

export async function rejectStockConditionTransfer(
  approverId: number,
  transferId: number,
  reason: string
) {
  try {
    if (!reason.trim()) {
      throw new ServiceError('Rejection reason is required.', 400);
    }

    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(stockConditionTransfers)
        .where(eq(stockConditionTransfers.id, transferId))
        .for('update')
        .limit(1);

      if (rows.length === 0) {
        throw new ServiceError('Stock condition transfer not found.', 404);
      }
      const tr = rows[0];
      if (tr.status !== 'PENDING') {
        throw new ServiceError(
          `Only PENDING transfers can be rejected (current status: ${tr.status}).`,
          400
        );
      }

      await tx
        .update(stockConditionTransfers)
        .set({
          status: 'REJECTED',
          rejectionReason: reason.trim(),
          approvedBy: approverId,
          approvedAt: new Date(),
        })
        .where(eq(stockConditionTransfers.id, transferId));

      await tx.insert(auditLogs).values({
        userId: approverId,
        action: 'REJECT_CONDITION_TRANSFER',
        entity: 'stock_condition_transfers',
        entityId: String(transferId),
        details: `Rejected ${tr.transferNumber}: ${reason.trim()}`,
      });
    });

    return await getStockConditionTransferById(transferId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to reject condition transfer.');
  }
}

// ============================================================
// 2. APPROVAL-GATED STOCK ADJUSTMENTS
// ============================================================
export async function listStockAdjustments() {
  try {
    const { conditionById } = await ensureStockReferenceData();
    const [allAdj, allItems, allProds, allBatches, allLocs, allUsers] =
      await Promise.all([
        db
          .select()
          .from(stockAdjustments)
          .orderBy(desc(stockAdjustments.createdAt)),
        db.select().from(stockAdjustmentItems),
        db.select().from(products),
        db.select().from(stockBatches),
        db.select().from(storeLocations),
        db.select({ id: users.id, name: users.name }).from(users),
      ]);

    const prodMap = new Map(allProds.map((p) => [p.id, p]));
    const batchMap = new Map(allBatches.map((b) => [b.id, b]));
    const locMap = new Map(allLocs.map((l) => [l.id, l.name]));
    const userMap = new Map(allUsers.map((u) => [u.id, u.name]));

    return allAdj.map((adj) => {
      const items = allItems
        .filter((i) => i.adjustmentId === adj.id)
        .map((i) => {
          const prod = prodMap.get(i.productId);
          const batch = batchMap.get(i.batchId);
          const cond = conditionById.get(i.conditionId);
          return {
            ...i,
            productName: prod?.name || 'Unknown',
            sku: prod?.sku || '-',
            unit: prod?.unit || 'pcs',
            batchNumber: batch?.batchNumber || '-',
            conditionCode: cond?.code || 'GOOD',
            conditionName: cond?.name || 'Good Quality',
            systemQty: Number(i.systemQty),
            physicalQty: Number(i.physicalQty),
            differenceQty: Number(i.differenceQty),
          };
        });

      return {
        ...adj,
        images: parseImagesJson(adj.imagesJson),
        locationName: locMap.get(adj.locationId) || 'Main Store Floor',
        requestedByName: userMap.get(adj.requestedBy) || 'Staff',
        approvedByName: adj.approvedBy
          ? userMap.get(adj.approvedBy) || 'Manager'
          : null,
        items,
      };
    });
  } catch (error) {
    throw mapPgError(error, 'Failed to fetch stock adjustments.');
  }
}

export async function getStockAdjustmentById(id: number) {
  const all = await listStockAdjustments();
  const found = all.find((a) => a.id === id);
  if (!found) {
    throw new ServiceError('Stock adjustment not found.', 404);
  }
  return found;
}

export async function createStockAdjustmentRequest(
  userId: number,
  input: {
    locationId?: number | null;
    status?: 'DRAFT' | 'PENDING';
    reason: string;
    remarks?: string;
    images?: string[];
    items: {
      productId: number;
      batchId: number;
      conditionId?: number | null;
      physicalQty: number;
    }[];
  }
) {
  try {
    if (!input.items.length) {
      throw new ServiceError(
        'Adjustment request must contain at least one item.',
        400
      );
    }

    const adjId = await db.transaction(async (tx) => {
      const { conditionByCode, defaultLocation } =
        await ensureStockReferenceData(tx);
      const goodCond = conditionByCode.get('GOOD')!;
      const locationId = input.locationId || defaultLocation.id;
      const status = input.status === 'DRAFT' ? 'DRAFT' : 'PENDING';

      const computedItems: {
        productId: number;
        batchId: number;
        conditionId: number;
        systemQty: number;
        physicalQty: number;
        differenceQty: number;
      }[] = [];

      for (const item of input.items) {
        if (item.physicalQty < 0) {
          throw new ServiceError('Physical quantity cannot be negative.', 400);
        }
        const conditionId = item.conditionId || goodCond.id;
        const balRows = await tx
          .select()
          .from(batchConditionInventory)
          .where(
            and(
              eq(batchConditionInventory.productId, item.productId),
              eq(batchConditionInventory.batchId, item.batchId),
              eq(batchConditionInventory.locationId, locationId),
              eq(batchConditionInventory.conditionId, conditionId)
            )
          )
          .limit(1);

        const systemQty = balRows[0] ? Number(balRows[0].quantity) : 0;
        const differenceQty = Number((item.physicalQty - systemQty).toFixed(3));
        if (differenceQty === 0) {
          throw new ServiceError(
            `Physical quantity matches system quantity (${systemQty}); no adjustment needed.`,
            400
          );
        }

        computedItems.push({
          productId: item.productId,
          batchId: item.batchId,
          conditionId,
          systemQty,
          physicalQty: item.physicalQty,
          differenceQty,
        });
      }

      const adjustmentNumber = `ADJ-${Date.now().toString().slice(-6)}`;
      const [created] = await tx
        .insert(stockAdjustments)
        .values({
          adjustmentNumber,
          locationId,
          status,
          reason: input.reason.trim(),
          remarks: input.remarks?.trim() || '',
          imagesJson: JSON.stringify(input.images ?? []),
          requestedBy: userId,
        })
        .returning();

      for (const item of computedItems) {
        await tx.insert(stockAdjustmentItems).values({
          adjustmentId: created.id,
          productId: item.productId,
          batchId: item.batchId,
          conditionId: item.conditionId,
          systemQty: fmtQty(item.systemQty),
          physicalQty: fmtQty(item.physicalQty),
          differenceQty: fmtQty(item.differenceQty),
        });
      }

      await tx.insert(auditLogs).values({
        userId,
        action: 'REQUEST_STOCK_ADJUSTMENT',
        entity: 'stock_adjustments',
        entityId: String(created.id),
        details: `${adjustmentNumber} (${status}) — ${input.reason.trim()}`,
      });

      return created.id;
    });

    return await getStockAdjustmentById(adjId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to create stock adjustment request.');
  }
}

export async function approveStockAdjustment(
  approverId: number,
  adjustmentId: number
) {
  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(stockAdjustments)
        .where(eq(stockAdjustments.id, adjustmentId))
        .for('update')
        .limit(1);

      if (rows.length === 0) {
        throw new ServiceError('Stock adjustment not found.', 404);
      }
      const adj = rows[0];
      if (adj.status === 'APPROVED') {
        throw new ServiceError('Stock adjustment has already been approved.', 409);
      }
      if (adj.status === 'REJECTED') {
        throw new ServiceError('Cannot approve a rejected adjustment.', 400);
      }

      await checkSelfApprovalPolicy(
        adj.requestedBy,
        approverId,
        'stock adjustment'
      );

      const items = await tx
        .select()
        .from(stockAdjustmentItems)
        .where(eq(stockAdjustmentItems.adjustmentId, adjustmentId));

      for (const item of items) {
        const delta = Number(item.differenceQty);
        await applyConditionStockDelta(tx, {
          productId: item.productId,
          batchId: item.batchId,
          locationId: adj.locationId,
          conditionId: item.conditionId,
          delta,
          movementType: 'ADJUSTMENT',
          fromConditionId: delta < 0 ? item.conditionId : null,
          toConditionId: delta > 0 ? item.conditionId : null,
          referenceType: 'ADJUSTMENT',
          referenceId: adj.adjustmentNumber,
          reason: adj.reason,
          remarks: adj.remarks || '',
          createdBy: adj.requestedBy,
          approvedBy: approverId,
        });
      }

      await tx
        .update(stockAdjustments)
        .set({
          status: 'APPROVED',
          approvedBy: approverId,
          approvedAt: new Date(),
        })
        .where(eq(stockAdjustments.id, adjustmentId));

      await tx.insert(auditLogs).values({
        userId: approverId,
        action: 'APPROVE_STOCK_ADJUSTMENT',
        entity: 'stock_adjustments',
        entityId: String(adjustmentId),
        details: `Approved ${adj.adjustmentNumber} (${items.length} line item(s))`,
      });
    });

    return await getStockAdjustmentById(adjustmentId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to approve stock adjustment.');
  }
}

export async function rejectStockAdjustment(
  approverId: number,
  adjustmentId: number,
  reason: string
) {
  try {
    if (!reason.trim()) {
      throw new ServiceError('Rejection reason is required.', 400);
    }

    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(stockAdjustments)
        .where(eq(stockAdjustments.id, adjustmentId))
        .for('update')
        .limit(1);

      if (rows.length === 0) {
        throw new ServiceError('Stock adjustment not found.', 404);
      }
      const adj = rows[0];
      if (adj.status === 'APPROVED') {
        throw new ServiceError('Cannot reject an already approved adjustment.', 400);
      }

      await tx
        .update(stockAdjustments)
        .set({
          status: 'REJECTED',
          rejectionReason: reason.trim(),
          approvedBy: approverId,
          approvedAt: new Date(),
        })
        .where(eq(stockAdjustments.id, adjustmentId));

      await tx.insert(auditLogs).values({
        userId: approverId,
        action: 'REJECT_STOCK_ADJUSTMENT',
        entity: 'stock_adjustments',
        entityId: String(adjustmentId),
        details: `Rejected ${adj.adjustmentNumber}: ${reason.trim()}`,
      });
    });

    return await getStockAdjustmentById(adjustmentId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to reject stock adjustment.');
  }
}

// ============================================================
// 3. SUPPLIER PURCHASE RETURNS
// ============================================================
export async function listPurchaseReturns() {
  try {
    const { conditionById } = await ensureStockReferenceData();
    const [
      allReturns,
      allItems,
      allSuppliers,
      allPos,
      allGrns,
      allProds,
      allBatches,
      allUsers,
    ] = await Promise.all([
      db
        .select()
        .from(purchaseReturns)
        .orderBy(desc(purchaseReturns.createdAt)),
      db.select().from(purchaseReturnItems),
      db.select().from(suppliers),
      db.select().from(purchaseOrders),
      db.select().from(goodsReceipts),
      db.select().from(products),
      db.select().from(stockBatches),
      db.select({ id: users.id, name: users.name }).from(users),
    ]);

    const supMap = new Map(allSuppliers.map((s) => [s.id, s.name]));
    const poMap = new Map(allPos.map((p) => [p.id, p.orderNumber]));
    const grnMap = new Map(allGrns.map((g) => [g.id, g.grnNumber]));
    const prodMap = new Map(allProds.map((p) => [p.id, p]));
    const batchMap = new Map(allBatches.map((b) => [b.id, b]));
    const userMap = new Map(allUsers.map((u) => [u.id, u.name]));

    return allReturns.map((ret) => {
      const items = allItems
        .filter((i) => i.purchaseReturnId === ret.id)
        .map((i) => {
          const prod = prodMap.get(i.productId);
          const batch = batchMap.get(i.batchId);
          const cond = conditionById.get(i.conditionId);
          return {
            ...i,
            productName: prod?.name || 'Unknown',
            sku: prod?.sku || '-',
            unit: prod?.unit || 'pcs',
            batchNumber: batch?.batchNumber || '-',
            conditionCode: cond?.code || 'DAMAGED',
            conditionName: cond?.name || 'Damaged',
            quantity: Number(i.quantity),
            unitCost: Number(i.unitCost),
            lineTotal: Number(i.lineTotal),
          };
        });

      return {
        ...ret,
        totalAmount: Number(ret.totalAmount),
        images: parseImagesJson(ret.imagesJson),
        supplierName: supMap.get(ret.supplierId) || 'Unknown Supplier',
        poOrderNumber: ret.purchaseOrderId
          ? poMap.get(ret.purchaseOrderId) || null
          : null,
        grnNumber: ret.grnId ? grnMap.get(ret.grnId) || null : null,
        createdByName: userMap.get(ret.createdBy) || 'Staff',
        approvedByName: ret.approvedBy
          ? userMap.get(ret.approvedBy) || 'Manager'
          : null,
        items,
      };
    });
  } catch (error) {
    throw mapPgError(error, 'Failed to fetch purchase returns.');
  }
}

export async function getPurchaseReturnById(id: number) {
  const all = await listPurchaseReturns();
  const found = all.find((r) => r.id === id);
  if (!found) {
    throw new ServiceError('Purchase return not found.', 404);
  }
  return found;
}

export async function createPurchaseReturn(
  userId: number,
  input: {
    supplierId: number;
    purchaseOrderId?: number | null;
    grnId?: number | null;
    locationId?: number | null;
    reason: string;
    remarks?: string;
    creditNoteNo?: string;
    refundStatus?: 'PENDING' | 'REFUNDED' | 'REPLACED';
    images?: string[];
    items: {
      productId: number;
      batchId: number;
      conditionId: number;
      quantity: number;
      unitCost?: number;
    }[];
  }
) {
  try {
    if (!input.items.length) {
      throw new ServiceError(
        'Purchase return must include at least one item.',
        400
      );
    }

    const retId = await db.transaction(async (tx) => {
      const { conditionById, defaultLocation } =
        await ensureStockReferenceData(tx);
      const locationId = input.locationId || defaultLocation.id;

      let totalAmount = 0;
      const preparedItems: {
        productId: number;
        batchId: number;
        conditionId: number;
        quantity: number;
        unitCost: number;
        lineTotal: number;
      }[] = [];

      for (const item of input.items) {
        if (item.quantity <= 0) {
          throw new ServiceError(
            'Return quantity must be greater than zero.',
            400
          );
        }

        const cond = conditionById.get(item.conditionId);
        if (!cond) {
          throw new ServiceError('Invalid stock condition.', 400);
        }

        const batchRows = await tx
          .select()
          .from(stockBatches)
          .where(eq(stockBatches.id, item.batchId))
          .limit(1);
        const balRows = await tx
          .select()
          .from(batchConditionInventory)
          .where(
            and(
              eq(batchConditionInventory.productId, item.productId),
              eq(batchConditionInventory.batchId, item.batchId),
              eq(batchConditionInventory.locationId, locationId),
              eq(batchConditionInventory.conditionId, item.conditionId)
            )
          )
          .limit(1);

        if (batchRows.length === 0) {
          throw new ServiceError(`Batch #${item.batchId} not found.`, 404);
        }
        const batch = batchRows[0];
        const available = balRows[0] ? Number(balRows[0].quantity) : 0;
        if (available < item.quantity) {
          throw new ServiceError(
            `Cannot return ${item.quantity} from ${cond.name} on batch ${batch.batchNumber}. Available: ${available}.`,
            409
          );
        }

        const unitCost =
          item.unitCost && item.unitCost > 0
            ? item.unitCost
            : Number(batch.costPrice);
        const lineTotal = round2(unitCost * item.quantity);
        totalAmount = round2(totalAmount + lineTotal);

        preparedItems.push({
          productId: item.productId,
          batchId: item.batchId,
          conditionId: item.conditionId,
          quantity: item.quantity,
          unitCost,
          lineTotal,
        });
      }

      const returnNumber = `PRET-${Date.now().toString().slice(-6)}`;
      const [created] = await tx
        .insert(purchaseReturns)
        .values({
          returnNumber,
          supplierId: input.supplierId,
          purchaseOrderId: input.purchaseOrderId || null,
          grnId: input.grnId || null,
          locationId,
          status: 'DRAFT',
          reason: input.reason.trim(),
          remarks: input.remarks?.trim() || '',
          creditNoteNo: input.creditNoteNo?.trim() || '',
          refundStatus: input.refundStatus || 'PENDING',
          totalAmount: fmtMoney(totalAmount),
          imagesJson: JSON.stringify(input.images ?? []),
          createdBy: userId,
        })
        .returning();

      for (const item of preparedItems) {
        await tx.insert(purchaseReturnItems).values({
          purchaseReturnId: created.id,
          productId: item.productId,
          batchId: item.batchId,
          conditionId: item.conditionId,
          quantity: fmtQty(item.quantity),
          unitCost: fmtMoney(item.unitCost),
          lineTotal: fmtMoney(item.lineTotal),
        });
      }

      await tx.insert(auditLogs).values({
        userId,
        action: 'CREATE_PURCHASE_RETURN',
        entity: 'purchase_returns',
        entityId: String(created.id),
        details: `${returnNumber} · ₹${fmtMoney(totalAmount)}`,
      });

      return created.id;
    });

    return await getPurchaseReturnById(retId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to create purchase return.');
  }
}

export async function approvePurchaseReturn(
  approverId: number,
  returnId: number
) {
  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(purchaseReturns)
        .where(eq(purchaseReturns.id, returnId))
        .for('update')
        .limit(1);

      if (rows.length === 0) {
        throw new ServiceError('Purchase return not found.', 404);
      }
      const ret = rows[0];
      if (ret.status === 'COMPLETED') {
        throw new ServiceError(
          'Purchase return is already completed.',
          409
        );
      }

      await tx
        .update(purchaseReturns)
        .set({
          status: 'APPROVED',
          approvedBy: approverId,
          approvedAt: new Date(),
        })
        .where(eq(purchaseReturns.id, returnId));

      await tx.insert(auditLogs).values({
        userId: approverId,
        action: 'APPROVE_PURCHASE_RETURN',
        entity: 'purchase_returns',
        entityId: String(returnId),
        details: `Approved ${ret.returnNumber}`,
      });
    });

    return await getPurchaseReturnById(returnId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to approve purchase return.');
  }
}

export async function completePurchaseReturn(
  userId: number,
  returnId: number,
  updates?: {
    creditNoteNo?: string;
    refundStatus?: 'PENDING' | 'REFUNDED' | 'REPLACED';
  }
) {
  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(purchaseReturns)
        .where(eq(purchaseReturns.id, returnId))
        .for('update')
        .limit(1);

      if (rows.length === 0) {
        throw new ServiceError('Purchase return not found.', 404);
      }
      const ret = rows[0];
      if (ret.status === 'COMPLETED') {
        throw new ServiceError(
          'Purchase return has already been completed and deducted.',
          409
        );
      }

      const items = await tx
        .select()
        .from(purchaseReturnItems)
        .where(eq(purchaseReturnItems.purchaseReturnId, returnId));

      for (const item of items) {
        await applyConditionStockDelta(tx, {
          productId: item.productId,
          batchId: item.batchId,
          locationId: ret.locationId,
          conditionId: item.conditionId,
          delta: -Number(item.quantity),
          movementType: 'PURCHASE_RETURN',
          fromConditionId: item.conditionId,
          toConditionId: null,
          referenceType: 'PURCHASE_RETURN',
          referenceId: ret.returnNumber,
          reason: ret.reason,
          remarks: ret.remarks || '',
          createdBy: ret.createdBy,
          approvedBy: ret.approvedBy || userId,
        });
      }

      await tx
        .update(purchaseReturns)
        .set({
          status: 'COMPLETED',
          approvedBy: ret.approvedBy || userId,
          approvedAt: ret.approvedAt || new Date(),
          completedAt: new Date(),
          creditNoteNo: updates?.creditNoteNo?.trim() || ret.creditNoteNo,
          refundStatus: updates?.refundStatus || ret.refundStatus,
        })
        .where(eq(purchaseReturns.id, returnId));

      await tx.insert(auditLogs).values({
        userId,
        action: 'COMPLETE_PURCHASE_RETURN',
        entity: 'purchase_returns',
        entityId: String(returnId),
        details: `Completed ${ret.returnNumber} · stock returned to supplier`,
      });
    });

    return await getPurchaseReturnById(returnId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to complete purchase return.');
  }
}

// ============================================================
// 4. CONDITION & ANALYTICS REPORTS (ALL 14 REPORTS)
// ============================================================
export async function getStockConditionReports(filters?: {
  dateFrom?: string;
  dateTo?: string;
  productId?: number;
  categoryId?: number;
  batchNumber?: string;
  conditionCode?: string;
}) {
  try {
    const [dashboard, transfers, adjustments, purchaseRets, cats] =
      await Promise.all([
        getConditionInventoryDashboard({
          productId: filters?.productId,
          categoryId: filters?.categoryId,
          batchNumber: filters?.batchNumber,
          conditionCode: filters?.conditionCode,
        }),
        listStockConditionTransfers(),
        listStockAdjustments(),
        listPurchaseReturns(),
        db.select().from(categories),
      ]);

    const inDateRange = (isoDateOrTs: string | Date | null | undefined) => {
      if (!isoDateOrTs) return true;
      const d =
        isoDateOrTs instanceof Date
          ? isoDateOrTs.toISOString().slice(0, 10)
          : String(isoDateOrTs).slice(0, 10);
      if (filters?.dateFrom && d < filters.dateFrom) return false;
      if (filters?.dateTo && d > filters.dateTo) return false;
      return true;
    };

    const filteredMovements = dashboard.movements.filter((m) =>
      inDateRange(m.createdAt)
    );
    const filteredTransfers = transfers.filter((t) => inDateRange(t.createdAt));
    const filteredAdjustments = adjustments.filter((a) =>
      inDateRange(a.createdAt)
    );
    const filteredPurchaseReturns = purchaseRets.filter((r) =>
      inDateRange(r.createdAt)
    );

    const valuationByCondition = {
      GOOD: { qty: 0, costValue: 0, retailValue: 0 },
      NEAR_EXPIRY: { qty: 0, costValue: 0, retailValue: 0 },
      DAMAGED: { qty: 0, costValue: 0, retailValue: 0 },
      EXPIRED: { qty: 0, costValue: 0, retailValue: 0 },
      QUARANTINE: { qty: 0, costValue: 0, retailValue: 0 },
      RETURNED: { qty: 0, costValue: 0, retailValue: 0 },
    };

    for (const p of dashboard.balances) {
      valuationByCondition.GOOD.qty = round2(
        valuationByCondition.GOOD.qty + p.goodQuantity
      );
      valuationByCondition.GOOD.costValue = round2(
        valuationByCondition.GOOD.costValue + p.goodQuantity * p.costPrice
      );
      valuationByCondition.GOOD.retailValue = round2(
        valuationByCondition.GOOD.retailValue + p.goodQuantity * p.sellingPrice
      );

      valuationByCondition.NEAR_EXPIRY.qty = round2(
        valuationByCondition.NEAR_EXPIRY.qty + p.nearExpiryQuantity
      );
      valuationByCondition.NEAR_EXPIRY.costValue = round2(
        valuationByCondition.NEAR_EXPIRY.costValue +
          p.nearExpiryQuantity * p.costPrice
      );
      valuationByCondition.NEAR_EXPIRY.retailValue = round2(
        valuationByCondition.NEAR_EXPIRY.retailValue +
          p.nearExpiryQuantity * p.sellingPrice
      );

      valuationByCondition.DAMAGED.qty = round2(
        valuationByCondition.DAMAGED.qty + p.damagedQuantity
      );
      valuationByCondition.DAMAGED.costValue = round2(
        valuationByCondition.DAMAGED.costValue + p.damagedQuantity * p.costPrice
      );

      valuationByCondition.EXPIRED.qty = round2(
        valuationByCondition.EXPIRED.qty + p.expiredQuantity
      );
      valuationByCondition.EXPIRED.costValue = round2(
        valuationByCondition.EXPIRED.costValue + p.expiredQuantity * p.costPrice
      );

      valuationByCondition.QUARANTINE.qty = round2(
        valuationByCondition.QUARANTINE.qty + p.quarantineQuantity
      );
      valuationByCondition.QUARANTINE.costValue = round2(
        valuationByCondition.QUARANTINE.costValue +
          p.quarantineQuantity * p.costPrice
      );

      valuationByCondition.RETURNED.qty = round2(
        valuationByCondition.RETURNED.qty + p.returnedQuantity
      );
      valuationByCondition.RETURNED.costValue = round2(
        valuationByCondition.RETURNED.costValue +
          p.returnedQuantity * p.costPrice
      );
    }

    const expiryHistory = filteredMovements.filter(
      (m) =>
        m.movementType === 'EXPIRY_SWEEP' ||
        m.movementType === 'NEAR_EXPIRY_SWEEP' ||
        m.toConditionCode === 'EXPIRED' ||
        m.toConditionCode === 'NEAR_EXPIRY'
    );

    const discrepancies = filteredAdjustments
      .filter((a) => a.status === 'APPROVED')
      .flatMap((a) =>
        a.items.map((item) => ({
          adjustmentNumber: a.adjustmentNumber,
          date: a.createdAt,
          reason: a.reason,
          productName: item.productName,
          sku: item.sku,
          batchNumber: item.batchNumber,
          conditionName: item.conditionName,
          systemQty: item.systemQty,
          physicalQty: item.physicalQty,
          differenceQty: item.differenceQty,
          approvedByName: a.approvedByName,
        }))
      );

    return {
      summary: dashboard.summary,
      categories: cats,
      currentInventory: dashboard.balances,
      goodStock: dashboard.batches.filter((b) => b.goodQuantity > 0),
      damagedStock: dashboard.batches.filter((b) => b.damagedQuantity > 0),
      expiredStock: dashboard.batches.filter(
        (b) => b.expiredQuantity > 0 || b.isExpired
      ),
      nearExpiryStock: dashboard.batches.filter(
        (b) => b.nearExpiryQuantity > 0
      ),
      quarantineStock: dashboard.batches.filter(
        (b) => b.quarantineQuantity > 0
      ),
      batchInventory: dashboard.batches,
      movements: filteredMovements,
      transfers: filteredTransfers,
      adjustments: filteredAdjustments,
      purchaseReturns: filteredPurchaseReturns,
      expiryHistory,
      valuationByCondition,
      discrepancies,
    };
  } catch (error) {
    throw mapPgError(error, 'Failed to generate stock condition reports.');
  }
}
