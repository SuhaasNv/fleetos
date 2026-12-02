export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Day = (typeof DAYS)[number];
export const DAY_NAMES: Record<Day, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

export interface Money {
  amountMinor: number;
  currency: 'SGD';
}

export interface Period {
  open: string;
  close: string;
}
export type OpeningHours = Record<Day, Period[]>;

export interface Operator {
  id: string;
  displayName: string;
  contactEmail: string;
  contactPhone: string | null;
  turnaroundBufferMinutes: number;
}

export interface Location {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  timezone: string;
  openingHours: OpeningHours;
  contactPhone: string | null;
  active: boolean;
}

export interface Category {
  id: string;
  name: string;
}

export type VehicleStatus = 'ACTIVE' | 'IN_MAINTENANCE' | 'RETIRED';
export type Transmission = 'AUTOMATIC' | 'MANUAL';
export type FuelType = 'PETROL' | 'DIESEL' | 'HYBRID' | 'ELECTRIC';

export interface Photo {
  id: string;
  /** Storage key; the image is served at /v1/catalog/photos/{key}. */
  key: string;
  position: number;
  isCover: boolean;
}

export interface Vehicle {
  id: string;
  registrationNumber: string;
  make: string;
  model: string;
  year: number;
  categoryId: string;
  transmission: Transmission;
  fuelType: FuelType;
  seats: number;
  doors: number;
  luggage: number;
  dailyRate: Money;
  locationId: string;
  description: string | null;
  status: VehicleStatus;
  listed: boolean;
  photos: Photo[];
}

export type MaintenanceType = 'SERVICE' | 'REPAIR' | 'INSPECTION' | 'OTHER';

export interface Maintenance {
  id: string;
  startsAt: string;
  endsAt: string;
  type: MaintenanceType;
  note: string | null;
  status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
}

export interface StaffMember {
  userId: string;
  email: string;
  fullName: string;
  locationIds: string[];
  active: boolean;
}

export interface StaffInvitation {
  email: string;
  fullName: string;
  locationIds: string[];
  expiresAt: string;
}

export const STATUS_LABELS: Record<VehicleStatus, string> = {
  ACTIVE: 'Active',
  IN_MAINTENANCE: 'In maintenance',
  RETIRED: 'Retired',
};

export const photoUrl = (key: string) =>
  `/v1/catalog/photos/${key.split('/').map(encodeURIComponent).join('/')}`;
