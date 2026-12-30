'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { downloadCsv, num, pkr, today, usd, when } from '../../../lib/format';
import { Pager, Tabs, text } from '../../../lib/money';
import { SellerFields, sellerValues } from '../../../lib/seller-form';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../lib/ui';

function List() {
  const can = useCan(), [status, setStatus] = useState(''), [q, setQ] = useState(''), [page, setPage] = useState(1), [adding, setAdding] = useState(false);
  const state = useLoad(`/sellers?page=${page}&q=${encodeURIComponent(q)}${status && `&status=${status}`}`);
  return (
    <>
      <Tabs label="Status" value={status} onChange={(s) => { setStatus(s); setPage(1); }} items={[['', 'All'], ['applied', 'Applications'], ['approved', 'Active'], ['suspended', 'Suspended'], ['rejected', 'Rejected']]} />
      <div className="row tabs"><input type="search" aria-label="Search sellers" placeholder="Seller ID, name, username or user ID" size={36} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />{can('sellers.manage') && <button className="primary" onClick={() => setAdding(true)}>Add seller</button>}</div>
      <Loaded state={state}>{(d) => (
        <><Table head={['Seller', 'User', 'Inventory', 'Status', 'Since', '']} empty="No sellers here.">
          {d.rows.map((s: any) => <tr key={s.id}><td>{s.businessName}<br /><span className="muted">{s.code ?? 'No ID yet'}</span></td><td>@{s.username}<br /><span className="muted">{s.userPublicId}</span></td><td className="n">{num(s.inventory)}</td><td><Status value={s.status} />{s.openComplaints > 0 && <><br /><span className="muted">{s.openComplaints} open complaint(s)</span></>}</td><td>{when(s.createdAt)}</td><td><Link href={`/sellers/${s.id}`}>{s.status === 'applied' ? 'Review' : 'Open'}</Link></td></tr>)}
        </Table><Pager page={page} total={d.total} onPage={setPage} /></>
      )}</Loaded>
      {adding && <Modal title="Add seller" onClose={() => setAdding(false)}><ActionForm submit="Create seller" onCancel={() => setAdding(false)} onSubmit={async (f) => { await api('POST', '/sellers', { userPublicId: Number(f.get('user')), ...sellerValues(f) }); setAdding(false); void state.reload(); }}>
        <label>User ID in the app<input name="user" inputMode="numeric" pattern="[0-9]+" required placeholder="10000001" /></label><SellerFields /></ActionForm></Modal>}
    </>
  );
}

const DAYS = [['', 'All time'], ['0', 'Today'], ['6', 'Last 7 days'], ['29', 'Last 30 days']] as const;
function Report() {
  const [days, setDays] = useState<string>('29'), state = useLoad<any[]>(`/sellers/report${days && `?from=${today(Number(days))}&to=${today()}`}`);
  return (
    <>
      <Tabs label="Period" value={days} onChange={setDays} items={DAYS} />
      <Loaded state={state}>{(rows) => (
        <>
          <div className="row tabs"><button disabled={!rows.length} onClick={() => downloadCsv(`mehfil-sellers-${today()}`, rows.map(({ id: _, stockPaisa, salesPaisa, withdrawalCents, owedCents, ...r }) => ({ ...r, stockPkr: stockPaisa / 100, salesPkr: salesPaisa / 100, withdrawalUsd: withdrawalCents / 100, owedUsd: owedCents / 100 })))}>Download report (CSV)</button></div>
          {rows.some((r) => !r.reconciled) && <p className="notice bad" role="alert">The inventory of at least one seller does not match their records. Investigate before adding stock.</p>}
          <Table head={['Seller', 'Stock bought', 'Coins sold', 'Buyers', 'Payouts made', 'Complaints', 'Inventory now', 'We owe']} empty="No active sellers.">
            {rows.map((r) => <tr key={r.id}><td><Link href={`/sellers/${r.id}`}>{r.businessName}</Link><br /><span className="muted">{r.code}</span></td><td className="n">{num(r.stockIn)}<br /><span className="muted">{pkr(r.stockPaisa)}</span></td><td className="n">{num(r.coinsSold)}<br /><span className="muted">{num(r.sales)} sales, {pkr(r.salesPaisa)}</span></td><td className="n">{num(r.buyers)}</td>
              <td className="n">{num(r.withdrawalsPaid)} · {usd(r.withdrawalCents)}<br /><span className="muted">{r.averageHours === null ? '' : `about ${r.averageHours} h each`}</span></td><td className="n">{num(r.complaints)}<br /><span className="muted">{num(r.reversed)} reversed</span></td><td className="n">{num(r.inventory)}<br />{r.reconciled ? <span className="muted">✓ matches</span> : <span className="status no">Does not match</span>}</td><td className="n">{usd(r.owedCents)}</td></tr>)}
          </Table>
        </>
      )}</Loaded>
    </>
  );
}

