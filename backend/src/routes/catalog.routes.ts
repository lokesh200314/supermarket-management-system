import { Router } from 'express';
import { z } from 'zod';
import { AuthRequest, requirePermission } from '../middleware/auth.ts';
import {
  createCategory,
  createProduct,
  deactivateProduct,
  findProductByBarcode,
  listCategories,
  listProducts,
  updateProduct,
} from '../services/supermarketService.ts';
import { parsePositiveId, sendError } from '../utils/http.ts';

export const catalogRouter = Router();

catalogRouter.get(
  '/categories',
  requirePermission('products:view'),
  async (_req, res) => {
    try {
      const data = await listCategories();
      res.json({ success: true, message: 'Categories loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const createCategorySchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(240).optional().default(''),
});

catalogRouter.post(
  '/categories',
  requirePermission('products:manage'),
  async (req, res) => {
    try {
      const body = createCategorySchema.parse(req.body);
      const data = await createCategory(body.name, body.description);
      res.status(201).json({
        success: true,
        message: 'Category created successfully.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

catalogRouter.get(
  '/products',
  requirePermission('products:view'),
  async (req, res) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      const includeInactive = req.query.includeInactive === 'true';
      const data = await listProducts(search, includeInactive);
      res.json({ success: true, message: 'Products loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

catalogRouter.get(
  '/products/barcode/:code',
  requirePermission('products:view'),
  async (req, res) => {
    try {
      const data = await findProductByBarcode(String(req.params.code || ''));
      res.json({ success: true, message: 'Product found.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const createProductSchema = z.object({
  categoryId: z.coerce.number().int().positive(),
  name: z.string().min(2).max(160),
  sku: z.string().min(2).max(40),
  barcode: z.string().min(4).max(40),
  brand: z.string().max(80).optional().default('Generic'),
  unit: z.enum(['pcs', 'kg', 'g', 'ltr', 'ml', 'pack', 'box']).default('pcs'),
  hsnCode: z.string().min(2).max(16).default('2106'),
  gstRate: z.coerce.number().min(0).max(28),
  costPrice: z.coerce.number().positive(),
  sellingPrice: z.coerce.number().positive(),
  mrp: z.coerce.number().positive(),
  openingStock: z.coerce.number().min(0).default(0),
  reorderLevel: z.coerce.number().min(0).default(10),
  batchNumber: z.string().max(40).optional(),
  expiryDate: z.string().max(20).optional(),
});

catalogRouter.post(
  '/products',
  requirePermission('products:manage'),
  async (req: AuthRequest, res) => {
    try {
      const body = createProductSchema.parse(req.body);
      const data = await createProduct(req.dbUser!.id, body);
      res.status(201).json({
        success: true,
        message: 'Product created successfully.',
        data,
      });
    } catch (error) {
      sendError(res, error);
    }
  }
);

const updateProductSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  brand: z.string().max(80).optional(),
  unit: z.enum(['pcs', 'kg', 'g', 'ltr', 'ml', 'pack', 'box']).optional(),
  hsnCode: z.string().min(2).max(16).optional(),
  gstRate: z.coerce.number().min(0).max(28).optional(),
  costPrice: z.coerce.number().positive().optional(),
  sellingPrice: z.coerce.number().positive().optional(),
  mrp: z.coerce.number().positive().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  reorderLevel: z.coerce.number().min(0).optional(),
});

catalogRouter.patch(
  '/products/:id',
  requirePermission('products:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'product ID');
      const body = updateProductSchema.parse(req.body);
      const data = await updateProduct(req.dbUser!.id, id, body);
      res.json({ success: true, message: 'Product updated.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);

catalogRouter.delete(
  '/products/:id',
  requirePermission('products:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveId(req.params.id, 'product ID');
      const data = await deactivateProduct(req.dbUser!.id, id);
      res.json({ success: true, message: 'Product deactivated.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);
