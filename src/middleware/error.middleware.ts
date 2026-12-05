import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ success: false, error: 'NOT_FOUND', message: 'Route not found' });
}

/** Never leaks stack traces or internal messages to clients. */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    res.status(err.status).json({ success: false, error: err.code, message: err.message, ...(err.details ?? {}) });
    return;
  }
  const e = err as { type?: string; status?: number };
  if (e?.type === 'entity.too.large') {
    res.status(413).json({ success: false, error: 'VALIDATION_ERROR', message: 'Request body too large' });
    return;
  }
  if (e?.type === 'entity.parse.failed') {
    res.status(400).json({ success: false, error: 'VALIDATION_ERROR', message: 'Invalid JSON' });
    return;
  }
  logger.error({ err, path: req.path }, 'unhandled error');
  res.status(500).json({ success: false, error: 'SYSTEM_ERROR', message: 'Something went wrong. Please try again.' });
}
