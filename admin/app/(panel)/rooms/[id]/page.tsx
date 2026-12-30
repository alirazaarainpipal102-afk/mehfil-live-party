'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { num, when, words } from '../../../../lib/format';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../../lib/ui';
import { CATEGORIES, Permission, Reason, Seats, Visibility } from '../fields';

/** What the open dialog will do. `ask` adds a field for somebody's user ID. */
interface Act { title: string; submit: string; danger?: boolean; note?: string; ask?: string; send: (reason: string, publicId: number) => Promise<unknown> }

export default function RoomPage() {
  const { id } = useParams<{ id: string }>(), can = useCan()('rooms.manage'), state = useLoad(`/rooms/${id}`), settings = useLoad('/rooms/settings');
  const [act, setAct] = useState<Act | null>(null), [editing, setEditing] = useState(false), [done, setDone] = useState('');
  const finish = (m: string) => { setAct(null); setEditing(false); setDone(m); void state.reload(); };
  const start = (a: Act) => { setDone(''); setAct(a); };
  const status = (action: 'lock' | 'unlock' | 'close') => (reason: string) => api('POST', `/rooms/${id}/status`, { action, reason });
  const person = (action: string, publicId?: number) => (reason: string, asked: number) => api('POST', `/rooms/${id}/people`, { publicId: publicId ?? asked, action, reason });
  const seat = (body: object) => (reason: string) => api('POST', `/rooms/${id}/seats`, { ...body, reason });
  return (
    <Loaded state={state}>{(r) => {
      const open = r.status !== 'closed', edit = can && open;
      return (
        <>
          <p><Link href="/rooms">← Rooms</Link></p>
          <div className="top"><div><h1>{r.title}</h1><span className="muted">ID {r.publicId} · {words(r.category)}</span></div>
            <div className="row"><button onClick={() => void state.reload()}>Refresh</button>{edit && <>
              <button disabled={!settings.data} onClick={() => { setDone(''); setEditing(true); }}>Edit</button>
              <button onClick={() => start({ title: 'Change owner', submit: 'Change owner', ask: "New owner's user ID", note: 'The present owner becomes an ordinary member.', send: (reason, publicId) => api('PUT', `/rooms/${id}/owner`, { publicId, reason }) })}>Change owner</button>
              {r.status === 'locked' ? <button onClick={() => start({ title: 'Unlock room', submit: 'Unlock', send: status('unlock') })}>Unlock</button>
                : <button onClick={() => start({ title: 'Lock room', submit: 'Lock', danger: true, note: 'Everyone leaves now, and nobody can enter until it is unlocked. The owner cannot open another room meanwhile.', send: status('lock') })}>Lock</button>}
              <button className="danger" onClick={() => start({ title: 'Close room', submit: 'Close for good', danger: true, note: 'The room ends for good. The owner may open a new one.', send: status('close') })}>Close</button></>}</div></div>
          {done && <p className="notice good" role="status">{done}</p>}
          <div className="two gap">
            <div className="card"><h2>Room</h2><dl>
              <dt>Status</dt><dd><Status value={r.status} />{r.liveSince && <> since {when(r.liveSince)}</>}</dd><dt>Owner</dt><dd><Link href={`/users/${r.owner.id}`}>{r.owner.name}</Link> <span className="muted">{r.owner.publicId}</span></dd>
              <dt>People now</dt><dd>{num(r.online)}</dd><dt>All visits</dt><dd>{num(r.history.visits)} by {num(r.history.people)} {r.history.people === 1 ? 'person' : 'people'}</dd>
              <dt>Who may enter</dt><dd>{{ public: 'Everyone', password: 'People with the password', invite: 'Invited people only' }[r.visibility as string]}</dd>
              <dt>Microphones</dt><dd>{r.seatCount}, {{ open: 'open to anyone', request: 'by request', moderators: 'by invitation' }[r.seatPermission as string]}</dd><dt>Announcement</dt><dd>{r.announcement || '—'}</dd>
              {r.coverUrl && <><dt>Cover</dt><dd><a href={r.coverUrl} target="_blank" rel="noreferrer">Open picture</a></dd></>}{r.backgroundUrl && <><dt>Background</dt><dd><a href={r.backgroundUrl} target="_blank" rel="noreferrer">Open picture</a></dd></>}
            </dl></div>
            <div className="card"><div className="top"><h2>Moderators</h2>{edit && <button onClick={() => start({ title: 'Add moderator', submit: 'Add moderator', ask: 'User ID', send: person('make_moderator') })}>Add</button>}</div>
              {r.moderators.length ? r.moderators.map((m: any) => <div className="top" key={m.person.id}><span>{m.person.name} <span className="muted">{m.person.publicId}</span></span>{edit && <button onClick={() => start({ title: `Remove moderator: ${m.person.name}`, submit: 'Remove', send: person('remove_moderator', m.person.publicId) })}>Remove</button>}</div>) : <p className="muted">None.</p>}
              {r.banned.length > 0 && <><h2>Kept out</h2>{r.banned.map((m: any) => <div className="top" key={m.person.id}><span>{m.person.name} <span className="muted">{m.person.publicId}</span></span>{edit && <button onClick={() => start({ title: `Let back in: ${m.person.name}`, submit: 'Let back in', send: person('unban', m.person.publicId) })}>Let back in</button>}</div>)}</>}</div>
          </div>
          <h2>Microphones</h2>
          <Table head={['Place', 'Person', 'State', '']} empty="">{r.seats.map((s: any) => <tr key={s.position}><td>{s.position}</td><td>{s.user ? <Link href={`/users/${s.user.id}`}>{s.user.name}</Link> : <span className="muted">Free</span>}</td><td>{s.locked ? 'Locked' : s.mutedByModerator ? 'Muted by a moderator' : s.muted ? 'Muted' : s.user ? 'Open' : '—'}</td>
            <td>{edit && <div className="row">{s.user ? <>
              <button onClick={() => start(s.mutedByModerator ? { title: `Allow to speak: ${s.user.name}`, submit: 'Allow', send: seat({ action: 'unmute_user', userId: s.user.id }) } : { title: `Mute: ${s.user.name}`, submit: 'Mute', send: seat({ action: 'mute_user', userId: s.user.id }) })}>{s.mutedByModerator ? 'Allow' : 'Mute'}</button>
              <button onClick={() => start({ title: `Take off the microphone: ${s.user.name}`, submit: 'Take off', send: seat({ action: 'remove', userId: s.user.id }) })}>Take off</button></>
              : <button onClick={() => start({ title: `${s.locked ? 'Unlock' : 'Lock'} microphone ${s.position}`, submit: s.locked ? 'Unlock' : 'Lock', send: seat({ action: s.locked ? 'unlock' : 'lock', position: s.position }) })}>{s.locked ? 'Unlock' : 'Lock'}</button>}</div>}</td></tr>)}</Table>
          <h2>People in the room</h2>
          <Table head={['Person', 'ID', 'Since', '']} empty="Nobody is here now.">{r.people.map((p: any) => <tr key={p.person.id}><td><Link href={`/users/${p.person.id}`}>{p.person.name}</Link></td><td>{p.person.publicId}</td><td>{when(p.joinedAt)}</td>
            <td>{edit && p.person.id !== r.owner.id && <div className="row"><button onClick={() => start({ title: `Send out: ${p.person.name}`, submit: 'Send out', note: 'They can come back after ten minutes.', send: person('kick', p.person.publicId) })}>Send out</button><button onClick={() => start({ title: `Ban from this room: ${p.person.name}`, submit: 'Ban', danger: true, send: person('ban', p.person.publicId) })}>Ban</button></div>}</td></tr>)}</Table>
          <h2>Latest messages</h2>
          <Table head={['When', 'From', 'Message', '']} empty="No messages.">{[...r.messages].reverse().map((m: any) => <tr key={m.id}><td>{when(m.createdAt)}</td><td><Link href={`/users/${m.sender.id}`}>{m.sender.name}</Link></td><td dir="auto">{m.body}</td>
            <td>{edit && <button onClick={() => start({ title: 'Delete message', submit: 'Delete', send: (reason) => api('POST', `/rooms/${id}/messages/${m.id}/delete`, { reason }) })}>Delete</button>}</td></tr>)}</Table>

          {act && <Modal title={act.title} onClose={() => setAct(null)}><ActionForm submit={act.submit} danger={act.danger} onCancel={() => setAct(null)} onSubmit={async (f) => { await act.send(f.get('reason') as string, Number(f.get('who') ?? 0)); finish(`Done: ${act.title}.`); }}>
            {act.note && <p className="muted">{act.note}</p>}{act.ask && <label>{act.ask}<input name="who" type="number" min={1} required /></label>}<Reason /></ActionForm></Modal>}
          {editing && <Modal title="Edit room" onClose={() => setEditing(false)}><ActionForm submit="Save" onCancel={() => setEditing(false)} onSubmit={async (f) => {
            const now: Record<string, unknown> = { title: f.get('title'), category: f.get('category'), announcement: f.get('announcement'), visibility: f.get('visibility'), seatCount: Number(f.get('seatCount')), seatPermission: f.get('seatPermission'), coverUrl: f.get('coverUrl'), backgroundUrl: f.get('backgroundUrl') };
            // Only what was changed is sent, so the record says exactly that.
            const change = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== r[k])), password = f.get('password') as string | null;
            if (!Object.keys(change).length && !password) throw new Error('Nothing was changed.');
            await api('PUT', `/rooms/${id}`, { ...change, ...(password && { password }), reason: f.get('reason') as string });
            finish('Room saved.');
          }}>
            <label>Title<input name="title" required minLength={3} maxLength={60} defaultValue={r.title} /></label><label>Category<select name="category" defaultValue={r.category}>{CATEGORIES.map((c) => <option key={c} value={c}>{words(c)}</option>)}</select></label>
            <label>Announcement<textarea name="announcement" rows={2} maxLength={500} defaultValue={r.announcement} /></label><Visibility value={r.visibility} />
            <Seats counts={settings.data.layouts.filter((l: any) => l.enabled).map((l: any) => l.seats)} value={r.seatCount} /><Permission value={r.seatPermission} />
            <label>Cover picture address<input name="coverUrl" type="url" pattern="https://.*" maxLength={500} placeholder="https://…" defaultValue={r.coverUrl} /></label><label>Background picture address<input name="backgroundUrl" type="url" pattern="https://.*" maxLength={500} placeholder="https://…" defaultValue={r.backgroundUrl} /></label><Reason /></ActionForm></Modal>}
        </>
      );
    }}</Loaded>
  );
}
