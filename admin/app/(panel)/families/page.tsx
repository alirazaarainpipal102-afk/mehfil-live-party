'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { num, when } from '../../../lib/format';
import { ActionForm, Loaded, Modal, Status, Table, useLoad } from '../../../lib/ui';
import { Reason } from '../rooms/fields';

export default function Families() {
  const [text, setText] = useState(''), [q, setQ] = useState(''), [status, setStatus] = useState(''), [reported, setReported] = useState(false), [page, setPage] = useState(1), [open, setOpen] = useState(false), [done, setDone] = useState('');
  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [text]);
  const state = useLoad(`/families?${new URLSearchParams({ q, page: String(page), reported: String(reported), ...(status && { status }) })}`), settings = useLoad('/families/settings');
  return (
    <>
      <div className="top"><h1>Families</h1><div className="row"><Link className="button" href="/families/ranking">Ranking</Link><button disabled={!settings.data} onClick={() => { setDone(''); setOpen(true); }}>Family and chat limits</button></div></div>
      {done && <p className="notice good" role="status">{done}</p>}
      <div className="row" style={{ marginBottom: 16 }}>
        <input type="search" aria-label="Search families" placeholder="Family ID, name, tag or owner" size={28} value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Any status</option>{['active', 'suspended', 'closed'].map((s) => <option key={s}>{s}</option>)}</select>
        <button aria-pressed={reported} onClick={() => { setReported(!reported); setPage(1); }}>Reported only</button>
        <button onClick={() => void state.reload()}>Refresh</button>
      </div>
      <Loaded state={state}>{(d) => (
        <>
          <Table head={['Family', 'ID', 'Owner', 'Status', 'Members', 'Who may join', 'Open reports', 'Created']} empty={q || status || reported ? 'No family matches.' : 'Nobody has made a family yet.'}>
            {d.families.map((f: any) => <tr key={f.id}><td><Link href={`/families/${f.id}`}>{f.name}</Link><br /><span className="muted">{f.tag}</span></td><td>{f.publicId}</td><td>{f.owner.name}<br /><span className="muted">{f.owner.publicId}</span></td>
              <td><Status value={f.status} /></td><td className="n">{num(f.members)}</td><td>{JOIN[f.joinMode]}</td><td className="n">{num(f.openReports)}</td><td>{when(f.createdAt)}</td></tr>)}
          </Table>
          <div className="top"><span className="muted">{num(d.total)} {d.total === 1 ? 'family' : 'families'}</span>
            {d.total > 25 && <div className="row"><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.ceil(d.total / 25)}</span><button disabled={page * 25 >= d.total} onClick={() => setPage(page + 1)}>Next</button></div>}</div>
        </>
      )}</Loaded>
      {open && <Modal title="Family and chat limits" onClose={() => setOpen(false)}><ActionForm submit="Save limits" onCancel={() => setOpen(false)} onSubmit={async (f) => {
        await api('PUT', '/families/settings', { maxMembers: Number(f.get('maxMembers')), strangerMessages: Number(f.get('strangerMessages')), reason: f.get('reason') as string });
        setOpen(false); setDone('Limits saved.'); void settings.reload();
      }}>
        <label>Most people in one family<input name="maxMembers" type="number" min={2} max={1000} required defaultValue={settings.data.maxMembers} /></label>
        <p className="muted">Larger families that exist already keep their members.</p>
        <label>Private messages to somebody who is not a friend and has not answered<input name="strangerMessages" type="number" min={1} max={50} required defaultValue={settings.data.strangerMessages} /></label>
        <Reason /></ActionForm></Modal>}
    </>
  );
}
const JOIN: Record<string, string> = { open: 'Anyone', request: 'By request', invite: 'Invited people' };
