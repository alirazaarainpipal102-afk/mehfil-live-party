import { Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { Db, isDuplicate, type Row, type Sql } from '../common/db.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { checkWords, lines, text } from '../common/text.js';
import { notify, notifyOnce, type Text } from '../notifications/notify.js';
import { familyRoomRole, moveFamilyRoom } from '../rooms/family-room.js';
import { Live, type Outgoing as Event } from '../rooms/live.js';
import { Rooms } from '../rooms/rooms.service.js';
import { ONLINE, PERSON } from '../rooms/snapshot.js';
import { CHAT, CHAT_FROM, history, mayWrite, messageId, outgoing, save, sentBefore, upTo, type Outgoing } from './messages.js';
import { mayContact, nameOf } from './people.js';
import { FAMILY, FAMILY_FROM, period, placeOf, ranking, type Period } from './family-ranking.js';
import { checkedIn, checkIn, PLACES, reward, steps, TASKS, tasksOf } from './family-tasks.js';
import { handOverLogo, mustOwn, picturePath } from './pictures.js';

export const familyFields = {
  name: text(3, 30), tag: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,5}$/, '2 to 5 letters and digits'),
  notice: lines(0, 500), joinMode: z.enum(['open', 'request', 'invite']),
};
const withLogo = { ...familyFields, logoUrl: picturePath };
export const MEMBER_ACTIONS = ['make_elder', 'remove_elder', 'make_owner', 'remove'] as const;
type MemberAction = (typeof MEMBER_ACTIONS)[number];
type Patch_ = { name?: string; tag?: string; notice?: string; joinMode?: string; logoUrl?: string };
/** Who does it: a member, or an administrator, who stands above everybody. */
export type Actor = { user: string } | { admin: string };
/** An open change to one family: its row is locked, and `out` is sent only after everything is saved. */
export interface Change { tx: Sql; family: Row; out: Event[] }

const RANK: Record<string, number> = { member: 1, elder: 2, owner: 3 }, ELDER = 2, OWNER = 3, ADMIN = 4;
export const MEMBERS = `SELECT ${PERSON} AS person, m.role, m.joined_at AS "joinedAt" FROM family_members m JOIN users u ON u.id = m.user_id JOIN profiles p ON p.user_id = u.id
  WHERE m.family_id = $1 ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'elder' THEN 1 ELSE 2 END, m.joined_at, u.id`;
/** The room of a family, or null. */
export const familyRoom = async (sql: Sql, familyId: string) => (await sql.one(
  `SELECT r.id, r.public_id AS "publicId", r.title, r.visibility, r.status, ${ONLINE} AS online FROM rooms r WHERE r.family_id = $1 AND r.status <> 'closed'`, [familyId])) ?? null;

@Injectable()
export class Families {
  constructor(
    @Inject(Db) private readonly db: Db, @Inject(Live) private readonly live: Live, @Inject(Limiter) private readonly limiter: Limiter, @Inject(Rooms) private readonly rooms: Rooms,
  ) {}

