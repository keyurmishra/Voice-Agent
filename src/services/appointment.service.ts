import mongoose from 'mongoose';
import { APPOINTMENT_TYPES, type AppointmentType } from '../config/clinic.js';
import { Appointment, type AppointmentDoc } from '../models/Appointment.js';
import { Patient } from '../models/Patient.js';
import { nextSequence } from '../models/Counter.js';
import { AppError, isDuplicateKeyError } from '../utils/errors.js';
import { combine, now, spokenDate, spokenTime } from '../utils/dateTime.js';
import { namesMatch } from '../utils/name.js';
import { assertSlotBookable, endTimeFor, findAlternatives, slotKey } from './availability.service.js';
import { findOrCreatePatient, requirePhone } from './patient.service.js';

export interface BookInput {
  patientName: string;
  phone: string;
  email?: string;
  appointmentType: AppointmentType;
  date: string;
  time: string;
  reason?: string;
  isNewPatient?: boolean;
  source?: 'voice' | 'api';
  callId?: string;
}

export interface AppointmentView {
  appointmentReference: string;
  appointmentType: AppointmentType;
  appointmentTypeLabel: string;
  date: string;
  time: string;
  endTime: string;
  spoken: string;
  status: string;
}

export function toView(a: Pick<AppointmentDoc, 'appointmentReference' | 'appointmentType' | 'appointmentDate' | 'startTime' | 'endTime' | 'status'>): AppointmentView {
  const type = a.appointmentType as AppointmentType;
  return {
    appointmentReference: a.appointmentReference,
    appointmentType: type,
    appointmentTypeLabel: APPOINTMENT_TYPES[type],
    date: a.appointmentDate,
    time: a.startTime,
    endTime: a.endTime,
    spoken: `${APPOINTMENT_TYPES[type]} on ${spokenDate(a.appointmentDate)} at ${spokenTime(a.startTime)}`,
    status: a.status,
  };
}

async function newReference(): Promise<string> {
  return `APT-${await nextSequence('appointmentReference')}`;
}

async function slotTakenError(date: string, time: string): Promise<AppError> {
  const alternatives = await findAlternatives(date, time, 3);
  return new AppError('SLOT_TAKEN', `${spokenTime(time)} on ${spokenDate(date)} was just taken. Offer one of the alternatives.`, 409, {
    alternatives: alternatives.map((a) => ({ ...a, spoken: `${spokenDate(a.date)} at ${spokenTime(a.time)}` })),
  });
}

async function slotUnavailableError(err: unknown, date: string, time: string): Promise<unknown> {
  if (err instanceof AppError && err.code === 'SLOT_UNAVAILABLE') return slotTakenError(date, time);
  return err;
}

/** Books an appointment. The unique slot index guarantees only one booking per slot, even under races. */
export async function bookAppointment(input: BookInput) {
  requirePhone(input.phone);
  try {
    await assertSlotBookable(input.date, input.time);
  } catch (err) {
    throw await slotUnavailableError(err, input.date, input.time);
  }
  const { patient, created } = await findOrCreatePatient({ fullName: input.patientName, phone: input.phone, email: input.email });
  const appointmentReference = await newReference();
  try {
    const appt = await Appointment.create({
      appointmentReference,
      patientId: patient._id,
      appointmentType: input.appointmentType,
      appointmentDate: input.date,
      startTime: input.time,
      endTime: endTimeFor(input.time),
      startsAt: combine(input.date, input.time).toJSDate(),
      slotKey: slotKey(input.date, input.time),
      reason: input.reason,
      isNewPatient: input.isNewPatient ?? created,
      status: 'BOOKED',
      source: input.source ?? 'voice',
      callId: input.callId,
    });
    return { appointment: appt, patient };
  } catch (err) {
    if (isDuplicateKeyError(err)) throw await slotTakenError(input.date, input.time);
    throw err;
  }
}

const UNVERIFIED_MESSAGE =
  'No upcoming appointment was found for that phone number and name. Ask the caller to check the number and the full name used when booking. Do not reveal whether the number exists.';

/** Returns the patient records matching phone + name, or throws a generic error (no hint about which part failed). */
async function verifiedPatientIds(phone: string, fullName: string) {
  const normalized = requirePhone(phone);
  const candidates = await Patient.find({ phone: normalized }).lean();
  const matches = candidates.filter((p) => namesMatch(fullName, p.fullName));
  if (!matches.length) throw new AppError('NOT_FOUND_OR_UNVERIFIED', UNVERIFIED_MESSAGE, 404);
  return matches.map((p) => p._id);
}

