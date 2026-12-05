import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/createApp.js';
import { Appointment } from '../src/models/Appointment.js';
import { Patient } from '../src/models/Patient.js';
import { SUNDAY, TUESDAY, booking, clearDb, setupDb, teardownDb } from './helpers.js';

const app = createApp();
const api = (method: 'get' | 'post' | 'patch', path: string) => request(app)[method](path).set('x-api-key', 'test-api-key');

beforeAll(() => setupDb('appointments_test'));
beforeEach(() => clearDb());
afterAll(() => teardownDb());

describe('health and auth', () => {
  it('GET /api/health returns status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, status: 'ok', database: 'connected' });
  });

  it('REST API requires the API key', async () => {
    const res = await request(app).post('/api/appointments/availability').send({ date: TUESDAY });
    expect(res.status).toBe(401);
  });

  it('rejects oversized bodies', async () => {
    const res = await api('post', '/api/appointments').send({ reason: 'x'.repeat(200_000) });
    expect(res.status).toBe(413);
  });
});

describe('availability', () => {
  it('returns only genuinely free slots', async () => {
    await api('post', '/api/appointments').send(booking).expect(201);
    const res = await api('post', '/api/appointments/availability').send({ date: TUESDAY, appointmentType: 'general_consultation' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.availableSlots).toContain('09:00');
    expect(res.body.availableSlots).toContain('09:30');
    expect(res.body.availableSlots).not.toContain('10:00');
    expect(res.body.availableSlots).not.toContain('13:00');
  });

  it('TEST 2: offers up to three real alternatives when the requested time is taken', async () => {
    await api('post', '/api/appointments').send(booking).expect(201);
    const res = await api('post', '/api/appointments/availability').send({ date: TUESDAY, appointmentType: 'general_consultation', preferredTime: '10:00' });
    expect(res.body.requestedTimeAvailable).toBe(false);
    expect(res.body.alternatives).toHaveLength(3);
    const times = res.body.alternatives.map((a: { time: string }) => a.time);
    expect(times).not.toContain('10:00');
    expect(times).toEqual(expect.arrayContaining(['09:30', '10:30']));
  });

  it('rejects Sundays and invalid dates', async () => {
    const sunday = await api('post', '/api/appointments/availability').send({ date: SUNDAY });
    expect(sunday.status).toBe(400);
    expect(sunday.body.error).toBe('CLINIC_CLOSED');
    const bad = await api('post', '/api/appointments/availability').send({ date: '2026-02-30' });
    expect(bad.body.error).toBe('INVALID_DATE');
    const past = await api('post', '/api/appointments/availability').send({ date: '2026-12-01' });
    expect(past.body.error).toBe('DATE_IN_PAST');
  });
});

describe('booking', () => {
  it('TEST 1: books and persists patient and appointment', async () => {
    const res = await api('post', '/api/appointments').send(booking);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ success: true, message: 'Appointment booked successfully' });
    expect(res.body.appointmentId).toMatch(/^APT-\d{4,}$/);
    const appt = await Appointment.findOne({ appointmentReference: res.body.appointmentId }).lean();
    expect(appt).toMatchObject({ appointmentDate: TUESDAY, startTime: '10:00', endTime: '10:30', status: 'BOOKED' });
    const patient = await Patient.findById(appt!.patientId).lean();
    expect(patient).toMatchObject({ fullName: 'Rahul Sharma', phone: '+919876543210', email: 'rahul@example.com' });
  });

  it('issues sequential references', async () => {
    const a = await api('post', '/api/appointments').send(booking);
    const b = await api('post', '/api/appointments').send({ ...booking, time: '10:30' });
    expect(Number(b.body.appointmentId.slice(4))).toBe(Number(a.body.appointmentId.slice(4)) + 1);
  });

  it('TEST 7: rejects incomplete phone numbers and lunch-time slots', async () => {
    const phone = await api('post', '/api/appointments').send({ ...booking, phone: '98765' });
    expect(phone.status).toBe(400);
    const lunch = await api('post', '/api/appointments').send({ ...booking, time: '13:00' });
    expect(lunch.body.error).toBe('OUTSIDE_HOURS');
    const offGrid = await api('post', '/api/appointments').send({ ...booking, time: '10:15' });
    expect(offGrid.body.error).toBe('OUTSIDE_HOURS');
    expect(await Appointment.countDocuments()).toBe(0);
  });

  it('TEST 8: only one of many simultaneous bookings for one slot succeeds', async () => {
    const attempts = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        api('post', '/api/appointments').send({ ...booking, patientName: `Caller Number${i}`, phone: `+9198765432${10 + i}` }),
      ),
    );
    const ok = attempts.filter((r) => r.status === 201);
    const conflicts = attempts.filter((r) => r.status === 409);
    expect(ok).toHaveLength(1);
    expect(conflicts.length + ok.length).toBe(8);
    expect(conflicts.every((r) => r.body.error === 'SLOT_TAKEN')).toBe(true);
    expect(await Appointment.countDocuments({ slotKey: `${TUESDAY}T10:00`, status: 'BOOKED' })).toBe(1);
  });

  it('family members can share a phone number', async () => {
    await api('post', '/api/appointments').send(booking).expect(201);
    await api('post', '/api/appointments').send({ ...booking, patientName: 'Anita Sharma', time: '10:30' }).expect(201);
    expect(await Patient.countDocuments({ phone: '+919876543210' })).toBe(2);
  });
});

