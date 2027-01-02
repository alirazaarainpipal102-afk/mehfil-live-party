import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Admin, Me, Perm, Public, UserOnly, type AdminCtx, type UserCtx } from '../common/access.js';
import { audit } from '../admin/audit.js';
import { Db, type Sql } from '../common/db.js';
import { bad, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { GIFT } from '../content/gifts.js';

const PATH = '/v1/pictures/';
/** What a profile, room or family stores: empty, or the path of a picture. Outside addresses are never accepted. */
export const picturePath = z.string().regex(/^(\/v1\/pictures\/[0-9a-f-]{36})?$/, 'must be an uploaded picture');
const uuid = z.uuid();

/** A person may use only pictures they sent themselves. */
export async function mustOwn(sql: Sql, userId: string, ...paths: (string | undefined)[]) {
  for (const p of paths) {
    if (p && !(await sql.one('SELECT 1 FROM pictures WHERE id = $1 AND user_id = $2', [p.slice(PATH.length), userId]))) throw bad('attachment_missing', 'The picture is missing. Please add it again.');
  }
}

/** A new owner gets their own copy of the logo, so it does not go when the earlier owner leaves. */
export async function handOverLogo(tx: Sql, familyId: string, to: string) {
  await tx.query(
    `WITH c AS (INSERT INTO pictures (user_id, mime, bytes) SELECT $2, p.mime, p.bytes FROM families f JOIN pictures p ON '${PATH}' || p.id = f.logo_url WHERE f.id = $1 RETURNING id)
     UPDATE families SET logo_url = coalesce((SELECT '${PATH}' || id FROM c), '') WHERE id = $1 AND logo_url <> ''`, [familyId, to]);
}

/** Phones write into a photo where it was taken. These pictures are public, so everything but the picture itself is left out. Null when it is not a JPEG or PNG. */
export function cleanPicture(b: Buffer): { mime: string; bytes: Buffer } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a) {
    const keep = [b.subarray(0, 8)];
    for (let at = 8; at + 12 <= b.length;) {
      const end = at + 12 + b.readUInt32BE(at), type = b.toString('latin1', at + 4, at + 8);
      if (end > b.length) return null;
      if (!['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'].includes(type)) keep.push(b.subarray(at, end));
      if (type === 'IEND') return { mime: 'image/png', bytes: Buffer.concat(keep) };
      at = end;
    }
    return null;
  }
  if (b.length < 24 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  const keep: Buffer[] = [];
  let turned = 1;
  for (let at = 2; at + 4 <= b.length;) {
    if (b[at] !== 0xff) return null;
    const mark = b[at + 1], end = at + 2 + b.readUInt16BE(at + 2);
    if (end > b.length) return null;
    if (mark === 0xda) {
      // The way up is the one thing worth keeping, or portraits would lie on their side.
      const up = Buffer.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turned, 0, 0, 0, 0, 0, 0]);
      // Some phones hang a second photo, with its own notes, behind the first one.
      const last = b.indexOf(Buffer.from([0xff, 0xd9]), at);
      return last < 0 ? null : { mime: 'image/jpeg', bytes: Buffer.concat([b.subarray(0, 2), ...(turned > 1 ? [up] : []), ...keep, b.subarray(at, last + 2)]) };
    }
    if (mark === 0xe1) turned = orientation(b.subarray(at + 4, end)) ?? turned;
    // APP2 holds the colour profile and APP14 how colours are stored; the other notes and comments go.
    else if (mark === 0xe0 || mark === 0xe2 || mark === 0xee || mark < 0xe0) keep.push(b.subarray(at, end));
    at = end;
  }
  return null;
}
function orientation(app: Buffer): number | null {
  if (app.length < 16 || app.toString('latin1', 0, 4) !== 'Exif') return null;
  const t = app.subarray(6), little = t.toString('latin1', 0, 2) === 'II';
  const u16 = (i: number) => (i + 2 <= t.length ? (little ? t.readUInt16LE(i) : t.readUInt16BE(i)) : 0), start = little ? t.readUInt32LE(4) : t.readUInt32BE(4);
  for (let i = 0; i < Math.min(u16(start), 64); i++) {
    const at = start + 2 + i * 12, v = u16(at + 8);
    if (u16(at) === 0x0112) return v >= 1 && v <= 8 ? v : null;
  }
  return null;
}

