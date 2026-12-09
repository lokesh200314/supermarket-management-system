import { FunctionDeclaration, Type } from '@google/genai';
import {
  getInventoryOverview,
  listExpiringBatches,
} from '../../services/supermarketService.ts';
import { fragmentRows } from '../fragmentation/chunkRetriever.ts';
import { ToolExecutionResult } from '../types.ts';

export const stockToolDeclaration: FunctionDeclaration = {
  name: 'get_inventory_stocks',
  description:
    'Fetch live product stock levels, selling prices, units, low-stock flags, and upcoming batch expiries from the Fresh Mart PostgreSQL database.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      search: {
        type: Type.STRING,
        description:
          'Optional product name, SKU, barcode, or category filter (e.g. "Apple", "Milk"). Omit to list overall stocks.',
      },
      onlyLowStock: {
        type: Type.BOOLEAN,
        description:
          'Set true when the user specifically asks for low-stock or out-of-stock products.',
      },
    },
  },
};

export async function runStockTool(
  args: Record<string, unknown>
): Promise<ToolExecutionResult> {
  const search = typeof args.search === 'string' ? args.search : '';
  const onlyLowStock = Boolean(args.onlyLowStock);

  const [{ balances }, expiringBatches] = await Promise.all([
    getInventoryOverview(),
    listExpiringBatches(30),
  ]);

  const query = search.trim().toLowerCase();
  let items = balances.filter((b) => b.status === 'active');

  if (query) {
    items = items.filter(
      (b) =>
        b.name.toLowerCase().includes(query) ||
        b.sku.toLowerCase().includes(query) ||
        b.category.toLowerCase().includes(query)
    );
  }

  if (onlyLowStock) {
    items = items.filter((b) => b.isLowStock);
  }

  const mappedStocks = items.map((b) => ({
    name: b.name,
    sku: b.sku,
    category: b.category,
    unit: b.unit,
    quantityOnHand: b.quantityOnHand,
    reorderLevel: b.reorderLevel,
    isLowStock: b.isLowStock,
    sellingPrice: b.sellingPrice,
  }));

  const stockFragment = fragmentRows(mappedStocks, 15);

  const todayStr = new Date().toISOString().slice(0, 10);
  const mappedExpiring = expiringBatches
    .filter((b) => !query || b.productName.toLowerCase().includes(query))
    .map((b) => ({
      productName: b.productName,
      batchNumber: b.batchNumber,
      expiryDate: b.expiryDate,
      quantityRemaining: b.quantityRemaining,
      isExpired: b.expiryDate < todayStr,
    }));

  const expiryFragment = fragmentRows(mappedExpiring, 8);

  return {
    matchedCount: stockFragment.totalMatched,
    preview: stockFragment.items.slice(0, 5),
    output: {
      totalActiveProductsMatched: stockFragment.totalMatched,
      truncated: stockFragment.truncated,
      lowStockCount: balances.filter((b) => b.status === 'active' && b.isLowStock)
        .length,
      outOfStockCount: balances.filter(
        (b) => b.status === 'active' && b.quantityOnHand <= 0
      ).length,
      stocks: stockFragment.items,
      expiringSoon: expiryFragment.items,
    },
  };
}
