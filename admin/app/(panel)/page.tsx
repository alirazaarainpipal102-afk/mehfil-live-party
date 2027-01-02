'use client';
import { useState } from 'react';
import { DayChart } from '../../lib/chart';
import { compact, downloadCsv, num, pkr, today, usd, when } from '../../lib/format';
import { Loaded, useLoad } from '../../lib/ui';

const PRESETS: [string, () => [string, string]][] = [
  ['Today', () => [today(), today()]], ['Yesterday', () => [today(1), today(1)]], ['Last 7 days', () => [today(6), today()]], ['Last 30 days', () => [today(29), today()]],
];
const Tiles = ({ items }: { items: [string, number | string, string?][] }) => (
  <div className="tiles">{items.map(([label, v, title]) => <div className="tile" key={label} title={title ?? (typeof v === 'number' ? num(v) : undefined)}><span>{label}</span><strong className={typeof v === 'string' && v.length > 11 ? 'long' : undefined}>{typeof v === 'number' ? compact(v) : v}</strong></div>)}</div>
);

export default function Dashboard() {
  const [[from, to], setRange] = useState(PRESETS[2][1]), [preset, setPreset] = useState('Last 7 days');
  const state = useLoad(from && to && from <= to ? `/dashboard?from=${from}&to=${to}` : null);
  return (
    <>
      <div className="top"><h1>Dashboard</h1>
        <div className="row" role="group" aria-label="Date range">
          {PRESETS.map(([l, f]) => <button key={l} aria-pressed={preset === l} onClick={() => { setPreset(l); setRange(f()); }}>{l}</button>)}
          <input type="date" aria-label="From" value={from} max={to} onChange={(e) => { setPreset(''); setRange([e.target.value, to]); }} />
          <input type="date" aria-label="To" value={to} min={from} max={today()} onChange={(e) => { setPreset(''); setRange([from, e.target.value]); }} />
        </div>
      </div>
      <Loaded state={state}>{(d) => {
        const f = d.finance, rows = d.daily.map((r: any, i: number) => ({ ...r, ...(f && { rechargePkr: f.daily[i].rechargePaisa / 100, giftCoins: f.daily[i].giftCoins }) }));
        return (
          <>
            <h2>Right now</h2>
            <Tiles items={[
              ['Registered users', d.now.registeredUsers], ['Online', d.now.onlineUsers, 'Active in the last 5 minutes'], ['New today', d.now.newToday], ['Active today', d.now.dailyActive], ['Active in 30 days', d.now.monthlyActive],
              ['Rooms', d.now.rooms], ['Live rooms', d.now.liveRooms], ['Hosts', d.now.hosts], ['Agencies', d.now.agencies], ['Coin sellers', d.now.coinSellers],
              ['VIP members', d.now.vipMembers], ['SVIP members', d.now.svipMembers], ['Golden Glory holders', d.now.goldenGloryHolders],
            ]} />
            {f && <><h2>Money held now</h2><Tiles items={[
              ['Purchased Coins', f.now.purchasedCoins], ['Eligible Earnings', f.now.eligibleEarnings], ['Pending Earnings', f.now.pendingEarnings], ['Reserved for withdrawal', f.now.reservedForWithdrawal],
              ['Open withdrawals', f.now.pendingWithdrawals], ['Open recharges', f.now.pendingRecharges],
            ]} /></>}
            {f && <><h2>Since the beginning</h2><Tiles items={[
              ['Total recharge', pkr(f.total.rechargePaisa)], ['Paid recharges', f.total.recharges], ['Total gifts', f.total.giftsSent], ['Coins spent on gifts', f.total.giftCoins],
              ['Total withdrawn', usd(f.total.withdrawnUsdCents)], ['Withdrawals paid', f.total.completedWithdrawals],
            ]} /></>}
            <div className="top"><h2>In this period</h2><button onClick={() => downloadCsv(`mehfil-${from}-to-${to}`, rows)}>Download report (CSV)</button></div>
            <Tiles items={[
              ['New users', d.period.newUsers], ['Active users', d.period.activeUsers], ['Gifts sent', d.period.giftsSent], ['People who received gifts', d.period.giftReceivers],
              ...(f ? [['Recharge revenue', pkr(f.period.rechargePaisa)], ['Coins spent on gifts', f.period.giftCoins], ['Withdrawals completed', f.period.completedWithdrawals], ['Paid out', usd(f.period.withdrawnUsdCents)], ['Ledger transactions', f.period.ledgerTransactions]] as [string, number | string][] : []),
            ]} />
            <div className="two gap">
              <DayChart title="New users per day" rows={rows.map((r: any) => ({ day: r.day, n: r.newUsers }))} value={num} />
              <DayChart title="Active users per day" rows={rows.map((r: any) => ({ day: r.day, n: r.activeUsers }))} value={num} />
              {f && <DayChart title="Recharge revenue per day (PKR)" rows={rows.map((r: any) => ({ day: r.day, n: r.rechargePkr }))} value={(n) => `PKR ${num(n)}`} />}
              {f && <DayChart title="Coins spent on gifts per day" rows={rows.map((r: any) => ({ day: r.day, n: r.giftCoins }))} value={num} />}
            </div>
            <p className="muted">Counted from the database at {when(d.generatedAt)}. Days follow Pakistan time.</p>
          </>
        );
      }}</Loaded>
    </>
  );
}
