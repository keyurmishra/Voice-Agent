export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_DATE'
  | 'INVALID_TIME'
  | 'INVALID_PHONE'
  | 'DATE_IN_PAST'
  | 'TOO_FAR_AHEAD'
  | 'CLINIC_CLOSED'
  | 'OUTSIDE_HOURS'
  | 'SLOT_UNAVAILABLE'
  | 'SLOT_TAKEN'
  | 'CONFIRMATION_REQUIRED'
  | 'NOT_FOUND_OR_UNVERIFIED'
  | 'NOT_MODIFIABLE'
  | 'NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED'
  | 'SYSTEM_ERROR';

/** An expected, user-safe error. The message can be shown to callers and API clients. */
export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly status = 400,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}
