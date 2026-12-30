import { Body, Controller, Get, HttpCode, Inject, Param, Post, StreamableFile, Header } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { createHash } from 'node:crypto';
import { Admin, AnyAdmin, Me, Perm, UserOnly, type AdminCtx, type UserCtx } from '../common/access.js';
import { Db, type Sql } from '../common/db.js';
import { bad, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { uuid } from './shared.js';

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE = 2 * 1024 * 1024;

/** The type is read from the file itself, never from what the sender claims. */
export function imageType(b: Buffer) {
  if (b.length > 12) {
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  }
  throw bad('not_an_image', 'Send a JPEG, PNG or WebP picture.');
}

async function store(sql: Sql, body: unknown, kind: 'receipt' | 'payout_proof', owner: { user?: string; admin?: string }) {
  if (!Buffer.isBuffer(body)) throw bad('not_an_image', 'Send a JPEG, PNG or WebP picture.');
  return (await sql.one('INSERT INTO private_files (kind, user_id, admin_id, content_type, bytes, sha256) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
    [kind, owner.user ?? null, owner.admin ?? null, imageType(body), body, createHash('sha256').update(body).digest('hex')])) as { id: string };
}
const send = (f: Record<string, any> | undefined) => {
  if (!f) throw notFound('File');
  return new StreamableFile(f.bytes, { type: f.content_type, disposition: 'inline', length: f.bytes.length });
};

@ApiTags('Payment pictures') @ApiBearerAuth()
@Controller('v1/files')
export class FilesController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Limiter) private readonly limiter: Limiter) {}

  private async upload(me: UserCtx, body: unknown, kind: 'receipt' | 'payout_proof') {
    await this.limiter.hit(`upload:${me.id}`, 20, 86400);
    return store(this.db, body, kind, { user: me.id });
  }
  /** The picture itself is the request body, at most 2 MB. Attach the returned id within a day, or it is deleted. */
  @Post('receipt') @UserOnly() @ApiConsumes(...IMAGE_TYPES) @ApiBody({ schema: { type: 'string', format: 'binary' } })
  receipt(@Me() me: UserCtx, @Body() body: unknown) { return this.upload(me, body, 'receipt'); }
  /** For coin sellers: proof that a withdrawal was paid. */
  @Post('payout-proof') @UserOnly() @ApiConsumes(...IMAGE_TYPES) @ApiBody({ schema: { type: 'string', format: 'binary' } })
  proof(@Me() me: UserCtx, @Body() body: unknown) { return this.upload(me, body, 'payout_proof'); }

  /** Your own pictures, and the proof of payment for your own withdrawal. */
  @Get(':id') @UserOnly() @Header('Cache-Control', 'private, no-store')
  async read(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string) {
    return send(await this.db.one(
      `SELECT content_type, bytes FROM private_files f WHERE id = $1 AND (user_id = $2 OR EXISTS (SELECT 1 FROM withdrawals w WHERE w.proof_file_id = f.id AND w.user_id = $2))`, [id, me.id]));
  }
}

@ApiTags('Admin: payment pictures')
@Controller('v1/admin/files')
export class AdminFilesController {
  constructor(@Inject(Db) private readonly db: Db) {}
  @Post('payout-proof') @Perm('withdrawals.review') @HttpCode(201) @ApiConsumes(...IMAGE_TYPES) @ApiBody({ schema: { type: 'string', format: 'binary' } })
  proof(@Admin() a: AdminCtx, @Body() body: unknown) { return store(this.db, body, 'payout_proof', { admin: a.id }); }

  /** Receipts need the recharge permission, payout proofs the withdrawal permission. */
  @Get(':id') @AnyAdmin() @Header('Cache-Control', 'private, no-store')
  async read(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string) {
    const kinds = [a.permissions.includes('recharge.read') && 'receipt', a.permissions.includes('withdrawals.read') && 'payout_proof'].filter(Boolean);
    return send(await this.db.one('SELECT content_type, bytes FROM private_files WHERE id = $1 AND kind = ANY($2)', [id, kinds]));
  }
}
