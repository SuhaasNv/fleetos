import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  Auth,
  type AuthClaims,
  JwksAuthGuard,
  RequirePermission,
} from '@fleetos/auth';
import { problem, ZodValidationPipe } from '@fleetos/nest-kit';
import { v7 as uuidv7 } from 'uuid';
import { AuditService } from './audit.service';
import { ActivationGuard, ParseIdPipe, ScopeService } from './http';
import { PrismaService } from './infra';
import {
  MAX_PHOTO_BYTES,
  PHOTO_STORAGE,
  type PhotoStorage,
  newPhotoKey,
  processPhoto,
  thumbnailKey,
} from './photos';
import { updatePhotoSchema } from './schemas';
import { photoOut } from './serialize';

const MAX_PHOTOS = 10;

/** What multer gives us (memory storage); only the bytes matter, the name and type are never trusted. */
interface Upload {
  buffer: Buffer;
}

/** Vehicle photos (FR-FLT-006, ADR-0022). */
@Controller('v1/fleet/vehicles/:id/photos')
@UseGuards(JwksAuthGuard, ActivationGuard)
export class PhotoController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: ScopeService,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  @Post()
  @RequirePermission('fleet:manage')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_PHOTO_BYTES, files: 1 },
    }),
  )
  async upload(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @UploadedFile() file: Upload | undefined,
  ) {
    await this.scope.vehicle(claims, id);
    if (!file) {
      throw problem('VALIDATION_FAILED', 422, 'Validation failed', undefined, [
        {
          field: 'file',
          code: 'REQUIRED',
          message: 'Send one image in the "file" field',
        },
      ]);
    }
    const { large, small } = await processPhoto(file.buffer);
    const key = newPhotoKey(id);
    const row = await this.prisma
      .$transaction(async (tx) => {
        // Serialises uploads to the same vehicle so the limit holds under concurrency.
        await tx.$queryRaw`SELECT 1 FROM "vehicle" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const count = await tx.vehiclePhoto.count({ where: { vehicleId: id } });
        if (count >= MAX_PHOTOS) {
          throw problem(
            'PHOTO_LIMIT',
            409,
            'A vehicle can have 10 photos at most',
          );
        }
        await this.storage.put(key, large);
        await this.storage.put(thumbnailKey(key), small);
        const created = await tx.vehiclePhoto.create({
          data: {
            id: uuidv7(),
            vehicleId: id,
            storageKey: key,
            position: count,
          },
        });
        await this.audit.record(
          {
            action: 'vehicle.photo_added',
            actor: claims,
            resourceType: 'vehicle',
            resourceId: id,
          },
          tx,
        );
        return created;
      })
      .catch(async (error: unknown) => {
        await this.removeFiles(key);
        throw error;
      });
    return photoOut(row, this.storage);
  }

  /** `isCover: true` makes this the cover; `position` moves it and renumbers the others. */
  @Patch(':photoId')
  @RequirePermission('fleet:manage')
  async update(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Param('photoId', new ParseIdPipe()) photoId: string,
    @Body(new ZodValidationPipe(updatePhotoSchema))
    body: ReturnType<typeof updatePhotoSchema.parse>,
  ) {
    await this.scope.vehicle(claims, id);
    const row = await this.prisma.$transaction(async (tx) => {
      const photos = await tx.vehiclePhoto.findMany({
        where: { vehicleId: id },
        orderBy: { position: 'asc' },
      });
      const target = photos.find((p) => p.id === photoId);
      if (!target) throw problem('NOT_FOUND', 404, 'Not found');
      if (body.isCover) {
        await tx.vehiclePhoto.updateMany({
          where: { vehicleId: id, isCover: true },
          data: { isCover: false },
        });
        await tx.vehiclePhoto.update({
          where: { id: photoId },
          data: { isCover: true },
        });
      }
      if (body.position !== undefined) {
        const order = photos.filter((p) => p.id !== photoId);
        order.splice(Math.min(body.position, order.length), 0, target);
        for (const [position, p] of order.entries()) {
          if (p.position !== position) {
            await tx.vehiclePhoto.update({
              where: { id: p.id },
              data: { position },
            });
          }
        }
      }
      await this.audit.record(
        {
          action: 'vehicle.photo_updated',
          actor: claims,
          resourceType: 'vehicle',
          resourceId: id,
          changes: { fields: Object.keys(body) },
        },
        tx,
      );
      return tx.vehiclePhoto.findUniqueOrThrow({ where: { id: photoId } });
    });
    return photoOut(row, this.storage);
  }

  /** Deleting the cover of a listed vehicle unlists it: RULE-31 needs a cover photo. */
  @Delete(':photoId')
  @HttpCode(204)
  @RequirePermission('fleet:manage')
  async remove(
    @Auth() claims: AuthClaims,
    @Param('id', new ParseIdPipe()) id: string,
    @Param('photoId', new ParseIdPipe()) photoId: string,
  ): Promise<void> {
    await this.scope.vehicle(claims, id);
    const removed = await this.prisma.$transaction(async (tx) => {
      const photo = await tx.vehiclePhoto.findFirst({
        where: { id: photoId, vehicleId: id },
      });
      if (!photo) throw problem('NOT_FOUND', 404, 'Not found');
      await tx.vehiclePhoto.delete({ where: { id: photoId } });
      const rest = await tx.vehiclePhoto.findMany({
        where: { vehicleId: id },
        orderBy: { position: 'asc' },
      });
      for (const [position, p] of rest.entries()) {
        if (p.position !== position) {
          await tx.vehiclePhoto.update({
            where: { id: p.id },
            data: { position },
          });
        }
      }
      if (photo.isCover) {
        await tx.vehicle.updateMany({
          where: { id, listed: true },
          data: { listed: false, version: { increment: 1 } },
        });
      }
      await this.audit.record(
        {
          action: 'vehicle.photo_deleted',
          actor: claims,
          resourceType: 'vehicle',
          resourceId: id,
        },
        tx,
      );
      return photo;
    });
    await this.removeFiles(removed.storageKey);
  }

  private async removeFiles(key: string): Promise<void> {
    await this.storage.delete(key);
    await this.storage.delete(thumbnailKey(key));
  }
}
