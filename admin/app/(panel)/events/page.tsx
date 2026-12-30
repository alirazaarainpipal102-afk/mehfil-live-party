'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BOARDS } from '../../../lib/boards';
import { Art } from '../../../lib/content';
import { num, when, words } from '../../../lib/format';
import { Loaded, Status, Table, useLoad } from '../../../lib/ui';
import { EventForm, KINDS } from './form';

const STATES = ['draft', 'upcoming', 'running', 'finishing', 'ended', 'cancelled'];

export default function Events() {
  const router = useRouter(), [status, setStatus] = useState(''), [page, setPage] = useState(1), [open, setOpen] = useState(false);
  const state = useLoad(`/events?${new URLSearchParams({ page: String(page), ...(status && { state: status }) })}`);
  return (
    <>
      <div className="top"><h1>Events</h1><button className="primary" onClick={() => setOpen(true)}>New event</button></div>
      <div className="row tabs"><select aria-label="State" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Any state</option>{STATES.map((s) => <option key={s} value={s}>{words(s)}</option>)}</select><button onClick={() => void state.reload()}>Refresh</button></div>
      <Loaded state={state}>{(d) => (
        <>
          <Table head={['', 'Event', 'Who competes', 'Starts', 'Ends', 'Repeats', 'Rewards', 'State']} empty={status ? 'No event matches.' : 'No events yet.'}>
            {d.events.map((e: any) => <tr key={e.id}><td><Art url={e.bannerUrl} name="" wide /></td><td><Link href={`/events/${e.id}`}>{e.title}</Link><br /><span className="muted">{KINDS[e.kind]}</span></td><td>{e.board ? BOARDS[e.board] : '—'}</td><td>{when(e.startsAt)}</td><td>{when(e.endsAt)}</td><td>{e.repeats ? 'Yes' : 'No'}</td><td className="n">{num(e.rewardCount)}</td><td><Status value={e.state} /></td></tr>)}
          </Table>
          <div className="top"><span className="muted">{num(d.total)} {d.total === 1 ? 'event' : 'events'}</span>
            {d.total > 25 && <div className="row"><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.ceil(d.total / 25)}</span><button disabled={page * 25 >= d.total} onClick={() => setPage(page + 1)}>Next</button></div>}</div>
        </>
      )}</Loaded>
      {open && <EventForm item={null} onClose={() => setOpen(false)} onDone={(id) => router.push(`/events/${id}`)} />}
    </>
  );
}
