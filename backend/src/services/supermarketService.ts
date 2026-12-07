import crypto from 'crypto';
import { and, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import { hashPassword } from '../utils/localAuth.ts';
import { db } from '../db/index.ts';
import {
  auditLogs,
  cashSessions,
  categories,
  customers,
  expenses,
  inventory,
  payments,
  products,
  purchaseItems,
  purchaseOrders,
  returnItems,
  returns,
  saleItems,
  sales,
  stockBatches,
  stockMovements,
  storeSettings,
  suppliers,
  users,
} from '../db/schema.ts';

export class ServiceError extends Error {
  statusCode: number;
  errors?: { field: string; message: string }[];

  constructor(
    message: string,
    statusCode = 400,
    errors?: { field: string; message: string }[]
  ) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function fmtMoney(n: number): string {
  return round2(n).toFixed(2);
}

function fmtQty(n: number): string {
  return (Math.round((n + Number.EPSILON) * 1000) / 1000).toFixed(3);
}

function mapPgError(error: unknown, fallbackMessage: string): ServiceError {
  const err = error as { code?: string; constraint?: string; detail?: string };
  if (err?.code === '23505') {
    if (err.constraint?.includes('barcode')) {
      return new ServiceError('Barcode already exists.', 409, [
        { field: 'barcode', message: 'Must be unique' },
      ]);
    }
    if (err.constraint?.includes('sku')) {
      return new ServiceError('SKU already exists.', 409, [
        { field: 'sku', message: 'Must be unique' },
      ]);
    }
    if (err.constraint?.includes('phone')) {
      return new ServiceError('Phone number already exists.', 409, [
        { field: 'phone', message: 'Must be unique' },
      ]);
    }
    if (err.constraint?.includes('email')) {
      return new ServiceError('Email already exists.', 409, [
        { field: 'email', message: 'Must be unique' },
      ]);
    }
    if (err.constraint?.includes('name')) {
      return new ServiceError('A record with this name already exists.', 409);
    }
    return new ServiceError('Duplicate record conflict.', 409);
  }
  console.error(fallbackMessage, error);
  return new ServiceError(fallbackMessage, 500);
}

export async function getStoreSettings() {
  try {
    const rows = await db.select().from(storeSettings).limit(1);
    if (rows.length > 0) return rows[0];

    const created = await db
      .insert(storeSettings)
      .values({})
      .returning();
    return created[0];
  } catch (error) {
    throw mapPgError(error, 'Failed to load store settings.');
  }
}

export async function updateStoreSettings(
  userId: number,
  payload: Partial<typeof storeSettings.$inferInsert>
) {
  try {
    const current = await getStoreSettings();
    const updated = await db
      .update(storeSettings)
      .set({ ...payload, updatedAt: new Date() })
      .where(eq(storeSettings.id, current.id))
      .returning();

    await db.insert(auditLogs).values({
      userId,
      action: 'UPDATE_STORE_SETTINGS',
      entity: 'store_settings',
      entityId: String(current.id),
      details: `Updated store configuration (${updated[0].storeName})`,
    });

    return updated[0];
  } catch (error) {
    throw mapPgError(error, 'Failed to update store settings.');
  }
}

// ============================================================
// DASHBOARD & REPORTS
// ============================================================
export async function getDashboardOverview() {
  try {
    const [
      allSales,
      allPayments,
      allInventory,
      allProducts,
      allBatches,
      allExpenses,
      allReturns,
      allCategories,
    ] = await Promise.all([
      db.select().from(sales).orderBy(desc(sales.createdAt)),
      db.select().from(payments),
      db.select().from(inventory),
      db.select().from(products),
      db.select().from(stockBatches),
      db.select().from(expenses),
      db.select().from(returns),
      db.select().from(categories),
    ]);

    const todayStr = new Date().toISOString().slice(0, 10);
    const todaySales = allSales.filter(
      (s) => s.createdAt.toISOString().slice(0, 10) === todayStr
    );

    const todayRevenue = round2(
      todaySales.reduce((acc, s) => acc + Number(s.grandTotal), 0)
    );
    const totalRevenue = round2(
      allSales.reduce((acc, s) => acc + Number(s.grandTotal), 0)
    );
    const totalTax = round2(
      allSales.reduce((acc, s) => acc + Number(s.taxTotal), 0)
    );
    const totalRefunds = round2(
      allReturns.reduce((acc, r) => acc + Number(r.totalAmount), 0)
    );
    const totalExpenses = round2(
      allExpenses.reduce((acc, e) => acc + Number(e.amount), 0)
    );

    const paidPayments = allPayments.filter((p) => p.status === 'PAID');
    const paymentTotals = {
      CASH: round2(
        paidPayments
          .filter((p) => p.method === 'CASH')
          .reduce((a, p) => a + Number(p.amount), 0)
      ),
      UPI: round2(
        paidPayments
          .filter((p) => p.method === 'UPI')
          .reduce((a, p) => a + Number(p.amount), 0)
      ),
      CARD: round2(
        paidPayments
          .filter((p) => p.method === 'CARD')
          .reduce((a, p) => a + Number(p.amount), 0)
      ),
    };

    const prodMap = new Map(allProducts.map((p) => [p.id, p]));
    const catMap = new Map(allCategories.map((c) => [c.id, c.name]));

    const lowStockItems = allInventory
      .filter((inv) => {
        const prod = prodMap.get(inv.productId);
        return (
          prod &&
          prod.status === 'active' &&
          Number(inv.quantityOnHand) <= Number(inv.reorderLevel)
        );
      })
      .map((inv) => {
        const prod = prodMap.get(inv.productId)!;
        return {
          productId: prod.id,
          name: prod.name,
          sku: prod.sku,
          barcode: prod.barcode,
          category: catMap.get(prod.categoryId) || 'General',
          unit: prod.unit,
          quantityOnHand: Number(inv.quantityOnHand),
          reorderLevel: Number(inv.reorderLevel),
        };
      });

    const now = new Date();
    const thirtyDaysLater = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const thirtyDaysStr = thirtyDaysLater.toISOString().slice(0, 10);

    const expiringBatches = allBatches
      .filter(
        (b) =>
          Number(b.quantityRemaining) > 0 && b.expiryDate <= thirtyDaysStr
      )
      .map((b) => {
        const prod = prodMap.get(b.productId);
        return {
          id: b.id,
          productId: b.productId,
          productName: prod?.name || 'Unknown',
          sku: prod?.sku || '-',
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate,
          quantityRemaining: Number(b.quantityRemaining),
          isExpired: b.expiryDate < todayStr,
        };
      })
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

    const inventoryValuation = round2(
      allInventory.reduce((acc, inv) => {
        const prod = prodMap.get(inv.productId);
        if (!prod) return acc;
        return acc + Number(inv.quantityOnHand) * Number(prod.costPrice);
      }, 0)
    );

    const recentSales = allSales.slice(0, 8).map((s) => ({
      id: s.id,
      invoiceNumber: s.invoiceNumber,
      grandTotal: Number(s.grandTotal),
      taxTotal: Number(s.taxTotal),
      status: s.status,
      createdAt: s.createdAt,
    }));

    return {
      kpis: {
        todaySales: todayRevenue,
        totalSales: totalRevenue,
        todayTransactions: todaySales.length,
        totalTransactions: allSales.length,
        lowStockCount: lowStockItems.length,
        expiringCount: expiringBatches.length,
        totalTax,
        totalRefunds,
        totalExpenses,
        inventoryValuation,
        activeProducts: allProducts.filter((p) => p.status === 'active').length,
      },
      paymentTotals,
      lowStockItems,
      expiringBatches,
      recentSales,
    };
  } catch (error) {
    throw mapPgError(error, 'Failed to load dashboard overview.');
  }
}

export async function getFinancialReport() {
  try {
    const [
      allSales,
      allSaleItems,
      allProducts,
      allPayments,
      allPurchases,
      allReturns,
      allExpenses,
      allInventory,
    ] = await Promise.all([
      db.select().from(sales),
      db.select().from(saleItems),
      db.select().from(products),
      db.select().from(payments),
      db.select().from(purchaseOrders),
      db.select().from(returns),
      db.select().from(expenses),
      db.select().from(inventory),
    ]);

    const prodMap = new Map(allProducts.map((p) => [p.id, p]));
    const grossSales = round2(
      allSales.reduce((acc, s) => acc + Number(s.grandTotal), 0)
    );
    const taxableSales = round2(
      allSales.reduce((acc, s) => acc + Number(s.subtotal), 0)
    );
    const totalGstCollected = round2(
      allSales.reduce((acc, s) => acc + Number(s.taxTotal), 0)
    );
    const totalReturns = round2(
      allReturns.reduce((acc, r) => acc + Number(r.totalAmount), 0)
    );
    const totalPurchases = round2(
      allPurchases
        .filter((po) => po.status === 'RECEIVED')
        .reduce((acc, po) => acc + Number(po.totalAmount), 0)
    );
    const totalExpenses = round2(
      allExpenses.reduce((acc, e) => acc + Number(e.amount), 0)
    );

    const estimatedCogs = round2(
      allSaleItems.reduce((acc, item) => {
        const prod = prodMap.get(item.productId);
        const unitCost = prod ? Number(prod.costPrice) : 0;
        return acc + unitCost * Number(item.quantity);
      }, 0)
    );

    const netSales = round2(taxableSales - totalReturns);
    const estimatedGrossMargin = round2(netSales - estimatedCogs);
    const marginPercent =
      netSales > 0 ? round2((estimatedGrossMargin / netSales) * 100) : 0;

    const inventoryCostValue = round2(
      allInventory.reduce((acc, inv) => {
        const prod = prodMap.get(inv.productId);
        return acc + (prod ? Number(prod.costPrice) * Number(inv.quantityOnHand) : 0);
      }, 0)
    );
    const inventoryRetailValue = round2(
      allInventory.reduce((acc, inv) => {
        const prod = prodMap.get(inv.productId);
        return (
          acc + (prod ? Number(prod.sellingPrice) * Number(inv.quantityOnHand) : 0)
        );
      }, 0)
    );

    const paymentBreakdown = ['CASH', 'UPI', 'CARD'].map((method) => {
      const matching = allPayments.filter(
        (p) => p.method === method && p.status === 'PAID'
      );
      return {
        method,
        count: matching.length,
        total: round2(matching.reduce((a, p) => a + Number(p.amount), 0)),
      };
    });

    const expenseMap = new Map<string, number>();
    for (const exp of allExpenses) {
      expenseMap.set(
        exp.category,
        round2((expenseMap.get(exp.category) || 0) + Number(exp.amount))
      );
    }

    return {
      grossSales,
      taxableSales,
      totalGstCollected,
      cgstCollected: round2(totalGstCollected / 2),
      sgstCollected: round2(totalGstCollected / 2),
      totalReturns,
      totalPurchases,
      totalExpenses,
      estimatedCogs,
      estimatedGrossMargin,
      marginPercent,
      netOperatingProfit: round2(estimatedGrossMargin - totalExpenses),
      inventoryCostValue,
      inventoryRetailValue,
      paymentBreakdown,
      expensesByCategory: Array.from(expenseMap.entries()).map(
        ([category, total]) => ({ category, total })
      ),
    };
  } catch (error) {
    throw mapPgError(error, 'Failed to generate financial reports.');
  }
}

// ============================================================
// PRODUCTS & CATEGORIES
// ============================================================
export async function listCategories() {
  try {
    return await db.select().from(categories).orderBy(categories.name);
  } catch (error) {
    throw mapPgError(error, 'Failed to fetch categories.');
  }
}

export async function createCategory(name: string, description: string) {
  try {
    const inserted = await db
      .insert(categories)
      .values({ name: name.trim(), description: description.trim() })
      .returning();
    return inserted[0];
  } catch (error) {
    throw mapPgError(error, 'Failed to create category.');
  }
}

export async function listProducts(search?: string, includeInactive = false) {
  try {
    const [allProducts, allCategories, allInventory, allBatches] =
      await Promise.all([
        db.select().from(products).orderBy(desc(products.createdAt)),
        db.select().from(categories),
        db.select().from(inventory),
        db.select().from(stockBatches),
      ]);

    const catMap = new Map(allCategories.map((c) => [c.id, c.name]));
    const invMap = new Map(allInventory.map((i) => [i.productId, i]));
    const todayStr = new Date().toISOString().slice(0, 10);

    const batchesByProduct = new Map<number, typeof allBatches>();
    for (const b of allBatches) {
      if (Number(b.quantityRemaining) <= 0) continue;
      const list = batchesByProduct.get(b.productId) || [];
      list.push(b);
      batchesByProduct.set(b.productId, list);
    }

    const q = search?.trim().toLowerCase() || '';

    return allProducts
      .filter((p) => includeInactive || p.status === 'active')
      .map((p) => {
        const inv = invMap.get(p.id);
        const batches = (batchesByProduct.get(p.id) || []).sort((a, b) =>
          a.expiryDate.localeCompare(b.expiryDate)
        );
        const earliestExpiry = batches[0]?.expiryDate || null;
        return {
          ...p,
          categoryName: catMap.get(p.categoryId) || 'Uncategorized',
          gstRate: Number(p.gstRate),
          costPrice: Number(p.costPrice),
          sellingPrice: Number(p.sellingPrice),
          mrp: Number(p.mrp),
          quantityOnHand: inv ? Number(inv.quantityOnHand) : 0,
          reorderLevel: inv ? Number(inv.reorderLevel) : 10,
          earliestExpiry,
          hasExpiredStock: earliestExpiry ? earliestExpiry < todayStr : false,
        };
      })
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q)
        );
      });
  } catch (error) {
    throw mapPgError(error, 'Failed to fetch products.');
  }
}

