import 'dotenv/config';

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(raw, 10);
  if (Number.isNaN(n) || n < 0) throw new Error(`Environment variable ${name} must be a non-negative integer`);
  return n;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: int('PORT', 3000),
  mongoUri: process.env.MONGODB_URI ?? '',
  vapiWebhookSecret: process.env.VAPI_WEBHOOK_SECRET ?? '',
  adminApiKey: process.env.ADMIN_API_KEY ?? '',
  corsOrigins: (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  receptionistPhone: process.env.RECEPTIONIST_PHONE ?? '',
  appointmentBufferMinutes: int('APPOINTMENT_BUFFER_MINUTES', 0),
  bookingMinLeadMinutes: int('BOOKING_MIN_LEAD_MINUTES', 60),
  bookingMaxDaysAhead: int('BOOKING_MAX_DAYS_AHEAD', 60),
  get isProduction() {
    return this.nodeEnv === 'production';
  },
  get isTest() {
    return this.nodeEnv === 'test';
  },
};
