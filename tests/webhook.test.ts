import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/createApp.js';
import { env } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { Appointment } from '../src/models/Appointment.js';
import { CallLog } from '../src/models/CallLog.js';
import * as appointmentService from '../src/services/appointment.service.js';
import { TUESDAY, SUNDAY, booking, clearDb, setupDb, teardownDb } from './helpers.js';

const app = createApp();
const CALL = { id: 'call-123', customer: { number: '+919876543210' } };

function toolCall(name: string, args: Record<string, unknown>, id = `tc-${name}`) {
  return request(app)
    .post('/api/vapi/webhook')
    .set('X-Vapi-Secret', 'test-secret')
    .send({ message: { type: 'tool-calls', call: CALL, toolCallList: [{ id, type: 'function', function: { name, arguments: args } }] } });
}

function resultOf(res: request.Response) {
  expect(res.status).toBe(200);
  expect(res.body.results).toHaveLength(1);
  return JSON.parse(res.body.results[0].result);
}

beforeAll(() => setupDb('webhook_test'));
beforeEach(() => clearDb());
afterAll(() => teardownDb());

describe('webhook authentication', () => {
  it('rejects requests without the secret', async () => {
    const res = await request(app).post('/api/vapi/webhook').send({ message: { type: 'tool-calls' } });
    expect(res.status).toBe(401);
  });
  it('rejects a wrong secret', async () => {
    const res = await request(app).post('/api/vapi/webhook').set('X-Vapi-Secret', 'nope').send({ message: {} });
    expect(res.status).toBe(401);
  });
  it('accepts a bearer token', async () => {
    const res = await request(app).post('/api/vapi/webhook').set('Authorization', 'Bearer test-secret').send({ message: { type: 'speech-update' } });
    expect(res.status).toBe(200);
  });
});

