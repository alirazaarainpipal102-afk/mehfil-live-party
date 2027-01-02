'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { num, pkr, when } from '../../../lib/format';
import { Export, hundredths, Pager, priceAt, Tabs, text } from '../../../lib/money';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../lib/ui';

const STATUS = [['under_review', 'Waiting for review'], ['paid', 'Paid'], ['rejected', 'Rejected'], ['refunded', 'Refunded'], ['pending', 'Not paid yet'], ['expired', 'Expired'], ['', 'All']] as const;
function Orders() {
  const [status, setStatus] = useState<string>('under_review'), [q, setQ] = useState(''), [page, setPage] = useState(1);
  const state = useLoad(`/recharge/orders?page=${page}&q=${encodeURIComponent(q)}${status && `&status=${status}`}`);
  return (
    <>
      <Tabs label="Status" value={status} onChange={(s) => { setStatus(s); setPage(1); }} items={STATUS} />
      <div className="row tabs"><input type="search" aria-label="Search orders" placeholder="User ID, username or payment reference" size={38} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
      <Loaded state={state}>{(d) => (
        <>
          <Table head={['Order', 'User', 'Coins', 'Price', 'Payment', 'Status', '']} empty={status === 'under_review' ? 'No payment is waiting.' : 'No orders.'}>
            {d.rows.map((r: any) => <tr key={r.id}><td>{when(r.submittedAt ?? r.createdAt)}</td><td><Link href={`/users/${r.userId}`}>@{r.username}</Link><br /><span className="muted">{r.userPublicId}</span></td>
              <td className="n">{num(r.coins)}{r.bonusCoins > 0 && <><br /><span className="muted">+{num(r.bonusCoins)} bonus</span></>}</td><td className="n">{pkr(r.pricePaisa)}</td>
              <td>{r.method ?? '—'}<br /><span className="muted">{r.reference}</span></td><td><Status value={r.status} />{r.needsSecond && <><br /><span className="muted">Second approval needed</span></>}</td><td><Link href={`/recharge/${r.id}`}>{r.status === 'under_review' ? 'Review' : 'Open'}</Link></td></tr>)}
          </Table>
          <Pager page={page} total={d.total} onPage={setPage} />
        </>
      )}</Loaded>
      <Export name="recharges" path={(f, t) => `/recharge/orders/export?from=${f}&to=${t}`} columns="Every order made on these days (Pakistan time), at most 5,000." />
    </>
  );
}

