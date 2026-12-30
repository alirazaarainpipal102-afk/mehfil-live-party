var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var AppModule_1;
import 'reflect-metadata';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import { Controller, Get, Inject, Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_GUARD, NestFactory, Reflector } from '@nestjs/core';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { AccessGuard, Public } from './common/access.js';
import { CONFIG } from './common/config.js';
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
let HealthController = class HealthController {
    db;
    limiter;
    constructor(db, limiter) {
        this.db = db;
        this.limiter = limiter;
    }
    async health() {
        await Promise.all([this.db.one('SELECT 1'), this.limiter.redis.ping()]);
        return { ok: true };
    }
};
__decorate([
    Get(),
    Public()
], HealthController.prototype, "health", null);
HealthController = __decorate([
    Controller('health'),
    __param(0, Inject(Db)),
    __param(1, Inject(Limiter))
], HealthController);
let AppModule = AppModule_1 = class AppModule {
    static with(config, o = {}) {
        return {
            module: AppModule_1,
            controllers: [HealthController, AuthController, MeController, AdminAuthController, AdminsController, AdminUsersController, DashboardController, FinanceController],
            providers: [
                { provide: CONFIG, useValue: config },
                Reflector, Db, Limiter, Tokens, Wallets, AuthService, AdminAuthService,
                o.google ? { provide: GoogleVerifier, useValue: o.google } : GoogleVerifier,
                o.sms ? { provide: SmsSender, useValue: o.sms } : { provide: SmsSender, useClass: ConfiguredSms },
                { provide: APP_GUARD, useClass: AccessGuard },
            ],
        };
    }
};
AppModule = AppModule_1 = __decorate([
    Module({})
], AppModule);
export { AppModule };
export async function createApp(config, o = {}) {
    const adapter = new FastifyAdapter({ trustProxy: (_address, hop) => hop < config.TRUST_PROXY_HOPS, bodyLimit: 256 * 1024, genReqId: () => randomUUID() });
    const app = await NestFactory.create(AppModule.with(config, o), adapter, { logger: config.NODE_ENV === 'test' ? ['error'] : ['error', 'warn', 'log'] });
    await app.register(cookie);
    await app.register(helmet);
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    app.useGlobalFilters(new ErrorFilter());
    app.enableShutdownHooks();
    return app;
}
export const openApi = (app) => SwaggerModule.createDocument(app, new DocumentBuilder()
    .setTitle('Mehfil Live API').setVersion('0.2.0').addBearerAuth()
    .setDescription('App routes use a bearer access token. Admin routes use the session cookie and, for changes, the header `x-mehfil-admin: 1`. Errors: `{"error": {"code", "message", "requestId"}}`.').build());
