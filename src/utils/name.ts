/** Lowercase, strip punctuation and accents, collapse spaces. Used to compare names. */
export function normalizeName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * True when the name a caller gives matches the stored name. The full name must match,
 * or the first and last name must match (so a skipped middle name still verifies).
 */
export function namesMatch(provided: string, stored: string): boolean {
  const a = normalizeName(provided);
  const b = normalizeName(stored);
  if (!a || !b) return false;
  if (a === b) return true;
  const pa = a.split(' ');
  const pb = b.split(' ');
  if (pa.length < 2 || pb.length < 2) return false;
  return pa[0] === pb[0] && pa[pa.length - 1] === pb[pb.length - 1];
}

/** Title-cases a name for storage and read-back. */
export function tidyName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(' ');
}