describe('find, reschedule, cancel', () => {
  async function booked() {
    const res = await api('post', '/api/appointments').send(booking).expect(201);
    return res.body.appointmentId as string;
  }

  it('finds upcoming appointments with phone + name', async () => {
    const ref = await booked();
    const res = await api('post', '/api/appointments/find').send({ phone: '9876543210', fullName: 'rahul sharma' });
    expect(res.body.appointments).toHaveLength(1);
    expect(res.body.appointments[0].appointmentReference).toBe(ref);
  });

  it('TEST 10: denies access when the name does not match', async () => {
    await booked();
    const res = await api('post', '/api/appointments/find').send({ phone: '+919876543210', fullName: 'Priya Verma' });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('NOT_FOUND_OR_UNVERIFIED');
    expect(JSON.stringify(res.body)).not.toContain('APT-');
    const unknown = await api('post', '/api/appointments/find').send({ phone: '+919999999999', fullName: 'Priya Verma' });
    expect(unknown.body.message).toBe(res.body.message); // same answer: no hint whether the number exists
  });

  it("TEST 10: cannot cancel someone else's appointment by reference", async () => {
    const ref = await booked();
    const res = await api('patch', `/api/appointments/${ref}/cancel`).send({ phone: '+919111111111', fullName: 'Rahul Sharma', confirmed: true });
    expect(res.status).toBe(404);
    expect((await Appointment.findOne({ appointmentReference: ref }))!.status).toBe('BOOKED');
  });

  it('TEST 3: reschedules only with confirmation, keeping history', async () => {
    const ref = await booked();
    const body = { phone: '+919876543210', fullName: 'Rahul Sharma', newDate: '2026-12-16', newTime: '11:00' };
    const unconfirmed = await api('patch', `/api/appointments/${ref}/reschedule`).send(body);
    expect(unconfirmed.body.error).toBe('CONFIRMATION_REQUIRED');

    const res = await api('patch', `/api/appointments/${ref}/reschedule`).send({ ...body, confirmed: true });
    expect(res.status).toBe(200);
    const newRef = res.body.appointmentId;
    expect(newRef).not.toBe(ref);
    const old = await Appointment.findOne({ appointmentReference: ref }).lean();
    const moved = await Appointment.findOne({ appointmentReference: newRef }).lean();
    expect(old).toMatchObject({ status: 'RESCHEDULED', rescheduledTo: newRef });
    expect(moved).toMatchObject({ status: 'BOOKED', appointmentDate: '2026-12-16', startTime: '11:00', rescheduledFrom: ref });

    // The old slot is free again.
    const avail = await api('post', '/api/appointments/availability').send({ date: TUESDAY });
    expect(avail.body.availableSlots).toContain('10:00');
  });

  it('reschedule to a taken slot fails and leaves the original untouched', async () => {
    const ref = await booked();
    await api('post', '/api/appointments').send({ ...booking, patientName: 'Other Person', phone: '+919811111111', time: '11:00' }).expect(201);
    const res = await api('patch', `/api/appointments/${ref}/reschedule`).send({
      phone: '+919876543210', fullName: 'Rahul Sharma', newDate: TUESDAY, newTime: '11:00', confirmed: true,
    });
    expect(res.status).toBe(409);
    expect(res.body.alternatives.length).toBeGreaterThan(0);
    expect((await Appointment.findOne({ appointmentReference: ref }))!.status).toBe('BOOKED');
  });

  it('TEST 4: cancels only with explicit confirmation', async () => {
    const ref = await booked();
    const body = { phone: '+919876543210', fullName: 'Rahul Sharma' };
    const unconfirmed = await api('patch', `/api/appointments/${ref}/cancel`).send(body);
    expect(unconfirmed.body.error).toBe('CONFIRMATION_REQUIRED');
    expect((await Appointment.findOne({ appointmentReference: ref }))!.status).toBe('BOOKED');

    const res = await api('patch', `/api/appointments/${ref}/cancel`).send({ ...body, confirmed: true });
    expect(res.status).toBe(200);
    expect(res.body.appointment.status).toBe('CANCELLED');
    const again = await api('patch', `/api/appointments/${ref}/cancel`).send({ ...body, confirmed: true });
    expect(again.body.error).toBe('NOT_MODIFIABLE');
    // Slot is free again
    await api('post', '/api/appointments').send({ ...booking, patientName: 'New Person', phone: '+919822222222' }).expect(201);
  });
});

describe('patients', () => {
  it('creates and fetches a patient', async () => {
    const created = await api('post', '/api/patients').send({ fullName: 'meera iyer', phone: '98111 22233' });
    expect(created.status).toBe(201);
    expect(created.body.patient).toMatchObject({ fullName: 'Meera Iyer', phone: '+919811122233' });
    const fetched = await api('get', `/api/patients/${created.body.patient.id}`);
    expect(fetched.body.patient.fullName).toBe('Meera Iyer');
    expect((await api('get', '/api/patients/not-an-id')).status).toBe(404);
  });
});