  /** Every change to a family goes through here: one at a time per family. frozen: also while it is suspended. Afterwards the members' phones are told. */
  async change<R>(id: string, fn: (c: Change) => Promise<R>, frozen = false): Promise<R> {
    let out: Event[] = [], members: string[] = [];
    const ids = (sql: Sql) => sql.query('SELECT user_id FROM family_members WHERE family_id = $1', [id]).then((r) => r.map((m) => m.user_id as string));
    try {
      const result = await this.db.tx(async (tx) => {
        out = [];
        const family = await tx.one('SELECT * FROM families WHERE id = $1 FOR UPDATE', [id]);
        if (!family || family.status === 'closed') throw notFound('Family');
        if (family.status === 'suspended' && !frozen) throw forbidden('family_suspended', 'This family was suspended by Mehfil Live.');
        const before = await ids(tx), r = await fn({ tx, family, out });
        members = [...new Set([...before, ...(await ids(tx))])];
        return r;
      });
      await this.live.publish([{ users: members, event: { type: 'family', familyId: id } }, ...out]);
      return result;
    } catch (e) {
      if (isDuplicate(e, 'families_name_open')) throw conflict('family_name_taken', 'Another family already has this name.');
      if (isDuplicate(e, 'family_members_pkey')) throw conflict('in_family', 'This person is already in a family.');
      throw e;
    }
  }
  log(c: Pick<Change, 'tx' | 'family'>, action: string, by: Actor | null, user: string | null = null, detail: object = {}) {
    return c.tx.query('INSERT INTO family_log (family_id, action, actor_id, admin_id, user_id, detail) VALUES ($1,$2,$3,$4,$5,$6)',
      [c.family.id, action, by && 'user' in by ? by.user : null, by && 'admin' in by ? by.admin : null, user, detail]);
  }
  private async rank(sql: Sql, familyId: string, userId: string) {
    return RANK[(await sql.one('SELECT role FROM family_members WHERE family_id = $1 AND user_id = $2', [familyId, userId]))?.role] ?? 0;
  }
  private async need(c: Change, userId: string, rank: number) {
    const mine = await this.rank(c.tx, c.family.id, userId);
    if (!mine) throw forbidden('not_in_family', 'You are not in this family.');
    if (mine < rank) throw rank === OWNER ? forbidden('family_owner_only', 'Only the family owner can do this.') : forbidden('family_elders_only', 'Only the owner and elders can do this.');
    return mine;
  }
  say(c: Pick<Change, 'tx' | 'family'>, userId: string, en: string, ur: string) {
    return notify(c.tx, userId, 'family', { en: { title: c.family.name, body: en }, ur: { title: c.family.name, body: ur } }, { familyId: c.family.id });
  }

  // ---- Finding

  list(q: { q: string; offset: number; limit: number }) {
    return this.db.query(
      `SELECT ${FAMILY} FROM ${FAMILY_FROM} WHERE f.status = 'active' AND ($1 = '' OR f.public_id::text = $1 OR f.name::text ILIKE $2 OR f.tag = upper($1)) ORDER BY members DESC, f.created_at, f.id LIMIT $3 OFFSET $4`,
      [q.q, `%${q.q.replace(/[\\%_]/g, '\\$&')}%`, q.limit, q.offset]);
  }
  /** My family, and the invitations and requests that are still open. */
  async mine(me: string) {
    const [family, pending] = await Promise.all([
      this.db.one(`SELECT ${FAMILY}, x.role AS "myRole" FROM ${FAMILY_FROM} JOIN family_members x ON x.family_id = f.id WHERE x.user_id = $1`, [me]),
      this.db.query(`SELECT r.kind, r.created_at AS "createdAt", (SELECT display_name FROM profiles WHERE user_id = r.invited_by) AS "invitedBy", (SELECT row_to_json(y) FROM (SELECT ${FAMILY} FROM ${FAMILY_FROM} WHERE f.id = r.family_id) y) AS family
        FROM family_requests r JOIN families z ON z.id = r.family_id WHERE r.user_id = $1 AND z.status = 'active' ORDER BY r.created_at DESC`, [me]),
    ]);
    return { family: family ?? null, pending };
  }
  /** The best 50, and my own family's place even when it is lower. */
  async ranking(me: string, p: Period) {
    const mine = (await this.db.one('SELECT family_id FROM family_members WHERE user_id = $1', [me]))?.family_id as string | undefined;
    const [board, place] = await Promise.all([ranking(this.db, p, 50), mine ? placeOf(this.db, mine, p) : null]);
    return { ...board, mine: mine ? { familyId: mine, rank: (place?.rank ?? null) as number | null, coins: (place?.coins ?? 0) as number } : null };
  }
  async view(id: string, me: string) {
    const f = await this.db.one(
      `SELECT ${FAMILY}, f.points, ${PLACES} AS "maxMembers", (SELECT role FROM family_members WHERE family_id = f.id AND user_id = $2) AS "myRole", (SELECT kind FROM family_requests WHERE family_id = f.id AND user_id = $2) AS pending,
         EXISTS (SELECT 1 FROM family_members WHERE user_id = $2) AS "inFamily" FROM ${FAMILY_FROM} WHERE f.id = $1 AND f.status <> 'closed'`, [id, me]);
    // A suspended family is visible to its own members only.
    if (!f || (f.status === 'suspended' && !f.myRole)) throw notFound('Family');
    const [people, waiting, week, room] = await Promise.all([
      this.db.query(MEMBERS, [id]),
      RANK[f.myRole] >= ELDER ? this.db.one(`SELECT count(*)::int AS n FROM family_requests WHERE family_id = $1 AND kind = 'request'`, [id]) : null,
      placeOf(this.db, id, 'week'),
      familyRoom(this.db, id),
    ]);
    return { ...f, ...steps(f.level), week, room, people, requests: (waiting?.n ?? 0) as number };
  }

