import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import agora from 'agora-token';
import { CONFIG, type Config } from '../common/config.js';
import { hashPassword, verifyPassword } from '../common/crypto.js';
import { Db, isDuplicate, type Row, type Sql } from '../common/db.js';
import { AppError, bad, conflict, forbidden, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { EXTRA_MODERATORS, FULL_ROOM_EXTRA, HAS, ITEM } from '../membership/levels.js';
import { refuseWords } from '../common/text.js';
import { notify } from '../notifications/notify.js';
import { IN_FAMILY } from './family-room.js';
import { Live, type Outgoing } from './live.js';
import { mustOwn } from '../social/pictures.js';
import { MESSAGE, PERSON, ROOM, ROOM_FROM, roomGifts, roomState } from './snapshot.js';

export const CATEGORIES = ['music', 'game', 'poetry', 'friendship', 'funny', 'family'] as const;
/** What moderators may change; the rest is for the owner. */
const MODERATOR_MAY = ['announcement', 'coverUrl', 'backgroundUrl'];
/** Quick feelings, shown over a person's seat for a moment. */
export const EMOJI = ['laugh', 'love', 'clap', 'wow', 'cry', 'fire', 'party', 'kiss', 'angry', 'rose', 'thumb', 'pray'] as const;
export type LeaveReason = 'left' | 'elsewhere' | 'timeout' | 'kicked' | 'banned' | 'closed' | 'locked' | 'blocked';
export interface RoomPatch {
  title?: string; category?: string; announcement?: string; visibility?: 'public' | 'password' | 'invite'; password?: string;
  seatCount?: number; seatPermission?: 'open' | 'request' | 'moderators'; coverUrl?: string; backgroundUrl?: string;
}
/** An open change to one room: its row is locked, and `out` is sent only after everything is saved. */
export interface Change { tx: Sql; room: Row; out: Outgoing[] }
export type SeatAction =
  | { action: 'take' | 'lock' | 'unlock'; position: number }
  | { action: 'leave' | 'mute' | 'unmute' | 'request' | 'cancel_request' | 'accept_invite' }
  | { action: 'mute_user' | 'unmute_user' | 'remove' | 'invite' | 'accept' | 'decline'; userId: string };
export const PERSON_ACTIONS = ['kick', 'ban', 'unban', 'mute_chat', 'unmute_chat', 'make_moderator', 'remove_moderator'] as const;
export type PersonAction = (typeof PERSON_ACTIONS)[number];

/** Without contact for this long, a person has left. */
const AWAY = `interval '60 seconds'`;
const ADMIN = 4, OWNER = 3, MODERATOR = 2, MEMBER = 1;
/** SQL: who I am in the room, NULL for a stranger. Needs rooms r, my room_members row as m, and my id as $1. */
const MY_ROLE = `CASE WHEN r.owner_id = $1 THEN 'owner' WHEN m.role = 'moderator' THEN 'moderator' WHEN m.invited THEN 'invited' END`;
/** SQL: the person came in without being announced. Needs users u and profiles p. */
const HIDDEN = `(p.hidden_entry AND ${HAS('u.id', 'invisibleEntry')})`;
/** Coming in again within this time is not shown in every room a second time. */
const ENTRY_BANNER_SECONDS = 600;
/** Short, so a removed speaker's voice pass runs out soon. */
const VOICE_SECONDS = 900;

@Injectable()
export class Rooms implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Rooms');
  private timer?: NodeJS.Timeout;
  constructor(
    @Inject(Db) private readonly db: Db, @Inject(Live) private readonly live: Live,
    @Inject(Limiter) private readonly limiter: Limiter, @Inject(CONFIG) private readonly config: Config,
  ) {}
  // The first sweep waits a full minute, so phones can reconnect after a restart.
  onApplicationBootstrap() { this.timer = setTimeout(() => { this.timer = setInterval(() => void this.sweep().catch((e) => this.log.error(e)), 20_000); }, 60_000); }
  onApplicationShutdown() { clearTimeout(this.timer); }

  private async settings(sql: Sql) {
    const s = Object.fromEntries((await sql.query(
      `SELECT key, value FROM app_settings WHERE key IN ('public_rooms_enabled','private_rooms_enabled','room_max_people','room_max_moderators','mic_min_level','blocked_words')`)).map((r) => [r.key, r.value]));
    return {
      publicRooms: s.public_rooms_enabled as boolean, privateRooms: s.private_rooms_enabled as boolean, maxPeople: s.room_max_people as number,
      maxModerators: s.room_max_moderators as number, micMinLevel: s.mic_min_level as number, blockedWords: s.blocked_words as string[],
    };
  }

  /** Every change to a room goes through here: one at a time per room, then the phones are told. */
  async change<R>(roomId: string, fn: (c: Change) => Promise<R>): Promise<R> {
    let out: Outgoing[] = [];
    const r = await this.db.tx(async (tx) => {
      out = [];
      return fn({ tx, room: await this.lock(tx, roomId), out });
    });
    await this.live.publish([...out, { roomId, refresh: true }]);
    return r;
  }
  private async lock(tx: Sql, roomId: string) {
    const room = await tx.one('SELECT * FROM rooms WHERE id = $1 FOR UPDATE', [roomId]);
    if (!room || room.status === 'closed') throw notFound('Room');
    return room;
  }
  private async rank(tx: Sql, room: Row, userId: string) {
    if (room.owner_id === userId) return OWNER;
    return (await tx.one(`SELECT 1 FROM room_members WHERE room_id = $1 AND user_id = $2 AND role = 'moderator'`, [room.id, userId])) ? MODERATOR : MEMBER;
  }
  private async present(tx: Sql, roomId: string, userId: string) {
    return !!(await tx.one('SELECT 1 FROM room_visits WHERE room_id = $1 AND user_id = $2 AND left_at IS NULL', [roomId, userId]));
  }
  private async mustBePresent(tx: Sql, roomId: string, userId: string) {
    if (!(await this.present(tx, roomId, userId))) throw forbidden('not_in_room', 'Join the room first.');
  }

  // ---- Finding rooms

  /** Invite-only rooms appear only to people who may enter them. */
  list(userId: string, q: { category?: string; sort?: 'hot' | 'new'; q: string; offset: number; limit: number }) {
    const like = `%${q.q.replace(/[\\%_]/g, '\\$&')}%`;
    return this.db.query(
      `SELECT ${ROOM}, ${MY_ROLE} AS "myRole" FROM ${ROOM_FROM} LEFT JOIN room_members m ON m.room_id = r.id AND m.user_id = $1
       WHERE r.status = 'live' AND ($2::text IS NULL OR r.category = $2) AND ($3 = '' OR r.public_id::text = $3 OR r.title ILIKE $4) AND (r.visibility <> 'invite' OR ${MY_ROLE} IS NOT NULL OR ${IN_FAMILY('$1')})
       ORDER BY ${q.sort === 'new' ? '' : 'online DESC, '}r.live_since DESC, r.id LIMIT $5 OFFSET $6`, [userId, q.category ?? null, q.q, like, q.limit, q.offset]);
  }
  /** Rooms I own, moderate or was invited to, open or not. The room of my family is on the family's own page. */
  mine(userId: string) {
    return this.db.query(
      `SELECT ${ROOM}, ${MY_ROLE} AS "myRole"
       FROM ${ROOM_FROM} LEFT JOIN room_members m ON m.room_id = r.id AND m.user_id = $1
       WHERE r.status <> 'closed' AND r.family_id IS NULL AND ${MY_ROLE} IS NOT NULL ORDER BY r.owner_id = $1 DESC, r.live_since DESC NULLS LAST, r.id LIMIT 50`, [userId]);
  }
  async layouts() { return (await this.db.query('SELECT seats FROM seat_layouts WHERE enabled ORDER BY seats')).map((r) => r.seats as number); }

  // ---- Creating and changing

  async create(ownerId: string, p: RoomPatch & { title: string; category: string; visibility: 'public' | 'password' | 'invite'; seatCount: number }, byAdmin?: (tx: Sql, room: { id: string }) => Promise<void>) {
    const hash = p.visibility === 'password' ? await this.passwordHash(p.password) : null;
    return this.db.tx(async (tx) => {
      // Serialises two requests from the same person.
      const u = await tx.one(`SELECT rooms_blocked_until > now() AS blocked, status FROM users WHERE id = $1 FOR NO KEY UPDATE`, [ownerId]);
      if (!u || u.status === 'deleted') throw notFound('User');
      if (!byAdmin) {
        if (u.blocked) throw forbidden('rooms_restricted', 'Your account may not use rooms right now.');
        if (await tx.one(`SELECT 1 FROM rooms WHERE owner_id = $1 AND status <> 'closed' AND family_id IS NULL`, [ownerId])) throw conflict('room_exists', 'You already have a room.');
        const s = await this.settings(tx);
        this.checkVisibility(s, p.visibility);
        refuseWords(s.blockedWords, p.title, p.announcement);
      }
      await this.checkLayout(tx, p.seatCount);
      const r = await this.insert(tx, ownerId, p, hash);
      await byAdmin?.(tx, r);
      return r;
    });
  }
  private async insert(tx: Sql, ownerId: string, p: RoomPatch & { title: string; category: string; visibility: string; seatCount: number }, hash: string | null, familyId: string | null = null) {
    const r = (await tx.one(
      `INSERT INTO rooms (title, category, owner_id, visibility, password_hash, announcement, seat_count, seat_permission, family_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id, public_id AS "publicId"`,
      [p.title, p.category, ownerId, p.visibility, hash, p.announcement ?? '', p.seatCount, p.seatPermission ?? 'open', familyId]))!;
    await tx.query('INSERT INTO microphone_seats (room_id, position) SELECT $1, generate_series(1, $2::int)', [r.id, p.seatCount]);
    await tx.query(`INSERT INTO room_members (room_id, user_id, role) VALUES ($1, $2, 'owner')`, [r.id, ownerId]);
    return r as { id: string; publicId: number };
  }

  // ---- The room of a family. The family is locked by the caller.

  /** Its owner is the owner of the family, and the elders are moderators. It comes on top of the owner's own room. */
  async createForFamily(tx: Sql, family: Row, visibility: 'public' | 'invite') {
    if ((await tx.one('SELECT rooms_blocked_until > now() AS blocked FROM users WHERE id = $1', [family.owner_id]))!.blocked) throw forbidden('rooms_restricted', 'Your account may not use rooms right now.');
    if (await tx.one(`SELECT 1 FROM rooms WHERE family_id = $1 AND status <> 'closed'`, [family.id])) throw conflict('family_room_exists', 'This family already has a room.');
    this.checkVisibility(await this.settings(tx), visibility);
    const seats = (await tx.one('SELECT seats FROM seat_layouts WHERE enabled ORDER BY abs(seats - 9), seats LIMIT 1'))?.seats as number | undefined;
    if (!seats) throw bad('seat_count', 'This number of microphones is not available.');
    const r = await this.insert(tx, family.owner_id, { title: family.name, category: 'family', visibility, seatCount: seats }, null, family.id);
    await tx.query(`INSERT INTO room_members (room_id, user_id, role) SELECT $1, user_id, 'moderator' FROM family_members WHERE family_id = $2 AND role = 'elder'`, [r.id, family.id]);
    return r;
  }
  private familyRoom(tx: Sql, familyId: string) { return tx.one(`SELECT * FROM rooms WHERE family_id = $1 AND status <> 'closed' FOR UPDATE`, [familyId]); }
  /** The family is suspended (its room is emptied) or closed (its room ends too). A locked room stays locked for the administrators. */
  async endFamilyRoom(tx: Sql, out: Outgoing[], familyId: string, forGood: boolean) {
    const room = await this.familyRoom(tx, familyId);
    if (!room || room.status === 'locked') return;
    await this.empty({ tx, room, out }, 'closed');
    if (forGood) await tx.query(`UPDATE rooms SET status = 'closed', live_since = NULL WHERE id = $1`, [room.id]);
    out.push({ roomId: room.id, refresh: true });
  }
  /** Somebody is no longer in the family: a room for members only is not for them any more. */
  async leftFamily(tx: Sql, out: Outgoing[], familyId: string, userId: string, reason: LeaveReason) {
    const room = await this.familyRoom(tx, familyId);
    if (!room) return;
    await tx.query(`UPDATE room_members SET role = 'member', invited = false WHERE room_id = $1 AND user_id = $2 AND role <> 'owner'`, [room.id, userId]);
    if (room.visibility === 'invite') await this.exit({ tx, room, out }, userId, reason);
    out.push({ roomId: room.id, refresh: true });
  }
  private checkVisibility(s: { publicRooms: boolean; privateRooms: boolean }, v: string) {
    if (!(v === 'public' ? s.publicRooms : s.privateRooms)) throw forbidden('room_type_disabled', 'This kind of room is not available right now.');
  }
  private async checkLayout(tx: Sql, seats: number) {
    if (!(await tx.one('SELECT 1 FROM seat_layouts WHERE seats = $1 AND enabled', [seats]))) throw bad('seat_count', 'This number of microphones is not available.');
  }
  private passwordHash(p?: string) {
    if (!p) throw bad('password_required', 'Set a room password.');
    // Lighter than for accounts: a room password is shared with guests, and guesses are limited.
    return hashPassword(p, 2 ** 14);
  }

  /** userId null: an administrator, who may change everything. */
  async update(roomId: string, userId: string | null, p: RoomPatch, also?: (c: Change) => Promise<void>) {
    const hash = p.password ? await this.passwordHash(p.password) : null;
    await this.change(roomId, async (c) => {
      const { tx, room } = c;
      if (userId) {
        const rank = await this.rank(tx, room, userId);
        if (rank < MODERATOR || (rank < OWNER && Object.keys(p).some((k) => !MODERATOR_MAY.includes(k)))) throw forbidden('owner_only', 'Only the room owner can do this.');
        await mustOwn(tx, userId, p.coverUrl, p.backgroundUrl);
        const s = await this.settings(tx);
        if (p.visibility && p.visibility !== room.visibility) this.checkVisibility(s, p.visibility);
        refuseWords(s.blockedWords, p.title, p.announcement);
      }
      const visibility = p.visibility ?? room.visibility;
      if (visibility === 'password' && !hash && !room.password_hash) throw bad('password_required', 'Set a room password.');
      if (hash && visibility !== 'password') throw bad('password_not_used', 'Only password rooms have a password.');
      if (p.seatCount && p.seatCount !== room.seat_count) {
        await this.checkLayout(tx, p.seatCount);
        if (await tx.one('SELECT 1 FROM microphone_seats WHERE room_id = $1 AND position > $2 AND user_id IS NOT NULL', [roomId, p.seatCount])) throw conflict('seats_busy', 'Clear the last microphones first.');
        await tx.query('DELETE FROM microphone_seats WHERE room_id = $1 AND position > $2', [roomId, p.seatCount]);
        await tx.query('INSERT INTO microphone_seats (room_id, position) SELECT $1, generate_series(1, $2::int) ON CONFLICT DO NOTHING', [roomId, p.seatCount]);
      }
      await tx.query(
        `UPDATE rooms SET title = coalesce($2, title), category = coalesce($3, category), announcement = coalesce($4, announcement), visibility = $5,
           password_hash = CASE WHEN $5 = 'password' THEN coalesce($6, password_hash) END, seat_count = coalesce($7, seat_count), seat_permission = coalesce($8, seat_permission),
           cover_url = coalesce($9, cover_url), background_url = coalesce($10, background_url) WHERE id = $1`,
        [roomId, p.title ?? null, p.category ?? null, p.announcement ?? null, visibility, hash, p.seatCount ?? null, p.seatPermission ?? null, p.coverUrl ?? null, p.backgroundUrl ?? null]);
      await also?.(c);
    });
  }

  /** Ends a room for good. The owner can then make a new one. */
  close(roomId: string, userId: string | null, also?: (c: Change) => Promise<void>) {
    return this.change(roomId, async (c) => {
      if (userId && c.room.owner_id !== userId) throw forbidden('owner_only', 'Only the room owner can do this.');
      if (userId && c.room.status === 'locked') throw forbidden('room_locked', 'This room was locked by Mehfil Live.');
      await this.empty(c, 'closed');
      await c.tx.query(`UPDATE rooms SET status = 'closed', live_since = NULL WHERE id = $1`, [roomId]);
      await also?.(c);
    });
  }

  /** The rooms of a deleted account. A locked one stays locked for the administrators. */
  async closeOwned(ownerId: string) {
    for (const r of await this.db.query(`SELECT id FROM rooms WHERE owner_id = $1 AND status IN ('idle','live')`, [ownerId])) await this.close(r.id, null);
  }

  // ---- Coming and going

  async join(userId: string, roomId: string, password?: string) {
    const before = await this.db.one('SELECT password_hash FROM rooms WHERE id = $1', [roomId]);
    let checked: string | null = null;
    if (password && before?.password_hash) {
      await this.limiter.hit(`roompw:${roomId}:${userId}`, 10, 600);
      if (await verifyPassword(password, before.password_hash)) checked = before.password_hash;
    }
    let out: Outgoing[] = [], banner: { type: string; [k: string]: unknown } | null = null;
    try {
      await this.db.tx(async (tx) => {
        [out, banner] = [[], null];
        const u = (await tx.one(
          `SELECT u.rooms_blocked_until > now() AS blocked, ${PERSON} AS person, ${HIDDEN} AS hidden, ${HAS('u.id', 'globalEntryBanner')} AS everywhere,
             (SELECT ${ITEM('entrance_effects', 'i.entrance_effect_id')} FROM inventory i WHERE i.user_id = u.id AND i.equipped AND i.entrance_effect_id IS NOT NULL AND i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > now())) AS entrance
           FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1 FOR NO KEY UPDATE OF u`, [userId]))!;
        if (u.blocked) throw forbidden('rooms_restricted', 'Your account may not use rooms right now.');
        const old = (await tx.one('SELECT room_id FROM room_visits WHERE user_id = $1 AND left_at IS NULL', [userId]))?.room_id as string | undefined;
        // Both rooms are locked in a fixed order, so two people swapping rooms cannot block each other.
        const rows = await tx.query('SELECT * FROM rooms WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE', [old ? [old, roomId] : [roomId]]);
        const room = rows.find((r) => r.id === roomId);
        if (!room || room.status === 'closed') throw notFound('Room');
        if (old === roomId) { await tx.query('UPDATE room_visits SET seen_at = now() WHERE user_id = $1 AND left_at IS NULL', [userId]); return; }
        await this.mayEnter(tx, room, userId, checked);
        if (old) { await this.exit({ tx, room: rows.find((r) => r.id === old)!, out }, userId, 'elsewhere'); out.push({ roomId: old, refresh: true }); }
        await tx.query('INSERT INTO room_visits (room_id, user_id) VALUES ($1, $2)', [roomId, userId]);
        if (room.status === 'idle') await tx.query(`UPDATE rooms SET status = 'live', live_since = now() WHERE id = $1`, [roomId]);
        if (!u.hidden) out.push({ roomId, event: { type: 'joined', person: u.person, entrance: u.entrance } });
        out.push({ roomId, refresh: true });
        banner = u.everywhere && !u.hidden && room.visibility === 'public' ? { type: 'entry_banner', person: u.person, room: { id: roomId, publicId: room.public_id, title: room.title } } : null;
      });
    } catch (e) {
      if (isDuplicate(e, 'room_visits_one_open')) throw conflict('try_again', 'Please try again.');
      throw e;
    }
    // Redis remembers the last one; without Redis nobody would receive it anyway.
    if (banner && await this.limiter.redis.set(`entry_banner:${userId}`, 1, 'EX', ENTRY_BANNER_SECONDS, 'NX').catch(() => null)) out.push({ everywhere: true, event: banner });
    await this.live.publish(out);
    return this.view(roomId, userId);
  }
  private async mayEnter(tx: Sql, room: Row, userId: string, checkedHash: string | null) {
    if (room.status === 'locked') throw forbidden('room_locked', 'This room was locked by Mehfil Live.');
    const m = await tx.one('SELECT role, invited, banned_until > now() AS banned FROM room_members WHERE room_id = $1 AND user_id = $2', [room.id, userId]);
    const family = room.family_id && (await tx.one('SELECT f.status, EXISTS (SELECT 1 FROM family_members WHERE family_id = f.id AND user_id = $2) AS member FROM families f WHERE f.id = $1', [room.family_id, userId]));
    if (family && family.status !== 'active') throw forbidden('family_suspended', 'This family was suspended by Mehfil Live.');
    if (room.owner_id === userId || m?.role === 'moderator') return;
    if (m?.banned || (await tx.one('SELECT 1 FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2', [room.owner_id, userId]))) throw forbidden('room_banned', 'You were removed from this room.');
    if (!m?.invited && !family?.member) {
      if (room.visibility === 'invite') throw forbidden('invite_only', 'This room is only for invited people.');
      if (room.visibility === 'password' && checkedHash !== room.password_hash) throw forbidden('wrong_room_password', 'Wrong room password.');
    }
    // Any member opens the room of the family.
    if (room.status === 'idle' && !family?.member) throw conflict('room_not_open', 'The owner has not opened this room yet.');
    const n = (await tx.one('SELECT count(*)::int AS n FROM room_visits WHERE room_id = $1 AND left_at IS NULL', [room.id]))!.n;
    const { maxPeople } = await this.settings(tx);
    if (n >= maxPeople && !(n < maxPeople + FULL_ROOM_EXTRA && (await tx.one(`SELECT ${HAS('$1', 'enterFullRooms')} AS yes`, [userId]))!.yes)) throw conflict('room_full', 'This room is full.');
  }

  /** Full state for somebody in the room. */
  async view(roomId: string, userId: string) {
    await this.mustBePresent(this.db, roomId, userId);
    return roomState(this.db, roomId);
  }
  async people(roomId: string, userId: string) {
    await this.mustBePresent(this.db, roomId, userId);
    const room = (await this.db.one('SELECT id, owner_id FROM rooms WHERE id = $1', [roomId]))!, manager = (await this.rank(this.db, room, userId)) >= MODERATOR;
    return this.db.query(
      `SELECT ${PERSON} AS person, coalesce(m.role, 'member') AS role, ${HIDDEN} AS hidden, coalesce(m.chat_muted_until > now(), false) AS "chatMuted" FROM room_visits v JOIN users u ON u.id = v.user_id JOIN profiles p ON p.user_id = u.id
       LEFT JOIN room_members m ON m.room_id = v.room_id AND m.user_id = v.user_id
       WHERE v.room_id = $1 AND v.left_at IS NULL
         AND ($2 OR u.id = $3 OR m.role IN ('owner', 'moderator') OR NOT ${HIDDEN} OR EXISTS (SELECT 1 FROM microphone_seats s WHERE s.room_id = v.room_id AND s.user_id = u.id))
       ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'moderator' THEN 1 ELSE 2 END, ${HAS('u.id', 'listFirst')} DESC, v.joined_at LIMIT 200`, [roomId, manager, userId]);
  }
  async gifts(roomId: string, userId: string) {
    await this.mustBePresent(this.db, roomId, userId);
    return roomGifts(this.db, roomId);
  }
  async banned(roomId: string, userId: string) {
    const room = await this.db.one(`SELECT id, owner_id FROM rooms WHERE id = $1 AND status <> 'closed'`, [roomId]);
    if (!room) throw notFound('Room');
    if ((await this.rank(this.db, room, userId)) < MODERATOR) throw forbidden('moderators_only', 'Only the room owner and moderators can do this.');
    return this.db.query(
      `SELECT ${PERSON} AS person, m.banned_until AS until FROM room_members m JOIN users u ON u.id = m.user_id JOIN profiles p ON p.user_id = u.id WHERE m.room_id = $1 AND m.banned_until > now() ORDER BY m.banned_until DESC LIMIT 200`, [roomId]);
  }

  async leave(userId: string, roomId: string, reason: LeaveReason = 'left', onlyIfAway = false) {
    try { await this.change(roomId, (c) => this.exit(c, userId, reason, onlyIfAway)); }
    catch (e) { if (!(e instanceof AppError && e.getStatus() === 404)) throw e; } // The room is closed, so everybody has left.
  }
  /** Takes a person out of whatever room they are in, such as after an account ban. */
  async evict(userId: string, reason: LeaveReason = 'blocked') {
    const v = await this.db.one('SELECT room_id FROM room_visits WHERE user_id = $1 AND left_at IS NULL', [userId]);
    if (v) await this.leave(userId, v.room_id, reason);
  }
  /** Ends the stay of people whose phones have gone silent. Several servers may run this together. */
  async sweep() {
    for (const v of await this.db.query(`SELECT user_id, room_id FROM room_visits WHERE left_at IS NULL AND seen_at < now() - ${AWAY} LIMIT 500`)) await this.leave(v.user_id, v.room_id, 'timeout', true);
  }

  async exit(c: Change, userId: string, reason: LeaveReason, onlyIfAway = false) {
    const v = await c.tx.one(
      `UPDATE room_visits SET left_at = CASE WHEN $3 THEN seen_at ELSE now() END WHERE user_id = $1 AND room_id = $2 AND left_at IS NULL AND (NOT $3 OR seen_at < now() - ${AWAY}) RETURNING id`, [userId, c.room.id, onlyIfAway]);
    if (!v) return false;
    await this.freeSeats(c, userId, v.id);
    await c.tx.query('DELETE FROM mic_requests WHERE room_id = $1 AND user_id = $2', [c.room.id, userId]);
    await c.tx.query(`UPDATE rooms SET status = 'idle', live_since = NULL WHERE id = $1 AND status = 'live' AND NOT EXISTS (SELECT 1 FROM room_visits WHERE room_id = $1 AND left_at IS NULL)`, [c.room.id]);
    c.out.push({ roomId: c.room.id, userId, event: { type: 'left', reason } });
    return true;
  }
  /** Sends everybody out. */
  async empty(c: Change, reason: LeaveReason) {
    await this.freeSeats(c, null);
    await c.tx.query('UPDATE room_visits SET left_at = now() WHERE room_id = $1 AND left_at IS NULL', [c.room.id]);
    await c.tx.query('DELETE FROM mic_requests WHERE room_id = $1', [c.room.id]);
    await c.tx.query(`UPDATE rooms SET status = 'idle', live_since = NULL WHERE id = $1 AND status = 'live'`, [c.room.id]);
    c.out.push({ roomId: c.room.id, event: { type: 'left', reason } });
  }
  /** Empties one person's seat, or all, and records the time. visitId: count only until that visit ended. */
  private freeSeats(c: Change, userId: string | null, visitId: number | null = null) {
    return c.tx.query(
      `WITH s AS (SELECT position, user_id, taken_at FROM microphone_seats WHERE room_id = $1 AND user_id IS NOT NULL AND ($2::uuid IS NULL OR user_id = $2)),
         f AS (UPDATE microphone_seats m SET user_id = NULL, taken_at = NULL, muted = false, muted_by_moderator = false FROM s WHERE m.room_id = $1 AND m.position = s.position)
       INSERT INTO mic_sessions (room_id, user_id, started_at, ended_at)
       SELECT $1, user_id, taken_at, greatest(taken_at, coalesce((SELECT left_at FROM room_visits WHERE id = $3), now())) FROM s RETURNING user_id`, [c.room.id, userId, visitId]);
  }

  // ---- Microphones

  async seat(roomId: string, userId: string, a: SeatAction) {
    await this.change(roomId, async (c) => {
      const { tx, room } = c;
      await this.mustBePresent(tx, roomId, userId);
      const rank = await this.rank(tx, room, userId), manager = rank >= MODERATOR;
      const asked = (kind: string, who: string) => tx.one('DELETE FROM mic_requests WHERE room_id = $1 AND user_id = $2 AND kind = $3 RETURNING 1', [roomId, who, kind]);
      switch (a.action) {
        case 'take': {
          const seated = await tx.one('SELECT 1 FROM microphone_seats WHERE room_id = $1 AND user_id = $2', [roomId, userId]);
          // Somebody already speaking may change place in any kind of room.
          if (!manager && !seated && room.seat_permission !== 'open') throw forbidden('mic_by_request', 'Ask for the microphone first.');
          return this.sit(c, userId, a.position, manager);
        }
        case 'accept_invite':
          if (!(await asked('invite', userId))) throw conflict('invite_gone', 'This invitation is no longer open.');
          return this.sit(c, userId, null, true);
        case 'request':
          if (room.seat_permission === 'moderators' && !manager) throw forbidden('mic_by_invite', 'In this room moderators choose who speaks.');
          if (await tx.one('SELECT 1 FROM microphone_seats WHERE room_id = $1 AND user_id = $2', [roomId, userId])) return;
          await this.mayTalk(tx, userId, manager);
          await tx.query(`INSERT INTO mic_requests (room_id, user_id, kind) VALUES ($1, $2, 'request') ON CONFLICT DO NOTHING`, [roomId, userId]);
          return;
        case 'cancel_request': await tx.query('DELETE FROM mic_requests WHERE room_id = $1 AND user_id = $2', [roomId, userId]); return;
        case 'leave': await this.freeSeats(c, userId); return;
        case 'mute': await tx.query('UPDATE microphone_seats SET muted = true WHERE room_id = $1 AND user_id = $2', [roomId, userId]); return;
        case 'unmute': {
          const s = await tx.one('SELECT muted_by_moderator FROM microphone_seats WHERE room_id = $1 AND user_id = $2', [roomId, userId]);
          if (s?.muted_by_moderator) throw forbidden('muted_by_moderator', 'A moderator muted your microphone.');
          await tx.query('UPDATE microphone_seats SET muted = false WHERE room_id = $1 AND user_id = $2', [roomId, userId]);
          return;
        }
      }
      if (!manager) throw forbidden('moderators_only', 'Only the room owner and moderators can do this.');
      switch (a.action) {
        case 'lock': case 'unlock': return this.lockSeat(c, a.position, a.action === 'lock');
        case 'mute_user': case 'unmute_user': case 'remove':
          await this.mustOutrank(c, rank, userId, a.userId);
          return this.controlSpeaker(c, a.userId, a.action);
        case 'invite':
          if (!(await this.present(tx, roomId, a.userId))) throw conflict('not_here', 'This person is not in the room.');
          if (await tx.one('SELECT 1 FROM microphone_seats WHERE room_id = $1 AND user_id = $2', [roomId, a.userId])) return;
          await tx.query(`INSERT INTO mic_requests (room_id, user_id, kind) VALUES ($1, $2, 'invite') ON CONFLICT (room_id, user_id) DO UPDATE SET kind = 'invite', created_at = now()`, [roomId, a.userId]);
          return;
        case 'accept':
          if (!(await asked('request', a.userId))) throw conflict('request_gone', 'This request is no longer open.');
          return this.sit(c, a.userId, null, true);
        case 'decline': await tx.query('DELETE FROM mic_requests WHERE room_id = $1 AND user_id = $2', [roomId, a.userId]); return;
      }
    });
  }
  private async mustOutrank(c: Change, rank: number, actor: string, target: string) {
    if (actor === target || rank <= (await this.rank(c.tx, c.room, target))) throw forbidden('not_allowed_on_person', 'You cannot do this to this person.');
  }
  private async mayTalk(tx: Sql, userId: string, allowed: boolean) {
    if (allowed) return;
    const min = (await this.settings(tx)).micMinLevel, level = (await tx.one('SELECT level FROM profiles WHERE user_id = $1', [userId]))!.level;
    if (level < min) throw forbidden('level_too_low', `Reach level ${min} to use the microphone.`);
  }
  /** position null: the first free seat after the owner's. */
  private async sit(c: Change, userId: string, position: number | null, allowed: boolean) {
    const seats = await c.tx.query('SELECT * FROM microphone_seats WHERE room_id = $1 ORDER BY position', [c.room.id]);
    const mine = seats.find((s) => s.user_id === userId), to = position ? seats.find((s) => s.position === position) : seats.find((s) => !s.user_id && !s.locked && s.position > 1);
    if (!to) throw position ? notFound('Microphone') : conflict('no_free_seat', 'All microphones are in use.');
    if (to.user_id === userId) return;
    if (to.user_id) throw conflict('seat_taken', 'Somebody is already using this microphone.');
    if (to.locked) throw forbidden('seat_locked', 'This microphone is locked.');
    if (to.position === 1 && !allowed) throw forbidden('seat_reserved', 'This microphone is for the room owner.');
    await this.mayTalk(c.tx, userId, allowed || !!mine);
    if (mine) await c.tx.query('UPDATE microphone_seats SET user_id = NULL, taken_at = NULL, muted = false, muted_by_moderator = false WHERE room_id = $1 AND position = $2', [c.room.id, mine.position]);
    await c.tx.query('UPDATE microphone_seats SET user_id = $3, taken_at = coalesce($4, now()), muted = $5, muted_by_moderator = $6 WHERE room_id = $1 AND position = $2',
      [c.room.id, to.position, userId, mine?.taken_at ?? null, mine?.muted ?? false, mine?.muted_by_moderator ?? false]);
    await c.tx.query('DELETE FROM mic_requests WHERE room_id = $1 AND user_id = $2', [c.room.id, userId]);
  }
  async lockSeat(c: Change, position: number, locked: boolean) {
    const s = await c.tx.one('SELECT user_id FROM microphone_seats WHERE room_id = $1 AND position = $2', [c.room.id, position]);
    if (!s) throw notFound('Microphone');
    if (locked && s.user_id) throw conflict('seat_taken', 'Somebody is already using this microphone.');
    await c.tx.query('UPDATE microphone_seats SET locked = $3 WHERE room_id = $1 AND position = $2', [c.room.id, position, locked]);
  }
  async controlSpeaker(c: Change, userId: string, action: 'mute_user' | 'unmute_user' | 'remove') {
    const done = action === 'remove' ? await this.freeSeats(c, userId)
      : await c.tx.query('UPDATE microphone_seats SET muted = $3, muted_by_moderator = $3 WHERE room_id = $1 AND user_id = $2 RETURNING 1', [c.room.id, userId, action === 'mute_user']);
    if (!done.length) throw conflict('not_speaking', 'This person is not on a microphone.');
  }

  /** Lets one phone into the room's voice channel. Only people on a microphone may send sound. */
  async voicePass(roomId: string, userId: string) {
    const { AGORA_APP_ID: appId, AGORA_APP_CERTIFICATE: certificate } = this.config;
    if (!appId || !certificate) throw new AppError(503, 'not_configured', 'Voice is not set up yet.');
    const v = await this.db.one(
      `SELECT u.public_id AS uid, EXISTS (SELECT 1 FROM microphone_seats s WHERE s.room_id = v.room_id AND s.user_id = v.user_id) AS speaker
       FROM room_visits v JOIN users u ON u.id = v.user_id WHERE v.room_id = $1 AND v.user_id = $2 AND v.left_at IS NULL`, [roomId, userId]);
    if (!v) throw forbidden('not_in_room', 'Join the room first.');
    const token = agora.RtcTokenBuilder.buildTokenWithUid(appId, certificate, roomId, v.uid, v.speaker ? agora.RtcRole.PUBLISHER : agora.RtcRole.SUBSCRIBER, VOICE_SECONDS, VOICE_SECONDS);
    return { appId, token, channel: roomId, uid: v.uid as number, speaker: v.speaker as boolean, expiresInSeconds: VOICE_SECONDS };
  }

  // ---- People

  /** userId null: an administrator. */
  person(roomId: string, userId: string | null, target: string, action: PersonAction, also?: (c: Change) => Promise<void>) {
    return this.change(roomId, async (c) => {
      const { tx, room } = c, rank = userId ? await this.rank(tx, room, userId) : ADMIN;
      if (rank < MODERATOR) throw forbidden('moderators_only', 'Only the room owner and moderators can do this.');
      if (action.endsWith('_moderator') && rank < OWNER) throw forbidden('owner_only', 'Only the room owner can do this.');
      await this.mustOutrank(c, rank, userId ?? '', target);
      const known = await tx.one(`SELECT 1 FROM users WHERE id = $1 AND status <> 'deleted'`, [target]);
      if (!known) throw notFound('User');
      if ((action === 'kick' && rank < ADMIN || action === 'ban' && rank < OWNER) && (await tx.one(`SELECT ${HAS('$1', 'kickProtection')} AS yes`, [target]))!.yes) {
        throw forbidden('kick_protected', action === 'kick' ? 'This SVIP member cannot be kicked. The room owner can ban them.' : 'Only the room owner can ban this SVIP member.');
      }
      const member = (set: string) => tx.query(`INSERT INTO room_members (room_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [roomId, target])
        .then(() => tx.query(`UPDATE room_members SET ${set} WHERE room_id = $1 AND user_id = $2`, [roomId, target]));
      switch (action) {
        // A kick keeps the person out for ten minutes; a ban until it is lifted.
        case 'kick': await member(`banned_until = greatest(banned_until, now() + interval '10 minutes')`); await this.exit(c, target, 'kicked'); break;
        case 'ban': await member(`banned_until = now() + interval '100 years', invited = false, role = 'member'`); await this.exit(c, target, 'banned'); break;
        case 'unban': await member('banned_until = NULL'); break;
        case 'mute_chat': await member(`chat_muted_until = now() + interval '100 years'`); break;
        case 'unmute_chat': await member('chat_muted_until = NULL'); break;
        case 'make_moderator': {
          const n = (await tx.one(`SELECT count(*)::int AS n FROM room_members WHERE room_id = $1 AND role = 'moderator' AND user_id <> $2`, [roomId, target]))!.n, max = (await this.settings(tx)).maxModerators + (await tx.one(`SELECT ${EXTRA_MODERATORS('$1')} AS n`, [room.owner_id]))!.n;
          if (n >= max) throw conflict('too_many_moderators', `A room can have ${max} moderators.`);
          await member(`role = 'moderator', banned_until = NULL, chat_muted_until = NULL`); break;
        }
        case 'remove_moderator': await member(`role = 'member'`); break;
      }
      await also?.(c);
    });
  }
  /** Lets a person into an invite-only or password room, and tells them. */
  invite(roomId: string, userId: string, publicId: number) {
    return this.change(roomId, async ({ tx, room }) => {
      if ((await this.rank(tx, room, userId)) < MODERATOR) throw forbidden('moderators_only', 'Only the room owner and moderators can do this.');
      const u = await tx.one(
        `SELECT u.id, ${PERSON} AS person FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.public_id = $1 AND u.status = 'active'
           AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = u.id AND b.blocked_id = $2)`, [publicId, userId]);
      if (!u) throw notFound('User');
      if (await tx.one('SELECT 1 FROM room_members WHERE room_id = $1 AND user_id = $2 AND banned_until > now()', [roomId, u.id])) throw conflict('banned_here', 'This person is banned from the room.');
      const isNew = await tx.one(
        `INSERT INTO room_members AS m (room_id, user_id, invited) VALUES ($1, $2, true) ON CONFLICT (room_id, user_id) DO UPDATE SET invited = true WHERE NOT m.invited RETURNING 1`, [roomId, u.id]);
      if (isNew) {
        const by = (await tx.one('SELECT display_name AS name FROM profiles WHERE user_id = $1', [userId]))!.name as string;
        await notify(tx, u.id, 'room_invite', { en: { title: room.title, body: `${by} invited you to this room.` }, ur: { title: room.title, body: `${by} نے آپ کو اس کمرے میں بلایا ہے۔` } }, { roomId, by: userId });
      }
      return u.person;
    });
  }

  // ---- Chat

  async say(roomId: string, userId: string, body: string) {
    await this.limiter.hit(`roomchat:${userId}`, 15, 20);
    const s = await this.settings(this.db);
    refuseWords(s.blockedWords, body);
    const p = await this.db.one(
      `SELECT u.messaging_blocked_until > now() AS restricted, m.chat_muted_until > now() AS muted FROM room_visits v JOIN users u ON u.id = v.user_id
       LEFT JOIN room_members m ON m.room_id = v.room_id AND m.user_id = v.user_id WHERE v.room_id = $1 AND v.user_id = $2 AND v.left_at IS NULL`, [roomId, userId]);
    if (!p) throw forbidden('not_in_room', 'Join the room first.');
    if (p.restricted) throw forbidden('messaging_restricted', 'Your account may not send messages right now.');
    if (p.muted) throw forbidden('chat_muted', 'A moderator stopped your messages in this room.');
    const message = (await this.db.one(
      `WITH m AS (INSERT INTO messages (room_id, sender_id, body) VALUES ($1, $2, $3) RETURNING *) SELECT ${MESSAGE} FROM m JOIN users u ON u.id = m.sender_id JOIN profiles p ON p.user_id = u.id`, [roomId, userId, body]))!;
    await this.live.publish([{ roomId, event: { type: 'message', message } }]);
    return message;
  }
  /** Not kept: phones show it over the person's seat and forget it. */
  async emoji(roomId: string, userId: string, emoji: (typeof EMOJI)[number]) {
    await this.limiter.hit(`emoji:${userId}`, 20, 30);
    const p = await this.db.one(
      `SELECT ${PERSON} AS person, m.chat_muted_until > now() AS muted FROM room_visits v JOIN users u ON u.id = v.user_id JOIN profiles p ON p.user_id = u.id
       LEFT JOIN room_members m ON m.room_id = v.room_id AND m.user_id = v.user_id WHERE v.room_id = $1 AND v.user_id = $2 AND v.left_at IS NULL`, [roomId, userId]);
    if (!p) throw forbidden('not_in_room', 'Join the room first.');
    if (p.muted) throw forbidden('chat_muted', 'A moderator stopped your messages in this room.');
    await this.live.publish([{ roomId, event: { type: 'emoji', person: p.person, emoji } }]);
  }
  /** The writer, or somebody ranked above them. The row stays for reports. */
  async unsay(roomId: string, userId: string, messageId: number) {
    const m = await this.db.one('SELECT m.sender_id, r.id, r.owner_id FROM messages m JOIN rooms r ON r.id = m.room_id WHERE m.id = $1 AND m.room_id = $2 AND m.deleted_at IS NULL', [messageId, roomId]);
    if (!m) throw notFound('Message');
    if (m.sender_id !== userId && (await this.rank(this.db, m, userId)) <= (await this.rank(this.db, m, m.sender_id))) throw forbidden('moderators_only', 'Only the room owner and moderators can do this.');
    await this.db.query('UPDATE messages SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL', [messageId]);
    await this.live.publish([{ roomId, event: { type: 'message_deleted', id: messageId } }]);
  }
}
