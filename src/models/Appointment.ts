import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { APPOINTMENT_TYPE_KEYS } from '../config/clinic.js';

export const APPOINTMENT_STATUSES = ['BOOKED', 'CANCELLED', 'COMPLETED', 'RESCHEDULED'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

const appointmentSchema = new Schema(
  {
    appointmentReference: { type: String, required: true, unique: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    appointmentType: { type: String, required: true, enum: APPOINTMENT_TYPE_KEYS },
    /** Clinic-local calendar date, "YYYY-MM-DD" */
    appointmentDate: { type: String, required: true, index: true },
    /** Clinic-local "HH:mm" */
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    /** Absolute start instant (UTC), for sorting and "upcoming" queries */
    startsAt: { type: Date, required: true },
    /** "YYYY-MM-DDTHH:mm": the slot this appointment holds */
    slotKey: { type: String, required: true },
    reason: { type: String, trim: true, maxlength: 300 },
    isNewPatient: { type: Boolean },
    status: { type: String, enum: APPOINTMENT_STATUSES, default: 'BOOKED', index: true },
    rescheduledFrom: { type: String },
    rescheduledTo: { type: String },
    cancelledAt: { type: Date },
    source: { type: String, enum: ['voice', 'api'], default: 'voice' },
    callId: { type: String },
  },
  { timestamps: true },
);

/**
 * Double-booking guard: at most one BOOKED appointment per slot. MongoDB enforces this
 * atomically, so when two callers race for the same slot, the second insert fails with a
 * duplicate key error. Cancelled or rescheduled appointments leave the index and free the slot.
 */
appointmentSchema.index(
  { slotKey: 1 },
  { unique: true, partialFilterExpression: { status: 'BOOKED' }, name: 'unique_booked_slot' },
);
appointmentSchema.index({ patientId: 1, status: 1, startsAt: 1 });

export type AppointmentAttrs = InferSchemaType<typeof appointmentSchema>;
export type AppointmentDoc = HydratedDocument<AppointmentAttrs>;
export const Appointment = model('Appointment', appointmentSchema);
