import { Controller, Get, Inject, Injectable } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { randomInt } from 'node:crypto';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { choose } from '../common/chance.js';
import { Db, type Sql } from '../common/db.js';
import { notify } from '../notifications/notify.js';
import { PERSON } from '../rooms/snapshot.js';

export interface Odds { multiplier: number; weight: number }
/** Lucky points of one gift with multiplier 1. */
export const basePoints = (priceCoins: number) => Math.max(1, Math.floor(priceCoins / 1000));
/** One draw for each gift. */
export function drawAll(odds: Odds[], quantity: number, rng: (n: number) => number = (n) => randomInt(n)) {
  const count = new Map<number, number>();
  for (let i = 0; i < quantity; i++) { const { multiplier } = choose(odds, rng); count.set(multiplier, (count.get(multiplier) ?? 0) + 1); }
  return [...count].map(([multiplier, n]) => ({ multiplier, count: n })).sort((a, b) => b.multiplier - a.multiplier);
}

/**
 * Lucky gifts. The prize is points, never coins or earnings: points cannot be spent, sent or exchanged, they only open the badges and
 * frames in lucky_milestones. Everybody sees the chances before sending.
 */
@Injectable()
export class Lucky {
  constructor(@Inject(Db) private readonly db: Db) {}

  odds(sql: Sql) { return sql.query('SELECT multiplier, weight FROM lucky_odds ORDER BY multiplier') as Promise<unknown> as Promise<Odds[]>; }
  milestones(sql: Sql) {
    return sql.query(`SELECT m.points, CASE WHEN m.frame_id IS NULL THEN 'badges' ELSE 'frames' END AS kind, coalesce(f.name, b.name) AS name, coalesce(f.asset_url, b.asset_url) AS "assetUrl", coalesce(f.animated, b.animated) AS animated
      FROM lucky_milestones m LEFT JOIN frames f ON f.id = m.frame_id LEFT JOIN badges b ON b.id = m.badge_id ORDER BY m.points`);
  }

  /** The caller holds lockBag for the sender. */
  async draw(tx: Sql, userId: string, giftTransactionId: string, priceCoins: number, quantity: number) {
    const odds = await this.odds(tx);
    const hits = drawAll(odds, quantity), best = hits[0]!.multiplier, points = basePoints(priceCoins) * hits.reduce((n, h) => n + h.multiplier * h.count, 0);
    await tx.query('INSERT INTO lucky_draws (gift_transaction_id, user_id, points, best, detail) VALUES ($1,$2,$3,$4,$5)', [giftTransactionId, userId, points, best, { hits, odds }]);
    const total = (await tx.one('INSERT INTO lucky_points VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET points = lucky_points.points + EXCLUDED.points RETURNING points', [userId, points]))!.points as number;
    const won = await tx.query(
      `INSERT INTO inventory (user_id, frame_id, badge_id, source, source_reference) SELECT $1, m.frame_id, m.badge_id, 'game', 'lucky:' || m.points FROM lucky_milestones m
       WHERE m.points <= $2 AND NOT EXISTS (SELECT 1 FROM inventory i WHERE i.user_id = $1 AND i.source = 'game' AND i.source_reference = 'lucky:' || m.points AND i.revoked_at IS NULL) RETURNING source_reference AS ref`, [userId, total]);
    const unlocked = won.length ? (await this.milestones(tx)).filter((m) => won.some((w) => w.ref === `lucky:${m.points}`)) : [];
    for (const m of unlocked) await notify(tx, userId, 'lucky', {
      en: { title: `You unlocked: ${m.name}`, body: `You reached ${m.points.toLocaleString('en')} lucky points. It is in your bag.` },
      ur: { title: `نیا انعام: ${m.name}`, body: `آپ کے ${m.points.toLocaleString('en')} لکی پوائنٹس ہو گئے۔ انعام آپ کے بیگ میں ہے۔` },
    });
    return { points, best, hits, total, unlocked };
  }

  /** The caller holds lockBag for the sender. After a reversed gift its points go, and rewards that are no longer reached. */
  async reversed(tx: Sql, userId: string, giftTransactionId: string) {
    const d = await tx.one('SELECT points FROM lucky_draws WHERE gift_transaction_id = $1', [giftTransactionId]);
    if (!d) return 0;
    const left = (await tx.one('UPDATE lucky_points SET points = points - $2 WHERE user_id = $1 RETURNING points', [userId, d.points]))!.points as number;
    await tx.query(
      `UPDATE inventory SET revoked_at = now(), equipped = false WHERE user_id = $1 AND source = 'game' AND revoked_at IS NULL AND source_reference IN (SELECT 'lucky:' || points FROM lucky_milestones WHERE points > $2)`, [userId, left]);
    return d.points as number;
  }

  async view(userId: string) {
    const [on, odds, milestones, mine, winners] = await Promise.all([
      this.db.one(`SELECT bool_and(value::text::boolean) AS open FROM app_settings WHERE key IN ('gifts_enabled', 'lucky_gifts_enabled')`), this.odds(this.db), this.milestones(this.db),
      this.db.one('SELECT points FROM lucky_points WHERE user_id = $1', [userId]),
      this.db.query(
        `SELECT ${PERSON} AS person, d.points, d.best, d.created_at AS "createdAt", g.name AS gift, g.name_ur AS "giftUr" FROM lucky_draws d JOIN gift_transactions t ON t.id = d.gift_transaction_id AND t.status = 'completed'
         JOIN gifts g ON g.id = t.gift_id JOIN users u ON u.id = d.user_id AND u.status = 'active' JOIN profiles p ON p.user_id = u.id WHERE d.best >= 50 AND d.created_at > now() - interval '7 days' ORDER BY d.created_at DESC LIMIT 10`),
    ]);
    const points = (mine?.points ?? 0) as number;
    return { open: on!.open as boolean, points, total: odds.reduce((n, o) => n + o.weight, 0), odds, milestones: milestones.map((m) => ({ ...m, reached: m.points <= points })), winners };
  }
}

@ApiTags('Gifts') @ApiBearerAuth()
@Controller('v1/lucky')
export class LuckyController {
  constructor(@Inject(Lucky) private readonly lucky: Lucky) {}
  /** The chances of a lucky gift (weight / total), my points, what they open, and the big draws of the last seven days. */
  @Get() @UserOnly()
  view(@Me() me: UserCtx) { return this.lucky.view(me.id); }
}
