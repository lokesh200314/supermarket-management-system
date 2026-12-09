import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  goodsReceiptItems,
  goodsReceipts,
  products,
  purchaseItems,
  purchaseOrders,
  stockBatches,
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
} from './stockConditionService.ts';

export interface GrnItemInput {
  purchaseItemId?: number | null;
  productId: number;
  batchNumber: string;
  manufacturingDate?: string;
  expiryDate?: string;
  purchasePrice: number;
  mrp?: number;
  sellingPrice?: number;
  receivedQty: number;
  acceptedQty: number;
  damagedQty?: number;
  quarantineQty?: number;
  rejectedQty?: number;
  remarks?: string;
  images?: string[];
}

export interface CreateGrnInput {
  supplierId: number;
  purchaseOrderId?: number | null;
  locationId?: number | null;
  supplierInvoiceNo?: string;
  receivedDate?: string;
  remarks?: string;
  status?: 'DRAFT' | 'SUBMITTED';
  items: GrnItemInput[];
}

function addDaysIso(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

async function validateGrnItems(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  items: GrnItemInput[],
  purchaseOrderId?: number | null
) {
  if (!items.length) {
    throw new ServiceError('GRN must contain at least one product line.', 400);
  }

  const productIds = Array.from(new Set(items.map((i) => i.productId)));
  const prodRows = await tx
    .select()
    .from(products)
    .where(inArray(products.id, productIds));
  const prodMap = new Map(prodRows.map((p) => [p.id, p]));

  let poItemMap = new Map<number, typeof purchaseItems.$inferSelect>();
  if (purchaseOrderId) {
    const poItems = await tx
      .select()
      .from(purchaseItems)
      .where(eq(purchaseItems.purchaseOrderId, purchaseOrderId));
    poItemMap = new Map(poItems.map((pi) => [pi.id, pi]));
  }

  for (const item of items) {
    const prod = prodMap.get(item.productId);
    if (!prod) {
      throw new ServiceError(`Product #${item.productId} not found.`, 404);
    }
    if (prod.status !== 'active' && !item.purchaseItemId) {
      throw new ServiceError(
        `Product "${prod.name}" is inactive. Reactivate it before receiving new stock.`,
        400
      );
    }

    const received = Number(item.receivedQty);
    const accepted = Number(item.acceptedQty);
    const damaged = Number(item.damagedQty ?? 0);
    const quarantine = Number(item.quarantineQty ?? 0);
    const rejected = Number(item.rejectedQty ?? 0);

    if (received <= 0) {
      throw new ServiceError(
        `Received quantity for ${prod.name} must be greater than zero.`,
        400
      );
    }
    if (accepted < 0 || damaged < 0 || quarantine < 0 || rejected < 0) {
      throw new ServiceError(
        `Inspection quantities for ${prod.name} cannot be negative.`,
        400
      );
    }

    const breakdownSum = round2(accepted + damaged + quarantine + rejected);
    if (Math.abs(breakdownSum - round2(received)) > 0.005) {
      throw new ServiceError(
        `Quantity mismatch for ${prod.name}: Accepted (${accepted}) + Damaged (${damaged}) + Quarantine (${quarantine}) + Rejected (${rejected}) = ${breakdownSum}, must equal Received (${received}).`,
        400
      );
    }

    if (!item.batchNumber?.trim()) {
      throw new ServiceError(
        `Batch number is required for ${prod.name}.`,
        400
      );
    }

    const effectiveSelling =
      item.sellingPrice !== undefined && item.sellingPrice > 0
        ? item.sellingPrice
        : Number(prod.sellingPrice);
    const effectiveMrp =
      item.mrp !== undefined && item.mrp > 0 ? item.mrp : Number(prod.mrp);

    if (accepted > 0 && effectiveSelling <= 0) {
      throw new ServiceError(
        `Selling price (₹) is required for ${prod.name} when receiving sellable stock.`,
        400
      );
    }
    if (effectiveSelling > 0 && effectiveMrp > 0 && effectiveSelling > effectiveMrp) {
      throw new ServiceError(
        `Selling price (₹${effectiveSelling}) cannot exceed MRP (₹${effectiveMrp}) for ${prod.name}.`,
        400
      );
    }

    if (prod.isExpiryControlled) {
      const exp = item.expiryDate?.trim() || '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) {
        throw new ServiceError(
          `Valid expiry date (YYYY-MM-DD) is required for expiry-controlled product ${prod.name}.`,
          400
        );
      }
      if (item.manufacturingDate && item.manufacturingDate > exp) {
        throw new ServiceError(
          `Manufacturing date cannot be after expiry date for ${prod.name}.`,
          400
        );
      }
    }

    if (item.purchaseItemId) {
      const poItem = poItemMap.get(item.purchaseItemId);
      if (!poItem) {
        throw new ServiceError(
          `Purchase item #${item.purchaseItemId} does not belong to selected Purchase Order.`,
          400
        );
      }
      const remainingOrderable = Number(poItem.orderedQty) - Number(poItem.receivedQty);
      if (received - remainingOrderable > 0.005) {
        throw new ServiceError(
          `Received quantity (${received}) for ${prod.name} exceeds remaining PO quantity (${remainingOrderable}).`,
          400
        );
      }
    }
  }

  return prodMap;
}

