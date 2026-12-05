import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const handler = (_req: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }) =>
  res.status(429).json({ success: false, error: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' });

/** REST API: 100 requests per 15 minutes per IP. */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isTest ? 10_000 : 100,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler,
});

/** Vapi webhook: generous, since every live call makes several tool calls. */
export const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: env.isTest ? 10_000 : 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler,
});
