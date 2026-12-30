import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, BLOCKED, Perm, type AdminCtx } from '../common/access.js';
import { Db } from '../common/db.js';
import { notFound } from '../common/errors.js';
import { Wallets } from '../ledger/wallets.js';
import { Rooms } from '../rooms/rooms.service.js';
import { LEAVES_ROOM, moderate, moderation } from './moderate.js';

const uuid = z.uuid();
const search = z.object({
  q: z.string().trim().max(60).default(''), status: z.enum(['active', 'suspended', 'banned', 'deleted']).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25),
});
const ledgerQuery = z.object({ before: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(100).default(30), unit: z.enum(['coin', 'earning']).optional() });
const mask = (p: string | null) => p && `${p.slice(0, 4)}•••••${p.slice(-2)}`;

@ApiTags('Admin: users')
@Controller('v1/admin/users')
export class AdminUsersController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Wallets) private readonly wallets: Wallets, @Inject(Rooms) private readonly rooms: Rooms) {}

  /** Finds by ID number, username, display name, or phone when the role allows it. */
  @Get() @Perm('users.read')
  async list(@Admin() a: AdminCtx, @Query({ schema: search }) s: z.output<typeof search>) {
    const phones = a.permissions.includes('users.phone');
    const like = `%${s.q.replace(/[\\%_]/g, '\\$&')}%`;
    const where = `($1 = '' OR u.public_id::text = $1 OR u.username::text ILIKE $2 OR p.display_name ILIKE $2 OR ($3 AND length($1) >= 5 AND u.phone LIKE $2)) AND ($4::text IS NULL OR u.status = $4)`;
    const args = [s.q, like, phones, s.status ?? null];
    const [rows, total] = await Promise.all([
      this.db.query(
        `SELECT u.id, u.public_id AS "publicId", u.username, p.display_name AS "displayName", p.photo_url AS "photoUrl", u.phone, u.status, u.status_until AS "statusUntil", ${BLOCKED} AS blocked,
           u.verified_at IS NOT NULL AS verified, p.level, u.created_at AS "createdAt", u.last_seen_at AS "lastSeenAt"
         FROM users u JOIN profiles p ON p.user_id = u.id WHERE ${where} ORDER BY u.created_at DESC, u.id LIMIT $5 OFFSET $6`, [...args, s.limit, (s.page - 1) * s.limit]),
      this.db.one(`SELECT count(*)::int AS n FROM users u JOIN profiles p ON p.user_id = u.id WHERE ${where}`, args),
    ]);
    return { total: total!.n as number, page: s.page, users: rows.map((r) => ({ ...r, phone: phones ? r.phone : mask(r.phone) })) };
  }

  @Get(':id') @Perm('users.read')
  async detail(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string) {
    const u = await this.db.one(
      `SELECT u.id, u.public_id AS "publicId", u.username, u.phone, u.email, u.status, u.status_until AS "statusUntil", u.status_reason AS "statusReason", ${BLOCKED} AS blocked,
         u.messaging_blocked_until AS "messagingBlockedUntil", u.rooms_blocked_until AS "roomsBlockedUntil", u.verified_at AS "verifiedAt", u.last_seen_at AS "lastSeenAt", u.created_at AS "createdAt",
         p.display_name AS "displayName", p.bio, p.photo_url AS "photoUrl", p.country, p.gender, p.birth_date AS "birthDate", p.level, p.experience,
         ARRAY(SELECT provider FROM user_identities i WHERE i.user_id = u.id) AS "signInProviders",
         (SELECT max(vip_level) FROM memberships m WHERE m.user_id = u.id AND now() BETWEEN starts_at AND ends_at) AS "vipLevel",
         (SELECT max(svip_level) FROM memberships m WHERE m.user_id = u.id AND now() BETWEEN starts_at AND ends_at) AS "svipLevel",
         (SELECT f.name FROM family_members fm JOIN families f ON f.id = fm.family_id WHERE fm.user_id = u.id) AS family, (SELECT fm.family_id FROM family_members fm WHERE fm.user_id = u.id) AS "familyId",
         (SELECT count(*)::int FROM friendships x WHERE x.status = 'accepted' AND u.id IN (x.requester_id, x.addressee_id)) AS friends,
         (SELECT count(*)::int FROM golden_glory_collections g WHERE g.user_id = u.id) AS "goldenGloryGifts",
         EXISTS (SELECT 1 FROM golden_glory_completions g WHERE g.user_id = u.id) AS "goldenGloryComplete",
         (SELECT count(*)::int FROM room_visits v WHERE v.user_id = u.id) AS "roomVisits",
         (SELECT count(*)::int FROM reports r WHERE r.target_user_id = u.id) AS "reportsAgainst"
       FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`, [id]);
    if (!u) throw notFound('User');
    const personal = a.permissions.includes('users.phone'), money = a.permissions.includes('wallets.read');
    const [history, sessions, gifts, wallet] = await Promise.all([
      this.db.query(`SELECT m.id, m.action, m.reason, m.until, m.at, a.name AS "adminName" FROM moderation_actions m JOIN admin_accounts a ON a.id = m.admin_id WHERE m.user_id = $1 ORDER BY m.id DESC LIMIT 50`, [id]),
      this.db.query(`SELECT id, device_name AS "deviceName", host(ip) AS ip, created_at AS "createdAt", last_used_at AS "lastUsedAt" FROM sessions WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY last_used_at DESC LIMIT 20`, [id]),
      this.db.one(`SELECT coalesce(sum(quantity) FILTER (WHERE sender_id = $1), 0) AS sent, coalesce(sum(quantity) FILTER (WHERE receiver_id = $1), 0) AS received FROM gift_transactions WHERE (sender_id = $1 OR receiver_id = $1) AND status = 'completed'`, [id]),
      money ? this.wallets.balances(id) : null,
    ]);
    return { ...u, phone: personal ? u.phone : mask(u.phone), email: personal ? u.email : null, birthDate: personal ? u.birthDate : null, moderation: history, sessions: personal ? sessions : null, gifts, wallet };
  }

  @Get(':id/ledger') @Perm('wallets.read')
  ledger(@Param('id', { schema: uuid }) id: string, @Query({ schema: ledgerQuery }) q: z.output<typeof ledgerQuery>) { return this.wallets.history(id, q); }

  @Post(':id/moderation') @Perm('users.read', { confirm: true }) @HttpCode(204)
  async moderate(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: moderation }) b: z.output<typeof moderation>) {
    await this.db.tx((tx) => moderate(tx, a, id, b));
    if (LEAVES_ROOM.includes(b.action)) await this.rooms.evict(id);
  }
}
