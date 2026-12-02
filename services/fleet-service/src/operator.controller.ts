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
import { problem, ZodValidationPipe } from '@fleetos/nest-kit';
import type { Response } from 'express';
import { v7 as uuidv7 } from 'uuid';
import { AuditService } from './audit.service';
import {
  ActivationGuard,
  ParseIdPipe,
  checkIfMatch,
  decodeCursor,
  etag,
  hasPrismaCode,
  operatorIdOf,
  staleVersion,
  toPage,
} from './http';
import { PrismaService } from './infra';
import { operatorOut } from './serialize';
import {
  createOperatorSchema,
  pageQuerySchema,
  updateOperatorSchema,
} from './schemas';

const notFound = () => problem('NOT_FOUND', 404, 'Not found');

/** The caller's own operator: profile and turnaround buffer (FR-FLT-010, 011, RULE-09). */
@Controller('v1/fleet/operator')
@UseGuards(JwksAuthGuard, ActivationGuard)
export class FleetOperatorController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermission('fleet:read')
  async get(
    @Auth() claims: AuthClaims,
    @Res({ passthrough: true }) res: Response,
  ) {
    const row = await this.prisma.operator.findUnique({
      where: { id: operatorIdOf(claims) },
    });
    if (!row) throw notFound();
    etag(res, row.version);
    return operatorOut(row);
  }

  @Patch()
  @RequirePermission('fleet:manage')
  async update(
    @Auth() claims: AuthClaims,
    @Body(new ZodValidationPipe(updateOperatorSchema))
    body: ReturnType<typeof updateOperatorSchema.parse>,
    @Headers('if-match') ifMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const id = operatorIdOf(claims);
    const current = await this.prisma.operator.findUnique({ where: { id } });
    if (!current) throw notFound();
    checkIfMatch(ifMatch, current.version);
    const row = await this.prisma
      .$transaction(async (tx) => {
        const updated = await tx.operator.update({
          where: { id, version: current.version },
          data: { ...body, version: { increment: 1 } },
        });
        await this.audit.record(
          {
            action: 'operator.updated',
            actor: claims,
            resourceType: 'operator',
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
    return operatorOut(row);
  }
}

/** Platform admins onboard rental companies (FR-ADM-004). The first operator admin is invited through Identity. */
@Controller('v1/admin/operators')
@UseGuards(JwksAuthGuard)
export class AdminOperatorsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermission('operators:read')
  async list(
    @Query(new ZodValidationPipe(pageQuerySchema))
    q: {
      limit: number;
      cursor?: string | undefined;
    },
  ) {
    const cursor = decodeCursor(q.cursor);
    const rows = await this.prisma.operator.findMany({
      ...(cursor && { where: { id: { lt: cursor } } }),
      orderBy: { id: 'desc' },
      take: q.limit + 1,
    });
    const page = toPage(rows, q.limit);
    return { items: page.items.map(operatorOut), nextCursor: page.nextCursor };
  }

  @Post()
  @RequirePermission('operators:manage')
  async create(
    @Auth() claims: AuthClaims,
    @Body(new ZodValidationPipe(createOperatorSchema))
    body: ReturnType<typeof createOperatorSchema.parse>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.operator.create({
        data: {
          id: uuidv7(),
          name: body.name,
          contactEmail: body.contactEmail,
          contactPhone: body.contactPhone ?? null,
        },
      });
      await this.audit.record(
        {
          action: 'operator.created',
          actor: claims,
          resourceType: 'operator',
          resourceId: created.id,
        },
        tx,
      );
      return created;
    });
    res.status(201);
    etag(res, row.version);
    return operatorOut(row);
  }

  @Get(':id')
  @RequirePermission('operators:read')
  async get(
    @Param('id', new ParseIdPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const row = await this.prisma.operator.findUnique({ where: { id } });
    if (!row) throw notFound();
    etag(res, row.version);
    return operatorOut(row);
  }
}
