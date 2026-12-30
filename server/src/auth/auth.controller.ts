import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { mustOwn, picturePath } from '../social/pictures.js';
import { ClientInfo, Me, Public, UserOnly, type Client, type UserCtx } from '../common/access.js';
import { Db, isDuplicate } from '../common/db.js';
import { conflict, notFound } from '../common/errors.js';
import { Wallets } from '../ledger/wallets.js';
import { FRAME, HAS, LEVEL, WEAR } from '../membership/levels.js';
import { Rooms } from '../rooms/rooms.service.js';
import { AuthService } from './auth.service.js';

const device = { deviceId: z.string().min(8).max(100), deviceName: z.string().max(100).default('') };
const phone = z.string().regex(/^\+[1-9]\d{8,14}$/, 'use the international form, such as +923001234567');
const otpRequest = z.object({ phone });
const otpVerify = z.object({ phone, code: z.string().regex(/^\d{6}$/), ...device });
const googleBody = z.object({ idToken: z.string().min(20).max(5000), ...device });
const refreshBody = z.object({ refreshToken: z.string().min(20).max(200) });

@ApiTags('Sign-in')
@Controller('v1/auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  /** Which sign-in methods this server has set up. */
  @Get('methods') @Public() methods() { return this.auth.methods(); }
  @Post('otp/request') @Public() @HttpCode(200)
  request(@Body({ schema: otpRequest }) b: z.output<typeof otpRequest>, @ClientInfo() c: Client) { return this.auth.requestCode(b.phone, c); }
  @Post('otp/verify') @Public() @HttpCode(200)
  verify(@Body({ schema: otpVerify }) b: z.output<typeof otpVerify>, @ClientInfo() c: Client) { return this.auth.verifyCode(b.phone, b.code, b, c); }
  @Post('google') @Public() @HttpCode(200)
  google(@Body({ schema: googleBody }) b: z.output<typeof googleBody>, @ClientInfo() c: Client) { return this.auth.google(b.idToken, b, c); }
  @Post('refresh') @Public() @HttpCode(200)
  refresh(@Body({ schema: refreshBody }) b: z.output<typeof refreshBody>, @ClientInfo() c: Client) { return this.auth.refresh(b.refreshToken, c); }
  @Post('logout') @UserOnly() @ApiBearerAuth() @HttpCode(204)
  logout(@Me() me: UserCtx) { return this.auth.signOut(me.id, me.sessionId); }
}

const profilePatch = z.object({
  username: z.string().toLowerCase().regex(/^[a-z0-9_.]{3,24}$/).refine((v) => !/^(deleted_|admin|mehfil|support|official)/.test(v), 'this name is reserved'),
  displayName: z.string().trim().min(1).max(40),
  bio: z.string().trim().max(300),
  country: z.string().regex(/^[A-Z]{2}$/).nullable(),
  gender: z.enum(['male', 'female', 'other']).nullable(),
  birthDate: z.iso.date().refine((d) => new Date(d) < new Date() && d > '1900-01-01', 'not a valid birth date').nullable(),
  language: z.enum(['en', 'ur']),
  photoUrl: picturePath, coverUrl: picturePath,
}).partial().strict();
const ledgerQuery = z.object({ before: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(100).default(30), unit: z.enum(['coin', 'earning']).optional() });
const uuid = z.uuid();

@ApiTags('My account') @ApiBearerAuth()
@Controller('v1/me')
export class MeController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(AuthService) private readonly auth: AuthService, @Inject(Wallets) private readonly wallets: Wallets, @Inject(Rooms) private readonly rooms: Rooms) {}

  @Get() @UserOnly()
  me(@Me() me: UserCtx) {
    return this.db.one(
      `SELECT u.id, u.public_id AS "publicId", u.username, u.phone, u.verified_at IS NOT NULL AS verified, u.created_at AS "createdAt",
         p.display_name AS "displayName", p.bio, p.photo_url AS "photoUrl", p.cover_url AS "coverUrl", p.country, p.gender, p.birth_date AS "birthDate", p.language, p.level, p.experience,
         ${LEVEL('vip', 'u.id')} AS "vipLevel", ${LEVEL('svip', 'u.id')} AS "svipLevel", ${FRAME('u.id')} AS "frameUrl", ${WEAR('u.id')} AS wear, ${HAS('u.id', 'goldName')} AS "goldName",
         (SELECT count(*)::int FROM follows f WHERE f.followed_id = u.id) AS followers, (SELECT count(*)::int FROM follows f WHERE f.follower_id = u.id) AS following,
         (SELECT f.tag FROM family_members m JOIN families f ON f.id = m.family_id WHERE m.user_id = u.id AND f.status = 'active') AS "familyTag"
       FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`, [me.id]);
  }

  @Patch() @UserOnly()
  async update(@Me() me: UserCtx, @Body({ schema: profilePatch }) b: z.output<typeof profilePatch>) {
    const columns = { displayName: 'display_name', bio: 'bio', country: 'country', gender: 'gender', birthDate: 'birth_date', language: 'language', photoUrl: 'photo_url', coverUrl: 'cover_url' } as const;
    const set = Object.entries(columns).filter(([k]) => k in b);
    try {
      await this.db.tx(async (tx) => {
        await mustOwn(tx, me.id, b.photoUrl, b.coverUrl);
        if (b.username) await tx.query('UPDATE users SET username = $2 WHERE id = $1', [me.id, b.username]);
        if (set.length) await tx.query(`UPDATE profiles SET ${set.map(([, c], i) => `${c} = $${i + 2}`).join(', ')} WHERE user_id = $1`, [me.id, ...set.map(([k]) => b[k as keyof typeof b])]);
      });
    } catch (e) {
      if (isDuplicate(e, 'users_username_key')) throw conflict('username_taken', 'That username is taken.');
      throw e;
    }
    return this.me(me);
  }

  @Delete() @UserOnly() @HttpCode(204)
  async remove(@Me() me: UserCtx) {
    await this.auth.deleteAccount(me.id);
    await this.rooms.evict(me.id);
    await this.rooms.closeOwned(me.id);
  }

  @Get('sessions') @UserOnly()
  sessions(@Me() me: UserCtx) {
    return this.db.query(
      `SELECT id, device_name AS "deviceName", host(ip) AS ip, created_at AS "createdAt", last_used_at AS "lastUsedAt", id = $2 AS current
       FROM sessions WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY last_used_at DESC`, [me.id, me.sessionId]);
  }
  @Delete('sessions/:id') @UserOnly() @HttpCode(204)
  async endSession(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string) {
    const s = await this.db.one('SELECT 1 FROM sessions WHERE id = $1 AND user_id = $2', [id, me.id]);
    if (!s) throw notFound('Session');
    await this.auth.signOut(me.id, id);
  }

  @Get('wallet') @UserOnly()
  wallet(@Me() me: UserCtx) { return this.wallets.balances(me.id); }
  @Get('ledger') @UserOnly()
  ledger(@Me() me: UserCtx, @Query({ schema: ledgerQuery }) q: z.output<typeof ledgerQuery>) { return this.wallets.history(me.id, q); }
}
