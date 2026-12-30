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
import { Redis } from 'ioredis';
import { CONFIG } from './config.js';
import { AppError } from './errors.js';
let Limiter = class Limiter {
    redis;
    constructor(config) {
        this.redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2 });
        this.redis.on('error', (e) => console.error('redis', e.message));
    }
    /** Fixed window. If Redis is down this throws, so sign-in limits can never be skipped. */
    async hit(key, limit, windowSec) {
        const n = (await this.redis.eval("local n = redis.call('INCR', KEYS[1]) if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return n", 1, `rl:${key}`, windowSec));
        if (n > limit)
            throw new AppError(429, 'too_many_requests', 'Too many attempts. Please wait and try again.');
    }
    async onModuleDestroy() { this.redis.disconnect(); }
};
Limiter = __decorate([
    Injectable(),
    __param(0, Inject(CONFIG))
], Limiter);
export { Limiter };
