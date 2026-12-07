import 'dotenv/config';
import express from 'express';
import { apiV1Router } from './routes/index.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_ORIGINS = (
  process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173'
)
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

// Security & CORS headers
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader(
    'Access-Control-Allow-Methods',
    'GET, POST, PATCH, PUT, DELETE, OPTIONS'
  );
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  return next();
});

app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/health', (_req, res) => {
  res.json({ success: true, service: 'fresh-mart-backend', status: 'ok' });
});

// Versioned REST API
app.use('/api/v1', apiV1Router);

// Fallback 404 for unknown routes
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'API route not found.',
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Fresh Mart Backend API running on http://localhost:${PORT}`);
});
