import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  batchConditionInventory,
  categories,
  goodsReceipts,
  inventory,
  products,
  purchaseOrders,
  saleBatchAllocations,
  sales,
  stockBatches,
  stockConditions,
  stockMovements,
  storeLocations,
  storeSettings,
  suppliers,
  users,
} from '../db/schema.ts';
import { fmtQty, round2, ServiceError } from '../utils/errors.ts';

export type ConditionCode =
  | 'GOOD'
  | 'DAMAGED'
  | 'EXPIRED'
  | 'NEAR_EXPIRY'
  | 'QUARANTINE'
  | 'RETURNED';

type DbExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

const DEFAULT_CONDITIONS: {
  code: ConditionCode;
  name: string;
  description: string;
  isSellable: boolean;
  colorToken: string;
  sortOrder: number;
}[] = [
  {
    code: 'GOOD',
    name: 'Good Quality',
    description: 'Acceptable selling condition, available for POS checkout.',
    isSellable: true,
    colorToken: 'green',
    sortOrder: 1,
  },
  {
    code: 'NEAR_EXPIRY',
    name: 'Near Expiry',
    description: 'Approaching expiry threshold; eligible for sale only if policy permits.',
    isSellable: true,
    colorToken: 'orange',
    sortOrder: 2,
  },
  {
    code: 'QUARANTINE',
    name: 'Quarantine',
    description: 'Requires quality verification; blocked from POS until approved.',
    isSellable: false,
    colorToken: 'yellow',
    sortOrder: 3,
  },
  {
    code: 'DAMAGED',
    name: 'Damaged',
    description: 'Physically damaged or defective packaging; blocked from POS.',
    isSellable: false,
    colorToken: 'red',
    sortOrder: 4,
  },
  {
    code: 'EXPIRED',
    name: 'Expired',
    description: 'Past expiry date; permanently blocked from POS sale.',
    isSellable: false,
    colorToken: 'dark-red',
    sortOrder: 5,
  },
  {
    code: 'RETURNED',
    name: 'Returned',
    description: 'Returned by customer or supplier pending inspection.',
    isSellable: false,
    colorToken: 'blue',
    sortOrder: 6,
  },
];

const DEFAULT_LOCATIONS = [
  {
    code: 'MAIN_FLOOR',
    name: 'Main Store Floor',
    description: 'Primary retail shelves and backroom storage.',
    isDefault: true,
  },
  {
    code: 'QUARANTINE_ZONE',
    name: 'Quarantine Hold Zone',
    description: 'Isolated inspection hold area.',
    isDefault: false,
  },
  {
    code: 'DAMAGED_BAY',
    name: 'Damaged & Return Bay',
    description: 'Segregated bay for damaged, expired, and supplier-return stock.',
    isDefault: false,
  },
];

