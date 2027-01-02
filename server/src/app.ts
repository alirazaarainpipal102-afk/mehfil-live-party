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
import { acceptImages } from './common/images.js';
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
import { AdminContentController, AdminGiftsController, AdminGoldenGloryController } from './admin/content.js';
import { Gifts, GiftsController, GoldenGlory } from './content/gifts.js';
import { Lucky, LuckyController } from './content/lucky.js';
import { Media, MediaController } from './content/media.js';
import { StoreController } from './content/store.js';
import { AdminAgenciesController, AdminHostsController, HostPayRulesController } from './admin/hosts.js';
import { PayrollController } from './admin/payroll.js';
import { Hosts } from './hosts/hosts.js';
import { MyAgencyController, MyHostController } from './hosts/partner.controller.js';
import { AdminBagsController, AdminMembershipsController } from './admin/memberships.js';
import { MembershipJobs, Memberships, MembershipsController } from './membership/memberships.js';
import { AdminRoomsController } from './admin/rooms.js';
import { Live } from './rooms/live.js';
import { RoomsController } from './rooms/rooms.controller.js';
import { Rooms } from './rooms/rooms.service.js';
import { CampaignsController } from './notifications/campaigns.js';
import { InboxController } from './notifications/inbox.js';
import { FcmSender, PushSender } from './notifications/push.js';
import { NotificationWorker } from './notifications/worker.js';
import { AdminReportsController } from './reports/admin-reports.js';
import { ReportsController } from './reports/reports.js';
import { AdminSupportController } from './support/admin-support.js';
import { AdminMomentsController, MomentsController } from './social/moments.js';
import { PicturesController } from './social/pictures.js';
import { AdminAttachmentsController, AttachmentsController, VoiceNotesController } from './support/attachments.js';
import { SupportController } from './support/support.js';
import { AdminFilesController, FilesController } from './money/files.js';
import { MoneyJobs, MoneySettingsController } from './money/settings.js';
import { AdminRechargeController, RechargeController } from './money/recharge.js';
import { GooglePlay, PlayController, PlayPurchases, PlayStore } from './money/play.js';
import { AdminWithdrawalsController, Withdrawals, WithdrawalsController } from './money/withdrawals.js';
import { CoinSellersController, SellerController } from './money/sellers.js';
import { AdminSellersController } from './money/admin-sellers.js';
import { AdminFamiliesController } from './admin/families.js';
import { Chats, ChatsController } from './social/chats.js';
import { Families, FamiliesController } from './social/families.js';
import { People, PeopleController } from './social/people.js';
import { AdminEventsController, AdminRankingsController } from './admin/events.js';
import { AdminGamesController } from './admin/games.js';
import { BlindBox, BlindBoxController } from './games/blind-box.js';
import { Games, GamesController } from './games/games.js';
import { Play, ChanceController } from './games/play.js';
import { RankingBadges } from './events/ranking-badges.js';
import { GlobalBannersController } from './notifications/global-banners.js';
import { Events, EventsController, RankingsController } from './events/events.js';

@Controller('health')
class HealthController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Limiter) private readonly limiter: Limiter) {}
  @Get() @Public()
  async health() {
    await Promise.all([this.db.one('SELECT 1'), this.limiter.redis.ping()]);
    return { ok: true };
  }
}

export interface Overrides { sms?: SmsSender; google?: GoogleVerifier; push?: PushSender; play?: PlayStore }

@Module({})
export class AppModule {
  static with(config: Config, o: Overrides = {}): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController, AuthController, MeController, AdminAuthController, AdminsController, AdminUsersController, DashboardController, FinanceController, RoomsController, AdminRoomsController,
        MediaController, GiftsController, LuckyController, StoreController, AdminGiftsController, AdminGoldenGloryController, AdminContentController,
        AdminHostsController, AdminAgenciesController, HostPayRulesController, PayrollController, MyHostController, MyAgencyController,
        MembershipsController, AdminMembershipsController, AdminBagsController,
        InboxController, CampaignsController, GlobalBannersController, ReportsController, AdminReportsController, AttachmentsController, AdminAttachmentsController, PicturesController, VoiceNotesController, MomentsController, AdminMomentsController, SupportController, AdminSupportController,
        FilesController, AdminFilesController, MoneySettingsController, RechargeController, PlayController, AdminRechargeController, WithdrawalsController, AdminWithdrawalsController, SellerController, CoinSellersController, AdminSellersController,
        PeopleController, ChatsController, FamiliesController, AdminFamiliesController,
        RankingsController, EventsController, AdminRankingsController, AdminEventsController,
        GamesController, ChanceController, BlindBoxController, AdminGamesController],
      providers: [
        { provide: CONFIG, useValue: config },
        Reflector, Db, Limiter, Tokens, Wallets, AuthService, AdminAuthService, Live, Rooms, Media, Gifts, GoldenGlory, Lucky, Hosts, NotificationWorker, Withdrawals, PlayPurchases, MoneyJobs, Memberships, MembershipJobs, People, Chats, Families, RankingBadges, Events, Games, Play, BlindBox,
        o.push ? { provide: PushSender, useValue: o.push } : { provide: PushSender, useClass: FcmSender },
        o.play ? { provide: PlayStore, useValue: o.play } : { provide: PlayStore, useClass: GooglePlay },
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
  await app.register(cookie);
  await app.register(helmet);
  acceptImages(app);
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new ErrorFilter());
  app.enableShutdownHooks();
  return app;
}

export const openApi = (app: NestFastifyApplication) => SwaggerModule.createDocument(app, new DocumentBuilder()
  .setTitle('Mehfil Live API').setVersion('0.3.0').addBearerAuth()
  .setDescription('Live room updates: WebSocket at /v1/live, first message {"token", "roomId"}. Without a roomId the connection carries your own events: private chat, family chat, friends, games. App routes use a bearer access token. Admin routes use the session cookie and, for changes, the header `x-mehfil-admin: 1`. Errors: `{"error": {"code", "message", "requestId"}}`.').build());
