import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { problem } from '@fleetos/nest-kit';
import sharp from 'sharp';
import { v7 as uuidv7 } from 'uuid';
import { CONFIG, type Config } from './config';

/** Where photo bytes live (ADR-0022). Local files now; a Spaces version replaces it in Sprint 10. */
export interface PhotoStorage {
  put(key: string, bytes: Buffer): Promise<void>;
  read(key: string): Promise<Buffer | undefined>;
  delete(key: string): Promise<void>;
  /** The address clients load the photo from. */
  publicUrl(key: string): string;
}

/** Keys look like `<vehicleId>/<uuid>-1600.webp`; anything else never touches the disk. */
export const KEY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f-]{27}\/[0-9a-f]{8}-[0-9a-f-]{27}-(1600|400)\.webp$/;

@Injectable()
export class LocalPhotoStorage implements PhotoStorage {
  private readonly root: string;

  constructor(@Inject(CONFIG) config: Config) {
    this.root = resolve(config.PHOTO_DIR);
  }

  private path(key: string): string {
    if (!KEY_PATTERN.test(key)) throw new Error('invalid photo key');
    return join(this.root, key);
  }

  async put(key: string, bytes: Buffer): Promise<void> {
    const file = this.path(key);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }

  async read(key: string): Promise<Buffer | undefined> {
    if (!KEY_PATTERN.test(key)) return undefined;
    return readFile(this.path(key)).catch(() => undefined);
  }

  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }

  publicUrl(key: string): string {
    return `/v1/catalog/photos/${key}`;
  }
}

export const PHOTO_STORAGE = Symbol('PHOTO_STORAGE');

export const thumbnailKey = (key: string): string =>
  key.replace(/-1600\.webp$/, '-400.webp');

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const FORMATS = new Set(['jpeg', 'png', 'webp']);

/**
 * ADR-0022: decode to prove the bytes are really a JPEG, PNG or WebP (the file name and
 * Content-Type are ignored), apply the camera rotation, and produce 1600 px and 400 px WebP
 * renditions. sharp writes no metadata unless asked, so EXIF, GPS and ICC data are gone.
 */
export async function processPhoto(
  bytes: Buffer,
): Promise<{ large: Buffer; small: Buffer }> {
  const invalid = () =>
    problem(
      'INVALID_IMAGE',
      422,
      'Not a valid image',
      'Upload a JPEG, PNG or WebP photo.',
      [
        {
          field: 'file',
          code: 'INVALID_IMAGE',
          message: 'Not a JPEG, PNG or WebP image',
        },
      ],
    );
  // limitInputPixels guards against decompression bombs.
  const open = () => sharp(bytes, { limitInputPixels: 50_000_000 });
  const format = await open()
    .metadata()
    .then((m) => m.format)
    .catch(() => undefined);
  if (format === undefined || !FORMATS.has(format)) throw invalid();
  const render = (width: number) =>
    open()
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer()
      .catch(() => {
        throw invalid();
      });
  return { large: await render(1600), small: await render(400) };
}

export const newPhotoKey = (vehicleId: string): string =>
  `${vehicleId}/${uuidv7()}-1600.webp`;
