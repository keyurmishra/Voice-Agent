import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';
import { Appointment } from '../models/Appointment.js';
import { Patient } from '../models/Patient.js';
import { CallLog } from '../models/CallLog.js';
import { Counter } from '../models/Counter.js';

mongoose.set('strictQuery', true);

let connecting: Promise<typeof mongoose> | null = null;

/**
 * Connects once and reuses the connection. Safe to call on every request,
 * which matters on serverless hosts where instances are reused.
 */
export async function connectDatabase(uri: string = env.mongoUri): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return mongoose;
  if (!uri) throw new Error('MONGODB_URI is not set');
  if (!connecting) {
    connecting = mongoose
      .connect(uri, { serverSelectionTimeoutMS: 8000, maxPoolSize: 10 })
      .then(async (m) => {
        // Build indexes (including the unique slot index that prevents double booking).
        await Promise.all([Appointment.init(), Patient.init(), CallLog.init(), Counter.init()]);
        logger.info('MongoDB connected');
        return m;
      })
      .catch((err) => {
        connecting = null;
        throw err;
      });
  }
  return connecting;
}

export async function disconnectDatabase(): Promise<void> {
  connecting = null;
  await mongoose.disconnect();
}

export function databaseStatus(): 'connected' | 'connecting' | 'disconnected' {
  const s = mongoose.connection.readyState;
  if (s === 1) return 'connected';
  if (s === 2) return 'connecting';
  return 'disconnected';
}
