import { Writable } from 'node:stream';
import {
  Body,
  Controller,
  Get,
  type INestApplication,
  MethodNotAllowedException,
  Post,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { v7 as uuidv7, validate, version } from 'uuid';
import { z } from 'zod';
import {
  HealthService,
  NestKitModule,
  ZodValidationPipe,
  getCorrelationId,
  loadConfig,
  problem,
} from './index';
import { createLogger } from './logger';

const Signup = z.object({ email: z.email(), age: z.number().min(18) });

@Controller('t')
class TestController {
  @Get('app-error')
  appError(): never {
    throw problem('VEHICLE_NOT_AVAILABLE', 409, 'Car just booked', 'Gone.');
  }
  @Get('http-error')
  httpError(): never {
    throw new MethodNotAllowedException();
  }
  @Get('boom')
  boom(): never {
    throw new Error('secret stack detail');
  }
  @Get('cid')
  cid(): { id: string | undefined } {
    return { id: getCorrelationId() };
  }
  @Post('signup')
  signup(@Body(new ZodValidationPipe(Signup)) body: z.infer<typeof Signup>) {
    return body;
  }
}

describe('nest-kit', () => {
  let app: INestApplication;
  let health: HealthService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [NestKitModule],
      controllers: [TestController],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    health = app.get(HealthService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('correlation id', () => {
    it('echoes a valid UUID and exposes it through getCorrelationId', async () => {
      const id = uuidv7();
      const res = await request(app.getHttpServer())
        .get('/t/cid')
        .set('X-Correlation-Id', id)
        .expect(200);
      expect(res.headers['x-correlation-id']).toBe(id);
      expect(res.body).toEqual({ id });
    });

    it('generates a UUID v7 when the header is missing or not a UUID', async () => {
      for (const header of [undefined, 'not-a-uuid']) {
        const req = request(app.getHttpServer()).get('/t/cid');
        const res = await (header ? req.set('X-Correlation-Id', header) : req);
        const id = res.headers['x-correlation-id'] as string;
        expect(validate(id)).toBe(true);
        expect(version(id)).toBe(7);
        expect(id).not.toBe(header);
      }
    });
  });

  describe('problem details', () => {
    it('renders an AppError', async () => {
      const res = await request(app.getHttpServer())
        .get('/t/app-error')
        .expect(409);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.body).toEqual({
        type: 'https://docs.fleetos.dev/errors/vehicle-not-available',
        title: 'Car just booked',
        status: 409,
        code: 'VEHICLE_NOT_AVAILABLE',
        detail: 'Gone.',
        correlationId: res.headers['x-correlation-id'],
        errors: [],
      });
    });

    it('maps Nest HttpExceptions, including an unknown route', async () => {
      const notFound = await request(app.getHttpServer())
        .get('/nope')
        .expect(404);
      expect(notFound.body).toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
        errors: [],
      });
      expect(notFound.body.correlationId).toBe(
        notFound.headers['x-correlation-id'],
      );
      const notAllowed = await request(app.getHttpServer())
        .get('/t/http-error')
        .expect(405);
      expect(notAllowed.body).toMatchObject({ code: 'METHOD_NOT_ALLOWED' });
    });

    it('turns unknown errors into 500 INTERNAL_ERROR without leaking details', async () => {
      const res = await request(app.getHttpServer()).get('/t/boom').expect(500);
      expect(res.body).toMatchObject({
        status: 500,
        code: 'INTERNAL_ERROR',
        errors: [],
      });
      expect(JSON.stringify(res.body)).not.toContain('secret stack detail');
      expect(JSON.stringify(res.body)).not.toContain('at ');
    });

    it('maps malformed JSON to 400', async () => {
      const res = await request(app.getHttpServer())
        .post('/t/signup')
        .set('Content-Type', 'application/json')
        .send('{bad')
        .expect(400);
      expect(res.body).toMatchObject({ code: 'BAD_REQUEST' });
    });
  });

  describe('zod validation', () => {
    it('returns 422 VALIDATION_FAILED with field errors', async () => {
      const res = await request(app.getHttpServer())
        .post('/t/signup')
        .send({ email: 'nope', age: 5 })
        .expect(422);
      expect(res.body).toMatchObject({
        status: 422,
        code: 'VALIDATION_FAILED',
      });
      expect(res.body.errors).toEqual([
        { field: 'email', code: 'INVALID_FORMAT', message: expect.any(String) },
        { field: 'age', code: 'TOO_SMALL', message: expect.any(String) },
      ]);
    });

    it('passes valid input through', async () => {
      await request(app.getHttpServer())
        .post('/t/signup')
        .send({ email: 'a@b.co', age: 30 })
        .expect(201)
        .expect({ email: 'a@b.co', age: 30 });
    });
  });

  describe('health', () => {
    it('GET /health is ok and /health/ready is ok with no checks', async () => {
      await request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect({ status: 'ok', version: 'dev', commit: 'unknown' });
      await request(app.getHttpServer()).get('/health/ready').expect(200);
    });

    it('returns 503 problem details when a readiness check fails', async () => {
      health.register('database', () => Promise.reject(new Error('down')));
      health.register('redis', () => Promise.resolve());
      const res = await request(app.getHttpServer())
        .get('/health/ready')
        .expect(503);
      expect(res.body).toMatchObject({ code: 'NOT_READY', status: 503 });
      expect(res.body.errors).toEqual([
        {
          field: 'database',
          code: 'CHECK_FAILED',
          message: 'database is unavailable',
        },
      ]);
    });
  });
});

describe('loadConfig', () => {
  const Env = z.object({
    DATABASE_URL: z.string(),
    PORT: z.coerce.number().default(4001),
  });

  it('throws listing the missing keys', () => {
    delete process.env.DATABASE_URL;
    expect(() => loadConfig(Env)).toThrow(
      /Invalid environment configuration: DATABASE_URL/,
    );
  });

  it('returns parsed values', () => {
    process.env.DATABASE_URL = 'postgres://x';
    expect(loadConfig(Env)).toEqual({
      DATABASE_URL: 'postgres://x',
      PORT: 4001,
    });
    delete process.env.DATABASE_URL;
  });
});

describe('logger', () => {
  it('redacts secrets and adds service and level', () => {
    let out = '';
    const sink = new Writable({
      write(chunk: Buffer, _enc, cb) {
        out += chunk.toString();
        cb();
      },
    });
    const log = createLogger(sink);
    log.info(
      {
        password: 'hunter2',
        user: { newPassword: 'abc', token: 't0k' },
        req: { headers: { authorization: 'Bearer x', 'set-cookie': 'sid=1' } },
      },
      'signup',
    );
    const line = JSON.parse(out) as Record<string, unknown>;
    expect(line).toMatchObject({
      level: 'info',
      service: 'unknown',
      msg: 'signup',
    });
    expect(line).toHaveProperty('password', '[REDACTED]');
    expect(out).not.toMatch(/hunter2|abc|t0k|Bearer x|sid=1/);
  });
});
