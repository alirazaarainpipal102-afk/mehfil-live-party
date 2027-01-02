import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { audit } from '../admin/audit.js';
import { Admin, Me, Perm, UserOnly, type AdminCtx, type UserCtx } from '../common/access.js';
import { Db, type Sql } from '../common/db.js';
import { notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { lines, text } from '../common/text.js';
import { notifyOnce } from '../notifications/notify.js';
import { PERSON } from '../rooms/snapshot.js';
import { mayWrite } from './messages.js';
import { mayContact, nameOf } from './people.js';
import { mustOwn } from './pictures.js';

const number = { schema: z.coerce.number().int().positive() };
const post = z.object({
  body: lines(0, 1000).default(''),
  /** The id of a picture sent to /v1/me/pictures. */
  pictureId: z.uuid().optional(),
  /** New for each moment, the same when it is sent again. */
  requestId: z.uuid(),
}).strict().refine((b) => b.body || b.pictureId, 'the moment is empty');
const comment = z.object({ body: text(1, 300) }).strict();
const feed = z.object({ from: z.enum(['everybody', 'following']).default('everybody'), userId: z.uuid().optional(), before: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(50).default(20) });
const older = z.object({ before: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) });
const removal = z.object({ reason: z.string().trim().min(5).max(500) });

/** SQL: nothing from people who blocked me ($1), whom I blocked, or who are gone or banned. */
const VISIBLE = `u.status NOT IN ('deleted', 'banned') AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id = $1 AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = $1))`;
const FROM = 'users u ON u.id = m.user_id JOIN profiles p ON p.user_id = u.id';
const MOMENT = `m.id, m.body, CASE WHEN m.picture_id IS NULL THEN '' ELSE '/v1/pictures/' || m.picture_id END AS "pictureUrl", m.created_at AS "createdAt", ${PERSON} AS person,
  (SELECT count(*)::int FROM moment_likes l WHERE l.moment_id = m.id) AS likes, (SELECT count(*)::int FROM moment_comments c WHERE c.moment_id = m.id AND c.removed_at IS NULL) AS comments,
  EXISTS (SELECT 1 FROM moment_likes l WHERE l.moment_id = m.id AND l.user_id = $1) AS "iLike"`;

