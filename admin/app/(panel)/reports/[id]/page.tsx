'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { Assignee, Images, Transaction } from '../../../../lib/cases';
import { when, words } from '../../../../lib/format';
import { GAMES, MODES } from '../../../../lib/games';
import { ModerationModal, MODERATION, type Moderation } from '../../../../lib/moderation';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../../lib/ui';

const OUTCOMES = [['action_taken', 'Action taken'], ['no_violation', 'No rule was broken'], ['resolved', 'Dispute resolved'], ['duplicate', 'Duplicate']];
const FIELDS: [string, string][] = [['title', 'Title'], ['name', 'Name'], ['displayName', 'Name'], ['username', 'Username'], ['tag', 'Tag'], ['category', 'Category'], ['announcement', 'Announcement'], ['notice', 'Notice'], ['bio', 'About'], ['publicId', 'ID']];
/** Links in evidence come from users: shown as text, never opened by the panel. */
const Snapshot = ({ title, value }: { title: string; value: any }) => (
  <div className="card"><h2>{title}, as it was when reported</h2><dl>{FIELDS.filter(([k]) => value[k]).map(([k, l]) => <div key={k} style={{ display: 'contents' }}><dt>{l}</dt><dd dir="auto">{value[k]}</dd></div>)}
    {['photoUrl', 'coverUrl', 'backgroundUrl', 'logoUrl'].filter((k) => value[k]).map((k) => <div key={k} style={{ display: 'contents' }}><dt>Picture</dt><dd><code>{value[k]}</code></dd></div>)}</dl></div>
);