  // ---- Creating and changing

  async create(me: string, b: { name: string; tag: string; notice: string; joinMode: string; logoUrl: string }) {
    try {
      return await this.db.tx(async (tx) => {
        await checkWords(tx, b.name, b.tag, b.notice);
        await mustOwn(tx, me, b.logoUrl);
        const f = (await tx.one('INSERT INTO families (name, tag, notice, join_mode, owner_id, logo_url) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [b.name, b.tag, b.notice, b.joinMode, me, b.logoUrl]))!;
        await tx.query(`INSERT INTO family_members (user_id, family_id, role) VALUES ($1,$2,'owner')`, [me, f.id]);
        await tx.query('DELETE FROM family_requests WHERE user_id = $1', [me]);
        await this.log({ tx, family: f }, 'created', { user: me }, me, { name: b.name, tag: b.tag });
        return { id: f.id as string, publicId: f.public_id as number };
      });
    } catch (e) {
      if (isDuplicate(e, 'families_name_open')) throw conflict('family_name_taken', 'Another family already has this name.');
      if (isDuplicate(e, 'family_members_pkey')) throw conflict('in_family', 'You are already in a family.');
      throw e;
    }
  }
  async update(id: string, by: Actor, p: Patch_, also?: (c: Change) => Promise<unknown>) {
    await this.change(id, async (c) => {
      if ('user' in by) {
        await this.need(c, by.user, Object.keys(p).some((k) => k !== 'notice') ? OWNER : ELDER);
        await checkWords(c.tx, p.name, p.tag, p.notice);
        await mustOwn(c.tx, by.user, p.logoUrl);
      }
      await c.tx.query('UPDATE families SET name = coalesce($2, name), tag = coalesce($3, tag), notice = coalesce($4, notice), join_mode = coalesce($5, join_mode), logo_url = coalesce($6, logo_url) WHERE id = $1', [id, p.name ?? null, p.tag ?? null, p.notice ?? null, p.joinMode ?? null, p.logoUrl ?? null]);
      // Nobody can ask any more, so nobody is left waiting.
      if (p.joinMode === 'invite') await c.tx.query(`DELETE FROM family_requests WHERE family_id = $1 AND kind = 'request'`, [id]);
      await this.log(c, 'edited', by, null, p);
      await also?.(c);
    }, 'admin' in by);
  }
  /** Ends a family for good. Everybody is free to join another one. */
  async close(id: string, by: Actor, also?: (c: Change) => Promise<unknown>, reason: string | null = null) {
    await this.change(id, async (c) => {
      if ('user' in by) await this.need(c, by.user, OWNER);
      await this.rooms.endFamilyRoom(c.tx, c.out, id, true);
      await c.tx.query('DELETE FROM family_members WHERE family_id = $1', [id]);
      await c.tx.query('DELETE FROM family_requests WHERE family_id = $1', [id]);
      await c.tx.query(`UPDATE families SET status = 'closed', status_reason = $2 WHERE id = $1`, [id, reason]);
      await this.log(c, 'closed', by);
      await also?.(c);
    }, 'admin' in by);
  }

  // ---- Coming and going

  private async admit(c: Change, userId: string, by: Actor) {
    if ((await c.tx.one(`SELECT (SELECT count(*) FROM family_members WHERE family_id = f.id) >= ${PLACES} AS yes FROM families f WHERE f.id = $1`, [c.family.id]))!.yes) throw conflict('family_full', 'This family is full.');
    await c.tx.query('INSERT INTO family_members (user_id, family_id) VALUES ($1,$2)', [userId, c.family.id]);
    await c.tx.query('DELETE FROM family_requests WHERE user_id = $1', [userId]);
    await this.log(c, 'joined', by, userId);
  }
  /** Joins with an invitation or in an open family; otherwise asks the owner and elders. */
  join(id: string, me: string) {
    return this.change(id, async (c) => {
      const { tx, family } = c;
      if (await tx.one('SELECT 1 FROM family_members WHERE user_id = $1', [me])) throw conflict('in_family', 'You are already in a family.');
      if (await tx.one('SELECT 1 FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2', [family.owner_id, me])) throw forbidden('family_refused', 'You cannot join this family.');
      const pending = (await tx.one('SELECT kind FROM family_requests WHERE family_id = $1 AND user_id = $2', [id, me]))?.kind;
      if (pending === 'invite' || family.join_mode === 'open') { await this.admit(c, me, { user: me }); return { joined: true }; }
      if (family.join_mode === 'invite') throw forbidden('family_invite_only', 'Only invited people can join this family.');
      if (!pending) {
        await tx.query(`INSERT INTO family_requests (family_id, user_id, kind) VALUES ($1,$2,'request')`, [id, me]);
        const name = await nameOf(tx, me), words: { en: Text; ur: Text } = { en: { title: family.name, body: `${name} wants to join your family.` }, ur: { title: family.name, body: `${name} آپ کی فیملی میں شامل ہونا چاہتے ہیں۔` } };
        for (const m of await tx.query(`SELECT user_id FROM family_members WHERE family_id = $1 AND role <> 'member'`, [id])) await notifyOnce(tx, m.user_id, 'family_request', words, { familyId: id, userId: me });
      }
      return { joined: false };
    });
  }
  /** Takes back my request, or declines an invitation. */
  async withdraw(id: string, me: string) { await this.db.query('DELETE FROM family_requests WHERE family_id = $1 AND user_id = $2', [id, me]); }
  async leave(id: string, me: string) {
    await this.change(id, async (c) => {
      const rank = await this.need(c, me, 1);
      if (rank === OWNER) throw conflict('owner_must_hand_over', 'Make somebody else the owner first, or close the family.');
      await c.tx.query('DELETE FROM family_members WHERE user_id = $1', [me]);
      await this.rooms.leftFamily(c.tx, c.out, id, me, 'left');
      await this.log(c, 'left', { user: me }, me);
    }, true);
  }

  async requests(id: string, me: string) {
    if ((await this.rank(this.db, id, me)) < ELDER) throw forbidden('family_elders_only', 'Only the owner and elders can do this.');
    return this.db.query(
      `SELECT ${PERSON} AS person, r.kind, r.created_at AS "createdAt" FROM family_requests r JOIN users u ON u.id = r.user_id JOIN profiles p ON p.user_id = u.id
       WHERE r.family_id = $1 AND u.status <> 'deleted' ORDER BY r.kind DESC, r.created_at LIMIT 200`, [id]);
  }
  /** accept false: declines a request, or takes back an invitation. The person is told only good news. */
  async answer(id: string, me: string, userId: string, accept: boolean) {
    await this.change(id, async (c) => {
      await this.need(c, me, ELDER);
      const r = await c.tx.one('DELETE FROM family_requests WHERE family_id = $1 AND user_id = $2 AND (kind = $3 OR NOT $4) RETURNING 1', [id, userId, 'request', accept]);
      if (!r) throw conflict('family_request_gone', 'This request is no longer open.');
      if (!accept) return;
      await this.admit(c, userId, { user: me });
      await this.say(c, userId, 'You are now in this family.', 'اب آپ اس فیملی میں شامل ہیں۔');
    });
  }
  /** Invites one person. Somebody who already asked to join is let in at once. */
  invite(id: string, me: string, publicId: number) {
    return this.change(id, async (c) => {
      const { tx, family } = c;
      await this.need(c, me, ELDER);
      const u = await tx.one(`SELECT u.id, ${PERSON} AS person, m.family_id FROM users u JOIN profiles p ON p.user_id = u.id LEFT JOIN family_members m ON m.user_id = u.id WHERE u.public_id = $1 AND u.status <> 'deleted'`, [publicId]);
      if (!u) throw notFound('User');
      await mayContact(tx, me, u.id);
      if (u.family_id) throw conflict('in_family', 'This person is already in a family.');
      const asked = await tx.one(`SELECT 1 FROM family_requests WHERE family_id = $1 AND user_id = $2 AND kind = 'request'`, [id, u.id]);
      if (asked) {
        await this.admit(c, u.id, { user: me });
        await this.say(c, u.id, 'You are now in this family.', 'اب آپ اس فیملی میں شامل ہیں۔');
        return { person: u.person, joined: true };
      }
      if (await tx.one(`INSERT INTO family_requests (family_id, user_id, kind, invited_by) VALUES ($1,$2,'invite',$3) ON CONFLICT DO NOTHING RETURNING 1`, [id, u.id, me])) {
        const name = await nameOf(tx, me);
        await notifyOnce(tx, u.id, 'family_invite', { en: { title: family.name, body: `${name} invited you to this family.` }, ur: { title: family.name, body: `${name} نے آپ کو اس فیملی میں بلایا ہے۔` } }, { familyId: id });
      }
      return { person: u.person, joined: false };
    });
  }

  async member(id: string, by: Actor, target: string, action: MemberAction, also?: (c: Change) => Promise<unknown>) {
    await this.change(id, async (c) => {
      const mine = 'user' in by ? await this.need(c, by.user, action === 'remove' ? ELDER : OWNER) : ADMIN, theirs = await this.rank(c.tx, id, target);
      if (!theirs) throw notFound('Member');
      if (mine <= theirs) throw forbidden('not_allowed_on_person', 'You cannot do this to this person.');
      const role = (r: string, user = target) => c.tx.query('UPDATE family_members SET role = $2 WHERE user_id = $1', [user, r]);
      if (action !== 'make_owner' && theirs === OWNER) throw conflict('owner_must_hand_over', 'Make somebody else the owner first, or close the family.');
      switch (action) {
        case 'make_elder': await role('elder'); await familyRoomRole(c.tx, id, target, 'moderator'); await this.say(c, target, 'You are now an admin of this family.', 'اب آپ اس فیملی کے ایڈمن ہیں۔'); break;
        case 'remove_elder': await role('member'); await familyRoomRole(c.tx, id, target, 'member'); break;
        case 'remove': await c.tx.query('DELETE FROM family_members WHERE user_id = $1', [target]); await this.rooms.leftFamily(c.tx, c.out, id, target, 'kicked'); await this.say(c, target, 'You are no longer in this family.', 'اب آپ اس فیملی میں نہیں ہیں۔'); break;
        case 'make_owner':
          if (theirs === OWNER) throw conflict('no_change', 'This person already owns the family.');
          await role('elder', c.family.owner_id); await role('owner');
          await c.tx.query('UPDATE families SET owner_id = $2 WHERE id = $1', [id, target]);
          await handOverLogo(c.tx, id, target);
          await moveFamilyRoom(c.tx, id, c.family.owner_id, target);
          await this.say(c, target, 'You are now the leader of this family.', 'اب آپ اس فیملی کے سربراہ ہیں۔');
      }
      await this.log(c, action, by, target);
      await also?.(c);
    }, 'admin' in by);
  }

  // ---- The room, and what the family does together

  /** The owner opens a room for the family, for its members only or for everybody. */
  openRoom(id: string, me: string, visibility: 'public' | 'invite') {
    return this.change(id, async (c) => {
      await this.need(c, me, OWNER);
      const room = await this.rooms.createForFamily(c.tx, c.family, visibility);
      await this.log(c, 'room_opened', { user: me }, null, { roomId: room.id });
      return room;
    });
  }
  async tasks(id: string, me: string) {
    await this.inside(this.db, id, me);
    const [tasks, today] = await Promise.all([tasksOf(this.db, id), checkedIn(this.db, me)]);
    return { checkedIn: today, tasks };
  }
  async checkIn(id: string, me: string) {
    await this.change(id, async (c) => {
      await this.need(c, me, 1);
      if (!(await checkIn(c.tx, id, me))) throw conflict('checked_in', 'You already checked in today.');
    });
  }
  /** Any member collects the points of a finished task for the whole family, once in its day or week. */
  collect(id: string, me: string, key: string) {
    return this.change(id, async (c) => {
      await this.need(c, me, 1);
      const [task] = await tasksOf(c.tx, id, key);
      if (!task) throw notFound('Task');
      if (task.collected) throw conflict('task_collected', 'These points were already collected.');
      if (task.done < task.goal) throw conflict('task_open', 'This task is not finished yet.');
      const r = await reward(c.tx, id, me, task);
      if (!r) throw conflict('task_collected', 'These points were already collected.');
      if (r.level > r.before) {
        await this.log(c, 'level_up', null, null, { level: r.level });
        for (const u of await this.others(c.tx, id)) await this.say(c, u, `Your family reached level ${r.level}.`, `آپ کی فیملی لیول ${r.level} پر پہنچ گئی ہے۔`);
      }
      return { points: r.points as number, level: r.level as number, levelUp: r.level > r.before };
    });
  }

  // ---- Chat. Members see what was written since they joined.

  private async inside(sql: Sql, id: string, me: string) {
    const m = await sql.one(`SELECT m.role, m.joined_at, m.read_message_id, f.status FROM family_members m JOIN families f ON f.id = m.family_id WHERE m.family_id = $1 AND m.user_id = $2`, [id, me]);
    if (!m) throw forbidden('not_in_family', 'You are not in this family.');
    return m;
  }
  private async others(sql: Sql, id: string) { return (await sql.query('SELECT user_id FROM family_members WHERE family_id = $1', [id])).map((r) => r.user_id as string); }

  async messages(id: string, me: string, q: z.output<typeof history>) {
    await this.inside(this.db, id, me);
    return (await this.db.query(
      `SELECT ${CHAT} FROM ${CHAT_FROM} WHERE m.family_id = $1 AND m.deleted_at IS NULL AND m.created_at >= (SELECT joined_at FROM family_members WHERE user_id = $2) AND ($3::bigint IS NULL OR m.id < $3)
         AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = $2 AND b.blocked_id = m.sender_id) ORDER BY m.id DESC LIMIT $4`, [id, me, q.before ?? null, q.limit])).reverse();
  }
  async write(id: string, me: string, b: Outgoing) {
    await this.limiter.hit(`familychat:${me}`, 20, 20);
    const { message, users } = await this.db.tx(async (tx) => {
      const m = await this.inside(tx, id, me);
      if (m.status !== 'active') throw forbidden('family_suspended', 'This family was suspended by Mehfil Live.');
      const before = await sentBefore(tx, 'family_id', id, me, b.requestId);
      if (!before) await mayWrite(tx, me, b.body);
      const message = before ?? await save(tx, 'family_id', id, me, b);
      // Somebody who blocked the writer does not get the message.
      const blocked = new Set((await tx.query('SELECT blocker_id FROM user_blocks WHERE blocked_id = $1', [me])).map((r) => r.blocker_id));
      return { message, users: (await this.others(tx, id)).filter((u) => !blocked.has(u)) };
    });
    await this.live.publish([{ users, event: { type: 'chat', familyId: id, message } }]);
    return message;
  }
  async read(id: string, me: string, last: number) {
    // Never beyond the newest message, or later ones would never count as unread.
    await this.db.query(
      `UPDATE family_members SET read_message_id = greatest(read_message_id, least($3, (SELECT coalesce(max(id), 0) FROM messages WHERE family_id = $1))) WHERE family_id = $1 AND user_id = $2`, [id, me, last]);
    await this.live.publish([{ users: [me], event: { type: 'chat_read', familyId: id } }]);
  }
  /** The writer, or somebody ranked above them. The row stays for reports. */
  async unsay(id: string, me: string, message: number) {
    const mine = await this.inside(this.db, id, me), m = await this.db.one('SELECT sender_id FROM messages WHERE id = $1 AND family_id = $2 AND deleted_at IS NULL', [message, id]);
    if (!m) throw notFound('Message');
    if (m.sender_id !== me && (RANK[mine.role] < ELDER || RANK[mine.role] <= (await this.rank(this.db, id, m.sender_id)))) throw forbidden('family_elders_only', 'Only the owner and elders can do this.');
    await this.db.query('UPDATE messages SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL', [message]);
    await this.live.publish([{ users: await this.others(this.db, id), event: { type: 'chat_deleted', familyId: id, id: message } }]);
  }
}

const id = { schema: z.uuid() };
const search = z.object({ q: z.string().trim().max(60).default(''), offset: z.coerce.number().int().min(0).max(10_000).default(0), limit: z.coerce.number().int().min(1).max(50).default(30) });
const create = z.object({ ...withLogo, logoUrl: picturePath.default(''), notice: familyFields.notice.default(''), joinMode: familyFields.joinMode.default('request') }).strict();
const patch = z.object(withLogo).partial().strict().refine((p) => Object.keys(p).length > 0, 'nothing to change');
const answer = z.object({ accept: z.boolean() }).strict();
const invite = z.object({ publicId: z.number().int().positive() }).strict();
const room = z.object({ visibility: z.enum(['public', 'invite']).default('invite') }).strict();
const taskKey = { schema: z.enum(TASKS) };
const member = z.object({ action: z.enum(MEMBER_ACTIONS) }).strict();

@ApiTags('Families') @ApiBearerAuth()
@Controller('v1/families')
export class FamiliesController {
  constructor(@Inject(Families) private readonly families: Families, @Inject(Limiter) private readonly limiter: Limiter) {}

  /** Search by name, tag or ID number. Largest first. */
  @Get() @UserOnly()
  list(@Query({ schema: search }) q: z.output<typeof search>) { return this.families.list(q); }
  /** Families by the coins their members spent on gifts while in the family. Weeks and months follow Pakistan time. */
  @Get('ranking') @UserOnly()
  ranking(@Me() me: UserCtx, @Query({ schema: period }) q: z.output<typeof period>) { return this.families.ranking(me.id, q.period); }
  @Get('mine') @UserOnly()
  mine(@Me() me: UserCtx) { return this.families.mine(me.id); }
  @Post() @UserOnly()
  async create(@Me() me: UserCtx, @Body({ schema: create }) b: z.output<typeof create>) {
    await this.limiter.hit(`familynew:${me.id}`, 5, 86_400);
    return this.families.create(me.id, b);
  }
  @Get(':id') @UserOnly()
  view(@Me() me: UserCtx, @Param('id', id) family: string) { return this.families.view(family, me.id); }
  /** The owner. Elders may change the notice. */
  @Patch(':id') @UserOnly() @HttpCode(204)
  update(@Me() me: UserCtx, @Param('id', id) family: string, @Body({ schema: patch }) b: z.output<typeof patch>) { return this.families.update(family, { user: me.id }, b); }
  @Delete(':id') @UserOnly() @HttpCode(204)
  close(@Me() me: UserCtx, @Param('id', id) family: string) { return this.families.close(family, { user: me.id }); }

  @Post(':id/join') @UserOnly() @HttpCode(200)
  async join(@Me() me: UserCtx, @Param('id', id) family: string) {
    await this.limiter.hit(`familyjoin:${me.id}`, 30, 86_400);
    return this.families.join(family, me.id);
  }
  /** Takes back my request, or declines an invitation. */
  @Delete(':id/join') @UserOnly() @HttpCode(204)
  withdraw(@Me() me: UserCtx, @Param('id', id) family: string) { return this.families.withdraw(family, me.id); }
  @Post(':id/leave') @UserOnly() @HttpCode(204)
  leave(@Me() me: UserCtx, @Param('id', id) family: string) { return this.families.leave(family, me.id); }

  /** Open requests and invitations, for the owner and elders. */
  @Get(':id/requests') @UserOnly()
  requests(@Me() me: UserCtx, @Param('id', id) family: string) { return this.families.requests(family, me.id); }
  @Post(':id/requests/:userId') @UserOnly() @HttpCode(204)
  answer(@Me() me: UserCtx, @Param('id', id) family: string, @Param('userId', id) user: string, @Body({ schema: answer }) b: z.output<typeof answer>) { return this.families.answer(family, me.id, user, b.accept); }
  @Post(':id/invites') @UserOnly() @HttpCode(200)
  async invite(@Me() me: UserCtx, @Param('id', id) family: string, @Body({ schema: invite }) b: z.output<typeof invite>) {
    await this.limiter.hit(`familyinvite:${me.id}`, 60, 86_400);
    return this.families.invite(family, me.id, b.publicId);
  }
  /** remove: elders and the owner. The rest: the owner only; after make_owner the earlier owner is an elder. */
  @Post(':id/members/:userId') @UserOnly() @HttpCode(204)
  member(@Me() me: UserCtx, @Param('id', id) family: string, @Param('userId', id) user: string, @Body({ schema: member }) b: z.output<typeof member>) { return this.families.member(family, { user: me.id }, user, b.action); }

  /** The owner opens the room of the family. After that it is changed and closed like any other room. */
  @Post(':id/room') @UserOnly()
  openRoom(@Me() me: UserCtx, @Param('id', id) family: string, @Body({ schema: room }) b: z.output<typeof room>) { return this.families.openRoom(family, me.id, b.visibility); }
  /** Today's and this week's tasks, for members. Days and weeks follow Pakistan time. */
  @Get(':id/tasks') @UserOnly()
  tasks(@Me() me: UserCtx, @Param('id', id) family: string) { return this.families.tasks(family, me.id); }
  @Post(':id/check-in') @UserOnly() @HttpCode(204)
  checkIn(@Me() me: UserCtx, @Param('id', id) family: string) { return this.families.checkIn(family, me.id); }
  /** Adds the points of a finished task to the level of the family. Points are never coins. */
  @Post(':id/tasks/:key/collect') @UserOnly() @HttpCode(200)
  collect(@Me() me: UserCtx, @Param('id', id) family: string, @Param('key', taskKey) key: string) { return this.families.collect(family, me.id, key); }

  @Get(':id/messages') @UserOnly()
  messages(@Me() me: UserCtx, @Param('id', id) family: string, @Query({ schema: history }) q: z.output<typeof history>) { return this.families.messages(family, me.id, q); }
  @Post(':id/messages') @UserOnly()
  write(@Me() me: UserCtx, @Param('id', id) family: string, @Body({ schema: outgoing }) b: Outgoing) { return this.families.write(family, me.id, b); }
  @Post(':id/read') @UserOnly() @HttpCode(204)
  read(@Me() me: UserCtx, @Param('id', id) family: string, @Body({ schema: upTo }) b: z.output<typeof upTo>) { return this.families.read(family, me.id, b.upTo); }
  @Delete(':id/messages/:messageId') @UserOnly() @HttpCode(204)
  unsay(@Me() me: UserCtx, @Param('id', id) family: string, @Param('messageId', messageId) message: number) { return this.families.unsay(family, me.id, message); }
}