export async function listGoodsReceipts() {
  try {
    await ensureStockReferenceData();
    const [
      allGrns,
      allItems,
      allSuppliers,
      allPos,
      allProducts,
      allUsers,
      allLocs,
    ] = await Promise.all([
      db.select().from(goodsReceipts).orderBy(desc(goodsReceipts.createdAt)),
      db.select().from(goodsReceiptItems),
      db.select().from(suppliers),
      db.select().from(purchaseOrders),
      db.select().from(products),
      db.select({ id: users.id, name: users.name }).from(users),
      db.select().from(storeLocations),
    ]);

    const supMap = new Map(allSuppliers.map((s) => [s.id, s.name]));
    const poMap = new Map(allPos.map((p) => [p.id, p.orderNumber]));
    const prodMap = new Map(allProducts.map((p) => [p.id, p]));
    const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
    const locMap = new Map(allLocs.map((l) => [l.id, l.name]));

    return allGrns.map((grn) => {
      const items = allItems
        .filter((i) => i.grnId === grn.id)
        .map((i) => {
          const prod = prodMap.get(i.productId);
          return {
            ...i,
            productName: prod?.name || 'Unknown',
            sku: prod?.sku || '-',
            unit: prod?.unit || 'pcs',
            purchasePrice: Number(i.purchasePrice),
            mrp: Number(i.mrp),
            sellingPrice: Number(i.sellingPrice),
            receivedQty: Number(i.receivedQty),
            acceptedQty: Number(i.acceptedQty),
            damagedQty: Number(i.damagedQty),
            quarantineQty: Number(i.quarantineQty),
            rejectedQty: Number(i.rejectedQty),
            images: parseImagesJson(i.inspectionImagesJson),
          };
        });

      return {
        ...grn,
        supplierName: supMap.get(grn.supplierId) || 'Unknown Supplier',
        poOrderNumber: grn.purchaseOrderId
          ? poMap.get(grn.purchaseOrderId) || null
          : null,
        locationName: locMap.get(grn.locationId) || 'Main Store Floor',
        receivedByName: userMap.get(grn.receivedBy) || 'Staff',
        approvedByName: grn.approvedBy
          ? userMap.get(grn.approvedBy) || 'Manager'
          : null,
        items,
      };
    });
  } catch (error) {
    throw mapPgError(error, 'Failed to fetch goods receipts.');
  }
}

export async function getGoodsReceiptById(grnId: number) {
  const all = await listGoodsReceipts();
  const found = all.find((g) => g.id === grnId);
  if (!found) {
    throw new ServiceError('Goods receipt (GRN) not found.', 404);
  }
  return found;
}

