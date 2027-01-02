import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, Perm, type AdminCtx } from '../common/access.js';
import { Db } from '../common/db.js';
import { conflict, notFound } from '../common/errors.js';
import { roomFields } from '../rooms/rooms.controller.js';
import { CATEGORIES, PERSON_ACTIONS, Rooms, type Change } from '../rooms/rooms.service.js';
import { PERSON, ROOM, ROOM_FROM, recentMessages, roomState } from '../rooms/snapshot.js';
import { audit } from './audit.js';

const uuid = z.uuid(), id = { schema: uuid };
const reason = z.string().trim().min(5).max(500);
const search = z.object({
  q: z.string().trim().max(60).default(''), status: z.enum(['idle', 'live', 'locked', 'closed']).optional(), category: z.enum(CATEGORIES).optional(), reported: z.enum(['true', 'false']).default('false'),
  page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25),
});
const publicId = z.number().int().positive();
const image = z.union([z.literal(''), z.url({ protocol: /^https$/ }).max(500)]);
const create = z.object({ ownerPublicId: publicId, title: roomFields.title, category: roomFields.category, visibility: roomFields.visibility, password: roomFields.password.optional(), seatCount: roomFields.seatCount, seatPermission: roomFields.seatPermission.default('open'), reason }).strict();
const update = z.object({ ...roomFields, coverUrl: image, backgroundUrl: image }).partial().extend({ reason }).strict();
const status = z.object({ action: z.enum(['lock', 'unlock', 'close']), reason }).strict();
const owner = z.object({ publicId, reason }).strict();
const person = z.object({ publicId, action: z.enum(PERSON_ACTIONS), reason }).strict();
const seat = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['lock', 'unlock']), position: z.number().int().min(1).max(32), reason }).strict(),
  z.object({ action: z.enum(['mute_user', 'unmute_user', 'remove']), userId: uuid, reason }).strict(),
]);
const layouts = z.object({ enabled: z.array(z.number().int()).min(1), reason }).strict();
const settings = z.object({
  publicRoomsEnabled: z.boolean(), privateRoomsEnabled: z.boolean(), maxPeople: z.number().int().min(10).max(5000), maxModerators: z.number().int().min(0).max(50), micMinLevel: z.number().int().min(1).max(100),
  blockedWords: z.array(z.string().trim().min(2).max(40)).max(500), reason,
}).strict();
const KEYS = { publicRoomsEnabled: 'public_rooms_enabled', privateRoomsEnabled: 'private_rooms_enabled', maxPeople: 'room_max_people', maxModerators: 'room_max_moderators', micMinLevel: 'mic_min_level', blockedWords: 'blocked_words' } as const;

