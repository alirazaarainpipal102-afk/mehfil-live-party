import { z } from 'zod';
import type { Row, Sql } from '../common/db.js';
import { conflict, forbidden } from '../common/errors.js';
import { checkWords, lines } from '../common/text.js';
import { MESSAGE } from '../rooms/snapshot.js';
import { attach } from '../support/attachments.js';

/** What private and family chat have in common. */
export const outgoing = z.object({
  body: lines(0, 1000).default(''),
  /** A picture uploaded to /v1/me/attachments. */
  pictureId: z.uuid().optional(),
  /** New for each message, the same when it is sent again. */
  requestId: z.uuid(),
}).strict().refine((b) => b.body || b.pictureId, 'the message is empty');
export type Outgoing = z.output<typeof outgoing>;
export const history = z.object({ before: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) });
export const upTo = z.object({ upTo: z.number().int().positive() }).strict();
export const messageId = { schema: z.coerce.number().int().positive() };

/** SQL columns of a message. Needs messages m, and the sender as u and p. */
export const CHAT = `${MESSAGE}, (SELECT y.id FROM attachments y WHERE y.message_id = m.id) AS "pictureId", m.read_at IS NOT NULL AS read`;
export const CHAT_FROM = 'messages m JOIN users u ON u.id = m.sender_id JOIN profiles p ON p.user_id = u.id';

export async function mayWrite(tx: Sql, me: string, body: string) {
  if ((await tx.one('SELECT messaging_blocked_until > now() AS restricted FROM users WHERE id = $1', [me]))!.restricted) throw forbidden('messaging_restricted', 'Your account may not send messages right now.');
  await checkWords(tx, body);
}

/** The message that an earlier try of the same request already saved here. */
export async function sentBefore(tx: Sql, column: 'conversation_id' | 'family_id', to: string, me: string, requestId: string): Promise<Row | undefined> {
  const m = await tx.one(`SELECT ${CHAT}, m.${column} = $3 AS here FROM ${CHAT_FROM} WHERE m.sender_id = $1 AND m.request_id = $2`, [me, requestId, to]);
  if (!m) return undefined;
  const { here, ...message } = m;
  if (!here) throw conflict('request_used', 'This request ID was already used for another message.');
  return message;
}
export async function save(tx: Sql, column: 'conversation_id' | 'family_id', to: string, me: string, b: Outgoing): Promise<Row> {
  const { id } = (await tx.one(`INSERT INTO messages (${column}, sender_id, kind, body, request_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [to, me, b.pictureId ? 'image' : 'text', b.body, b.requestId]))!;
  if (b.pictureId) await attach(tx, me, [b.pictureId], { chat: id });
  return (await tx.one(`SELECT ${CHAT} FROM ${CHAT_FROM} WHERE m.id = $1`, [id]))!;
}
