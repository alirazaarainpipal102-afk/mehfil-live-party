import { Body, Controller, Get, HttpCode, Inject, Injectable, Param, Post, Res } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { Admin, Perm, Public, type AdminCtx } from '../common/access.js';
import { Db, type Sql } from '../common/db.js';
import { bad, notFound } from '../common/errors.js';
import { IMAGE_TYPES } from '../common/images.js';
import { audit } from '../admin/audit.js';

const MAX_STILL = 2 * 1024 * 1024;
const PATH = '/v1/media/';
/** What an item stores: empty, or the path of an uploaded file. Outside addresses are never accepted. */
export const mediaPath = z.string().regex(/^(\/v1\/media\/[0-9a-f-]{36})?$/, 'must be an uploaded file');

/** The type comes from the bytes, never from what the sender claims. */
export function sniff(b: Buffer): { type: string; animated: boolean } | null {
  if (b.length < 24) return null;
  if (b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a) {
    const data = b.indexOf('IDAT'), control = b.indexOf('acTL');
    return { type: 'image/png', animated: control > 0 && control < data };
  }
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: 'image/jpeg', animated: false };
  if (/^GIF8[79]a$/.test(b.toString('latin1', 0, 6))) {
    const first = b.indexOf(Buffer.from([0x21, 0xf9, 4]));
    return { type: 'image/gif', animated: first > 0 && b.indexOf(Buffer.from([0x21, 0xf9, 4]), first + 1) > 0 };
  }
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    return { type: 'image/webp', animated: b.toString('latin1', 12, 16) === 'VP8X' && (b[20] & 2) !== 0 };
  }
  return null;
}

@Injectable()
export class Media {
  constructor(@Inject(Db) private readonly db: Db) {}

  save(a: AdminCtx, data: Buffer) {
    const kind = Buffer.isBuffer(data) ? sniff(data) : null;
    if (!kind) throw bad('not_an_image', 'Choose a PNG, JPEG, WebP or GIF file.');
    if (!kind.animated && data.length > MAX_STILL) throw bad('too_large', 'A still picture can be at most 2 MB.');
    const sha = createHash('sha256').update(data).digest('hex');
    return this.db.tx(async (tx) => {
      const added = await tx.one(
        `INSERT INTO media_assets (sha256, content_type, animated, bytes, data, created_by) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (sha256) DO NOTHING RETURNING id`,
        [sha, kind.type, kind.animated, data.length, data, a.id]);
      if (added) await audit(tx, a, 'media.uploaded', { type: 'media', id: added.id }, { type: kind.type, animated: kind.animated, bytes: data.length });
      const id = added?.id ?? (await tx.one('SELECT id FROM media_assets WHERE sha256 = $1', [sha]))!.id;
      return { url: `${PATH}${id}`, animated: kind.animated, bytes: data.length };
    });
  }

  read(id: string) { return this.db.one<{ type: string; data: Buffer }>('SELECT content_type AS type, data FROM media_assets WHERE id = $1', [id]); }
}

/** Refuses a path whose file does not exist, or one that does not move where movement is needed. Returns whether it moves. */
export async function checkMedia(tx: Sql, url: string, mustMove = false): Promise<boolean> {
  if (!url) return false;
  const m = await tx.one('SELECT animated FROM media_assets WHERE id = $1', [url.slice(PATH.length)]);
  if (!m) throw bad('media_missing', 'The uploaded file was not found. Upload it again.');
  if (mustMove && !m.animated) throw bad('not_animated', 'The animation must be an animated WebP, GIF or PNG file.');
  return m.animated;
}

@ApiTags('Media')
@Controller('v1')
export class MediaController {
  constructor(@Inject(Media) private readonly media: Media) {}

  /** The body is the file itself. Still pictures up to 2 MB, animated WebP, GIF or PNG up to 8 MB. */
  @Post('admin/media') @Perm('content.manage') @HttpCode(200)
  @ApiConsumes(...IMAGE_TYPES) @ApiBody({ schema: { type: 'string', format: 'binary' } })
  upload(@Admin() a: AdminCtx, @Body() body: Buffer) { return this.media.save(a, body); }

  /** Files never change, so phones may keep them for a year. */
  @Get('media/:id') @Public()
  async file(@Param('id', { schema: z.uuid() }) id: string, @Res() reply: FastifyReply) {
    const m = await this.media.read(id);
    if (!m) throw notFound('File');
    void reply.header('content-type', m.type).header('cache-control', 'public, max-age=31536000, immutable').send(m.data);
  }
}