export async function createGoodsReceipt(
  userId: number,
  input: CreateGrnInput
) {
  try {
    const grnId = await db.transaction(async (tx) => {
      const { defaultLocation } = await ensureStockReferenceData(tx);
      const locationId = input.locationId || defaultLocation.id;
      const prodMap = await validateGrnItems(
        tx,
        input.items,
        input.purchaseOrderId
      );

      const grnNumber = `GRN-${Date.now().toString().slice(-6)}`;
      const status = input.status === 'SUBMITTED' ? 'SUBMITTED' : 'DRAFT';
      const receivedDate =
        input.receivedDate?.trim() || new Date().toISOString().slice(0, 10);

      const [created] = await tx
        .insert(goodsReceipts)
        .values({
          grnNumber,
          supplierId: input.supplierId,
          purchaseOrderId: input.purchaseOrderId || null,
          locationId,
          supplierInvoiceNo: input.supplierInvoiceNo?.trim() || '',
          status,
          remarks: input.remarks?.trim() || '',
          receivedDate,
          receivedBy: userId,
          submittedAt: status === 'SUBMITTED' ? new Date() : null,
        })
        .returning();

      for (const item of input.items) {
        const prod = prodMap.get(item.productId)!;
        await tx.insert(goodsReceiptItems).values({
          grnId: created.id,
          purchaseItemId: item.purchaseItemId || null,
          productId: item.productId,
          batchNumber: item.batchNumber.trim(),
          manufacturingDate: item.manufacturingDate?.trim() || '',
          expiryDate:
            item.expiryDate?.trim() ||
            (prod.isExpiryControlled ? '2027-12-31' : '2099-12-31'),
          purchasePrice: fmtMoney(item.purchasePrice),
          mrp: fmtMoney(item.mrp ?? Number(prod.mrp)),
          sellingPrice: fmtMoney(item.sellingPrice ?? Number(prod.sellingPrice)),
          receivedQty: fmtQty(item.receivedQty),
          acceptedQty: fmtQty(item.acceptedQty),
          damagedQty: fmtQty(item.damagedQty ?? 0),
          quarantineQty: fmtQty(item.quarantineQty ?? 0),
          rejectedQty: fmtQty(item.rejectedQty ?? 0),
          remarks: item.remarks?.trim() || '',
          inspectionImagesJson: JSON.stringify(item.images ?? []),
        });
      }

      await tx.insert(auditLogs).values({
        userId,
        action: 'CREATE_GRN',
        entity: 'goods_receipts',
        entityId: String(created.id),
        details: `${grnNumber} (${status}) · ${input.items.length} line item(s)`,
      });

      return created.id;
    });

    return await getGoodsReceiptById(grnId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to create goods receipt.');
  }
}

export async function updateGoodsReceipt(
  userId: number,
  grnId: number,
  input: Partial<CreateGrnInput> & { items?: GrnItemInput[] }
) {
  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(goodsReceipts)
        .where(eq(goodsReceipts.id, grnId))
        .for('update')
        .limit(1);

      if (rows.length === 0) {
        throw new ServiceError('Goods receipt not found.', 404);
      }
      const existing = rows[0];
      if (existing.status !== 'DRAFT' && existing.status !== 'REJECTED') {
        throw new ServiceError(
          `Only DRAFT or REJECTED GRNs can be edited (current status: ${existing.status}).`,
          400
        );
      }

      if (input.items) {
        const prodMap = await validateGrnItems(
          tx,
          input.items,
          input.purchaseOrderId ?? existing.purchaseOrderId
        );
        await tx
          .delete(goodsReceiptItems)
          .where(eq(goodsReceiptItems.grnId, grnId));

        for (const item of input.items) {
          const prod = prodMap.get(item.productId)!;
          await tx.insert(goodsReceiptItems).values({
            grnId,
            purchaseItemId: item.purchaseItemId || null,
            productId: item.productId,
            batchNumber: item.batchNumber.trim(),
            manufacturingDate: item.manufacturingDate?.trim() || '',
            expiryDate:
              item.expiryDate?.trim() ||
              (prod.isExpiryControlled ? '2027-12-31' : '2099-12-31'),
            purchasePrice: fmtMoney(item.purchasePrice),
            mrp: fmtMoney(item.mrp ?? Number(prod.mrp)),
            sellingPrice: fmtMoney(
              item.sellingPrice ?? Number(prod.sellingPrice)
            ),
            receivedQty: fmtQty(item.receivedQty),
            acceptedQty: fmtQty(item.acceptedQty),
            damagedQty: fmtQty(item.damagedQty ?? 0),
            quarantineQty: fmtQty(item.quarantineQty ?? 0),
            rejectedQty: fmtQty(item.rejectedQty ?? 0),
            remarks: item.remarks?.trim() || '',
            inspectionImagesJson: JSON.stringify(item.images ?? []),
          });
        }
      }

      await tx
        .update(goodsReceipts)
        .set({
          ...(input.supplierId ? { supplierId: input.supplierId } : {}),
          ...(input.purchaseOrderId !== undefined
            ? { purchaseOrderId: input.purchaseOrderId }
            : {}),
          ...(input.locationId ? { locationId: input.locationId } : {}),
          ...(input.supplierInvoiceNo !== undefined
            ? { supplierInvoiceNo: input.supplierInvoiceNo.trim() }
            : {}),
          ...(input.receivedDate
            ? { receivedDate: input.receivedDate.trim() }
            : {}),
          ...(input.remarks !== undefined
            ? { remarks: input.remarks.trim() }
            : {}),
          status: input.status || existing.status,
          updatedAt: new Date(),
        })
        .where(eq(goodsReceipts.id, grnId));

      await tx.insert(auditLogs).values({
        userId,
        action: 'UPDATE_GRN',
        entity: 'goods_receipts',
        entityId: String(grnId),
        details: `Updated ${existing.grnNumber}`,
      });
    });

    return await getGoodsReceiptById(grnId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to update goods receipt.');
  }
}

