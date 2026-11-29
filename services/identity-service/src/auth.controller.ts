import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ZodValidationPipe } from '@fleetos/nest-kit';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AccessGuard, Auth } from './access.guard';
import { AccountService } from './account.service';
import { CONFIG, type Config } from './config';
import { GoogleService } from './google.service';
import { type Authenticated, AuthService } from './auth.service';
import { RetryAfterInterceptor } from './retry-after';
import {
  type LoginInput,
  type RegisterInput,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from './schemas';
import type { RequestMeta } from './session.service';
import {
  type AuthClaims,
  CLIENTS,
  TokenService,
  clientOf,
} from './token.service';

const REFRESH_PATH = '/v1/auth/refresh';
const cookieName = (client: string): string => `fos_rt_${client}`;
const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: REFRESH_PATH,
} as const;

/** Client address: the gateway puts the real one first in X-Forwarded-For. */
function requestMeta(req: Request): RequestMeta {
  const forwarded = req.header('x-forwarded-for')?.split(',')[0]?.trim();
  return {
    ip:
      forwarded ||
      req.socket.remoteAddress?.replace('::ffff:', '') ||
      '0.0.0.0',
    userAgent: req.header('user-agent') ?? null,
  };
}

function readRefreshCookie(req: Request): string | undefined {
  const cookies = new Map(
    (req.header('cookie') ?? '').split(';').map((pair) => {
      const [name = '', ...value] = pair.trim().split('=');
      return [name, value.join('=')] as const;
    }),
  );
  for (const client of CLIENTS) {
    const value = cookies.get(cookieName(client));
    if (value) return value;
  }
  return undefined;
}

function sendSession(
  res: Response,
  session: Authenticated,
): Authenticated['body'] {
  res.cookie(cookieName(session.cookie.client), session.cookie.value, {
    ...cookieOptions,
    maxAge: session.cookie.maxAgeSeconds * 1000,
  });
  return session.body;
}

@Controller('v1/auth')
@UseInterceptors(RetryAfterInterceptor)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly google: GoogleService,
    @Inject(CONFIG) private readonly cfg: Config,
  ) {}

  @Get('providers')
  providers() {
    return { google: this.google.configured };
  }

  @Get('google/start')
  async googleStart(
    @Query('client') client: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    res.redirect(302, await this.google.start(client));
  }

  @Get('google/callback')
  async googleCallback(
    @Query() query: { code?: string; state?: string; error?: string },
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.google.callback(
      {
        code: typeof query.code === 'string' ? query.code : undefined,
        state: typeof query.state === 'string' ? query.state : undefined,
        error: typeof query.error === 'string' ? query.error : undefined,
      },
      requestMeta(req),
    );
    const web = this.cfg.WEB_BASE_URL.replace(/\/$/, '');
    if ('error' in result) {
      res.redirect(302, `${web}/sign-in?error=${result.error}`);
      return;
    }
    sendSession(res, result.session);
    res.redirect(302, `${web}/auth/callback`);
  }

  @Post('register')
  register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Req() req: Request,
  ) {
    return this.auth.register(body, requestMeta(req));
  }

  @Post('verify-email')
  @HttpCode(204)
  async verifyEmail(
    @Body(new ZodValidationPipe(verifyEmailSchema)) body: { token: string },
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.verifyEmail(body.token, requestMeta(req));
  }

  @Post('verify-email/resend')
  @HttpCode(202)
  @UseGuards(AccessGuard)
  async resend(@Auth() claims: AuthClaims): Promise<void> {
    await this.auth.resendVerification(claims.userId);
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return sendSession(res, await this.auth.login(body, requestMeta(req)));
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return sendSession(res, await this.auth.refresh(readRefreshCookie(req)));
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(AccessGuard)
  async logout(
    @Auth() claims: AuthClaims,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(claims.sid);
    res.clearCookie(cookieName(clientOf(claims.audience)), cookieOptions);
  }

  @Post('password/forgot')
  @HttpCode(202)
  async forgot(
    @Body(new ZodValidationPipe(forgotPasswordSchema)) body: { email: string },
  ): Promise<void> {
    await this.auth.forgotPassword(body.email);
  }

  @Post('password/reset')
  @HttpCode(204)
  async reset(
    @Body(new ZodValidationPipe(resetPasswordSchema))
    body: { token: string; newPassword: string },
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.resetPassword(
      body.token,
      body.newPassword,
      requestMeta(req),
    );
  }
}

@Controller('v1/me')
@UseGuards(AccessGuard)
@UseInterceptors(RetryAfterInterceptor)
export class MeController {
  constructor(private readonly account: AccountService) {}

  @Get()
  async get(
    @Auth() claims: AuthClaims,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { profile, version } = await this.account.get(claims.userId);
    res.setHeader('ETag', `"v${version}"`);
    return profile;
  }

  @Patch()
  async update(
    @Auth() claims: AuthClaims,
    @Body(new ZodValidationPipe(updateProfileSchema))
    body: { fullName?: string | undefined; phone?: string | null | undefined },
    @Headers('if-match') ifMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { profile, version } = await this.account.update(
      claims.userId,
      body,
      ifMatch,
    );
    res.setHeader('ETag', `"v${version}"`);
    return profile;
  }

  @Post('password')
  @HttpCode(204)
  async changePassword(
    @Auth() claims: AuthClaims,
    @Body(new ZodValidationPipe(changePasswordSchema))
    body: { currentPassword: string; newPassword: string },
    @Req() req: Request,
  ): Promise<void> {
    await this.account.changePassword(
      claims,
      body.currentPassword,
      body.newPassword,
      requestMeta(req),
    );
  }
}

/** Never routed by the gateway: called by the notification service inside the network. */
@Controller('internal/v1/users')
export class InternalController {
  constructor(private readonly account: AccountService) {}

  @Get(':id/contact')
  contact(@Param('id', new ZodValidationPipe(z.uuid())) id: string) {
    return this.account.contact(id);
  }
}

@Controller('.well-known')
export class JwksController {
  constructor(private readonly tokens: TokenService) {}

  @Get('jwks.json')
  jwks(@Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'public, max-age=300');
    return this.tokens.jwks;
  }
}
