import { db, z } from './core.js';

/** Every tunable number lives here; admins override it through app_settings/public. */
export const settingsSchema = z.object({
  // Requested proposal: 2,000,000 coins = 1 USD = 280 PKR. See docs before enabling real money.
  coinsPerUsd: z.number().int().min(1).max(1e9),
  diamondsPerUsd: z.number().int().min(1).max(1e9),
  pkrPerUsd: z.number().positive().max(10000),
  hostShareBps: z.number().int().min(0).max(8000),
  agencyCommissionBps: z.number().int().min(0).max(2000),
  coinsPerExp: z.number().int().min(1),
  pointsToCoins: z.number().int().min(0).max(1000),
  diamondsToCoinsBps: z.number().int().min(0).max(10000),
  familyCreateCost: z.number().int().min(0),
  familyWeeklyGoal: z.number().int().min(1),
  familyWeeklyRewardPoints: z.number().int().min(0),
  payments: z.object({ mode: z.enum(['disabled', 'mock', 'sandbox', 'live']), legalApproved: z.boolean() }),
  coinTradingEnabled: z.boolean(),
  withdrawals: z.object({
    enabled: z.boolean(), minDiamonds: z.number().int().min(1), dailyMaxDiamonds: z.number().int().min(1),
    minAccountAgeDays: z.number().int().min(0),
  }),
  packages: z.array(z.object({ id: z.string(), coins: z.number().int().positive(), paisa: z.number().int().positive() })).max(20),
  tasks: z.array(z.object({
    id: z.string(), metric: z.enum(['checkin', 'join_room', 'seat_minutes', 'send_gift', 'receive_gift']),
    target: z.number().int().positive(), points: z.number().int().min(0), hostOnly: z.boolean(),
  })).max(30),
  salaryTiers: z.array(z.object({ minMinutes: z.number().int().min(0), minDiamonds: z.number().int().min(0), salary: z.number().int().min(0) })).max(20),
  wheel: z.array(z.object({ points: z.number().int().min(0), weight: z.number().int().positive() })).min(2).max(12),
  blockedWords: z.array(z.string().min(2).max(40)).max(500),
}).strict();
export type Settings = z.infer<typeof settingsSchema>;

export const defaults: Settings = {
  coinsPerUsd: 2_000_000, diamondsPerUsd: 2_000_000, pkrPerUsd: 280,
  hostShareBps: 5000, agencyCommissionBps: 500, coinsPerExp: 1000,
  pointsToCoins: 10, diamondsToCoinsBps: 10000,
  familyCreateCost: 500_000, familyWeeklyGoal: 5_000, familyWeeklyRewardPoints: 500,
  payments: { mode: 'disabled', legalApproved: false },
  coinTradingEnabled: false,
  withdrawals: { enabled: false, minDiamonds: 10_000_000, dailyMaxDiamonds: 200_000_000, minAccountAgeDays: 14 },
  packages: [
    { id: 'p1', coins: 1_000_000, paisa: 14_000 }, { id: 'p2', coins: 2_000_000, paisa: 28_000 },
    { id: 'p5', coins: 10_000_000, paisa: 140_000 }, { id: 'p10', coins: 20_000_000, paisa: 280_000 },
  ],
  tasks: [
    { id: 'checkin', metric: 'checkin', target: 1, points: 50, hostOnly: false },
    { id: 'join3', metric: 'join_room', target: 3, points: 50, hostOnly: false },
    { id: 'seat30', metric: 'seat_minutes', target: 30, points: 100, hostOnly: false },
    { id: 'gift1', metric: 'send_gift', target: 1, points: 100, hostOnly: false },
    { id: 'host120', metric: 'seat_minutes', target: 120, points: 400, hostOnly: true },
    { id: 'hostgift', metric: 'receive_gift', target: 5, points: 300, hostOnly: true },
  ],
  salaryTiers: [
    { minMinutes: 1200, minDiamonds: 20_000_000, salary: 4_000_000 },
    { minMinutes: 2400, minDiamonds: 60_000_000, salary: 12_000_000 },
    { minMinutes: 3600, minDiamonds: 150_000_000, salary: 30_000_000 },
  ],
  wheel: [{ points: 10, weight: 40 }, { points: 20, weight: 25 }, { points: 30, weight: 15 }, { points: 50, weight: 10 },
    { points: 100, weight: 6 }, { points: 200, weight: 3 }, { points: 500, weight: 1 }, { points: 0, weight: 10 }],
  blockedWords: [],
};

export async function getSettings(): Promise<Settings> {
  const d = (await db.doc('app_settings/public').get()).data() ?? {};
  return { ...defaults, ...d, payments: { ...defaults.payments, ...d.payments }, withdrawals: { ...defaults.withdrawals, ...d.withdrawals } };
}

/** Exact integer conversion (BigInt, rounded down) so large balances never lose precision. */
export function diamondsToPaisa(diamonds: number, s: Pick<Settings, 'diamondsPerUsd' | 'pkrPerUsd'>) {
  return Number(BigInt(diamonds) * BigInt(Math.round(s.pkrPerUsd * 100)) / BigInt(s.diamondsPerUsd));
}
export function coinsToPaisa(coins: number, s: Pick<Settings, 'coinsPerUsd' | 'pkrPerUsd'>) {
  return Number(BigInt(coins) * BigInt(Math.round(s.pkrPerUsd * 100)) / BigInt(s.coinsPerUsd));
}
export const bps = (n: number, b: number) => Number(BigInt(n) * BigInt(b) / 10000n);

export const levelFor = (exp: number) => Math.min(100, Math.floor(Math.sqrt(Math.max(0, exp) / 100)) + 1);
/** VIP is earned by lifetime coins spent. */
const VIP = [2e6, 1e7, 3e7, 1e8, 3e8, 1e9, 3e9, 1e10];
export const vipFor = (spent: number) => VIP.filter((v) => spent >= v).length;
export const maxSeats = (roomLevel: number) => roomLevel >= 10 ? 30 : roomLevel >= 8 ? 25 : roomLevel >= 5 ? 20 : roomLevel >= 3 ? 15 : 12;
export const frameFor = (roomLevel: number) => roomLevel >= 10 ? 'royal' : roomLevel >= 5 ? 'gold' : roomLevel >= 3 ? 'silver' : 'classic';

export function hasBlocked(s: Pick<Settings, 'blockedWords'>, ...texts: string[]) {
  const t = ` ${texts.join(' ').toLowerCase()} `;
  return s.blockedWords.some((w) => t.includes(w.toLowerCase()));
}
