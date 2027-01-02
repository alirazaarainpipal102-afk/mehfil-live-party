'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { compact, downloadCsv, num, when } from '../../../lib/format';
import { AgencyTerms, readTerms, Reason } from '../../../lib/partner-forms';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../lib/ui';
import { monthName, MonthSelect, percent, thisMonth } from '../../../lib/work';

export default function Agencies() {
  const can = useCan(), [text, setText] = useState(''), [q, setQ] = useState(''), [status, setStatus] = useState(''), [month, setMonth] = useState(thisMonth), [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false), [done, setDone] = useState(''), start = useLoad('/host-pay-rules');
  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [text]);
  const state = useLoad(`/agencies?${new URLSearchParams({ q, month, page: String(page), ...(status && { status }) })}`);
  return (
    <>
      <div className="top"><h1>Agencies</h1>
        <div className="row">
          <input type="search" aria-label="Search agencies" placeholder="Agency ID, name or owner" size={24} value={text} onChange={(e) => setText(e.target.value)} />
          <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Any status</option>{['applied', 'approved', 'suspended', 'rejected'].map((s) => <option key={s}>{s}</option>)}</select>
          <MonthSelect value={month} onChange={(m) => { setMonth(m); setPage(1); }} />
          {can('hosts.manage') && <button className="primary" onClick={() => { setDone(''); setAdding(true); }}>Add agency</button>}
        </div>
      </div>
      {done && <p className="notice good" role="status">{done}</p>}
      <Loaded state={state}>{(d) => (
        <>
          <p className="muted">{num(d.counts.approved)} approved, {num(d.counts.applied)} waiting for a decision. Rank compares gift earnings of each agency’s hosts in {monthName(d.month)}.</p>
          <Table head={['Rank', 'Agency', 'Owner', 'Status', 'Hosts', 'Gift earnings', 'Commission']} empty={q || status ? 'No agency matches this search.' : 'There are no agencies yet.'}>
            {d.agencies.map((a: any) => (
              <tr key={a.id}><td>{a.rank ?? '—'}</td><td><Link href={`/agencies/${a.id}`}>{a.name}</Link><br /><span className="muted">{a.code ?? 'No ID yet'}</span></td><td>{a.displayName}<br /><span className="muted">{a.publicId}</span></td>
                <td><Status value={a.status} />{a.status === 'applied' && <><br /><span className="muted">{when(a.appliedAt)}</span></>}</td><td className="n">{num(a.hosts)}</td>
                <td className="n">{num(a.giftEarnings)}{a.monthlyTarget > 0 && <><br /><span className="muted">of {compact(a.monthlyTarget)}</span></>}</td><td className="n">{num(a.commission)}{a.commissionBps !== null && <><br /><span className="muted">{percent(a.commissionBps)}</span></>}</td></tr>
            ))}
          </Table>
          <div className="top"><span className="muted">{num(d.total)} {d.total === 1 ? 'agency' : 'agencies'}</span>
            <div className="row">{d.total > 25 && <><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.ceil(d.total / 25)}</span><button disabled={page * 25 >= d.total} onClick={() => setPage(page + 1)}>Next</button></>}
              {d.agencies.length > 0 && <button onClick={() => downloadCsv(`mehfil-agencies-${d.month}-page-${page}`, d.agencies.map((a: any) => ({ rank: a.rank, id: a.code, name: a.name, owner: a.publicId, status: a.status, hosts: a.hosts, giftEarnings: a.giftEarnings, target: a.monthlyTarget, commission: a.commission })))}>Download this page (CSV)</button>}</div>
          </div>
        </>
      )}</Loaded>
      {adding && <Modal title="Add agency" onClose={() => setAdding(false)}>
        <ActionForm submit="Add agency" onCancel={() => setAdding(false)} onSubmit={async (f) => {
          const code = (f.get('code') as string).trim();
          const r = await api('POST', '/agencies', { name: f.get('name') as string, ownerPublicId: Number(f.get('owner')), contact: f.get('contact') as string, ...(code && { code }), terms: readTerms(f), reason: f.get('reason') as string });
          setAdding(false); setDone(`Agency added. Its ID is ${r.code}.`); void state.reload();
        }}>
          <label>Agency name<input name="name" required minLength={3} maxLength={40} /></label><label>Owner: user ID number<input name="owner" type="number" min={1} required /></label>
          <label>Agency ID (empty: chosen for you)<input name="code" pattern="[A-Za-z0-9]{3,12}" title="3 to 12 letters and digits" /></label><label>Contact<input name="contact" maxLength={100} /></label><AgencyTerms terms={start.data && { commissionBps: start.data.defaults.commissionBps, monthlyTarget: start.data.defaults.agencyTarget, targetRequired: false }} key={start.data ? 'ready' : 'wait'} /><Reason />
        </ActionForm>
      </Modal>}
    </>
  );
}
