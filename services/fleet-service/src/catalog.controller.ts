import { Controller, Get, Inject, Param, Query, Res } from '@nestjs/common';
import { problem, ZodValidationPipe } from '@fleetos/nest-kit';
import type { Response } from 'express';
import { decodeCursor, toPage } from './http';
import { PrismaService } from './infra';
import { PHOTO_STORAGE, type PhotoStorage } from './photos';
import { pageQuerySchema } from './schemas';

/** Public reference data for search and listings (FR-AVL-001). No sign-in. */
@Controller('v1/catalog')
export class CatalogController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  @Get('categories')
  async categories() {
    const items = await this.prisma.category.findMany({
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
    });
    return { items, nextCursor: null };
  }

  @Get('locations')
  async locations(
    @Query(new ZodValidationPipe(pageQuerySchema))
    q: {
      limit: number;
      cursor?: string | undefined;
    },
  ) {
    const cursor = decodeCursor(q.cursor);
    const rows = await this.prisma.location.findMany({
      where: {
        active: true,
        operator: { status: 'ACTIVE' },
        ...(cursor && { id: { lt: cursor } }),
      },
      include: { operator: { select: { name: true } } },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
    });
    const page = toPage(rows, q.limit);
    return {
      items: page.items.map((l) => ({
        id: l.id,
        operatorId: l.operatorId,
        operatorName: l.operator.name,
        name: l.name,
        address: l.address,
        latitude: l.latitude.toNumber(),
        longitude: l.longitude.toNumber(),
        timezone: l.timezone,
        openingHours: l.openingHours,
      })),
      nextCursor: page.nextCursor,
    };
  }

  /** Serves the local copy of a photo. Keys are random and never change, so caches may keep them for good. */
  @Get('photos/*key')
  async photo(
    @Param('key') key: string | string[],
    @Res() res: Response,
  ): Promise<void> {
    const bytes = await this.storage.read(
      Array.isArray(key) ? key.join('/') : key,
    );
    if (!bytes) throw problem('NOT_FOUND', 404, 'Not found');
    res
      .type('image/webp')
      .setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      .send(bytes);
  }
}