export async function findProductByBarcode(barcode: string) {
  try {
    const clean = barcode.trim();
    const rows = await db
      .select()
      .from(products)
      .where(and(eq(products.barcode, clean), eq(products.status, 'active')))
      .limit(1);

    if (rows.length === 0) {
      throw new ServiceError('No active product found for this barcode.', 404);
    }

    const p = rows[0];
    const [invRows, catRows, batchRows] = await Promise.all([
      db.select().from(inventory).where(eq(inventory.productId, p.id)).limit(1),
      db.select().from(categories).where(eq(categories.id, p.categoryId)).limit(1),
      db.select().from(stockBatches).where(eq(stockBatches.productId, p.id)),
    ]);

    const todayStr = new Date().toISOString().slice(0, 10);
    const activeBatches = batchRows
      .filter((b) => Number(b.quantityRemaining) > 0)
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    const earliestExpiry = activeBatches[0]?.expiryDate || null;

    return {
      ...p,
      categoryName: catRows[0]?.name || 'General',
      gstRate: Number(p.gstRate),
      costPrice: Number(p.costPrice),
      sellingPrice: Number(p.sellingPrice),
      mrp: Number(p.mrp),
      quantityOnHand: invRows[0] ? Number(invRows[0].quantityOnHand) : 0,
      reorderLevel: invRows[0] ? Number(invRows[0].reorderLevel) : 10,
      earliestExpiry,
      hasExpiredStock: earliestExpiry ? earliestExpiry < todayStr : false,
    };
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to lookup barcode.');
  }
}