const OUTCOME = { reverse_sale: 'Reverse the sale', resolve: 'Close as resolved', dismiss: 'Dismiss' } as const;
function Complaints() {
  const can = useCan(), [status, setStatus] = useState<'open' | 'resolved' | 'dismissed'>('open'), [page, setPage] = useState(1), state = useLoad(`/sellers/complaints?status=${status}&page=${page}`);
  const [open, setOpen] = useState<{ c: any; outcome: keyof typeof OUTCOME } | null>(null);
  return (
    <>
      <Tabs label="Status" value={status} onChange={(s) => { setStatus(s); setPage(1); }} items={[['open', 'Open'], ['resolved', 'Resolved'], ['dismissed', 'Dismissed']]} />
      <Loaded state={state}>{(d) => (
        <><Table head={['When', 'Customer', 'Seller', 'About', 'Complaint', '']} empty="No complaints.">
          {d.rows.map((c: any) => <tr key={c.id}><td>{when(c.createdAt)}</td><td><Link href={`/users/${c.userId}`}>@{c.username}</Link><br /><span className="muted">{c.userPublicId}</span></td><td><Link href={`/sellers/${c.sellerId}`}>{c.sellerName}</Link><br /><span className="muted">{c.sellerCode}</span></td>
            <td>{c.transactionId ? <>Sale of {num(c.coins)} coins<br /><span className="muted">{pkr(c.pricePaisa)}, {when(c.soldAt)}</span></> : c.withdrawalId ? <><Link href={`/withdrawals/${c.withdrawalId}`}>Withdrawal {usd(c.usdCents)}</Link><br /><span className="muted">{c.withdrawalStatus}</span></> : 'The seller in general'}</td><td>{c.description}</td>
            <td>{c.status !== 'open' ? <>{c.decidedBy}<br /><span className="muted">{c.resolution}</span></> : can('sellers.manage') && <div className="row">{(Object.keys(OUTCOME) as (keyof typeof OUTCOME)[]).filter((o) => o !== 'reverse_sale' || c.transactionId).map((o) => <button key={o} onClick={() => setOpen({ c, outcome: o })}>{OUTCOME[o]}</button>)}</div>}</td></tr>)}
        </Table><Pager page={page} total={d.total} onPage={setPage} /></>
      )}</Loaded>
      {open && <Modal title={OUTCOME[open.outcome]} onClose={() => setOpen(null)}>
        {open.outcome === 'reverse_sale' && <p className="muted">{num(open.c.coins)} coins go back from the customer to the seller. This fails if the customer already spent them. Make sure the seller returned the money.</p>}
        {open.outcome !== 'reverse_sale' && open.c.withdrawalId && <p className="muted">This only closes the complaint. Decide the withdrawal itself on its own page.</p>}
        <ActionForm submit={OUTCOME[open.outcome]} danger={open.outcome === 'reverse_sale'} onCancel={() => setOpen(null)} onSubmit={async (f) => { await api('POST', `/sellers/complaints/${open.c.id}`, { outcome: open.outcome, resolution: text(f, 'resolution') }); setOpen(null); void state.reload(); }}>
          <label>What did you find? (the customer sees this)<textarea name="resolution" required minLength={5} maxLength={500} rows={3} /></label></ActionForm></Modal>}
    </>
  );
}

export default function Sellers() {
  const [tab, setTab] = useState<'list' | 'report' | 'complaints'>('list');
  return <><div className="top"><h1>Coin sellers</h1><Tabs label="Section" value={tab} onChange={setTab} items={[['list', 'Sellers'], ['report', 'Performance'], ['complaints', 'Complaints']]} /></div>{tab === 'list' ? <List /> : tab === 'report' ? <Report /> : <Complaints />}</>;
}
