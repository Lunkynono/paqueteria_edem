import { Router } from 'express';
import { liveness } from '../controllers/health.controller.js';

export const healthRouter = Router();

healthRouter.get('/live', liveness);
