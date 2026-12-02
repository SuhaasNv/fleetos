import type {
  Location,
  MaintenanceWindow,
  Operator,
  Prisma,
  Vehicle,
  VehiclePhoto,
} from '../generated/prisma';
import { type PhotoStorage, thumbnailKey } from './photos';

export const operatorOut = (o: Operator) => ({
  id: o.id,
  name: o.name,
  status: o.status,
  contactEmail: o.contactEmail,
  contactPhone: o.contactPhone,
  turnaroundBufferMinutes: o.turnaroundBufferMinutes,
  version: o.version,
  createdAt: o.createdAt,
});

export const locationOut = (l: Location) => ({
  id: l.id,
  operatorId: l.operatorId,
  name: l.name,
  address: l.address,
  latitude: l.latitude.toNumber(),
  longitude: l.longitude.toNumber(),
  timezone: l.timezone,
  openingHours: l.openingHours,
  contactPhone: l.contactPhone,
  active: l.active,
  version: l.version,
});

export const photoOut = (p: VehiclePhoto, storage: PhotoStorage) => ({
  id: p.id,
  key: p.storageKey,
  position: p.position,
  isCover: p.isCover,
  url: storage.publicUrl(p.storageKey),
  thumbnailUrl: storage.publicUrl(thumbnailKey(p.storageKey)),
});

/** What every vehicle query loads: photos in order, and whether a maintenance window is running now. */
export const vehicleInclude = (now: Date) =>
  ({
    photos: { orderBy: { position: 'asc' } },
    maintenance: {
      where: {
        status: 'SCHEDULED',
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      select: { id: true },
      take: 1,
    },
  }) satisfies Prisma.VehicleInclude;

type VehicleRow = Vehicle & {
  photos: VehiclePhoto[];
  maintenance: { id: string }[];
};

export const vehicleOut = (v: VehicleRow, storage: PhotoStorage) => ({
  id: v.id,
  operatorId: v.operatorId,
  locationId: v.locationId,
  categoryId: v.categoryId,
  registrationNumber: v.registrationNumber,
  make: v.make,
  model: v.model,
  year: v.year,
  transmission: v.transmission,
  fuelType: v.fuelType,
  seats: v.seats,
  doors: v.doors,
  luggage: v.luggage,
  description: v.description,
  dailyRate: { amountMinor: Number(v.dailyRateMinor), currency: v.currency },
  // A running maintenance window shows as IN_MAINTENANCE whatever the stored status.
  status:
    v.operationalStatus === 'ACTIVE' && v.maintenance.length > 0
      ? 'IN_MAINTENANCE'
      : v.operationalStatus,
  listed: v.listed,
  retiredAt: v.retiredAt,
  version: v.version,
  createdAt: v.createdAt,
  photos: v.photos.map((p) => photoOut(p, storage)),
});

export const maintenanceOut = (m: MaintenanceWindow) => ({
  id: m.id,
  vehicleId: m.vehicleId,
  startsAt: m.startsAt,
  endsAt: m.endsAt,
  type: m.type,
  note: m.note,
  status: m.status,
  createdAt: m.createdAt,
});
