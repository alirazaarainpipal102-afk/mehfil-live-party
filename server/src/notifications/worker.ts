import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Db } from '../common/db.js';
import { audience, audienceSql } from './audience.js';
import { PushSender, type PushMessage } from './push.js';

const BATCH = 1000, PUSH_BATCH = 100, PUSH_ATTEMPTS = 3, EVERY_MS = 5000;

/** Delivers campaigns and pushes. Safe to run on several servers: rows are claimed with SKIP LOCKED. */
@Injectable()
export class NotificationWorker implements OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private stopped = false;
  constructor(@Inject(Db) private readonly db: Db, @Inject(PushSender) private readonly push: PushSender) {}

  start() {
    const next = () => {
      if (this.stopped) return;
      this.running = this.tick().catch((e: Error) => console.error('notification worker', e.message));
      void this.running.then(() => { if (!this.stopped) this.timer = setTimeout(next, EVERY_MS); });
    };
    next();
  }
  async onModuleDestroy() { this.stopped = true; clearTimeout(this.timer); await this.running; }

  async tick() {
    while (!this.stopped && await this.campaignBatch());
    while (!this.stopped && this.push.enabled && await this.pushBatch());
    await this.db.query(`DELETE FROM attachments WHERE support_message_id IS NULL AND report_id IS NULL AND message_id IS NULL AND created_at < now() - interval '1 day'`);
    await this.db.query(`UPDATE support_tickets SET status = 'closed' WHERE status = 'resolved' AND resolved_at < now() - interval '7 days'`);
  }

  /** One batch and its place in the list are saved together, so a crash neither skips nor repeats anybody. */
  private campaignBatch() {
    return this.db.tx(async (tx) => {
      const c = await tx.one(
        `SELECT * FROM notification_campaigns WHERE status = 'sending' OR (status = 'scheduled' AND scheduled_at <= now())
         ORDER BY scheduled_at LIMIT 1 FOR UPDATE SKIP LOCKED`);
      if (!c) return false;
      const args: unknown[] = [c.id, c.kind, c.title, c.body, c.title_ur || c.title, c.body_ur || c.body, c.last_user_id];
      const rows = await tx.query(
        `INSERT INTO notifications (user_id, campaign_id, kind, title, body)
         SELECT u.id, $1, $2, CASE p.language WHEN 'ur' THEN $5 ELSE $3 END, CASE p.language WHEN 'ur' THEN $6 ELSE $4 END
         FROM users u JOIN profiles p ON p.user_id = u.id
         WHERE ($7::uuid IS NULL OR u.id > $7) AND ${audienceSql(audience.parse(c.audience), args)} ORDER BY u.id LIMIT ${BATCH}
         RETURNING user_id`, args);
      const last = rows.map((r) => r.user_id as string).sort().at(-1) ?? c.last_user_id, done = rows.length < BATCH;
      await tx.query(
        `UPDATE notification_campaigns SET status = $2, last_user_id = $3, recipients = recipients + $4, finished_at = CASE WHEN $2 = 'sent' THEN now() END WHERE id = $1`,
        [c.id, done ? 'sent' : 'sending', last, rows.length]);
      return true;
    });
  }

  /** Marked before sending: after a crash a push may be missing, but the message is still in the app's inbox. */
  private async pushBatch() {
    const rows = await this.db.query(
      `UPDATE notifications n SET push_at = NULL, push_attempts = push_attempts + 1
       WHERE n.id IN (SELECT id FROM notifications WHERE push_at <= now() AND read_at IS NULL AND created_at > now() - interval '1 hour'
         ORDER BY push_at LIMIT ${PUSH_BATCH} FOR UPDATE SKIP LOCKED)
       RETURNING n.id, n.title, n.body, n.kind, n.data, n.push_attempts,
         (SELECT coalesce(json_agg(json_build_object('id', d.token, 'idType', d.id_type)), '[]') FROM push_devices d JOIN sessions s ON s.id = d.session_id
          WHERE d.user_id = n.user_id AND s.revoked_at IS NULL AND s.expires_at > now()) AS devices`);
    const again: number[] = [], gone: string[] = [];
    await Promise.all(rows.map(async (n) => {
      const results = await Promise.all(n.devices.map(async (d: { id: string; idType: 'fid' | 'token' }) => {
        const r = await this.push.send(d, n as unknown as PushMessage);
        if (r === 'gone') gone.push(d.id);
        return r;
      }));
      if (results.includes('retry') && n.push_attempts < PUSH_ATTEMPTS) again.push(n.id);
    }));
    if (gone.length) await this.db.query('DELETE FROM push_devices WHERE token = ANY($1)', [gone]);
    if (again.length) await this.db.query('UPDATE notifications SET push_at = now() + make_interval(mins => push_attempts) WHERE id = ANY($1)', [again]);
    return rows.length === PUSH_BATCH;
  }
}
