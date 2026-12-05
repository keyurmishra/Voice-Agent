import { DateTime } from 'luxon';
import { clinic } from '../config/clinic.js';

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Current time in the clinic timezone. Overridable in tests. */
let nowOverride: DateTime | null = null;
export function now(): DateTime {
  return (nowOverride ?? DateTime.now()).setZone(clinic.timezone);
}
export function setNowForTests(dt: DateTime | null): void {
  nowOverride = dt;
}

/** Parses "YYYY-MM-DD" as a calendar day in the clinic timezone. */
export function parseDate(date: string): DateTime | null {
  if (!DATE_RE.test(date)) return null;
  const dt = DateTime.fromISO(date, { zone: clinic.timezone });
  return dt.isValid ? dt.startOf('day') : null;
}

/** Accepts "HH:mm" and a few spoken-style forms ("9:30", "10 am", "2:30 PM"). Returns "HH:mm" or null. */
export function normalizeTime(input: string): string | null {
  const s = input.trim().toLowerCase().replace(/\./g, '');
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const ampm = m[3];
  if (min > 59) return null;
  if (ampm) {
    if (h < 1 || h > 12) return null;
    if (ampm === 'pm' && h !== 12) h += 12;
    if (ampm === 'am' && h === 12) h = 0;
  } else if (h > 23) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
}

export function fromMinutes(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** Combines a clinic-local date and "HH:mm" into a DateTime. */
export function combine(date: string, time: string): DateTime {
  return DateTime.fromISO(`${date}T${time}`, { zone: clinic.timezone });
}

/** "10:00" -> "10:00 AM" */
export function spokenTime(hhmm: string): string {
  return DateTime.fromFormat(hhmm, 'HH:mm').toFormat('h:mm a');
}

/** "2026-12-15" -> "Tuesday, 15 December 2026" */
export function spokenDate(date: string): string {
  return DateTime.fromISO(date, { zone: clinic.timezone }).toFormat('cccc, d LLLL yyyy');
}

export function toIsoDate(dt: DateTime): string {
  return dt.toISODate()!;
}
