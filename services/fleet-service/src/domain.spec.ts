import {
  isTimeZone,
  missingListingFields,
  normaliseRegistration,
  overlaps,
} from './domain';
import { createVehicleSchema, openingHoursSchema } from './schemas';

const at = (iso: string) => new Date(iso);
const closedWeek = {
  mon: [],
  tue: [],
  wed: [],
  thu: [],
  fri: [],
  sat: [],
  sun: [],
};

describe('normaliseRegistration', () => {
  it.each([
    ['sgx 1234 a', 'SGX1234A'],
    ['  SGX1234A ', 'SGX1234A'],
    ['sgx\t1234a', 'SGX1234A'],
    ['SGX-1234A', 'SGX-1234A'],
  ])('%j -> %j', (raw, expected) => {
    expect(normaliseRegistration(raw)).toBe(expected);
  });

  it('is applied by the vehicle schema, which refuses odd characters', () => {
    const base = {
      make: 'Toyota',
      model: 'Corolla',
      year: 2023,
      categoryId: '01940000-0000-7000-8000-000000000003',
      locationId: '01940000-0000-7000-8000-000000000003',
      dailyRate: { amountMinor: 9500, currency: 'SGD' },
    };
    expect(
      createVehicleSchema.parse({ ...base, registrationNumber: 'sgx 1234 a' })
        .registrationNumber,
    ).toBe('SGX1234A');
    expect(
      createVehicleSchema.safeParse({ ...base, registrationNumber: 'a!' })
        .success,
    ).toBe(false);
  });
});

describe('openingHoursSchema', () => {
  const ok = (value: unknown) => openingHoursSchema.safeParse(value).success;

  it('accepts a week with closed days as empty arrays and split shifts', () => {
    expect(
      ok({ ...closedWeek, mon: [{ open: '08:00', close: '20:00' }] }),
    ).toBe(true);
    expect(
      ok({
        ...closedWeek,
        tue: [
          { open: '08:00', close: '12:00' },
          { open: '13:00', close: '18:00' },
        ],
      }),
    ).toBe(true);
  });

  it.each([
    ['open equal to close', [{ open: '08:00', close: '08:00' }]],
    ['open after close', [{ open: '20:00', close: '08:00' }]],
    [
      'overlapping ranges',
      [
        { open: '08:00', close: '13:00' },
        { open: '12:00', close: '18:00' },
      ],
    ],
    ['a bad time', [{ open: '8am', close: '20:00' }]],
    ['hour 24', [{ open: '08:00', close: '24:00' }]],
  ])('rejects %s', (_name, mon) => {
    expect(ok({ ...closedWeek, mon })).toBe(false);
  });

  it('rejects a missing day and drops unknown ones', () => {
    expect(ok({ ...closedWeek, sun: undefined })).toBe(false);
    expect(openingHoursSchema.parse({ ...closedWeek, funday: [] })).toEqual(
      closedWeek,
    );
  });
});

describe('isTimeZone', () => {
  it('knows IANA names and nothing else', () => {
    expect(isTimeZone('Asia/Singapore')).toBe(true);
    expect(isTimeZone('UTC')).toBe(true);
    expect(isTimeZone('Mars/Olympus')).toBe(false);
    expect(isTimeZone('SGT')).toBe(false);
  });
});

describe('missingListingFields', () => {
  const complete = {
    transmission: 'AUTOMATIC',
    fuelType: 'PETROL',
    seats: 5,
    doors: 4,
    luggage: 2,
    description: 'Clean and economical.',
  };

  it('is empty for a complete vehicle with a cover photo', () => {
    expect(missingListingFields(complete, 1)).toEqual([]);
  });

  it('names every missing field and the cover photo', () => {
    expect(
      missingListingFields({ ...complete, seats: null, description: null }, 0),
    ).toEqual(['seats', 'description', 'coverPhoto']);
  });

  it('treats zero luggage as filled in', () => {
    expect(missingListingFields({ ...complete, luggage: 0 }, 1)).toEqual([]);
  });
});

describe('overlaps', () => {
  const w = (a: string, b: string) => ({ startsAt: at(a), endsAt: at(b) });

  it('detects partial, containing and identical ranges', () => {
    const base = w('2026-12-10T08:00:00Z', '2026-12-10T12:00:00Z');
    expect(
      overlaps(base, w('2026-12-10T11:00:00Z', '2026-12-10T14:00:00Z')),
    ).toBe(true);
    expect(
      overlaps(base, w('2026-12-10T09:00:00Z', '2026-12-10T10:00:00Z')),
    ).toBe(true);
    expect(overlaps(base, base)).toBe(true);
  });

  it('allows ranges that touch or are apart', () => {
    const base = w('2026-12-10T08:00:00Z', '2026-12-10T12:00:00Z');
    expect(
      overlaps(base, w('2026-12-10T12:00:00Z', '2026-12-10T14:00:00Z')),
    ).toBe(false);
    expect(
      overlaps(base, w('2026-12-09T08:00:00Z', '2026-12-10T08:00:00Z')),
    ).toBe(false);
    expect(
      overlaps(base, w('2026-12-11T08:00:00Z', '2026-12-11T09:00:00Z')),
    ).toBe(false);
  });
});
