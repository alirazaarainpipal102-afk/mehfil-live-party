var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ClientInfo, Me, Public, UserOnly } from '../common/access.js';
import { Db, isDuplicate } from '../common/db.js';
import { conflict, notFound } from '../common/errors.js';
import { Wallets } from '../ledger/wallets.js';
import { AuthService } from './auth.service.js';
const device = { deviceId: z.string().min(8).max(100), deviceName: z.string().max(100).default('') };
const phone = z.string().regex(/^\+[1-9]\d{8,14}$/, 'use the international form, such as +923001234567');
const otpRequest = z.object({ phone });
const otpVerify = z.object({ phone, code: z.string().regex(/^\d{6}$/), ...device });
const googleBody = z.object({ idToken: z.string().min(20).max(5000), ...device });
const refreshBody = z.object({ refreshToken: z.string().min(20).max(200) });
let AuthController = class AuthController {
    auth;
    constructor(auth) {
        this.auth = auth;
    }
    /** Which sign-in methods this server has set up. */
    methods() { return this.auth.methods(); }
    request(b, c) { return this.auth.requestCode(b.phone, c); }
    verify(b, c) { return this.auth.verifyCode(b.phone, b.code, b, c); }
    google(b, c) { return this.auth.google(b.idToken, b, c); }
    refresh(b, c) { return this.auth.refresh(b.refreshToken, c); }
    logout(me) { return this.auth.signOut(me.id, me.sessionId); }
};
__decorate([
    Get('methods'),
    Public()
], AuthController.prototype, "methods", null);
__decorate([
    Post('otp/request'),
    Public(),
    HttpCode(200),
    __param(0, Body({ schema: otpRequest })),
    __param(1, ClientInfo())
], AuthController.prototype, "request", null);
__decorate([
    Post('otp/verify'),
    Public(),
    HttpCode(200),
    __param(0, Body({ schema: otpVerify })),
    __param(1, ClientInfo())
], AuthController.prototype, "verify", null);
__decorate([
    Post('google'),
    Public(),
    HttpCode(200),
    __param(0, Body({ schema: googleBody })),
    __param(1, ClientInfo())
], AuthController.prototype, "google", null);
__decorate([
    Post('refresh'),
    Public(),
    HttpCode(200),
    __param(0, Body({ schema: refreshBody })),
    __param(1, ClientInfo())
], AuthController.prototype, "refresh", null);
__decorate([
    Post('logout'),
    UserOnly(),
    ApiBearerAuth(),
    HttpCode(204),
    __param(0, Me())
], AuthController.prototype, "logout", null);
AuthController = __decorate([
    ApiTags('Sign-in'),
    Controller('v1/auth'),
    __param(0, Inject(AuthService))
], AuthController);
export { AuthController };
const profilePatch = z.object({
    username: z.string().toLowerCase().regex(/^[a-z0-9_.]{3,24}$/).refine((v) => !/^(deleted_|admin|mehfil|support|official)/.test(v), 'this name is reserved'),
    displayName: z.string().trim().min(1).max(40),
    bio: z.string().trim().max(300),
    country: z.string().regex(/^[A-Z]{2}$/).nullable(),
    gender: z.enum(['male', 'female', 'other']).nullable(),
    birthDate: z.iso.date().refine((d) => new Date(d) < new Date() && d > '1900-01-01', 'not a valid birth date').nullable(),
    language: z.enum(['en', 'ur']),
}).partial().strict();
const ledgerQuery = z.object({ before: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(100).default(30), unit: z.enum(['coin', 'earning']).optional() });
const uuid = z.uuid();
let MeController = class MeController {
    db;
    auth;
    wallets;
    constructor(db, auth, wallets) {
        this.db = db;
        this.auth = auth;
        this.wallets = wallets;
    }
    me(me) {
        return this.db.one(`SELECT u.id, u.public_id AS "publicId", u.username, u.phone, u.verified_at IS NOT NULL AS verified, u.created_at AS "createdAt",
         p.display_name AS "displayName", p.bio, p.photo_url AS "photoUrl", p.country, p.gender, p.birth_date AS "birthDate", p.language, p.level, p.experience
       FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`, [me.id]);
    }
    async update(me, b) {
        const columns = { displayName: 'display_name', bio: 'bio', country: 'country', gender: 'gender', birthDate: 'birth_date', language: 'language' };
        const set = Object.entries(columns).filter(([k]) => k in b);
        try {
            await this.db.tx(async (tx) => {
                if (b.username)
                    await tx.query('UPDATE users SET username = $2 WHERE id = $1', [me.id, b.username]);
                if (set.length)
                    await tx.query(`UPDATE profiles SET ${set.map(([, c], i) => `${c} = $${i + 2}`).join(', ')} WHERE user_id = $1`, [me.id, ...set.map(([k]) => b[k])]);
            });
        }
        catch (e) {
            if (isDuplicate(e, 'users_username_key'))
                throw conflict('username_taken', 'That username is taken.');
            throw e;
        }
        return this.me(me);
    }
    remove(me) { return this.auth.deleteAccount(me.id); }
    sessions(me) {
        return this.db.query(`SELECT id, device_name AS "deviceName", host(ip) AS ip, created_at AS "createdAt", last_used_at AS "lastUsedAt", id = $2 AS current
       FROM sessions WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY last_used_at DESC`, [me.id, me.sessionId]);
    }
    async endSession(me, id) {
        const s = await this.db.one('SELECT 1 FROM sessions WHERE id = $1 AND user_id = $2', [id, me.id]);
        if (!s)
            throw notFound('Session');
        await this.auth.signOut(me.id, id);
    }
    wallet(me) { return this.wallets.balances(me.id); }
    ledger(me, q) { return this.wallets.history(me.id, q); }
};
__decorate([
    Get(),
    UserOnly(),
    __param(0, Me())
], MeController.prototype, "me", null);
__decorate([
    Patch(),
    UserOnly(),
    __param(0, Me()),
    __param(1, Body({ schema: profilePatch }))
], MeController.prototype, "update", null);
__decorate([
    Delete(),
    UserOnly(),
    HttpCode(204),
    __param(0, Me())
], MeController.prototype, "remove", null);
__decorate([
    Get('sessions'),
    UserOnly(),
    __param(0, Me())
], MeController.prototype, "sessions", null);
__decorate([
    Delete('sessions/:id'),
    UserOnly(),
    HttpCode(204),
    __param(0, Me()),
    __param(1, Param('id', { schema: uuid }))
], MeController.prototype, "endSession", null);
__decorate([
    Get('wallet'),
    UserOnly(),
    __param(0, Me())
], MeController.prototype, "wallet", null);
__decorate([
    Get('ledger'),
    UserOnly(),
    __param(0, Me()),
    __param(1, Query({ schema: ledgerQuery }))
], MeController.prototype, "ledger", null);
MeController = __decorate([
    ApiTags('My account'),
    ApiBearerAuth(),
    Controller('v1/me'),
    __param(0, Inject(Db)),
    __param(1, Inject(AuthService)),
    __param(2, Inject(Wallets))
], MeController);
export { MeController };
