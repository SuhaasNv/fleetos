import { Module, type OnModuleInit } from '@nestjs/common';
import { HealthService, NestKitModule } from '@fleetos/nest-kit';
import { AccessGuard } from './access.guard';
import { AccountService } from './account.service';
import { AuditService } from './audit.service';
import {
  AdminInvitationController,
  AuthController,
  InternalController,
  JwksController,
  MeController,
  StaffController,
} from './auth.controller';
import { AuthService } from './auth.service';
import { configProvider } from './config';
import { GoogleService } from './google.service';
import { InvitationService } from './invitation.service';
import { MfaService } from './mfa.service';
import { PermissionGuard } from '@fleetos/auth';
import { EmailService } from './email.service';
import { PrismaService, RedisService } from './infra';
import { PasswordService } from './password.service';
import { RetryAfterInterceptor } from './retry-after';
import { SessionService } from './session.service';
import { ThrottleService } from './throttle.service';
import { TokenService } from './token.service';

@Module({
  imports: [NestKitModule],
  controllers: [
    AuthController,
    MeController,
    InternalController,
    JwksController,
    AdminInvitationController,
    StaffController,
  ],
  providers: [
    configProvider,
    PrismaService,
    RedisService,
    PasswordService,
    TokenService,
    SessionService,
    ThrottleService,
    EmailService,
    AuditService,
    AuthService,
    GoogleService,
    MfaService,
    AccountService,
    InvitationService,
    AccessGuard,
    PermissionGuard,
    RetryAfterInterceptor,
  ],
})
export class AppModule implements OnModuleInit {
  constructor(
    private readonly health: HealthService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  onModuleInit(): void {
    this.health.register('database', () => this.prisma.$queryRaw`SELECT 1`);
    this.health.register('redis', () => this.redis.ping());
  }
}
