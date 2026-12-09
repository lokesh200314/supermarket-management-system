import 'dotenv/config';
import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db, pool } from './index.ts';
import { purchaseItems, stockBatches, storeSettings, users } from './schema.ts';
import {
  approveGoodsReceipt,
  createGoodsReceipt,
} from '../services/grnInspectionService.ts';
import { ensureStockReferenceData } from '../services/stockConditionService.ts';
import {
  approvePurchaseReturn,
  approveStockAdjustment,
  approveStockConditionTransfer,
  completePurchaseReturn,
  createPurchaseReturn,
  createStockAdjustmentRequest,
  createStockConditionTransfer,
} from '../services/stockWorkflowService.ts';
import {
  checkoutSale,
  createCategory,
  createCustomer,
  createExpense,
  createProduct,
  createPurchaseOrder,
  createSaleReturn,
  createSupplier,
  openCashSession,
  updateProduct,
} from '../services/supermarketService.ts';

const PRESERVED_TABLES = new Set([
  'users',
  'store_settings',
  'stock_conditions',
  'store_locations',
]);

const pause = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

function addDays(days: number): string {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

async function clearNonUserData() {
  const tablesRes = await pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
  );
  const toClear = tablesRes.rows
    .map((r) => r.tablename)
    .filter((t) => !PRESERVED_TABLES.has(t));

  if (toClear.length > 0) {
    const quoted = toClear.map((t) => `"${t}"`).join(', ');
    await pool.query(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE`);
  }
}

async function seed() {
  const existingUsers = await db.select().from(users).orderBy(users.id);
  const actor =
    existingUsers.find((u) => u.role === 'owner' && u.status === 'active') ||
    existingUsers.find((u) => u.status === 'active') ||
    existingUsers[0];

  if (!actor) {
    throw new Error(
      'No existing user found in users table. Sign in or create an owner user first before seeding.'
    );
  }

  console.log(
    `Preserving existing user #${actor.id} (${actor.name} <${actor.email}>, role=${actor.role})...`
  );

  await clearNonUserData();
  const { conditionByCode } = await ensureStockReferenceData();
  const goodCondId = conditionByCode.get('GOOD')!.id;
  const damagedCondId = conditionByCode.get('DAMAGED')!.id;
  const quarantineCondId = conditionByCode.get('QUARANTINE')!.id;

  const settingsRows = await db.select().from(storeSettings).limit(1);
  const originalAllowSelf = settingsRows[0]?.allowSelfApproval ?? false;
  if (settingsRows[0] && !originalAllowSelf) {
    await db
      .update(storeSettings)
      .set({ allowSelfApproval: true })
      .where(eq(storeSettings.id, settingsRows[0].id));
  }

  try {
    // 1. Categories
    const [
      catRice,
      catDairy,
      catProduce,
      catOils,
      catBeverages,
      catHomeCare,
    ] = await Promise.all([
      createCategory('Rice & Grains', 'Staple rice, pulses, salt & dry grains'),
      createCategory('Dairy & Eggs', 'Fresh milk, curd, butter & farm eggs'),
      createCategory('Fresh Produce', 'Fruits and daily fresh vegetables'),
      createCategory('Oils & Ghee', 'Cooking oils and traditional ghee'),
      createCategory('Beverages & Snacks', 'Coffee, tea, biscuits & drinks'),
      createCategory('Home Care', 'Cleaning & household essentials'),
    ]);

    // 2. Products (openingStock set cleanly; additional batches come via PO & GRN)
    const basmati = await createProduct(actor.id, {
      categoryId: catRice.id,
      name: 'India Gate Basmati Rice 5KG',
      sku: 'RIC-BAS-5KG',
      barcode: '8901234000011',
      brand: 'India Gate',
      unit: 'pack',
      hsnCode: '1006',
      gstRate: 5,
      costPrice: 460,
      sellingPrice: 540,
      mrp: 590,
      openingStock: 0,
      reorderLevel: 12,
      isExpiryControlled: true,
      nearExpiryDays: 45,
      allocationPolicy: 'FEFO',
    });

    const ponni = await createProduct(actor.id, {
      categoryId: catRice.id,
      name: 'Ponni Boiled Rice 10KG',
      sku: 'RIC-PON-10K',
      barcode: '8901234000028',
      brand: 'Kaveri Farms',
      unit: 'pack',
      hsnCode: '1006',
      gstRate: 5,
      costPrice: 580,
      sellingPrice: 660,
      mrp: 710,
      openingStock: 14,
      reorderLevel: 8,
      batchNumber: 'PON-OPN-01',
      expiryDate: addDays(180),
      isExpiryControlled: true,
      nearExpiryDays: 30,
      allocationPolicy: 'FEFO',
    });

    const milk = await createProduct(actor.id, {
      categoryId: catDairy.id,
      name: 'Aavin Full Cream Milk 1L',
      sku: 'DRY-MLK-1L',
      barcode: '8901234000035',
      brand: 'Aavin',
      unit: 'pack',
      hsnCode: '0401',
      gstRate: 0,
      costPrice: 54,
      sellingPrice: 62,
      mrp: 64,
      openingStock: 0,
      reorderLevel: 20,
      isExpiryControlled: true,
      nearExpiryDays: 7,
      allocationPolicy: 'FEFO',
    });

    const curd = await createProduct(actor.id, {
      categoryId: catDairy.id,
      name: 'Hatsun Fresh Curd 400g',
      sku: 'DRY-CRD-400',
      barcode: '8901234000042',
      brand: 'Hatsun',
      unit: 'pack',
      hsnCode: '0403',
      gstRate: 5,
      costPrice: 32,
      sellingPrice: 40,
      mrp: 42,
      openingStock: 0,
      reorderLevel: 15,
      isExpiryControlled: true,
      nearExpiryDays: 5,
      allocationPolicy: 'FEFO',
    });

    const eggs = await createProduct(actor.id, {
      categoryId: catDairy.id,
      name: 'Farm Fresh Brown Eggs (12 Pack)',
      sku: 'DRY-EGG-12P',
      barcode: '8901234000059',
      brand: 'Suguna',
      unit: 'pack',
      hsnCode: '0407',
      gstRate: 0,
      costPrice: 88,
      sellingPrice: 108,
      mrp: 115,
      openingStock: 18,
      reorderLevel: 10,
      batchNumber: 'EGG-OPN-01',
      expiryDate: addDays(16),
      isExpiryControlled: true,
      nearExpiryDays: 6,
      allocationPolicy: 'FEFO',
    });

    const apples = await createProduct(actor.id, {
      categoryId: catProduce.id,
      name: 'Ooty Fresh Apples 1KG',
      sku: 'FRU-APL-1KG',
      barcode: '8901234000066',
      brand: 'Fresh Harvest',
      unit: 'kg',
      hsnCode: '0808',
      gstRate: 0,
      costPrice: 140,
      sellingPrice: 185,
      mrp: 200,
      openingStock: 0,
      reorderLevel: 12,
      isExpiryControlled: true,
      nearExpiryDays: 10,
      allocationPolicy: 'FEFO',
    });

    const sunflowerOil = await createProduct(actor.id, {
      categoryId: catOils.id,
      name: 'Gold Winner Sunflower Oil 1L',
      sku: 'OIL-SUN-1L',
      barcode: '8901234000073',
      brand: 'Gold Winner',
      unit: 'ltr',
      hsnCode: '1512',
      gstRate: 5,
      costPrice: 128,
      sellingPrice: 148,
      mrp: 165,
      openingStock: 0,
      reorderLevel: 18,
      isExpiryControlled: true,
      nearExpiryDays: 30,
      allocationPolicy: 'FEFO',
    });

    // Low-stock product example
    await createProduct(actor.id, {
      categoryId: catOils.id,
      name: 'Idhayam Sesame Oil 500ml',
      sku: 'OIL-SES-500',
      barcode: '8901234000080',
      brand: 'Idhayam',
      unit: 'ltr',
      hsnCode: '1515',
      gstRate: 5,
      costPrice: 175,
      sellingPrice: 205,
      mrp: 220,
      openingStock: 6,
      reorderLevel: 10, // Low stock example
      batchNumber: 'SES-OPN-01',
      expiryDate: addDays(210),
      isExpiryControlled: true,
      nearExpiryDays: 30,
      allocationPolicy: 'FEFO',
    });

    const coffee = await createProduct(actor.id, {
      categoryId: catBeverages.id,
      name: 'Bru Instant Coffee 200g',
      sku: 'BEV-COF-200',
      barcode: '8901234000097',
      brand: 'Bru',
      unit: 'pack',
      hsnCode: '2101',
      gstRate: 18,
      costPrice: 290,
      sellingPrice: 345,
      mrp: 375,
      openingStock: 25,
      reorderLevel: 8,
      batchNumber: 'COF-OPN-01',
      expiryDate: addDays(300),
      isExpiryControlled: true,
      nearExpiryDays: 30,
      allocationPolicy: 'FEFO',
    });

    const salt = await createProduct(actor.id, {
      categoryId: catRice.id,
      name: 'Tata Salt Iodized 1KG',
      sku: 'GRN-SLT-1KG',
      barcode: '8901234000103',
      brand: 'Tata',
      unit: 'pack',
      hsnCode: '2501',
      gstRate: 0,
      costPrice: 22,
      sellingPrice: 28,
      mrp: 30,
      openingStock: 45,
      reorderLevel: 15,
      batchNumber: 'SLT-OPN-01',
      isExpiryControlled: false,
      nearExpiryDays: 30,
      allocationPolicy: 'FIFO',
    });

    const vimGel = await createProduct(actor.id, {
      categoryId: catHomeCare.id,
      name: 'Vim Dishwash Gel 750ml',
      sku: 'HOM-VIM-750',
      barcode: '8901234000110',
      brand: 'Vim',
      unit: 'pcs',
      hsnCode: '3402',
      gstRate: 18,
      costPrice: 135,
      sellingPrice: 165,
      mrp: 185,
      openingStock: 20,
      reorderLevel: 8,
      batchNumber: 'VIM-OPN-01',
      isExpiryControlled: false,
      nearExpiryDays: 30,
      allocationPolicy: 'FIFO',
    });

    // Unused inactive sample product (demonstrates Reactivate / flow-safe Delete in ProductsView)
    const seasonalMango = await createProduct(actor.id, {
      categoryId: catProduce.id,
      name: 'Alphonso Mango Box 2KG',
      sku: 'FRU-MNG-2KG',
      barcode: '8901234000127',
      brand: 'Seasonal Farms',
      unit: 'pack',
      hsnCode: '0804',
      gstRate: 0,
      costPrice: 260,
      sellingPrice: 340,
      mrp: 360,
      openingStock: 0,
      reorderLevel: 5,
      isExpiryControlled: true,
      nearExpiryDays: 5,
      allocationPolicy: 'FEFO',
    });
    await updateProduct(actor.id, seasonalMango.id, { status: 'inactive' });

    // 3. Suppliers
    const supAgro = await createSupplier(actor.id, {
      name: 'Sri Murugan Agro Foods',
      phone: '9840100101',
      email: 'orders@muruganagro.in',
      address: '14 Grain Market Road, Koyambedu, Chennai',
      gstin: '33AABCS1421F1Z2',
    });
    const supDairy = await createSupplier(actor.id, {
      name: 'Kaveri Dairy & Cold Chain',
      phone: '9840100202',
      email: 'dispatch@kaveridairy.in',
      address: '88 Milk Colony, Madhavaram, Chennai',
      gstin: '33AAACK9182D1Z9',
    });
    const supFmcg = await createSupplier(actor.id, {
      name: 'Metro FMCG Distributors',
      phone: '9840100303',
      email: 'supply@metrofmcg.in',
      address: '215 Industrial Estate, Guindy, Chennai',
      gstin: '33AABCM7720R1Z4',
    });

    // 4. Purchase Orders (1 Received via GRN, 1 Partial via GRN, 1 Pending ORDERED)
    const po1 = await createPurchaseOrder(actor.id, {
      supplierId: supAgro.id,
      supplierInvoiceNo: 'INV-MA-4102',
      receiveImmediately: false,
      items: [
        {
          productId: basmati.id,
          orderedQty: 60,
          unitCost: 460,
          batchNumber: 'BAS-26A',
          expiryDate: addDays(240),
        },
        {
          productId: sunflowerOil.id,
          orderedQty: 40,
          unitCost: 128,
          batchNumber: 'OIL-26A',
          expiryDate: addDays(180),
        },
      ],
    });
    await pause();

    const po2 = await createPurchaseOrder(actor.id, {
      supplierId: supDairy.id,
      supplierInvoiceNo: 'INV-KD-9021',
      receiveImmediately: false,
      items: [
        {
          productId: milk.id,
          orderedQty: 50,
          unitCost: 54,
          batchNumber: 'MLK-26A',
          expiryDate: addDays(4), // Near expiry test batch
        },
        {
          productId: curd.id,
          orderedQty: 40,
          unitCost: 32,
          batchNumber: 'CRD-26A',
          expiryDate: addDays(14),
        },
      ],
    });
    await pause();

    // Pending PO ready to receive in Purchasing / GRN UI
    await createPurchaseOrder(actor.id, {
      supplierId: supFmcg.id,
      supplierInvoiceNo: '',
      receiveImmediately: false,
      items: [
        {
          productId: coffee.id,
          orderedQty: 30,
          unitCost: 288,
          batchNumber: 'COF-NEW-1',
          expiryDate: addDays(365),
        },
        {
          productId: vimGel.id,
          orderedQty: 24,
          unitCost: 132,
          batchNumber: 'VIM-NEW-1',
          expiryDate: addDays(540),
        },
      ],
    });

    const po1Items = await db
      .select()
      .from(purchaseItems)
      .where(eq(purchaseItems.purchaseOrderId, po1.id));
    const po2Items = await db
      .select()
      .from(purchaseItems)
      .where(eq(purchaseItems.purchaseOrderId, po2.id));

    // 5. Goods Receipts (GRN #1 APPROVED, GRN #2 APPROVED with Near Expiry + Expired, GRN #3 SUBMITTED pending approval)
    const grn1 = await createGoodsReceipt(actor.id, {
      supplierId: supAgro.id,
      purchaseOrderId: po1.id,
      supplierInvoiceNo: 'INV-MA-4102',
      receivedDate: addDays(-5),
      remarks: 'Full grain & oil consignment received',
      status: 'SUBMITTED',
      items: [
        {
          purchaseItemId: po1Items.find((i) => i.productId === basmati.id)!.id,
          productId: basmati.id,
          batchNumber: 'BAS-26A',
          manufacturingDate: addDays(-30),
          expiryDate: addDays(240),
          purchasePrice: 460,
          mrp: 590,
          receivedQty: 60,
          acceptedQty: 52,
          damagedQty: 4,
          quarantineQty: 4,
          rejectedQty: 0,
          remarks: '4 torn bags damaged, 4 moisture-checked in quarantine',
        },
        {
          purchaseItemId: po1Items.find((i) => i.productId === sunflowerOil.id)!
            .id,
          productId: sunflowerOil.id,
          batchNumber: 'OIL-26A',
          manufacturingDate: addDays(-25),
          expiryDate: addDays(180),
          purchasePrice: 128,
          mrp: 165,
          receivedQty: 40,
          acceptedQty: 38,
          damagedQty: 2,
          quarantineQty: 0,
          rejectedQty: 0,
          remarks: '2 pouches leaking seal',
        },
      ],
    });
    await approveGoodsReceipt(actor.id, grn1!.id);
    await pause();

    // GRN #2: Partial receiving of PO #2 + an old expired apple lot for visibility
    const grn2 = await createGoodsReceipt(actor.id, {
      supplierId: supDairy.id,
      purchaseOrderId: po2.id,
      supplierInvoiceNo: 'INV-KD-9021',
      receivedDate: addDays(-2),
      remarks: 'Cold chain morning delivery (partial PO #2)',
      status: 'SUBMITTED',
      items: [
        {
          purchaseItemId: po2Items.find((i) => i.productId === milk.id)!.id,
          productId: milk.id,
          batchNumber: 'MLK-26A',
          manufacturingDate: addDays(-3),
          expiryDate: addDays(4), // Automatically classified NEAR_EXPIRY
          purchasePrice: 54,
          mrp: 64,
          receivedQty: 30,
          acceptedQty: 28,
          damagedQty: 2,
          quarantineQty: 0,
          rejectedQty: 0,
          remarks: 'Approaching 7-day threshold',
        },
        {
          purchaseItemId: po2Items.find((i) => i.productId === curd.id)!.id,
          productId: curd.id,
          batchNumber: 'CRD-26A',
          manufacturingDate: addDays(-2),
          expiryDate: addDays(14),
          purchasePrice: 32,
          mrp: 42,
          receivedQty: 30,
          acceptedQty: 30,
          damagedQty: 0,
          quarantineQty: 0,
          rejectedQty: 0,
          remarks: 'Fresh chilled lot',
        },
        {
          productId: apples.id,
          batchNumber: 'APL-OLD-1',
          manufacturingDate: addDays(-20),
          expiryDate: addDays(-2), // Automatically classified EXPIRED (blocked from POS)
          purchasePrice: 140,
          mrp: 200,
          receivedQty: 5,
          acceptedQty: 5,
          damagedQty: 0,
          quarantineQty: 0,
          rejectedQty: 0,
          remarks: 'Past shelf-life lot held as Expired',
        },
      ],
    });
    await approveGoodsReceipt(actor.id, grn2!.id);
    await pause();

    // GRN #3: Pending approval in GRN screen
    await createGoodsReceipt(actor.id, {
      supplierId: supAgro.id,
      supplierInvoiceNo: 'INV-MA-4199',
      receivedDate: addDays(0),
      remarks: 'Fresh apple replenishment awaiting manager sign-off',
      status: 'SUBMITTED',
      items: [
        {
          productId: apples.id,
          batchNumber: 'APL-NEW-1',
          manufacturingDate: addDays(-1),
          expiryDate: addDays(20),
          purchasePrice: 142,
          mrp: 200,
          receivedQty: 25,
          acceptedQty: 23,
          damagedQty: 2,
          quarantineQty: 0,
          rejectedQty: 0,
          remarks: '2 kg bruised in transit',
        },
      ],
    });

    // Lookup created batches for Condition Transfer, Adjustment & Purchase Return
    const allBatches = await db.select().from(stockBatches);
    const basmatiBatch = allBatches.find((b) => b.batchNumber === 'BAS-26A')!;
    const coffeeBatch = allBatches.find((b) => b.batchNumber === 'COF-OPN-01')!;
    const oilBatch = allBatches.find((b) => b.batchNumber === 'OIL-26A')!;

    // 6. Stock Operations:
    // 6a. Approved Condition Transfer (2 Basmati Good -> Damaged on aisle)
    const trApproved = await createStockConditionTransfer(actor.id, {
      reason: '2 Basmati bags punctured during shelf stacking',
      remarks: 'Moved to damaged bin for supplier claim',
      items: [
        {
          productId: basmati.id,
          batchId: basmatiBatch.id,
          fromConditionId: goodCondId,
          toConditionId: damagedCondId,
          quantity: 2,
        },
      ],
    });
    await approveStockConditionTransfer(actor.id, trApproved.id);
    await pause();

    // 6b. Pending Condition Transfer (Quarantine -> Good waiting approval in Stock Operations)
    await createStockConditionTransfer(actor.id, {
      reason: 'Quarantine moisture check passed for 3 Basmati packs',
      remarks: 'Ready for manager sign-off',
      items: [
        {
          productId: basmati.id,
          batchId: basmatiBatch.id,
          fromConditionId: quarantineCondId,
          toConditionId: goodCondId,
          quantity: 3,
        },
      ],
    });
    await pause();

    // 6c. Approved Stock Adjustment (Coffee count 25 -> 23)
    const adjApproved = await createStockAdjustmentRequest(actor.id, {
      status: 'PENDING',
      reason: 'Physical stock mismatch',
      remarks: 'Weekly cycle count variance on beverage shelf',
      items: [
        {
          productId: coffee.id,
          batchId: coffeeBatch.id,
          conditionId: goodCondId,
          physicalQty: 23,
        },
      ],
    });
    await approveStockAdjustment(actor.id, adjApproved.id);
    await pause();

    // 6d. Pending Stock Adjustment (Salt count 45 -> 43 waiting approval)
    const saltBatch = allBatches.find((b) => b.batchNumber === 'SLT-OPN-01')!;
    await createStockAdjustmentRequest(actor.id, {
      status: 'PENDING',
      reason: 'Inventory counting correction',
      remarks: 'Pending manager verification',
      items: [
        {
          productId: salt.id,
          batchId: saltBatch.id,
          conditionId: goodCondId,
          physicalQty: 43,
        },
      ],
    });
    await pause();

    // 6e. Completed Purchase Return (Return 2 damaged Sunflower Oil pouches to supplier)
    const purRet = await createPurchaseReturn(actor.id, {
      supplierId: supAgro.id,
      purchaseOrderId: po1.id,
      grnId: grn1!.id,
      reason: 'Damaged pouches on arrival (leaking seal)',
      creditNoteNo: 'CN-MA-881',
      refundStatus: 'REFUNDED',
      items: [
        {
          productId: sunflowerOil.id,
          batchId: oilBatch.id,
          conditionId: damagedCondId,
          quantity: 2,
          unitCost: 128,
        },
      ],
    });
    await approvePurchaseReturn(actor.id, purRet.id);
    await completePurchaseReturn(actor.id, purRet.id);

    // 7. Customers, Cash Register & POS Sales + Customer Return
    const [cust1, cust2] = await Promise.all([
      createCustomer({
        name: 'Karthik Subramanian',
        phone: '9840112233',
        email: 'karthik.s@example.com',
      }),
      createCustomer({
        name: 'Priya Ramanathan',
        phone: '9840445566',
        email: 'priya.r@example.com',
      }),
    ]);
    await createCustomer({
      name: 'Vignesh Catering Services',
      phone: '9840778899',
      email: 'billing@vigneshcatering.in',
      gstin: '33AAACV4512P1Z8',
    });

    await openCashSession(actor.id, 'Counter 01', 2000);

    const sale1 = await checkoutSale(actor.id, {
      idempotencyKey: `seed-sale-1-${crypto.randomUUID()}`,
      customerId: cust1.id,
      items: [
        { productId: basmati.id, quantity: 2 },
        { productId: sunflowerOil.id, quantity: 3 },
        { productId: salt.id, quantity: 2 },
      ],
      payments: [{ method: 'UPI', amount: 1580, transactionReference: 'UPI-884120' }],
    });
    await pause();

    const sale2 = await checkoutSale(actor.id, {
      idempotencyKey: `seed-sale-2-${crypto.randomUUID()}`,
      customerId: cust2.id,
      items: [
        { productId: curd.id, quantity: 4 },
        { productId: eggs.id, quantity: 2 },
        { productId: coffee.id, quantity: 1 },
      ],
      payments: [{ method: 'CASH', amount: 721 }],
    });
    await pause();

    await checkoutSale(actor.id, {
      idempotencyKey: `seed-sale-3-${crypto.randomUUID()}`,
      items: [
        { productId: ponni.id, quantity: 1 },
        { productId: vimGel.id, quantity: 2 },
      ],
      payments: [{ method: 'CARD', amount: 990, transactionReference: 'POS-9912' }],
    });

    // Customer return of 1 Coffee jar from sale2 -> lands in RETURNED condition
    const coffeeSaleItem = sale2.sale.items.find(
      (i) => i.productId === coffee.id
    )!;
    await createSaleReturn(actor.id, sale2.sale.id, {
      reason: 'Customer picked instant instead of filter coffee',
      refundMethod: 'CASH',
      restock: true,
      items: [{ saleItemId: coffeeSaleItem.id, quantity: 1 }],
    });

    // 8. Store Expenses
    await createExpense(actor.id, {
      category: 'Utilities',
      amount: 4850,
      description: 'TANGEDCO Store Electricity & Chiller Load',
      referenceNo: 'EB-2026-12',
      expenseDate: addDays(-3),
    });
    await createExpense(actor.id, {
      category: 'Packaging',
      amount: 1650,
      description: 'Eco kraft carry bags & thermal receipt rolls',
      referenceNo: 'PKG-440',
      expenseDate: addDays(-1),
    });
    await createExpense(actor.id, {
      category: 'Maintenance',
      amount: 1200,
      description: 'Dairy chiller preventive servicing',
      referenceNo: 'MNT-109',
      expenseDate: addDays(0),
    });

    console.log(
      `Seed complete! Seeded 6 categories, 12 products, 3 suppliers, 3 POs, 3 GRNs, stock transfers/adjustments/purchase return, 3 customers, 3 POS sales (${sale1.sale.invoiceNumber}..), 1 customer return, and 3 expenses.`
    );
  } finally {
    if (settingsRows[0] && !originalAllowSelf) {
      await db
        .update(storeSettings)
        .set({ allowSelfApproval: originalAllowSelf })
        .where(eq(storeSettings.id, settingsRows[0].id));
    }
    await pool.end();
  }
}

seed().catch(async (err) => {
  console.error('Database seed failed:', err);
  await pool.end();
  process.exit(1);
});
