import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  Auth,
  type AuthClaims,
  JwksAuthGuard,
  RequirePermission,
} from '@fleetos/auth';
import { problem, ZodValidationPipe } from '@fleetos/nest-kit';
import { v7 as uuidv7 } from 'uuid';
import type { Prisma } from '../generated/prisma';
import { AuditService } from './audit.service';
import { overlaps } from './domain';
import {
  ActivationGuard,
  ParseIdPipe,
  ScopeService,
  decodeCursor,
  toPage,
} from './http';
import { PrismaService } from './infra';
import { createMaintenanceSchema, pageQuerySchema } from './schemas';
import { maintenanceOut } from './serialize';

const invalidState = (detail: string) =>
  problem('INVALID_STATE', 409, 'Not allowed in the current state', detail);

/** Maintenance windows (FR-FLT-014, 016). The booking-conflict check (RULE-33) arrives with Booking in Sprint 6. */
@Controller('v1/fleet/vehicles/:id/maintenance')
@UseGuards(JwksAuthGuard, ActivationGuard)
export class MaintenanceController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: ScopeService,
  ) {}

  @Get()
  @RequirePermission('fleet:read')
  async list(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Query(new ZodValidationPipe(pageQuerySchema))
    q: { limit: number; cursor?: string | undefined },
  ) {
    await this.scope.vehicle(claims, id);
    const cursor = decodeCursor(q.cursor);
    const rows = await this.prisma.maintenanceWindow.findMany({
      where: { vehicleId: id, ...(cursor && { id: { lt: cursor } }) },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
    });
    const page = toPage(rows, q.limit);
    return {
      items: page.items.map(maintenanceOut),
      nextCursor: page.nextCursor,
    };
  }

  @Post()
  @RequirePermission('fleet:manage')
  async create(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Body(new ZodValidationPipe(createMaintenanceSchema))
    body: ReturnType<typeof createMaintenanceSchema.parse>,
  ) {
    const vehicle = await this.scope.vehicle(claims, id);
    if (vehicle.operationalStatus === 'RETIRED') {
      throw invalidState(
        'A retired vehicle cannot be scheduled for maintenance.',
      );
    }
    const window = {
      startsAt: new Date(body.startsAt),
      endsAt: new Date(body.endsAt),
    };
    const row = await this.prisma.$transaction(async (tx) => {
      // Serialises writes to this vehicle's windows so two overlapping requests cannot both pass.
      await tx.$queryRaw`SELECT 1 FROM "vehicle" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const open = await tx.maintenanceWindow.findMany({
        where: {
          vehicleId: id,
          status: 'SCHEDULED',
          endsAt: { gt: window.startsAt },
        },
      });
      if (open.some((w) => overlaps(w, window))) {
        throw problem(
          'MAINTENANCE_OVERLAP',
          409,
          'Overlaps another maintenance window of this vehicle',
        );
      }
      const created = await tx.maintenanceWindow.create({
        data: {
          id: uuidv7(),
          vehicleId: id,
          ...window,
          type: body.type,
          note: body.note ?? null,
        },
      });
      await this.record(claims, 'maintenance.scheduled', created.id, tx);
      return created;
    });
    return maintenanceOut(row);
  }

  /** Ends a window that has started; the end moves up to now if it was later. */
  @Post(':mid/complete')
  @HttpCode(200)
  @RequirePermission('fleet:manage')
  async complete(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Param('mid', new ParseIdPipe()) mid: string,
  ) {
    await this.scope.vehicle(claims, id);
    return this.finish(claims, id, mid, 'COMPLETED');
  }

  /** Withdraws a window that is still scheduled. */
  @Post(':mid/cancel')
  @HttpCode(200)
  @RequirePermission('fleet:manage')
  async cancel(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Param('mid', new ParseIdPipe()) mid: string,
  ) {
    await this.scope.vehicle(claims, id);
    return this.finish(claims, id, mid, 'CANCELLED');
  }

  private async finish(
    claims: AuthClaims,
    vehicleId: string,
    id: string,
    status: 'COMPLETED' | 'CANCELLED',
  ) {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.maintenanceWindow.findFirst({
        where: { id, vehicleId },
      });
      if (!current) throw problem('NOT_FOUND', 404, 'Not found');
      if (current.status !== 'SCHEDULED') {
        throw invalidState(
          `The window is already ${current.status.toLowerCase()}.`,
        );
      }
      const now = new Date();
      if (status === 'COMPLETED' && current.startsAt > now) {
        throw invalidState('The window has not started; cancel it instead.');
      }
      const updated = await tx.maintenanceWindow.update({
        where: { id },
        data: {
          status,
          ...(status === 'COMPLETED' &&
            current.endsAt > now &&
            now > current.startsAt && { endsAt: now }),
        },
      });
      await this.record(
        claims,
        status === 'COMPLETED'
          ? 'maintenance.completed'
          : 'maintenance.cancelled',
        id,
        tx,
      );
      return updated;
    });
    return maintenanceOut(row);
  }

  private record(
    claims: AuthClaims,
    action: string,
    resourceId: string,
    tx: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      { action, actor: claims, resourceType: 'maintenance', resourceId },
      tx,
    );
  }
}
