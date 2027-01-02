'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { BOARDS, BoardTable, ofGames, ofPoints } from '../../../../lib/boards';
import { Art } from '../../../../lib/content';
import { num, when, words } from '../../../../lib/format';
import { GAMES } from '../../../../lib/games';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../../lib/ui';
import { Reason } from '../../rooms/fields';
import { EventForm, ITEM, KINDS } from '../form';

const lasts = (days: number | null) => (days ? `${num(days)} ${days === 1 ? 'day' : 'days'}` : 'Permanent');

export default function EventPage() {
  const { id } = useParams<{ id: string }>(), can = useCan(), url = `/events/${id}`, state = useLoad(url);
  const [open, setOpen] = useState<'edit' | 'publish' | 'cancel' | null>(null), [award, setAward] = useState<any>(null), [done, setDone] = useState('');
  const show = (what: typeof open) => { setDone(''); setOpen(what); };
  const finish = (m: string) => { setOpen(null); setAward(null); setDone(m); void state.reload(); };
  return (
    <Loaded state={state}>{(e) => {
      const over = e.state === 'ended' || e.state === 'cancelled', games = ofGames(e.board), counts = games ? (e.rules.games ?? []).map((g: string) => GAMES[g]).join(', ') || 'Every game' : e.rules.categories.map(words).join(', ') || 'Every gift';
      return (
        <>
          <p><Link href="/events">← Events</Link></p>
          <div className="top"><div><h1>{e.title}</h1><span className="muted">{KINDS[e.kind]}</span></div>
            <div className="row"><button onClick={() => void state.reload()}>Refresh</button>{!over && <><button onClick={() => show('edit')}>Edit</button>{e.state === 'draft' && <button className="primary" onClick={() => show('publish')}>Publish</button>}<button className="danger" onClick={() => show('cancel')}>Cancel event</button></>}</div></div>
          {done && <p className="notice good" role="status">{done}</p>}
          <div className="two gap">
            <div className="card"><h2>Event</h2><dl><dt>State</dt><dd><Status value={e.state} />{e.statusReason && <><br /><span className="muted">{e.statusReason}</span></>}</dd><dt>Starts</dt><dd>{when(e.startsAt)}</dd><dt>Ends</dt><dd>{when(e.endsAt)}</dd>
              <dt>Repeats</dt><dd>{e.repeats ? 'Yes' : 'No'}{e.previousId && <> · <Link href={`/events/${e.previousId}`}>previous</Link></>}{e.nextId && <> · <Link href={`/events/${e.nextId}`}>next</Link></>}</dd>
              <dt>Made by</dt><dd>{e.createdBy ?? '—'}</dd><dt>Urdu title</dt><dd dir="auto">{e.titleUr || '—'}</dd><dt>Description</dt><dd dir="auto" style={{ whiteSpace: 'pre-line' }}>{e.description || '—'}</dd>{e.descriptionUr && <><dt>In Urdu</dt><dd dir="auto" style={{ whiteSpace: 'pre-line' }}>{e.descriptionUr}</dd></>}</dl></div>
            <div className="card"><h2>Competition</h2>{e.bannerUrl && <Art url={e.bannerUrl} name="Banner" wide />}<dl><dt>Who competes</dt><dd>{e.board ? BOARDS[e.board] : 'Nobody, only an announcement'}</dd>{e.board && <><dt>{games ? 'Games' : 'Gifts'} that count</dt><dd>{counts}</dd>
              {e.rules.minAccountDays > 0 && <><dt>Account age</dt><dd>At least {lasts(e.rules.minAccountDays)}</dd></>}<dt>Needed for a reward</dt><dd>{e.rules.minScore ? `${num(e.rules.minScore)} ${ofPoints(e.board) ? 'points' : 'coins of gifts'}` : games ? 'Any points' : 'Any gift'}</dd></>}</dl></div>
          </div>
          {e.board && <>
            <h2>Rewards</h2>
            <Table head={['Places', 'Reward', 'Lasts']} empty="No rewards were set.">{e.rewards.map((r: any, i: number) => <tr key={i}><td>{r.from === r.to ? r.from : `${r.from} to ${r.to}`}</td><td>{ITEM[r.kind]}: {r.name}</td><td>{lasts(r.days)}</td></tr>)}</Table>
            <h2>{e.state === 'ended' ? 'Final results' : 'Places now'}</h2>
            <BoardTable board={e.board} items={e.items} empty={['draft', 'upcoming'].includes(e.state) ? 'Counting begins at the start.' : games ? 'No game counts yet.' : 'No gifts count yet.'} />
          </>}
          {e.awards.length > 0 && <><h2>Given rewards</h2>
            <Table head={['Place', 'Person', 'ID', 'Reward', 'Given', '']} empty="">{e.awards.map((w: any) => <tr key={w.id}><td className="n">{w.place}</td><td>{can('users.read') ? <Link href={`/users/${w.userId}`}>{w.displayName}</Link> : w.displayName}</td><td>{w.publicId}</td><td>{w.item}</td><td>{when(w.createdAt)}</td>
              <td>{w.revokedAt ? <>Taken back {when(w.revokedAt)}<br /><span className="muted">{w.revokeReason}</span></> : <button onClick={() => { setDone(''); setAward(w); }}>Take back</button>}</td></tr>)}</Table></>}

          {open === 'edit' && <EventForm item={e} onClose={() => setOpen(null)} onDone={() => finish('Event saved.')} />}
          {open === 'publish' && <Modal title={`Publish: ${e.title}`} onClose={() => setOpen(null)}><ActionForm submit="Publish event" onCancel={() => setOpen(null)} onSubmit={async () => { await api('POST', `${url}/publish`, {}); finish('Published. People can see it in the app.'); }}>
            <p>Everybody will see this event from now on. Once it starts, its dates, rules and rewards are fixed. When it ends, the winners receive their rewards by themselves.</p>{e.board && !e.rewards.length && <p className="notice">No rewards are set.</p>}</ActionForm></Modal>}
          {open === 'cancel' && <Modal title={`Cancel: ${e.title}`} onClose={() => setOpen(null)}><ActionForm submit="Cancel for good" danger onCancel={() => setOpen(null)} onSubmit={async (f) => { await api('POST', `${url}/cancel`, { reason: f.get('reason') as string }); finish('Event cancelled.'); }}>
            <p className="muted">It disappears from the app, nobody receives a reward, and it does not start again. This cannot be undone.</p><Reason /></ActionForm></Modal>}
          {award && <Modal title={`Take back: ${award.item}`} onClose={() => setAward(null)}><ActionForm submit="Take back" danger onCancel={() => setAward(null)} onSubmit={async (f) => { await api('POST', `${url}/awards/${award.id}/revoke`, { reason: f.get('reason') as string }); finish('The reward was taken back.'); }}>
            <p className="muted">The item leaves the bag of {award.displayName}. The places stay as they are.</p><Reason /></ActionForm></Modal>}
        </>
      );
    }}</Loaded>
  );
}
