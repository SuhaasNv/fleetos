import { z } from 'zod';
import { isTimeZone, normaliseRegistration } from './domain';

const text = (max: number) => z.string().trim().min(1).max(max);
const phone = z.string().trim().min(5).max(30);

// ---------------------------------------------------------------- paging

export const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(100).optional(),
});

// ---------------------------------------------------------------- shared

export const moneySchema = z.object({
  amountMinor: z.int().positive().max(100_000_000),
  currency: z.literal('SGD'),
});

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

const dayHoursSchema = z
  .array(
    z.object({ open: z.string().regex(HHMM), close: z.string().regex(HHMM) }),
  )
  .max(4)
  .refine((ranges) => {
    // "HH:MM" strings compare correctly as text. Open before close, and no two ranges overlap.
    const sorted = [...ranges].sort((a, b) => a.open.localeCompare(b.open));
    return sorted.every((r, i) => {
      const next = sorted[i + 1];
      return r.open < r.close && (next === undefined || r.close <= next.open);
    });
  }, 'open must be before close and ranges must not overlap');

/** `{ "mon": [{ "open": "08:00", "close": "20:00" }], ... }`; every day present, closed days are empty arrays. */
export const openingHoursSchema = z.object(
  Object.fromEntries(DAYS.map((d) => [d, dayHoursSchema])) as Record<
    (typeof DAYS)[number],
    typeof dayHoursSchema
  >,
);
export type OpeningHours = z.infer<typeof openingHoursSchema>;

const timezoneSchema = z.string().refine(isTimeZone, 'not an IANA time zone');

// ---------------------------------------------------------------- operator

export const updateOperatorSchema = z
  .object({
    name: text(120),
    contactEmail: z.email().max(254),
    contactPhone: phone.nullable(),
    turnaroundBufferMinutes: z.int().min(0).max(1440),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'nothing to change');

export const createOperatorSchema = z.object({
  name: text(120),
  contactEmail: z.email().max(254),
  contactPhone: phone.optional(),
});

// ---------------------------------------------------------------- category

export const createCategorySchema = z.object({
  name: text(40),
  description: z.string().trim().max(200).default(''),
  displayOrder: z.int().min(0).max(1000).default(0),
});
export const updateCategorySchema = createCategorySchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'nothing to change');

// ---------------------------------------------------------------- location

const locationFields = {
  name: text(120),
  address: text(300),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timezone: timezoneSchema,
  openingHours: openingHoursSchema,
  contactPhone: phone.nullable(),
  active: z.boolean(),
};
export const createLocationSchema = z.object({
  ...locationFields,
  contactPhone: phone.optional(),
  active: z.boolean().default(true),
});
export const updateLocationSchema = z
  .object(locationFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'nothing to change');

// ---------------------------------------------------------------- vehicle

export const TRANSMISSIONS = ['AUTOMATIC', 'MANUAL'] as const;
export const FUEL_TYPES = ['PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC'] as const;
export const VEHICLE_STATUSES = [
  'ACTIVE',
  'IN_MAINTENANCE',
  'RETIRED',
] as const;

const registrationSchema = z
  .string()
  .transform(normaliseRegistration)
  .pipe(
    z.string().regex(/^[A-Z0-9-]{2,12}$/, 'letters, digits and hyphens only'),
  );

const vehicleFields = {
  registrationNumber: registrationSchema,
  make: text(60),
  model: text(60),
  year: z.int().min(1980).max(2100),
  categoryId: z.uuid(),
  locationId: z.uuid(),
  dailyRate: moneySchema,
  transmission: z.enum(TRANSMISSIONS),
  fuelType: z.enum(FUEL_TYPES),
  seats: z.int().min(1).max(20),
  doors: z.int().min(1).max(6),
  luggage: z.int().min(0).max(20),
  description: z.string().trim().min(1).max(2000),
};
const {
  transmission,
  fuelType,
  seats,
  doors,
  luggage,
  description,
  ...required
} = vehicleFields;
export const createVehicleSchema = z.object({
  ...required,
  transmission: transmission.optional(),
  fuelType: fuelType.optional(),
  seats: seats.optional(),
  doors: doors.optional(),
  luggage: luggage.optional(),
  description: description.optional(),
});
export const updateVehicleSchema = z
  .object({
    ...required,
    transmission: transmission.nullable(),
    fuelType: fuelType.nullable(),
    seats: seats.nullable(),
    doors: doors.nullable(),
    luggage: luggage.nullable(),
    description: description.nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'nothing to change');

export const vehicleListQuerySchema = pageQuerySchema.extend({
  location: z.uuid().optional(),
  category: z.uuid().optional(),
  status: z.enum(VEHICLE_STATUSES).optional(),
  listed: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  q: z.string().trim().min(1).max(60).optional(),
});

export const vehicleStatusSchema = z.object({
  status: z.enum(VEHICLE_STATUSES),
});

export const updatePhotoSchema = z
  .object({ position: z.int().min(0).max(9), isCover: z.literal(true) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'nothing to change');

// ---------------------------------------------------------------- maintenance

export const MAINTENANCE_TYPES = [
  'SERVICE',
  'REPAIR',
  'INSPECTION',
  'OTHER',
] as const;

export const createMaintenanceSchema = z
  .object({
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    type: z.enum(MAINTENANCE_TYPES),
    note: z.string().trim().max(500).optional(),
  })
  .refine((v) => new Date(v.endsAt) > new Date(v.startsAt), {
    path: ['endsAt'],
    message: 'must be after startsAt',
  });