export async function findPatientAppointments(input: { phone: string; fullName: string }) {
  const ids = await verifiedPatientIds(input.phone, input.fullName);
  const appts = await Appointment.find({ patientId: { $in: ids }, status: 'BOOKED', startsAt: { $gte: now().toJSDate() } })
    .sort({ startsAt: 1 })
    .limit(10)
    .lean();
  if (!appts.length) throw new AppError('NOT_FOUND_OR_UNVERIFIED', UNVERIFIED_MESSAGE, 404);
  return appts.map(toView);
}

/** Loads an appointment only if it belongs to the verified caller. */
async function loadVerified(reference: string, phone: string, fullName: string) {
  const ids = await verifiedPatientIds(phone, fullName);
  const appt = await Appointment.findOne({ appointmentReference: reference.trim().toUpperCase(), patientId: { $in: ids } });
  if (!appt) throw new AppError('NOT_FOUND_OR_UNVERIFIED', UNVERIFIED_MESSAGE, 404);
  if (appt.status !== 'BOOKED' || appt.startsAt < now().toJSDate()) {
    throw new AppError('NOT_MODIFIABLE', `Appointment ${appt.appointmentReference} is ${appt.status.toLowerCase()} or already in the past, so it cannot be changed.`, 409);
  }
  return appt;
}

function requireConfirmation(confirmed: unknown, action: string) {
  if (confirmed !== true) {
    throw new AppError('CONFIRMATION_REQUIRED', `Read the details back and get the caller's explicit yes before you ${action}. Then call again with confirmed set to true.`);
  }
}

export interface RescheduleInput {
  appointmentReference: string;
  phone: string;
  fullName: string;
  newDate: string;
  newTime: string;
  confirmed: boolean;
}

/**
 * Moves an appointment: the old record becomes RESCHEDULED and a new BOOKED record is created,
 * both in one transaction so the caller never ends up with both or neither.
 */
export async function rescheduleAppointment(input: RescheduleInput) {
  requireConfirmation(input.confirmed, 'reschedule');
  const old = await loadVerified(input.appointmentReference, input.phone, input.fullName);
  if (old.appointmentDate === input.newDate && old.startTime === input.newTime) {
    throw new AppError('VALIDATION_ERROR', 'The new time is the same as the current appointment.');
  }
  try {
    await assertSlotBookable(input.newDate, input.newTime);
  } catch (err) {
    throw await slotUnavailableError(err, input.newDate, input.newTime);
  }
  const reference = await newReference();
  const session = await mongoose.startSession();
  try {
    let created: AppointmentDoc | undefined;
    await session.withTransaction(async () => {
      const res = await Appointment.updateOne(
        { _id: old._id, status: 'BOOKED' },
        { $set: { status: 'RESCHEDULED', rescheduledTo: reference } },
        { session },
      );
      if (res.modifiedCount !== 1) throw new AppError('NOT_MODIFIABLE', 'This appointment was changed by someone else. Please look it up again.', 409);
      const [doc] = await Appointment.create(
        [
          {
            appointmentReference: reference,
            patientId: old.patientId,
            appointmentType: old.appointmentType,
            appointmentDate: input.newDate,
            startTime: input.newTime,
            endTime: endTimeFor(input.newTime),
            startsAt: combine(input.newDate, input.newTime).toJSDate(),
            slotKey: slotKey(input.newDate, input.newTime),
            reason: old.reason,
            isNewPatient: old.isNewPatient,
            status: 'BOOKED',
            rescheduledFrom: old.appointmentReference,
            source: old.source,
          },
        ],
        { session },
      );
      created = doc;
    });
    return { previous: toView({ ...old.toObject(), status: 'RESCHEDULED' }), appointment: toView(created!) };
  } catch (err) {
    if (isDuplicateKeyError(err)) throw await slotTakenError(input.newDate, input.newTime);
    throw err;
  } finally {
    await session.endSession();
  }
}

export interface CancelInput {
  appointmentReference: string;
  phone: string;
  fullName: string;
  confirmed: boolean;
}

export async function cancelAppointment(input: CancelInput) {
  requireConfirmation(input.confirmed, 'cancel');
  const appt = await loadVerified(input.appointmentReference, input.phone, input.fullName);
  const updated = await Appointment.findOneAndUpdate(
    { _id: appt._id, status: 'BOOKED' },
    { $set: { status: 'CANCELLED', cancelledAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!updated) throw new AppError('NOT_MODIFIABLE', 'This appointment was already changed. Please look it up again.', 409);
  return toView(updated);
}
