import { Body, Controller, Get, Inject, Param, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Admin, Me, Perm, UserOnly, type AdminCtx, type UserCtx } from '../common/access.js';
import { Db, type Row, type Sql } from '../common/db.js';
import { bad, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const attachmentIds = z.array(z.uuid()).max(4).default([]);
const uuid = z.uuid();

/** The type comes from the file itself, never from what the sender claims. */
export function imageType(b: Buffer) {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return undefined;
}

/** Ties uploaded images to one message or report. Each image is used once, by the person who uploaded it. */
export async function attach(tx: Sql, userId: string, ids: string[], to: { message: number } | { report: string }) {
  if (!ids.length) return;
  const [column, id] = 'message' in to ? ['support_message_id', to.message] : ['report_id', to.report];
  const done = await tx.query(`UPDATE attachments SET ${column} = $3 WHERE id = ANY($1) AND user_id = $2 AND support_message_id IS NULL AND report_id IS NULL RETURNING id`, [ids, userId, id]);
  if (done.length !== new Set(ids).size) throw bad('attachment_missing', 'An image is missing or was already used. Please add it again.');
}

function reply(res: FastifyReply, a: Row | undefined) {
  if (!a) throw notFound('Image');
  void res.header('content-type', a.mime).header('cache-control', 'private, no-store').header('content-disposition', 'inline').header('x-content-type-options', 'nosniff').send(a.bytes);
}

@ApiTags('Support') @ApiBearerAuth()
@Controller('v1/me/attachments')
export class AttachmentsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Limiter) private readonly limiter: Limiter) {}

  /** Send the image itself as the request body, at most 3 MB. Then name its id in a ticket, message or report within a day. */
  @Post() @UserOnly() @ApiConsumes(...IMAGE_TYPES) @ApiBody({ schema: { type: 'string', format: 'binary' } })
  async upload(@Me() me: UserCtx, @Body() body: unknown) {
    await this.limiter.hit(`upload:${me.id}`, 20, 3600);
    const mime = Buffer.isBuffer(body) ? imageType(body) : undefined;
    if (!mime) throw bad('not_an_image', 'Send a JPEG, PNG or WebP image.');
    return { id: (await this.db.one('INSERT INTO attachments (user_id, mime, bytes) VALUES ($1,$2,$3) RETURNING id', [me.id, mime, body]))!.id as string };
  }
  @Get(':id') @UserOnly()
  async mine(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string, @Res() res: FastifyReply) {
    reply(res, await this.db.one('SELECT mime, bytes FROM attachments WHERE id = $1 AND user_id = $2', [id, me.id]));
  }
}

@ApiTags('Admin: support')
@Controller('v1/admin/attachments')
export class AdminAttachmentsController {
  constructor(@Inject(Db) private readonly db: Db) {}
  @Get(':id') @Perm(['support.manage', 'support.escalated', 'reports.review'])
  async one(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Res() res: FastifyReply) {
    const can = (p: string) => a.permissions.includes(p);
    reply(res, await this.db.one(
      `SELECT x.mime, x.bytes FROM attachments x LEFT JOIN support_messages m ON m.id = x.support_message_id LEFT JOIN support_tickets t ON t.id = m.ticket_id
       WHERE x.id = $1 AND ((x.report_id IS NOT NULL AND $2) OR (t.id IS NOT NULL AND ($3 OR ($4 AND t.escalated))))`,
      [id, can('reports.review'), can('support.manage'), can('support.escalated')]));
  }
}