function addDaysIso(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Idempotently seeds stock_conditions, store_locations, and backfills any
 * legacy inventory rows into GOOD condition batches so existing data works seamlessly.
 */
export async function ensureStockReferenceData(
  executor: DbExecutor = db
): Promise<{
  conditionByCode: Map<string, typeof stockConditions.$inferSelect>;
  conditionById: Map<number, typeof stockConditions.$inferSelect>;
  defaultLocation: typeof storeLocations.$inferSelect;
}> {
  for (const cond of DEFAULT_CONDITIONS) {
    await executor
      .insert(stockConditions)
      .values(cond)
      .onConflictDoNothing({ target: stockConditions.code });
  }

  for (const loc of DEFAULT_LOCATIONS) {
    await executor
      .insert(storeLocations)
      .values(loc)
      .onConflictDoNothing({ target: storeLocations.code });
  }

  const allConds = await executor
    .select()
    .from(stockConditions)
    .orderBy(stockConditions.sortOrder);
  const allLocs = await executor
    .select()
    .from(storeLocations)
    .orderBy(storeLocations.id);

  const conditionByCode = new Map(allConds.map((c) => [c.code, c]));
  const conditionById = new Map(allConds.map((c) => [c.id, c]));
  const defaultLocation =
    allLocs.find((l) => l.isDefault) || allLocs[0];

  const goodCond = conditionByCode.get('GOOD');
  if (goodCond && defaultLocation) {
    // Backfill any existing product with inventory > 0 that lacks batchConditionInventory entries
    const allInv = await executor.select().from(inventory);
    const existingBalances = await executor
      .select({
        productId: batchConditionInventory.productId,
        batchId: batchConditionInventory.batchId,
      })
      .from(batchConditionInventory);
    const allProds = await executor.select().from(products);
    const existingBatches = await executor.select().from(stockBatches);

    const productsWithConditionBalances = new Set(
      existingBalances.map((b) => b.productId)
    );
    const prodMap = new Map(allProds.map((p) => [p.id, p]));
    const todayStr = new Date().toISOString().slice(0, 10);

    for (const inv of allInv) {
      const qty = Number(inv.quantityOnHand);
      if (qty <= 0 || productsWithConditionBalances.has(inv.productId)) {
        continue;
      }
      const prod = prodMap.get(inv.productId);
      if (!prod) continue;

      let batch = existingBatches.find(
        (b) => b.productId === inv.productId && Number(b.quantityRemaining) > 0
      );

      if (!batch) {
        const insertedBatch = await executor
          .insert(stockBatches)
          .values({
            productId: inv.productId,
            batchNumber: `OPENING-${prod.id}`,
            expiryDate: prod.isExpiryControlled ? '2027-12-31' : '2099-12-31',
            receivedDate: todayStr,
            quantityRemaining: fmtQty(qty),
            initialQty: fmtQty(qty),
            costPrice: prod.costPrice,
            mrp: prod.mrp,
            status: 'ACTIVE',
          })
          .returning();
        batch = insertedBatch[0];
      } else if (Number(batch.initialQty) === 0) {
        await executor
          .update(stockBatches)
          .set({
            initialQty: batch.quantityRemaining,
            receivedDate: batch.receivedDate || todayStr,
            mrp: prod.mrp,
          })
          .where(eq(stockBatches.id, batch.id));
      }

      await executor
        .insert(batchConditionInventory)
        .values({
          productId: inv.productId,
          batchId: batch.id,
          locationId: defaultLocation.id,
          conditionId: goodCond.id,
          quantity: fmtQty(qty),
        })
        .onConflictDoNothing();
    }
  }

  return { conditionByCode, conditionById, defaultLocation };
}

/**
 * Recompute batch quantityRemaining + status and product-level sellable inventory.quantityOnHand
 * inside the active transaction so there is one authoritative source of truth.
 */
export async function syncProductAndBatchSummaries(
  tx: DbExecutor,
  productId: number,
  batchId?: number
) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const settingsRows = await tx.select().from(storeSettings).limit(1);
  const allConds = await tx.select().from(stockConditions);
  const settings = settingsRows[0];
  const allowNearExpirySale = settings?.allowNearExpirySale ?? true;
  const blockExpiredSale = settings?.blockExpiredSale ?? true;

  const sellableConditionIds = new Set(
    allConds
      .filter((c) => {
        if (!c.isActive || !c.isSellable) return false;
        if (c.code === 'NEAR_EXPIRY' && !allowNearExpirySale) return false;
        return true;
      })
      .map((c) => c.id)
  );

  if (batchId) {
    const batchRows = await tx
      .select()
      .from(stockBatches)
      .where(eq(stockBatches.id, batchId))
      .limit(1);
    const batchBalances = await tx
      .select()
      .from(batchConditionInventory)
      .where(eq(batchConditionInventory.batchId, batchId));

    if (batchRows.length > 0) {
      const batch = batchRows[0];
      const totalBatchQty = round2(
        batchBalances.reduce((acc, row) => acc + Number(row.quantity), 0)
      );
      const nextStatus =
        batch.expiryDate < todayStr
          ? 'EXPIRED'
          : totalBatchQty <= 0
            ? 'DEPLETED'
            : 'ACTIVE';

      await tx
        .update(stockBatches)
        .set({
          quantityRemaining: fmtQty(totalBatchQty),
          status: nextStatus,
        })
        .where(eq(stockBatches.id, batchId));
    }
  }

  const prodBalances = await tx
    .select()
    .from(batchConditionInventory)
    .where(eq(batchConditionInventory.productId, productId));
  const prodBatches = await tx
    .select()
    .from(stockBatches)
    .where(eq(stockBatches.productId, productId));

  const batchMap = new Map(prodBatches.map((b) => [b.id, b]));
  const sellableTotal = round2(
    prodBalances.reduce((sum, row) => {
      if (!sellableConditionIds.has(row.conditionId)) return sum;
      const batch = batchMap.get(row.batchId);
      if (blockExpiredSale && batch && batch.expiryDate < todayStr) {
        return sum;
      }
      return sum + Number(row.quantity);
    }, 0)
  );

  const existingInv = await tx
    .select()
    .from(inventory)
    .where(eq(inventory.productId, productId))
    .limit(1);

  if (existingInv.length > 0) {
    await tx
      .update(inventory)
      .set({
        quantityOnHand: fmtQty(sellableTotal),
        updatedAt: new Date(),
      })
      .where(eq(inventory.productId, productId));
  } else {
    await tx.insert(inventory).values({
      productId,
      quantityOnHand: fmtQty(sellableTotal),
      reorderLevel: '10.000',
    });
  }

  return sellableTotal;
}

/**
 * Lock and update a single (productId, batchId, locationId, conditionId) balance row
 * and append an immutable stock_movements ledger entry.
 */
export async function applyConditionStockDelta(
  tx: DbExecutor,
  params: {
    productId: number;
    batchId: number;
    locationId: number;
    conditionId: number;
    delta: number;
    movementType: string;
    referenceType: string;
    referenceId: string;
    reason?: string;
    remarks?: string;
    note?: string;
    createdBy?: number | null;
    approvedBy?: number | null;
    fromConditionId?: number | null;
    toConditionId?: number | null;
  }
) {
  if (params.delta === 0) {
    throw new ServiceError('Stock delta cannot be zero.', 400);
  }

  const locked = await tx
    .select()
    .from(batchConditionInventory)
    .where(
      and(
        eq(batchConditionInventory.productId, params.productId),
        eq(batchConditionInventory.batchId, params.batchId),
        eq(batchConditionInventory.locationId, params.locationId),
        eq(batchConditionInventory.conditionId, params.conditionId)
      )
    )
    .for('update')
    .limit(1);

  const currentQty = locked.length > 0 ? Number(locked[0].quantity) : 0;
  const nextQty = Number((currentQty + params.delta).toFixed(3));

  if (nextQty < 0) {
    throw new ServiceError(
      `Insufficient stock in selected condition. Available: ${currentQty}, Requested deduction: ${Math.abs(params.delta)}.`,
      409
    );
  }

  if (locked.length > 0) {
    await tx
      .update(batchConditionInventory)
      .set({
        quantity: fmtQty(nextQty),
        updatedAt: new Date(),
      })
      .where(eq(batchConditionInventory.id, locked[0].id));
  } else {
    await tx.insert(batchConditionInventory).values({
      productId: params.productId,
      batchId: params.batchId,
      locationId: params.locationId,
      conditionId: params.conditionId,
      quantity: fmtQty(nextQty),
    });
  }

  await tx.insert(stockMovements).values({
    productId: params.productId,
    batchId: params.batchId,
    locationId: params.locationId,
    movementType: params.movementType,
    fromConditionId: params.fromConditionId ?? null,
    toConditionId: params.toConditionId ?? null,
    quantity: fmtQty(params.delta),
    referenceType: params.referenceType,
    referenceId: params.referenceId,
    reason: params.reason || '',
    remarks: params.remarks || '',
    note: params.note || params.reason || '',
    createdBy: params.createdBy ?? null,
    approvedBy: params.approvedBy ?? null,
  });

  await syncProductAndBatchSummaries(tx, params.productId, params.batchId);
  return nextQty;
}

