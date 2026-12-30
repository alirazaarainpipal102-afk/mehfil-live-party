import { Body, Controller, Get, HttpCode, Inject, Injectable, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { BLOCKED, Me, UserOnly, type AdminCtx, type UserCtx } from '../common/access.js';
import { Db, type Row, type Sql } from '../common/db.js';
import { bad, conflict, forbidden, notFound } from '../common/errors.js';
import { audit } from '../admin/audit.js';
import { LEVEL } from '../membership/levels.js';
import { notify } from '../notifications/notify.js';
import { Live, type Outgoing } from '../rooms/live.js';
import { COINS_TODAY, PERSON, ROOM_COINS } from '../rooms/snapshot.js';
import { once, post, type Entry } from '../ledger/ledger.js';
import { lockBag } from './bag.js';
import { Lucky } from './lucky.js';
import { primeBadge, primeReversed } from './prime.js';

export const requestId = z.string().regex(/^[A-Za-z0-9-]{8,64}$/);
export const GIFT = `g.id, g.code, g.name, g.name_ur AS "nameUr", g.category, g.price_coins AS "priceCoins", g.image_url AS "imageUrl", g.animation_url AS "animationUrl", g.animation_ms AS "animationMs", g.golden_glory_position AS "goldenGloryPosition"`;
/** The drawer's tabs. Lucky, Prime Set and Golden Glory are categories; every other gift is Premium from this price on, else Standard. */
const PREMIUM_FROM = 200_000, OWN_TAB = ['lucky', 'prime', 'golden_glory'], HOT = 12, HOT_MS = 60_000;
/** Lucky draws from this multiplier on are announced in every room too. */
const LUCKY_EVERYWHERE = 500;
/** The same gift to the same person within this time continues a combo. */
const COMBO = `interval '10 seconds'`;
const AVAILABLE = `(g.enabled AND (g.available_from IS NULL OR g.available_from <= now()) AND (g.available_until IS NULL OR g.available_until > now()))`;

const sendBody = z.object({
  giftId: z.uuid(), receiverId: z.uuid(), roomId: z.uuid().optional(), quantity: z.number().int().min(1).max(9999),
  /** The price the person saw. If it changed meanwhile, nothing is charged. */
  priceCoins: z.number().int().positive(),
  requestId,
});
type Send = z.output<typeof sendBody>;
const historyQuery = z.object({ direction: z.enum(['sent', 'received']), before: z.iso.datetime({ offset: true }).optional(), limit: z.coerce.number().int().min(1).max(100).default(30) });

/** Collection rows, completion and rewards follow gift transactions; nothing else may create them. */
@Injectable()
export class GoldenGlory {
  /** One change to a person's collection at a time, so the tenth gift is never missed or counted twice. */
  private lock(tx: Sql, userId: string) { return tx.query(`SELECT pg_advisory_xact_lock(hashtextextended('golden_glory:' || $1::text, 0))`, [userId]); }

  async received(tx: Sql, userId: string, giftId: string, giftTransactionId: string) {
    await this.lock(tx, userId);
    const isNew = !!await tx.one('INSERT INTO golden_glory_collections (user_id, gift_id, gift_transaction_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING gift_id', [userId, giftId, giftTransactionId]);
    const collected = (await tx.one('SELECT count(*)::int AS n FROM golden_glory_collections WHERE user_id = $1', [userId]))!.n as number;
    let completed = false;
    if (isNew && collected === 10) {
      completed = true;
      await tx.query('INSERT INTO golden_glory_completions (user_id) VALUES ($1)', [userId]);
      await tx.query(
        `INSERT INTO inventory (user_id, frame_id, entrance_effect_id, badge_id, source, source_reference)
         SELECT $1, i.frame, i.entrance, i.badge, 'golden_glory', $2
         FROM golden_glory_rewards r, LATERAL (VALUES (r.frame_id, NULL::uuid, NULL::uuid), (NULL, r.entrance_effect_id, NULL), (NULL, NULL, r.badge_id)) AS i(frame, entrance, badge)`,
        [userId, `gift:${giftTransactionId}`]);
      await notify(tx, userId, 'golden_glory', {
        en: { title: 'Golden Glory complete', body: 'You received all ten gifts. Your frame, entrance and badge are in your bag.' },
        ur: { title: 'گولڈن گلوری مکمل', body: 'آپ کو دسوں تحفے مل گئے۔ آپ کا فریم، انٹری اور بیج آپ کے بیگ میں ہیں۔' },
      });
    }
    return { isNew, collected, completed };
  }

  /** After a reversal: another real gift of the same kind takes its place, otherwise the gift, and any completion, is withdrawn. */
  async reversed(tx: Sql, userId: string, giftId: string, giftTransactionId: string) {
    await this.lock(tx, userId);
    if (!await tx.one('SELECT 1 FROM golden_glory_collections WHERE user_id = $1 AND gift_transaction_id = $2', [userId, giftTransactionId])) return { removed: false, completionWithdrawn: false };
    const other = await tx.one(`SELECT id, created_at FROM gift_transactions WHERE receiver_id = $1 AND gift_id = $2 AND status = 'completed' ORDER BY created_at LIMIT 1`, [userId, giftId]);
    if (other) {
      await tx.query('UPDATE golden_glory_collections SET gift_transaction_id = $3, received_at = $4 WHERE user_id = $1 AND gift_id = $2', [userId, giftId, other.id, other.created_at]);
      return { removed: false, completionWithdrawn: false };
    }
    await tx.query('DELETE FROM golden_glory_collections WHERE user_id = $1 AND gift_id = $2', [userId, giftId]);
    const withdrawn = !!await tx.one('DELETE FROM golden_glory_completions WHERE user_id = $1 RETURNING user_id', [userId]);
    if (withdrawn) await tx.query(`UPDATE inventory SET revoked_at = now(), equipped = false WHERE user_id = $1 AND source = 'golden_glory' AND revoked_at IS NULL`, [userId]);
    return { removed: true, completionWithdrawn: withdrawn };
  }

  async showcase(db: Sql, userId: string) {
    const gifts = await db.query(
      `SELECT ${GIFT}, c.received_at AS "receivedAt" FROM gifts g LEFT JOIN golden_glory_collections c ON c.gift_id = g.id AND c.user_id = $1
       WHERE g.golden_glory_position IS NOT NULL ORDER BY g.golden_glory_position`, [userId]);
    const done = await db.one('SELECT completed_at FROM golden_glory_completions WHERE user_id = $1', [userId]);
    return { collected: gifts.filter((g) => g.receivedAt).length, completedAt: (done?.completed_at ?? null) as Date | null, gifts };
  }
}

@Injectable()
export class Gifts {
  private hot = { until: 0, codes: [] as string[] };
  constructor(@Inject(Db) private readonly db: Db, @Inject(GoldenGlory) private readonly glory: GoldenGlory, @Inject(Lucky) private readonly lucky: Lucky, @Inject(Live) private readonly live: Live) {}

  async settings(db: Sql = this.db) {
    const r = (await db.one(
      `SELECT (SELECT value::text::int FROM app_settings WHERE key = 'gift_receiver_share_bps') AS "receiverShareBps", (SELECT value::text::boolean FROM app_settings WHERE key = 'gifts_enabled') AS "sendingEnabled",
         (SELECT value::text::boolean FROM app_settings WHERE key = 'lucky_gifts_enabled') AS "luckyEnabled",
         (SELECT value::text::bigint FROM app_settings WHERE key = 'gift_banner_min_coins') AS "bannerMinCoins"`))!;
    return r as { receiverShareBps: number; sendingEnabled: boolean; luckyEnabled: boolean; bannerMinCoins: number };
  }

  async catalogue() {
    const [categories, gifts, s] = await Promise.all([
      this.db.query('SELECT key, name, name_ur AS "nameUr" FROM gift_categories ORDER BY sort_order'),
      this.db.query(`SELECT ${GIFT} FROM gifts g JOIN gift_categories c ON c.key = g.category WHERE ${AVAILABLE} ORDER BY c.sort_order, g.sort_order, g.price_coins, g.id`),
      this.settings(),
    ]);
    const shown = gifts.filter((g) => s.luckyEnabled || g.category !== 'lucky').map((g): Row => ({ ...g, tab: OWN_TAB.includes(g.category) ? g.category : g.priceCoins >= PREMIUM_FROM ? 'premium' : 'standard' }));
    const popular = await this.popular(), hot = popular.map((id) => shown.find((g) => g.id === id)).filter((g) => !!g).slice(0, HOT);
    // Until enough has been sent, the cheapest gifts fill the tab.
    for (const g of [...shown].sort((a, b) => a.priceCoins - b.priceCoins)) if (hot.length < HOT && !hot.includes(g)) hot.push(g);
    return { sendingEnabled: s.sendingEnabled, categories, gifts: shown, hot: hot.map((g) => g.id as string) };
  }

  /** The gifts sent most often in the last seven days, counted at most once a minute. */
  private async popular() {
    if (this.hot.until < Date.now()) {
      const codes = (await this.db.query(`SELECT gift_id AS id FROM gift_transactions WHERE status = 'completed' AND created_at > now() - interval '7 days' GROUP BY gift_id ORDER BY count(*) DESC, gift_id LIMIT 40`)).map((r) => r.id as string);
      this.hot = { until: Date.now() + HOT_MS, codes };
    }
    return this.hot.codes;
  }

  /** Everyone in the room gets one `gift` event, with what the phone needs to play the animation. The biggest gifts are also announced in every room. */
  async send(senderId: string, b: Send) {
    if (senderId === b.receiverId) throw bad('own_gift', 'You cannot send a gift to yourself.');
    let events: Outgoing[] = [];
    const result = await this.db.tx((tx) => { events = []; return once(tx, `user:${senderId}`, b.requestId, 'gift', async () => {
      const s = await this.settings(tx);
      if (!s.sendingEnabled) throw forbidden('gifts_closed', 'Gifts are closed at the moment.');
      const gift = await tx.one(`SELECT g.id, g.name, g.category, g.price_coins, g.golden_glory_position FROM gifts g WHERE g.id = $1 AND ${AVAILABLE}`, [b.giftId]);
      if (!gift || (gift.category === 'lucky' && !s.luckyEnabled)) throw notFound('Gift');
      if (gift.category === 'lucky' && b.quantity > 999) throw bad('too_many', 'At most 999 lucky gifts at once.');
      if (gift.price_coins !== b.priceCoins) throw conflict('price_changed', 'The price of this gift has changed. Please check it again.');
      const receiver = await tx.one(
        `SELECT ${BLOCKED} AS blocked, EXISTS (SELECT 1 FROM user_blocks x WHERE (x.blocker_id, x.blocked_id) IN (($1, $2), ($2, $1))) AS apart FROM users u WHERE u.id = $1`, [b.receiverId, senderId]);
      if (!receiver || receiver.blocked) throw notFound('User');
      if (receiver.apart) throw forbidden('blocked', 'You cannot send a gift to this person.');
      if (b.roomId) {
        const here = await tx.one(`SELECT count(*)::int AS n FROM room_visits v JOIN rooms r ON r.id = v.room_id WHERE r.id = $1 AND r.status <> 'closed' AND v.left_at IS NULL AND v.user_id IN ($2, $3)`, [b.roomId, senderId, b.receiverId]);
        if (here!.n !== 2) throw conflict('not_in_room', 'Both people must be in the room.');
      }
      if (gift.category === 'lucky' || gift.category === 'prime') await lockBag(tx, senderId);
      const total = gift.price_coins * b.quantity, earnings = Math.floor((total * s.receiverShareBps) / 10_000);
      const entries: Entry[] = [{ user: senderId, account: 'purchased_coins', amount: -total }, { account: 'sys_coins_spent', amount: total }];
      if (earnings) entries.push({ user: b.receiverId, account: 'eligible_earnings', amount: earnings }, { account: 'sys_earnings_issued', amount: -earnings });
      const ledgerId = await post(tx, { type: 'gift', reference: `gift:${senderId}:${b.requestId}`, entries, detail: { giftId: gift.id, quantity: b.quantity, receiverId: b.receiverId, shareBps: s.receiverShareBps } });
      const combo = ((await tx.one(
        `SELECT combo FROM gift_transactions WHERE sender_id = $1 AND receiver_id = $2 AND gift_id = $3 AND quantity = $4 AND room_id IS NOT DISTINCT FROM $5 AND status = 'completed' AND created_at > now() - ${COMBO} ORDER BY created_at DESC LIMIT 1`,
        [senderId, b.receiverId, gift.id, b.quantity, b.roomId ?? null]))?.combo ?? 0) as number + 1;
      const id = (await tx.one(
        `INSERT INTO gift_transactions (gift_id, sender_id, receiver_id, room_id, quantity, unit_coins, total_coins, receiver_earnings, ledger_transaction_id, combo) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [gift.id, senderId, b.receiverId, b.roomId ?? null, b.quantity, gift.price_coins, total, earnings, ledgerId, combo]))!.id as string;
      const goldenGlory = gift.golden_glory_position ? await this.glory.received(tx, b.receiverId, gift.id, id) : null;
      const lucky = gift.category === 'lucky' ? await this.lucky.draw(tx, senderId, id, gift.price_coins, b.quantity) : null;
      const primeBadgeNew = gift.category === 'prime' && await primeBadge(tx, senderId);
      const coins = (await tx.one(`SELECT balance FROM accounts WHERE user_id = $1 AND kind = 'purchased_coins'`, [senderId]))!.balance as number;
      if (b.roomId) {
        const shown = (await tx.one(
          `SELECT (SELECT to_jsonb(x) FROM (SELECT ${GIFT} FROM gifts g WHERE g.id = $1) x) AS gift, (SELECT ${PERSON} FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $2) AS sender,
             (SELECT ${PERSON} FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $3) AS receiver, ${ROOM_COINS('$4::uuid')} AS "roomCoins", ${COINS_TODAY('$4::uuid', '$3::uuid')} AS "receiverCoins",
             (SELECT json_build_object('id', r.id, 'publicId', r.public_id, 'title', r.title) FROM rooms r WHERE r.id = $4 AND r.visibility = 'public') AS place`, [gift.id, senderId, b.receiverId, b.roomId]))!;
        const { place, roomCoins, receiverCoins, ...who } = shown;
        events = [{ roomId: b.roomId, event: { type: 'gift', id, quantity: b.quantity, combo, ...who, roomCoins, receiverCoins, goldenGloryCompleted: !!goldenGlory?.completed, ...(lucky && { lucky: { points: lucky.points, best: lucky.best } }) } }];
        // Rooms that are not public are never named to others.
        if (total >= s.bannerMinCoins || (lucky && lucky.best >= LUCKY_EVERYWHERE)) events.push({ everywhere: true, event: { type: 'gift_banner', id, quantity: b.quantity, ...who, room: place, ...(lucky && { lucky: { points: lucky.points, best: lucky.best } }) } });
      }
      return { id, totalCoins: total, purchasedCoins: coins, goldenGlory, lucky, combo, primeBadgeNew };
    }); });
    await this.live.publish(events);
    return result;
  }

  history(userId: string, q: z.output<typeof historyQuery>) {
    const [mine, other] = q.direction === 'sent' ? ['sender_id', 'receiver_id'] : ['receiver_id', 'sender_id'];
    return this.db.query(
      `SELECT t.id, ${GIFT.replace('g.id', 'g.id AS "giftId"')}, t.quantity, t.total_coins AS "totalCoins", ${q.direction === 'received' ? 't.receiver_earnings AS "receiverEarnings",' : ''} t.status, t.created_at AS "createdAt",
         u.id AS "userId", u.public_id AS "userPublicId", p.display_name AS "displayName"
       FROM gift_transactions t JOIN gifts g ON g.id = t.gift_id JOIN users u ON u.id = t.${other} JOIN profiles p ON p.user_id = u.id
       WHERE t.${mine} = $1 AND ($2::timestamptz IS NULL OR t.created_at < $2) ORDER BY t.created_at DESC, t.id LIMIT $3`, [userId, q.before ?? null, q.limit]);
  }

  /** Returns the sender's coins and takes back the receiver's earnings. Fails if those earnings are already used. */
  async reverse(tx: Sql, a: Pick<AdminCtx, 'id' | 'ip'>, id: string, by: { requestedBy: string; reason: string; approvalId?: string }) {
    const t = await tx.one('SELECT t.*, g.golden_glory_position, g.category FROM gift_transactions t JOIN gifts g ON g.id = t.gift_id WHERE t.id = $1 FOR UPDATE OF t', [id]);
    if (!t) throw notFound('Gift transaction');
    if (t.status !== 'completed') throw conflict('already_reversed', 'This gift was already reversed.');
    if (t.category === 'lucky' || t.category === 'prime' || await tx.one('SELECT 1 FROM lucky_draws WHERE gift_transaction_id = $1', [id])) await lockBag(tx, t.sender_id);
    const entries: Entry[] = [{ user: t.sender_id, account: 'purchased_coins', amount: t.total_coins }, { account: 'sys_coins_spent', amount: -t.total_coins }];
    if (t.receiver_earnings) entries.push({ user: t.receiver_id, account: 'eligible_earnings', amount: -t.receiver_earnings }, { account: 'sys_earnings_issued', amount: t.receiver_earnings });
    const transactionId = await post(tx, { type: 'reversal', reference: by.approvalId ? `approval:${by.approvalId}` : `gift_reversal:${id}`, reverses: t.ledger_transaction_id, adminId: by.requestedBy, reason: by.reason, entries, detail: { giftTransactionId: id } })
      .catch((e) => { throw (e as { constraint?: string }).constraint === 'no_overdraft' ? conflict('earnings_used', 'The receiver no longer has these earnings, so the gift cannot be reversed.') : e; });
    await tx.query(`UPDATE gift_transactions SET status = 'reversed' WHERE id = $1`, [id]);
    const goldenGlory = t.golden_glory_position ? await this.glory.reversed(tx, t.receiver_id, t.gift_id, id) : null;
    if (t.category === 'prime') await primeReversed(tx, t.sender_id);
    const luckyPoints = await this.lucky.reversed(tx, t.sender_id, id);
    await audit(tx, a, 'gift.reversed', { type: 'user', id: t.receiver_id }, { giftTransactionId: id, transactionId, senderId: t.sender_id, coins: t.total_coins, earnings: t.receiver_earnings, goldenGlory, ...(luckyPoints && { luckyPoints }), ...(by.approvalId && { approvalId: by.approvalId }) }, by.reason);
    return { transactionId, goldenGlory };
  }
}

@ApiTags('Gifts') @ApiBearerAuth()
@Controller('v1')
export class GiftsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Gifts) private readonly gifts: Gifts, @Inject(GoldenGlory) private readonly glory: GoldenGlory) {}

  /** Categories and the gifts that can be sent now. */
  @Get('gifts') @UserOnly() catalogue() { return this.gifts.catalogue(); }

  /** Send the same requestId again after a lost reply: the gift is charged once. */
  @Post('gifts/send') @UserOnly() @HttpCode(200)
  send(@Me() me: UserCtx, @Body({ schema: sendBody }) b: Send) { return this.gifts.send(me.id, b); }

  @Get('me/gifts') @UserOnly()
  history(@Me() me: UserCtx, @Query({ schema: historyQuery }) q: z.output<typeof historyQuery>) { return this.gifts.history(me.id, q); }

  /** What others see on a profile: VIP and SVIP levels, Golden Glory collection and tag, and the frame, entrance and badges in use. */
  @Get('users/:id/showcase') @UserOnly()
  async showcase(@Param('id', { schema: z.uuid() }) id: string) {
    if (!await this.db.one(`SELECT 1 FROM users WHERE id = $1 AND status <> 'deleted'`, [id])) throw notFound('User');
    const [goldenGlory, levels, wearing] = await Promise.all([this.glory.showcase(this.db, id), this.db.one(`SELECT ${LEVEL('vip', '$1')} AS vip, ${LEVEL('svip', '$1')} AS svip`, [id]), this.db.query(
      `SELECT x.kind, x.id, x.name, x.asset_url AS "assetUrl", x.animated, x.animation_ms AS "animationMs" FROM inventory i JOIN LATERAL (
         SELECT 'frame' AS kind, id, name, asset_url, animated, NULL::int AS animation_ms FROM frames WHERE id = i.frame_id
         UNION ALL SELECT 'entrance', id, name, asset_url, animated, animation_ms FROM entrance_effects WHERE id = i.entrance_effect_id
         UNION ALL SELECT 'badge', id, name, asset_url, animated, NULL FROM badges WHERE id = i.badge_id) x ON true
       WHERE i.user_id = $1 AND i.equipped AND i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > now()) ORDER BY i.acquired_at`, [id])]);
    return { goldenGlory, goldenGloryTag: !!goldenGlory.completedAt, ...levels, wearing };
  }
}
