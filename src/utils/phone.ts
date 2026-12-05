import { parsePhoneNumberFromString } from 'libphonenumber-js';

/**
 * Normalizes a spoken or typed phone number to E.164 (for example +919876543210).
 * Numbers without a country code are treated as Indian. Returns null if invalid.
 */
export function normalizePhone(input: string | undefined | null): string | null {
  if (!input) return null;
  let cleaned = String(input).trim().replace(/[^\d+]/g, '');
  if (!cleaned) return null;
  if (cleaned.startsWith('00')) cleaned = `+${cleaned.slice(2)}`;
  // Indian trunk prefix: 09876543210 -> 9876543210
  if (!cleaned.startsWith('+') && cleaned.length === 11 && cleaned.startsWith('0')) cleaned = cleaned.slice(1);
  // 919876543210 without the plus
  if (!cleaned.startsWith('+') && cleaned.length === 12 && cleaned.startsWith('91')) cleaned = `+${cleaned}`;
  const parsed = parsePhoneNumberFromString(cleaned, 'IN');
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}
