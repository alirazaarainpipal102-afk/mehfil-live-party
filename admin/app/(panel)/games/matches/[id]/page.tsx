'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '../../../../../lib/api';
import { num, when } from '../../../../../lib/format';
import { GAMES, LANGUAGES, MODES } from '../../../../../lib/games';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../../../lib/ui';
import { Reason } from '../../../rooms/fields';

/** A move in words. Every part that the server stored stays visible. */
function told({ t, ...rest }: Record<string, unknown>) {
  const name: Record<string, string> = { roll: 'Rolled the dice', draw: 'Took one from the stock', pass: 'Passed', done: 'Finished the task', token: 'Moved a token', play: 'Played', choose: 'Chose', answer: 'Answered', left: 'Left the game', removed: 'Was removed', see: 'Looked at the cards', chaal: 'Put play points in', pack: 'Packed', show: 'Asked for a show', side: 'Asked for a side show', accept: 'Accepted the side show', decline: 'Declined the side show' };
  const more = Object.entries(rest).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(', ');
  return `${name[String(t)] ?? String(t)}${more && ` (${more})`}`;
}
const seconds = (from: string | null, to: string) => (from ? `${((Date.parse(to) - Date.parse(from)) / 1000).toFixed(1)} s` : '—');

export default function Match() {
  const { id } = useParams<{ id: string }>(), can = useCan(), url = `/games/matches/${id}`, state = useLoad(url), [open, setOpen] = useState<'void' | 'stop' | null>(null), [done, setDone] = useState('');
  const act = async (what: 'void' | 'stop', f: FormData, m: string) => { await api('POST', `${url}/${what}`, { reason: f.get('reason') as string }); setOpen(null); setDone(m); void state.reload(); };
  return (
    <Loaded state={state}>{(m) => {
      const name = (uid: string) => m.players.find((p: any) => p.id === uid)?.name ?? '—';
      return (
        <>
          <p><Link href="/games/matches">← Matches</Link></p>
          <div className="top"><div><h1>{GAMES[m.game]}: {MODES[m.mode]}</h1><span className="muted">{when(m.createdAt)}</span> <Status value={m.voidedAt ? 'voided' : m.status} /></div>
            <div className="row"><button onClick={() => void state.reload()}>Refresh</button>
              {['waiting', 'playing'].includes(m.status) && <button className="danger" onClick={() => { setDone(''); setOpen('stop'); }}>Stop match</button>}
              {m.status === 'finished' && !m.voidedAt && <button className="danger" onClick={() => { setDone(''); setOpen('void'); }}>Void result</button>}</div></div>
          {done && <p className="notice good" role="status">{done}</p>}
          {m.voidedAt && <p className="notice">Voided {when(m.voidedAt)} by {m.voidedBy ?? 'an administrator'}: <span dir="auto">{m.voidReason}</span></p>}
          <div className="card gap"><dl><dt>Started</dt><dd>{when(m.startedAt)}</dd><dt>Finished</dt><dd>{when(m.finishedAt)}</dd>{m.questions.length > 0 && <><dt>Language</dt><dd>{LANGUAGES[m.language]}</dd></>}
            <dt>Room</dt><dd dir="auto">{m.roomId ? (can('rooms.read') ? <Link href={`/rooms/${m.roomId}`}>{m.room}</Link> : m.room) : 'Not in a room'}</dd>
            <dt>Reports</dt><dd>{m.reports.length ? m.reports.map((r: any) => <span key={r.id}>{can('reports.review') ? <Link href={`/reports/${r.id}`}>#{r.number}</Link> : `#${r.number}`} <Status value={r.status} /> </span>) : 'None'}</dd></dl></div>
          <h2>Players</h2>
          <Table head={['Place', 'Name', 'ID', 'Score', 'Points', 'Own moves', 'Played by the server', 'Left']} empty="Nobody is at the table.">
            {m.players.map((p: any) => <tr key={p.id}><td className="n">{p.place ?? '—'}</td><td dir="auto">{can('users.read') ? <Link href={`/users/${p.id}`}>{p.name}</Link> : p.name}</td><td>{p.publicId}</td><td className="n">{num(p.score ?? 0)}</td><td className="n">{num(p.points ?? 0)}</td><td className="n">{num(p.moves)}</td><td className="n">{num(p.automatic)}</td><td>{when(p.leftAt)}</td></tr>)}
          </Table>
          {m.questions.length > 0 && <><h2>Questions</h2><Table head={['No.', 'Question', 'Right answer']} empty="">{m.questions.map((q: any, i: number) => <tr key={i}><td className="n">{i + 1}</td><td dir="auto">{q.text}</td><td dir="auto">{q.answer}</td></tr>)}</Table></>}
          <h2>Moves</h2>
          <Table head={['No.', 'Player', 'Move', 'By', 'Time since the move before']} empty="No move was made.">
            {m.moves.map((v: any, i: number) => <tr key={v.id}><td className="n">{i + 1}</td><td dir="auto">{name(v.userId)}</td><td dir="auto">{told(v.move)}</td><td>{v.automatic ? 'Server' : 'Player'}</td><td className="n">{seconds(i ? m.moves[i - 1].at : m.startedAt, v.at)}</td></tr>)}
          </Table>
          {m.moves.length >= 3000 && <p className="muted">Only the first 3,000 moves are shown.</p>}
          {open === 'stop' && <Modal title="Stop this match" onClose={() => setOpen(null)}><ActionForm submit="Stop for good" danger onCancel={() => setOpen(null)} onSubmit={(f) => act('stop', f, 'The match was stopped. Nobody gets points; play points were given back.')}><p className="muted">It closes for everybody at once and gives no points. Play points of a running match go back to the players. This cannot be undone.</p><Reason /></ActionForm></Modal>}
          {open === 'void' && <Modal title="Void this result" onClose={() => setOpen(null)}><ActionForm submit="Void for good" danger onCancel={() => setOpen(null)} onSubmit={(f) => act('void', f, 'The result was voided.')}><p className="muted">Its points no longer count in the ranking or in a tournament that is still running. This cannot be undone.</p><Reason /></ActionForm></Modal>}
        </>
      );
    }}</Loaded>
  );
}
