import { All, Controller, Inject, Next, Req, Res } from '@nestjs/common';
import { getCorrelationId, problem } from '@fleetos/nest-kit';
import type { NextFunction, Request, Response } from 'express';
import { AuthService, type Identity } from './auth';
import { CONFIG, type Config } from './config';
import { RateLimiter } from './rate-limit';
import {
  audienceFor,
  DEFAULT_MAX_BODY_BYTES,
  matchRoute,
  type Route,
} from './routes';

// Only these client headers go upstream. Everything else, including any client-sent
// X-User-Id / X-Session-Id / X-Roles, is dropped.
const FORWARDED_REQUEST_HEADERS = [
  'cookie',
  'content-type',
  'authorization',
  'accept',
  'accept-language',
  'user-agent',
  'idempotency-key',
  'if-match',
];

// Hop-by-hop headers (RFC 9110) plus the ones we recompute.
const DROPPED_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'set-cookie',
  'x-correlation-id',
]);

export function setSecurityHeaders(req: Request, res: Response): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  // originalUrl, because inside Nest middleware req.path is relative to the mount point.
  if (req.originalUrl.startsWith('/v1/auth/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
}

async function readBody(req: Request, limit: number): Promise<Buffer> {
  const declared = Number(req.header('content-length') ?? 0);
  if (declared > limit) throw tooLarge(limit);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) throw tooLarge(limit);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// DOMException from AbortSignal.timeout(); a structural check because it is not always an Error instance.
const isTimeout = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'name' in error &&
  error.name === 'TimeoutError';

const tooLarge = (limit: number) =>
  problem(
    'PAYLOAD_TOO_LARGE',
    413,
    'Payload too large',
    `Limit is ${limit / 1024 / 1024} MB`,
  );

@Controller()
export class ProxyController {
  constructor(
    @Inject(CONFIG) private readonly cfg: Config,
    private readonly auth: AuthService,
    private readonly limiter: RateLimiter,
  ) {}

  // Needs the app created with `bodyParser: false` so the body arrives as untouched bytes.
  @All('{*path}')
  async handle(
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction,
  ): Promise<void> {
    // This catch-all is registered before nest-kit's health routes; let those through.
    if (req.path === '/health' || req.path === '/health/ready') {
      next();
      return;
    }
    const route = matchRoute(req.method, req.path);
    if (route === undefined) {
      throw problem('NOT_FOUND', 404, 'Not found');
    }

    const ip = req.socket.remoteAddress ?? 'unknown';
    const retryAfter = await this.limiter.check(req.path, ip);
    if (retryAfter !== undefined) {
      res.setHeader('Retry-After', String(retryAfter));
      throw problem('RATE_LIMITED', 429, 'Too many requests');
    }

    const identity = route.auth
      ? await this.auth.authenticate(
          req.header('authorization'),
          audienceFor(req.path),
        )
      : undefined;

    const body = await readBody(
      req,
      route.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES,
    );
    const upstream = await this.send(route, req, ip, body, identity);

    for (const [name, value] of upstream.headers) {
      if (!DROPPED_RESPONSE_HEADERS.has(name)) res.setHeader(name, value);
    }
    const cookies = upstream.headers.getSetCookie();
    if (cookies.length > 0) res.setHeader('Set-Cookie', cookies);
    setSecurityHeaders(req, res);
    res.status(upstream.status).end(upstream.body);
  }

  private async send(
    route: Route,
    req: Request,
    ip: string,
    body: Buffer,
    identity: Identity | undefined,
  ): Promise<{ status: number; headers: Headers; body: Buffer }> {
    const headers = new Headers({ 'accept-encoding': 'identity' });
    for (const name of FORWARDED_REQUEST_HEADERS) {
      const value = req.header(name);
      if (value !== undefined) headers.set(name, value);
    }
    headers.set('x-correlation-id', getCorrelationId() ?? '');
    // The gateway is the public edge, so it sets this itself rather than trusting the client's.
    headers.set('x-forwarded-for', ip);
    if (identity !== undefined) {
      headers.set('x-user-id', identity.userId);
      headers.set('x-session-id', identity.sessionId);
      headers.set('x-roles', identity.roles.join(','));
    }

    const base = {
      identity: this.cfg.IDENTITY_URL,
      fleet: this.cfg.FLEET_URL,
    }[route.upstream];
    const url = base.replace(/\/$/, '') + req.originalUrl;
    const hasBody = body.length > 0 && !['GET', 'HEAD'].includes(req.method);
    try {
      const res = await fetch(url, {
        method: req.method,
        headers,
        body: hasBody ? new Uint8Array(body) : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(this.cfg.UPSTREAM_TIMEOUT_MS),
      });
      return {
        status: res.status,
        headers: res.headers,
        body: Buffer.from(await res.arrayBuffer()),
      };
    } catch (error) {
      if (isTimeout(error)) {
        throw problem('UPSTREAM_TIMEOUT', 504, 'Upstream service timed out');
      }
      throw problem(
        'UPSTREAM_UNAVAILABLE',
        502,
        'Upstream service unavailable',
      );
    }
  }
}
