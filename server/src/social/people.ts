import { Controller, Delete, Get, HttpCode, Inject, Injectable, Param, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { Db, type Sql } from '../common/db.js';
import { bad, conflict, forbidden, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { notifyOnce } from '../notifications/notify.js';
import { Live } from '../rooms/live.js';
import { PERSON } from '../rooms/snapshot.js';

const id = { schema: z.uuid() };
const LISTS = ['friends', 'received', 'sent', 'following', 'followers', 'blocked'] as const;
const list = { schema: z.enum(LISTS) };
const page = z.object({ offset: z.coerce.number().int().min(0).max(100_000).default(0), limit: z.coerce.number().int().min(1).max(100).default(50) });
const find = z.object({ q: z.string().trim().toLowerCase().min(1).max(30) });

/** SQL: person and time for each list, for me as $1. */
const FROM: Record<(typeof LISTS)[number], string> = {
  friends: `SELECT CASE WHEN requester_id = $1 THEN addressee_id ELSE requester_id END, created_at FROM friendships WHERE status = 'accepted' AND $1 IN (requester_id, addressee_id)`,
  received: `SELECT requester_id, created_at FROM friendships WHERE status = 'pending' AND addressee_id = $1`,
  sent: `SELECT addressee_id, created_at FROM friendships WHERE status = 'pending' AND requester_id = $1`,
  following: 'SELECT followed_id, created_at FROM follows WHERE follower_id = $1',
  followers: 'SELECT follower_id, created_at FROM follows WHERE followed_id = $1',
  blocked: 'SELECT blocked_id, created_at FROM user_blocks WHERE blocker_id = $1',
};
const ONLINE = `u.last_seen_at > now() - interval '2 minutes'`;

export const nameOf = async (sql: Sql, userId: string) => (await sql.one('SELECT display_name AS name FROM profiles WHERE user_id = $1', [userId]))!.name as string;
export const areFriends = async (sql: Sql, a: string, b: string) =>
  !!(await sql.one(`SELECT 1 FROM friendships WHERE status = 'accepted' AND ((requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1))`, [a, b]));

/** Refuses to act towards somebody who is gone, or when either of the two blocked the other. The blocked person is not told so. */
export async function mayContact(sql: Sql, me: string, other: string) {
  if (me === other) throw bad('yourself', 'This is your own account.');
  if (!(await sql.one(`SELECT 1 FROM users WHERE id = $1 AND status <> 'deleted'`, [other]))) throw notFound('User');
  const blocks = await sql.query('SELECT blocker_id FROM user_blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)', [me, other]);
  if (blocks.some((b) => b.blocker_id === me)) throw conflict('you_blocked', 'You blocked this person. Unblock them first.');
  if (blocks.length) throw forbidden('contact_refused', 'You cannot contact this person.');
}

@Injectable()
export class People {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Live) private readonly live: Live) {}

  private tell(...users: string[]) { return this.live.publish([{ users, event: { type: 'people' } }]); }

  async list(me: string, which: (typeof LISTS)[number], q: z.output<typeof page>) {
    return this.db.query(
      `SELECT ${PERSON} AS person, x.at AS since${which === 'friends' ? `, coalesce(${ONLINE}, false) AS online` : ''} FROM (${FROM[which]}) x(id, at) JOIN users u ON u.id = x.id JOIN profiles p ON p.user_id = u.id
       WHERE u.status <> 'deleted' ORDER BY ${which === 'friends' ? 'online DESC, lower(p.display_name)' : 'x.at DESC'}, u.id LIMIT $2 OFFSET $3`, [me, q.limit, q.offset]);
  }
  /** Only the exact ID number or username: names cannot be used to look for strangers. */
  find(q: string) {
    return this.db.query(`SELECT ${PERSON} AS person FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.status <> 'deleted' AND (u.public_id::text = $1 OR u.username = $1)`, [q.replace(/^@/, '')]);
  }
  async profile(me: string, other: string) {
    const count = (table: string, column: string) => `(SELECT count(*)::int FROM ${table} WHERE ${column} = u.id)`;
    const u = await this.db.one(
      `SELECT ${PERSON} AS person, u.username, p.cover_url AS "coverUrl", p.bio, p.country, u.verified_at IS NOT NULL AS verified, ${count('follows', 'followed_id')} AS followers, ${count('follows', 'follower_id')} AS following,
         (SELECT json_build_object('id', f.id, 'publicId', f.public_id, 'name', f.name, 'tag', f.tag, 'logoUrl', f.logo_url, 'level', family_level(f.points), 'role', m.role) FROM family_members m JOIN families f ON f.id = m.family_id WHERE m.user_id = u.id AND f.status = 'active') AS family,
         (SELECT CASE WHEN status = 'accepted' THEN 'friends' WHEN requester_id = $1 THEN 'sent' ELSE 'received' END FROM friendships WHERE (requester_id = $1 AND addressee_id = u.id) OR (requester_id = u.id AND addressee_id = $1)) AS friendship,
         EXISTS (SELECT 1 FROM follows WHERE follower_id = $1 AND followed_id = u.id) AS "iFollow", EXISTS (SELECT 1 FROM follows WHERE follower_id = u.id AND followed_id = $1) AS "followsMe",
         EXISTS (SELECT 1 FROM user_blocks WHERE blocker_id = $1 AND blocked_id = u.id) AS "iBlocked"
       FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $2 AND u.status <> 'deleted'`, [me, other]);
    if (!u) throw notFound('User');
    return { ...u, friendship: (u.friendship ?? 'none') as string };
  }

  async follow(me: string, other: string) {
    await this.db.tx(async (tx) => {
      await mayContact(tx, me, other);
      if (!(await tx.one('INSERT INTO follows (follower_id, followed_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1', [me, other]))) return;
      const name = await nameOf(tx, me);
      await notifyOnce(tx, other, 'follow', { en: { title: name, body: 'started following you.' }, ur: { title: name, body: 'نے آپ کو فالو کیا ہے۔' } }, { userId: me });
    });
  }
  async unfollow(me: string, other: string) { await this.db.query('DELETE FROM follows WHERE follower_id = $1 AND followed_id = $2', [me, other]); }

  /** Asks to be friends, or says yes when the other person asked first. */
  async befriend(me: string, other: string): Promise<{ friendship: 'sent' | 'friends' }> {
    const friendship = await this.db.tx(async (tx) => {
      await mayContact(tx, me, other);
      const name = await nameOf(tx, me);
      const isNew = await tx.one('INSERT INTO friendships (requester_id, addressee_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1', [me, other]);
      if (isNew) {
        await notifyOnce(tx, other, 'friend_request', { en: { title: name, body: 'wants to be your friend.' }, ur: { title: name, body: 'آپ سے دوستی کرنا چاہتے ہیں۔' } }, { userId: me });
        return 'sent' as const;
      }
      const accepted = await tx.one(`UPDATE friendships SET status = 'accepted', created_at = now() WHERE requester_id = $2 AND addressee_id = $1 AND status = 'pending' RETURNING 1`, [me, other]);
      if (accepted) await notifyOnce(tx, other, 'friend_accepted', { en: { title: name, body: 'accepted your friend request.' }, ur: { title: name, body: 'نے آپ کی دوستی کی درخواست قبول کر لی۔' } }, { userId: me });
      return accepted || (await areFriends(tx, me, other)) ? 'friends' as const : 'sent' as const;
    });
    await this.tell(me, other);
    return { friendship };
  }
  /** Ends a friendship, takes back my request, or declines theirs. The other person gets no message. */
  async unfriend(me: string, other: string) {
    await this.db.query('DELETE FROM friendships WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)', [me, other]);
    await this.tell(me, other);
  }

  async block(me: string, other: string) {
    if (me === other) throw bad('yourself', 'This is your own account.');
    await this.db.tx(async (tx) => {
      if (!(await tx.one('SELECT 1 FROM users WHERE id = $1', [other]))) throw notFound('User');
      await tx.query('INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [me, other]);
      await tx.query('DELETE FROM friendships WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)', [me, other]);
      await tx.query('DELETE FROM follows WHERE (follower_id = $1 AND followed_id = $2) OR (follower_id = $2 AND followed_id = $1)', [me, other]);
      await tx.query(`DELETE FROM family_requests WHERE user_id = $1 AND invited_by = $2`, [me, other]);
    });
    await this.tell(me);
  }
  async unblock(me: string, other: string) {
    await this.db.query('DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2', [me, other]);
    await this.tell(me);
  }
}

@ApiTags('People') @ApiBearerAuth()
@Controller('v1')
export class PeopleController {
  constructor(@Inject(People) private readonly people: People, @Inject(Limiter) private readonly limiter: Limiter) {}

  /** My friends (online ones first), friend requests received and sent, people I follow, my followers, and people I blocked. */
  @Get('me/people/:list') @UserOnly()
  list(@Me() me: UserCtx, @Param('list', list) which: (typeof LISTS)[number], @Query({ schema: page }) q: z.output<typeof page>) { return this.people.list(me.id, which, q); }
  /** One person by the exact ID number or username. */
  @Get('people') @UserOnly()
  async find(@Me() me: UserCtx, @Query({ schema: find }) q: z.output<typeof find>) {
    await this.limiter.hit(`find:${me.id}`, 60, 3600);
    return this.people.find(q.q);
  }
  @Get('people/:id') @UserOnly()
  profile(@Me() me: UserCtx, @Param('id', id) other: string) { return this.people.profile(me.id, other); }

  @Put('people/:id/follow') @UserOnly() @HttpCode(204)
  async follow(@Me() me: UserCtx, @Param('id', id) other: string) {
    await this.limiter.hit(`follow:${me.id}`, 200, 86_400);
    await this.people.follow(me.id, other);
  }
  @Delete('people/:id/follow') @UserOnly() @HttpCode(204)
  unfollow(@Me() me: UserCtx, @Param('id', id) other: string) { return this.people.unfollow(me.id, other); }
  /** Sends a friend request, or accepts the one they sent. */
  @Put('people/:id/friend') @UserOnly()
  async befriend(@Me() me: UserCtx, @Param('id', id) other: string) {
    await this.limiter.hit(`friend:${me.id}`, 100, 86_400);
    return this.people.befriend(me.id, other);
  }
  /** Unfriends, cancels my request, or declines theirs. */
  @Delete('people/:id/friend') @UserOnly() @HttpCode(204)
  unfriend(@Me() me: UserCtx, @Param('id', id) other: string) { return this.people.unfriend(me.id, other); }
  /** They can no longer write to me, follow me, ask to be friends, invite me, or enter my room. */
  @Put('people/:id/block') @UserOnly() @HttpCode(204)
  block(@Me() me: UserCtx, @Param('id', id) other: string) { return this.people.block(me.id, other); }
  @Delete('people/:id/block') @UserOnly() @HttpCode(204)
  unblock(@Me() me: UserCtx, @Param('id', id) other: string) { return this.people.unblock(me.id, other); }
}
