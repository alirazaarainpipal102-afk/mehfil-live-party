'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { num, pkr, usd, when, words } from '../../../../lib/format';
import { hundredths, Pager, priceAt, text } from '../../../../lib/money';
import { SellerFields, sellerValues } from '../../../../lib/seller-form';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../../lib/ui';

type Decision = 'approve' | 'reject' | 'suspend' | 'reactivate';
const OPTIONS: Record<string, Decision[]> = { applied: ['approve', 'reject'], rejected: ['approve'], approved: ['suspend'], suspended: ['reactivate'] };

function Stock({ s, onClose, onDone }: { s: any; onClose: () => void; onDone: (m: string) => void }) {
  const [requestId] = useState(() => crypto.randomUUID()), [direction, setDirection] = useState<'in' | 'out'>(s.status === 'approved' ? 'in' : 'out'), [coins, setCoins] = useState(0);
  const extra = Math.floor((coins * s.commissionBps) / 10_000);
  return (
    <Modal title={`Stock: ${s.businessName}`} onClose={onClose}><ActionForm submit={direction === 'in' ? 'Add stock' : 'Take back stock'} danger={direction === 'out'} onCancel={onClose} onSubmit={async (f) => {
      const r = await api('POST', `/sellers/${s.id}/stock`, direction === 'in' ? { direction, paidCoins: coins, pricePaisa: hundredths(f, 'price'), paymentReference: text(f, 'reference'), reason: text(f, 'reason'), requestId } : { direction, coins, reason: text(f, 'reason'), requestId });
      onDone(r.status === 'posted' ? 'Stock updated.' : 'Nothing has changed yet: a second administrator must approve this under Approvals.');
    }}>
      <label>What happened<select value={direction} onChange={(e) => setDirection(e.target.value as 'in')}>{s.status === 'approved' && <option value="in">The seller bought stock</option>}<option value="out">Take stock back</option></select></label>
      <label>Coins<input type="number" min={1} step={1} required value={coins || ''} onChange={(e) => setCoins(Number(e.target.value))} /></label>
      {direction === 'in' && <><p className="muted">Wholesale price: {pkr(priceAt(coins, s.wholesaleCoinsPer1000Pkr))} (PKR 1,000 = {num(s.wholesaleCoinsPer1000Pkr)} coins). The seller receives {num(coins + extra)} coins{extra > 0 && `, of which ${num(extra)} are commission`}.</p>
        <label>Amount received, in PKR<input key={coins} name="price" type="number" min={1} step={0.01} required defaultValue={coins ? priceAt(coins, s.wholesaleCoinsPer1000Pkr) / 100 : undefined} /></label><label>Payment reference<input name="reference" required minLength={6} maxLength={80} autoComplete="off" /></label></>}
      <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>
    </ActionForm></Modal>
  );
}
function History({ id }: { id: string }) {
  const [page, setPage] = useState(1), state = useLoad(`/sellers/${id}/transactions?page=${page}`);
  return <><h2>Stock and sales</h2><Loaded state={state}>{(d) => <><Table head={['When', 'What', 'Coins', 'Price', 'With', 'Status']} empty="Nothing yet.">{d.rows.map((t: any) => <tr key={t.id}><td>{when(t.createdAt)}</td><td>{{ stock_in: 'Stock bought', stock_out: 'Stock taken back', sale: 'Sale' }[t.kind as string]}<br /><span className="muted">{t.note}</span></td><td className="n">{num(t.coins)}{t.commissionCoins > 0 && <><br /><span className="muted">{num(t.commissionCoins)} commission</span></>}</td><td className="n">{t.pricePaisa === null ? '—' : pkr(t.pricePaisa)}</td><td>{t.buyerUsername ? `@${t.buyerUsername}` : t.adminName}<br /><span className="muted">{t.buyerPublicId ?? t.paymentReference}</span></td><td><Status value={t.status} /></td></tr>)}</Table><Pager page={page} total={d.total} onPage={setPage} /></>}</Loaded></>;
}

