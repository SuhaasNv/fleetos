import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  Auth,
  type AuthClaims,
  JwksAuthGuard,
  RequirePermission,
} from '@fleetos/auth';
import { problem, ZodValidationPipe } from '@fleetos/nest-kit';
import type { Response } from 'express';
import { v7 as uuidv7 } from 'uuid';
import type { Prisma } from '../generated/prisma';
import { AuditService } from './audit.service';
import { missingListingFields, normaliseRegistration } from './domain';
import {
  ActivationGuard,
  ParseIdPipe,
  ScopeService,
  checkIfMatch,
  decodeCursor,
  etag,
  hasPrismaCode,
  operatorIdOf,
  staffLocations,
  staleVersion,
  toPage,
} from './http';
import { PrismaService } from './infra';
import { PHOTO_STORAGE, type PhotoStorage } from './photos';
import {
  createVehicleSchema,
  updateVehicleSchema,
  vehicleListQuerySchema,
  vehicleStatusSchema,
} from './schemas';
import { vehicleInclude, vehicleOut } from './serialize';

const registrationTaken = () =>
  problem(
    'REGISTRATION_TAKEN',
    409,
    'This registration number is already in use',
    undefined,
    [
      {
        field: 'registrationNumber',
        code: 'REGISTRATION_TAKEN',
        message: 'Already registered on the platform',
      },
    ],
  );

const retired = () =>
  problem(
    'VEHICLE_RETIRED',
    409,
    'This vehicle is retired',
    'Retiring cannot be undone.',
  );

