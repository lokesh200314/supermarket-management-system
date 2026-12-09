import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { AddressInfo } from 'node:net';
import { eq, inArray } from 'drizzle-orm';
import { db, pool } from '../db/index.ts';
import {
  auditLogs,
  batchConditionInventory,
  cashSessions,
  categories,
  goodsReceiptItems,
  goodsReceipts,
  inventory,
  payments,
  products,
  purchaseItems,
  purchaseOrders,
  purchaseReturnItems,
  purchaseReturns,
  returnItems,
  returns,
  saleBatchAllocations,
  saleItems,
  sales,
  stockAdjustmentItems,
  stockAdjustments,
  stockBatches,
  stockConditionTransferItems,
  stockConditionTransfers,
  stockMovements,
  storeSettings,
  suppliers,
  users,
} from '../db/schema.ts';
import { apiV1Router } from '../routes/index.ts';
import { ensureStockReferenceData } from '../services/stockConditionService.ts';
import { createLocalAuthToken, hashPassword } from '../utils/localAuth.ts';

let server: ReturnType<express.Express['listen']>;
let baseUrl = '';

const createdUserIds: number[] = [];
const createdCategoryIds: number[] = [];
const createdSupplierIds: number[] = [];
const createdProductIds: number[] = [];
const createdCashSessionIds: number[] = [];

let managerToken = '';
let storekeeperToken = '';
let cashier1Token = '';
let cashier2Token = '';

let testCategoryId = 0;
let testSupplierId = 0;
let goodCondId = 0;
let damagedCondId = 0;
let quarantineCondId = 0;

