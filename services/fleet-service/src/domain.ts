/** RULE-30: stored uppercase without spaces, so "sgx 1234 a" and "SGX1234A" are the same plate. */
export function normaliseRegistration(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

/** Fields a vehicle needs before it can be listed (RULE-31); the cover photo is checked separately. */
const LISTING_FIELDS = [
  'transmission',
  'fuelType',
  'seats',
  'doors',
  'luggage',
  'description',
] as const;

/** The names of what is still missing; empty means the vehicle can be listed. */
export function missingListingFields(
  vehicle: { [K in (typeof LISTING_FIELDS)[number]]: unknown },
  coverPhotoCount: number,
): string[] {
  const missing: string[] = LISTING_FIELDS.filter(
    (f) => vehicle[f] === null || vehicle[f] === undefined,
  );
  if (coverPhotoCount === 0) missing.push('coverPhoto');
  return missing;
}

/** Half-open ranges: a window ending exactly when another starts does not overlap it. */
export function overlaps(
  a: { startsAt: Date; endsAt: Date },
  b: { startsAt: Date; endsAt: Date },
): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

const timeZones = new Set(Intl.supportedValuesOf('timeZone'));
/** IANA names the runtime knows (Intl.supportedValuesOf, plus UTC which it leaves out). */
export const isTimeZone = (name: string): boolean =>
  name === 'UTC' || timeZones.has(name);
