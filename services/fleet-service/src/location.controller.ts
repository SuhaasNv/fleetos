import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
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
import { ZodValidationPipe } from '@fleetos/nest-kit';
import type { Response } from 'express';
import { v7 as uuidv7 } from 'uuid';
import { AuditService } from './audit.service';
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
import { locationOut } from './serialize';
import {
  createLocationSchema,
  pageQuerySchema,
  updateLocationSchema,
} from './schemas';

/** Pickup and return locations with opening hours and time zone (FR-FLT-008). */
@Controller('v1/fleet/locations')
@UseGuards(JwksAuthGuard, ActivationGuard)
export class LocationController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: ScopeService,
  ) {}

  @Get()
  @RequirePermission('fleet:read')
  async list(
    @Auth() claims: AuthClaims,
    @Query(new ZodValidationPipe(pageQuerySchema))
    q: { limit: number; cursor?: string | undefined },
  ) {
    const cursor = decodeCursor(q.cursor);
    const staff = staffLocations(claims);
    const rows = await this.prisma.location.findMany({
      where: {
        operatorId: operatorIdOf(claims),
        ...(staff && { id: { in: staff } }),
        ...(cursor && { id: { lt: cursor, ...(staff && { in: staff }) } }),
      },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
    });
    const page = toPage(rows, q.limit);
    return { items: page.items.map(locationOut), nextCursor: page.nextCursor };
  }

  @Post()
  @RequirePermission('fleet:manage')
  async create(
    @Auth() claims: AuthClaims,
    @Body(new ZodValidationPipe(createLocationSchema))
    body: ReturnType<typeof createLocationSchema.parse>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.location.create({
        data: {
          id: uuidv7(),
          operatorId: operatorIdOf(claims),
          name: body.name,
          address: body.address,
          latitude: body.latitude,
          longitude: body.longitude,
          timezone: body.timezone,
          openingHours: body.openingHours,
          contactPhone: body.contactPhone ?? null,
          active: body.active,
        },
      });
      await this.audit.record(
        {
          action: 'location.created',
          actor: claims,
          resourceType: 'location',
          resourceId: created.id,
        },
        tx,
      );
      return created;
    });
    res.status(201);
    etag(res, row.version);
    return locationOut(row);
  }

  @Get(':id')
  @RequirePermission('fleet:read')
  async get(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const row = await this.scope.location(claims, id);
    etag(res, row.version);
    return locationOut(row);
  }

  @Patch(':id')
  @RequirePermission('fleet:manage')
  async update(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Body(new ZodValidationPipe(updateLocationSchema))
    body: ReturnType<typeof updateLocationSchema.parse>,
    @Headers('if-match') ifMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const current = await this.scope.location(claims, id);
    checkIfMatch(ifMatch, current.version);
    const row = await this.prisma
      .$transaction(async (tx) => {
        const updated = await tx.location.update({
          where: { id, version: current.version },
          data: { ...body, version: { increment: 1 } },
        });
        await this.audit.record(
          {
            action: 'location.updated',
            actor: claims,
            resourceType: 'location',
            resourceId: id,
            changes: { fields: Object.keys(body) },
          },
          tx,
        );
        return updated;
      })
      .catch((error: unknown) => {
        throw hasPrismaCode(error, 'P2025') ? staleVersion() : error;
      });
    etag(res, row.version);
    return locationOut(row);
  }
}
