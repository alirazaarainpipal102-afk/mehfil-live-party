'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Pager } from '../../../lib/cases';
import { when, words } from '../../../lib/format';
import { Loaded, Status, Table, useCan, useLoad } from '../../../lib/ui';

const CATEGORIES = ['general', 'account', 'recharge', 'withdrawal', 'gifts', 'rooms', 'seller', 'host_agency', 'technical'];

export default function Support() {
  const can = useCan(), [text, setText] = useState(''), [f, setF] = useState({ q: '', status: 'active', category: '', assigned: '', escalated: '' }), [page, setPage] = useState(1);
  const set = (o: Partial<typeof f>) => { setF((v) => ({ ...v, ...o })); setPage(1); };
  useEffect(() => { const t = setTimeout(() => set({ q: text.trim() }), 300); return () => clearTimeout(t); }, [text]);
  const state = useLoad(`/support/tickets?${new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page: String(page) })}`);
  return (
    <>
      <div className="top"><h1>Support tickets</h1>
        <div className="row">
          <input type="search" aria-label="Search tickets" placeholder="Ticket, user ID or reference" size={26} value={text} onChange={(e) => setText(e.target.value)} />
          <select aria-label="Status" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="active">Not finished</option><option value="">Any status</option>{['open', 'in_progress', 'waiting_for_user', 'resolved', 'closed'].map((s) => <option key={s} value={s}>{words(s)}</option>)}</select>
          <select aria-label="Category" value={f.category} onChange={(e) => set({ category: e.target.value })}><option value="">Any category</option>{CATEGORIES.map((c) => <option key={c} value={c}>{words(c)}</option>)}</select>
          <select aria-label="Assigned" value={f.assigned} onChange={(e) => set({ assigned: e.target.value })}><option value="">Anyone&apos;s</option><option value="me">Mine</option><option value="nobody">Not assigned</option></select>
          {can('support.manage') && <button aria-pressed={!!f.escalated} onClick={() => set({ escalated: f.escalated ? '' : 'true' })}>Escalated</button>}
        </div>
      </div>
      {!can('support.manage') && <p className="muted">You see the tickets that support has escalated to finance.</p>}
      <Loaded state={state}>{(d) => (
        <>
          <Table head={['Ticket', 'User', 'Category', 'Status', 'Assigned to', 'Last change']} empty="No tickets here.">
            {d.tickets.map((t: any) => <tr key={t.id}><td><Link href={`/support/${t.id}`}>#{t.number} {t.subject}</Link></td><td>{t.userName}<br /><span className="muted">ID {t.userPublicId}</span></td><td>{words(t.category)}</td><td><Status value={t.status} />{t.escalated && <> <Status value="escalated" /></>}</td><td>{t.assignedTo ?? '—'}</td><td>{when(t.updatedAt)}</td></tr>)}
          </Table>
          <Pager page={page} total={d.total} one="ticket" many="tickets" set={setPage} />
        </>
      )}</Loaded>
    </>
  );
}