export default function Seller() {
  const { id } = useParams<{ id: string }>(), can = useCan(), state = useLoad(`/sellers/${id}`);
  const [open, setOpen] = useState<Decision | 'edit' | 'stock' | 'settle' | null>(null), [done, setDone] = useState(''), [version, setVersion] = useState(0);
  const close = () => setOpen(null), finish = (m: string) => { close(); setDone(m); setVersion((v) => v + 1); void state.reload(); };
  return (
    <Loaded state={state}>{(s) => {
      const owed = s.owed.usdCents + s.owed.commissionCents, manage = can('sellers.manage');
      return (
        <>
          <p><Link href="/sellers">← Coin sellers</Link></p>
          <div className="top"><div><h1>{s.businessName}</h1><span className="muted">{s.code ?? 'No seller ID yet'} · @{s.username}</span></div><div className="row">
            {manage && <>{OPTIONS[s.status].map((d) => <button key={d} className={d === 'suspend' || d === 'reject' ? 'danger' : 'primary'} onClick={() => setOpen(d)}>{d === 'suspend' ? 'Remove seller' : words(d)}</button>)}{s.code && <button onClick={() => setOpen('edit')}>Edit</button>}{s.code && <button onClick={() => setOpen('stock')}>Stock</button>}</>}
            {can('withdrawals.review') && owed > 0 && <button onClick={() => setOpen('settle')}>Record settlement</button>}</div></div>
          {done && <p className="notice good" role="status">{done}</p>}
          <div className="tiles">{([['Inventory', num(s.inventory)], ['Coins sold', num(s.totals.coinsSold)], ['Sales', num(s.totals.sales)], ['Reported sales value', pkr(s.totals.salesPaisa)], ['Stock bought', num(s.totals.stockIn)], ['Paid for stock', pkr(s.totals.stockPaisa)], ['We owe the seller', usd(owed)]] as const).map(([l, v]) => <div className="tile" key={l}><span>{l}</span><strong className={v.length > 9 ? 'long' : undefined}>{v}</strong></div>)}</div>
          <div className="two gap">
            <div className="card"><h2>Seller</h2><dl><dt>Status</dt><dd><Status value={s.status} />{s.decidedBy && <><br /><span className="muted">{s.decisionReason} ({s.decidedBy})</span></>}</dd><dt>User</dt><dd><Link href={`/users/${s.id}`}>{s.displayName}</Link> · {s.userPublicId}{s.verified && ' ✓'}</dd><dt>Contact</dt><dd>{s.contact || '—'}</dd><dt>Since</dt><dd>{when(s.createdAt)}</dd></dl></div>
            <div className="card"><h2>Rules</h2><dl><dt>Stock commission</dt><dd>{s.commissionBps / 100}% ({num(s.totals.commissionCoins)} coins so far)</dd><dt>Payout commission</dt><dd>{s.payoutCommissionBps / 100}%</dd><dt>Daily limit</dt><dd>{s.dailySaleLimit ? `${num(s.dailySaleLimit)} coins` : 'None'}</dd><dt>Pays withdrawals</dt><dd>{s.canPayWithdrawals ? 'Yes' : 'No'}</dd></dl></div>
          </div>
          <History key={version} id={id} />
          <h2>Customer withdrawals through this seller</h2>
          <Table head={['When', 'Customer', 'Amount', 'Paid', 'Status']} empty="None.">{s.withdrawals.map((w: any) => <tr key={w.id}><td>{can('withdrawals.read') ? <Link href={`/withdrawals/${w.id}`}>{when(w.createdAt)}</Link> : when(w.createdAt)}</td><td>@{w.username}<br /><span className="muted">{w.userPublicId}</span></td><td className="n">{usd(w.usdCents)}</td><td>{w.paidPaisa ? <>{pkr(w.paidPaisa)}<br /><span className="muted">{w.paymentReference}</span></> : '—'}</td><td><Status value={w.status} />{w.settled && <><br /><span className="muted">Settled</span></>}</td></tr>)}</Table>
          <h2>Settlements paid to this seller</h2>
          <Table head={['When', 'Withdrawals', 'Amount', 'Sent', 'By']} empty="None.">{s.settlements.map((x: any) => <tr key={x.id}><td>{when(x.createdAt)}</td><td className="n">{num(x.withdrawals)}</td><td className="n">{usd(x.usdCents)}<br /><span className="muted">+ {usd(x.commissionCents)} commission</span></td><td>{pkr(x.paidPaisa)}<br /><span className="muted">{x.paymentReference}</span></td><td>{x.adminName}<br /><span className="muted">{x.note}</span></td></tr>)}</Table>

          {open === 'stock' && <Stock s={s} onClose={close} onDone={finish} />}
          {open === 'edit' && <Modal title={`Edit: ${s.businessName}`} onClose={close}><ActionForm submit="Save" onCancel={close} onSubmit={async (f) => { await api('PUT', `/sellers/${id}`, sellerValues(f)); finish('Saved.'); }}><SellerFields s={s} /></ActionForm></Modal>}
          {open === 'settle' && <Modal title="Record settlement" onClose={close}><p>{usd(s.owed.usdCents)} for {num(s.owed.withdrawals)} withdrawal(s) + {usd(s.owed.commissionCents)} commission = <strong>{usd(owed)}</strong>{s.owed.payoutPaisa > 0 && <>, <strong>{pkr(s.owed.payoutPaisa)}</strong> at the rate of each withdrawal</>}</p><p className="muted">Send the money first; the panel does not send it.</p>
            <ActionForm submit="Record settlement" onCancel={close} onSubmit={async (f) => { await api('POST', `/sellers/${id}/settlements`, { expectedCents: owed, paidPaisa: hundredths(f, 'amount'), paymentReference: text(f, 'reference'), note: text(f, 'note') }); finish('Settlement recorded.'); }}>
              <label>Amount sent, in PKR<input name="amount" type="number" min={1} step={0.01} required defaultValue={s.owed.payoutPaisa ? s.owed.payoutPaisa / 100 : undefined} /></label><label>Payment reference<input name="reference" required minLength={6} maxLength={80} autoComplete="off" /></label><label>Note<textarea name="note" required minLength={3} maxLength={500} rows={2} /></label></ActionForm></Modal>}
          {open && open in { approve: 1, reject: 1, suspend: 1, reactivate: 1 } && <Modal title={`${open === 'suspend' ? 'Remove seller' : words(open)}: ${s.businessName}`} onClose={close}>
            {open === 'suspend' && <p className="muted">They can no longer sell or pay out. Their coins stay until you take them back under Stock, and you can reactivate them later.</p>}
            <ActionForm submit={open === 'suspend' ? 'Remove seller' : words(open)} danger={open === 'reject' || open === 'suspend'} onCancel={close} onSubmit={async (f) => { await api('POST', `/sellers/${id}/decision`, { action: open, reason: text(f, 'reason') }); finish(open === 'approve' ? 'Approved. Set their commission and limits with Edit.' : `Done: ${open}.`); }}>
              <label>Reason{(open === 'reject' || open === 'suspend') && ' (the seller sees this)'}<textarea name="reason" required minLength={5} maxLength={500} rows={3} /></label></ActionForm></Modal>}
        </>
      );
    }}</Loaded>
  );
}
