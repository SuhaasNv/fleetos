import { Module, type OnModuleInit } from '@nestjs/common';
import {
  AUTH_OPTIONS,
  type AuthOptions,
  JwksAuthGuard,
  PermissionGuard,
} from '@fleetos/auth';
import {
  HealthService,
  NestKitModule,
  logger,
  problem,
} from '@fleetos/nest-kit';
import { AuditService } from './audit.service';
import { CatalogController } from './catalog.controller';
import { AdminCategoriesController } from './category.controller';
import { CONFIG, type Config, configProvider } from './config';
import { ActivationGuard, ScopeService } from './http';
import { PrismaService, RedisService } from './infra';
import { LocationController } from './location.controller';
import { MaintenanceController } from './maintenance.controller';
import {
  AdminOperatorsController,
  FleetOperatorController,
} from './operator.controller';
import { PhotoController } from './photo.controller';
import { LocalPhotoStorage, PHOTO_STORAGE } from './photos';
import { VehicleController } from './vehicle.controller';

@Module({
  imports: [NestKitModule],
  controllers: [
    CatalogController,
    FleetOperatorController,
    AdminOperatorsController,
    AdminCategoriesController,
    LocationController,
    VehicleController,
    PhotoController,
    MaintenanceController,
  ],
  providers: [
    configProvider,
    PrismaService,
    RedisService,
    AuditService,
    ScopeService,
    ActivationGuard,
    PermissionGuard,
    JwksAuthGuard,
    { provide: PHOTO_STORAGE, useClass: LocalPhotoStorage },
    {
      provide: AUTH_OPTIONS,
      inject: [CONFIG, RedisService],
      useFactory: (config: Config, redis: RedisService): AuthOptions => ({
        jwksUrl: config.IDENTITY_JWKS_URL,
        // Identity writes `revoked:sid:<sid>` when a fleet or admin session ends. Fails closed.
        isRevoked: async (sid) => {
          try {
            return (await redis.exists(`revoked:sid:${sid}`)) > 0;
          } catch (error) {
            logger.error({ err: error }, 'revocation check unavailable');
            throw problem('SERVICE_UNAVAILABLE', 503, 'Service unavailable');
          }
        },
      }),
    },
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
