import { Controller, Get, HttpCode, Inject, Injectable, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { randomInt, randomUUID } from 'node:crypto';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { Db, type Row, type Sql } from '../common/db.js';
import { conflict } from '../common/errors.js';
import { DECOR, lockBag, type DecorKind } from '../content/store.js';
import { Events } from '../events/events.js';

const KIND = `CASE WHEN r.frame_id IS NOT NULL THEN 'frames' WHEN r.entrance_effect_id IS NOT NULL THEN 'entrances' WHEN r.badge_id IS NOT NULL THEN 'badges' END`;
/** SQL columns of a possible result. Needs blind_box_rewards r. */
export const RESULT = `r.id, r.name, r.weight, r.days, ${KIND} AS kind, coalesce(r.frame_id, r.entrance_effect_id, r.badge_id) AS "itemId"`;
const TODAY = `(now() AT TIME ZONE 'Asia/Karachi')::date`;
export const choose = <T extends { weight: number }>(list: T[], rng: (n: number) => number) => {
  let n = rng(list.reduce((sum, r) => sum + r.weight, 0));
  return list.find((r) => (n -= r.weight) < 0)!;
};

/** The Lucky Blind Box: free, once a day, only decorations, and everybody sees the exact chances. It has no price and never gives coins. */
@Injectable()
export class BlindBox {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Events) private readonly events: Events) {}

  /** What can come out now, with its chance: weight / total. */
  async list(sql: Sql = this.db) {
    const rows = await sql.query(`SELECT ${RESULT} FROM blind_box_rewards r WHERE r.active ORDER BY r.weight, r.name, r.id`), total = rows.reduce((n, r) => n + (r.weight as number), 0);
    return { total, rewards: await this.dress(rows, sql) };
  }
  /** Adds the item's own name and picture. */
  async dress(rows: Row[], sql: Sql = this.db) {
    const items = await this.events.named(rows.filter((r) => r.kind).map((r) => ({ from: 1, to: 1, kind: r.kind as DecorKind, itemId: r.itemId as string, days: null })), sql);
    return rows.map((r) => { const i = items.find((x) => x.itemId === r.itemId && x.kind === r.kind); return { ...r, itemName: i?.name ?? '', assetUrl: i?.assetUrl ?? '' }; });
  }
  private async today(sql: Sql, me: string) {
    const g = await sql.one(`SELECT ${RESULT}, (g.detail->>'already')::boolean AS already FROM game_rewards g JOIN blind_box_rewards r ON r.id = g.blind_box_reward_id WHERE g.user_id = $1 AND g.opened_on = ${TODAY}`, [me]);
    return g ? (await this.dress([g], sql))[0] : null;
  }
  async view(me: string) {
    const [g, list, today, at] = await Promise.all([this.db.one(`SELECT enabled FROM games WHERE key = 'blind_box'`), this.list(), this.today(this.db, me), this.db.one(`SELECT (${TODAY} + 1)::timestamp AT TIME ZONE 'Asia/Karachi' AS next`)]);
    return { open: g!.enabled as boolean, total: list.total, rewards: g!.enabled ? list.rewards : [], today, nextAt: at!.next as Date };
  }
  /** Asking twice on one day gives the same result again. */
  open(me: string) {
    return this.db.tx(async (tx) => {
      await lockBag(tx, me);
      const before = await this.today(tx, me);
      if (before) return before;
      const g = await tx.one(`SELECT enabled FROM games WHERE key = 'blind_box' FOR SHARE`), list = await this.list(tx);
      if (!g!.enabled || !list.total) throw conflict('box_closed', 'The Lucky Blind Box is closed at the moment.');
      const won = choose(list.rewards as unknown as { weight: number }[], (n) => randomInt(n)) as Row, id = randomUUID();
      let item: string | null = null, already = false;
      if (won.kind) {
        const { column } = DECOR[won.kind as DecorKind];
        already = !!(await tx.one(`SELECT 1 FROM inventory WHERE user_id = $1 AND ${column} = $2 AND revoked_at IS NULL AND expires_at IS NULL`, [me, won.itemId]));
        // A timed item that the person already has continues after its present end.
        if (!already) item = (await tx.one(
          `INSERT INTO inventory (user_id, ${column}, source, source_reference, expires_at)
           SELECT $1, $2, 'game', $3, greatest(now(), (SELECT max(expires_at) FROM inventory WHERE user_id = $1 AND ${column} = $2 AND revoked_at IS NULL)) + make_interval(days => $4::int) RETURNING id`,
          [me, won.itemId, `blind_box:${id}`, won.days]))!.id as string;
      }
      await tx.query(`INSERT INTO game_rewards (id, user_id, game_key, blind_box_reward_id, inventory_id, opened_on, detail) VALUES ($1,$2,'blind_box',$3,$4,${TODAY},$5)`,
        [id, me, won.id, item, { weight: won.weight, total: list.total, already }]);
      return { ...won, already };
    });
  }
}

@ApiTags('Games') @ApiBearerAuth()
@Controller('v1/blind-box')
export class BlindBoxController {
  constructor(@Inject(BlindBox) private readonly box: BlindBox) {}
  /** Every possible result with its chance (weight / total), and what I got today. */
  @Get() @UserOnly()
  view(@Me() me: UserCtx) { return this.box.view(me.id); }
  /** Free, once a day in Pakistan time. A repeated request returns the same result. */
  @Post('open') @UserOnly() @HttpCode(200)
  open(@Me() me: UserCtx) { return this.box.open(me.id); }
}
