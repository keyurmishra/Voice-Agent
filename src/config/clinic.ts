import { env } from './env.js';

/** Opening hours for one weekday, as "HH:mm" in the clinic timezone. */
export interface DayHours {
  open: string;
  close: string;
}

export const APPOINTMENT_TYPES = {
  general_consultation: 'General dental consultation',
  routine_checkup: 'Routine dental checkup',
  toothache_consultation: 'Toothache consultation',
  dental_cleaning: 'Dental cleaning',
  extraction_consultation: 'Tooth extraction consultation',
  root_canal_consultation: 'Root canal consultation',
  braces_consultation: 'Braces consultation',
  emergency_assessment: 'Dental emergency assessment',
  follow_up: 'Follow-up appointment',
} as const;

export type AppointmentType = keyof typeof APPOINTMENT_TYPES;
export const APPOINTMENT_TYPE_KEYS = Object.keys(APPOINTMENT_TYPES) as [AppointmentType, ...AppointmentType[]];

/**
 * All clinic facts live here so that nothing else in the code base hardcodes them.
 * Values set to null are "not configured": the assistant must not invent them and
 * should offer to have the clinic team call the patient back instead.
 */
export const clinic = {
  name: 'BrightSmile Dental Care',
  type: 'General and family dental clinic',
  location: 'Gurugram, Haryana, India',
  timezone: 'Asia/Kolkata',
  /** Keyed by ISO weekday: 1 = Monday ... 7 = Sunday. Missing day = closed. */
  hours: {
    1: { open: '09:00', close: '18:00' },
    2: { open: '09:00', close: '18:00' },
    3: { open: '09:00', close: '18:00' },
    4: { open: '09:00', close: '18:00' },
    5: { open: '09:00', close: '18:00' },
    6: { open: '09:00', close: '14:00' },
  } as Record<number, DayHours | undefined>,
  lunchBreak: { start: '13:00', end: '14:00' },
  appointmentDurationMinutes: 30,
  bufferMinutes: env.appointmentBufferMinutes,
  minLeadMinutes: env.bookingMinLeadMinutes,
  maxDaysAhead: env.bookingMaxDaysAhead,
  acceptsNewPatients: true,
  appointmentTypes: APPOINTMENT_TYPES,
  // Not configured for the prototype. The assistant must not make these up.
  cancellationPolicy: null as string | null,
  reschedulingPolicy: null as string | null,
  paymentMethods: null as string[] | null,
  receptionistPhone: env.receptionistPhone || null,
};

export type Clinic = typeof clinic;
