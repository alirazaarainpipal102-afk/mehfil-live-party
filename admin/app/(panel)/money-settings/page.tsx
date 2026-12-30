'use client';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { num, usd } from '../../../lib/format';
import { text } from '../../../lib/money';
import { ActionForm, Loaded, Modal, useCan, useLoad } from '../../../lib/ui';

const SWITCHES = [['payments_enabled', 'Coin purchases', 'Customers can order coins and send payment details.'], ['withdrawals_enabled', 'Withdrawals', 'Users can ask for their earnings. Requests already made can always be finished.'], ['seller_trading_enabled', 'Coin seller sales', 'Approved sellers can send coins to customers.']] as const;
const RATES = [['official_coins_per_1000_pkr', 'Bought in the app'], ['seller_coins_per_1000_pkr', 'Bought from a seller'], ['wholesale_coins_per_1000_pkr', 'Seller buys from us']] as const;
const LIMITS = [['recharge_dual_approval_coins', 'Recharge, coins', 'for one customer in 24 hours'], ['withdrawal_dual_approval_cents', 'Withdrawal, US dollars', 'for one user in 24 hours'], ['dual_approval_threshold', 'Balance adjustment or seller stock, coins', 'by one administrator in 24 hours']] as const;

function Methods() {
  const can = useCan(), state = useLoad<any[]>('/recharge/methods'), [m, setM] = useState<any>(null);
  return (
    <><h2>Ways to pay</h2><p className="muted">Customers see these instructions and send the money themselves. A person checks each of these payments. Only Google Play confirms payments by itself.</p>
      <Loaded state={state}>{(rows) => <div className="two gap">{rows.map((x) => <div className="card" key={x.key}><div className="top"><h2>{x.name}</h2><span className={`status ${x.enabled ? 'ok' : ''}`}>{x.enabled ? 'On' : 'Off'}</span></div>
        {x.manual ? <><p style={{ whiteSpace: 'pre-wrap' }}>{x.instructions || <span className="muted">No instructions yet.</span>}</p>{can('recharge.configure') && <button onClick={() => setM(x)}>Edit</button>}</> : x.connected ? <><p>For the Play Store version of the app. Google confirms each payment and coins are added at once. Give packages a Google Play product ID under Recharge.</p>{can('recharge.configure') && <button onClick={() => setM(x)}>Edit</button>}</> : <p className="muted">Not connected yet. The server needs a Google Play key first (API_SETUP.md, section 4).</p>}</div>)}</div>}</Loaded>
      {m && <Modal title={m.name} onClose={() => setM(null)}><ActionForm submit="Save" onCancel={() => setM(null)} onSubmit={async (f) => { await api('PUT', `/recharge/methods/${m.key}`, { enabled: f.get('on') === 'on', instructions: m.manual ? text(f, 'instructions') : m.instructions }); setM(null); void state.reload(); }}>
        {m.manual && <label>Instructions for customers<textarea name="instructions" rows={5} maxLength={1000} defaultValue={m.instructions} placeholder="Account number, account title, and what to write in the message" /></label>}<label className="inline"><input type="checkbox" name="on" defaultChecked={m.enabled} />Customers can use this</label></ActionForm></Modal>}</>
  );
}
export default function MoneySettings() {
  const can = useCan(), state = useLoad('/settings/money'), [flip, setFlip] = useState<{ key: string; name: string; to: boolean } | null>(null), [editing, setEditing] = useState(false), [rating, setRating] = useState(false), manage = can('settings.manage');
  const save = async (changes: object, f: FormData) => { await api('PUT', '/settings/money', { changes, reason: text(f, 'reason') }); setFlip(null); setEditing(false); setRating(false); void state.reload(); };
  const why = <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>;
  return (
    <>
      <div className="top"><h1>Money settings</h1></div>
      <Loaded state={state}>{(s) => (
        <>
          <div className="two gap">{SWITCHES.map(([key, name, about]) => <div className="card" key={key}><div className="top"><h2>{name}</h2><span className={`status ${s[key] ? 'ok' : ''}`}>{s[key] ? 'Open' : 'Closed'}</span></div><p className="muted">{about}</p>{manage && <button className={s[key] ? 'danger' : undefined} onClick={() => setFlip({ key, name, to: !s[key] })}>{s[key] ? `Close ${name.toLowerCase()}` : `Open ${name.toLowerCase()}`}</button>}</div>)}</div>
          <div className="two gap">
            <div className="card"><h2>Rates</h2><dl>{RATES.map(([k, l]) => <div key={k} style={{ display: 'contents' }}><dt>{l}</dt><dd>PKR 1,000 = {num(s[k])} coins</dd></div>)}<dt>Withdrawal</dt><dd>{num(s.earnings_per_usd)} diamonds = $1</dd><dt>Paid out</dt><dd>$1 = PKR {num(s.paisa_per_usd / 100)}</dd><dt>Smallest withdrawal</dt><dd>{num(s.min_withdrawal_earnings)} diamonds</dd></dl>{manage && <div className="actions"><button onClick={() => setRating(true)}>Edit rates</button></div>}</div>
            <div className="card"><h2>Second administrator needed from</h2><dl>{LIMITS.map(([k, l, a]) => <div key={k} style={{ display: 'contents' }}><dt>{l}</dt><dd>{k.endsWith('cents') ? usd(s[k]) : num(s[k])}<br /><span className="muted">{a}</span></dd></div>)}<dt>Promised withdrawal time</dt><dd>{s.official_withdrawal_hours} hours</dd></dl>{manage && <div className="actions"><button onClick={() => setEditing(true)}>Edit limits</button></div>}</div>
          </div>
          {flip && <Modal title={`${flip.to ? 'Open' : 'Close'} ${flip.name.toLowerCase()}?`} onClose={() => setFlip(null)}>{flip.to && <p>This lets real people send or ask for real money. Do it only after your legal and payment arrangements are ready.</p>}<ActionForm submit={flip.to ? 'Open' : 'Close'} danger={!flip.to} onCancel={() => setFlip(null)} onSubmit={(f) => save({ [flip.key]: flip.to }, f)}>{why}</ActionForm></Modal>}
          {rating && <Modal title="Edit rates" onClose={() => setRating(false)}><p className="muted">Existing packages keep their price; change them under Recharge. New withdrawals use the new PKR rate, open ones keep theirs.</p><ActionForm submit="Save" onCancel={() => setRating(false)} onSubmit={(f) => save({ ...Object.fromEntries(RATES.map(([k]) => [k, Number(f.get(k))])), paisa_per_usd: Number(f.get('usd')) * 100 }, f)}>
            {RATES.map(([k, l]) => <label key={k}>{l}: coins for PKR 1,000<input name={k} type="number" min={100} step={1} required defaultValue={s[k]} /></label>)}<label>PKR paid for $1 of new withdrawals<input name="usd" type="number" min={100} max={1000} step={1} required defaultValue={s.paisa_per_usd / 100} /></label>{why}</ActionForm></Modal>}
          {editing && <Modal title="Edit limits" onClose={() => setEditing(false)}><ActionForm submit="Save" onCancel={() => setEditing(false)} onSubmit={(f) => save({ ...Object.fromEntries(LIMITS.map(([k]) => [k, Math.round(Number(f.get(k)) * (k.endsWith('cents') ? 100 : 1))])), official_withdrawal_hours: Number(f.get('hours')) }, f)}>
            {LIMITS.map(([k, l]) => <label key={k}>{l}<input name={k} type="number" min={1} step={1} required defaultValue={k.endsWith('cents') ? s[k] / 100 : s[k]} /></label>)}<label>Promised withdrawal time, hours<input name="hours" type="number" min={1} max={720} required defaultValue={s.official_withdrawal_hours} /></label>{why}</ActionForm></Modal>}
        </>
      )}</Loaded>
      {can('recharge.read') && <Methods />}
    </>
  );
}