export async function submitGoodsReceipt(userId: number, grnId: number) {
  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(goodsReceipts)
        .where(eq(goodsReceipts.id, grnId))
        .for('update')
        .limit(1);

      if (rows.length === 0) {
        throw new ServiceError('Goods receipt not found.', 404);
      }
      const grn = rows[0];
      if (grn.status === 'SUBMITTED') {
        throw new ServiceError('GRN has already been submitted.', 409);
      }
      if (grn.status === 'APPROVED') {
        throw new ServiceError('GRN is already approved and completed.', 409);
      }

      await tx
        .update(goodsReceipts)
        .set({
          status: 'SUBMITTED',
          submittedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(goodsReceipts.id, grnId));

      await tx.insert(auditLogs).values({
        userId,
        action: 'SUBMIT_GRN',
        entity: 'goods_receipts',
        entityId: String(grnId),
        details: `Submitted ${grn.grnNumber} for approval`,
      });
    });

    return await getGoodsReceiptById(grnId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to submit goods receipt.');
  }
}

/**
 * Approves a SUBMITTED (or DRAFT when authorized direct completion) GRN:
 * - Prevents duplicate stock creation via row lock & status check.
 * - Creates batch records, posts Accepted -> GOOD/NEAR_EXPIRY/EXPIRED,
 *   Damaged -> DAMAGED, Quarantine -> QUARANTINE (Rejected never enters stock).
 * - Updates PO received quantities (supports PARTIAL & RECEIVED PO states).
 */
