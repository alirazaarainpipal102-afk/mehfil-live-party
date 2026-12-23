import { db, FieldValue, need, type Transaction, type DocumentData } from './core.js';

export type Currency = 'coins' | 'diamonds' | 'points' | 'heldCoins' | 'heldDiamonds';
const EMPTY = { coins: 0, diamonds: 0, points: 0, heldCoins: 0, heldDiamonds: 0, totalSpent: 0, totalEarned: 0 };

/**
 * The only code that changes balances. Load every wallet first (Firestore needs reads before writes),
 * queue movements, then flush. Each movement gets an immutable ledger row with a deterministic id,
 * created with tx.create so the same reference can never be posted twice.
 */
export class Ledger {
  private wallets = new Map<string, DocumentData>();
  private rows: DocumentData[] = [];
  constructor(private tx: Transaction, private ref: string) {}

  async load(...uids: string[]) {
    const list = [...new Set(uids)].filter((u) => !this.wallets.has(u));
    if (!list.length) return this;
    const snaps = await this.tx.getAll(...list.map((u) => db.doc(`wallets/${u}`)));
    snaps.forEach((s, i) => this.wallets.set(list[i], { ...EMPTY, ...s.data() }));
    return this;
  }
  get(uid: string) {
    const w = this.wallets.get(uid);
    need(w, 'Wallet not loaded', 'internal');
    return w;
  }
  move(uid: string, currency: Currency, amount: number, type: string, meta: object = {}) {
    need(Number.isSafeInteger(amount), 'Invalid amount', 'invalid-argument');
    if (amount === 0) return this;
    const w = this.get(uid);
    const next = w[currency] + amount;
    need(next >= 0, currency === 'coins' ? 'Not enough coins.' : 'Not enough balance.');
    need(Number.isSafeInteger(next), 'Balance limit reached.');
    w[currency] = next;
    this.rows.push({ uid, currency, amount, balanceAfter: next, type, ref: this.ref, ...meta });
    return this;
  }
  stat(uid: string, field: 'totalSpent' | 'totalEarned', amount: number) { this.get(uid)[field] += amount; return this; }
  flush() {
    const touched = new Set(this.rows.map((r) => r.uid as string));
    for (const uid of touched) this.tx.set(db.doc(`wallets/${uid}`), { ...this.get(uid), updatedAt: FieldValue.serverTimestamp() });
    this.rows.forEach((r, i) => this.tx.create(db.doc(`transactions/${this.ref}_${i}`), { ...r, createdAt: FieldValue.serverTimestamp() }));
  }
}
