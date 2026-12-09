import { AiKnowledgeFragment } from '../types.ts';

/**
 * Small, focused knowledge chunks for Fresh Mart.
 * Only matching fragments are loaded into Gemini's prompt to keep token usage low.
 */
export const STORE_KNOWLEDGE_FRAGMENTS: AiKnowledgeFragment[] = [
  {
    id: 'inventory-rules',
    title: 'Inventory & Stock Rules',
    keywords: ['stock', 'inventory', 'qty', 'quantity', 'available', 'unit', 'price'],
    content:
      'Inventory tracks active products with live quantityOnHand, unit (kg/pack/pcs/ltr), costPrice, and sellingPrice in INR (₹). Products added to Catalog start with 0 stock until received via Goods Receiving.',
  },
  {
    id: 'low-stock-alerts',
    title: 'Low Stock & Reorder Rules',
    keywords: ['low', 'reorder', 'out', 'empty', 'shortage', 'restock', 'alert'],
    content:
      'A product is marked isLowStock = true whenever quantityOnHand <= reorderLevel. Items at 0 quantity are out of stock and blocked from POS checkout until restocked.',
  },
  {
    id: 'expiry-fefo-rules',
    title: 'Batch Expiry & FEFO Rules',
    keywords: ['expir', 'batch', 'old', 'fresh', 'fefo', 'date', 'spoil'],
    content:
      'Each received shipment creates a tracked stock batch with a batchNumber and expiryDate. Batches whose expiryDate < today are expired; batches within 30 days should be highlighted for clearance or return.',
  },
];
