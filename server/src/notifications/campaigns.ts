import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { audit } from '../admin/audit.js';
import { Admin, Perm, type AdminCtx } from '../common/access.js';
import { Db } from '../common/db.js';
import { bad, conflict, notFound } from '../common/errors.js';
import { once } from '../ledger/ledger.js';
import { audience, audienceSql } from './audience.js';
import { PushSender } from './push.js';

const uuid = z.uuid();
const text = (max: number) => z.string().trim().max(max);
const create = z.object({
  kind: z.enum(['announcement', 'individual', 'promotion', 'recharge', 'event', 'maintenance', 'system']),
  title: text(100).min(3), body: text(1000).min(3),
  /** Shown to people who use the app in Urdu. Empty: they see the English text. */
  titleUr: text(100).default(''), bodyUr: text(1000).default(''),
  audience,
  /** Leave out to send now. */
  scheduledAt: z.iso.datetime({ offset: true }).optional(),
  requestId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
}).refine((b) => b.kind !== 'individual' || b.audience.publicIds, 'an individual notification needs at least one user ID');
const preview = z.object({ audience });
const list = z.object({ page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) });
const cancelBody = z.object({ reason: z.string().trim().min(5).max(500) });

@ApiTags('Admin: notifications')
@Controller('v1/admin/notifications')
export class CampaignsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(PushSender) private readonly push: PushSender) {}

  @Get() @Perm('notifications.send')
  async list(@Query({ schema: list }) q: z.output<typeof list>) {
    const [campaigns, total] = await Promise.all([
      this.db.query(
        `SELECT c.id, c.kind, c.title, c.body, c.title_ur AS "titleUr", c.body_ur AS "bodyUr", c.audience, c.status, c.scheduled_at AS "scheduledAt", c.finished_at AS "finishedAt",
           c.recipients, (SELECT count(*)::int FROM notifications n WHERE n.campaign_id = c.id AND n.read_at IS NOT NULL) AS "readBy", a.name AS "createdBy", c.created_at AS "createdAt"
         FROM notification_campaigns c JOIN admin_accounts a ON a.id = c.created_by ORDER BY c.created_at DESC, c.id LIMIT $1 OFFSET $2`, [q.limit, (q.page - 1) * q.limit]),
      this.db.one('SELECT count(*)::int AS n FROM notification_campaigns'),
    ]);
    return { pushEnabled: this.push.enabled, total: total!.n as number, page: q.page, campaigns };
  }

  /** How many people an audience holds right now. */
  @Post('preview') @Perm('notifications.send') @HttpCode(200)
  async preview(@Body({ schema: preview }) b: z.output<typeof preview>) {
    const args: unknown[] = [], where = audienceSql(b.audience, args);
    const r = await this.db.one(
      `SELECT count(*)::int AS people, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM push_devices d JOIN sessions s ON s.id = d.session_id WHERE d.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > now()))::int AS "withPush"
       FROM users u JOIN profiles p ON p.user_id = u.id WHERE ${where}`, args);
    return { people: r!.people as number, withPush: r!.withPush as number, unknownIds: await this.unknown(b.audience.publicIds) };
  }
  private async unknown(ids?: number[]) {
    if (!ids) return [];
    const found = new Set((await this.db.query(`SELECT public_id FROM users WHERE public_id = ANY($1::bigint[]) AND status <> 'deleted'`, [ids])).map((r) => r.public_id));
    return ids.filter((i) => !found.has(i));
  }

  @Post() @Perm('notifications.send', { confirm: true })
  async create(@Admin() a: AdminCtx, @Body({ schema: create }) b: z.output<typeof create>) {
    if (b.scheduledAt && Date.parse(b.scheduledAt) < Date.now() - 60_000) throw bad('time_past', 'Choose a time in the future.');
    const unknown = await this.unknown(b.audience.publicIds);
    if (unknown.length) throw bad('unknown_user', `No user has this ID: ${unknown.slice(0, 5).join(', ')}.`);
    return this.db.tx((tx) => once(tx, `admin:${a.id}`, b.requestId, 'campaign', async () => {
      const c = (await tx.one(
        `INSERT INTO notification_campaigns (kind, title, body, title_ur, body_ur, audience, scheduled_at, created_by) VALUES ($1,$2,$3,$4,$5,$6,coalesce($7, now()),$8) RETURNING id`,
        [b.kind, b.title, b.body, b.titleUr, b.bodyUr, b.audience, b.scheduledAt ?? null, a.id]))!;
      await audit(tx, a, 'notification.create', { type: 'campaign', id: c.id }, { kind: b.kind, title: b.title, audience: b.audience, scheduledAt: b.scheduledAt ?? null });
      return { id: c.id as string };
    }));
  }

  /** Stops a campaign that waits or is being sent. Messages already delivered stay. */
  @Post(':id/cancel') @Perm('notifications.send') @HttpCode(204)
  async cancel(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: cancelBody }) b: z.output<typeof cancelBody>) {
    await this.db.tx(async (tx) => {
      const c = await tx.one('SELECT status, recipients FROM notification_campaigns WHERE id = $1 FOR UPDATE', [id]);
      if (!c) throw notFound('Notification');
      if (!['scheduled', 'sending'].includes(c.status)) throw conflict('already_finished', `This notification is already ${c.status}.`);
      await tx.query(`UPDATE notification_campaigns SET status = 'cancelled', finished_at = now() WHERE id = $1`, [id]);
      await audit(tx, a, 'notification.cancel', { type: 'campaign', id }, { alreadyDelivered: c.recipients }, b.reason);
    });
  }
}
