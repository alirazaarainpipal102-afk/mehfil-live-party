'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { Assignee, Images, Transaction } from '../../../../lib/cases';
import { when, words } from '../../../../lib/format';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../../lib/ui';

const NEXT = [['waiting_for_user', 'Wait for the user'], ['in_progress', 'Keep working on it'], ['resolved', 'Mark as resolved']];

export default function Ticket() {
  const { id } = useParams<{ id: string }>(), can = useCan(), state = useLoad(`/support/tickets/${id}`), path = `/support/tickets/${id}`;
  const [internal, setInternal] = useState(false), [escalating, setEscalating] = useState(false), [error, setError] = useState('');
  // A new id after each sent message; a retry of the same message keeps the old one.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const change = async (status: string) => { setError(''); try { await api('PUT', `${path}/status`, { status }); void state.reload(); } catch (e) { setError((e as Error).message); } };
  return (
    <Loaded state={state}>{(t) => (
      <>
        <p><Link href="/support">← Support tickets</Link></p>
        <div className="top"><div><h1>#{t.number} {t.subject}</h1><span className="muted">{words(t.category)} · opened {when(t.createdAt)}</span></div>
          <div className="row"><select aria-label="Ticket status" value={t.status} onChange={(e) => change(e.target.value)}>{['open', 'in_progress', 'waiting_for_user', 'resolved', 'closed'].map((s) => <option key={s} value={s}>{words(s)}</option>)}</select>
            <button onClick={() => setEscalating(true)}>{t.escalated ? 'Return to support' : 'Escalate to finance'}</button></div></div>
        {error && <p className="notice bad" role="alert">{error}</p>}
        {t.escalated && <p className="notice">Escalated: the finance team can see and answer this ticket.</p>}
        <div className="two gap">
          <div className="card"><h2>User</h2><dl><dt>Name</dt><dd>{can('users.read') ? <Link href={`/users/${t.userId}`}>{t.userName}</Link> : t.userName}</dd><dt>ID</dt><dd>{t.userPublicId}</dd><dt>Status</dt><dd><Status value={t.userStatus} /></dd><dt>App language</dt><dd>{t.userLanguage === 'ur' ? 'Urdu' : 'English'}</dd><dt>Tickets so far</dt><dd>{t.userTickets}</dd>
            <dt>Assigned to</dt><dd>{can('support.manage') ? <Assignee base="/support" path={`${path}/assignee`} current={{ id: t.assignedToId, name: t.assignedTo }} onDone={state.reload} /> : t.assignedTo ?? 'Nobody'}</dd></dl></div>
          <Transaction value={t.transaction} />
        </div>
        <h2>Conversation</h2>
        <div className="talk">{t.messages.map((m: any) => (
          <article key={m.id} className={m.internal ? 'internal' : m.adminName ? 'staff' : undefined}><header>{m.adminName ?? t.userName}{m.internal && ' · internal note'}<span className="muted"> · {when(m.createdAt)}</span></header><p dir="auto">{m.body}</p><Images ids={m.attachmentIds} /></article>
        ))}</div>
        {t.status === 'closed' ? <p className="notice">This ticket is closed. Change the status to write again.</p> : (
          <div className="card" key={requestId}>
            <div className="row gap-s" role="group" aria-label="Kind of message"><button aria-pressed={!internal} onClick={() => setInternal(false)}>Reply to the user</button><button aria-pressed={internal} onClick={() => setInternal(true)}>Internal note</button></div>
            <ActionForm submit={internal ? 'Save note' : 'Send reply'} onSubmit={async (f) => {
              await api('POST', `${path}/messages`, { message: f.get('message') as string, internal, ...(!internal && { status: f.get('status') as string }), requestId });
              setRequestId(crypto.randomUUID()); void state.reload();
            }}>
              <label>{internal ? 'Note, seen by staff only' : 'Reply'}<textarea name="message" dir="auto" required maxLength={4000} rows={4} /></label>
              {!internal && <label>After sending<select name="status">{NEXT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
            </ActionForm>
          </div>
        )}
        <h2>History</h2>
        <Table head={['When', 'Action', 'Details', 'By']} empty="No changes so far.">{t.history.map((h: any) => <tr key={h.id}><td>{when(h.at)}</td><td>{words(h.action.replace('support.', ''))}</td><td>{h.reason ?? (h.action === 'support.assign' ? h.detail.name ?? 'Nobody' : h.detail.to ? `${words(h.detail.from)} to ${words(h.detail.to).toLowerCase()}` : '—')}</td><td>{h.adminName}</td></tr>)}</Table>
        {escalating && <Modal title={t.escalated ? 'Return to support' : 'Escalate to finance'} onClose={() => setEscalating(false)}>
          <ActionForm submit={t.escalated ? 'Return' : 'Escalate'} onCancel={() => setEscalating(false)} onSubmit={async (f) => { await api('PUT', `${path}/escalation`, { escalated: !t.escalated, reason: f.get('reason') as string }); setEscalating(false); void state.reload(); }}>
            <p className="muted">{t.escalated ? 'Finance staff will no longer see this ticket.' : 'Finance staff will see this ticket and can answer it.'} The user does not see the reason.</p>
            <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={3} /></label></ActionForm></Modal>}
      </>
    )}</Loaded>
  );
}