async function api<T = any>(
  token: string,
  path: string,
  init?: RequestInit
): Promise<{ status: number; body: { success: boolean; message: string; data: T } }> {
  const res = await fetch(`${baseUrl}/api${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });
  const body = (await res.json()) as {
    success: boolean;
    message: string;
    data: T;
  };
  return { status: res.status, body };
}

async function createTestUser(role: string, prefix: string) {
  const uid = `test:${prefix}:${crypto.randomUUID()}`;
  const [u] = await db
    .insert(users)
    .values({
      uid,
      name: `Test ${prefix}`,
      email: `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@test.local`,
      passwordHash: hashPassword('TestPass@123'),
      role,
      status: 'active',
    })
    .returning();
  createdUserIds.push(u.id);
  return {
    user: u,
    token: createLocalAuthToken({ userId: u.id, uid: u.uid, email: u.email }),
  };
}

async function createTestProduct(opts: {
  name: string;
  isExpiryControlled?: boolean;
  allocationPolicy?: 'AUTO' | 'FEFO' | 'FIFO';
  openingStock?: number;
}) {
  const uniq = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 900 + 100)}`;
  const res = await api<{ id: number }>(managerToken, '/products', {
    method: 'POST',
    body: JSON.stringify({
      categoryId: testCategoryId,
      name: opts.name,
      sku: `TSKU-${uniq}`,
      barcode: `890${uniq}`,
      brand: 'TestBrand',
      unit: 'pack',
      hsnCode: '1006',
      gstRate: 5,
      costPrice: 80,
      sellingPrice: 100,
      mrp: 110,
      openingStock: opts.openingStock ?? 0,
      reorderLevel: 5,
      isExpiryControlled: opts.isExpiryControlled ?? true,
      allocationPolicy: opts.allocationPolicy ?? 'AUTO',
    }),
  });
  assert.equal(res.status, 201, res.body.message);
  createdProductIds.push(res.body.data.id);
  return res.body.data.id;
}

describe('Stock Condition Management & Quality Inspection End-to-End Tests', () => {
  before(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api', apiV1Router);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const { conditionByCode } = await ensureStockReferenceData();
    goodCondId = conditionByCode.get('GOOD')!.id;
    damagedCondId = conditionByCode.get('DAMAGED')!.id;
    quarantineCondId = conditionByCode.get('QUARANTINE')!.id;

    const [mgr, sk, c1, c2] = await Promise.all([
      createTestUser('manager', 'mgr'),
      createTestUser('storekeeper', 'sk'),
      createTestUser('cashier', 'cash1'),
      createTestUser('cashier', 'cash2'),
    ]);
    managerToken = mgr.token;
    storekeeperToken = sk.token;
    cashier1Token = c1.token;
    cashier2Token = c2.token;

    const [cat] = await db
      .insert(categories)
      .values({
        name: `Test Cat ${Date.now()}`,
        description: 'Automated test category',
      })
      .returning();
    testCategoryId = cat.id;
    createdCategoryIds.push(cat.id);

    const [sup] = await db
      .insert(suppliers)
      .values({
        name: `Test Supplier ${Date.now()}`,
        phone: `99${Date.now().toString().slice(-8)}`,
      })
      .returning();
    testSupplierId = sup.id;
    createdSupplierIds.push(sup.id);

    // Open cash sessions for both cashiers
    for (const token of [cashier1Token, cashier2Token]) {
      const sRes = await api<{ id: number }>(token, '/pos/sessions/open', {
        method: 'POST',
        body: JSON.stringify({ registerName: 'Test Counter', openingCash: 500 }),
      });
      assert.equal(sRes.status, 201);
      createdCashSessionIds.push(sRes.body.data.id);
    }
  });

  after(async () => {
    try {
      if (createdProductIds.length > 0) {
        const batches = await db
          .select({ id: stockBatches.id })
          .from(stockBatches)
          .where(inArray(stockBatches.productId, createdProductIds));
        const batchIds = batches.map((b) => b.id);

        const saleAllocs = await db
          .select({ saleId: saleBatchAllocations.saleId })
          .from(saleBatchAllocations)
          .where(inArray(saleBatchAllocations.productId, createdProductIds));
        const saleIds = Array.from(new Set(saleAllocs.map((a) => a.saleId)));

        if (saleIds.length > 0) {
          const retRows = await db
            .select({ id: returns.id })
            .from(returns)
            .where(inArray(returns.saleId, saleIds));
          const retIds = retRows.map((r) => r.id);
          if (retIds.length > 0) {
            await db.delete(returnItems).where(inArray(returnItems.returnId, retIds));
            await db.delete(returns).where(inArray(returns.id, retIds));
          }
          await db.delete(saleBatchAllocations).where(inArray(saleBatchAllocations.saleId, saleIds));
          await db.delete(payments).where(inArray(payments.saleId, saleIds));
          await db.delete(saleItems).where(inArray(saleItems.saleId, saleIds));
          await db.delete(sales).where(inArray(sales.id, saleIds));
        }

        await db
          .delete(stockConditionTransferItems)
          .where(inArray(stockConditionTransferItems.productId, createdProductIds));
        await db
          .delete(stockAdjustmentItems)
          .where(inArray(stockAdjustmentItems.productId, createdProductIds));
        await db
          .delete(purchaseReturnItems)
          .where(inArray(purchaseReturnItems.productId, createdProductIds));
        await db
          .delete(goodsReceiptItems)
          .where(inArray(goodsReceiptItems.productId, createdProductIds));
        await db
          .delete(purchaseItems)
          .where(inArray(purchaseItems.productId, createdProductIds));
        await db
          .delete(batchConditionInventory)
          .where(inArray(batchConditionInventory.productId, createdProductIds));
        await db
          .delete(stockMovements)
          .where(inArray(stockMovements.productId, createdProductIds));
        await db
          .delete(inventory)
          .where(inArray(inventory.productId, createdProductIds));
        if (batchIds.length > 0) {
          await db.delete(stockBatches).where(inArray(stockBatches.id, batchIds));
        }
        await db.delete(products).where(inArray(products.id, createdProductIds));
      }

      if (createdUserIds.length > 0) {
        await db.delete(auditLogs).where(inArray(auditLogs.userId, createdUserIds));
        await db
          .delete(stockConditionTransfers)
          .where(inArray(stockConditionTransfers.requestedBy, createdUserIds));
        await db
          .delete(stockAdjustments)
          .where(inArray(stockAdjustments.requestedBy, createdUserIds));
        await db
          .delete(purchaseReturns)
          .where(inArray(purchaseReturns.createdBy, createdUserIds));
        await db
          .delete(goodsReceipts)
          .where(inArray(goodsReceipts.receivedBy, createdUserIds));
        await db
          .delete(purchaseOrders)
          .where(inArray(purchaseOrders.createdBy, createdUserIds));
        if (createdCashSessionIds.length > 0) {
          await db
            .delete(cashSessions)
            .where(inArray(cashSessions.id, createdCashSessionIds));
        }
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      if (createdSupplierIds.length > 0) {
        await db.delete(suppliers).where(inArray(suppliers.id, createdSupplierIds));
      }
      if (createdCategoryIds.length > 0) {
        await db.delete(categories).where(inArray(categories.id, createdCategoryIds));
      }
    } finally {
      server?.close();
      await pool.end();
    }
  });

  it('Scenario 1 & 9: Normal GRN receiving (90 Good, 10 Damaged) & Duplicate GRN prevention', async () => {
    const productId = await createTestProduct({ name: 'Basmati Rice 1KG' });

    const grnCreate = await api<any>(storekeeperToken, '/goods-receipts', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: testSupplierId,
        status: 'SUBMITTED',
        items: [
          {
            productId,
            batchNumber: 'RICE-001',
            expiryDate: '2027-10-01',
            purchasePrice: 80,
            receivedQty: 100,
            acceptedQty: 90,
            damagedQty: 10,
            quarantineQty: 0,
            rejectedQty: 0,
          },
        ],
      }),
    });
    assert.equal(grnCreate.status, 201);
    const grnId = grnCreate.body.data.id;

    // Cashier must NOT be allowed to approve GRN (RBAC)
    const cashierApprove = await api(
      cashier1Token,
      `/goods-receipts/${grnId}/approve`,
      { method: 'POST' }
    );
    assert.equal(cashierApprove.status, 403);

    // Manager approves GRN
    const approve1 = await api(
      managerToken,
      `/goods-receipts/${grnId}/approve`,
      { method: 'POST' }
    );
    assert.equal(approve1.status, 200);

    // Duplicate GRN approval must fail with 409 and NOT duplicate stock
    const approve2 = await api(
      managerToken,
      `/goods-receipts/${grnId}/approve`,
      { method: 'POST' }
    );
    assert.equal(approve2.status, 409);

    const invRes = await api<any>(managerToken, `/inventory/${productId}`);
    assert.equal(invRes.status, 200);
    assert.equal(invRes.body.data.product.totalQuantity, 100);
    assert.equal(invRes.body.data.product.goodQuantity, 90);
    assert.equal(invRes.body.data.product.damagedQuantity, 10);
    assert.equal(invRes.body.data.product.availableSellingQuantity, 90);
  });

  it('Scenario 2 & 3: Stock Condition Transfer (90->85 Good, 10->15 Damaged) & Invalid Transfer rejection', async () => {
    const productId = await createTestProduct({ name: 'Sugar 1KG' });

    const grn = await api<any>(storekeeperToken, '/goods-receipts', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: testSupplierId,
        status: 'SUBMITTED',
        items: [
          {
            productId,
            batchNumber: 'SUG-01',
            expiryDate: '2027-09-01',
            purchasePrice: 40,
            receivedQty: 100,
            acceptedQty: 90,
            damagedQty: 10,
          },
        ],
      }),
    });
    await api(managerToken, `/goods-receipts/${grn.body.data.id}/approve`, {
      method: 'POST',
    });

    const invBefore = await api<any>(managerToken, `/inventory/${productId}`);
    const batchId = invBefore.body.data.batches[0].id;

    // Valid transfer: 5 Good -> Damaged
    const trCreate = await api<any>(
      storekeeperToken,
      '/stock-condition-transfers',
      {
        method: 'POST',
        body: JSON.stringify({
          reason: '5 packets torn during shelving',
          items: [
            {
              productId,
              batchId,
              fromConditionId: goodCondId,
              toConditionId: damagedCondId,
              quantity: 5,
            },
          ],
        }),
      }
    );
    assert.equal(trCreate.status, 201);

    const trApprove = await api(
      managerToken,
      `/stock-condition-transfers/${trCreate.body.data.id}/approve`,
      { method: 'POST' }
    );
    assert.equal(trApprove.status, 200);

    const invAfter = await api<any>(managerToken, `/inventory/${productId}`);
    assert.equal(invAfter.body.data.product.goodQuantity, 85);
    assert.equal(invAfter.body.data.product.damagedQuantity, 15);
    assert.equal(invAfter.body.data.product.totalQuantity, 100);

    // Scenario 3: Invalid transfer (try transferring 200 > 85 Good)
    const invalidTr = await api(
      storekeeperToken,
      '/stock-condition-transfers',
      {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Invalid quantity test',
          items: [
            {
              productId,
              batchId,
              fromConditionId: goodCondId,
              toConditionId: damagedCondId,
              quantity: 200,
            },
          ],
        }),
      }
    );
    assert.equal(invalidTr.status, 409);

    const invUnchanged = await api<any>(managerToken, `/inventory/${productId}`);
    assert.equal(invUnchanged.body.data.product.goodQuantity, 85);
  });

  it('Scenario 4: Expired products are blocked from POS sale', async () => {
    const productId = await createTestProduct({ name: 'Fresh Paneer 200g' });

    const grn = await api<any>(storekeeperToken, '/goods-receipts', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: testSupplierId,
        status: 'SUBMITTED',
        items: [
          {
            productId,
            batchNumber: 'PAN-EXP',
            expiryDate: '2024-01-01',
            purchasePrice: 60,
            receivedQty: 10,
            acceptedQty: 10,
          },
        ],
      }),
    });
    await api(managerToken, `/goods-receipts/${grn.body.data.id}/approve`, {
      method: 'POST',
    });

    const invRes = await api<any>(managerToken, `/inventory/${productId}`);
    assert.equal(invRes.body.data.product.expiredQuantity, 10);
    assert.equal(invRes.body.data.product.availableSellingQuantity, 0);

    const saleRes = await api(cashier1Token, '/sales/checkout', {
      method: 'POST',
      body: JSON.stringify({
        idempotencyKey: `pos-exp-${crypto.randomUUID()}`,
        items: [{ productId, quantity: 1 }],
        payments: [{ method: 'CASH', amount: 100 }],
      }),
    });
    assert.equal(saleRes.status, 409);
  });

  it('Scenario 5: Quarantine approval via Condition Transfer (10 Quar -> 7 Good, 3 Quar)', async () => {
    const productId = await createTestProduct({ name: 'Olive Oil 500ml' });

    const grn = await api<any>(storekeeperToken, '/goods-receipts', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: testSupplierId,
        status: 'SUBMITTED',
        items: [
          {
            productId,
            batchNumber: 'OIL-Q1',
            expiryDate: '2027-11-01',
            purchasePrice: 300,
            receivedQty: 10,
            acceptedQty: 0,
            quarantineQty: 10,
          },
        ],
      }),
    });
    await api(managerToken, `/goods-receipts/${grn.body.data.id}/approve`, {
      method: 'POST',
    });

    const invBefore = await api<any>(managerToken, `/inventory/${productId}`);
    assert.equal(invBefore.body.data.product.quarantineQuantity, 10);
    assert.equal(invBefore.body.data.product.availableSellingQuantity, 0);
    const batchId = invBefore.body.data.batches[0].id;

    const transfer = await api<any>(
      storekeeperToken,
      '/stock-condition-transfers',
      {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Lab seal check passed for 7 bottles',
          items: [
            {
              productId,
              batchId,
              fromConditionId: quarantineCondId,
              toConditionId: goodCondId,
              quantity: 7,
            },
          ],
        }),
      }
    );
    assert.equal(transfer.status, 201);

    const approveTransfer = await api(
      managerToken,
      `/stock-condition-transfers/${transfer.body.data.id}/approve`,
      { method: 'POST' }
    );
    assert.equal(approveTransfer.status, 200);

    const invAfter = await api<any>(managerToken, `/inventory/${productId}`);
    assert.equal(invAfter.body.data.product.goodQuantity, 7);
    assert.equal(invAfter.body.data.product.quarantineQuantity, 3);
    assert.equal(invAfter.body.data.product.availableSellingQuantity, 7);
  });

  it('Scenario 6 & FEFO & Return Inspection: POS sells 10 of 90 Good (FEFO order) & Customer Return goes to RETURNED', async () => {
    const productId = await createTestProduct({
      name: 'Organic Milk 1L',
      allocationPolicy: 'FEFO',
    });

    // Receive Batch A (earlier expiry, 5 units) and Batch B (later expiry, 85 units)
    const grn = await api<any>(storekeeperToken, '/goods-receipts', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: testSupplierId,
        status: 'SUBMITTED',
        items: [
          {
            productId,
            batchNumber: 'MILK-EARLY',
            expiryDate: '2027-02-01',
            purchasePrice: 50,
            receivedQty: 5,
            acceptedQty: 5,
          },
          {
            productId,
            batchNumber: 'MILK-LATE',
            expiryDate: '2027-08-01',
            purchasePrice: 50,
            receivedQty: 85,
            acceptedQty: 85,
          },
        ],
      }),
    });
    await api(managerToken, `/goods-receipts/${grn.body.data.id}/approve`, {
      method: 'POST',
    });

    const saleRes = await api<any>(cashier1Token, '/sales/checkout', {
      method: 'POST',
      body: JSON.stringify({
        idempotencyKey: `pos-fefo-${crypto.randomUUID()}`,
        items: [{ productId, quantity: 10 }],
        payments: [{ method: 'CASH', amount: 1000 }],
      }),
    });
    assert.equal(saleRes.status, 201);

    const invAfterSale = await api<any>(managerToken, `/inventory/${productId}`);
    assert.equal(invAfterSale.body.data.product.goodQuantity, 80);
    const earlyBatch = invAfterSale.body.data.batches.find(
      (b: any) => b.batchNumber === 'MILK-EARLY'
    );
    const lateBatch = invAfterSale.body.data.batches.find(
      (b: any) => b.batchNumber === 'MILK-LATE'
    );
    // FEFO must deplete MILK-EARLY completely (5 -> 0) and take 5 from MILK-LATE (85 -> 80)
    assert.equal(earlyBatch.goodQuantity, 0);
    assert.equal(lateBatch.goodQuantity, 80);

    // Capture dashboard revenue before return
    const dashBefore = await api<{
      kpis: { todaySales: number; totalSales: number; totalRefunds: number };
      paymentTotals: { CASH: number };
    }>(managerToken, '/dashboard');

    // Customer returns 2 units: must land in RETURNED condition, NOT immediately in GOOD
    const saleId = saleRes.body.data.id;
    const saleItemId = saleRes.body.data.items[0].id;
    const retRes = await api(cashier1Token, `/sales/${saleId}/returns`, {
      method: 'POST',
      body: JSON.stringify({
        reason: 'Customer bought extra',
        refundMethod: 'CASH',
        restock: true,
        items: [{ saleItemId, quantity: 2 }],
      }),
    });
    assert.equal(retRes.status, 201);

    const invAfterReturn = await api<any>(managerToken, `/inventory/${productId}`);
    assert.equal(invAfterReturn.body.data.product.goodQuantity, 80);
    assert.equal(invAfterReturn.body.data.product.returnedQuantity, 2);

    // Dashboard todaySales, totalSales & CASH totals must reduce by ₹200 refund
    const dashAfter = await api<{
      kpis: { todaySales: number; totalSales: number; totalRefunds: number };
      paymentTotals: { CASH: number };
    }>(managerToken, '/dashboard');
    assert.equal(
      Number((dashBefore.body.data.kpis.todaySales - dashAfter.body.data.kpis.todaySales).toFixed(2)),
      200
    );
    assert.equal(
      Number((dashBefore.body.data.kpis.totalSales - dashAfter.body.data.kpis.totalSales).toFixed(2)),
      200
    );
    assert.equal(
      Number((dashBefore.body.data.paymentTotals.CASH - dashAfter.body.data.paymentTotals.CASH).toFixed(2)),
      200
    );

    // Returning more than remaining 8 units must fail with 400
    const overRetRes = await api(cashier1Token, `/sales/${saleId}/returns`, {
      method: 'POST',
      body: JSON.stringify({
        reason: 'Over return attempt',
        refundMethod: 'CASH',
        restock: true,
        items: [{ saleItemId, quantity: 9 }],
      }),
    });
    assert.equal(overRetRes.status, 400);

    // Direct Good Quality return adds immediately to GOOD sellable stock (80 -> 81)
    const damagedBefore = invAfterReturn.body.data.product.damagedQuantity;
    const goodRetRes = await api(cashier1Token, `/sales/${saleId}/returns`, {
      method: 'POST',
      body: JSON.stringify({
        reason: 'Sealed good item returned',
        refundMethod: 'CASH',
        restock: true,
        returnCondition: 'GOOD',
        items: [{ saleItemId, quantity: 1 }],
      }),
    });
    assert.equal(goodRetRes.status, 201);

    // Direct Damaged return adds immediately to DAMAGED stock (+1)
    const dmgRetRes = await api(cashier1Token, `/sales/${saleId}/returns`, {
      method: 'POST',
      body: JSON.stringify({
        reason: 'Crushed pack returned',
        refundMethod: 'CASH',
        restock: true,
        returnCondition: 'DAMAGED',
        items: [{ saleItemId, quantity: 1 }],
      }),
    });
    assert.equal(dmgRetRes.status, 201);

    const invAfterDirectReturns = await api<any>(
      managerToken,
      `/inventory/${productId}`
    );
    assert.equal(invAfterDirectReturns.body.data.product.goodQuantity, 81);
    assert.equal(
      invAfterDirectReturns.body.data.product.damagedQuantity,
      damagedBefore + 1
    );
  });

  it('Scenario 7: Purchase Return deducts Damaged stock (10 -> 5)', async () => {
    const productId = await createTestProduct({ name: 'Pasta Box 500g' });

    const grn = await api<any>(storekeeperToken, '/goods-receipts', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: testSupplierId,
        status: 'SUBMITTED',
        items: [
          {
            productId,
            batchNumber: 'PAS-01',
            expiryDate: '2027-12-01',
            purchasePrice: 70,
            receivedQty: 20,
            acceptedQty: 10,
            damagedQty: 10,
          },
        ],
      }),
    });
    await api(managerToken, `/goods-receipts/${grn.body.data.id}/approve`, {
      method: 'POST',
    });

    const invBefore = await api<any>(managerToken, `/inventory/${productId}`);
    const batchId = invBefore.body.data.batches[0].id;

    const prRes = await api<any>(managerToken, '/purchase-returns', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: testSupplierId,
        grnId: grn.body.data.id,
        reason: 'Crushed cartons returned to supplier',
        creditNoteNo: 'CN-TEST-01',
        items: [
          {
            productId,
            batchId,
            conditionId: damagedCondId,
            quantity: 5,
            unitCost: 70,
          },
        ],
      }),
    });
    assert.equal(prRes.status, 201);

    await api(managerToken, `/purchase-returns/${prRes.body.data.id}/approve`, {
      method: 'POST',
    });
    const compRes = await api(
      managerToken,
      `/purchase-returns/${prRes.body.data.id}/complete`,
      { method: 'POST', body: JSON.stringify({ refundStatus: 'REFUNDED' }) }
    );
    assert.equal(compRes.status, 200);

    const invAfter = await api<any>(managerToken, `/inventory/${productId}`);
    assert.equal(invAfter.body.data.product.damagedQuantity, 5);
    assert.equal(invAfter.body.data.product.goodQuantity, 10);
  });

  it('Scenario 8: Concurrent POS sales of last unit cannot oversell', async () => {
    const productId = await createTestProduct({
      name: 'Limited Saffron Pack',
      openingStock: 1,
    });

    const [res1, res2] = await Promise.all([
      api(cashier1Token, '/sales/checkout', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: `conc-1-${crypto.randomUUID()}`,
          items: [{ productId, quantity: 1 }],
          payments: [{ method: 'CASH', amount: 100 }],
        }),
      }),
      api(cashier2Token, '/sales/checkout', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: `conc-2-${crypto.randomUUID()}`,
          items: [{ productId, quantity: 1 }],
          payments: [{ method: 'CASH', amount: 100 }],
        }),
      }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    const invAfter = await api<any>(managerToken, `/inventory/${productId}`);
    assert.equal(invAfter.body.data.product.goodQuantity, 0);
    assert.equal(invAfter.body.data.product.availableSellingQuantity, 0);
  });

  it('Scenario 10: Stock Adjustment remains unchanged while pending, blocks self-approval, updates on approval', async () => {
    const productId = await createTestProduct({
      name: 'Coffee Jar 200g',
      openingStock: 100,
    });

    const invBefore = await api<any>(managerToken, `/inventory/${productId}`);
    const batchId = invBefore.body.data.batches[0].id;

    const adjRes = await api<any>(storekeeperToken, '/stock-adjustments', {
      method: 'POST',
      body: JSON.stringify({
        status: 'PENDING',
        reason: 'Physical stock mismatch',
        items: [
          {
            productId,
            batchId,
            conditionId: goodCondId,
            physicalQty: 95,
          },
        ],
      }),
    });
    assert.equal(adjRes.status, 201);
    const adjId = adjRes.body.data.id;

    // While pending, stock must remain 100
    const invPending = await api<any>(managerToken, `/inventory/${productId}`);
    assert.equal(invPending.body.data.product.goodQuantity, 100);

    // Self-approval test: temporarily enforce allowSelfApproval=false and restore afterwards
    const settingsRows = await db.select().from(storeSettings).limit(1);
    const originalAllowSelf = settingsRows[0]?.allowSelfApproval ?? false;
    if (settingsRows[0]) {
      await db
        .update(storeSettings)
        .set({ allowSelfApproval: false })
        .where(eq(storeSettings.id, settingsRows[0].id));
    }

    try {
      const selfAdj = await api<any>(managerToken, '/stock-adjustments', {
        method: 'POST',
        body: JSON.stringify({
          status: 'PENDING',
          reason: 'Inventory counting correction',
          items: [
            { productId, batchId, conditionId: goodCondId, physicalQty: 98 },
          ],
        }),
      });
      const selfApprove = await api(
        managerToken,
        `/stock-adjustments/${selfAdj.body.data.id}/approve`,
        { method: 'POST' }
      );
      assert.equal(selfApprove.status, 403);
    } finally {
      if (settingsRows[0]) {
        await db
          .update(storeSettings)
          .set({ allowSelfApproval: originalAllowSelf })
          .where(eq(storeSettings.id, settingsRows[0].id));
      }
    }

    // Manager approves storekeeper's adjustment request
    const approveRes = await api(
      managerToken,
      `/stock-adjustments/${adjId}/approve`,
      { method: 'POST' }
    );
    assert.equal(approveRes.status, 200);

    const invAfter = await api<any>(managerToken, `/inventory/${productId}`);
    assert.equal(invAfter.body.data.product.goodQuantity, 95);
    assert.equal(invAfter.body.data.product.availableSellingQuantity, 95);
  });

  it('Scenario 11: Product delete succeeds when unused in flow and blocks (409) once sold', async () => {
    const unusedProductId = await createTestProduct({
      name: 'Unused Temp Item',
      openingStock: 12,
    });

    const listBefore = await api<Array<{ id: number; canDelete: boolean }>>(
      managerToken,
      '/products?includeInactive=true'
    );
    const unusedItem = listBefore.body.data.find((p) => p.id === unusedProductId);
    assert.equal(unusedItem?.canDelete, true);

    const delOk = await api(managerToken, `/products/${unusedProductId}`, {
      method: 'DELETE',
    });
    assert.equal(delOk.status, 200);

    const listAfter = await api<Array<{ id: number }>>(
      managerToken,
      '/products?includeInactive=true'
    );
    assert.equal(
      listAfter.body.data.some((p) => p.id === unusedProductId),
      false
    );

    // Product with a POS sale must be blocked from permanent deletion (409)
    const soldProductId = await createTestProduct({
      name: 'Flow Used Item',
      openingStock: 5,
    });
    const saleRes = await api(cashier1Token, '/sales/checkout', {
      method: 'POST',
      body: JSON.stringify({
        idempotencyKey: `del-flow-${crypto.randomUUID()}`,
        items: [{ productId: soldProductId, quantity: 1 }],
        payments: [{ method: 'CASH', amount: 100 }],
      }),
    });
    assert.equal(saleRes.status, 201);

    const listSold = await api<
      Array<{ id: number; canDelete: boolean; deleteBlockReason: string | null }>
    >(managerToken, '/products?includeInactive=true');
    const soldEntry = listSold.body.data.find((p) => p.id === soldProductId);
    assert.equal(soldEntry?.canDelete, false);
    assert.match(soldEntry?.deleteBlockReason || '', /POS Sales/);

    const delBlocked = await api(managerToken, `/products/${soldProductId}`, {
      method: 'DELETE',
    });
    assert.equal(delBlocked.status, 409);

    // Soft deactivation must still work cleanly
    const deactivateRes = await api(
      managerToken,
      `/products/${soldProductId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: 'inactive' }),
      }
    );
    assert.equal(deactivateRes.status, 200);
  });

  it('Scenario 12: Catalog starts with 0 prices, PO with 0 rate, GRN sets Cost/MRP/Selling and syncs to Product & POS', async () => {
    const uniq = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 900 + 100)}`;
    const prodRes = await api<{ id: number; sellingPrice: string }>(
      managerToken,
      '/products',
      {
        method: 'POST',
        body: JSON.stringify({
          categoryId: testCategoryId,
          name: 'Good Day Biscuit 100g',
          sku: `BIS-${uniq}`,
          barcode: `890${uniq}`,
          brand: 'Britannia',
          unit: 'pack',
          hsnCode: '1905',
          gstRate: 18,
          costPrice: 0,
          sellingPrice: 0,
          mrp: 0,
          openingStock: 0,
          reorderLevel: 10,
          isExpiryControlled: true,
        }),
      }
    );
    assert.equal(prodRes.status, 201);
    const productId = prodRes.body.data.id;
    createdProductIds.push(productId);

    // Before GRN / stock arrives, catalog-only product must NOT appear in Inventory
    const invBeforeStock = await api<{
      balances: Array<{ productId: number }>;
    }>(managerToken, '/inventory');
    assert.equal(
      invBeforeStock.body.data.balances.some((b) => b.productId === productId),
      false
    );

    const poRes = await api<{ id: number }>(managerToken, '/purchases', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: testSupplierId,
        receiveImmediately: false,
        items: [{ productId, orderedQty: 50, unitCost: 0 }],
      }),
    });
    assert.equal(poRes.status, 201);
    const poId = poRes.body.data.id;

    // GRN without sellingPrice must be rejected when receiving Good stock for a 0-price item
    const grnMissingSell = await api(storekeeperToken, '/goods-receipts', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: testSupplierId,
        purchaseOrderId: poId,
        status: 'SUBMITTED',
        items: [
          {
            productId,
            batchNumber: 'BIS-B1',
            expiryDate: '2027-08-15',
            purchasePrice: 18,
            mrp: 25,
            receivedQty: 50,
            acceptedQty: 50,
          },
        ],
      }),
    });
    assert.equal(grnMissingSell.status, 400);

    // GRN with Cost 18, MRP 25, Selling 22 succeeds and syncs to Product Master on approval
    const grnRes = await api<{ id: number }>(storekeeperToken, '/goods-receipts', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: testSupplierId,
        purchaseOrderId: poId,
        status: 'SUBMITTED',
        items: [
          {
            productId,
            batchNumber: 'BIS-B1',
            expiryDate: '2027-08-15',
            purchasePrice: 18,
            mrp: 25,
            sellingPrice: 22,
            receivedQty: 50,
            acceptedQty: 50,
          },
        ],
      }),
    });
    assert.equal(grnRes.status, 201);

    const approveGrn = await api(
      managerToken,
      `/goods-receipts/${grnRes.body.data.id}/approve`,
      { method: 'POST' }
    );
    assert.equal(approveGrn.status, 200);

    const listAfter = await api<
      Array<{ id: number; costPrice: number; mrp: number; sellingPrice: number }>
    >(managerToken, '/products');
    const syncedProd = listAfter.body.data.find((p) => p.id === productId);
    assert.equal(syncedProd?.costPrice, 18);
    assert.equal(syncedProd?.mrp, 25);
    assert.equal(syncedProd?.sellingPrice, 22);

    // POS checkout now bills cleanly at ₹22
    const saleRes = await api<{ grandTotal: number }>(
      cashier1Token,
      '/sales/checkout',
      {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: `grn-price-${crypto.randomUUID()}`,
          items: [{ productId, quantity: 2 }],
          payments: [{ method: 'CASH', amount: 44 }],
        }),
      }
    );
    assert.equal(saleRes.status, 201);
    assert.equal(saleRes.body.data.grandTotal, 44);
  });
});
