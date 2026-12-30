import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { CONFIG, type Config } from './config.js';
import { AppError } from './errors.js';

@Injectable()
export class Limiter implements OnModuleDestroy {
  readonly redis: Redis;
  constructor(@Inject(CONFIG) config: Config) {
    this.redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: true });
    this.redis.on('error', (e: Error) => console.error('redis', e.message));
  }
  /** Fixed window. If Redis is down this throws, so sign-in limits can never be skipped. */
  async hit(key: string, limit: number, windowSec: number) {
    const n = (await this.redis.eval(
      "local n = redis.call('INCR', KEYS[1]) if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return n", 1, `rl:${key}`, windowSec)) as number;
    if (n > limit) throw new AppError(429, 'too_many_requests', 'Too many attempts. Please wait and try again.');
  }
  async onModuleDestroy() { this.redis.disconnect(); }
}
