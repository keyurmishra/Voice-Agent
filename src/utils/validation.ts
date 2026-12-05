import { z } from 'zod';
import { APPOINTMENT_TYPES, APPOINTMENT_TYPE_KEYS, type AppointmentType } from '../config/clinic.js';
import { DATE_RE, normalizeTime } from './dateTime.js';
import { normalizeName } from './name.js';
import { AppError } from './errors.js';

/** Maps a key ("dental_cleaning") or a label ("Dental cleaning", "cleaning") to an appointment type key. */
export function resolveAppointmentType(input: unknown): AppointmentType | undefined {
  if (typeof input !== 'string') return undefined;
  const raw = input.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if ((APPOINTMENT_TYPE_KEYS as string[]).includes(raw)) return raw as AppointmentType;
  const text = normalizeName(input);
  for (const [key, label] of Object.entries(APPOINTMENT_TYPES)) {
    if (normalizeName(label) === text) return key as AppointmentType;
  }
  const keywords: Array<[string, AppointmentType]> = [
    ['emergency', 'emergency_assessment'],
    ['root canal', 'root_canal_consultation'],
    ['brace', 'braces_consultation'],
    ['extract', 'extraction_consultation'],
    ['clean', 'dental_cleaning'],
    ['toothache', 'toothache_consultation'],
    ['pain', 'toothache_consultation'],
    ['follow', 'follow_up'],
    ['checkup', 'routine_checkup'],
    ['check up', 'routine_checkup'],
    ['consult', 'general_consultation'],
  ];
  for (const [kw, key] of keywords) if (text.includes(kw)) return key;
  return undefined;
}

const dateField = z
  .string({ error: 'date is required' })
  .trim()
  .regex(DATE_RE, 'date must be YYYY-MM-DD');

const timeField = z
  .string({ error: 'time is required' })
  .transform((v, ctx) => {
    const t = normalizeTime(v);
    if (!t) {
      ctx.addIssue({ code: 'custom', message: 'time must be HH:mm (24-hour), for example 10:30' });
      return z.NEVER;
    }
    return t;
  });

const appointmentTypeField = z.unknown().transform((v, ctx) => {
  const t = resolveAppointmentType(v);
  if (!t) {
    ctx.addIssue({ code: 'custom', message: `appointmentType must be one of: ${APPOINTMENT_TYPE_KEYS.join(', ')}` });
    return z.NEVER;
  }
  return t;
});

const boolish = z.preprocess((v) => {
  if (typeof v === 'string') return ['true', 'yes', 'y', '1'].includes(v.trim().toLowerCase());
  return v;
}, z.boolean());

const nameField = z.string({ error: 'name is required' }).trim().min(2, 'name is too short').max(100);
const phoneField = z.string({ error: 'phone is required' }).trim().min(6, 'phone number is incomplete').max(20);
const referenceField = z.string({ error: 'appointmentReference is required' }).trim().regex(/^apt-?\d+$/i, 'appointmentReference looks like APT-1001')
  .transform((v) => v.toUpperCase().replace(/^APT-?/, 'APT-'));
const optionalEmail = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().trim().email('email is not valid').max(254).optional(),
);

export const availabilitySchema = z.object({
  date: dateField,
  appointmentType: appointmentTypeField.optional().transform((v) => v ?? 'general_consultation'),
  preferredTime: z.preprocess((v) => (v === '' || v === null ? undefined : v), timeField.optional()),
});

export const bookSchema = z.object({
  patientName: nameField,
  phone: phoneField,
  email: optionalEmail,
  appointmentType: appointmentTypeField,
  date: dateField,
  time: timeField,
  reason: z.string().trim().max(300).optional(),
  isNewPatient: boolish.optional(),
});

export const findSchema = z.object({
  phone: phoneField,
  fullName: nameField,
});

export const rescheduleToolSchema = z.object({
  appointmentReference: referenceField,
  phone: phoneField,
  fullName: nameField,
  newDate: dateField,
  newTime: timeField,
  confirmed: boolish.default(false),
});

export const rescheduleBodySchema = rescheduleToolSchema.omit({ appointmentReference: true });

export const cancelToolSchema = z.object({
  appointmentReference: referenceField,
  phone: phoneField,
  fullName: nameField,
  confirmed: boolish.default(false),
});

export const cancelBodySchema = cancelToolSchema.omit({ appointmentReference: true });

export const patientSchema = z.object({
  fullName: nameField,
  phone: phoneField,
  email: optionalEmail,
});

/** Parses input or throws a VALIDATION_ERROR listing every problem in plain words. */
export function parseOrThrow<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`);
    throw new AppError('VALIDATION_ERROR', `Some details are missing or invalid. ${problems.join('; ')}. Ask the caller to clarify; do not guess.`, 400, {
      problems,
    });
  }
  return result.data;
}
