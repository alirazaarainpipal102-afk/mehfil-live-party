'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { num, when, words } from '../../../../lib/format';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../../lib/ui';
import { TASKS } from '../../../../lib/families';
import { Reason } from '../../rooms/fields';

interface Act { title: string; submit: string; danger?: boolean; note?: string; send: (reason: string) => Promise<unknown> }
const place = (p: any) => (p ? `${num(p.rank)}, with ${num(p.coins)} coins of gifts` : 'None yet');
const LOG: Record<string, string> = { created: 'Created', edited: 'Changed', joined: 'Joined', left: 'Left', remove: 'Removed', make_elder: 'Made elder', remove_elder: 'No longer elder', make_owner: 'Made owner', suspended: 'Suspended', reinstated: 'Reinstated', closed: 'Closed', room_opened: 'Opened the family room', level_up: 'Reached a new level', account_deleted: 'Deleted the account' };
const FIELD: Record<string, string> = { name: 'Name', tag: 'Tag', notice: 'Notice', joinMode: 'Who may join', logoUrl: 'Logo', roomId: 'Room', level: 'Level' };

export default function FamilyPage() {
  const { id } = useParams<{ id: string }>(), can = useCan(), url = `/families/${id}`, state = useLoad(url);
  const [act, setAct] = useState<Act | null>(null), [editing, setEditing] = useState(false), [done, setDone] = useState('');
  const finish = (m: string) => { setAct(null); setEditing(false); setDone(m); void state.reload(); };
  const start = (a: Act) => { setDone(''); setAct(a); };
  const status = (action: string) => (reason: string) => api('POST', `${url}/status`, { action, reason });
  const member = (userId: string, action: string) => (reason: string) => api('POST', `${url}/members`, { userId, action, reason });
  const name = (p: any) => (can('users.read') ? <Link href={`/users/${p.id}`}>{p.name}</Link> : p.name);
  return (
    <Loaded state={state}>{(f) => {
      const open = f.status !== 'closed';
      return (
        <>
          <p><Link href="/families">← Families</Link></p>
          <div className="top"><div className="row">{f.logoUrl && <img className="art" src={`/api${f.logoUrl}`} alt="Logo of the family" />}<div><h1>{f.name}</h1><span className="muted">{f.tag} · ID {f.publicId}</span></div></div>
            <div className="row"><button onClick={() => void state.reload()}>Refresh</button>{open && <>
              <button onClick={() => { setDone(''); setEditing(true); }}>Edit</button>
              {f.logoUrl && <button onClick={() => start({ title: 'Remove logo', submit: 'Remove logo', danger: true, note: 'The family is shown with its tag until the owner adds another picture.', send: (reason) => api('PUT', url, { logoUrl: '', reason }) })}>Remove logo</button>}
              {f.status === 'suspended' ? <button onClick={() => start({ title: 'Reinstate family', submit: 'Reinstate', send: status('reinstate') })}>Reinstate</button>
                : <button onClick={() => start({ title: 'Suspend family', submit: 'Suspend', danger: true, note: 'Nobody can chat, join, invite or change anything until it is reinstated. Members may still leave.', send: status('suspend') })}>Suspend</button>}
              <button className="danger" onClick={() => start({ title: 'Close family', submit: 'Close for good', danger: true, note: 'The family ends for good. Its members may join another one.', send: status('close') })}>Close</button></>}</div></div>
          {done && <p className="notice good" role="status">{done}</p>}
          <div className="two gap">
            <div className="card"><h2>Family</h2><dl><dt>Status</dt><dd><Status value={f.status} />{f.statusReason && <><br /><span className="muted">{f.statusReason}</span></>}</dd><dt>Owner</dt><dd>{name(f.owner)} <span className="muted">{f.owner.publicId}</span></dd>
              <dt>Level</dt><dd>{num(f.level)}, with {num(f.points)} points{f.nextAt && <span className="muted"> · the next at {num(f.nextAt)}</span>}</dd><dt>Members</dt><dd>{num(f.members)} of {num(f.maxMembers)}</dd>
              <dt>Room</dt><dd>{f.room ? <>{can('rooms.read') ? <Link href={`/rooms/${f.room.id}`}>{f.room.title}</Link> : f.room.title} <span className="muted">{f.room.publicId} · {f.room.visibility === 'invite' ? 'members only' : words(f.room.visibility)} · {num(f.room.online)} in it now</span></> : 'None'}</dd><dt>Who may join</dt><dd>{{ open: 'Anyone', request: 'People the owner or an elder accepts', invite: 'Invited people only' }[f.joinMode as string]}</dd><dt>Created</dt><dd>{when(f.createdAt)}</dd><dt>Notice</dt><dd dir="auto" style={{ whiteSpace: 'pre-line' }}>{f.notice || '—'}</dd></dl></div>
            <div className="card"><h2>Last 30 days</h2><dl><dt>Messages</dt><dd>{num(f.activity.messages)} by {num(f.activity.writers)} {f.activity.writers === 1 ? 'person' : 'people'}</dd><dt>Joined</dt><dd>{num(f.activity.joined)}</dd><dt>Left or removed</dt><dd>{num(f.activity.gone)}</dd><dt>Place this week</dt><dd>{place(f.week)}</dd><dt>Place this month</dt><dd>{place(f.month)}</dd><dt>Active this week</dt><dd>{num(f.activity.activeThisWeek)}</dd></dl>
              <p className="muted">Family chat is private. A message is shown to staff only when a member reports it.</p></div>
          </div>
          <h2>Members</h2>
          <Table head={['Person', 'ID', 'Role', 'Joined', 'Last seen', 'Messages', 'Microphone minutes', 'Gifts sent', '']} empty="Nobody.">{f.people.map((m: any) => <tr key={m.person.id}><td>{name(m.person)}</td><td>{m.person.publicId}</td><td>{words(m.role)}</td><td>{when(m.joinedAt)}</td><td>{when(m.lastSeenAt)}</td><td className="n">{num(m.messages)}</td><td className="n">{num(m.micMinutes)}</td><td className="n">{num(m.giftsSent)}</td>
            <td>{open && m.role !== 'owner' && <div className="row"><button onClick={() => start({ title: `Make owner: ${m.person.name}`, submit: 'Make owner', note: 'The present owner becomes an elder.', send: member(m.person.id, 'make_owner') })}>Make owner</button><button onClick={() => start({ title: `Remove: ${m.person.name}`, submit: 'Remove', danger: true, send: member(m.person.id, 'remove') })}>Remove</button></div>}</td></tr>)}</Table>
          <p className="muted">Numbers are for the last 30 days, counted from the day the person joined.</p>
          <h2>Tasks now</h2>
          <Table head={['Task', 'Every', 'So far', 'Goal', 'Points', 'Collected']} empty="All tasks are off.">{f.tasks.map((t: any) => <tr key={t.key}><td>{TASKS[t.key] ?? words(t.key)}</td><td>{t.per === 'day' ? 'Day' : 'Week'}</td><td className="n">{num(t.done)}</td><td className="n">{num(t.goal)}</td><td className="n">{num(t.points)}</td><td>{t.collected ? 'Yes' : 'No'}</td></tr>)}</Table>
          {f.waiting.length > 0 && <><h2>Requests and invitations</h2><Table head={['Person', 'ID', 'Kind', 'Since']} empty="">{f.waiting.map((w: any) => <tr key={w.person.id}><td>{name(w.person)}</td><td>{w.person.publicId}</td><td>{w.kind === 'invite' ? 'Invited' : 'Asked to join'}</td><td>{when(w.createdAt)}</td></tr>)}</Table></>}
          <h2>Reports about this family</h2>
          <Table head={['Case', 'Status', 'Reported']} empty="None.">{f.reports.map((r: any) => <tr key={r.id}><td>{can('reports.review') ? <Link href={`/reports/${r.id}`}>#{r.number}</Link> : `#${r.number}`}</td><td><Status value={r.status} />{r.outcome && ` ${words(r.outcome)}`}</td><td>{when(r.createdAt)}</td></tr>)}</Table>
          <h2>History</h2>
          <Table head={['When', 'What', 'Person', 'By', 'Details']} empty="Nothing yet.">{f.log.map((l: any) => <tr key={l.id}><td>{when(l.at)}</td><td>{LOG[l.action] ?? words(l.action)}</td><td>{l.userName ?? '—'}</td><td>{l.adminName ? `${l.adminName} (staff)` : l.actorName ?? 'System'}</td><td dir="auto">{Object.entries(l.detail).map(([k, v]) => `${FIELD[k] ?? words(k)}: ${k === 'logoUrl' ? (v ? 'changed' : 'removed') : v}`).join(' · ') || '—'}</td></tr>)}</Table>

          {act && <Modal title={act.title} onClose={() => setAct(null)}><ActionForm submit={act.submit} danger={act.danger} onCancel={() => setAct(null)} onSubmit={async (d) => { await act.send(d.get('reason') as string); finish(`Done: ${act.title}.`); }}>{act.note && <p className="muted">{act.note}</p>}<Reason /></ActionForm></Modal>}
          {editing && <Modal title="Edit family" onClose={() => setEditing(false)}><ActionForm submit="Save" onCancel={() => setEditing(false)} onSubmit={async (d) => {
            const now = { name: d.get('name'), tag: (d.get('tag') as string).toUpperCase(), notice: (d.get('notice') as string).replace(/\r\n/g, '\n'), joinMode: d.get('joinMode') };
            // Only what was changed is sent, so the record says exactly that.
            const change = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== f[k]));
            if (!Object.keys(change).length) throw new Error('Nothing was changed.');
            await api('PUT', url, { ...change, reason: d.get('reason') as string });
            finish('Family saved.');
          }}>
            <label>Name<input name="name" dir="auto" required minLength={3} maxLength={30} defaultValue={f.name} /></label><label>Tag<input name="tag" required pattern="[A-Za-z0-9]{2,5}" title="2 to 5 letters and digits" defaultValue={f.tag} /></label>
            <label>Notice<textarea name="notice" dir="auto" rows={3} maxLength={500} defaultValue={f.notice} /></label>
            <label>Who may join<select name="joinMode" defaultValue={f.joinMode}><option value="open">Anyone</option><option value="request">People the owner or an elder accepts</option><option value="invite">Invited people only</option></select></label><Reason /></ActionForm></Modal>}
        </>
      );
    }}</Loaded>
  );
}
