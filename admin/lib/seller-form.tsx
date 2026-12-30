import { text } from './money';

const percent = (f: FormData, name: string) => Math.round(Number(f.get(name)) * 100);
export const sellerValues = (f: FormData) => ({
  businessName: text(f, 'name'), contact: text(f, 'contact'), sellerCode: text(f, 'code') || undefined, commissionBps: percent(f, 'commission'), payoutCommissionBps: percent(f, 'payoutCommission'),
  dailySaleLimit: Number(f.get('limit')) || null, canPayWithdrawals: f.get('payouts') === 'on', reason: text(f, 'reason'),
});
export const SellerFields = ({ s }: { s?: any }) => (
  <>
    <label>Business name<input name="name" required minLength={3} maxLength={60} defaultValue={s?.businessName} /></label>
    <label>Contact shown to customers<input name="contact" required minLength={5} maxLength={100} defaultValue={s?.contact} placeholder="WhatsApp number" /></label>
    <label>Seller ID<input name="code" pattern="[A-Za-z0-9\-]{3,20}" title="3 to 20 letters, digits or dashes" required={!!s?.code} defaultValue={s?.code ?? ''} placeholder={s ? undefined : 'Leave empty for the next number'} /></label>
    <div className="pair">
      <label>Stock commission, %<input name="commission" type="number" min={0} max={50} step={0.01} required defaultValue={(s?.commissionBps ?? 0) / 100} /></label>
      <label>Payout commission, %<input name="payoutCommission" type="number" min={0} max={50} step={0.01} required defaultValue={(s?.payoutCommissionBps ?? 0) / 100} /></label>
    </div>
    <p className="muted">Stock commission is extra coins when they buy stock. Payout commission is added to what we pay them back for customer withdrawals.</p>
    <label>Most coins they may sell in a day<input name="limit" type="number" min={1} step={1} defaultValue={s?.dailySaleLimit ?? ''} placeholder="No limit" /></label>
    <label className="inline"><input name="payouts" type="checkbox" defaultChecked={s?.canPayWithdrawals} />May pay out customer withdrawals</label>
    <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>
  </>
);
