import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { type Harness, jpeg, startHarness } from './test/harness';

describe('vehicle photos (FR-FLT-006, ADR-0022)', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await startHarness();
  });
  afterAll(() => h.close());
  beforeEach(() => h.reset());

  async function setup() {
    const op = await h.seedOperator();
    const loc = await h.seedLocation(op.id);
    const vehicle = await h.seedVehicle(op.id, loc.id);
    return { op, loc, vehicle, auth: await h.operatorAdmin(op.id) };
  }
  const upload = (
    auth: string,
    vehicleId: string,
    bytes: Buffer,
    filename = 'photo.jpg',
    contentType = 'image/jpeg',
  ) =>
    h.http
      .post(`/v1/fleet/vehicles/${vehicleId}/photos`)
      .set('Authorization', auth)
      .attach('file', bytes, { filename, contentType });
  const small = () => jpeg({ width: 64, height: 64 });

  it('stores two WebP renditions with random keys and serves them with long cache headers', async () => {
    const { vehicle, auth } = await setup();
    const res = await upload(
      auth,
      vehicle.id,
      await jpeg({ width: 2400, height: 1200 }),
      'my-secret-name.jpg',
    ).expect(201);
    expect(res.body).toMatchObject({ position: 0, isCover: false });
    expect(res.body.key).toMatch(
      new RegExp(`^${vehicle.id}/[0-9a-f-]{36}-1600\\.webp$`),
    );
    expect(res.body.url).toBe(`/v1/catalog/photos/${res.body.key}`);
    expect(res.body.thumbnailUrl).toBe(res.body.url.replace('-1600', '-400'));
    expect(JSON.stringify(res.body)).not.toContain('secret');

    const large = await h.http.get(res.body.url).expect(200);
    expect(large.headers['content-type']).toBe('image/webp');
    expect(large.headers['cache-control']).toBe(
      'public, max-age=31536000, immutable',
    );
    const thumb = await h.http.get(res.body.thumbnailUrl).expect(200);
    const l = await sharp(large.body).metadata();
    const t = await sharp(thumb.body).metadata();
    expect([l.format, l.width, l.height]).toEqual(['webp', 1600, 800]);
    expect([t.format, t.width, t.height]).toEqual(['webp', 400, 200]);
    expect(readdirSync(join(h.photoDir, vehicle.id))).toHaveLength(2);
  });

  it('never upscales small photos', async () => {
    const { vehicle, auth } = await setup();
    const res = await upload(auth, vehicle.id, await small()).expect(201);
    const meta = await sharp((await h.http.get(res.body.url)).body).metadata();
    expect(meta.width).toBe(64);
  });

  it('strips EXIF and GPS data from both renditions and applies the camera rotation', async () => {
    const { vehicle, auth } = await setup();
    const original = await jpeg({
      exif: true,
      orientation: 6,
      width: 800,
      height: 600,
    });
    const before = await sharp(original).metadata();
    expect(before.exif).toBeDefined(); // the test image really carries EXIF
    expect(original.includes(Buffer.from('secret-owner'))).toBe(true);

    const res = await upload(auth, vehicle.id, original).expect(201);
    for (const url of [res.body.url, res.body.thumbnailUrl]) {
      const bytes = (await h.http.get(url).expect(200)).body as Buffer;
      const meta = await sharp(bytes).metadata();
      expect(meta.exif).toBeUndefined();
      expect(meta.icc).toBeUndefined();
      expect(meta.orientation).toBeUndefined();
      expect(bytes.includes(Buffer.from('secret-owner'))).toBe(false);
      expect(bytes.includes(Buffer.from('GPS'))).toBe(false);
      expect(meta.height).toBeGreaterThan(meta.width ?? 0); // 800x600 rotated to portrait
    }
    // The file on disk is the processed one too.
    const onDisk = readFileSync(join(h.photoDir, res.body.key));
    expect((await sharp(onDisk).metadata()).exif).toBeUndefined();
  });

  it('rejects a text file renamed .jpg (even with an image Content-Type), storing nothing', async () => {
    const { vehicle, auth } = await setup();
    const res = await upload(
      auth,
      vehicle.id,
      Buffer.from('<?php echo "not an image"; ?>'),
      'evil.jpg',
    ).expect(422);
    expect(res.body.code).toBe('INVALID_IMAGE');
    expect(await h.prisma.vehiclePhoto.count()).toBe(0);
    expect(existsSync(join(h.photoDir, vehicle.id))).toBe(false);
  });

  it('rejects other image formats and truncated images', async () => {
    const { vehicle, auth } = await setup();
    const gif = await sharp({
      create: { width: 8, height: 8, channels: 3, background: '#fff' },
    })
      .gif()
      .toBuffer();
    await upload(auth, vehicle.id, gif, 'a.jpg').expect(422);
    await upload(auth, vehicle.id, (await small()).subarray(0, 40)).expect(422);
    expect(await h.prisma.vehiclePhoto.count()).toBe(0);
  });

  it('accepts PNG and WebP', async () => {
    const { vehicle, auth } = await setup();
    const base = sharp({
      create: { width: 32, height: 32, channels: 3, background: '#0a0' },
    });
    await upload(
      auth,
      vehicle.id,
      await base.clone().png().toBuffer(),
      'a.png',
      'image/png',
    ).expect(201);
    await upload(
      auth,
      vehicle.id,
      await base.clone().webp().toBuffer(),
      'a.webp',
      'image/webp',
    ).expect(201);
  });

  it('refuses files over 5 MB with 413 and requests without a file with 422', async () => {
    const { vehicle, auth } = await setup();
    const big = await upload(
      auth,
      vehicle.id,
      randomBytes(5 * 1024 * 1024 + 1),
    ).expect(413);
    expect(big.body.code).toBe('PAYLOAD_TOO_LARGE');
    await h.http
      .post(`/v1/fleet/vehicles/${vehicle.id}/photos`)
      .set('Authorization', auth)
      .field('note', 'no file here')
      .expect(422);
  });

  it('allows 10 photos per vehicle and refuses the 11th with 409 PHOTO_LIMIT', async () => {
    const { vehicle, auth } = await setup();
    const bytes = await small();
    for (let i = 0; i < 10; i++) {
      const res = await upload(auth, vehicle.id, bytes).expect(201);
      expect(res.body.position).toBe(i);
    }
    const res = await upload(auth, vehicle.id, bytes).expect(409);
    expect(res.body.code).toBe('PHOTO_LIMIT');
    expect(await h.prisma.vehiclePhoto.count()).toBe(10);
    expect(readdirSync(join(h.photoDir, vehicle.id))).toHaveLength(20);
  });

  it('chooses a cover, reorders and deletes photos, keeping positions contiguous', async () => {
    const { vehicle, auth } = await setup();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++)
      ids.push(
        (await upload(auth, vehicle.id, await small()).expect(201)).body.id,
      );
    const patch = (id: string, body: object) =>
      h.http
        .patch(`/v1/fleet/vehicles/${vehicle.id}/photos/${id}`)
        .set('Authorization', auth)
        .send(body);
    const photos = async () =>
      (
        await h.http
          .get(`/v1/fleet/vehicles/${vehicle.id}`)
          .set('Authorization', auth)
          .expect(200)
      ).body.photos as {
        id: string;
        position: number;
        isCover: boolean;
      }[];

    expect((await photos()).some((p) => p.isCover)).toBe(false); // nothing is cover until chosen
    await patch(ids[1] as string, { isCover: true }).expect(200);
    await patch(ids[2] as string, { isCover: true }).expect(200);
    expect((await photos()).filter((p) => p.isCover).map((p) => p.id)).toEqual([
      ids[2],
    ]);

    await patch(ids[2] as string, { position: 0 }).expect(200); // shift
    expect((await photos()).map((p) => [p.id, p.position])).toEqual([
      [ids[2], 0],
      [ids[0], 1],
      [ids[1], 2],
    ]);
    await patch(ids[2] as string, { position: 1 }).expect(200); // swap with the neighbour
    expect((await photos()).map((p) => p.id)).toEqual([ids[0], ids[2], ids[1]]);
    await patch(ids[0] as string, { isCover: false }).expect(422);
    await patch(ids[0] as string, {}).expect(422);

    const gone = (await photos()).find((p) => p.id === ids[0]);
    await h.http
      .delete(`/v1/fleet/vehicles/${vehicle.id}/photos/${ids[0]}`)
      .set('Authorization', auth)
      .expect(204);
    expect((await photos()).map((p) => [p.id, p.position])).toEqual([
      [ids[2], 0],
      [ids[1], 1],
    ]);
    expect(gone).toBeDefined();
    expect(readdirSync(join(h.photoDir, vehicle.id))).toHaveLength(4);
    await h.http
      .delete(`/v1/fleet/vehicles/${vehicle.id}/photos/${ids[0]}`)
      .set('Authorization', auth)
      .expect(404);
  });

  it('deleting the cover of a listed vehicle unlists it', async () => {
    const { op, loc, auth } = await setup();
    const vehicle = await h.seedVehicle(op.id, loc.id, {
      listed: true,
      transmission: 'AUTOMATIC',
      fuelType: 'PETROL',
      seats: 5,
      doors: 4,
      luggage: 2,
      description: 'd',
    });
    const photo = await upload(auth, vehicle.id, await small()).expect(201);
    await h.http
      .patch(`/v1/fleet/vehicles/${vehicle.id}/photos/${photo.body.id}`)
      .set('Authorization', auth)
      .send({ isCover: true })
      .expect(200);
    await h.http
      .delete(`/v1/fleet/vehicles/${vehicle.id}/photos/${photo.body.id}`)
      .set('Authorization', auth)
      .expect(204);
    const after = await h.http
      .get(`/v1/fleet/vehicles/${vehicle.id}`)
      .set('Authorization', auth)
      .expect(200);
    expect(after.body.listed).toBe(false);
    expect(existsSync(join(h.photoDir, photo.body.key))).toBe(false);
  });

  it('a photo of another vehicle cannot be changed through this one', async () => {
    const { op, loc, vehicle, auth } = await setup();
    const other = await h.seedVehicle(op.id, loc.id);
    const photo = await upload(auth, other.id, await small()).expect(201);
    await h.http
      .patch(`/v1/fleet/vehicles/${vehicle.id}/photos/${photo.body.id}`)
      .set('Authorization', auth)
      .send({ isCover: true })
      .expect(404);
    await h.http
      .delete(`/v1/fleet/vehicles/${vehicle.id}/photos/${photo.body.id}`)
      .set('Authorization', auth)
      .expect(404);
  });

  it('serves nothing for unknown keys and path tricks', async () => {
    await h.http
      .get(
        `/v1/catalog/photos/01940000-0000-7000-8000-000000000001/01940000-0000-7000-8000-000000000002-400.webp`,
      )
      .expect(404);
    await h.http.get('/v1/catalog/photos/..%2F..%2Fetc%2Fpasswd').expect(404);
    await h.http.get('/v1/catalog/photos/anything.webp').expect(404);
  });
});
