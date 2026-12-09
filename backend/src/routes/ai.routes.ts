import { Router } from 'express';
import { z } from 'zod';
import { askStockAssistant } from '../ai/index.ts';
import { sendError } from '../utils/http.ts';

export const aiRouter = Router();

const chatSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Please enter a message for the AI assistant.')
    .max(500),
});

aiRouter.post('/chat', async (req, res) => {
  try {
    const { message } = chatSchema.parse(req.body);
    const data = await askStockAssistant(message);
    res.json({ success: true, message: 'AI response generated.', data });
  } catch (error) {
    sendError(res, error);
  }
});
