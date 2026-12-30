import { Body, Controller, Get, HttpCode, Inject, Injectable, Put, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, Perm, type AdminCtx } from '../common/access.js';
import { audit } from '../admin/audit.js';
import { CONFIG, type Config } from '../common/config.js';
import { Db } from '../common/db.js';
import { conflict } from '../common/errors.js';
import { PlayPurchases } from './play.js';
import { checkEconomy, moneySettings, reason } from './shared.js';

const amount = z.number().int().min(1).max(1e12), rate = z.number().int().min(100).max(1e9);
const change = z.object({
  payments_enabled: z.boolean(), withdrawals_enabled: z.boolean(), seller_trading_enabled: z.boolean(),
  /** Whole rupees, so a payout is always whole paisa. */
  paisa_per_usd: z.number().int().min(10_000).max(100_000).multipleOf(100),
  official_coins_per_1000_pkr: rate, seller_coins_per_1000_pkr: rate, wholesale_coins_per_1000_pkr: rate,
  official_withdrawal_hours: z.number().int().min(1).max(720),
  dual_approval_threshold: amount, recharge_dual_approval_coins: amount, withdrawal_dual_approval_cents: amount,
}).partial().strict().refine((o) => Object.keys(o).length > 0, 'nothing to change');
const body = z.object({ changes: change, reason });

@ApiTags('Admin: money settings')
@Controller('v1/admin/settings/money')
export class MoneySettingsController {
  constructor(@Inject(Db) private readonly db: Db) {}
  @Get() @Perm('dashboard.finance')
  read() { return moneySettings(this.db); }

  /**
   * Coin rates guide package prices, seller stock and seller sales; prices of existing packages do not change by themselves.
   * 2,000,000 earnings = 1 USD and the minimum withdrawal cannot be changed here. A new PKR rate applies to new withdrawals only.
   */
  @Put() @Perm('settings.manage', { confirm: true }) @HttpCode(200)
  async update(@Admin() a: AdminCtx, @Body({ schema: body }) b: z.output<typeof body>) {
    await this.db.tx(async (tx) => {
      const before = await moneySettings(tx);
      if (b.changes.payments_enabled && !await tx.one('SELECT 1 FROM payment_methods WHERE enabled')) throw conflict('no_payment_method', 'Turn on a payment method with instructions first.');
      for (const [k, v] of Object.entries(b.changes)) await tx.query('UPDATE app_settings SET value = $2::jsonb, updated_by = $3, updated_at = now() WHERE key = $1', [k, JSON.stringify(v), a.id]);
      await checkEconomy(tx);
      await audit(tx, a, 'settings.money_changed', { type: 'settings', id: 'money' }, { before: Object.fromEntries(Object.keys(b.changes).map((k) => [k, before[k as keyof typeof before]])), after: b.changes }, b.reason);
    });
    return this.read();
  }
}

/** Closes orders nobody paid, follows Google Play and deletes pictures nobody attached. Safe to run on several servers at once. */
@Injectable()
export class MoneyJobs implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(@Inject(Db) private readonly db: Db, @Inject(CONFIG) private readonly config: Config, @Inject(PlayPurchases) private readonly play: PlayPurchases) {}
  onModuleInit() {
    if (this.config.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.run().catch((e: Error) => console.error('money jobs', e.message)), 10 * 60_000);
    this.timer.unref();
  }
  onModuleDestroy() { clearInterval(this.timer); }
  async run() {
    await this.db.query(`UPDATE recharge_orders SET status = 'expired' WHERE status = 'pending' AND expires_at < now()`);
    await this.db.query(`DELETE FROM private_files f WHERE created_at < now() - interval '1 day'
      AND NOT EXISTS (SELECT 1 FROM payments WHERE receipt_file_id = f.id) AND NOT EXISTS (SELECT 1 FROM withdrawals WHERE proof_file_id = f.id)`);
    await this.play.run();
  }
}