/**
 * Atomically transfer stock between two conditions on the same batch & location
 * with deadlock-safe row locking and business rule enforcement.
 */
export async function executeConditionTransfer(
  tx: DbExecutor,
  params: {
    productId: number;
    batchId: number;
    locationId: number;
    fromConditionId: number;
    toConditionId: number;
    quantity: number;
    movementType?: string;
    referenceType: string;
    referenceId: string;
    reason: string;
    remarks?: string;
    createdBy: number;
    approvedBy?: number | null;
    allowQuarantineRelease?: boolean;
  }
) {
  if (params.quantity <= 0) {
    throw new ServiceError('Transfer quantity must be greater than zero.', 400);
  }
  if (params.fromConditionId === params.toConditionId) {
    throw new ServiceError(
      'Source and destination conditions cannot be identical.',
      400
    );
  }

  const allConds = await tx.select().from(stockConditions);
  const batchRows = await tx
    .select()
    .from(stockBatches)
    .where(eq(stockBatches.id, params.batchId))
    .limit(1);

  if (batchRows.length === 0) {
    throw new ServiceError('Stock batch not found.', 404);
  }

  const condMap = new Map(allConds.map((c) => [c.id, c]));
  const fromCond = condMap.get(params.fromConditionId);
  const toCond = condMap.get(params.toConditionId);
  if (!fromCond || !toCond) {
    throw new ServiceError('Invalid stock condition.', 400);
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const batch = batchRows[0];

  if (
    (fromCond.code === 'EXPIRED' || batch.expiryDate < todayStr) &&
    (toCond.code === 'GOOD' || toCond.code === 'NEAR_EXPIRY')
  ) {
    throw new ServiceError(
      'Expired products or expired batches cannot be moved into sellable stock.',
      400
    );
  }

  if (
    fromCond.code === 'QUARANTINE' &&
    toCond.code === 'GOOD' &&
    !params.allowQuarantineRelease
  ) {
    throw new ServiceError(
      'Quarantine stock requires inspection or manager approval before becoming Good stock.',
      403
    );
  }

  // Deterministic lock ordering to avoid deadlocks on concurrent transfers
  const orderedCondIds = [params.fromConditionId, params.toConditionId].sort(
    (a, b) => a - b
  );
  const lockedRows = await tx
    .select()
    .from(batchConditionInventory)
    .where(
      and(
        eq(batchConditionInventory.productId, params.productId),
        eq(batchConditionInventory.batchId, params.batchId),
        eq(batchConditionInventory.locationId, params.locationId),
        inArray(batchConditionInventory.conditionId, orderedCondIds)
      )
    )
    .for('update');

  const sourceRow = lockedRows.find(
    (r) => r.conditionId === params.fromConditionId
  );
  const destRow = lockedRows.find(
    (r) => r.conditionId === params.toConditionId
  );

  const sourceQty = sourceRow ? Number(sourceRow.quantity) : 0;
  if (sourceQty < params.quantity) {
    throw new ServiceError(
      `Insufficient ${fromCond.name} stock on batch ${batch.batchNumber}. Available: ${sourceQty}.`,
      409
    );
  }

  const nextSourceQty = Number((sourceQty - params.quantity).toFixed(3));
  const nextDestQty = Number(
    ((destRow ? Number(destRow.quantity) : 0) + params.quantity).toFixed(3)
  );

  await tx
    .update(batchConditionInventory)
    .set({ quantity: fmtQty(nextSourceQty), updatedAt: new Date() })
    .where(eq(batchConditionInventory.id, sourceRow!.id));

  if (destRow) {
    await tx
      .update(batchConditionInventory)
      .set({ quantity: fmtQty(nextDestQty), updatedAt: new Date() })
      .where(eq(batchConditionInventory.id, destRow.id));
  } else {
    await tx.insert(batchConditionInventory).values({
      productId: params.productId,
      batchId: params.batchId,
      locationId: params.locationId,
      conditionId: params.toConditionId,
      quantity: fmtQty(nextDestQty),
    });
  }

  await tx.insert(stockMovements).values({
    productId: params.productId,
    batchId: params.batchId,
    locationId: params.locationId,
    movementType: params.movementType || 'CONDITION_TRANSFER',
    fromConditionId: params.fromConditionId,
    toConditionId: params.toConditionId,
    quantity: fmtQty(params.quantity),
    referenceType: params.referenceType,
    referenceId: params.referenceId,
    reason: params.reason,
    remarks: params.remarks || '',
    note: `${fromCond.name} -> ${toCond.name}: ${params.reason}`,
    createdBy: params.createdBy,
    approvedBy: params.approvedBy ?? null,
  });

  await syncProductAndBatchSummaries(tx, params.productId, params.batchId);

  return {
    sourceRemaining: nextSourceQty,
    destinationTotal: nextDestQty,
  };
}

/**
 * Automatically classify expired and near-expiry batches using product/store thresholds.
 * Moves sellable GOOD/NEAR_EXPIRY balances into EXPIRED when past expiryDate,
 * and GOOD balances into NEAR_EXPIRY when within threshold.
 */
export async function sweepExpiryConditions(
  actorUserId?: number,
  targetProductId?: number
) {
  return await db.transaction(async (tx) => {
    const { conditionByCode } = await ensureStockReferenceData(tx);
    const goodCond = conditionByCode.get('GOOD')!;
    const nearCond = conditionByCode.get('NEAR_EXPIRY')!;
    const expCond = conditionByCode.get('EXPIRED')!;

    const settingsRows = await tx.select().from(storeSettings).limit(1);
    const prodRows = targetProductId
      ? await tx.select().from(products).where(eq(products.id, targetProductId))
      : await tx.select().from(products);
    const batchRows = targetProductId
      ? await tx
          .select()
          .from(stockBatches)
          .where(eq(stockBatches.productId, targetProductId))
      : await tx.select().from(stockBatches);
    const balRows = targetProductId
      ? await tx
          .select()
          .from(batchConditionInventory)
          .where(eq(batchConditionInventory.productId, targetProductId))
      : await tx.select().from(batchConditionInventory);

    const settings = settingsRows[0];
    const defaultDays = settings?.defaultNearExpiryDays ?? 30;
    const todayStr = new Date().toISOString().slice(0, 10);
    const prodMap = new Map(prodRows.map((p) => [p.id, p]));
    const batchMap = new Map(batchRows.map((b) => [b.id, b]));

    let expiredMoved = 0;
    let nearExpiryMoved = 0;

    for (const bal of balRows) {
      const qty = Number(bal.quantity);
      if (qty <= 0) continue;
      if (bal.conditionId !== goodCond.id && bal.conditionId !== nearCond.id) {
        continue;
      }

      const prod = prodMap.get(bal.productId);
      const batch = batchMap.get(bal.batchId);
      if (!prod || !batch || !prod.isExpiryControlled) continue;

      if (batch.expiryDate < todayStr) {
        await executeConditionTransfer(tx, {
          productId: bal.productId,
          batchId: bal.batchId,
          locationId: bal.locationId,
          fromConditionId: bal.conditionId,
          toConditionId: expCond.id,
          quantity: qty,
          movementType: 'EXPIRY_SWEEP',
          referenceType: 'EXPIRY_SWEEP',
          referenceId: `EXP-${batch.batchNumber}`,
          reason: `Batch ${batch.batchNumber} expired on ${batch.expiryDate}`,
          createdBy: actorUserId ?? 1,
          approvedBy: actorUserId ?? null,
        });
        expiredMoved += qty;
      } else if (bal.conditionId === goodCond.id) {
        const thresholdDays = prod.nearExpiryDays || defaultDays;
        const thresholdDate = addDaysIso(todayStr, thresholdDays);
        if (batch.expiryDate <= thresholdDate) {
          await executeConditionTransfer(tx, {
            productId: bal.productId,
            batchId: bal.batchId,
            locationId: bal.locationId,
            fromConditionId: goodCond.id,
            toConditionId: nearCond.id,
            quantity: qty,
            movementType: 'NEAR_EXPIRY_SWEEP',
            referenceType: 'EXPIRY_SWEEP',
            referenceId: `NEXP-${batch.batchNumber}`,
            reason: `Batch ${batch.batchNumber} within ${thresholdDays}-day expiry threshold (${batch.expiryDate})`,
            createdBy: actorUserId ?? 1,
            approvedBy: actorUserId ?? null,
          });
          nearExpiryMoved += qty;
        }
      }
    }

    return { expiredMoved, nearExpiryMoved };
  });
}

/**
 * FEFO/FIFO batch allocator for POS checkout.
 * Locks candidate sellable batch_condition_inventory rows (GOOD, and NEAR_EXPIRY if permitted),
 * excludes DAMAGED, EXPIRED, QUARANTINE, RETURNED and expired batches, and deducts atomically.
 */
export async function allocateSellableBatchesForSale(
  tx: DbExecutor,
  params: {
    product: typeof products.$inferSelect;
    quantity: number;
    saleId: number;
    saleItemId: number;
    invoiceNumber: string;
    cashierId: number;
    blockExpiredSale: boolean;
    allowNearExpirySale: boolean;
  }
) {
  const { conditionByCode } = await ensureStockReferenceData(tx);
  const goodCond = conditionByCode.get('GOOD')!;
  const nearCond = conditionByCode.get('NEAR_EXPIRY')!;

  const eligibleConditionIds: number[] = [];
  if (goodCond.isActive && goodCond.isSellable) {
    eligibleConditionIds.push(goodCond.id);
  }
  if (
    params.allowNearExpirySale &&
    nearCond.isActive &&
    nearCond.isSellable
  ) {
    eligibleConditionIds.push(nearCond.id);
  }

  if (eligibleConditionIds.length === 0) {
    throw new ServiceError(
      `No sellable stock condition is configured for ${params.product.name}.`,
      400
    );
  }

  const todayStr = new Date().toISOString().slice(0, 10);

  // Lock all candidate balance rows for this product to prevent concurrent overselling
  const candidateBalances = await tx
    .select()
    .from(batchConditionInventory)
    .where(
      and(
        eq(batchConditionInventory.productId, params.product.id),
        inArray(batchConditionInventory.conditionId, eligibleConditionIds)
      )
    )
    .for('update');

  const nonZeroBalances = candidateBalances.filter(
    (b) => Number(b.quantity) > 0
  );
  if (nonZeroBalances.length === 0) {
    throw new ServiceError(
      `Insufficient sellable stock for ${params.product.name}. Damaged, expired, and quarantined stock cannot be sold.`,
      409
    );
  }

  const batchIds = Array.from(new Set(nonZeroBalances.map((b) => b.batchId)));
  const batchRows = await tx
    .select()
    .from(stockBatches)
    .where(inArray(stockBatches.id, batchIds));
  const batchMap = new Map(batchRows.map((b) => [b.id, b]));

  const useFefo =
    params.product.allocationPolicy === 'FEFO' ||
    (params.product.allocationPolicy === 'AUTO' &&
      params.product.isExpiryControlled);

  const eligibleRows = nonZeroBalances
    .map((bal) => ({ bal, batch: batchMap.get(bal.batchId)! }))
    .filter(({ batch }) => {
      if (!batch) return false;
      if (params.blockExpiredSale && batch.expiryDate < todayStr) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      // Prioritize NEAR_EXPIRY or earliest expiry under FEFO; earliest received under FIFO
      if (useFefo) {
        const expCmp = a.batch.expiryDate.localeCompare(b.batch.expiryDate);
        if (expCmp !== 0) return expCmp;
      }
      const recCmp = (a.batch.receivedDate || '').localeCompare(
        b.batch.receivedDate || ''
      );
      if (recCmp !== 0) return recCmp;
      return a.batch.id - b.batch.id;
    });

  const totalEligible = round2(
    eligibleRows.reduce((sum, item) => sum + Number(item.bal.quantity), 0)
  );
  if (totalEligible < params.quantity) {
    throw new ServiceError(
      `Insufficient sellable stock for ${params.product.name}. Available sellable: ${totalEligible} ${params.product.unit}.`,
      409
    );
  }

  let remaining = params.quantity;
  const allocations: {
    batchId: number;
    conditionId: number;
    quantity: number;
    unitCost: number;
  }[] = [];

  for (const { bal, batch } of eligibleRows) {
    if (remaining <= 0) break;
    const avail = Number(bal.quantity);
    const take = Number(Math.min(avail, remaining).toFixed(3));
    if (take <= 0) continue;

    await applyConditionStockDelta(tx, {
      productId: params.product.id,
      batchId: bal.batchId,
      locationId: bal.locationId,
      conditionId: bal.conditionId,
      delta: -take,
      movementType: 'SALE_OUT',
      fromConditionId: bal.conditionId,
      toConditionId: null,
      referenceType: 'SALE',
      referenceId: params.invoiceNumber,
      reason: `POS Checkout (${useFefo ? 'FEFO' : 'FIFO'})`,
      note: `Sold ${take} from batch ${batch.batchNumber}`,
      createdBy: params.cashierId,
    });

    await tx.insert(saleBatchAllocations).values({
      saleId: params.saleId,
      saleItemId: params.saleItemId,
      productId: params.product.id,
      batchId: bal.batchId,
      conditionId: bal.conditionId,
      quantity: fmtQty(take),
      unitCost: batch.costPrice,
    });

    allocations.push({
      batchId: bal.batchId,
      conditionId: bal.conditionId,
      quantity: take,
      unitCost: Number(batch.costPrice),
    });

    remaining = Number((remaining - take).toFixed(3));
  }

  return allocations;
}

export async function listStockConditions() {
  const { conditionByCode } = await ensureStockReferenceData();
  return Array.from(conditionByCode.values()).sort(
    (a, b) => a.sortOrder - b.sortOrder
  );
}

export async function updateStockCondition(
  userId: number,
  conditionId: number,
  patch: { isSellable?: boolean; isActive?: boolean; description?: string }
) {
  const existing = await db
    .select()
    .from(stockConditions)
    .where(eq(stockConditions.id, conditionId))
    .limit(1);
  if (existing.length === 0) {
    throw new ServiceError('Stock condition not found.', 404);
  }
  const target = existing[0];
  if (
    (target.code === 'EXPIRED' || target.code === 'DAMAGED' || target.code === 'QUARANTINE') &&
    patch.isSellable === true
  ) {
    throw new ServiceError(
      `${target.name} condition cannot be marked sellable.`,
      400
    );
  }

  const updated = await db
    .update(stockConditions)
    .set({
      ...(patch.isSellable !== undefined ? { isSellable: patch.isSellable } : {}),
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
    })
    .where(eq(stockConditions.id, conditionId))
    .returning();

  await db.insert(auditLogs).values({
    userId,
    action: 'UPDATE_STOCK_CONDITION',
    entity: 'stock_conditions',
    entityId: String(conditionId),
    details: `Updated ${target.code} condition policy`,
  });

  // Resync all products when sellability rules change
  const allProds = await db.select({ id: products.id }).from(products);
  for (const p of allProds) {
    await syncProductAndBatchSummaries(db, p.id);
  }

  return updated[0];
}

export async function listStoreLocations() {
  await ensureStockReferenceData();
  return await db.select().from(storeLocations).orderBy(storeLocations.id);
}

export async function getConditionInventoryDashboard(filters?: {
  search?: string;
  productId?: number;
  categoryId?: number;
  brand?: string;
  batchNumber?: string;
  conditionCode?: string;
  supplierId?: number;
  expiryBefore?: string;
  availability?: 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';
}) {
  const { conditionByCode, conditionById } = await ensureStockReferenceData();
  let [
    allProds,
    allCats,
    allInv,
    allBatches,
    allBalances,
    allSuppliers,
    allMovements,
    allUsers,
    allLocations,
    settingsRows,
  ] = await Promise.all([
    db.select().from(products),
    db.select().from(categories),
    db.select().from(inventory),
    db.select().from(stockBatches).orderBy(stockBatches.expiryDate),
    db.select().from(batchConditionInventory),
    db.select().from(suppliers),
    db
      .select()
      .from(stockMovements)
      .orderBy(desc(stockMovements.createdAt))
      .limit(120),
    db.select({ id: users.id, name: users.name }).from(users),
    db.select().from(storeLocations),
    db.select().from(storeSettings).limit(1),
  ]);

  // Automatically classify any newly expired or near-expiry batches when Inventory opens
  const goodCondId = conditionByCode.get('GOOD')?.id;
  const nearCondId = conditionByCode.get('NEAR_EXPIRY')?.id;
  const defaultNearDays = settingsRows[0]?.defaultNearExpiryDays ?? 30;
  const sweepToday = new Date().toISOString().slice(0, 10);
  const sweepProdMap = new Map(allProds.map((p) => [p.id, p]));
  const sweepBatchMap = new Map(allBatches.map((b) => [b.id, b]));

  const needsAutoSweep = allBalances.some((bal) => {
    if (Number(bal.quantity) <= 0) return false;
    if (bal.conditionId !== goodCondId && bal.conditionId !== nearCondId) {
      return false;
    }
    const prod = sweepProdMap.get(bal.productId);
    const batch = sweepBatchMap.get(bal.batchId);
    if (!prod || !batch || !prod.isExpiryControlled) return false;
    if (batch.expiryDate < sweepToday) return true;
    if (bal.conditionId === goodCondId) {
      const thresholdDate = addDaysIso(
        sweepToday,
        prod.nearExpiryDays || defaultNearDays
      );
      if (batch.expiryDate <= thresholdDate) return true;
    }
    return false;
  });

  if (needsAutoSweep) {
    await sweepExpiryConditions();
    [allInv, allBatches, allBalances, allMovements] = await Promise.all([
      db.select().from(inventory),
      db.select().from(stockBatches).orderBy(stockBatches.expiryDate),
      db.select().from(batchConditionInventory),
      db
        .select()
        .from(stockMovements)
        .orderBy(desc(stockMovements.createdAt))
        .limit(120),
    ]);
  }

  const catMap = new Map(allCats.map((c) => [c.id, c.name]));
  const prodMap = new Map(allProds.map((p) => [p.id, p]));
  const invMap = new Map(allInv.map((i) => [i.productId, i]));
  const supMap = new Map(allSuppliers.map((s) => [s.id, s.name]));
  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
  const locMap = new Map(allLocations.map((l) => [l.id, l.name]));
  const batchMap = new Map(allBatches.map((b) => [b.id, b]));
  const settings = settingsRows[0];
  const allowNearExpirySale = settings?.allowNearExpirySale ?? true;
  const blockExpiredSale = settings?.blockExpiredSale ?? true;
  const todayStr = new Date().toISOString().slice(0, 10);

  // Build per-batch condition breakdowns
  const batchCondMap = new Map<number, Record<ConditionCode, number>>();
  const prodCondMap = new Map<number, Record<ConditionCode, number>>();

  const emptyCounts = (): Record<ConditionCode, number> => ({
    GOOD: 0,
    DAMAGED: 0,
    EXPIRED: 0,
    NEAR_EXPIRY: 0,
    QUARANTINE: 0,
    RETURNED: 0,
  });

  for (const bal of allBalances) {
    const qty = Number(bal.quantity);
    if (qty <= 0) continue;
    const cond = conditionById.get(bal.conditionId);
    if (!cond) continue;
    const code = cond.code as ConditionCode;

    if (!batchCondMap.has(bal.batchId)) {
      batchCondMap.set(bal.batchId, emptyCounts());
    }
    const bCounts = batchCondMap.get(bal.batchId)!;
    bCounts[code] = round2((bCounts[code] || 0) + qty);

    if (!prodCondMap.has(bal.productId)) {
      prodCondMap.set(bal.productId, emptyCounts());
    }
    const pCounts = prodCondMap.get(bal.productId)!;
    pCounts[code] = round2((pCounts[code] || 0) + qty);
  }

  // Only products that have entered stock at least once (have a batch or balance) belong in Inventory
  const stockedProductIds = new Set(allBatches.map((b) => b.productId));

  // Overall dashboard KPIs across inventory-tracked products
  const totals = emptyCounts();
  let totalStockQty = 0;
  let stockedActiveProducts = 0;
  let lowStockProducts = 0;
  let outOfStockProducts = 0;

  const productBalances = allProds
    .map((prod) => {
      const counts = prodCondMap.get(prod.id) || emptyCounts();
      const inv = invMap.get(prod.id);
      const reorderLevel = inv ? Number(inv.reorderLevel) : 10;
      const availableSelling = inv ? Number(inv.quantityOnHand) : 0;
      const totalQty = round2(
        counts.GOOD +
          counts.NEAR_EXPIRY +
          counts.DAMAGED +
          counts.EXPIRED +
          counts.QUARANTINE +
          counts.RETURNED
      );

      const hasEnteredInventory =
        stockedProductIds.has(prod.id) || totalQty > 0 || availableSelling > 0;
      if (!hasEnteredInventory) {
        return null;
      }

      if (prod.status === 'active') {
        stockedActiveProducts++;
        if (availableSelling <= 0) outOfStockProducts++;
        if (availableSelling <= reorderLevel) lowStockProducts++;
      }

      totals.GOOD = round2(totals.GOOD + counts.GOOD);
      totals.DAMAGED = round2(totals.DAMAGED + counts.DAMAGED);
      totals.EXPIRED = round2(totals.EXPIRED + counts.EXPIRED);
      totals.NEAR_EXPIRY = round2(totals.NEAR_EXPIRY + counts.NEAR_EXPIRY);
      totals.QUARANTINE = round2(totals.QUARANTINE + counts.QUARANTINE);
      totals.RETURNED = round2(totals.RETURNED + counts.RETURNED);
      totalStockQty = round2(totalStockQty + totalQty);

      return {
        productId: prod.id,
        name: prod.name,
        sku: prod.sku,
        barcode: prod.barcode,
        categoryId: prod.categoryId,
        category: catMap.get(prod.categoryId) || 'General',
        brand: prod.brand,
        unit: prod.unit,
        status: prod.status,
        isExpiryControlled: prod.isExpiryControlled,
        allocationPolicy: prod.allocationPolicy,
        costPrice: Number(prod.costPrice),
        sellingPrice: Number(prod.sellingPrice),
        totalQuantity: totalQty,
        goodQuantity: counts.GOOD,
        nearExpiryQuantity: counts.NEAR_EXPIRY,
        damagedQuantity: counts.DAMAGED,
        expiredQuantity: counts.EXPIRED,
        quarantineQuantity: counts.QUARANTINE,
        returnedQuantity: counts.RETURNED,
        quantityOnHand: availableSelling,
        availableSellingQuantity: availableSelling,
        reorderLevel,
        isLowStock: availableSelling <= reorderLevel,
        isOutOfStock: availableSelling <= 0,
        stockStatus:
          availableSelling <= 0
            ? 'OUT_OF_STOCK'
            : availableSelling <= reorderLevel
              ? 'LOW_STOCK'
              : 'IN_STOCK',
        updatedAt: inv?.updatedAt || prod.updatedAt,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  // Batch-level listing with condition breakdown
  const batchRows = allBatches
    .map((b) => {
      const prod = prodMap.get(b.productId);
      if (!prod) return null;
      const counts = batchCondMap.get(b.id) || emptyCounts();
      const totalQty = round2(
        counts.GOOD +
          counts.NEAR_EXPIRY +
          counts.DAMAGED +
          counts.EXPIRED +
          counts.QUARANTINE +
          counts.RETURNED
      );
      const isExpired = b.expiryDate < todayStr;
      const availableSelling =
        blockExpiredSale && isExpired
          ? 0
          : round2(
              counts.GOOD + (allowNearExpirySale ? counts.NEAR_EXPIRY : 0)
            );

      return {
        id: b.id,
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        barcode: prod.barcode,
        categoryId: prod.categoryId,
        category: catMap.get(prod.categoryId) || 'General',
        brand: prod.brand,
        unit: prod.unit,
        supplierId: b.supplierId,
        supplierName: b.supplierId ? supMap.get(b.supplierId) || 'Supplier' : 'Opening / Manual',
        purchaseOrderId: b.purchaseOrderId,
        grnId: b.grnId,
        batchNumber: b.batchNumber,
        manufacturingDate: b.manufacturingDate || '',
        expiryDate: b.expiryDate,
        receivedDate: b.receivedDate || '',
        costPrice: Number(b.costPrice),
        mrp: Number(b.mrp || prod.mrp),
        initialQty: Number(b.initialQty),
        quantityRemaining: totalQty,
        totalQuantity: totalQty,
        goodQuantity: counts.GOOD,
        nearExpiryQuantity: counts.NEAR_EXPIRY,
        damagedQuantity: counts.DAMAGED,
        expiredQuantity: counts.EXPIRED,
        quarantineQuantity: counts.QUARANTINE,
        returnedQuantity: counts.RETURNED,
        availableSellingQuantity: availableSelling,
        status: b.status,
        isExpired,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  // Apply filters
  const q = filters?.search?.trim().toLowerCase() || '';
  const matchFilter = (item: {
    productId: number;
    categoryId: number;
    brand: string;
    name?: string;
    productName?: string;
    sku: string;
    barcode: string;
    batchNumber?: string;
    supplierId?: number | null;
    expiryDate?: string;
    goodQuantity: number;
    nearExpiryQuantity: number;
    damagedQuantity: number;
    expiredQuantity: number;
    quarantineQuantity: number;
    returnedQuantity: number;
    availableSellingQuantity: number;
  }) => {
    const label = (item.productName || item.name || '').toLowerCase();
    if (q) {
      const hit =
        label.includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        (item.batchNumber || '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    if (filters?.productId && item.productId !== filters.productId) return false;
    if (filters?.categoryId && item.categoryId !== filters.categoryId)
      return false;
    if (
      filters?.brand &&
      item.brand.toLowerCase() !== filters.brand.trim().toLowerCase()
    )
      return false;
    if (
      filters?.batchNumber &&
      !(item.batchNumber || '')
        .toLowerCase()
        .includes(filters.batchNumber.trim().toLowerCase())
    )
      return false;
    if (filters?.supplierId && item.supplierId !== filters.supplierId)
      return false;
    if (
      filters?.expiryBefore &&
      item.expiryDate &&
      item.expiryDate > filters.expiryBefore
    )
      return false;

    if (filters?.conditionCode) {
      const code = filters.conditionCode.toUpperCase();
      if (code === 'GOOD' && item.goodQuantity <= 0) return false;
      if (code === 'DAMAGED' && item.damagedQuantity <= 0) return false;
      if (code === 'EXPIRED' && item.expiredQuantity <= 0) return false;
      if (code === 'NEAR_EXPIRY' && item.nearExpiryQuantity <= 0) return false;
      if (code === 'QUARANTINE' && item.quarantineQuantity <= 0) return false;
      if (code === 'RETURNED' && item.returnedQuantity <= 0) return false;
    }

    if (filters?.availability === 'out_of_stock' && item.availableSellingQuantity > 0)
      return false;
    if (filters?.availability === 'in_stock' && item.availableSellingQuantity <= 0)
      return false;

    return true;
  };

  const productIdsExpiringBefore = new Set<number>();
  if (filters?.expiryBefore) {
    for (const b of batchRows) {
      if (b.totalQuantity > 0 && b.expiryDate <= filters.expiryBefore) {
        productIdsExpiringBefore.add(b.productId);
      }
    }
  }

  const filteredProducts = productBalances
    .filter((p) => {
      if (!matchFilter(p)) return false;
      if (filters?.expiryBefore && !productIdsExpiringBefore.has(p.productId)) {
        return false;
      }
      if (filters?.availability === 'low_stock' && !p.isLowStock) return false;
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const filteredBatches = batchRows.filter((b) => matchFilter(b));

  const movements = allMovements.map((m) => {
    const prod = prodMap.get(m.productId);
    const batch = m.batchId ? batchMap.get(m.batchId) : null;
    const fromCond = m.fromConditionId
      ? conditionById.get(m.fromConditionId)
      : null;
    const toCond = m.toConditionId ? conditionById.get(m.toConditionId) : null;
    return {
      ...m,
      productName: prod?.name || 'Unknown',
      sku: prod?.sku || '-',
      batchNumber: batch?.batchNumber || '-',
      locationName: m.locationId ? locMap.get(m.locationId) || 'Main Store' : 'Main Store',
      fromConditionCode: fromCond?.code || null,
      fromConditionName: fromCond?.name || null,
      toConditionCode: toCond?.code || null,
      toConditionName: toCond?.name || null,
      quantity: Number(m.quantity),
      actorName: m.createdBy ? userMap.get(m.createdBy) || 'Staff' : 'System',
      approverName: m.approvedBy ? userMap.get(m.approvedBy) || 'Manager' : null,
    };
  });

  return {
    summary: {
      totalProducts: stockedActiveProducts,
      totalStockQuantity: totalStockQty,
      goodStock: totals.GOOD,
      damagedStock: totals.DAMAGED,
      expiredStock: totals.EXPIRED,
      nearExpiryStock: totals.NEAR_EXPIRY,
      quarantineStock: totals.QUARANTINE,
      returnedStock: totals.RETURNED,
      lowStockProducts,
      outOfStockProducts,
    },
    conditions: Array.from(conditionByCode.values()),
    locations: allLocations,
    balances: filteredProducts,
    batches: filteredBatches,
    movements,
  };
}

export async function getBatchDetails(batchId: number) {
  const { conditionById } = await ensureStockReferenceData();
  const batchRows = await db
    .select()
    .from(stockBatches)
    .where(eq(stockBatches.id, batchId))
    .limit(1);

  if (batchRows.length === 0) {
    throw new ServiceError('Batch not found.', 404);
  }
  const batch = batchRows[0];

  const [
    prodRows,
    supRows,
    poRows,
    grnRows,
    balRows,
    locRows,
    moveRows,
    saleAllocRows,
    allUsers,
  ] = await Promise.all([
    db.select().from(products).where(eq(products.id, batch.productId)).limit(1),
    batch.supplierId
      ? db.select().from(suppliers).where(eq(suppliers.id, batch.supplierId)).limit(1)
      : Promise.resolve([]),
    batch.purchaseOrderId
      ? db
          .select()
          .from(purchaseOrders)
          .where(eq(purchaseOrders.id, batch.purchaseOrderId))
          .limit(1)
      : Promise.resolve([]),
    batch.grnId
      ? db
          .select()
          .from(goodsReceipts)
          .where(eq(goodsReceipts.id, batch.grnId))
          .limit(1)
      : Promise.resolve([]),
    db
      .select()
      .from(batchConditionInventory)
      .where(eq(batchConditionInventory.batchId, batch.id)),
    db.select().from(storeLocations),
    db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.batchId, batch.id))
      .orderBy(desc(stockMovements.createdAt)),
    db
      .select()
      .from(saleBatchAllocations)
      .where(eq(saleBatchAllocations.batchId, batch.id))
      .orderBy(desc(saleBatchAllocations.createdAt)),
    db.select({ id: users.id, name: users.name }).from(users),
  ]);

  const locMap = new Map(locRows.map((l) => [l.id, l.name]));
  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));

  const saleIds = Array.from(new Set(saleAllocRows.map((a) => a.saleId)));
  const saleRows =
    saleIds.length > 0
      ? await db.select().from(sales).where(inArray(sales.id, saleIds))
      : [];
  const saleMap = new Map(saleRows.map((s) => [s.id, s]));

  const conditions = balRows.map((b) => {
    const cond = conditionById.get(b.conditionId);
    return {
      id: b.id,
      locationId: b.locationId,
      locationName: locMap.get(b.locationId) || 'Main Store',
      conditionId: b.conditionId,
      conditionCode: cond?.code || 'GOOD',
      conditionName: cond?.name || 'Good',
      colorToken: cond?.colorToken || 'green',
      isSellable: cond?.isSellable ?? false,
      quantity: Number(b.quantity),
    };
  });

  const movements = moveRows.map((m) => ({
    ...m,
    quantity: Number(m.quantity),
    fromConditionName: m.fromConditionId
      ? conditionById.get(m.fromConditionId)?.name || null
      : null,
    toConditionName: m.toConditionId
      ? conditionById.get(m.toConditionId)?.name || null
      : null,
    actorName: m.createdBy ? userMap.get(m.createdBy) || 'Staff' : 'System',
    approverName: m.approvedBy ? userMap.get(m.approvedBy) || 'Manager' : null,
  }));

  const salesHistory = saleAllocRows.map((a) => {
    const s = saleMap.get(a.saleId);
    return {
      id: a.id,
      saleId: a.saleId,
      invoiceNumber: s?.invoiceNumber || `SALE-${a.saleId}`,
      quantity: Number(a.quantity),
      unitCost: Number(a.unitCost),
      soldAt: s?.createdAt || a.createdAt,
    };
  });

  return {
    batch: {
      ...batch,
      costPrice: Number(batch.costPrice),
      mrp: Number(batch.mrp),
      initialQty: Number(batch.initialQty),
      quantityRemaining: Number(batch.quantityRemaining),
      product: prodRows[0] || null,
      supplier: supRows[0] || null,
      purchaseOrder: poRows[0] || null,
      grn: grnRows[0] || null,
    },
    conditions,
    movements,
    salesHistory,
  };
}
