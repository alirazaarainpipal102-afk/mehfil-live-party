'use client';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { Pager } from '../../../lib/cases';
import { num, when, words } from '../../../lib/format';
import { ActionForm, Loaded, Modal, Status, Table, useLoad } from '../../../lib/ui';

const KINDS = [['announcement', 'Global announcement'], ['individual', 'Individual message'], ['promotion', 'Promotion'], ['recharge', 'Recharge'], ['event', 'Event'], ['maintenance', 'Maintenance'], ['system', 'System']];
const GROUPS = [['', 'Everybody'], ['vip', 'VIP members'], ['svip', 'SVIP members'], ['hosts', 'Hosts'], ['agency_owners', 'Agency owners'], ['sellers', 'Coin sellers'], ['family_members', 'Family members'], ['verified', 'Verified accounts']];
const TIMES = [['', 'Any time'], ['joinedWithinDays:7', 'Joined in the last 7 days'], ['joinedWithinDays:30', 'Joined in the last 30 days'], ['activeWithinDays:1', 'Active in the last day'], ['activeWithinDays:7', 'Active in the last 7 days'], ['activeWithinDays:30', 'Active in the last 30 days'], ['inactiveForDays:7', 'Away for 7 days or more'], ['inactiveForDays:30', 'Away for 30 days or more']];

function audienceOf(f: FormData) {
  const get = (k: string) => String(f.get(k) ?? '').trim();
  if (get('to') === 'people') {
    const ids = get('ids').split(/[\s,]+/).filter(Boolean);
    if (!ids.length || ids.some((i) => !/^\d{1,15}$/.test(i))) throw new Error('Enter user ID numbers, separated by commas.');
    return { publicIds: [...new Set(ids.map(Number))] };
  }
  const [time, days] = get('time').split(':');
  return { ...(get('group') && { group: get('group') }), ...(get('language') && { language: get('language') }), ...(get('country') && { country: get('country').toUpperCase() }), ...(time && { [time]: Number(days) }) };
}
const describe = (a: any) => {
  if (a.publicIds) return `${num(a.publicIds.length)} chosen ${a.publicIds.length === 1 ? 'person' : 'people'}`;
  const time = TIMES.find(([k]) => k && a[k.split(':')[0]] === Number(k.split(':')[1]))?.[1];
  return [GROUPS.find(([k]) => k === (a.group ?? ''))![1], a.language && (a.language === 'ur' ? 'app in Urdu' : 'app in English'), a.country, time?.toLowerCase()].filter(Boolean).join(', ');
};

