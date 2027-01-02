import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { Db, isDuplicate, type Sql } from '../common/db.js';
import { bad, conflict, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { attach, attachmentIds } from '../support/attachments.js';

export const KINDS = ['user', 'room', 'chat', 'harassment', 'fraud', 'payment', 'seller', 'family', 'cheating'] as const;
const reportBody = z.object({
  kind: z.enum(KINDS),
  userId: z.uuid().optional(), roomId: z.uuid().optional(), familyId: z.uuid().optional(),
  /** The game in which somebody cheated. Both must have played in it. */
  gameId: z.uuid().optional(),
  /** The reported message. Its sender becomes the reported person. */
  messageId: z.number().int().positive().optional(),
  /** A reported moment, or a comment under one. Its writer becomes the reported person. */
  momentId: z.number().int().positive().optional(), commentId: z.number().int().positive().optional(),
  /** Needed for payment disputes. */
  transactionReference: z.string().trim().min(3).max(100).optional(),
  details: z.string().trim().max(2000).default(''), attachmentIds,
});
type Report = z.output<typeof reportBody>;
/** At least one of these must be given for each kind. */
const NEEDS: Record<Report['kind'], (keyof Report)[]> = {
  user: ['userId', 'momentId', 'commentId'], harassment: ['userId', 'messageId', 'momentId', 'commentId'], fraud: ['userId', 'messageId', 'momentId', 'commentId'], cheating: ['userId'], seller: ['userId'],
  room: ['roomId'], chat: ['messageId'], family: ['familyId'], payment: ['transactionReference'],
};

@ApiTags('Reports') @ApiBearerAuth()
@Controller('v1/reports')
export class ReportsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Limiter) private readonly limiter: Limiter) {}

  @Get() @UserOnly()
  mine(@Me() me: UserCtx) {
    return this.db.query('SELECT id, number, kind, status, created_at AS "createdAt", closed_at AS "closedAt" FROM reports WHERE reporter_id = $1 ORDER BY number DESC LIMIT 100', [me.id]);
  }

  /** The server itself copies what was reported, so it can be reviewed even if it is changed or removed later. */
  @Post() @UserOnly()
  async create(@Me() me: UserCtx, @Body({ schema: reportBody }) b: Report) {
    await this.limiter.hit(`report:${me.id}`, 20, 86_400);
    if (!NEEDS[b.kind].some((k) => b[k] !== undefined)) throw bad('target_missing', `This report needs: ${NEEDS[b.kind].join(' or ')}.`);
    try {
      return await this.db.tx(async (tx) => {
        const evidence: Record<string, unknown> = {};
        let target = b.userId ?? null;
        if (b.roomId) {
          const r = await tx.one('SELECT title, announcement, category, cover_url AS "coverUrl", background_url AS "backgroundUrl", public_id AS "publicId", owner_id FROM rooms WHERE id = $1', [b.roomId]);
          if (!r) throw notFound('Room');
          const { owner_id, ...room } = r;
          evidence.room = room;
          if (b.kind === 'room') target = owner_id;
        }
        if (b.familyId) {
          const f = await tx.one('SELECT name::text, tag, notice, logo_url AS "logoUrl", public_id AS "publicId", owner_id FROM families WHERE id = $1', [b.familyId]);
          if (!f) throw notFound('Family');
          const { owner_id, ...family } = f;
          evidence.family = family;
          if (b.kind === 'family') target = owner_id;
        }
        if (b.gameId) {
          const g = await tx.one(`SELECT s.id, s.game_key AS game, s.mode, s.status, s.created_at AS "createdAt" FROM game_sessions s WHERE s.id = $1
            AND EXISTS (SELECT 1 FROM game_players p WHERE p.session_id = s.id AND p.user_id = $2) AND EXISTS (SELECT 1 FROM game_players p WHERE p.session_id = s.id AND p.user_id = $3)`, [b.gameId, me.id, b.userId ?? null]);
          if (!g) throw notFound('Game');
          evidence.game = g;
        }
        if (b.messageId) { const m = await this.conversation(tx, me.id, b.messageId); evidence.messages = m.messages; target = m.sender; }
        if (b.momentId || b.commentId) {
          const m = await tx.one(
            b.commentId
              ? `SELECT c.id, 'comment' AS what, c.user_id, c.body, '' AS "pictureUrl", c.created_at AS "createdAt" FROM moment_comments c WHERE c.id = $1 AND c.removed_at IS NULL`
              : `SELECT m.id, 'moment' AS what, m.user_id, m.body, CASE WHEN m.picture_id IS NULL THEN '' ELSE '/v1/pictures/' || m.picture_id END AS "pictureUrl", m.created_at AS "createdAt" FROM moments m WHERE m.id = $1 AND m.removed_at IS NULL`,
            [b.commentId ?? b.momentId]);
          if (!m) throw notFound('Moment');
          const { user_id, ...moment } = m;
          evidence.moment = moment;
          target = user_id;
        }
        if (target) {
          const u = await tx.one(
            `SELECT u.public_id AS "publicId", u.username::text, p.display_name AS "displayName", p.bio, p.photo_url AS "photoUrl", EXISTS (SELECT 1 FROM sellers s WHERE s.user_id = u.id) AS seller
             FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1 AND u.status <> 'deleted'`, [target]);
          if (!u) throw notFound('User');
          if (target === me.id) throw bad('own_account', 'You cannot report yourself.');
          const { seller, ...user } = u;
          if (b.kind === 'seller' && !seller) throw bad('not_a_seller', 'This person is not a coin seller.');
          evidence.user = user;
        }
        const key = [b.kind, target, b.roomId, b.messageId, b.familyId, b.transactionReference, ...(b.gameId ? [b.gameId] : []), ...(b.momentId ? [`moment ${b.momentId}`] : []), ...(b.commentId ? [`comment ${b.commentId}`] : [])].map((x) => x ?? '').join('|');
        const r = (await tx.one(
          `INSERT INTO reports (reporter_id, kind, target_user_id, target_room_id, target_message_id, target_family_id, transaction_reference, details, evidence, subject_key, target_game_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id, number`,
          [me.id, b.kind, target, b.roomId ?? null, b.messageId ?? null, b.familyId ?? null, b.transactionReference ?? null, b.details, evidence, key, b.gameId ?? null]))!;
        await attach(tx, me.id, b.attachmentIds, { report: r.id });
        return { id: r.id as string, number: r.number as number };
      });
    } catch (e) {
      if (isDuplicate(e, 'reports_one_open')) throw conflict('already_reported', 'You already reported this. We are looking into it.');
      throw e;
    }
  }

  /** The message with the five before and after it. Only for somebody who could read it. */
  private async conversation(tx: Sql, me: string, id: number) {
    const m = await tx.one(
      `SELECT m.sender_id, m.room_id, m.conversation_id, m.family_id FROM messages m WHERE m.id = $1 AND (
         EXISTS (SELECT 1 FROM room_visits v WHERE v.room_id = m.room_id AND v.user_id = $2)
         OR EXISTS (SELECT 1 FROM conversations c WHERE c.id = m.conversation_id AND $2 IN (c.user_a, c.user_b))
         OR EXISTS (SELECT 1 FROM family_members f WHERE f.family_id = m.family_id AND f.user_id = $2))`, [id, me]);
    if (!m) throw notFound('Message');
    const column = m.room_id ? 'room_id' : m.conversation_id ? 'conversation_id' : 'family_id';
    const near = (op: string, order: string) =>
      `(SELECT x.id, x.sender_id, x.kind, x.body, x.media_url, x.created_at FROM messages x WHERE x.${column} = $1 AND x.id ${op} $2 ORDER BY x.id ${order} LIMIT ${op === '=' ? 1 : 5})`;
    const messages = await tx.query(
      `SELECT x.id, x.id = $2 AS reported, u.public_id AS "senderPublicId", p.display_name AS "senderName", x.kind, x.body, x.media_url AS "mediaUrl", (SELECT y.id FROM attachments y WHERE y.message_id = x.id) AS "pictureId", x.created_at AS "createdAt"
       FROM (${near('<', 'DESC')} UNION ALL ${near('=', 'ASC')} UNION ALL ${near('>', 'ASC')}) x JOIN users u ON u.id = x.sender_id JOIN profiles p ON p.user_id = u.id ORDER BY x.id`, [m[column], id]);
    return { sender: m.sender_id as string, messages };
  }
}
