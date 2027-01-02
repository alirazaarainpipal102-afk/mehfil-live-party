import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { audit } from '../admin/audit.js';
import { Admin, Perm, type AdminCtx } from '../common/access.js';
import { Db } from '../common/db.js';
import { conflict, notFound } from '../common/errors.js';
import { text } from '../common/text.js';
import { once } from '../ledger/ledger.js';
import { Live } from '../rooms/live.js';
import { BANNER } from './global-banner.js';

const create = z.object({
  body: text(3, 140), /** Shown to people who use the app in Urdu. Empty: they see the English text. */ bodyUr: text(0, 140).default(''),
  eventId: z.uuid().nullable().default(null),
  /** People who open the app within this time still see it. */
  minutes: z.number().int().min(1).max(1440).default(10), requestId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
}).strict();

/** One line across the top of the app, for everybody who has it open, in a room or not. A new banner takes the place of the last one. */
@ApiTags('Admin: global banner')
@Controller('v1/admin/global-banners')
export class GlobalBannersController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Live) private readonly live: Live) {}

  @Get() @Perm('notifications.send')
  async list() {
    return { banners: await this.db.query(
      `SELECT ${BANNER}, e.title AS event, a.name AS "createdBy", b.created_at AS "createdAt", b.ended_at AS "endedAt",
         b.ended_at IS NULL AND b.until_at > now() AS showing
       FROM global_banners b JOIN admin_accounts a ON a.id = b.created_by LEFT JOIN events e ON e.id = b.event_id ORDER BY b.created_at DESC, b.id LIMIT 20`),
      events: await this.db.query(`SELECT id, title FROM events WHERE status = 'published' AND ends_at > now() ORDER BY starts_at, id LIMIT 100`) };
  }

  @Post() @Perm('notifications.send', { confirm: true })
  async create(@Admin() a: AdminCtx, @Body({ schema: create }) b: z.output<typeof create>) {
    const { id } = await this.db.tx((tx) => once(tx, `admin:${a.id}`, b.requestId, 'global_banner', async () => {
      if (b.eventId && !await tx.one(`SELECT 1 FROM events WHERE id = $1 AND status = 'published'`, [b.eventId])) throw notFound('Event');
      await tx.query('UPDATE global_banners SET ended_at = now(), ended_by = $1 WHERE ended_at IS NULL AND until_at > now()', [a.id]);
      const x = (await tx.one(`INSERT INTO global_banners (body, body_ur, event_id, created_by, until_at) VALUES ($1,$2,$3,$4, now() + make_interval(mins => $5)) RETURNING id`, [b.body, b.bodyUr, b.eventId, a.id, b.minutes]))!;
      await audit(tx, a, 'global_banner.sent', { type: 'global_banner', id: x.id }, { body: b.body, bodyUr: b.bodyUr, eventId: b.eventId, minutes: b.minutes });
      return { id: x.id as string };
    }));
    // A repeated request is told again: phones show each banner once.
    const banner = await this.db.one(`SELECT ${BANNER} FROM global_banners b WHERE b.id = $1 AND b.ended_at IS NULL AND b.until_at > now()`, [id]);
    if (banner) await this.live.publish([{ everybody: true, event: { type: 'global_banner', banner } }]);
    return { id };
  }

  /** Takes it off every screen now. */
  @Post(':id/end') @Perm('notifications.send') @HttpCode(204)
  async end(@Admin() a: AdminCtx, @Param('id', { schema: z.uuid() }) id: string) {
    await this.db.tx(async (tx) => {
      const b = await tx.one('SELECT ended_at FROM global_banners WHERE id = $1 FOR UPDATE', [id]);
      if (!b) throw notFound('Banner');
      if (b.ended_at) throw conflict('already_ended', 'This banner was already taken down.');
      await tx.query('UPDATE global_banners SET ended_at = now(), ended_by = $2 WHERE id = $1', [id, a.id]);
      await audit(tx, a, 'global_banner.ended', { type: 'global_banner', id });
    });
    await this.live.publish([{ everybody: true, event: { type: 'global_banner_end', id } }]);
  }
}
