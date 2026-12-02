import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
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
import { AuditService } from './audit.service';
import { ParseIdPipe, hasPrismaCode } from './http';
import { PrismaService } from './infra';
import { createCategorySchema, updateCategorySchema } from './schemas';

const nameTaken = () =>
  problem('CATEGORY_NAME_TAKEN', 409, 'A category with this name exists');

/** Vehicle categories, managed by platform admins (FR-FLT-007). */
@Controller('v1/admin/categories')
// Decorators apply bottom-up: the token check must come first, then the permission check.
@RequirePermission('categories:manage')
@UseGuards(JwksAuthGuard)
export class AdminCategoriesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list() {
    const items = await this.prisma.category.findMany({
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
    });
    return { items, nextCursor: null };
  }

  @Post()
  async create(
    @Auth() claims: AuthClaims,
    @Body(new ZodValidationPipe(createCategorySchema))
    body: ReturnType<typeof createCategorySchema.parse>,
  ) {
    return this.prisma
      .$transaction(async (tx) => {
        const row = await tx.category.create({
          data: { id: uuidv7(), ...body },
        });
        await this.audit.record(
          {
            action: 'category.created',
            actor: claims,
            resourceType: 'category',
            resourceId: row.id,
          },
          tx,
        );
        return row;
      })
      .catch((error: unknown) => {
        throw hasPrismaCode(error, 'P2002') ? nameTaken() : error;
      });
  }

  @Patch(':id')
  async update(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Body(new ZodValidationPipe(updateCategorySchema))
    body: ReturnType<typeof updateCategorySchema.parse>,
  ) {
    return this.prisma
      .$transaction(async (tx) => {
        const row = await tx.category.update({ where: { id }, data: body });
        await this.audit.record(
          {
            action: 'category.updated',
            actor: claims,
            resourceType: 'category',
            resourceId: id,
            changes: { fields: Object.keys(body) },
          },
          tx,
        );
        return row;
      })
      .catch((error: unknown) => {
        if (hasPrismaCode(error, 'P2025'))
          throw problem('NOT_FOUND', 404, 'Not found');
        throw hasPrismaCode(error, 'P2002') ? nameTaken() : error;
      });
  }

  /** A category with vehicles cannot be deleted (the foreign key also refuses it). */
  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
  ): Promise<void> {
    await this.prisma
      .$transaction(async (tx) => {
        await tx.category.delete({ where: { id } });
        await this.audit.record(
          {
            action: 'category.deleted',
            actor: claims,
            resourceType: 'category',
            resourceId: id,
          },
          tx,
        );
      })
      .catch((error: unknown) => {
        if (hasPrismaCode(error, 'P2025'))
          throw problem('NOT_FOUND', 404, 'Not found');
        if (hasPrismaCode(error, 'P2003')) {
          throw problem(
            'CATEGORY_IN_USE',
            409,
            'This category has vehicles',
            'Move or retire them first.',
          );
        }
        throw error;
      });
  }
}