export default function Report() {
  const { id } = useParams<{ id: string }>(), can = useCan(), path = `/reports/${id}`, state = useLoad(path);
  const [action, setAction] = useState<Moderation | null>(null), [form, setForm] = useState<'close' | 'reopen' | 'note' | 'remove' | null>(null), [done, setDone] = useState('');
  const finish = (m: string) => { setAction(null); setForm(null); setDone(m); void state.reload(); };
  return (
    <Loaded state={state}>{(r) => {
      const open = r.status !== 'closed', t = r.target, now = Date.now();
      const blocked = t && (t.status !== 'active' || [t.messagingBlockedUntil, t.roomsBlockedUntil].some((x) => x && Date.parse(x) > now));
      const actions: Moderation[] = open && t && t.status !== 'deleted' && can('users.moderate') ? ['warning', 'restrict_messaging', 'restrict_rooms', 'suspend', 'ban', ...(blocked ? ['lift'] as Moderation[] : [])] : [];
      return (
        <>
          <p><Link href="/reports">← Reports</Link></p>
          <div className="top"><div><h1>Case #{r.number}: {words(r.kind)}</h1><span className="muted">Reported {when(r.createdAt)}</span> <Status value={r.status} />{r.outcome && <span className="muted"> {words(r.outcome)}</span>}</div>
            <div className="row">{open ? <><button onClick={() => { setDone(''); setForm('note'); }}>Add note</button><button className="primary" onClick={() => { setDone(''); setForm('close'); }}>Close case</button></> : <button onClick={() => { setDone(''); setForm('reopen'); }}>Reopen</button>}</div></div>
          {done && <p className="notice good" role="status">{done}</p>}
          <div className="two gap">
            <div className="card"><h2>Report</h2><p dir="auto">{r.details || <span className="muted">No details were given.</span>}</p><Images ids={r.attachmentIds} />
              <dl><dt>Reported by</dt><dd>{can('users.read') ? <Link href={`/users/${r.reporterId}`}>{r.reporterName}</Link> : r.reporterName} (ID {r.reporterPublicId})</dd><dt>Reports sent so far</dt><dd>{r.reporterReports}</dd>
                <dt>Assigned to</dt><dd><Assignee base="/reports" path={`${path}/assignee`} disabled={!open} current={{ id: r.assignedToId, name: r.assignedTo }} onDone={state.reload} /></dd></dl></div>
            {t && <div className="card"><h2>{r.kind === 'room' || r.kind === 'family' ? 'Owner' : 'Reported person'}</h2><dl><dt>Name</dt><dd>{can('users.read') ? <Link href={`/users/${t.id}`}>{t.displayName}</Link> : t.displayName}</dd><dt>ID</dt><dd>{t.publicId}</dd><dt>Status</dt><dd><Status value={t.status} />{t.status !== 'active' && t.statusUntil && ` until ${when(t.statusUntil)}`}</dd><dt>Joined</dt><dd>{when(t.createdAt)}</dd></dl>
              {actions.length > 0 && <div className="row actions-start">{actions.map((a) => <button key={a} className={a === 'ban' ? 'danger' : undefined} onClick={() => { setDone(''); setAction(a); }}>{MODERATION[a]}</button>)}</div>}
              {open && !can('users.moderate') && <p className="muted">Your role can review this case but not restrict people.</p>}</div>}
            <Transaction value={r.transaction} />
            {r.evidence.room && <Snapshot title="Room" value={r.evidence.room} />}
            {r.evidence.family && <Snapshot title="Family" value={r.evidence.family} />}{r.familyId && can('families.manage') && <p><Link href={`/families/${r.familyId}`}>Open the family</Link></p>}
            {r.evidence.game && <div className="card"><h2>Match</h2><p>{GAMES[r.evidence.game.game]}: {MODES[r.evidence.game.mode]}, {when(r.evidence.game.createdAt)}</p>{can('games.manage') ? <Link href={`/games/matches/${r.evidence.game.id}`}>Open the match and its moves</Link> : <p className="muted">Your role cannot open the moves of a match.</p>}</div>}
            {r.evidence.moment && <div className="card"><h2>{r.evidence.moment.what === 'comment' ? 'Comment' : 'Moment'}, as it was when reported</h2><p dir="auto">{r.evidence.moment.body}</p>{r.evidence.moment.pictureUrl && <img src={`/api${r.evidence.moment.pictureUrl}`} alt="Reported picture" style={{ maxWidth: '100%', maxHeight: 320 }} />}
              {open && <div className="row actions-start"><button className="danger" onClick={() => { setDone(''); setForm('remove'); }}>Remove it</button></div>}</div>}
            {r.evidence.user && <Snapshot title="Profile" value={r.evidence.user} />}
          </div>
          {r.evidence.messages && <><h2>Messages, as they were when reported</h2><div className="talk">{r.evidence.messages.map((m: any) => (
            <article key={m.id} className={m.reported ? 'reported' : undefined}><header>{m.senderName} (ID {m.senderPublicId}){m.reported && ' · reported message'}<span className="muted"> · {when(m.createdAt)}</span></header><p dir="auto">{m.body || <span className="muted">{words(m.kind)}</span>}</p>{m.mediaUrl && <code>{m.mediaUrl}</code>}{m.pictureId && (m.kind === 'voice' ? <audio controls src={`/api/v1/admin/attachments/${m.pictureId}`} /> : <Images ids={[m.pictureId]} />)}</article>))}</div></>}
          <h2>Case history</h2>
          <Table head={['When', 'Action', 'Details', 'Until', 'By']} empty="Nobody has worked on this case yet.">{r.history.map((m: any) => <tr key={m.id}><td>{when(m.at)}</td><td>{words(m.action)}</td><td dir="auto">{m.reason}</td><td>{when(m.until)}</td><td>{m.adminName}</td></tr>)}</Table>
          {t && <><h2>Earlier actions against this person</h2>
            <Table head={['When', 'Action', 'Reason', 'Until', 'By']} empty="None.">{r.pastActions.map((m: any) => <tr key={m.id}><td>{when(m.at)}</td><td>{words(m.action)}</td><td dir="auto">{m.reason}</td><td>{when(m.until)}</td><td>{m.adminName}</td></tr>)}</Table>
            <h2>Other reports about this person</h2>
            <Table head={['Case', 'Status', 'Reported']} empty="None.">{r.otherReports.map((o: any) => <tr key={o.id}><td><Link href={`/reports/${o.id}`}>#{o.number} {words(o.kind)}</Link></td><td><Status value={o.status} />{o.outcome && ` ${words(o.outcome)}`}</td><td>{when(o.createdAt)}</td></tr>)}</Table></>}
          {action && <ModerationModal action={action} name={t.displayName} path={`${path}/action`} onClose={() => setAction(null)} onDone={finish} />}
          {form === 'note' && <Modal title="Add note" onClose={() => setForm(null)}><ActionForm submit="Save note" onCancel={() => setForm(null)} onSubmit={async (f) => { await api('POST', `${path}/notes`, { note: f.get('note') as string }); finish('Note saved.'); }}>
            <label>Note, seen by staff only<textarea name="note" dir="auto" required minLength={3} maxLength={2000} rows={4} /></label></ActionForm></Modal>}
          {form === 'remove' && <Modal title="Remove from the app" onClose={() => setForm(null)}><ActionForm submit="Remove" onCancel={() => setForm(null)} onSubmit={async (f) => { await api('POST', `/${r.evidence.moment.what === 'comment' ? 'moment-comments' : 'moments'}/${r.evidence.moment.id}/remove`, { reason: f.get('reason') as string }); finish('Removed from the app.'); }}>
            <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label></ActionForm></Modal>}
          {form === 'close' && <Modal title="Close case" onClose={() => setForm(null)}><ActionForm submit="Close case" onCancel={() => setForm(null)} onSubmit={async (f) => { await api('POST', `${path}/close`, { outcome: f.get('outcome') as string, reason: f.get('reason') as string, messageToReporter: f.get('message') as string }); finish('Case closed.'); }}>
            <label>Outcome<select name="outcome">{OUTCOMES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label>Reason, seen by staff only<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>
            <label>Message to the person who reported (optional)<textarea name="message" dir="auto" maxLength={500} rows={2} placeholder="Leave empty to send the standard thank-you message" /></label></ActionForm></Modal>}
          {form === 'reopen' && <Modal title="Reopen case" onClose={() => setForm(null)}><ActionForm submit="Reopen" onCancel={() => setForm(null)} onSubmit={async (f) => { await api('POST', `${path}/reopen`, { reason: f.get('reason') as string }); finish('Case reopened.'); }}>
            <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label></ActionForm></Modal>}
        </>
      );
    }}</Loaded>
  );
}
