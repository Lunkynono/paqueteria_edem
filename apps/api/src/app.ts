import express from 'express';
import { resolve } from 'node:path';
import { AppError } from './errors/app-error.js';
import { errorHandler } from './middlewares/error-handler.js';
import { healthRouter } from './routes/health.routes.js';
import { api } from './routes/api.js';

export const app = express();
app.disable('x-powered-by');
app.disable('etag');
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    'Content-Security-Policy':
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  });
  next();
});
app.use(express.json({ limit: '32kb' }));
app.use('/health', healthRouter);
app.use('/api/v1', api);
const web = resolve('apps/web/dist');
app.use(express.static(web));
app.get('/recogida/:id', (_req, res) => res.sendFile(resolve(web, 'index.html')));
app.use(() => {
  throw new AppError(404, 'ROUTE_NOT_FOUND', 'Ruta no encontrada');
});
app.use(errorHandler);
