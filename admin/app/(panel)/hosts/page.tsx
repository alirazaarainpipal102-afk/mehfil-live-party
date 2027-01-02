'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { compact, downloadCsv, num, when } from '../../../lib/format';
import { HostTargets, readTargets, Reason } from '../../../lib/partner-forms';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../lib/ui';
import { hours, monthName, MonthSelect, thisMonth } from '../../../lib/work';

export default function Hosts() {
  const can = useCan(), [text, setText] = useState(''), [q, setQ] = useState(''), [status, setStatus] = useState(''), [month, setMonth] = useState(thisMonth), [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false), [done, setDone] = useState(''), start = useLoad('/host-pay-rules');
  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [text]);
  const state = useLoad(`/hosts?${new URLSearchParams({ q, month, page: String(page), ...(status && { status }) })}`);
  return (
    <>
      <div className="top"><h1>Hosts</h1>
        <div className="row">
          <input type="search" aria-label="Search hosts" placeholder="ID, username or name" size={22} value={text} onChange={(e) => setText(e.target.value)} />
          <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Any status</option>{['applied', 'approved', 'suspended', 'rejected'].map((s) => <option key={s}>{s}</option>)}</select>
          <MonthSelect value={month} onChange={(m) => { setMonth(m); setPage(1); }} />
          {can('hosts.manage') && <button className="primary" onClick={() => { setDone(''); setAdding(true); }}>Add host</button>}
        </div>
      </div>
      {done && <p className="notice good" role="status">{done}</p>}
      <Loaded state={state}>{(d) => (
        <>
          <p className="muted">{num(d.counts.approved)} approved, {num(d.counts.applied)} waiting for a decision. Rank compares gift earnings in {monthName(d.month)}.</p>
          <Table head={['Rank', 'Host', 'Status', 'Agency', 'Time on mic', 'Gift earnings', 'Salary and bonus']} empty={q || status ? 'Nobody matches this search.' : 'There are no hosts yet.'}>
            {d.hosts.map((h: any) => (
              <tr key={h.userId}><td>{h.rank ?? '—'}</td><td><Link href={`/hosts/${h.userId}`}>{h.displayName}</Link><br /><span className="muted">@{h.username} · {h.publicId}</span></td>
                <td><Status value={h.status} />{h.status === 'applied' && <><br /><span className="muted">{when(h.appliedAt)}</span></>}</td><td>{h.agencyId ? <Link href={`/agencies/${h.agencyId}`}>{h.agencyName}</Link> : '—'}</td>
                <td className="n">{hours(h.minutes)}{h.targetMinutes > 0 && <><br /><span className="muted">of {hours(h.targetMinutes)}</span></>}</td>
                <td className="n">{num(h.giftEarnings)}{h.targetEarnings > 0 && <><br /><span className="muted">of {compact(h.targetEarnings)}</span></>}</td><td className="n">{num(h.reward)}</td></tr>
            ))}
          </Table>
          <div className="top"><span className="muted">{num(d.total)} {d.total === 1 ? 'host' : 'hosts'}</span>
            <div className="row">{d.total > 25 && <><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.ceil(d.total / 25)}</span><button disabled={page * 25 >= d.total} onClick={() => setPage(page + 1)}>Next</button></>}
              {d.hosts.length > 0 && <button onClick={() => downloadCsv(`mehfil-hosts-${d.month}-page-${page}`, d.hosts.map((h: any) => ({ rank: h.rank, id: h.publicId, name: h.displayName, status: h.status, agency: h.agencyName, minutes: h.minutes, giftEarnings: h.giftEarnings, reward: h.reward })))}>Download this page (CSV)</button>}</div>
          </div>
        </>
      )}</Loaded>
      {adding && <Modal title="Add host" onClose={() => setAdding(false)}>
        <p className="muted">The person must already have a Mehfil Live account and be 18 or older.</p>
        <ActionForm submit="Add host" onCancel={() => setAdding(false)} onSubmit={async (f) => {
          await api('POST', '/hosts', { publicId: Number(f.get('publicId')), ...readTargets(f), reason: f.get('reason') as string });
          setAdding(false); setDone('Host added.'); void state.reload();
        }}><label>User ID number<input name="publicId" type="number" min={1} required /></label><HostTargets minutes={start.data?.defaults.targetMinutes} earnings={start.data?.defaults.targetEarnings} key={start.data ? 'ready' : 'wait'} /><Reason /></ActionForm>
      </Modal>}
    </>
  );
}