const local = (iso: string | null) => (iso ? new Date(Date.parse(iso) - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
function PackageForm({ p, rate, onClose, onDone }: { p: any | null; rate: number; onClose: () => void; onDone: () => void }) {
  const [coins, setCoins] = useState<number>(p?.coins ?? 1_000_000), [bonus, setBonus] = useState<number>(p?.bonusCoins ?? 0), [price, setPrice] = useState<number>((p?.pricePaisa ?? priceAt(1_000_000, rate)) / 100);
  const official = priceAt(coins, rate) / 100, extra = price > 0 ? Math.round(((coins + bonus) / ((price / 1000) * rate) - 1) * 100) : 0;
  return (
    <Modal title={p ? `Edit: ${p.name}` : 'New package'} onClose={onClose}>
      <ActionForm submit="Save" onCancel={onClose} onSubmit={async (f) => {
        const time = (k: string) => (f.get(k) ? new Date(String(f.get(k))).toISOString() : null);
        await api(p ? 'PUT' : 'POST', `/recharge/packages${p ? `/${p.id}` : ''}`, { name: text(f, 'name'), coins, bonusCoins: bonus, pricePaisa: hundredths(f, 'price'), active: f.get('active') === 'on', availableFrom: time('from'), availableUntil: time('until'), sortOrder: Number(f.get('sort')), playProductId: text(f, 'product') || null });
        onDone();
      }}>
        <label>Name<input name="name" required maxLength={60} defaultValue={p?.name} /></label>
        <div className="pair"><label>Coins<input type="number" min={1} step={1} required value={coins || ''} onChange={(e) => setCoins(Number(e.target.value))} /></label>
          <label>Bonus coins<input type="number" min={0} step={1} required value={bonus} onChange={(e) => setBonus(Number(e.target.value))} /></label>
          <label>Price in PKR<input name="price" type="number" min={1} step={0.01} required value={price || ''} onChange={(e) => setPrice(Number(e.target.value))} /></label>
          <label>Order in the list<input name="sort" type="number" min={0} max={9999} required defaultValue={p?.sortOrder ?? 0} /></label></div>
        <p className="muted">Official price for {num(coins)} coins: PKR {num(official)}. {extra === 0 ? 'This package is at the official rate.' : `The customer gets ${Math.abs(extra)}% ${extra > 0 ? 'more' : 'fewer'} coins than the official rate.`}</p>
        <div className="pair"><label>On sale from (optional)<input name="from" type="datetime-local" defaultValue={local(p?.availableFrom)} /></label><label>Until (optional)<input name="until" type="datetime-local" defaultValue={local(p?.availableUntil)} /></label></div>
        <label>Google Play product ID (optional)<input name="product" maxLength={147} pattern="[a-z0-9][a-z0-9_.]*" title="Small letters, digits, _ and ." placeholder="coins_1m" defaultValue={p?.playProductId ?? ''} /></label>
        <p className="muted">Needed only for the Play Store version of the app. Google charges the price set in Play Console, so set the same price there.</p>
        <label className="inline"><input name="active" type="checkbox" defaultChecked={p?.active ?? true} />Show in the app</label>
      </ActionForm>
    </Modal>
  );
}
function Packages() {
  const can = useCan(), state = useLoad<any[]>('/recharge/packages'), rate = useLoad<any>('/recharge/rates'), [editing, setEditing] = useState<{ p: any | null } | null>(null), [removing, setRemoving] = useState<any>(null);
  const done = () => { setEditing(null); setRemoving(null); void state.reload(); };
  return (
    <>
      {can('recharge.configure') && <div className="row tabs"><button className="primary" onClick={() => setEditing({ p: null })}>New package</button></div>}
      <Loaded state={state}>{(rows) => (
        <Table head={['Package', 'Coins', 'Bonus', 'Price', 'Sold', 'On sale', '']} empty="No packages yet.">
          {rows.map((p) => <tr key={p.id}><td>{p.name}{p.playProductId && <><br /><span className="muted">Google Play: {p.playProductId}</span></>}</td><td className="n">{num(p.coins)}</td><td className="n">{num(p.bonusCoins)}</td><td className="n">{pkr(p.pricePaisa)}</td><td className="n">{num(p.sold)}</td>
            <td>{p.active ? 'Yes' : 'No'}{(p.availableFrom || p.availableUntil) && <><br /><span className="muted">{p.availableFrom && `from ${when(p.availableFrom)} `}{p.availableUntil && `until ${when(p.availableUntil)}`}</span></>}</td>
            <td>{can('recharge.configure') && <div className="row"><button onClick={() => setEditing({ p })}>Edit</button><button onClick={() => setRemoving(p)}>Delete</button></div>}</td></tr>)}
        </Table>
      )}</Loaded>
      {editing && rate.data && <PackageForm p={editing.p} rate={rate.data.official} onClose={() => setEditing(null)} onDone={done} />}
      {removing && <Modal title={`Delete: ${removing.name}`} onClose={() => setRemoving(null)}>
        <p>Customers can no longer buy it. Orders already made keep their price and coins. To hide it for a while, edit it instead.</p>
        <ActionForm submit="Delete" danger onCancel={() => setRemoving(null)} onSubmit={async () => { await api('DELETE', `/recharge/packages/${removing.id}`); done(); }}>{null}</ActionForm>
      </Modal>}
    </>
  );
}

export default function Recharge() {
  const [tab, setTab] = useState<'orders' | 'packages'>('orders');
  return <><div className="top"><h1>Recharge</h1><Tabs label="Section" value={tab} onChange={setTab} items={[['orders', 'Payments'], ['packages', 'Packages']]} /></div>{tab === 'orders' ? <Orders /> : <Packages />}</>;
}
