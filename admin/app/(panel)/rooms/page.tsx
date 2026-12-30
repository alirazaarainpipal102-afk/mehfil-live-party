'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { num, when, words } from '../../../lib/format';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../lib/ui';
import { CATEGORIES, Permission, Reason, Seats, Visibility } from './fields';

function Settings({ data, onClose, onDone }: { data: any; onClose: () => void; onDone: (m: string) => void }) {
  return (
    <Modal title="Room settings" onClose={onClose}>
      <ActionForm submit="Save settings" onCancel={onClose} onSubmit={async (f) => {
        const reason = f.get('reason') as string, enabled = f.getAll('layouts').map(Number), before = data.layouts.filter((l: any) => l.enabled).map((l: any) => l.seats);
        if (!enabled.length) throw new Error('Keep at least one microphone count.');
        await api('PUT', '/rooms/settings', {
          publicRoomsEnabled: f.get('public') === 'on', privateRoomsEnabled: f.get('private') === 'on', maxPeople: Number(f.get('maxPeople')), maxModerators: Number(f.get('maxModerators')), micMinLevel: Number(f.get('micMinLevel')),
          blockedWords: [...new Set((f.get('words') as string).split('\n').map((w) => w.trim()).filter(Boolean))], reason,
        });
        if (String(enabled) !== String(before)) await api('PUT', '/rooms/layouts', { enabled, reason });
        onDone('Room settings saved.');
      }}>
        <label className="inline"><input type="checkbox" name="public" defaultChecked={data.publicRoomsEnabled} />People may open public rooms</label>
        <label className="inline"><input type="checkbox" name="private" defaultChecked={data.privateRoomsEnabled} />People may open password and invite-only rooms</label>
        <p className="muted">Rooms that exist already are not affected.</p>
        <fieldset style={{ border: 0, padding: 0, margin: '0 0 14px' }}><legend style={{ fontWeight: 500, marginBottom: 6 }}>Microphone counts people may choose</legend>
          <div className="row">{data.layouts.map((l: any) => <label className="inline" key={l.seats}><input type="checkbox" name="layouts" value={l.seats} defaultChecked={l.enabled} />{l.seats}</label>)}</div></fieldset>
        <label>Most people in one room<input name="maxPeople" type="number" min={10} max={5000} required defaultValue={data.maxPeople} /></label>
        <label>Most moderators in one room<input name="maxModerators" type="number" min={0} max={50} required defaultValue={data.maxModerators} /></label>
        <label>Lowest level that may use a microphone<input name="micMinLevel" type="number" min={1} max={100} required defaultValue={data.micMinLevel} /></label>
        <label>Blocked words, one per line. They also apply to families and private chat<textarea name="words" rows={4} defaultValue={data.blockedWords.join('\n')} /></label>
        <Reason />
      </ActionForm>
    </Modal>
  );
}

export default function Rooms() {
  const can = useCan(), router = useRouter(), [text, setText] = useState(''), [q, setQ] = useState(''), [status, setStatus] = useState(''), [category, setCategory] = useState(''), [reported, setReported] = useState(false), [page, setPage] = useState(1);
  const [open, setOpen] = useState<'create' | 'settings' | null>(null), [done, setDone] = useState('');
  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [text]);
  const state = useLoad(`/rooms?${new URLSearchParams({ q, page: String(page), reported: String(reported), ...(status && { status }), ...(category && { category }) })}`), settings = useLoad('/rooms/settings');
  const finish = (m: string) => { setOpen(null); setDone(m); void settings.reload(); };
  return (
    <>
      <div className="top"><h1>Rooms</h1>{can('rooms.manage') && <div className="row"><button disabled={!settings.data} onClick={() => { setDone(''); setOpen('settings'); }}>Room settings</button><button className="primary" disabled={!settings.data} onClick={() => { setDone(''); setOpen('create'); }}>Create room</button></div>}</div>
      {done && <p className="notice good" role="status">{done}</p>}
      <div className="row" style={{ marginBottom: 16 }}>
        <input type="search" aria-label="Search rooms" placeholder="Room ID, title or owner" size={26} value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Any status</option>{['live', 'idle', 'locked', 'closed'].map((s) => <option key={s}>{s}</option>)}</select>
        <select aria-label="Category" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}><option value="">Any category</option>{CATEGORIES.map((s) => <option key={s}>{s}</option>)}</select>
        <button aria-pressed={reported} onClick={() => { setReported(!reported); setPage(1); }}>Reported only</button>
        <button onClick={() => void state.reload()}>Refresh</button>
      </div>
      <Loaded state={state}>{(d) => (
        <>
          <Table head={['Room', 'ID', 'Owner', 'Status', 'People', 'Microphones', 'Who may enter', 'Open reports', 'Created']} empty={q || status || category || reported ? 'No room matches.' : 'Nobody has made a room yet.'}>
            {d.rooms.map((r: any) => <tr key={r.id}><td><Link href={`/rooms/${r.id}`}>{r.title}</Link><br /><span className="muted">{words(r.category)}</span></td><td>{r.publicId}</td><td>{r.owner.name}<br /><span className="muted">{r.owner.publicId}</span></td>
              <td><Status value={r.status} /></td><td className="n">{num(r.online)}</td><td className="n">{r.seatCount}</td><td>{words(r.visibility)}</td><td className="n">{num(r.openReports)}</td><td>{when(r.createdAt)}</td></tr>)}
          </Table>
          <div className="top"><span className="muted">{num(d.total)} {d.total === 1 ? 'room' : 'rooms'}</span>
            {d.total > 25 && <div className="row"><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.ceil(d.total / 25)}</span><button disabled={page * 25 >= d.total} onClick={() => setPage(page + 1)}>Next</button></div>}</div>
        </>
      )}</Loaded>
      {open === 'settings' && <Settings data={settings.data} onClose={() => setOpen(null)} onDone={finish} />}
      {open === 'create' && <Modal title="Create room" onClose={() => setOpen(null)}><ActionForm submit="Create" onCancel={() => setOpen(null)} onSubmit={async (f) => {
        const visibility = f.get('visibility') as string;
        const r = await api('POST', '/rooms', { ownerPublicId: Number(f.get('owner')), title: f.get('title') as string, category: f.get('category') as string, visibility, ...(visibility === 'password' && { password: f.get('password') as string }), seatCount: Number(f.get('seatCount')), seatPermission: f.get('seatPermission') as string, reason: f.get('reason') as string });
        router.push(`/rooms/${r.id}`);
      }}>
        <label>Owner's user ID<input name="owner" type="number" min={1} required /></label><label>Title<input name="title" required minLength={3} maxLength={60} /></label>
        <label>Category<select name="category">{CATEGORIES.map((c) => <option key={c} value={c}>{words(c)}</option>)}</select></label>
        <Visibility /><Seats counts={settings.data.layouts.filter((l: any) => l.enabled).map((l: any) => l.seats)} /><Permission /><Reason /></ActionForm></Modal>}
    </>
  );
}
