'use client';
import Link from 'next/link';
import { useState } from 'react';
import { num, pkr, usd, when, words } from '../../../lib/format';
import { Export, Pager, Tabs } from '../../../lib/money';
import { Loaded, Status, Table, useLoad } from '../../../lib/ui';

const STATUS = [['open', 'Open'], ['pending', 'Pending'], ['under_review', 'Under review'], ['approved', 'Approved'], ['processing', 'Processing'], ['completed', 'Completed'], ['rejected', 'Rejected'], ['cancelled', 'Cancelled']] as const;
export default function Withdrawals() {
  const [status, setStatus] = useState<string>('open'), [channel, setChannel] = useState(''), [q, setQ] = useState(''), [page, setPage] = useState(1);
  const state = useLoad(`/withdrawals?page=${page}&status=${status}&q=${encodeURIComponent(q)}${channel && `&channel=${channel}`}`);
  return (
    <>
      <div className="top"><h1>Withdrawals</h1></div>
      <Tabs label="Status" value={status} onChange={(s) => { setStatus(s); setPage(1); }} items={STATUS} />
      <div className="row tabs"><select aria-label="Channel" value={channel} onChange={(e) => { setChannel(e.target.value); setPage(1); }}><option value="">Both channels</option><option value="official">Official</option><option value="seller">Coin seller</option></select>
        <input type="search" aria-label="Search withdrawals" placeholder="User ID, username, account or reference" size={38} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
      <Loaded state={state}>{(d) => (
        <>
          <Table head={['Requested', 'User', 'Amount', 'Pay to', 'Channel', 'Status', '']} empty="No withdrawals here.">
            {d.rows.map((w: any) => <tr key={w.id}><td>{when(w.createdAt)}<br />{w.overdue ? <span className="status no">Late</span> : <span className="muted">Due {when(w.dueAt)}</span>}</td><td><Link href={`/users/${w.userId}`}>@{w.username}</Link><br /><span className="muted">{w.userPublicId}</span></td>
              <td className="n">{w.payoutPaisa === null ? usd(w.usdCents) : pkr(w.payoutPaisa)}<br /><span className="muted">{w.payoutPaisa !== null && `${usd(w.usdCents)} · `}{num(w.earnings)}</span></td><td>{w.payoutAccount}<br /><span className="muted">{words(w.payoutMethod)}, {w.payoutName}</span></td><td>{w.channel === 'seller' ? `Seller ${w.sellerCode}` : 'Official'}</td>
              <td><Status value={w.status} />{w.large && w.channel === 'official' && <><br /><span className="muted">Large: two people</span></>}{w.status === 'processing' && w.paidAt && <><br /><span className="muted">Seller says paid</span></>}</td><td><Link href={`/withdrawals/${w.id}`}>Open</Link></td></tr>)}
          </Table>
          <Pager page={page} total={d.total} onPage={setPage} />
        </>
      )}</Loaded>
      <Export name="withdrawals" path={(f, t) => `/withdrawals/export?from=${f}&to=${t}`} columns="Every request made on these days (Pakistan time), at most 5,000. The file contains account numbers: keep it private." />
    </>
  );
}
