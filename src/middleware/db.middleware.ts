import type { NextFunction, Request, Response } from 'express';
import { connectDatabase } from '../config/database.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

/** Ensures MongoDB is connected before a handler runs (connection is reused across requests). */
export async function ensureDb(_req: Request, _res: Response, next: NextFunction) {
  try {
    await connectDatabase();
    next();
  } catch (err) {
    logger.error({ err }, 'database unavailable');
    next(new AppError('SYSTEM_ERROR', 'Database unavailable', 503));
  }
}
