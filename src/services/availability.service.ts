import type { DateTime } from 'luxon';
import { clinic, type AppointmentType } from '../config/clinic.js';
import { Appointment } from '../models/Appointment.js';
import { AppError } from '../utils/errors.js';
import {
  combine,
  fromMinutes,
  now,
  parseDate,
  spokenDate,
  spokenTime,
  toIsoDate,
  toMinutes,
} from '../utils/dateTime.js';

/** All slot start times ("HH:mm") the clinic offers on a day, ignoring bookings. */
export function generateDaySlots(day: DateTime): string[] {
  const hours = clinic.hours[day.weekday];
  if (!hours) return [];
  const duration = clinic.appointmentDurationMinutes;
  const step = duration + clinic.bufferMinutes;
  const open = toMinutes(hours.open);
  const close = toMinutes(hours.close);
  const lunchStart = toMinutes(clinic.lunchBreak.start);
  const lunchEnd = toMinutes(clinic.lunchBreak.end);
  const slots: string[] = [];
  let t = open;
  while (t + duration <= close) {
    if (t < lunchEnd && t + duration > lunchStart) {
      t = lunchEnd; // restart the grid after lunch
      continue;
    }
    slots.push(fromMinutes(t));
    t += step;
  }
  return slots;
}

export function endTimeFor(start: string): string {
  return fromMinutes(toMinutes(start) + clinic.appointmentDurationMinutes);
}

export function slotKey(date: string, time: string): string {
  return `${date}T${time}`;
}

/** Checks that a date can be booked at all. Throws AppError with a caller-friendly message if not. */
export function assertBookableDate(date: string): DateTime {
  const day = parseDate(date);
  if (!day) throw new AppError('INVALID_DATE', `"${date}" is not a valid date. Use the format YYYY-MM-DD.`);
  const today = now().startOf('day');
  if (day < today) throw new AppError('DATE_IN_PAST', `${spokenDate(date)} is in the past. Please ask for a future date.`);
  if (day > today.plus({ days: clinic.maxDaysAhead }))
    throw new AppError('TOO_FAR_AHEAD', `Appointments can only be booked up to ${clinic.maxDaysAhead} days ahead.`);
  if (!clinic.hours[day.weekday])
    throw new AppError('CLINIC_CLOSED', `The clinic is closed on ${day.toFormat('cccc')}s.`);
  return day;
}

/** Slots that are open on the clinic schedule, not booked, and far enough in the future. */
export async function getAvailableSlots(date: string): Promise<string[]> {
  const day = assertBookableDate(date);
  const all = generateDaySlots(day);
  const earliest = now().plus({ minutes: clinic.minLeadMinutes });
  const booked = await Appointment.find({ appointmentDate: date, status: 'BOOKED' }, { startTime: 1 }).lean();
  const taken = new Set(booked.map((b) => b.startTime));
  return all.filter((t) => !taken.has(t) && combine(date, t) >= earliest);
}

/** Up to `limit` open slots closest to the preferred time, looking at later days if needed. */
export async function findAlternatives(date: string, preferredTime?: string, limit = 3): Promise<Array<{ date: string; time: string }>> {
  const results: Array<{ date: string; time: string }> = [];
  const start = parseDate(date) ?? now().startOf('day');
  const today = now().startOf('day');
  let cursor = start < today ? today : start;
  const lastDay = today.plus({ days: clinic.maxDaysAhead });
  const pref = preferredTime ? toMinutes(preferredTime) : null;
  let daysChecked = 0;
  while (results.length < limit && cursor <= lastDay && daysChecked < 14) {
    if (clinic.hours[cursor.weekday]) {
      const d = toIsoDate(cursor);
      let slots = await getAvailableSlots(d);
      if (pref !== null) slots = [...slots].sort((a, b) => Math.abs(toMinutes(a) - pref) - Math.abs(toMinutes(b) - pref));
      for (const t of slots) {
        if (results.length >= limit) break;
        if (d === date && t === preferredTime) continue;
        results.push({ date: d, time: t });
      }
    }
    cursor = cursor.plus({ days: 1 });
    daysChecked++;
  }
  return results;
}

/** Throws unless the exact slot is on the schedule and currently free. */
export async function assertSlotBookable(date: string, time: string): Promise<void> {
  const day = assertBookableDate(date);
  if (!generateDaySlots(day).includes(time)) {
    throw new AppError(
      'OUTSIDE_HOURS',
      `${spokenTime(time)} is not an appointment time on ${spokenDate(date)}. Appointments start on the half hour within opening hours, outside the 1 to 2 PM lunch break.`,
    );
  }
  const free = await getAvailableSlots(date);
  if (!free.includes(time)) {
    throw new AppError('SLOT_UNAVAILABLE', `${spokenTime(time)} on ${spokenDate(date)} is not available.`);
  }
}

export interface AvailabilityResult {
  success: true;
  date: string;
  spokenDate: string;
  appointmentType: AppointmentType;
  availableSlots: string[];
  spokenSlots: string[];
  requestedTime?: string;
  requestedTimeAvailable?: boolean;
  alternatives: Array<{ date: string; time: string; spoken: string }>;
  message: string;
}

export async function checkAvailability(input: {
  date: string;
  appointmentType: AppointmentType;
  preferredTime?: string;
}): Promise<AvailabilityResult> {
  const { date, appointmentType, preferredTime } = input;
  const availableSlots = await getAvailableSlots(date);
  const requestedTimeAvailable = preferredTime ? availableSlots.includes(preferredTime) : undefined;
  const needAlternatives = availableSlots.length === 0 || requestedTimeAvailable === false;
  const alternatives = needAlternatives ? await findAlternatives(date, preferredTime, 3) : [];
  const fmt = (a: { date: string; time: string }) => ({ ...a, spoken: `${spokenDate(a.date)} at ${spokenTime(a.time)}` });

  let message: string;
  if (preferredTime && requestedTimeAvailable) {
    message = `${spokenTime(preferredTime)} on ${spokenDate(date)} is available.`;
  } else if (preferredTime) {
    message = `${spokenTime(preferredTime)} on ${spokenDate(date)} is not available. Offer these alternatives: ${alternatives.map((a) => fmt(a).spoken).join('; ') || 'none found in the next two weeks'}.`;
  } else if (availableSlots.length) {
    message = `${availableSlots.length} slots are free on ${spokenDate(date)}.`;
  } else {
    message = `No slots are free on ${spokenDate(date)}. Offer these alternatives: ${alternatives.map((a) => fmt(a).spoken).join('; ') || 'none found in the next two weeks'}.`;
  }

  return {
    success: true,
    date,
    spokenDate: spokenDate(date),
    appointmentType,
    availableSlots,
    spokenSlots: availableSlots.map(spokenTime),
    ...(preferredTime ? { requestedTime: preferredTime, requestedTimeAvailable } : {}),
    alternatives: alternatives.map(fmt),
    message,
  };
}