@ApiTags('Admin: rooms')
@Controller('v1/admin/rooms')
export class AdminRoomsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Rooms) private readonly rooms: Rooms) {}

  private userId = async (n: number) => {
    const u = await this.db.one(`SELECT id FROM users WHERE public_id = $1 AND status <> 'deleted'`, [n]);
    if (!u) throw notFound('User');
    return u.id as string;
  };
  /** Saved in the same transaction as the change. */
  private log = (a: AdminCtx, action: string, detail: object, why: string) => ({ tx, room }: Change) => audit(tx, a, `room.${action}`, { type: 'room', id: room.id }, detail, why).then(() => {});

  @Get() @Perm('rooms.read')
  async list(@Query({ schema: search }) s: z.output<typeof search>) {
    const args = [s.q, `%${s.q.replace(/[\\%_]/g, '\\$&')}%`, s.status ?? null, s.category ?? null, s.reported === 'true'];
    const reports = `(SELECT count(*)::int FROM reports x WHERE x.target_room_id = r.id AND x.status <> 'closed')`;
    const where = `($1 = '' OR r.public_id::text = $1 OR u.public_id::text = $1 OR r.title ILIKE $2 OR p.display_name ILIKE $2 OR u.username::text ILIKE $2) AND ($3::text IS NULL OR r.status = $3) AND ($4::text IS NULL OR r.category = $4) AND (NOT $5 OR ${reports} > 0)`;
    const [rows, total] = await Promise.all([
      this.db.query(`SELECT ${ROOM}, r.created_at AS "createdAt", ${reports} AS "openReports" FROM ${ROOM_FROM} WHERE ${where} ORDER BY r.status = 'live' DESC, online DESC, r.created_at DESC, r.id LIMIT $6 OFFSET $7`, [...args, s.limit, (s.page - 1) * s.limit]),
      this.db.one(`SELECT count(*)::int AS n FROM ${ROOM_FROM} WHERE ${where}`, args),
    ]);
    return { total: total!.n as number, page: s.page, rooms: rows };
  }

  @Get('settings') @Perm('rooms.read')
  async settings() {
    const s = Object.fromEntries((await this.db.query('SELECT key, value FROM app_settings WHERE key = ANY($1)', [Object.values(KEYS)])).map((r) => [r.key, r.value]));
    return { ...Object.fromEntries(Object.entries(KEYS).map(([k, key]) => [k, s[key]])), layouts: await this.db.query('SELECT seats, enabled FROM seat_layouts ORDER BY seats') };
  }
  @Put('settings') @Perm('rooms.manage') @HttpCode(204)
  async setSettings(@Admin() a: AdminCtx, @Body({ schema: settings }) { reason: why, ...b }: z.output<typeof settings>) {
    await this.db.tx(async (tx) => {
      const before: Record<string, unknown> = {};
      for (const [k, key] of Object.entries(KEYS)) {
        const v = JSON.stringify(b[k as keyof typeof b]);
        before[key] = (await tx.one('SELECT value FROM app_settings WHERE key = $1 FOR UPDATE', [key]))!.value;
        await tx.query('UPDATE app_settings SET value = $2, updated_by = $3, updated_at = now() WHERE key = $1 AND value <> $2::jsonb', [key, v, a.id]);
      }
      await audit(tx, a, 'room.settings', { type: 'settings', id: 'rooms' }, { before, after: b }, why);
    });
  }
  /** Which microphone counts may be chosen. Rooms that already use a count keep it. */
  @Put('layouts') @Perm('rooms.manage') @HttpCode(204)
  async setLayouts(@Admin() a: AdminCtx, @Body({ schema: layouts }) b: z.output<typeof layouts>) {
    await this.db.tx(async (tx) => {
      const rows = await tx.query('UPDATE seat_layouts SET enabled = seats = ANY($1::int[]) RETURNING seats, enabled', [b.enabled]);
      if (!rows.some((r) => r.enabled)) throw conflict('seat_count', 'Keep at least one microphone count.');
      await audit(tx, a, 'room.layouts', { type: 'settings', id: 'seat_layouts' }, { enabled: b.enabled }, b.reason);
    });
  }

  @Post() @Perm('rooms.manage')
  async create(@Admin() a: AdminCtx, @Body({ schema: create }) { reason: why, ownerPublicId, ...b }: z.output<typeof create>) {
    return this.rooms.create(await this.userId(ownerPublicId), b, async (tx, r) => { await audit(tx, a, 'room.create', { type: 'room', id: r.id }, { ownerPublicId, title: b.title, visibility: b.visibility, seatCount: b.seatCount }, why); });
  }

  @Get(':id') @Perm('rooms.read')
  async detail(@Param('id', id) room: string) {
    const state = await roomState(this.db, room);
    if (!state) throw notFound('Room');
    const [people, moderators, banned, messages, visits] = await Promise.all([
      this.db.query(`SELECT ${PERSON} AS person, v.joined_at AS "joinedAt" FROM room_visits v JOIN users u ON u.id = v.user_id JOIN profiles p ON p.user_id = u.id WHERE v.room_id = $1 AND v.left_at IS NULL ORDER BY v.joined_at LIMIT 500`, [room]),
      this.db.query(`SELECT ${PERSON} AS person FROM room_members m JOIN users u ON u.id = m.user_id JOIN profiles p ON p.user_id = u.id WHERE m.room_id = $1 AND m.role = 'moderator' ORDER BY p.display_name`, [room]),
      this.db.query(`SELECT ${PERSON} AS person, m.banned_until AS until FROM room_members m JOIN users u ON u.id = m.user_id JOIN profiles p ON p.user_id = u.id WHERE m.room_id = $1 AND m.banned_until > now() ORDER BY m.banned_until DESC LIMIT 200`, [room]),
      recentMessages(this.db, room),
      this.db.one(`SELECT count(*)::int AS visits, count(DISTINCT user_id)::int AS people FROM room_visits WHERE room_id = $1`, [room]),
    ]);
    return { ...state, people, moderators, banned, messages, history: visits };
  }

  @Put(':id') @Perm('rooms.manage') @HttpCode(204)
  update(@Admin() a: AdminCtx, @Param('id', id) room: string, @Body({ schema: update }) { reason: why, ...b }: z.output<typeof update>) {
    const { password, ...shown } = b;
    return this.rooms.update(room, null, b, this.log(a, 'update', { ...shown, ...(password && { password: 'changed' }) }, why));
  }

  /** Lock: everyone leaves and nobody may enter until it is unlocked; the owner cannot make another room. Close: gone for good. */
  @Post(':id/status') @Perm('rooms.manage') @HttpCode(204)
  async status(@Admin() a: AdminCtx, @Param('id', id) room: string, @Body({ schema: status }) b: z.output<typeof status>) {
    const log = this.log(a, b.action, {}, b.reason);
    if (b.action === 'close') return this.rooms.close(room, null, log);
    await this.rooms.change(room, async (c) => {
      const locked = c.room.status === 'locked';
      if (locked === (b.action === 'lock')) throw conflict('no_change', locked ? 'This room is already locked.' : 'This room is not locked.');
      if (b.action === 'lock') await this.rooms.empty(c, 'locked');
      await c.tx.query(`UPDATE rooms SET status = $2, live_since = NULL WHERE id = $1`, [room, b.action === 'lock' ? 'locked' : 'idle']);
      await log(c);
    });
  }

  /** Gives the room to somebody else. The earlier owner becomes an ordinary member. */
  @Put(':id/owner') @Perm('rooms.manage') @HttpCode(204)
  async owner(@Admin() a: AdminCtx, @Param('id', id) room: string, @Body({ schema: owner }) b: z.output<typeof owner>) {
    const to = await this.userId(b.publicId);
    await this.rooms.change(room, async (c) => {
      if (c.room.owner_id === to) throw conflict('no_change', 'This person already owns the room.');
      if (c.room.family_id) throw conflict('family_room', 'This is the room of a family. Change the owner of the family instead.');
      await c.tx.query(`UPDATE room_members SET role = 'member' WHERE room_id = $1 AND role = 'owner'`, [room]);
      await c.tx.query(`INSERT INTO room_members (room_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT (room_id, user_id) DO UPDATE SET role = 'owner', banned_until = NULL, chat_muted_until = NULL`, [room, to]);
      await c.tx.query('UPDATE rooms SET owner_id = $2 WHERE id = $1', [room, to]);
      await this.log(a, 'owner', { from: c.room.owner_id, to }, b.reason)(c);
    });
  }

  @Post(':id/people') @Perm('rooms.manage') @HttpCode(204)
  async person(@Admin() a: AdminCtx, @Param('id', id) room: string, @Body({ schema: person }) b: z.output<typeof person>) {
    const target = await this.userId(b.publicId);
    await this.rooms.person(room, null, target, b.action, this.log(a, b.action, { userId: target }, b.reason));
  }
  @Post(':id/seats') @Perm('rooms.manage') @HttpCode(204)
  seat(@Admin() a: AdminCtx, @Param('id', id) room: string, @Body({ schema: seat }) b: z.output<typeof seat>) {
    return this.rooms.change(room, async (c) => {
      if ('position' in b) await this.rooms.lockSeat(c, b.position, b.action === 'lock'); else await this.rooms.controlSpeaker(c, b.userId, b.action);
      await this.log(a, `seat_${b.action}`, 'position' in b ? { position: b.position } : { userId: b.userId }, b.reason)(c);
    });
  }
  @Post(':id/messages/:messageId/delete') @Perm('rooms.manage') @HttpCode(204)
  async unsay(@Admin() a: AdminCtx, @Param('id', id) room: string, @Param('messageId', { schema: z.coerce.number().int().positive() }) message: number, @Body({ schema: z.object({ reason }).strict() }) b: { reason: string }) {
    await this.rooms.change(room, async (c) => {
      if (!(await c.tx.one('UPDATE messages SET deleted_at = now() WHERE id = $1 AND room_id = $2 AND deleted_at IS NULL RETURNING 1', [message, room]))) throw notFound('Message');
      c.out.push({ roomId: room, event: { type: 'message_deleted', id: message } });
      await this.log(a, 'message_delete', { message }, b.reason)(c);
    });
  }
}
