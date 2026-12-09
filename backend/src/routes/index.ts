import { Router } from 'express';
import { requireAuth } from '../middleware/auth.ts';
import { adminRouter } from './admin.routes.ts';
import { aiRouter } from './ai.routes.ts';
import { authRouter } from './auth.routes.ts';
import { catalogRouter } from './catalog.routes.ts';
import { dashboardRouter } from './dashboard.routes.ts';
import { inventoryRouter } from './inventory.routes.ts';
import { purchasingRouter } from './purchasing.routes.ts';
import { salesRouter } from './sales.routes.ts';

export const apiV1Router = Router();

// Auth endpoints handle their own protection (POST /login is public, GET /me requires auth)
apiV1Router.use('/auth', authRouter);

// All remaining /api/v1 endpoints require verified Bearer token
apiV1Router.use(requireAuth);
apiV1Router.use('/dashboard', dashboardRouter);
apiV1Router.use('/ai', aiRouter);
apiV1Router.use('/', catalogRouter);
apiV1Router.use('/inventory', inventoryRouter);
apiV1Router.use('/', purchasingRouter);
apiV1Router.use('/', salesRouter);
apiV1Router.use('/', adminRouter);