describe('tool calls', () => {
  it('returns results keyed by toolCallId, arguments as a JSON string also work', async () => {
    const res = await request(app)
      .post('/api/vapi/webhook')
      .set('X-Vapi-Secret', 'test-secret')
      .send({
        message: {
          type: 'tool-calls',
          call: CALL,
          toolCallList: [{ id: 'abc', type: 'function', function: { name: 'check_appointment_availability', arguments: JSON.stringify({ date: TUESDAY, appointmentType: 'routine_checkup' }) } }],
        },
      });
    expect(res.body.results[0].toolCallId).toBe('abc');
    const result = JSON.parse(res.body.results[0].result);
    expect(result.success).toBe(true);
    expect(result.availableSlots).toHaveLength(16);
  });

  it('full voice booking flow: availability, book, find, reschedule, cancel', async () => {
    const avail = resultOf(await toolCall('check_appointment_availability', { date: TUESDAY, appointmentType: 'dental_cleaning', preferredTime: '10 am' }));
    expect(avail.requestedTimeAvailable).toBe(true);

    const booked = resultOf(await toolCall('book_appointment', { ...booking, appointmentType: 'dental_cleaning', time: '10:00' }));
    expect(booked.success).toBe(true);
    const ref = booked.appointmentId;
    expect(await Appointment.countDocuments({ appointmentReference: ref, status: 'BOOKED', callId: 'call-123' })).toBe(1);

    const found = resultOf(await toolCall('find_patient_appointments', { phone: '9876543210', fullName: 'Rahul Sharma' }));
    expect(found.appointments[0].appointmentReference).toBe(ref);

    const moved = resultOf(await toolCall('reschedule_appointment', { appointmentReference: ref.toLowerCase(), phone: '9876543210', fullName: 'Rahul Sharma', newDate: TUESDAY, newTime: '15:00', confirmed: true }));
    expect(moved.success).toBe(true);

    const cancelled = resultOf(await toolCall('cancel_appointment', { appointmentReference: moved.appointmentId, phone: '9876543210', fullName: 'Rahul Sharma', confirmed: true }));
    expect(cancelled.success).toBe(true);

    const log = await CallLog.findOne({ callId: 'call-123' }).lean();
    expect(log!.toolsUsed).toEqual(expect.arrayContaining(['book_appointment', 'reschedule_appointment', 'cancel_appointment']));
    expect(log!.intent).toBe('cancel');
  });

  it('TEST 7: invalid input becomes a clarification request, not a booking', async () => {
    const r = resultOf(await toolCall('book_appointment', { ...booking, phone: '98765', date: 'next tuesday' }));
    expect(r.success).toBe(false);
    expect(r.error).toBe('VALIDATION_ERROR');
    expect(r.message).toMatch(/clarify/);
    expect(await Appointment.countDocuments()).toBe(0);
  });

  it('cancel without confirmed=true does nothing', async () => {
    const booked = resultOf(await toolCall('book_appointment', booking));
    const r = resultOf(await toolCall('cancel_appointment', { appointmentReference: booked.appointmentId, phone: booking.phone, fullName: 'Rahul Sharma' }));
    expect(r.error).toBe('CONFIRMATION_REQUIRED');
    expect((await Appointment.findOne({ appointmentReference: booked.appointmentId }))!.status).toBe('BOOKED');
  });

  it('closed day returns real alternatives', async () => {
    const r = resultOf(await toolCall('check_appointment_availability', { date: SUNDAY, appointmentType: 'follow_up' }));
    expect(r.success).toBe(false);
    expect(r.error).toBe('CLINIC_CLOSED');
    expect(r.alternatives).toHaveLength(3);
    expect(r.alternatives[0].date).toBe('2026-12-21');
  });

  it('unknown tool is reported, not crashed', async () => {
    const r = resultOf(await toolCall('make_coffee', {}));
    expect(r).toMatchObject({ success: false, error: 'UNKNOWN_TOOL' });
  });

  it('TEST 9: an unexpected failure never reports success', async () => {
    const spy = vi.spyOn(appointmentService, 'bookAppointment').mockRejectedValueOnce(new Error('boom: internal detail'));
    const r = resultOf(await toolCall('book_appointment', booking));
    spy.mockRestore();
    expect(r.success).toBe(false);
    expect(r.error).toBe('SYSTEM_ERROR');
    expect(r.message).toMatch(/Do not tell the caller it worked/);
    expect(JSON.stringify(r)).not.toContain('internal detail');
  });
});

describe('end-of-call report', () => {
  it('stores a call log with summary and timing', async () => {
    const res = await request(app)
      .post('/api/vapi/webhook')
      .set('X-Vapi-Secret', 'test-secret')
      .send({
        message: {
          type: 'end-of-call-report',
          call: { id: 'call-xyz', customer: { number: '+919876543210' } },
          endedReason: 'customer-ended-call',
          analysis: { summary: 'Caller asked about opening hours.' },
          startedAt: '2026-12-14T04:00:00.000Z',
          endedAt: '2026-12-14T04:02:00.000Z',
          durationSeconds: 120,
        },
      });
    expect(res.status).toBe(200);
    const log = await CallLog.findOne({ callId: 'call-xyz' }).lean();
    expect(log).toMatchObject({ callStatus: 'ended', endedReason: 'customer-ended-call', callSummary: 'Caller asked about opening hours.', callerPhone: '+919876543210', durationSeconds: 120 });
  });
});

describe('TEST 9: database unavailable', () => {
  it('tool calls get a safe failure result', async () => {
    const goodUri = env.mongoUri;
    await disconnectDatabase();
    env.mongoUri = 'mongodb://127.0.0.1:1/unreachable?serverSelectionTimeoutMS=500';
    try {
      const r = resultOf(await toolCall('book_appointment', booking));
      expect(r.success).toBe(false);
      expect(r.error).toBe('SYSTEM_ERROR');
      expect(r.message).toMatch(/Nothing was booked/);
    } finally {
      await mongoose.disconnect();
      env.mongoUri = goodUri;
      await connectDatabase(goodUri);
    }
  }, 30_000);
});
