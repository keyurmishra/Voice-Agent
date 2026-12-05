import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/**
 * Verifies Vapi requests. The secret arrives either as `X-Vapi-Secret` (set on each tool's
 * server.headers, or a Vapi bearer credential configured with that header name) or as
 * `Authorization: Bearer <secret>` (a Vapi bearer token credential).
 */
export function requireVapiSecret(req: Request, _res: Response, next: NextFunction) {
  const expected = env.vapiWebhookSecret;
  if (!expected) return next(new AppError('SYSTEM_ERROR', 'Webhook secret is not configured', 500));
  const header = req.get('x-vapi-secret') ?? '';
  const bearer = (req.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if ((header && safeEqual(header, expected)) || (bearer && safeEqual(bearer, expected))) return next();
  next(new AppError('UNAUTHORIZED', 'Unauthorized', 401));
}

/** Protects the REST API with an `x-api-key` header. */
export function requireApiKey(req: Request, _res: Response, next: NextFunction) {
  const expected = env.adminApiKey;
  if (!expected) return next(new AppError('SYSTEM_ERROR', 'API key is not configured', 500));
  const given = req.get('x-api-key') ?? '';
  if (given && safeEqual(given, expected)) return next();
  next(new AppError('UNAUTHORIZED', 'Unauthorized', 401));
}
