import pino from 'pino';
import { env } from '../config/env.js';

/** Personal data is redacted so phone numbers, names and emails never reach the logs. */
export const logger = pino({
  level: env.isTest ? 'silent' : process.env.LOG_LEVEL ?? 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-vapi-secret"]',
      'req.headers["x-api-key"]',
      'req.headers.cookie',
      '*.phone',
      '*.email',
      '*.patientName',
      '*.fullName',
      '*.callerPhone',
    ],
    censor: '[redacted]',
  },
});

/** Shows only the last 3 digits of a phone number, for logs. */
export function maskPhone(phone: string | undefined | null): string {
  if (!phone) return '';
  return phone.length <= 3 ? '***' : `***${phone.slice(-3)}`;
}
