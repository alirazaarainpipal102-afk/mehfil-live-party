import { Body, Controller, Get, Inject, Param, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Admin, Me, Perm, UserOnly, type AdminCtx, type UserCtx } from '../common/access.js';
import { Db, type Row, type Sql } from '../common/db.js';
import { bad, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const attachmentIds = z.array(z.uuid()).max(4).default([]);
const uuid = z.uuid();

/** The type comes from the file itself, never from what the sender claims. */
export function imageType(b: Buffer) {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return undefined;
}

/** An MPEG-4 sound file, as phones record it. */
const isSound = (b: Buffer) => b.length > 100 && b.toString('latin1', 4, 8) === 'ftyp' && !b.includes('vide', 0, 'latin1') && b.includes('mp4a', 0, 'latin1');

/** Ties uploaded images to one message or report. Each image is used once, by the person who uploaded it. */
export async function attach(tx: Sql, userId: string, ids: string[], to: { message: number } | { report: string } | { chat: number }, kind: 'image' | 'audio' = 'image') {
  if (!ids.length) return;
  const [column, id] = 'message' in to ? ['support_message_id', to.message] : 'chat' in to ? ['message_id', to.chat] : ['report_id', to.report];
  const done = await tx.query(`UPDATE attachments SET ${column} = $3 WHERE id = ANY($1) AND user_id = $2 AND num_nonnulls(support_message_id, report_id, message_id) = 0 AND mime LIKE $4 RETURNING id`, [ids, userId, id, `${kind}/%`]);
  if (done.length !== new Set(ids).size) throw bad('attachment_missing', 'A file is missing or was already used. Please add it again.');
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
  /** Your own pictures, and those in a private or family chat you can read. */
  @Get(':id') @UserOnly()
  async mine(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string, @Res() res: FastifyReply) {
    reply(res, await this.db.one(
      `SELECT x.mime, x.bytes FROM attachments x WHERE x.id = $1 AND (x.user_id = $2 OR EXISTS (SELECT 1 FROM messages m WHERE m.id = x.message_id AND m.deleted_at IS NULL AND (
         EXISTS (SELECT 1 FROM conversations c WHERE c.id = m.conversation_id AND $2 IN (c.user_a, c.user_b))
         OR EXISTS (SELECT 1 FROM family_members f WHERE f.family_id = m.family_id AND f.user_id = $2 AND f.joined_at <= m.created_at))))`, [id, me.id]));
  }
}

@ApiTags('Private chat') @ApiBearerAuth()
@Controller('v1/me/voice-notes')
export class VoiceNotesController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Limiter) private readonly limiter: Limiter) {}

  /** Send the sound itself as the request body, at most 1 MB. Then name its id as `voiceId` in a private or family message within a day. Read it at /v1/me/attachments/{id}. */
  @Post() @UserOnly() @ApiConsumes('audio/mp4') @ApiBody({ schema: { type: 'string', format: 'binary' } })
  async upload(@Me() me: UserCtx, @Body() body: unknown) {
    await this.limiter.hit(`voice-note:${me.id}`, 60, 3600);
    if (!Buffer.isBuffer(body) || !isSound(body)) throw bad('not_a_sound', 'Send an MPEG-4 sound file.');
    return { id: (await this.db.one("INSERT INTO attachments (user_id, mime, bytes) VALUES ($1,'audio/mp4',$2) RETURNING id", [me.id, body]))!.id as string };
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
       WHERE x.id = $1 AND (((x.report_id IS NOT NULL OR (x.message_id IS NOT NULL AND EXISTS (SELECT 1 FROM reports r WHERE r.evidence -> 'messages' @> jsonb_build_array(jsonb_build_object('pictureId', x.id))))) AND $2) OR (t.id IS NOT NULL AND ($3 OR ($4 AND t.escalated))))`,
      [id, can('reports.review'), can('support.manage'), can('support.escalated')]));
  }
}
