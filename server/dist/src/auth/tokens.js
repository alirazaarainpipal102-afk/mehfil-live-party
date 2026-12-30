var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Inject, Injectable } from '@nestjs/common';
import { SignJWT, jwtVerify, createRemoteJWKSet } from 'jose';
import { CONFIG } from '../common/config.js';
import { AppError, unauthenticated } from '../common/errors.js';
export const ACCESS_SECONDS = 900;
let Tokens = class Tokens {
    key;
    constructor(config) { this.key = new TextEncoder().encode(config.JWT_SECRET); }
    issue(userId, sessionId) {
        return new SignJWT({ sid: sessionId }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId)
            .setIssuer('mehfil').setAudience('app').setIssuedAt().setExpirationTime(`${ACCESS_SECONDS}s`).sign(this.key);
    }
    async verify(jwt) {
        try {
            const { payload } = await jwtVerify(jwt, this.key, { issuer: 'mehfil', audience: 'app', algorithms: ['HS256'] });
            return { userId: payload.sub, sessionId: payload.sid };
        }
        catch {
            throw unauthenticated('Your session has expired.');
        }
    }
};
Tokens = __decorate([
    Injectable(),
    __param(0, Inject(CONFIG))
], Tokens);
export { Tokens };
/** Checks Google ID tokens against Google's published keys. */
let GoogleVerifier = class GoogleVerifier {
    audience;
    keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
    constructor(config) { this.audience = config.GOOGLE_CLIENT_IDS.split(',').map((s) => s.trim()).filter(Boolean); }
    get enabled() { return this.audience.length > 0; }
    async verify(idToken) {
        if (!this.enabled)
            throw new AppError(503, 'not_configured', 'Google sign-in is not set up yet.');
        try {
            const { payload } = await jwtVerify(idToken, this.keys, { issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: this.audience, algorithms: ['RS256'] });
            return { subject: payload.sub, email: payload.email_verified === true ? String(payload.email) : null, name: typeof payload.name === 'string' ? payload.name : '' };
        }
        catch {
            throw unauthenticated('Google sign-in could not be verified.');
        }
    }
};
GoogleVerifier = __decorate([
    Injectable(),
    __param(0, Inject(CONFIG))
], GoogleVerifier);
export { GoogleVerifier };
export class SmsSender {
}
let ConfiguredSms = class ConfiguredSms extends SmsSender {
    config;
    constructor(config) {
        super();
        this.config = config;
    }
    get enabled() { return this.config.SMS_PROVIDER !== 'none'; }
    async sendCode(phone, code) {
        if (!this.enabled)
            throw new AppError(503, 'not_configured', 'Phone sign-in is not set up yet.');
        // Development only; config.ts refuses this provider in production.
        console.log(`[development] sign-in code for ${phone}: ${code}`);
    }
};
ConfiguredSms = __decorate([
    Injectable(),
    __param(0, Inject(CONFIG))
], ConfiguredSms);
export { ConfiguredSms };