function Compose({ onClose, onDone }: { onClose: () => void; onDone: (m: string) => void }) {
  const [requestId] = useState(() => crypto.randomUUID()), [kind, setKind] = useState('announcement'), [to, setTo] = useState('group'), [later, setLater] = useState(false);
  // The first press shows who will get it; the second one sends exactly that.
  const [ready, setReady] = useState<{ body: any; people: number; withPush: number } | null>(null);
  if (ready) return (
    <Modal title="Check before sending" onClose={onClose}>
      <ActionForm submit={ready.body.scheduledAt ? 'Schedule' : 'Send now'} onCancel={() => setReady(null)} onSubmit={async () => { await api('POST', '/notifications', ready.body); onDone(ready.body.scheduledAt ? `Scheduled for ${when(ready.body.scheduledAt)}.` : 'Sending has started.'); }}>
        <div className="card"><strong>{ready.body.title}</strong><br />{ready.body.body}{ready.body.titleUr && <div dir="rtl" lang="ur"><strong>{ready.body.titleUr}</strong><br />{ready.body.bodyUr}</div>}</div>
        <dl><dt>To</dt><dd>{describe(ready.body.audience)}</dd><dt>People now</dt><dd>{num(ready.people)}</dd><dt>With push on</dt><dd>{num(ready.withPush)}</dd><dt>When</dt><dd>{ready.body.scheduledAt ? `${when(ready.body.scheduledAt)} (Pakistan time)` : 'Now'}</dd></dl>
        {!ready.people && <p className="notice bad">Nobody matches this audience right now.</p>}
        <p className="muted">A message cannot be taken back from people who already have it.</p>
      </ActionForm>
    </Modal>
  );
  return (
    <Modal title="New notification" onClose={onClose}>
      <ActionForm submit="Continue" onCancel={onClose} onSubmit={async (f) => {
        const get = (k: string) => String(f.get(k) ?? '').trim(), audience = audienceOf(f);
        if (!!get('titleUr') !== !!get('bodyUr')) throw new Error('Fill in both Urdu fields, or neither.');
        const at = later ? new Date(`${get('at')}:00+05:00`) : null;
        if (at && at <= new Date()) throw new Error('Choose a time in the future.');
        const p = await api('POST', '/notifications/preview', { audience });
        if (p.unknownIds.length) throw new Error(`No user has this ID: ${p.unknownIds.join(', ')}.`);
        setReady({ ...p, body: { kind, title: get('title'), body: get('body'), titleUr: get('titleUr'), bodyUr: get('bodyUr'), audience, ...(at && { scheduledAt: at.toISOString() }), requestId } });
      }}>
        <label>Type<select value={kind} onChange={(e) => { setKind(e.target.value); if (e.target.value === 'individual') setTo('people'); }}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label>Title<input name="title" required minLength={3} maxLength={100} /></label>
        <label>Message<textarea name="body" required minLength={3} maxLength={1000} rows={3} /></label>
        <label>Title in Urdu (optional)<input name="titleUr" dir="rtl" lang="ur" maxLength={100} /></label>
        <label>Message in Urdu (optional)<textarea name="bodyUr" dir="rtl" lang="ur" maxLength={1000} rows={3} /></label>
        <label>Send to<select name="to" value={to} onChange={(e) => setTo(e.target.value)}>{kind !== 'individual' && <option value="group">A group</option>}<option value="people">Chosen people</option></select></label>
        {to === 'people' ? <label>User IDs<textarea name="ids" required rows={2} placeholder="10000001, 10000002" /></label> : <>
          <label>Group<select name="group">{GROUPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Activity<select name="time">{TIMES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>App language<select name="language"><option value="">Any language</option><option value="en">English</option><option value="ur">Urdu</option></select></label>
          <label>Country code (optional)<input name="country" pattern="[A-Za-z]{2}" maxLength={2} placeholder="PK" title="Two letters, such as PK" /></label></>}
        <label className="inline"><input type="checkbox" checked={later} onChange={(e) => setLater(e.target.checked)} />Send later</label>
        {later && <label>Date and time (Pakistan)<input name="at" type="datetime-local" required /></label>}
      </ActionForm>
    </Modal>
  );
}

export default function Notifications() {
  const [page, setPage] = useState(1), state = useLoad(`/notifications?page=${page}`), [writing, setWriting] = useState(false), [cancel, setCancel] = useState<any>(null), [done, setDone] = useState('');
  const finish = (m: string) => { setWriting(false); setCancel(null); setDone(m); void state.reload(); };
  return (
    <>
      <div className="top"><h1>Notifications</h1><div className="row"><button onClick={() => state.reload()}>Refresh</button><button className="primary" onClick={() => { setDone(''); setWriting(true); }}>New notification</button></div></div>
      {done && <p className="notice good" role="status">{done}</p>}
      <Loaded state={state}>{(d) => (
        <>
          {!d.pushEnabled && <p className="notice">Phone push is not set up yet. People see messages inside the app only.</p>}
          <Table head={['Message', 'To', 'Status', 'When', 'Delivered', 'Read', 'By', '']} empty="Nothing has been sent yet.">
            {d.campaigns.map((c: any) => <tr key={c.id}><td><strong>{c.title}</strong><br /><span className="muted">{words(c.kind)}</span><br />{c.body}</td><td>{describe(c.audience)}</td><td><Status value={c.status} /></td><td>{when(c.finishedAt ?? c.scheduledAt)}</td><td className="n">{num(c.recipients)}</td><td className="n">{num(c.readBy)}</td><td>{c.createdBy}</td><td>{['scheduled', 'sending'].includes(c.status) && <button onClick={() => { setDone(''); setCancel(c); }}>Cancel</button>}</td></tr>)}
          </Table>
          <Pager page={page} total={d.total} one="notification" many="notifications" set={setPage} />
        </>
      )}</Loaded>
      {writing && <Compose onClose={() => setWriting(false)} onDone={finish} />}
      {cancel && <Modal title={`Cancel: ${cancel.title}`} onClose={() => setCancel(null)}><ActionForm submit="Cancel notification" danger onCancel={() => setCancel(null)} onSubmit={async (f) => { await api('POST', `/notifications/${cancel.id}/cancel`, { reason: f.get('reason') as string }); finish('Cancelled.'); }}><label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label></ActionForm></Modal>}
    </>
  );
}
