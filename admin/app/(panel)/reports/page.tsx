'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Pager } from '../../../lib/cases';
import { when, words } from '../../../lib/format';
import { Loaded, Status, Table, useLoad } from '../../../lib/ui';

const KINDS: [string, string][] = [['user', 'User'], ['room', 'Room'], ['chat', 'Chat message'], ['harassment', 'Harassment'], ['fraud', 'Fraud'], ['payment', 'Payment dispute'], ['seller', 'Seller dispute'], ['family', 'Family'], ['cheating', 'Cheating']];

export default function Reports() {
  const [text, setText] = useState(''), [f, setF] = useState({ q: '', status: 'active', kind: '', assigned: '' }), [page, setPage] = useState(1);
  const set = (o: Partial<typeof f>) => { setF((v) => ({ ...v, ...o })); setPage(1); };
  useEffect(() => { const t = setTimeout(() => set({ q: text.trim() }), 300); return () => clearTimeout(t); }, [text]);
  const state = useLoad(`/reports?${new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page: String(page) })}`);
  return (
    <>
      <div className="top"><h1>Reports</h1>
        <div className="row">
          <input type="search" aria-label="Search reports" placeholder="Case, user ID or username" size={24} value={text} onChange={(e) => setText(e.target.value)} />
          <select aria-label="Status" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="active">Not closed</option><option value="">Any status</option>{['open', 'investigating', 'closed'].map((s) => <option key={s} value={s}>{words(s)}</option>)}</select>
          <select aria-label="Type" value={f.kind} onChange={(e) => set({ kind: e.target.value })}><option value="">Any type</option>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select aria-label="Assigned" value={f.assigned} onChange={(e) => set({ assigned: e.target.value })}><option value="">Anyone&apos;s</option><option value="me">Mine</option><option value="nobody">Not assigned</option></select>
        </div>
      </div>
      <Loaded state={state}>{(d) => (
        <>
          <Table head={['Case', 'About', 'Details', 'Status', 'Assigned to', 'Reported']} empty="No reports here.">
            {d.reports.map((r: any) => <tr key={r.id}><td><Link href={`/reports/${r.id}`}>#{r.number} {KINDS.find(([k]) => k === r.kind)![1]}</Link></td>
              <td>{r.roomTitle ?? r.familyName ?? r.targetName ?? r.transactionReference ?? '—'}{r.targetPublicId && <><br /><span className="muted">{(r.roomTitle || r.familyName) && `${r.targetName}, `}ID {r.targetPublicId}{r.openAgainstTarget > 1 && ` · ${r.openAgainstTarget} open reports`}</span></>}</td>
              <td dir="auto">{r.details || '—'}</td><td><Status value={r.status} />{r.outcome && <><br /><span className="muted">{words(r.outcome)}</span></>}</td><td>{r.assignedTo ?? '—'}</td><td>{when(r.createdAt)}<br /><span className="muted">{r.reporterName}</span></td></tr>)}
          </Table>
          <Pager page={page} total={d.total} one="report" many="reports" set={setPage} />
        </>
      )}</Loaded>
    </>
  );
}
