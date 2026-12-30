import { Body, Controller, Delete, Get, HttpCode, Inject, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { Db } from '../common/db.js';

const page = z.object({ before: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(100).default(30) });
const readBody = z.object({ upTo: z.number().int().positive() });
const pushBody = z.object({ id: z.string().min(10).max(4096), idType: z.enum(['fid', 'token']), platform: z.enum(['android', 'ios']) });

@ApiTags('Notifications') @ApiBearerAuth()
@Controller('v1/me')
export class InboxController {
  constructor(@Inject(Db) private readonly db: Db) {}

  @Get('notifications') @UserOnly()
  async list(@Me() me: UserCtx, @Query({ schema: page }) q: z.output<typeof page>) {
    const [items, unread] = await Promise.all([
      this.db.query(
        `SELECT id, kind, title, body, data, read_at IS NOT NULL AS read, created_at AS "createdAt" FROM notifications
         WHERE user_id = $1 AND ($2::bigint IS NULL OR id < $2) ORDER BY id DESC LIMIT $3`, [me.id, q.before ?? null, q.limit]),
      this.db.one('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [me.id]),
    ]);
    return { unread: unread!.n as number, items };
  }
  /** Marks this notification and all older ones as read. */
  @Post('notifications/read') @UserOnly() @HttpCode(204)
  async read(@Me() me: UserCtx, @Body({ schema: readBody }) b: z.output<typeof readBody>) {
    await this.db.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND id <= $2 AND read_at IS NULL', [me.id, b.upTo]);
  }

  /** Registers this phone for push: the Firebase installation ID, or the older registration token. Send it again at each start. */
  @Put('push-device') @UserOnly() @HttpCode(204)
  async register(@Me() me: UserCtx, @Body({ schema: pushBody }) b: z.output<typeof pushBody>) {
    await this.db.tx(async (tx) => {
      await tx.query('DELETE FROM push_devices WHERE session_id = $1 AND token <> $2', [me.sessionId, b.id]);
      await tx.query(
        `INSERT INTO push_devices (token, user_id, platform, id_type, session_id) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (token) DO UPDATE SET user_id = $2, platform = $3, id_type = $4, session_id = $5, updated_at = now()`, [b.id, me.id, b.platform, b.idType, me.sessionId]);
    });
  }
  @Delete('push-device') @UserOnly() @HttpCode(204)
  async unregister(@Me() me: UserCtx) { await this.db.query('DELETE FROM push_devices WHERE session_id = $1', [me.sessionId]); }
}
