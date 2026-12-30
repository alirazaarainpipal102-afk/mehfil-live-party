import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { Db } from '../common/db.js';
import { conflict, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { once } from '../ledger/ledger.js';
import { attach, attachmentIds } from './attachments.js';

export const CATEGORIES = ['general', 'account', 'recharge', 'withdrawal', 'gifts', 'rooms', 'seller', 'host_agency', 'technical'] as const;
const OPEN_LIMIT = 5;
const uuid = z.uuid();
const requestId = z.string().regex(/^[A-Za-z0-9-]{8,64}$/);
const message = z.string().trim().min(1).max(4000);
const ticketBody = z.object({
  subject: z.string().trim().min(3).max(120), category: z.enum(CATEGORIES), message,
  /** The payment, withdrawal or wallet transaction this is about. */
  transactionReference: z.string().trim().min(3).max(100).optional(), attachmentIds, requestId,
});
const messageBody = z.object({ message, attachmentIds, requestId });

/** SQL list of a message's image ids. */
export const IMAGES = `ARRAY(SELECT x.id FROM attachments x WHERE x.support_message_id = m.id ORDER BY x.created_at, x.id)`;

@ApiTags('Support') @ApiBearerAuth()
@Controller('v1/support/tickets')
export class SupportController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Limiter) private readonly limiter: Limiter) {}

  @Get() @UserOnly()
  list(@Me() me: UserCtx) {
    return this.db.query(`SELECT id, number, subject, category, status, created_at AS "createdAt", updated_at AS "updatedAt" FROM support_tickets WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 100`, [me.id]);
  }

  @Get(':id') @UserOnly()
  async one(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string) {
    const t = await this.db.one(
      `SELECT id, number, subject, category, status, transaction_reference AS "transactionReference", created_at AS "createdAt", updated_at AS "updatedAt" FROM support_tickets WHERE id = $1 AND user_id = $2`, [id, me.id]);
    if (!t) throw notFound('Ticket');
    // Staff names stay private, and internal notes never leave the panel.
    const messages = await this.db.query(
      `SELECT m.id, CASE WHEN m.user_id IS NULL THEN 'support' ELSE 'me' END AS "from", m.body, m.created_at AS "createdAt", ${IMAGES} AS "attachmentIds"
       FROM support_messages m WHERE m.ticket_id = $1 AND NOT m.internal ORDER BY m.id`, [id]);
    return { ...t, messages };
  }

  @Post() @UserOnly()
  async create(@Me() me: UserCtx, @Body({ schema: ticketBody }) b: z.output<typeof ticketBody>) {
    await this.limiter.hit(`ticket:${me.id}`, 20, 86_400);
    return this.db.tx((tx) => once(tx, `user:${me.id}`, b.requestId, 'support_ticket', async () => {
      await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [me.id]);
      const open = (await tx.one(`SELECT count(*)::int AS n FROM support_tickets WHERE user_id = $1 AND status NOT IN ('resolved','closed')`, [me.id]))!;
      if (open.n >= OPEN_LIMIT) throw conflict('too_many_tickets', `You already have ${OPEN_LIMIT} open tickets. Please write in one of them.`);
      const t = (await tx.one('INSERT INTO support_tickets (user_id, subject, category, transaction_reference) VALUES ($1,$2,$3,$4) RETURNING id, number', [me.id, b.subject, b.category, b.transactionReference ?? null]))!;
      const m = (await tx.one('INSERT INTO support_messages (ticket_id, user_id, body) VALUES ($1,$2,$3) RETURNING id', [t.id, me.id, b.message]))!;
      await attach(tx, me.id, b.attachmentIds, { message: m.id });
      return { id: t.id as string, number: t.number as number };
    }));
  }

  /** Writing in a resolved ticket opens it again. */
  @Post(':id/messages') @UserOnly()
  async write(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: messageBody }) b: z.output<typeof messageBody>) {
    await this.limiter.hit(`ticket-message:${me.id}`, 60, 3600);
    return this.db.tx((tx) => once(tx, `user:${me.id}`, b.requestId, 'support_message', async () => {
      const t = await tx.one('SELECT status, assigned_to FROM support_tickets WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, me.id]);
      if (!t) throw notFound('Ticket');
      if (t.status === 'closed') throw conflict('ticket_closed', 'This ticket is closed. Please open a new one.');
      const m = (await tx.one('INSERT INTO support_messages (ticket_id, user_id, body) VALUES ($1,$2,$3) RETURNING id', [id, me.id, b.message]))!;
      await attach(tx, me.id, b.attachmentIds, { message: m.id });
      await tx.query('UPDATE support_tickets SET status = $2, resolved_at = NULL WHERE id = $1', [id, t.assigned_to ? 'in_progress' : 'open']);
      return { id: m.id as number };
    }));
  }

  /** The person says the problem is solved. */
  @Post(':id/resolve') @UserOnly() @HttpCode(204)
  async resolve(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string) {
    const r = await this.db.query(`UPDATE support_tickets SET status = 'resolved', resolved_at = now() WHERE id = $1 AND user_id = $2 AND status <> 'closed' RETURNING id`, [id, me.id]);
    if (!r.length) throw notFound('Open ticket');
  }
}
