import { Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { Db, type Row, type Sql } from '../common/db.js';
import { forbidden, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { setting } from '../common/text.js';
import { notify } from '../notifications/notify.js';
import { Live } from '../rooms/live.js';
import { PERSON } from '../rooms/snapshot.js';
import { CHAT, CHAT_FROM, history, mayWrite, messageId, outgoing, save, sentBefore, upTo, type Outgoing } from './messages.js';
import { areFriends, mayContact, nameOf } from './people.js';

const id = { schema: z.uuid() };
const page = z.object({ offset: z.coerce.number().int().min(0).max(100_000).default(0), limit: z.coerce.number().int().min(1).max(100).default(50) });
const PAIR = 'c.user_a = least($1::uuid, $2::uuid) AND c.user_b = greatest($1::uuid, $2::uuid)';
/** SQL: messages to me ($1) in conversation c that I have not seen. */
const UNREAD = `SELECT count(*)::int FROM messages m WHERE m.conversation_id = c.id AND m.sender_id <> $1 AND m.read_at IS NULL AND m.deleted_at IS NULL`;
/** SQL: my conversations, without people I blocked. */
const MINE = 'conversations c JOIN users u ON u.id = CASE WHEN c.user_a = $1 THEN c.user_b ELSE c.user_a END JOIN profiles p ON p.user_id = u.id';
const SHOWN = `$1 IN (c.user_a, c.user_b) AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = $1 AND b.blocked_id = u.id)`;

/** Private messages between two people. A chat is named by the other person. */
@Injectable()
export class Chats {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Live) private readonly live: Live, @Inject(Limiter) private readonly limiter: Limiter) {}

  private find(sql: Sql, me: string, other: string) { return sql.one(`SELECT c.id FROM conversations c WHERE ${PAIR}`, [me, other]); }

  async list(me: string, q: z.output<typeof page>) {
    return this.db.query(
      `SELECT ${PERSON} AS person, (${UNREAD}) AS unread, l.last FROM ${MINE} JOIN LATERAL (
           SELECT m.id, json_build_object('id', m.id, 'kind', m.kind, 'body', left(m.body, 200), 'mine', m.sender_id = $1, 'read', m.read_at IS NOT NULL, 'createdAt', m.created_at) AS last
           FROM messages m WHERE m.conversation_id = c.id AND m.deleted_at IS NULL ORDER BY m.id DESC LIMIT 1) l ON true
       WHERE ${SHOWN}
       ORDER BY l.id DESC LIMIT $2 OFFSET $3`, [me, q.limit, q.offset]);
  }
  /** For the badge: unread private messages, and unread messages in my family's chat. */
  async unread(me: string) {
    return (await this.db.one(
      `SELECT (SELECT coalesce(sum((${UNREAD})), 0)::int FROM ${MINE} WHERE ${SHOWN}) AS private,
         coalesce((SELECT (SELECT count(*)::int FROM messages m WHERE m.family_id = f.family_id AND m.id > f.read_message_id AND m.created_at >= f.joined_at AND m.sender_id <> $1 AND m.deleted_at IS NULL
             AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = $1 AND b.blocked_id = m.sender_id))
           FROM family_members f JOIN families x ON x.id = f.family_id AND x.status = 'active' WHERE f.user_id = $1), 0) AS family`, [me]))!;
  }

  /** What stands between me and writing: an error code, or null. Also whether pictures are allowed yet. */
  private async rule(sql: Sql, me: string, other: string, conversation: string | undefined) {
    if (await areFriends(sql, me, other)) return { left: null, pictures: true };
    const n = conversation ? (await sql.one('SELECT count(*) FILTER (WHERE sender_id = $2)::int AS mine, count(*) FILTER (WHERE sender_id <> $2)::int AS theirs FROM (SELECT sender_id FROM messages WHERE conversation_id = $1 LIMIT 500) x', [conversation, me]))! : { mine: 0, theirs: 0 };
    if (n.theirs) return { left: null, pictures: true };
    return { left: Math.max(0, (await setting<number>(sql, 'stranger_messages')) - n.mine), pictures: false };
  }

  async open(me: string, other: string, q: z.output<typeof history>) {
    const person = await this.db.one(`SELECT ${PERSON} AS person, u.status = 'deleted' AS gone, EXISTS (SELECT 1 FROM user_blocks WHERE blocker_id = $2 AND blocked_id = u.id) AS "iBlocked" FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`, [other, me]);
    if (!person || other === me) throw notFound('User');
    const c = await this.find(this.db, me, other), rule = await this.rule(this.db, me, other, c?.id);
    const messages = c ? await this.db.query(`SELECT ${CHAT} FROM ${CHAT_FROM} WHERE m.conversation_id = $1 AND m.deleted_at IS NULL AND ($2::bigint IS NULL OR m.id < $2) ORDER BY m.id DESC LIMIT $3`, [c.id, q.before ?? null, q.limit]) : [];
    return { ...person, messagesLeft: rule.left, picturesAllowed: rule.pictures, messages: messages.reverse() };
  }

  async send(me: string, other: string, b: Outgoing) {
    await this.limiter.hit(`dm:${me}`, 20, 20);
    // Writing to many new people in one day is what spammers do.
    if (!(await this.find(this.db, me, other))) await this.limiter.hit(`dmnew:${me}`, 30, 86_400);
    const message = await this.db.tx(async (tx) => {
      await mayContact(tx, me, other);
      // Locks the conversation, so the limit for strangers cannot be passed by sending many at once.
      const c = (await tx.one(
        `INSERT INTO conversations (user_a, user_b, last_message_at) VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), now())
         ON CONFLICT (user_a, user_b) DO UPDATE SET last_message_at = now() RETURNING id`, [me, other]))!.id as string;
      const before = await sentBefore(tx, 'conversation_id', c, me, b.requestId);
      if (before) return before;
      await mayWrite(tx, me, b.body);
      const rule = await this.rule(tx, me, other, c);
      if (rule.left === 0) throw forbidden('wait_for_reply', 'Please wait until this person answers.');
      if ((b.pictureId || b.voiceId) && !rule.pictures) throw forbidden('pictures_later', 'You can send pictures and voice notes after this person answers or becomes your friend.');
      const m = await save(tx, 'conversation_id', c, me, b);
      // One waiting notification for each chat, however many messages arrive. It never shows the message itself.
      if (!(await tx.one(`SELECT 1 FROM notifications WHERE user_id = $1 AND kind = 'message' AND data = $2::jsonb AND read_at IS NULL LIMIT 1`, [other, { userId: me }]))) {
        const name = await nameOf(tx, me);
        await notify(tx, other, 'message', { en: { title: name, body: 'sent you a message.' }, ur: { title: name, body: 'نے آپ کو پیغام بھیجا ہے۔' } }, { userId: me });
      }
      return m;
    });
    await this.live.publish([{ users: [other], event: { type: 'chat', userId: me, message } }, { users: [me], event: { type: 'chat', userId: other, message } }]);
    return message;
  }

  async read(me: string, other: string, last: number) {
    const seen = await this.db.tx(async (tx) => {
      const c = await this.find(tx, me, other);
      if (!c) return false;
      await tx.query(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND kind = 'message' AND data = $2::jsonb AND read_at IS NULL`, [me, { userId: other }]);
      return (await tx.query('UPDATE messages SET read_at = now() WHERE conversation_id = $1 AND sender_id = $2 AND id <= $3 AND read_at IS NULL RETURNING id', [c.id, other, last])).length > 0;
    });
    if (seen) await this.live.publish([{ users: [other], event: { type: 'chat_read', userId: me, upTo: last } }, { users: [me], event: { type: 'chat_read', userId: other } }]);
  }

  /** Takes my own message back for both people. The row stays for reports. */
  async unsay(me: string, other: string, message: number) {
    const m: Row | undefined = await this.db.one(`UPDATE messages m SET deleted_at = now() FROM conversations c WHERE m.id = $3 AND m.conversation_id = c.id AND ${PAIR} AND m.sender_id = $1 AND m.deleted_at IS NULL RETURNING m.id`, [me, other, message]);
    if (!m) throw notFound('Message');
    await this.live.publish([{ users: [other], event: { type: 'chat_deleted', userId: me, id: message } }, { users: [me], event: { type: 'chat_deleted', userId: other, id: message } }]);
  }
}

@ApiTags('Private chat') @ApiBearerAuth()
@Controller('v1/chats')
export class ChatsController {
  constructor(@Inject(Chats) private readonly chats: Chats) {}

  /** My chats, newest first. */
  @Get() @UserOnly()
  list(@Me() me: UserCtx, @Query({ schema: page }) q: z.output<typeof page>) { return this.chats.list(me.id, q); }
  @Get('unread') @UserOnly()
  unread(@Me() me: UserCtx) { return this.chats.unread(me.id); }

  /** Oldest of the page first. messagesLeft: how many messages I may still send before this person answers; null without a limit. */
  @Get(':userId') @UserOnly()
  open(@Me() me: UserCtx, @Param('userId', id) other: string, @Query({ schema: history }) q: z.output<typeof history>) { return this.chats.open(me.id, other, q); }
  @Post(':userId/messages') @UserOnly()
  send(@Me() me: UserCtx, @Param('userId', id) other: string, @Body({ schema: outgoing }) b: Outgoing) { return this.chats.send(me.id, other, b); }
  /** I have seen everything up to this message. */
  @Post(':userId/read') @UserOnly() @HttpCode(204)
  read(@Me() me: UserCtx, @Param('userId', id) other: string, @Body({ schema: upTo }) b: z.output<typeof upTo>) { return this.chats.read(me.id, other, b.upTo); }
  @Delete(':userId/messages/:messageId') @UserOnly() @HttpCode(204)
  unsay(@Me() me: UserCtx, @Param('userId', id) other: string, @Param('messageId', messageId) message: number) { return this.chats.unsay(me.id, other, message); }
}