export async function createProduct(
  userId: number,
  input: {
    categoryId: number;
    name: string;
    sku: string;
    barcode: string;
    brand: string;
    unit: string;
    hsnCode: string;
    gstRate: number;
    costPrice: number;
    sellingPrice: number;
    mrp: number;
    openingStock: number;
    reorderLevel: number;
    batchNumber?: string;
    expiryDate?: string;
  }
) {
  try {
    return await db.transaction(async (tx) => {
      const created = await tx
        .insert(products)
        .values({
          categoryId: input.categoryId,
          name: input.name.trim(),
          sku: input.sku.trim().toUpperCase(),
          barcode: input.barcode.trim(),
          brand: input.brand.trim() || 'Generic',
          unit: input.unit.trim() || 'pcs',
          hsnCode: input.hsnCode.trim() || '2106',
          gstRate: fmtMoney(input.gstRate),
          costPrice: fmtMoney(input.costPrice),
          sellingPrice: fmtMoney(input.sellingPrice),
          mrp: fmtMoney(input.mrp),
          status: 'active',
        })
        .returning();

      const prod = created[0];

      await tx.insert(inventory).values({
        productId: prod.id,
        quantityOnHand: fmtQty(input.openingStock),
        reorderLevel: fmtQty(input.reorderLevel),
      });

      if (input.openingStock > 0) {
        await tx.insert(stockMovements).values({
          productId: prod.id,
          movementType: 'OPENING',
          quantity: fmtQty(input.openingStock),
          referenceType: 'OPENING',
          referenceId: `SKU-${prod.sku}`,
          note: 'Opening stock recorded on product creation',
          createdBy: userId,
        });

        if (input.expiryDate) {
          await tx.insert(stockBatches).values({
            productId: prod.id,
            batchNumber: input.batchNumber?.trim() || `BCH-${prod.id}`,
            expiryDate: input.expiryDate,
            quantityRemaining: fmtQty(input.openingStock),
            costPrice: fmtMoney(input.costPrice),
          });
        }
      }

      await tx.insert(auditLogs).values({
        userId,
        action: 'CREATE_PRODUCT',
        entity: 'products',
        entityId: String(prod.id),
        details: `Created ${prod.name} (${prod.sku} / ${prod.barcode})`,
      });

      return prod;
    });
  } catch (error) {
    throw mapPgError(error, 'Failed to create product.');
  }
}

export async function updateProduct(
  userId: number,
  productId: number,
  updates: {
    name?: string;
    categoryId?: number;
    brand?: string;
    unit?: string;
    hsnCode?: string;
    gstRate?: number;
    costPrice?: number;
    sellingPrice?: number;
    mrp?: number;
    status?: string;
    reorderLevel?: number;
  }
) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(products)
        .where(eq(products.id, productId))
        .limit(1);

      if (existing.length === 0) {
        throw new ServiceError('Product not found.', 404);
      }

      const patch: Partial<typeof products.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (updates.name !== undefined) patch.name = updates.name.trim();
      if (updates.categoryId !== undefined) patch.categoryId = updates.categoryId;
      if (updates.brand !== undefined) patch.brand = updates.brand.trim();
      if (updates.unit !== undefined) patch.unit = updates.unit.trim();
      if (updates.hsnCode !== undefined) patch.hsnCode = updates.hsnCode.trim();
      if (updates.gstRate !== undefined) patch.gstRate = fmtMoney(updates.gstRate);
      if (updates.costPrice !== undefined)
        patch.costPrice = fmtMoney(updates.costPrice);
      if (updates.sellingPrice !== undefined)
        patch.sellingPrice = fmtMoney(updates.sellingPrice);
      if (updates.mrp !== undefined) patch.mrp = fmtMoney(updates.mrp);
      if (updates.status !== undefined) patch.status = updates.status;

      const updated = await tx
        .update(products)
        .set(patch)
        .where(eq(products.id, productId))
        .returning();

      if (updates.reorderLevel !== undefined) {
        await tx
          .update(inventory)
          .set({
            reorderLevel: fmtQty(updates.reorderLevel),
            updatedAt: new Date(),
          })
          .where(eq(inventory.productId, productId));
      }

      await tx.insert(auditLogs).values({
        userId,
        action: 'UPDATE_PRODUCT',
        entity: 'products',
        entityId: String(productId),
        details: `Updated ${updated[0].name} (Selling: ₹${updated[0].sellingPrice})`,
      });

      return updated[0];
    });
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to update product.');
  }
}

export async function deactivateProduct(userId: number, productId: number) {
  return updateProduct(userId, productId, { status: 'inactive' });
}