@ApiTags('Moments') @ApiBearerAuth()
@Controller('v1/moments')
export class MomentsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Limiter) private readonly limiter: Limiter) {}

  private async one(sql: Sql, me: string, id: number) {
    const m = await sql.one(`SELECT ${MOMENT} FROM moments m JOIN ${FROM} WHERE m.id = $2 AND m.removed_at IS NULL AND ${VISIBLE}`, [me, id]);
    if (!m) throw notFound('Moment');
    return m;
  }

  /** The newest first: of everybody, of people I follow (and mine), or of one person. */
  @Get() @UserOnly()
  list(@Me() me: UserCtx, @Query({ schema: feed }) q: z.output<typeof feed>) {
    return this.db.query(
      `SELECT ${MOMENT} FROM moments m JOIN ${FROM} WHERE m.removed_at IS NULL AND ${VISIBLE} AND ($2::uuid IS NULL OR m.user_id = $2) AND ($3::bigint IS NULL OR m.id < $3)
         AND ($4 = 'everybody' OR m.user_id = $1 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.followed_id = m.user_id)) ORDER BY m.id DESC LIMIT $5`,
      [me.id, q.userId ?? null, q.before ?? null, q.from, q.limit]);
  }
  @Post() @UserOnly()
  async create(@Me() me: UserCtx, @Body({ schema: post }) b: z.output<typeof post>) {
    await this.limiter.hit(`moment:${me.id}`, 10, 3600);
    return this.db.tx(async (tx) => {
      await mayWrite(tx, me.id, b.body);
      await mustOwn(tx, me.id, b.pictureId && `/v1/pictures/${b.pictureId}`);
      const row = await tx.one('INSERT INTO moments (user_id, body, picture_id, request_id) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id, request_id) DO NOTHING RETURNING id', [me.id, b.body, b.pictureId ?? null, b.requestId])
        ?? await tx.one('SELECT id FROM moments WHERE user_id = $1 AND request_id = $2', [me.id, b.requestId]);
      return this.one(tx, me.id, row!.id);
    });
  }
  @Get(':id') @UserOnly()
  get(@Me() me: UserCtx, @Param('id', number) id: number) { return this.one(this.db, me.id, id); }
  @Delete(':id') @UserOnly() @HttpCode(204)
  async remove(@Me() me: UserCtx, @Param('id', number) id: number) {
    if (!(await this.db.one('UPDATE moments SET removed_at = now() WHERE id = $1 AND user_id = $2 AND removed_at IS NULL RETURNING 1', [id, me.id]))) throw notFound('Moment');
  }

  @Put(':id/like') @UserOnly() @HttpCode(204)
  async like(@Me() me: UserCtx, @Param('id', number) id: number) {
    await this.limiter.hit(`moment-like:${me.id}`, 120, 60);
    await this.db.tx(async (tx) => {
      const m = await this.one(tx, me.id, id);
      if (!(await tx.one('INSERT INTO moment_likes (moment_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1', [id, me.id])) || m.person.id === me.id) return;
      const name = await nameOf(tx, me.id);
      await notifyOnce(tx, m.person.id, 'moment_like', { en: { title: name, body: 'liked your moment.' }, ur: { title: name, body: 'نے آپ کا لمحہ پسند کیا۔' } }, { momentId: `${id}`, userId: me.id });
    });
  }
  @Delete(':id/like') @UserOnly() @HttpCode(204)
  async unlike(@Me() me: UserCtx, @Param('id', number) id: number) { await this.db.query('DELETE FROM moment_likes WHERE moment_id = $1 AND user_id = $2', [id, me.id]); }

  /** The newest first. */
  @Get(':id/comments') @UserOnly()
  async comments(@Me() me: UserCtx, @Param('id', number) id: number, @Query({ schema: older }) q: z.output<typeof older>) {
    await this.one(this.db, me.id, id);
    return this.db.query(
      `SELECT m.id, m.body, m.created_at AS "createdAt", ${PERSON} AS person FROM moment_comments m JOIN ${FROM} WHERE m.moment_id = $2 AND m.removed_at IS NULL AND ${VISIBLE} AND ($3::bigint IS NULL OR m.id < $3)
       ORDER BY m.id DESC LIMIT $4`, [me.id, id, q.before ?? null, q.limit]);
  }
  @Post(':id/comments') @UserOnly()
  async say(@Me() me: UserCtx, @Param('id', number) id: number, @Body({ schema: comment }) b: z.output<typeof comment>) {
    await this.limiter.hit(`moment-comment:${me.id}`, 20, 60);
    return this.db.tx(async (tx) => {
      const m = await this.one(tx, me.id, id), other = m.person.id as string;
      await mayWrite(tx, me.id, b.body);
      if (other !== me.id) {
        await mayContact(tx, me.id, other);
        const name = await nameOf(tx, me.id);
        await notifyOnce(tx, other, 'moment_comment', { en: { title: name, body: 'commented on your moment.' }, ur: { title: name, body: 'نے آپ کے لمحے پر تبصرہ کیا۔' } }, { momentId: `${id}`, userId: me.id });
      }
      const c = (await tx.one('INSERT INTO moment_comments (moment_id, user_id, body) VALUES ($1,$2,$3) RETURNING id', [id, me.id, b.body]))!;
      return (await tx.one(`SELECT m.id, m.body, m.created_at AS "createdAt", ${PERSON} AS person FROM moment_comments m JOIN ${FROM} WHERE m.id = $1`, [c.id]))!;
    });
  }
  /** The writer, or the person whose moment it is. */
  @Delete(':id/comments/:comment') @UserOnly() @HttpCode(204)
  async unsay(@Me() me: UserCtx, @Param('id', number) id: number, @Param('comment', number) comment: number) {
    const gone = await this.db.one('UPDATE moment_comments c SET removed_at = now() FROM moments m WHERE c.id = $2 AND c.moment_id = $1 AND m.id = c.moment_id AND c.removed_at IS NULL AND $3 IN (c.user_id, m.user_id) RETURNING 1', [id, comment, me.id]);
    if (!gone) throw notFound('Comment');
  }
}

@ApiTags('Admin: moments')
@Controller('v1/admin')
export class AdminMomentsController {
  constructor(@Inject(Db) private readonly db: Db) {}
  private remove(a: AdminCtx, what: 'moment' | 'comment', id: number, reason: string) {
    return this.db.tx(async (tx) => {
      const row = await tx.one(`UPDATE ${what === 'moment' ? 'moments' : 'moment_comments'} SET removed_at = now(), removed_by = $2 WHERE id = $1 AND removed_at IS NULL RETURNING user_id`, [id, a.id]);
      if (!row) throw notFound(what === 'moment' ? 'Moment' : 'Comment');
      await audit(tx, a, `${what}.remove`, { type: what, id: `${id}` }, { userId: row.user_id }, reason);
    });
  }
  /** Takes down a moment that breaks the rules. */
  @Post('moments/:id/remove') @Perm('reports.review') @HttpCode(204)
  moment(@Admin() a: AdminCtx, @Param('id', number) id: number, @Body({ schema: removal }) b: z.output<typeof removal>) { return this.remove(a, 'moment', id, b.reason); }
  @Post('moment-comments/:id/remove') @Perm('reports.review') @HttpCode(204)
  comment(@Admin() a: AdminCtx, @Param('id', number) id: number, @Body({ schema: removal }) b: z.output<typeof removal>) { return this.remove(a, 'comment', id, b.reason); }
}
