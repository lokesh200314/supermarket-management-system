import { Router } from 'express';
import { z } from 'zod';
import {
  AuthRequest,
  loginWithEmailPassword,
  requireAuth,
} from '../middleware/auth.ts';
import { getStoreSettings } from '../services/supermarketService.ts';
import { sendError } from '../utils/http.ts';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.').max(128),
});

authRouter.post('/login', async (req, res) => {
  try {
    const body = loginSchema.parse(req.body);
    const { token, user } = await loginWithEmailPassword(body);
    const store = await getStoreSettings();
    res.json({
      success: true,
      message: 'Signed in successfully.',
      data: { token, user, store },
    });
  } catch (error) {
    sendError(res, error);
  }
});

authRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const store = await getStoreSettings();
    res.json({
      success: true,
      message: 'Authenticated session loaded.',
      data: {
        user: req.dbUser,
        store,
      },
    });
  } catch (error) {
    sendError(res, error);
  }
});