// ============================================================
// INVENTORY, LEDGER & ADJUSTMENTS
// ============================================================
export async function getInventoryOverview() {
  try {
    const [allProducts, allInv, allBatches, allMovements, allUsers, allCats] =
      await Promise.all([
        db.select().from(products),
        db.select().from(inventory),
        db.select().from(stockBatches).orderBy(stockBatches.expiryDate),
        db
          .select()
          .from(stockMovements)
          .orderBy(desc(stockMovements.createdAt))
          .limit(80),
        db.select().from(users),
        db.select().from(categories),
      ]);

    const prodMap = new Map(allProducts.map((p) => [p.id, p]));
    const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
    const catMap = new Map(allCats.map((c) => [c.id, c.name]));

    const balances = allInv
      .map((inv) => {
        const prod = prodMap.get(inv.productId);
        if (!prod) return null;
        return {
          productId: prod.id,
          name: prod.name,
          sku: prod.sku,
          barcode: prod.barcode,
          category: catMap.get(prod.categoryId) || 'General',
          unit: prod.unit,
          status: prod.status,
          costPrice: Number(prod.costPrice),
          sellingPrice: Number(prod.sellingPrice),
          quantityOnHand: Number(inv.quantityOnHand),
          reorderLevel: Number(inv.reorderLevel),
          isLowStock: Number(inv.quantityOnHand) <= Number(inv.reorderLevel),
          updatedAt: inv.updatedAt,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.name.localeCompare(b.name));

    const batches = allBatches.map((b) => {
      const prod = prodMap.get(b.productId);
      return {
        ...b,
        productName: prod?.name || 'Unknown',
        sku: prod?.sku || '-',
        quantityRemaining: Number(b.quantityRemaining),
        costPrice: Number(b.costPrice),
      };
    });

    const movements = allMovements.map((m) => {
      const prod = prodMap.get(m.productId);
      return {
        ...m,
        productName: prod?.name || 'Unknown',
        sku: prod?.sku || '-',
        quantity: Number(m.quantity),
        actorName: m.createdBy ? userMap.get(m.createdBy) || 'Staff' : 'System',
      };
    });

    return { balances, batches, movements };
  } catch (error) {
    throw mapPgError(error, 'Failed to fetch inventory ledger.');
  }
}

export async function createStockAdjustment(
  userId: number,
  input: {
    productId: number;
    quantityDelta: number;
    reason: string;
    batchNumber?: string;
    expiryDate?: string;
  }
) {
  try {
    if (input.quantityDelta === 0) {
      throw new ServiceError('Adjustment quantity cannot be zero.', 400);
    }

    return await db.transaction(async (tx) => {
      const invRows = await tx
        .select()
        .from(inventory)
        .where(eq(inventory.productId, input.productId))
        .limit(1);

      if (invRows.length === 0) {
        throw new ServiceError('Inventory record not found for product.', 404);
      }

      const currentQty = Number(invRows[0].quantityOnHand);
      const nextQty = currentQty + input.quantityDelta;
      if (nextQty < 0) {
        throw new ServiceError(
          `Insufficient stock. Current balance is ${currentQty}.`,
          400
        );
      }

      await tx
        .update(inventory)
        .set({
          quantityOnHand: fmtQty(nextQty),
          updatedAt: new Date(),
        })
        .where(eq(inventory.productId, input.productId));

      if (input.quantityDelta > 0 && input.expiryDate) {
        await tx.insert(stockBatches).values({
          productId: input.productId,
          batchNumber:
            input.batchNumber?.trim() || `ADJ-${Date.now().toString().slice(-5)}`,
          expiryDate: input.expiryDate,
          quantityRemaining: fmtQty(input.quantityDelta),
        });
      }

      const refId = `ADJ-${Date.now().toString().slice(-6)}`;
      const movement = await tx
        .insert(stockMovements)
        .values({
          productId: input.productId,
          movementType: 'ADJUSTMENT',
          quantity: fmtQty(input.quantityDelta),
          referenceType: 'ADJUSTMENT',
          referenceId: refId,
          note: input.reason.trim(),
          createdBy: userId,
        })
        .returning();

      await tx.insert(auditLogs).values({
        userId,
        action: 'STOCK_ADJUSTMENT',
        entity: 'inventory',
        entityId: String(input.productId),
        details: `${input.quantityDelta > 0 ? '+' : ''}${input.quantityDelta} units — ${input.reason.trim()}`,
      });

      return {
        movement: movement[0],
        newBalance: nextQty,
      };
    });
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to record stock adjustment.');
  }
}

// ============================================================
// SUPPLIERS & PURCHASING
// ============================================================
export async function listSuppliersAndPurchases() {
  try {
    const [allSuppliers, allOrders, allItems, allProducts] = await Promise.all([
      db.select().from(suppliers).orderBy(suppliers.name),
      db.select().from(purchaseOrders).orderBy(desc(purchaseOrders.orderedAt)),
      db.select().from(purchaseItems),
      db.select().from(products),
    ]);

    const supMap = new Map(allSuppliers.map((s) => [s.id, s.name]));
    const prodMap = new Map(allProducts.map((p) => [p.id, p]));

    const orders = allOrders.map((po) => {
      const items = allItems
        .filter((i) => i.purchaseOrderId === po.id)
        .map((i) => ({
          ...i,
          productName: prodMap.get(i.productId)?.name || 'Unknown',
          sku: prodMap.get(i.productId)?.sku || '-',
          orderedQty: Number(i.orderedQty),
          receivedQty: Number(i.receivedQty),
          unitCost: Number(i.unitCost),
        }));
      return {
        ...po,
        supplierName: supMap.get(po.supplierId) || 'Unknown Supplier',
        totalAmount: Number(po.totalAmount),
        items,
      };
    });

    return { suppliers: allSuppliers, purchaseOrders: orders };
  } catch (error) {
    throw mapPgError(error, 'Failed to load suppliers and purchase orders.');
  }
}

export async function createSupplier(
  userId: number,
  input: {
    name: string;
    phone: string;
    email?: string;
    address?: string;
    gstin?: string;
  }
) {
  try {
    const inserted = await db
      .insert(suppliers)
      .values({
        name: input.name.trim(),
        phone: input.phone.trim(),
        email: input.email?.trim() || '',
        address: input.address?.trim() || '',
        gstin: input.gstin?.trim().toUpperCase() || '',
      })
      .returning();

    await db.insert(auditLogs).values({
      userId,
      action: 'CREATE_SUPPLIER',
      entity: 'suppliers',
      entityId: String(inserted[0].id),
      details: `Added supplier ${inserted[0].name}`,
    });

    return inserted[0];
  } catch (error) {
    throw mapPgError(error, 'Failed to create supplier.');
  }
}

export async function createPurchaseOrder(
  userId: number,
  input: {
    supplierId: number;
    supplierInvoiceNo?: string;
    receiveImmediately?: boolean;
    items: {
      productId: number;
      orderedQty: number;
      unitCost: number;
      batchNumber?: string;
      expiryDate?: string;
    }[];
  }
) {
  try {
    if (input.items.length === 0) {
      throw new ServiceError('Purchase order must contain at least one item.', 400);
    }

    return await db.transaction(async (tx) => {
      const orderNumber = `PO-${Date.now().toString().slice(-6)}`;
      const totalAmount = round2(
        input.items.reduce((sum, i) => sum + i.orderedQty * i.unitCost, 0)
      );

      const poRows = await tx
        .insert(purchaseOrders)
        .values({
          supplierId: input.supplierId,
          orderNumber,
          supplierInvoiceNo: input.supplierInvoiceNo?.trim() || '',
          status: input.receiveImmediately ? 'RECEIVED' : 'ORDERED',
          totalAmount: fmtMoney(totalAmount),
          receivedAt: input.receiveImmediately ? new Date() : null,
          createdBy: userId,
        })
        .returning();

      const po = poRows[0];

      for (const item of input.items) {
        await tx.insert(purchaseItems).values({
          purchaseOrderId: po.id,
          productId: item.productId,
          orderedQty: fmtQty(item.orderedQty),
          receivedQty: input.receiveImmediately ? fmtQty(item.orderedQty) : '0.000',
          unitCost: fmtMoney(item.unitCost),
          batchNumber: item.batchNumber?.trim() || `POB-${po.id}`,
          expiryDate: item.expiryDate?.trim() || '2027-12-31',
        });

        if (input.receiveImmediately) {
          await tx
            .update(inventory)
            .set({
              quantityOnHand: sql`${inventory.quantityOnHand} + ${fmtQty(item.orderedQty)}::numeric`,
              updatedAt: new Date(),
            })
            .where(eq(inventory.productId, item.productId));

          await tx.insert(stockBatches).values({
            productId: item.productId,
            batchNumber: item.batchNumber?.trim() || `POB-${po.id}`,
            expiryDate: item.expiryDate?.trim() || '2027-12-31',
            quantityRemaining: fmtQty(item.orderedQty),
            costPrice: fmtMoney(item.unitCost),
          });

          await tx.insert(stockMovements).values({
            productId: item.productId,
            movementType: 'PURCHASE_IN',
            quantity: fmtQty(item.orderedQty),
            referenceType: 'PURCHASE',
            referenceId: orderNumber,
            note: `Goods received under ${orderNumber}`,
            createdBy: userId,
          });
        }
      }

      await tx.insert(auditLogs).values({
        userId,
        action: input.receiveImmediately
          ? 'CREATE_AND_RECEIVE_PO'
          : 'CREATE_PURCHASE_ORDER',
        entity: 'purchase_orders',
        entityId: String(po.id),
        details: `${orderNumber} · ₹${fmtMoney(totalAmount)}`,
      });

      return po;
    });
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to create purchase order.');
  }
}

export async function receivePurchaseOrder(
  userId: number,
  purchaseOrderId: number,
  supplierInvoiceNo?: string
) {
  try {
    return await db.transaction(async (tx) => {
      const poRows = await tx
        .select()
        .from(purchaseOrders)
        .where(eq(purchaseOrders.id, purchaseOrderId))
        .limit(1);

      if (poRows.length === 0) {
        throw new ServiceError('Purchase order not found.', 404);
      }

      const po = poRows[0];
      if (po.status === 'RECEIVED') {
        throw new ServiceError('Purchase order has already been received.', 409);
      }

      const items = await tx
        .select()
        .from(purchaseItems)
        .where(eq(purchaseItems.purchaseOrderId, po.id));

      for (const item of items) {
        const qty = Number(item.orderedQty);
        await tx
          .update(purchaseItems)
          .set({ receivedQty: fmtQty(qty) })
          .where(eq(purchaseItems.id, item.id));

        await tx
          .update(inventory)
          .set({
            quantityOnHand: sql`${inventory.quantityOnHand} + ${fmtQty(qty)}::numeric`,
            updatedAt: new Date(),
          })
          .where(eq(inventory.productId, item.productId));

        await tx.insert(stockBatches).values({
          productId: item.productId,
          batchNumber: item.batchNumber || `POB-${po.id}`,
          expiryDate: item.expiryDate || '2027-12-31',
          quantityRemaining: fmtQty(qty),
          costPrice: item.unitCost,
        });

        await tx.insert(stockMovements).values({
          productId: item.productId,
          movementType: 'PURCHASE_IN',
          quantity: fmtQty(qty),
          referenceType: 'PURCHASE',
          referenceId: po.orderNumber,
          note: `Goods received for ${po.orderNumber}`,
          createdBy: userId,
        });
      }

      const updated = await tx
        .update(purchaseOrders)
        .set({
          status: 'RECEIVED',
          supplierInvoiceNo: supplierInvoiceNo?.trim() || po.supplierInvoiceNo,
          receivedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, po.id))
        .returning();

      await tx.insert(auditLogs).values({
        userId,
        action: 'RECEIVE_PURCHASE_ORDER',
        entity: 'purchase_orders',
        entityId: String(po.id),
        details: `Received ${po.orderNumber} (${items.length} line items)`,
      });

      return updated[0];
    });
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to receive purchase order.');
  }
}

// ============================================================
// POS CASH SESSIONS & ATOMIC IDEMPOTENT CHECKOUT
// ============================================================
export async function getCurrentCashSession(cashierId: number) {
  try {
    const openSessions = await db
      .select()
      .from(cashSessions)
      .where(
        and(eq(cashSessions.cashierId, cashierId), eq(cashSessions.status, 'OPEN'))
      )
      .orderBy(desc(cashSessions.openedAt))
      .limit(1);

    if (openSessions.length === 0) return null;

    const session = openSessions[0];
    const sessionSales = await db
      .select()
      .from(sales)
      .where(eq(sales.cashSessionId, session.id));

    const saleIds = sessionSales.map((s) => s.id);
    const sessionPayments =
      saleIds.length > 0
        ? await db
            .select()
            .from(payments)
            .where(inArray(payments.saleId, saleIds))
        : [];

    const cashReceived = round2(
      sessionPayments
        .filter((p) => p.method === 'CASH' && p.status === 'PAID')
        .reduce((a, p) => a + Number(p.amount), 0)
    );
    const upiReceived = round2(
      sessionPayments
        .filter((p) => p.method === 'UPI' && p.status === 'PAID')
        .reduce((a, p) => a + Number(p.amount), 0)
    );
    const cardReceived = round2(
      sessionPayments
        .filter((p) => p.method === 'CARD' && p.status === 'PAID')
        .reduce((a, p) => a + Number(p.amount), 0)
    );

    const sessionReturns =
      saleIds.length > 0
        ? await db
            .select()
            .from(returns)
            .where(inArray(returns.saleId, saleIds))
        : [];

    const cashRefunds = round2(
      sessionReturns
        .filter((r) => r.refundMethod === 'CASH')
        .reduce((a, r) => a + Number(r.totalAmount), 0)
    );

    const expectedCash = round2(
      Number(session.openingCash) + cashReceived - cashRefunds
    );

    return {
      ...session,
      openingCash: Number(session.openingCash),
      expectedCash,
      salesCount: sessionSales.length,
      cashReceived,
      upiReceived,
      cardReceived,
      cashRefunds,
    };
  } catch (error) {
    throw mapPgError(error, 'Failed to load current register session.');
  }
}

export async function openCashSession(
  cashierId: number,
  registerName: string,
  openingCash: number
) {
  try {
    const existing = await getCurrentCashSession(cashierId);
    if (existing) {
      return existing;
    }

    const inserted = await db
      .insert(cashSessions)
      .values({
        registerName: registerName.trim() || 'Counter 01',
        cashierId,
        openingCash: fmtMoney(openingCash),
        status: 'OPEN',
      })
      .returning();

    await db.insert(auditLogs).values({
      userId: cashierId,
      action: 'OPEN_CASH_SESSION',
      entity: 'cash_sessions',
      entityId: String(inserted[0].id),
      details: `Opened ${inserted[0].registerName} with ₹${fmtMoney(openingCash)}`,
    });

    return await getCurrentCashSession(cashierId);
  } catch (error) {
    throw mapPgError(error, 'Failed to open register session.');
  }
}

export async function closeCashSession(
  cashierId: number,
  closingCash: number
) {
  try {
    const current = await getCurrentCashSession(cashierId);
    if (!current) {
      throw new ServiceError('No open register session found to close.', 404);
    }

    const variance = round2(closingCash - current.expectedCash);
    const closed = await db
      .update(cashSessions)
      .set({
        expectedCash: fmtMoney(current.expectedCash),
        closingCash: fmtMoney(closingCash),
        variance: fmtMoney(variance),
        status: 'CLOSED',
        closedAt: new Date(),
      })
      .where(eq(cashSessions.id, current.id))
      .returning();

    await db.insert(auditLogs).values({
      userId: cashierId,
      action: 'CLOSE_CASH_SESSION',
      entity: 'cash_sessions',
      entityId: String(current.id),
      details: `Expected ₹${fmtMoney(current.expectedCash)}, Counted ₹${fmtMoney(closingCash)}, Variance ₹${fmtMoney(variance)}`,
    });

    return {
      ...closed[0],
      openingCash: Number(closed[0].openingCash),
      expectedCash: Number(closed[0].expectedCash),
      closingCash: Number(closed[0].closingCash),
      variance: Number(closed[0].variance),
    };
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to close register session.');
  }
}

export async function getSaleWithDetails(saleId: number) {
  try {
    const saleRows = await db
      .select()
      .from(sales)
      .where(eq(sales.id, saleId))
      .limit(1);

    if (saleRows.length === 0) {
      throw new ServiceError('Sale invoice not found.', 404);
    }

    const sale = saleRows[0];
    const [items, payRows, retRows, cashierRows, customerRows, settings] =
      await Promise.all([
        db.select().from(saleItems).where(eq(saleItems.saleId, sale.id)),
        db.select().from(payments).where(eq(payments.saleId, sale.id)),
        db.select().from(returns).where(eq(returns.saleId, sale.id)),
        db.select().from(users).where(eq(users.id, sale.cashierId)).limit(1),
        sale.customerId
          ? db
              .select()
              .from(customers)
              .where(eq(customers.id, sale.customerId))
              .limit(1)
          : Promise.resolve([]),
        getStoreSettings(),
      ]);

    return {
      ...sale,
      subtotal: Number(sale.subtotal),
      cgstTotal: Number(sale.cgstTotal),
      sgstTotal: Number(sale.sgstTotal),
      taxTotal: Number(sale.taxTotal),
      discountTotal: Number(sale.discountTotal),
      grandTotal: Number(sale.grandTotal),
      cashierName: cashierRows[0]?.name || 'Cashier',
      customer: customerRows[0] || null,
      items: items.map((i) => ({
        ...i,
        quantity: Number(i.quantity),
        unitPrice: Number(i.unitPrice),
        discount: Number(i.discount),
        taxRateSnapshot: Number(i.taxRateSnapshot),
        taxAmount: Number(i.taxAmount),
        lineTotal: Number(i.lineTotal),
      })),
      payments: payRows.map((p) => ({
        ...p,
        amount: Number(p.amount),
      })),
      returns: retRows.map((r) => ({
        ...r,
        totalAmount: Number(r.totalAmount),
      })),
      store: settings,
    };
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to load sale invoice.');
  }
}

export async function checkoutSale(
  cashierId: number,
  input: {
    idempotencyKey: string;
    customerId?: number | null;
    items: { productId: number; quantity: number; discount?: number }[];
    payments: {
      method: 'CASH' | 'UPI' | 'CARD';
      amount: number;
      transactionReference?: string;
    }[];
  }
) {
  try {
    if (input.items.length === 0) {
      throw new ServiceError('Cart cannot be empty.', 400);
    }
    if (input.payments.length === 0) {
      throw new ServiceError('At least one payment entry is required.', 400);
    }

    // 1. Idempotency check (prevents duplicate sales on network retry)
    const existingSale = await db
      .select()
      .from(sales)
      .where(eq(sales.idempotencyKey, input.idempotencyKey))
      .limit(1);

    if (existingSale.length > 0) {
      return {
        idempotentReplay: true,
        sale: await getSaleWithDetails(existingSale[0].id),
      };
    }

    const settings = await getStoreSettings();
    const todayStr = new Date().toISOString().slice(0, 10);

    const createdSaleId = await db.transaction(async (tx) => {
      // 2. Verify active cashier session
      const openSessionRows = await tx
        .select()
        .from(cashSessions)
        .where(
          and(
            eq(cashSessions.cashierId, cashierId),
            eq(cashSessions.status, 'OPEN')
          )
        )
        .limit(1);

      if (openSessionRows.length === 0) {
        throw new ServiceError(
          'Please open a register cash session before checkout.',
          400
        );
      }
      const session = openSessionRows[0];

      // 3. Load authoritative products & inventory (never trust browser prices/taxes)
      const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
      const [prodRows, invRows, batchRows] = await Promise.all([
        tx.select().from(products).where(inArray(products.id, productIds)),
        tx.select().from(inventory).where(inArray(inventory.productId, productIds)),
        tx
          .select()
          .from(stockBatches)
          .where(inArray(stockBatches.productId, productIds)),
      ]);

      const prodMap = new Map(prodRows.map((p) => [p.id, p]));
      const invMap = new Map(invRows.map((i) => [i.productId, i]));

      // Aggregate quantities per product for accurate stock verification
      const requestedTotals = new Map<number, number>();
      for (const line of input.items) {
        if (line.quantity <= 0) {
          throw new ServiceError('Item quantity must be greater than zero.', 400);
        }
        requestedTotals.set(
          line.productId,
          (requestedTotals.get(line.productId) || 0) + line.quantity
        );
      }

      for (const [productId, totalQty] of requestedTotals.entries()) {
        const prod = prodMap.get(productId);
        if (!prod || prod.status !== 'active') {
          throw new ServiceError(`Product #${productId} is unavailable.`, 400);
        }

        const inv = invMap.get(productId);
        const available = inv ? Number(inv.quantityOnHand) : 0;
        if (available < totalQty) {
          throw new ServiceError(
            `Insufficient stock for ${prod.name}. Available: ${available} ${prod.unit}.`,
            409
          );
        }

        if (settings.blockExpiredSale) {
          const activeBatches = batchRows.filter(
            (b) => b.productId === productId && Number(b.quantityRemaining) > 0
          );
          const allExpired =
            activeBatches.length > 0 &&
            activeBatches.every((b) => b.expiryDate < todayStr);
          if (allExpired) {
            throw new ServiceError(
              `Sale blocked: all remaining batches of ${prod.name} are expired.`,
              400
            );
          }
        }
      }

      // 4. Authoritative server-side GST & totals calculation (Prices are GST-exclusive taxable base or standard retail inclusive — here sellingPrice is MRP/inclusive or base; let's compute inclusive-friendly clean GST breakdown: taxable = lineNet / (1 + gst/100) so Indian supermarket MRP/selling price matches what customer sees on shelf!)
      let subtotal = 0;
      let taxTotal = 0;
      let discountTotal = 0;
      let grandTotal = 0;

      const preparedLines: {
        productId: number;
        descriptionSnapshot: string;
        hsnSnapshot: string;
        unitSnapshot: string;
        quantity: number;
        unitPrice: number;
        discount: number;
        taxRateSnapshot: number;
        taxAmount: number;
        lineTotal: number;
      }[] = [];

      for (const line of input.items) {
        const prod = prodMap.get(line.productId)!;
        const unitPrice = Number(prod.sellingPrice);
        const gstRate = Number(prod.gstRate);
        const grossLine = round2(unitPrice * line.quantity);
        const lineDiscount = round2(
          Math.min(Math.max(line.discount || 0, 0), grossLine)
        );
        const lineTotal = round2(grossLine - lineDiscount);
        const taxableValue = round2(lineTotal / (1 + gstRate / 100));
        const lineTax = round2(lineTotal - taxableValue);

        subtotal = round2(subtotal + taxableValue);
        taxTotal = round2(taxTotal + lineTax);
        discountTotal = round2(discountTotal + lineDiscount);
        grandTotal = round2(grandTotal + lineTotal);

        preparedLines.push({
          productId: prod.id,
          descriptionSnapshot: prod.name,
          hsnSnapshot: prod.hsnCode,
          unitSnapshot: prod.unit,
          quantity: line.quantity,
          unitPrice,
          discount: lineDiscount,
          taxRateSnapshot: gstRate,
          taxAmount: lineTax,
          lineTotal,
        });
      }

      const cgstTotal = round2(taxTotal / 2);
      const sgstTotal = round2(taxTotal - cgstTotal);

      // 5. Verify payment tender covers grandTotal
      const totalTendered = round2(
        input.payments.reduce((sum, p) => sum + p.amount, 0)
      );
      if (totalTendered + 0.01 < grandTotal) {
        throw new ServiceError(
          `Payment total (₹${fmtMoney(totalTendered)}) is less than invoice total (₹${fmtMoney(grandTotal)}).`,
          400
        );
      }

      // 6. Atomic stock deduction (conditional update prevents concurrent overselling!)
      for (const [productId, totalQty] of requestedTotals.entries()) {
        const deducted = await tx
          .update(inventory)
          .set({
            quantityOnHand: sql`${inventory.quantityOnHand} - ${fmtQty(totalQty)}::numeric`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(inventory.productId, productId),
              sql`${inventory.quantityOnHand} >= ${fmtQty(totalQty)}::numeric`
            )
          )
          .returning();

        if (deducted.length === 0) {
          const prod = prodMap.get(productId);
          throw new ServiceError(
            `Concurrent stock conflict for ${prod?.name || 'item'}. Please refresh cart.`,
            409
          );
        }

        // Deduct FIFO from non-expired stock batches
        let remainingToDeduct = totalQty;
        const fifoBatches = batchRows
          .filter(
            (b) =>
              b.productId === productId &&
              Number(b.quantityRemaining) > 0 &&
              (!settings.blockExpiredSale || b.expiryDate >= todayStr)
          )
          .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

        for (const batch of fifoBatches) {
          if (remainingToDeduct <= 0) break;
          const avail = Number(batch.quantityRemaining);
          const take = Math.min(avail, remainingToDeduct);
          await tx
            .update(stockBatches)
            .set({ quantityRemaining: fmtQty(avail - take) })
            .where(eq(stockBatches.id, batch.id));
          remainingToDeduct = round2(remainingToDeduct - take);
        }
      }

      // 7. Allocate unique sequential invoice number
      const countRes = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(sales);
      const nextSeq = (countRes[0]?.total ?? 0) + 1;
      const invoiceNumber = `${settings.invoicePrefix}-${String(nextSeq).padStart(4, '0')}`;

      const insertedSale = await tx
        .insert(sales)
        .values({
          invoiceNumber,
          idempotencyKey: input.idempotencyKey,
          customerId: input.customerId || null,
          cashierId,
          cashSessionId: session.id,
          subtotal: fmtMoney(subtotal),
          cgstTotal: fmtMoney(cgstTotal),
          sgstTotal: fmtMoney(sgstTotal),
          taxTotal: fmtMoney(taxTotal),
          discountTotal: fmtMoney(discountTotal),
          grandTotal: fmtMoney(grandTotal),
          status: 'COMPLETED',
        })
        .returning();

      const saleRecord = insertedSale[0];

      // 8. Insert immutable sale_items snapshots & stock_movements
      for (const line of preparedLines) {
        await tx.insert(saleItems).values({
          saleId: saleRecord.id,
          productId: line.productId,
          descriptionSnapshot: line.descriptionSnapshot,
          hsnSnapshot: line.hsnSnapshot,
          unitSnapshot: line.unitSnapshot,
          quantity: fmtQty(line.quantity),
          unitPrice: fmtMoney(line.unitPrice),
          discount: fmtMoney(line.discount),
          taxRateSnapshot: fmtMoney(line.taxRateSnapshot),
          taxAmount: fmtMoney(line.taxAmount),
          lineTotal: fmtMoney(line.lineTotal),
        });

        await tx.insert(stockMovements).values({
          productId: line.productId,
          movementType: 'SALE_OUT',
          quantity: fmtQty(-line.quantity),
          referenceType: 'SALE',
          referenceId: invoiceNumber,
          note: `POS sale ${invoiceNumber}`,
          createdBy: cashierId,
        });
      }

      // 9. Record payment splits (cap recorded cash payment at remaining balance so change tendered isn't counted as revenue)
      let remainingDue = grandTotal;
      for (const p of input.payments) {
        if (p.amount <= 0) continue;
        const appliedAmount =
          p.method === 'CASH'
            ? round2(Math.min(p.amount, Math.max(remainingDue, 0)))
            : round2(p.amount);
        remainingDue = round2(remainingDue - appliedAmount);

        await tx.insert(payments).values({
          saleId: saleRecord.id,
          method: p.method,
          amount: fmtMoney(appliedAmount > 0 ? appliedAmount : p.amount),
          status: 'PAID',
          transactionReference: p.transactionReference?.trim() || '',
        });
      }

      await tx.insert(auditLogs).values({
        userId: cashierId,
        action: 'POS_CHECKOUT',
        entity: 'sales',
        entityId: String(saleRecord.id),
        details: `${invoiceNumber} · ₹${fmtMoney(grandTotal)} (${preparedLines.length} items)`,
      });

      if (discountTotal > 0) {
        await tx.insert(auditLogs).values({
          userId: cashierId,
          action: 'POS_PRICE_OVERRIDE',
          entity: 'sales',
          entityId: String(saleRecord.id),
          details: `Manual discount override of ₹${fmtMoney(discountTotal)} applied on ${invoiceNumber}`,
        });
      }

      return saleRecord.id;
    });

    return {
      idempotentReplay: false,
      sale: await getSaleWithDetails(createdSaleId),
    };
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Checkout failed. No stock or payment changes were committed.');
  }
}

export async function listSalesHistory() {
  try {
    const [allSales, allPayments, allUsers, allCustomers, allItems] =
      await Promise.all([
        db.select().from(sales).orderBy(desc(sales.createdAt)).limit(100),
        db.select().from(payments),
        db.select().from(users),
        db.select().from(customers),
        db.select().from(saleItems),
      ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
    const custMap = new Map(allCustomers.map((c) => [c.id, c.name]));

    return allSales.map((s) => {
      const sPayments = allPayments.filter((p) => p.saleId === s.id);
      const itemCount = allItems.filter((i) => i.saleId === s.id).length;
      return {
        ...s,
        subtotal: Number(s.subtotal),
        cgstTotal: Number(s.cgstTotal),
        sgstTotal: Number(s.sgstTotal),
        taxTotal: Number(s.taxTotal),
        discountTotal: Number(s.discountTotal),
        grandTotal: Number(s.grandTotal),
        cashierName: userMap.get(s.cashierId) || 'Cashier',
        customerName: s.customerId ? custMap.get(s.customerId) || 'Customer' : 'Walk-in Customer',
        itemCount,
        paymentMethods: sPayments.map((p) => p.method).join(' + ') || 'CASH',
      };
    });
  } catch (error) {
    throw mapPgError(error, 'Failed to load sales history.');
  }
}

export async function createSaleReturn(
  userId: number,
  saleId: number,
  input: {
    reason: string;
    refundMethod: 'CASH' | 'UPI' | 'CARD' | 'CREDIT_NOTE';
    restock: boolean;
    items: { saleItemId: number; quantity: number }[];
  }
) {
  try {
    if (input.items.length === 0) {
      throw new ServiceError('Select at least one item to return.', 400);
    }

    return await db.transaction(async (tx) => {
      const saleRows = await tx
        .select()
        .from(sales)
        .where(eq(sales.id, saleId))
        .limit(1);

      if (saleRows.length === 0) {
        throw new ServiceError('Original sale not found.', 404);
      }

      const originalItems = await tx
        .select()
        .from(saleItems)
        .where(eq(saleItems.saleId, saleId));

      const itemMap = new Map(originalItems.map((i) => [i.id, i]));
      const returnNumber = `RET-${Date.now().toString().slice(-6)}`;

      let totalRefund = 0;
      const computedLines: {
        saleItemId: number;
        productId: number;
        quantity: number;
        refundAmount: number;
      }[] = [];

      for (const reqItem of input.items) {
        const orig = itemMap.get(reqItem.saleItemId);
        if (!orig) {
          throw new ServiceError('Invalid sale line item.', 400);
        }
        const origQty = Number(orig.quantity);
        if (reqItem.quantity <= 0 || reqItem.quantity > origQty) {
          throw new ServiceError(
            `Return quantity for ${orig.descriptionSnapshot} must be between 1 and ${origQty}.`,
            400
          );
        }
        const unitNet = Number(orig.lineTotal) / origQty;
        const refundAmount = round2(unitNet * reqItem.quantity);
        totalRefund = round2(totalRefund + refundAmount);

        computedLines.push({
          saleItemId: orig.id,
          productId: orig.productId,
          quantity: reqItem.quantity,
          refundAmount,
        });
      }

      const retRows = await tx
        .insert(returns)
        .values({
          saleId,
          returnNumber,
          reason: input.reason.trim(),
          totalAmount: fmtMoney(totalRefund),
          refundMethod: input.refundMethod,
          restock: input.restock,
          createdBy: userId,
        })
        .returning();

      const retRecord = retRows[0];

      for (const line of computedLines) {
        await tx.insert(returnItems).values({
          returnId: retRecord.id,
          saleItemId: line.saleItemId,
          productId: line.productId,
          quantity: fmtQty(line.quantity),
          refundAmount: fmtMoney(line.refundAmount),
          restock: input.restock,
        });

        if (input.restock) {
          await tx
            .update(inventory)
            .set({
              quantityOnHand: sql`${inventory.quantityOnHand} + ${fmtQty(line.quantity)}::numeric`,
              updatedAt: new Date(),
            })
            .where(eq(inventory.productId, line.productId));

          await tx.insert(stockMovements).values({
            productId: line.productId,
            movementType: 'RETURN_IN',
            quantity: fmtQty(line.quantity),
            referenceType: 'RETURN',
            referenceId: returnNumber,
            note: `Customer return (${input.reason.trim()})`,
            createdBy: userId,
          });
        }
      }

      const origGrand = Number(saleRows[0].grandTotal);
      const nextStatus =
        totalRefund >= origGrand - 0.01 ? 'RETURNED' : 'PARTIAL_RETURN';

      await tx
        .update(sales)
        .set({ status: nextStatus })
        .where(eq(sales.id, saleId));

      await tx.insert(auditLogs).values({
        userId,
        action: 'PROCESS_RETURN',
        entity: 'returns',
        entityId: String(retRecord.id),
        details: `${returnNumber} against ${saleRows[0].invoiceNumber} · ₹${fmtMoney(totalRefund)} (${input.refundMethod})`,
      });

      return retRecord;
    });
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to process return.');
  }
}

// ============================================================
// CUSTOMERS, EXPENSES, USERS & AUDIT LOGS
// ============================================================
export async function listCustomers() {
  try {
    return await db.select().from(customers).orderBy(desc(customers.createdAt));
  } catch (error) {
    throw mapPgError(error, 'Failed to fetch customers.');
  }
}

export async function createCustomer(input: {
  name: string;
  phone: string;
  email?: string;
  gstin?: string;
}) {
  try {
    const inserted = await db
      .insert(customers)
      .values({
        name: input.name.trim(),
        phone: input.phone.trim(),
        email: input.email?.trim() || '',
        gstin: input.gstin?.trim().toUpperCase() || '',
      })
      .returning();
    return inserted[0];
  } catch (error) {
    throw mapPgError(error, 'Failed to create customer.');
  }
}

export async function listExpenses() {
  try {
    const [allExp, allUsers] = await Promise.all([
      db.select().from(expenses).orderBy(desc(expenses.expenseDate)),
      db.select().from(users),
    ]);
    const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
    return allExp.map((e) => ({
      ...e,
      amount: Number(e.amount),
      createdByName: e.createdBy ? userMap.get(e.createdBy) || 'Admin' : 'Store',
    }));
  } catch (error) {
    throw mapPgError(error, 'Failed to fetch expenses.');
  }
}

export async function createExpense(
  userId: number,
  input: {
    category: string;
    amount: number;
    description: string;
    referenceNo?: string;
    expenseDate: string;
  }
) {
  try {
    const inserted = await db
      .insert(expenses)
      .values({
        category: input.category.trim(),
        amount: fmtMoney(input.amount),
        description: input.description.trim(),
        referenceNo: input.referenceNo?.trim() || '',
        expenseDate: input.expenseDate,
        createdBy: userId,
      })
      .returning();

    await db.insert(auditLogs).values({
      userId,
      action: 'CREATE_EXPENSE',
      entity: 'expenses',
      entityId: String(inserted[0].id),
      details: `${inserted[0].category} · ₹${inserted[0].amount}`,
    });

    return inserted[0];
  } catch (error) {
    throw mapPgError(error, 'Failed to record expense.');
  }
}

const SAFE_USER_COLUMNS = {
  id: users.id,
  uid: users.uid,
  name: users.name,
  email: users.email,
  role: users.role,
  status: users.status,
  createdAt: users.createdAt,
};

export async function listUsers() {
  try {
    return await db.select(SAFE_USER_COLUMNS).from(users).orderBy(users.id);
  } catch (error) {
    throw mapPgError(error, 'Failed to fetch store users.');
  }
}

export async function createStaffUser(
  actorId: number,
  input: { name: string; email: string; role: string; password?: string }
) {
  try {
    const cleanEmail = input.email.toLowerCase().trim();
    const trimmedPassword = input.password?.trim();
    const hasPassword = Boolean(trimmedPassword);
    const inserted = await db
      .insert(users)
      .values({
        uid: hasPassword
          ? `local:${crypto.randomUUID()}`
          : `pending:${cleanEmail}`,
        name: input.name.trim(),
        email: cleanEmail,
        passwordHash: trimmedPassword ? hashPassword(trimmedPassword) : null,
        role: input.role,
        status: 'active',
      })
      .returning(SAFE_USER_COLUMNS);

    await db.insert(auditLogs).values({
      userId: actorId,
      action: 'CREATE_USER',
      entity: 'users',
      entityId: String(inserted[0].id),
      details: `Added ${inserted[0].email} as ${inserted[0].role}`,
    });

    return inserted[0];
  } catch (error) {
    throw mapPgError(error, 'Failed to add staff member.');
  }
}

export async function updateStaffUser(
  actorId: number,
  targetUserId: number,
  updates: { role?: string; status?: string; name?: string }
) {
  try {
    if (actorId === targetUserId && (updates.role || updates.status === 'inactive')) {
      throw new ServiceError(
        'You cannot change your own role or deactivate your own account.',
        400
      );
    }

    const existingRows = await db
      .select()
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);

    if (existingRows.length === 0) {
      throw new ServiceError('User not found.', 404);
    }

    const target = existingRows[0];
    const removingOwnerAccess =
      target.role === 'owner' &&
      ((updates.role && updates.role !== 'owner') || updates.status === 'inactive');

    if (removingOwnerAccess) {
      const activeOwners = await db
        .select()
        .from(users)
        .where(and(eq(users.role, 'owner'), eq(users.status, 'active')));
      if (activeOwners.length <= 1) {
        throw new ServiceError(
          'At least one active Store Owner must remain assigned.',
          400
        );
      }
    }

    const patch: Partial<typeof users.$inferInsert> = {};
    if (updates.role) patch.role = updates.role;
    if (updates.status) patch.status = updates.status;
    if (updates.name) patch.name = updates.name.trim();

    const updated = await db
      .update(users)
      .set(patch)
      .where(eq(users.id, targetUserId))
      .returning(SAFE_USER_COLUMNS);

    await db.insert(auditLogs).values({
      userId: actorId,
      action: 'UPDATE_USER',
      entity: 'users',
      entityId: String(targetUserId),
      details: `Updated ${updated[0].email} (role: ${target.role} -> ${updated[0].role}, status: ${updated[0].status})`,
    });

    return updated[0];
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw mapPgError(error, 'Failed to update staff user.');
  }
}

export async function listAuditLogs() {
  try {
    const [logs, allUsers] = await Promise.all([
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(60),
      db.select({ id: users.id, name: users.name }).from(users),
    ]);
    const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
    return logs.map((l) => ({
      ...l,
      actorName: l.userId ? userMap.get(l.userId) || 'Staff' : 'System',
    }));
  } catch (error) {
    throw mapPgError(error, 'Failed to load audit logs.');
  }
}

export async function listExpiringBatches(daysAhead = 30) {
  try {
    const cutoff = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const [batches, allProducts] = await Promise.all([
      db
        .select()
        .from(stockBatches)
        .where(lte(stockBatches.expiryDate, cutoff))
        .orderBy(stockBatches.expiryDate),
      db.select().from(products),
    ]);
    const prodMap = new Map(allProducts.map((p) => [p.id, p]));
    return batches
      .filter((b) => Number(b.quantityRemaining) > 0)
      .map((b) => ({
        ...b,
        productName: prodMap.get(b.productId)?.name || 'Unknown',
        quantityRemaining: Number(b.quantityRemaining),
      }));
  } catch (error) {
    throw mapPgError(error, 'Failed to load expiry report.');
  }
}
