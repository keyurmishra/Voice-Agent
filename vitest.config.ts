import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./tests/globalSetup.ts'],
    env: { NODE_ENV: 'test', VAPI_WEBHOOK_SECRET: 'test-secret', ADMIN_API_KEY: 'test-api-key', BOOKING_MIN_LEAD_MINUTES: '60' },
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
