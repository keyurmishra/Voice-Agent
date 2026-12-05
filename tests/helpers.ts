import { inject } from 'vitest';
import mongoose from 'mongoose';
import { DateTime } from 'luxon';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { setNowForTests } from '../src/utils/dateTime.js';

/** "Now" for tests: Monday 14 December 2026, 08:00 IST (before opening). */
export const TEST_NOW = DateTime.fromISO('2026-12-14T08:00', { zone: 'Asia/Kolkata' });
export const TUESDAY = '2026-12-15';
export const SATURDAY = '2026-12-19';
export const SUNDAY = '2026-12-20';

export function dbUri(name: string): string {
  const base = inject('mongoUri');
  const url = new URL(base);
  url.pathname = `/${name}`;
  return url.toString();
}

export async function setupDb(name: string) {
  setNowForTests(TEST_NOW);
  env.mongoUri = dbUri(name);
  await connectDatabase(env.mongoUri);
  await mongoose.connection.dropDatabase();
  await connectDatabaseIndexes();
}

async function connectDatabaseIndexes() {
  // Recreate indexes after the drop so the unique slot index exists.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init().then(() => m.syncIndexes())));
}

export async function clearDb() {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
}

export async function teardownDb() {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
  setNowForTests(null);
}

export const booking = {
  patientName: 'Rahul Sharma',
  phone: '+919876543210',
  email: 'rahul@example.com',
  appointmentType: 'general_consultation',
  date: TUESDAY,
  time: '10:00',
  reason: 'Routine dental checkup',
};