export async function approveGoodsReceipt(userId: number, grnId: number) {
  try {
    await db.transaction(async (tx) => {
      const { conditionByCode } = await ensureStockReferenceData(tx);
      const goodCond = conditionByCode.get('GOOD')!;
      const nearCond = conditionByCode.get('NEAR_EXPIRY')!;
      const expCond = conditionByCode.get('EXPIRED')!;
      const dmgCond = conditionByCode.get('DAMAGED')!;
      const quarCond = conditionByCode.get('QUARANTINE')!;

      const grnRows = await tx
        .select()
        .from(goodsReceipts)
        .where(eq(goodsReceipts.id, grnId))
        .for('update')
        .limit(1);

      if (grnRows.length === 0) {
        throw new ServiceError('Goods receipt not found.', 404);
      }
      const grn = grnRows[0];

      if (grn.status === 'APPROVED') {
        throw new ServiceError(
          'Duplicate GRN submission blocked: this GRN has already been approved.',
          409
        );
      }
      if (grn.status === 'REJECTED') {
        throw new ServiceError('Cannot approve a rejected GRN.', 400);
      }

      const items = await tx
        .select()
        .from(goodsReceiptItems)
        .where(eq(goodsReceiptItems.grnId, grnId));

      if (items.length === 0) {
        throw new ServiceError('GRN has no items to approve.', 400);
      }

      const settingsRows = await tx.select().from(storeSettings).limit(1);
      const prodRows = await tx
        .select()
        .from(products)
        .where(inArray(products.id, items.map((i) => i.productId)));
      const settings = settingsRows[0];
      const prodMap = new Map(prodRows.map((p) => [p.id, p]));
      const todayStr = new Date().toISOString().slice(0, 10);

      for (const item of items) {
        const prod = prodMap.get(item.productId)!;
        const accepted = Number(item.acceptedQty);
        const damaged = Number(item.damagedQty);
        const quarantine = Number(item.quarantineQty);
        const received = Number(item.receivedQty);
        const rejected = Number(item.rejectedQty);

        const expiryDate =
          item.expiryDate ||
          (prod.isExpiryControlled ? '2027-12-31' : '2099-12-31');
        const initialEnteredQty = round2(accepted + damaged + quarantine);

        const effectiveCost = Number(item.purchasePrice);
        const effectiveMrp =
          Number(item.mrp) > 0 ? Number(item.mrp) : Number(prod.mrp);
        const effectiveSelling =
          Number(item.sellingPrice) > 0
            ? Number(item.sellingPrice)
            : Number(prod.sellingPrice);

        const [batch] = await tx
          .insert(stockBatches)
          .values({
            productId: item.productId,
            supplierId: grn.supplierId,
            purchaseOrderId: grn.purchaseOrderId,
            grnId: grn.id,
            batchNumber: item.batchNumber,
            manufacturingDate: item.manufacturingDate || '',
            expiryDate,
            receivedDate: grn.receivedDate,
            quantityRemaining: fmtQty(initialEnteredQty),
            initialQty: fmtQty(initialEnteredQty),
            costPrice: fmtMoney(effectiveCost),
            mrp: fmtMoney(effectiveMrp),
            status: expiryDate < todayStr ? 'EXPIRED' : 'ACTIVE',
          })
          .returning();

        // Sync product master pricing from the received supplier invoice / MRP / selling price
        const prodPricePatch: Partial<typeof products.$inferInsert> = {
          updatedAt: new Date(),
        };
        if (effectiveCost > 0) prodPricePatch.costPrice = fmtMoney(effectiveCost);
        if (effectiveMrp > 0) prodPricePatch.mrp = fmtMoney(effectiveMrp);
        if (effectiveSelling > 0) {
          prodPricePatch.sellingPrice = fmtMoney(effectiveSelling);
        }
        await tx
          .update(products)
          .set(prodPricePatch)
          .where(eq(products.id, item.productId));

        await tx
          .update(goodsReceiptItems)
          .set({ batchId: batch.id })
          .where(eq(goodsReceiptItems.id, item.id));

        // Classify accepted quantity automatically if already expired or near expiry
        if (accepted > 0) {
          let targetCond = goodCond;
          if (prod.isExpiryControlled) {
            if (expiryDate < todayStr) {
              targetCond = expCond;
            } else {
              const nearDays =
                prod.nearExpiryDays || settings?.defaultNearExpiryDays || 30;
              if (expiryDate <= addDaysIso(todayStr, nearDays)) {
                targetCond = nearCond;
              }
            }
          }

          await applyConditionStockDelta(tx, {
            productId: item.productId,
            batchId: batch.id,
            locationId: grn.locationId,
            conditionId: targetCond.id,
            delta: accepted,
            movementType: 'GRN_IN',
            fromConditionId: null,
            toConditionId: targetCond.id,
            referenceType: 'GRN',
            referenceId: grn.grnNumber,
            reason: `GRN accepted as ${targetCond.name}`,
            remarks: item.remarks || grn.remarks || '',
            createdBy: grn.receivedBy,
            approvedBy: userId,
          });
        }

        if (damaged > 0) {
          await applyConditionStockDelta(tx, {
            productId: item.productId,
            batchId: batch.id,
            locationId: grn.locationId,
            conditionId: dmgCond.id,
            delta: damaged,
            movementType: 'GRN_DAMAGED_IN',
            fromConditionId: null,
            toConditionId: dmgCond.id,
            referenceType: 'GRN',
            referenceId: grn.grnNumber,
            reason: 'Damaged on goods receiving',
            remarks: item.remarks || '',
            createdBy: grn.receivedBy,
            approvedBy: userId,
          });
        }

        if (quarantine > 0) {
          await applyConditionStockDelta(tx, {
            productId: item.productId,
            batchId: batch.id,
            locationId: grn.locationId,
            conditionId: quarCond.id,
            delta: quarantine,
            movementType: 'GRN_QUARANTINE_IN',
            fromConditionId: null,
            toConditionId: quarCond.id,
            referenceType: 'GRN',
            referenceId: grn.grnNumber,
            reason: 'Held in quarantine pending manager release',
            remarks: item.remarks || '',
            createdBy: grn.receivedBy,
            approvedBy: userId,
          });
        }

        // Update linked Purchase Order item received quantity (partial receiving supported)
        if (item.purchaseItemId) {
          const poItemRows = await tx
            .select()
            .from(purchaseItems)
            .where(eq(purchaseItems.id, item.purchaseItemId))
            .for('update')
            .limit(1);

          if (poItemRows.length > 0) {
            const poItem = poItemRows[0];
            const acceptedIntoPo = round2(received - rejected);
            const nextReceived = round2(
              Number(poItem.receivedQty) + acceptedIntoPo
            );
            await tx
              .update(purchaseItems)
              .set({
                receivedQty: fmtQty(
                  Math.min(nextReceived, Number(poItem.orderedQty))
                ),
              })
              .where(eq(purchaseItems.id, poItem.id));
          }
        }
      }

      // Update Purchase Order status (PARTIAL vs RECEIVED)
      if (grn.purchaseOrderId) {
        const allPoItems = await tx
          .select()
          .from(purchaseItems)
          .where(eq(purchaseItems.purchaseOrderId, grn.purchaseOrderId));

        const allFulfilled = allPoItems.every(
          (pi) => Number(pi.receivedQty) + 0.005 >= Number(pi.orderedQty)
        );
        const anyReceived = allPoItems.some(
          (pi) => Number(pi.receivedQty) > 0
        );

        await tx
          .update(purchaseOrders)
          .set({
            status: allFulfilled ? 'RECEIVED' : anyReceived ? 'PARTIAL' : 'ORDERED',
            supplierInvoiceNo:
              grn.supplierInvoiceNo || undefined,
            receivedAt: allFulfilled ? new Date() : null,
          })
          .where(eq(purchaseOrders.id, grn.purchaseOrderId));
      }

      await tx
        .update(goodsReceipts)
        .set({
          status: 'APPROVED',
          approvedBy: userId,
          approvedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(goodsReceipts.id, grn.id));

      await tx.insert(auditLogs).values({
        userId,
        action: 'APPROVE_GRN',
        entity: 'goods_receipts',
        entityId: String(grn.id),
        details: `Approved ${grn.grnNumber} (${items.length} batches created)`,
      });
    });

    return await getGoodsReceiptById(grnId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to approve goods receipt.');
  }
}

export async function rejectGoodsReceipt(
  userId: number,
  grnId: number,
  reason: string
) {
  try {
    if (!reason.trim()) {
      throw new ServiceError('Rejection reason is required.', 400);
    }

    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(goodsReceipts)
        .where(eq(goodsReceipts.id, grnId))
        .for('update')
        .limit(1);

      if (rows.length === 0) {
        throw new ServiceError('Goods receipt not found.', 404);
      }
      const grn = rows[0];
      if (grn.status === 'APPROVED') {
        throw new ServiceError('Cannot reject an already approved GRN.', 400);
      }

      await tx
        .update(goodsReceipts)
        .set({
          status: 'REJECTED',
          rejectionReason: reason.trim(),
          approvedBy: userId,
          approvedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(goodsReceipts.id, grnId));

      await tx.insert(auditLogs).values({
        userId,
        action: 'REJECT_GRN',
        entity: 'goods_receipts',
        entityId: String(grnId),
        details: `Rejected ${grn.grnNumber}: ${reason.trim()}`,
      });
    });

    return await getGoodsReceiptById(grnId);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to reject goods receipt.');
  }
}
