import { Router } from 'express';
import { vapiWebhook } from '../controllers/webhook.controller.js';
import { requireVapiSecret } from '../middleware/auth.middleware.js';
import { webhookLimiter } from '../middleware/rateLimit.middleware.js';

export const webhookRoutes = Router();
webhookRoutes.post('/webhook', webhookLimiter, requireVapiSecret, vapiWebhook);
