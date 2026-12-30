import 'reflect-metadata';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import { Controller, Get, Inject, Module, StandardSchemaValidationPipe, type DynamicModule } from '@nestjs/common';
import { APP_GUARD, NestFactory, Reflector } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { AccessGuard, Public } from './common/access.js';
import { CONFIG, type Config } from './common/config.js';
import { Db } from './common/db.js';
import { ErrorFilter } from './common/errors.js';
import { Limiter } from './common/limiter.js';
import { AuthController, MeController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { ConfiguredSms, GoogleVerifier, SmsSender, Tokens } from './auth/tokens.js';
import { Wallets } from './ledger/wallets.js';
import { AdminAuthController, AdminAuthService } from './admin/admin-auth.js';
import { AdminsController } from './admin/admins.js';
import { AdminUsersController } from './admin/users.js';
import { DashboardController } from './admin/dashboard.js';
import { FinanceController } from './admin/finance.js';
import { CampaignsController } from './notifications/campaigns.js';
import { InboxController } from './notifications/inbox.js';
import { FcmSender, PushSender } from './notifications/push.js';
import { NotificationWorker } from './notifications/worker.js';
import { AdminReportsController } from './reports/admin-reports.js';
import { ReportsController } from './reports/reports.js';
import { AdminSupportController } from './support/admin-support.js';
import { AdminAttachmentsController, AttachmentsController, IMAGE_TYPES, MAX_IMAGE_BYTES } from './support/attachments.js';
import { SupportController } from './support/support.js';

@Controller('health')
class HealthController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Limiter) private readonly limiter: Limiter) {}
  @Get() @Public()
  async health() {
    await Promise.all([this.db.one('SELECT 1'), this.limiter.redis.ping()]);
    return { ok: true };
  }
}

export interface Overrides { sms?: SmsSender; google?: GoogleVerifier; push?: PushSender }

@Module({})
export class AppModule {
  static with(config: Config, o: Overrides = {}): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController, AuthController, MeController, AdminAuthController, AdminsController, AdminUsersController, DashboardController, FinanceController,
        InboxController, CampaignsController, ReportsController, AdminReportsController, AttachmentsController, AdminAttachmentsController, SupportController, AdminSupportController],
      providers: [
        { provide: CONFIG, useValue: config },
        Reflector, Db, Limiter, Tokens, Wallets, AuthService, AdminAuthService, NotificationWorker,
        o.push ? { provide: PushSender, useValue: o.push } : { provide: PushSender, useClass: FcmSender },
        o.google ? { provide: GoogleVerifier, useValue: o.google } : GoogleVerifier,
        o.sms ? { provide: SmsSender, useValue: o.sms } : { provide: SmsSender, useClass: ConfiguredSms },
        { provide: APP_GUARD, useClass: AccessGuard },
      ],
    };
  }
}

export async function createApp(config: Config, o: Overrides = {}) {
  const adapter = new FastifyAdapter({ trustProxy: (_address: string, hop: number) => hop < config.TRUST_PROXY_HOPS, bodyLimit: 256 * 1024, genReqId: () => randomUUID() });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule.with(config, o), adapter, { logger: config.NODE_ENV === 'test' ? ['error'] : ['error', 'warn', 'log'] });
  app.useBodyParser(IMAGE_TYPES, { bodyLimit: MAX_IMAGE_BYTES });
  await app.register(cookie);
  await app.register(helmet);
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new ErrorFilter());
  app.enableShutdownHooks();
  return app;
}

export const openApi = (app: NestFastifyApplication) => SwaggerModule.createDocument(app, new DocumentBuilder()
  .setTitle('Mehfil Live API').setVersion('0.2.0').addBearerAuth()
  .setDescription('App routes use a bearer access token. Admin routes use the session cookie and, for changes, the header `x-mehfil-admin: 1`. Errors: `{"error": {"code", "message", "requestId"}}`.').build());
