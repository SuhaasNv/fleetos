import { mkdtempSync, rmSync } from 'node:fs';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Redis } from 'ioredis';
import { type KeyLike, SignJWT, exportJWK, generateKeyPair } from 'jose';
import sharp from 'sharp';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import type { Prisma } from '../../generated/prisma';
import { AppModule } from '../app.module';
import { PrismaService } from '../infra';

export const WEEK_HOURS = {
  mon: [{ open: '08:00', close: '20:00' }],
  tue: [{ open: '08:00', close: '20:00' }],
  wed: [{ open: '08:00', close: '20:00' }],
  thu: [{ open: '08:00', close: '20:00' }],
  fri: [{ open: '08:00', close: '20:00' }],
  sat: [{ open: '09:00', close: '17:00' }],
  sun: [],
};

export const LOCATION_BODY = {
  name: 'Changi Airport',
  address: '65 Airport Boulevard, Singapore',
  latitude: 1.3644,
  longitude: 103.9915,
  timezone: 'Asia/Singapore',
  openingHours: WEEK_HOURS,
  contactPhone: '+65 6123 4567',
};

interface TokenOptions {
  roles: string[];
  aud: 'fleetos-fleet' | 'fleetos-admin' | 'fleetos-web';
  operatorId?: string;
  locationIds?: string[];
  groups?: string[];
  sid?: string;
  userId?: string;
  expiresIn?: string;
  key?: KeyLike;
}

export interface Harness {
  app: INestApplication;
  http: ReturnType<typeof request>;
  prisma: PrismaService;
  redis: Redis;
  photoDir: string;
  /** Clears every table (keeping the seeded categories), test Redis keys and stored photos. */
  reset(): Promise<void>;
  close(): Promise<void>;
  token(options: TokenOptions): Promise<string>;
  /** "Bearer <token>" for an operator admin, staff member (limited to `locationIds`) or platform admin. */
  operatorAdmin(operatorId: string): Promise<string>;
  staff(operatorId: string, locationIds: string[]): Promise<string>;
  platformAdmin(groups?: string[]): Promise<string>;
  /** Writes straight to the database; use the API in the tests that are about the API. */
  seedOperator(name?: string, status?: string): Promise<{ id: string }>;
  seedLocation(
    operatorId: string,
    overrides?: Partial<Prisma.LocationUncheckedCreateInput>,
  ): Promise<{ id: string }>;
  seedVehicle(
    operatorId: string,
    locationId: string,
    overrides?: Partial<Prisma.VehicleUncheckedCreateInput>,
  ): Promise<{ id: string }>;
  categoryId(name?: string): Promise<string>;
}

/** The fleet service with Identity's key set replaced by a local stub and photos in a temp folder. */
export async function startHarness(): Promise<Harness> {
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'ES256' };
  const jwks: Server = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((resolve) => jwks.listen(0, '127.0.0.1', resolve));
  process.env.IDENTITY_JWKS_URL = `http://127.0.0.1:${(jwks.address() as AddressInfo).port}/.well-known/jwks.json`;
  const photoDir = mkdtempSync(join(tmpdir(), 'fleet-photos-'));
  process.env.PHOTO_DIR = photoDir;

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  const prisma = app.get(PrismaService);
  const redis = new Redis(process.env.REDIS_URL ?? '');

  const token = (o: TokenOptions): Promise<string> =>
    new SignJWT({
      roles: o.roles,
      sid: o.sid ?? 'sid-1',
      ...(o.operatorId && { opr: o.operatorId }),
      ...(o.locationIds && { loc: o.locationIds }),
      ...(o.groups && { groups: o.groups }),
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
      .setSubject(o.userId ?? uuidv7())
      .setIssuer('fleetos-identity')
      .setAudience(o.aud)
      .setIssuedAt()
      .setExpirationTime(o.expiresIn ?? '5m')
      .sign(o.key ?? privateKey);

  const bearer = async (o: TokenOptions) => `Bearer ${await token(o)}`;

  return {
    app,
    http: request(app.getHttpServer()),
    prisma,
    redis,
    photoDir,
    token,
    operatorAdmin: (operatorId) =>
      bearer({ roles: ['OPERATOR_ADMIN'], aud: 'fleetos-fleet', operatorId }),
    staff: (operatorId, locationIds) =>
      bearer({
        roles: ['OPERATOR_STAFF'],
        aud: 'fleetos-fleet',
        operatorId,
        locationIds,
      }),
    platformAdmin: (groups = ['OPERATIONS']) =>
      bearer({ roles: ['PLATFORM_ADMIN'], aud: 'fleetos-admin', groups }),
    reset: async () => {
      await prisma.$executeRawUnsafe(
        'TRUNCATE "operator", "audit_record" CASCADE',
      );
      await prisma.$executeRawUnsafe(
        `DELETE FROM "category" WHERE "name" LIKE 'T-%'`,
      );
      const keys = await redis.keys('fleettest:*');
      if (keys.length > 0) await redis.del(...keys);
      rmSync(photoDir, { recursive: true, force: true });
    },
    close: async () => {
      await app.close();
      await redis.quit();
      await new Promise((resolve) => jwks.close(resolve));
      rmSync(photoDir, { recursive: true, force: true });
    },
    seedOperator: (name = 'Demo Rentals', status = 'ACTIVE') =>
      prisma.operator.create({
        data: { id: uuidv7(), name, status, contactEmail: 'ops@example.com' },
      }),
    seedLocation: (operatorId, overrides = {}) =>
      prisma.location.create({
        data: {
          id: uuidv7(),
          operatorId,
          name: 'Changi Airport',
          address: '65 Airport Boulevard',
          latitude: 1.3644,
          longitude: 103.9915,
          timezone: 'Asia/Singapore',
          openingHours: WEEK_HOURS,
          ...overrides,
        },
      }),
    seedVehicle: async (operatorId, locationId, overrides = {}) =>
      prisma.vehicle.create({
        data: {
          id: uuidv7(),
          operatorId,
          locationId,
          categoryId: (
            await prisma.category.findFirstOrThrow({ where: { name: 'Sedan' } })
          ).id,
          registrationNumber: `SGX${Math.floor(Math.random() * 9000 + 1000)}${String.fromCharCode(65 + Math.floor(Math.random() * 26))}`,
          make: 'Toyota',
          model: 'Corolla Altis',
          year: 2023,
          dailyRateMinor: 9500,
          ...overrides,
        },
      }),
    categoryId: async (name = 'Sedan') =>
      (await prisma.category.findFirstOrThrow({ where: { name } })).id,
  };
}

/** A real JPEG; `exif` adds a copyright note and GPS position, `orientation` a camera rotation flag. */
export async function jpeg(
  options: {
    exif?: boolean;
    orientation?: number;
    width?: number;
    height?: number;
  } = {},
): Promise<Buffer> {
  const image = sharp({
    create: {
      width: options.width ?? 800,
      height: options.height ?? 600,
      channels: 3,
      background: { r: 200, g: 40, b: 40 },
    },
  }).jpeg();
  if (options.exif) {
    image.withExif({
      IFD0: { Copyright: 'secret-owner' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '1/1 21/1 50/1',
        GPSLongitudeRef: 'E',
        GPSLongitude: '103/1 59/1 30/1',
      },
    });
  }
  if (options.orientation)
    image.withMetadata({ orientation: options.orientation });
  return image.toBuffer();
}
