import { Router } from 'express';
import { requirePermission } from '../middleware/auth.ts';
import { getDashboardOverview } from '../services/supermarketService.ts';
import { sendError } from '../utils/http.ts';

export const dashboardRouter = Router();

dashboardRouter.get(
  '/',
  requirePermission('dashboard:view'),
  async (_req, res) => {
    try {
      const data = await getDashboardOverview();
      res.json({ success: true, message: 'Dashboard loaded.', data });
    } catch (error) {
      sendError(res, error);
    }
  }
);