/** Vehicles, listing and operational status (FR-FLT-001 to 005, 013). */
@Controller('v1/fleet/vehicles')
@UseGuards(JwksAuthGuard, ActivationGuard)
export class VehicleController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: ScopeService,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  /** The vehicle as clients see it (photos, effective status). */
  private async view(id: string) {
    const row = await this.prisma.vehicle.findUniqueOrThrow({
      where: { id },
      include: vehicleInclude(new Date()),
    });
    return vehicleOut(row, this.storage);
  }

  /** The location and category must exist and the location must belong to the operator. */
  private async checkRefs(
    operatorId: string,
    ids: { locationId?: string | undefined; categoryId?: string | undefined },
  ): Promise<void> {
    const errors = [];
    if (
      ids.locationId !== undefined &&
      !(await this.prisma.location.findFirst({
        where: { id: ids.locationId, operatorId },
        select: { id: true },
      }))
    ) {
      errors.push({
        field: 'locationId',
        code: 'UNKNOWN_LOCATION',
        message: 'No such location',
      });
    }
    if (
      ids.categoryId !== undefined &&
      !(await this.prisma.category.findUnique({
        where: { id: ids.categoryId },
        select: { id: true },
      }))
    ) {
      errors.push({
        field: 'categoryId',
        code: 'UNKNOWN_CATEGORY',
        message: 'No such category',
      });
    }
    if (errors.length > 0) {
      throw problem(
        'VALIDATION_FAILED',
        422,
        'Validation failed',
        undefined,
        errors,
      );
    }
  }

  @Get()
  @RequirePermission('fleet:read')
  async list(
    @Auth() claims: AuthClaims,
    @Query(new ZodValidationPipe(vehicleListQuerySchema))
    q: ReturnType<typeof vehicleListQuerySchema.parse>,
  ) {
    const now = new Date();
    const cursor = decodeCursor(q.cursor);
    const staff = staffLocations(claims);
    const running = {
      status: 'SCHEDULED',
      startsAt: { lte: now },
      endsAt: { gt: now },
    };
    const where: Prisma.VehicleWhereInput[] = [
      { operatorId: operatorIdOf(claims) },
    ];
    if (staff) where.push({ locationId: { in: staff } });
    if (q.location) where.push({ locationId: q.location });
    if (q.category) where.push({ categoryId: q.category });
    if (q.listed !== undefined) where.push({ listed: q.listed });
    if (cursor) where.push({ id: { lt: cursor } });
    if (q.status === 'ACTIVE') {
      where.push({
        operationalStatus: 'ACTIVE',
        maintenance: { none: running },
      });
    } else if (q.status === 'IN_MAINTENANCE') {
      where.push({
        OR: [
          { operationalStatus: 'IN_MAINTENANCE' },
          { operationalStatus: 'ACTIVE', maintenance: { some: running } },
        ],
      });
    } else if (q.status) {
      where.push({ operationalStatus: q.status });
    }
    if (q.q) {
      const contains = { contains: q.q, mode: 'insensitive' as const };
      where.push({
        OR: [
          {
            registrationNumber: {
              contains: normaliseRegistration(q.q),
              mode: 'insensitive',
            },
          },
          { model: contains },
          { make: contains },
        ],
      });
    }
    const rows = await this.prisma.vehicle.findMany({
      where: { AND: where },
      include: vehicleInclude(now),
      orderBy: { id: 'desc' },
      take: q.limit + 1,
    });
    const page = toPage(rows, q.limit);
    return {
      items: page.items.map((v) => vehicleOut(v, this.storage)),
      nextCursor: page.nextCursor,
    };
  }

  @Post()
  @RequirePermission('fleet:manage')
  async create(
    @Auth() claims: AuthClaims,
    @Body(new ZodValidationPipe(createVehicleSchema))
    body: ReturnType<typeof createVehicleSchema.parse>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const operatorId = operatorIdOf(claims);
    await this.checkRefs(operatorId, body);
    const id = uuidv7();
    await this.prisma
      .$transaction(async (tx) => {
        await tx.vehicle.create({
          data: {
            id,
            operatorId,
            locationId: body.locationId,
            categoryId: body.categoryId,
            registrationNumber: body.registrationNumber,
            make: body.make,
            model: body.model,
            year: body.year,
            transmission: body.transmission ?? null,
            fuelType: body.fuelType ?? null,
            seats: body.seats ?? null,
            doors: body.doors ?? null,
            luggage: body.luggage ?? null,
            description: body.description ?? null,
            dailyRateMinor: body.dailyRate.amountMinor,
            currency: body.dailyRate.currency,
          },
        });
        await this.audit.record(
          {
            action: 'vehicle.created',
            actor: claims,
            resourceType: 'vehicle',
            resourceId: id,
          },
          tx,
        );
      })
      .catch((error: unknown) => {
        throw hasPrismaCode(error, 'P2002') ? registrationTaken() : error;
      });
    const vehicle = await this.view(id);
    res.status(201);
    etag(res, vehicle.version);
    return vehicle;
  }

  @Get(':id')
  @RequirePermission('fleet:read')
  async get(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.scope.vehicle(claims, id);
    const vehicle = await this.view(id);
    etag(res, vehicle.version);
    return vehicle;
  }

  @Patch(':id')
  @RequirePermission('fleet:manage')
  async update(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Body(new ZodValidationPipe(updateVehicleSchema))
    body: ReturnType<typeof updateVehicleSchema.parse>,
    @Headers('if-match') ifMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const current = await this.scope.vehicle(claims, id);
    checkIfMatch(ifMatch, current.version);
    await this.checkRefs(current.operatorId, body);
    // A listed vehicle must stay complete (RULE-31); checked before the write so the database check never fires.
    if (current.listed) {
      const covers = await this.prisma.vehiclePhoto.count({
        where: { vehicleId: id, isCover: true },
      });
      this.assertListable({ ...current, ...body }, covers);
    }
    const { dailyRate, ...rest } = body;
    const data: Prisma.VehicleUncheckedUpdateInput = {
      ...rest,
      ...(dailyRate && {
        dailyRateMinor: dailyRate.amountMinor,
        currency: dailyRate.currency,
      }),
      version: { increment: 1 },
    };
    await this.prisma
      .$transaction(async (tx) => {
        await tx.vehicle.update({
          where: { id, version: current.version },
          data,
        });
        await this.audit.record(
          {
            action: 'vehicle.updated',
            actor: claims,
            resourceType: 'vehicle',
            resourceId: id,
            changes: { fields: Object.keys(body) },
          },
          tx,
        );
      })
      .catch((error: unknown) => {
        if (hasPrismaCode(error, 'P2025')) throw staleVersion();
        throw hasPrismaCode(error, 'P2002') ? registrationTaken() : error;
      });
    const vehicle = await this.view(id);
    etag(res, vehicle.version);
    return vehicle;
  }

  private assertListable(
    vehicle: Parameters<typeof missingListingFields>[0],
    coverPhotos: number,
  ): void {
    const missing = missingListingFields(vehicle, coverPhotos);
    if (missing.length > 0) {
      throw problem(
        'LISTING_INCOMPLETE',
        422,
        'The vehicle is not complete enough to list',
        'Fill in the missing fields first.',
        missing.map((field) => ({
          field,
          code: 'REQUIRED',
          message: `${field} is required to list a vehicle`,
        })),
      );
    }
  }

  /** RULE-31: every required field and a cover photo. Already listed is fine (no change). */
  @Post(':id/listing')
  @HttpCode(200)
  @RequirePermission('fleet:manage')
  async listVehicle(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const current = await this.scope.vehicle(claims, id);
    if (current.operationalStatus === 'RETIRED') throw retired();
    if (!current.listed) {
      const covers = await this.prisma.vehiclePhoto.count({
        where: { vehicleId: id, isCover: true },
      });
      this.assertListable(current, covers);
      await this.setListed(claims, id, true);
    }
    const vehicle = await this.view(id);
    etag(res, vehicle.version);
    return vehicle;
  }

  @Delete(':id/listing')
  @RequirePermission('fleet:manage')
  async unlist(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const current = await this.scope.vehicle(claims, id);
    if (current.listed) await this.setListed(claims, id, false);
    const vehicle = await this.view(id);
    etag(res, vehicle.version);
    return vehicle;
  }

  private setListed(claims: AuthClaims, id: string, listed: boolean) {
    return this.prisma.$transaction(async (tx) => {
      await tx.vehicle.update({
        where: { id },
        data: { listed, version: { increment: 1 } },
      });
      await this.audit.record(
        {
          action: listed ? 'vehicle.listed' : 'vehicle.unlisted',
          actor: claims,
          resourceType: 'vehicle',
          resourceId: id,
        },
        tx,
      );
    });
  }

  /** ACTIVE and IN_MAINTENANCE can switch freely; RETIRED unlists, stamps `retired_at` and is final (RULE-32). */
  @Put(':id/status')
  @RequirePermission('fleet:manage')
  async setStatus(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Body(new ZodValidationPipe(vehicleStatusSchema))
    body: ReturnType<typeof vehicleStatusSchema.parse>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const current = await this.scope.vehicle(claims, id);
    if (current.operationalStatus === 'RETIRED' && body.status !== 'RETIRED') {
      throw retired();
    }
    if (current.operationalStatus !== body.status) {
      await this.prisma.$transaction(async (tx) => {
        await tx.vehicle.update({
          where: { id },
          data: {
            operationalStatus: body.status,
            version: { increment: 1 },
            ...(body.status === 'RETIRED' && {
              listed: false,
              retiredAt: new Date(),
            }),
          },
        });
        await this.audit.record(
          {
            action:
              body.status === 'RETIRED'
                ? 'vehicle.retired'
                : 'vehicle.status_changed',
            actor: claims,
            resourceType: 'vehicle',
            resourceId: id,
            changes: { from: current.operationalStatus, to: body.status },
          },
          tx,
        );
      });
    }
    const vehicle = await this.view(id);
    etag(res, vehicle.version);
    return vehicle;
  }
}
