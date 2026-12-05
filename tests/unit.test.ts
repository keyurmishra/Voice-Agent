import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { generateDaySlots } from '../src/services/availability.service.js';
import { normalizePhone } from '../src/utils/phone.js';
import { normalizeTime } from '../src/utils/dateTime.js';
import { namesMatch } from '../src/utils/name.js';
import { resolveAppointmentType } from '../src/utils/validation.js';

const day = (iso: string) => DateTime.fromISO(iso, { zone: 'Asia/Kolkata' });

describe('slot generation', () => {
  it('weekday: 09:00-18:00 in 30 minute slots, skipping 13:00-14:00 lunch', () => {
    const slots = generateDaySlots(day('2026-12-15'));
    expect(slots[0]).toBe('09:00');
    expect(slots).toContain('12:30');
    expect(slots).not.toContain('13:00');
    expect(slots).not.toContain('13:30');
    expect(slots).toContain('14:00');
    expect(slots.at(-1)).toBe('17:30');
    expect(slots).toHaveLength(16);
  });

  it('saturday: closes at 14:00, lunch still applies', () => {
    const slots = generateDaySlots(day('2026-12-19'));
    expect(slots).toEqual(['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30']);
  });

  it('sunday: closed', () => {
    expect(generateDaySlots(day('2026-12-20'))).toEqual([]);
  });
});

describe('phone normalization', () => {
  it.each([
    ['+91 98765 43210', '+919876543210'],
    ['9876543210', '+919876543210'],
    ['09876543210', '+919876543210'],
    ['919876543210', '+919876543210'],
    ['0091-98765-43210', '+919876543210'],
    ['+1 415 555 2671', '+14155552671'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(['12345', '98765', '', 'abc'])('rejects incomplete number %s', (input) => {
    expect(normalizePhone(input)).toBeNull();
  });
});

describe('time parsing', () => {
  it.each([
    ['10:00', '10:00'],
    ['9:30', '09:30'],
    ['10 am', '10:00'],
    ['2:30 PM', '14:30'],
    ['12 pm', '12:00'],
  ])('%s -> %s', (input, expected) => expect(normalizeTime(input)).toBe(expected));

  it.each(['25:00', '10:75', 'noonish', '13 pm'])('rejects %s', (input) => expect(normalizeTime(input)).toBeNull());
});

describe('name matching', () => {
  it('matches case and spacing insensitively', () => expect(namesMatch('rahul  SHARMA', 'Rahul Sharma')).toBe(true));
  it('matches when a middle name is skipped', () => expect(namesMatch('Rahul Sharma', 'Rahul Kumar Sharma')).toBe(true));
  it('rejects a different person', () => expect(namesMatch('Priya Sharma', 'Rahul Sharma')).toBe(false));
  it('rejects a first name only', () => expect(namesMatch('Rahul', 'Rahul Sharma')).toBe(false));
});

describe('appointment type resolution', () => {
  it('accepts keys and labels', () => {
    expect(resolveAppointmentType('dental_cleaning')).toBe('dental_cleaning');
    expect(resolveAppointmentType('Root canal consultation')).toBe('root_canal_consultation');
    expect(resolveAppointmentType('I need braces')).toBe('braces_consultation');
    expect(resolveAppointmentType('banana')).toBeUndefined();
  });
});