@ApiTags('Pictures')
@Controller('v1')
export class PicturesController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Limiter) private readonly limiter: Limiter) {}

  /** The picture itself as the body, JPEG or PNG, at most 3 MB. Then store its `url` in your profile, your room or your family. */
  @Post('me/pictures') @UserOnly() @ApiBearerAuth() @ApiConsumes('image/jpeg', 'image/png') @ApiBody({ schema: { type: 'string', format: 'binary' } })
  async upload(@Me() me: UserCtx, @Body() body: unknown) {
    await this.limiter.hit(`picture:${me.id}`, 20, 3600);
    const p = Buffer.isBuffer(body) ? cleanPicture(body) : null;
    if (!p) throw bad('not_an_image', 'Send a JPEG or PNG picture.');
    // Earlier ones that are not used anywhere are cleared on the way.
    await this.db.query(
      `DELETE FROM pictures x WHERE x.user_id = $1 AND x.created_at < now() - interval '1 day'
         AND NOT EXISTS (SELECT 1 FROM moments m WHERE m.picture_id = x.id AND (m.removed_at IS NULL OR m.removed_at > now() - interval '30 days'))
         AND NOT EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = $1 AND '${PATH}' || x.id IN (p.photo_url, p.cover_url))
         AND NOT EXISTS (SELECT 1 FROM rooms r WHERE r.status <> 'closed' AND '${PATH}' || x.id IN (r.cover_url, r.background_url))
         AND NOT EXISTS (SELECT 1 FROM families f WHERE f.status <> 'closed' AND '${PATH}' || x.id = f.logo_url)`, [me.id]);
    const id = (await this.db.one('INSERT INTO pictures (user_id, mime, bytes) VALUES ($1,$2,$3) RETURNING id', [me.id, p.mime, p.bytes]))!.id as string;
    return { id, url: `${PATH}${id}` };
  }

  /** A picture never changes, so phones may keep it. */
  @Get('pictures/:id') @Public()
  async read(@Param('id', { schema: uuid }) id: string, @Res() reply: FastifyReply) {
    const p = await this.db.one('SELECT mime, bytes FROM pictures WHERE id = $1', [id]);
    if (!p) throw notFound('Picture');
    void reply.header('content-type', p.mime).header('cache-control', 'public, max-age=604800, immutable').header('x-content-type-options', 'nosniff').send(p.bytes);
  }

  /** Every kind of gift a person has received, the most valuable first. */
  @Get('users/:id/gifts') @UserOnly() @ApiBearerAuth()
  wall(@Param('id', { schema: uuid }) id: string) {
    return this.db.query(
      `SELECT ${GIFT}, t.count FROM (SELECT gift_id, sum(quantity)::int AS count FROM gift_transactions WHERE receiver_id = $1 AND status = 'completed' GROUP BY gift_id) t
       JOIN gifts g ON g.id = t.gift_id ORDER BY g.price_coins DESC, g.id LIMIT 200`, [id]);
  }

  /** Takes away the photo and cover of a person, and the pictures of their room and family, when they break the rules. */
  @Delete('admin/users/:id/pictures') @Perm('users.moderate') @HttpCode(204)
  async clear(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string) {
    await this.db.tx(async (tx) => {
      const p = await tx.one(`UPDATE profiles SET photo_url = '', cover_url = '' WHERE user_id = $1 RETURNING 1`, [id]);
      if (!p) throw notFound('User');
      await tx.query('DELETE FROM pictures WHERE user_id = $1', [id]);
      await tx.query(`UPDATE rooms SET cover_url = CASE WHEN cover_url LIKE '${PATH}%' THEN '' ELSE cover_url END, background_url = CASE WHEN background_url LIKE '${PATH}%' THEN '' ELSE background_url END WHERE owner_id = $1`, [id]);
      await tx.query(`UPDATE families SET logo_url = '' WHERE owner_id = $1`, [id]);
      await audit(tx, a, 'user.pictures_removed', { type: 'user', id }, {});
    });
  }
}
