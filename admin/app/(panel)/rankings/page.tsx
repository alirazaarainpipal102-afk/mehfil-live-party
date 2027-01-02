'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { BOARDS, BoardTable, ofGames, ofPoints } from '../../../lib/boards';
import { RANKED } from '../../../lib/games';
import { num, when } from '../../../lib/format';
import { ActionForm, Loaded, Modal, Table, useCan, useLoad } from '../../../lib/ui';

const PERIODS = { today: 'Today', yesterday: 'Yesterday', week: 'This week', last_week: 'Last week', month: 'This month', last_month: 'Last month' };
const LENGTH: Record<string, string> = { day: 'Day', week: 'Week', month: 'Month' };
const NOTE: Record<string, string> = {
  givers: 'Coins each person spent on gifts.', receivers: 'Coins of the gifts each person received.', rooms: 'Coins of the gifts sent inside the room. Invite-only rooms are left out.', hosts: 'Coins of the gifts each approved host received since their approval.',
  families: 'Coins that members spent on gifts while they were in the family.', agencies: 'Coins of the gifts that hosts received while they were in the agency.',
  lucky: 'Lucky points from lucky gifts. They are not coins.', golden_glory: 'Coins each person spent on Golden Glory gifts.',
  players: 'Points from finished games. They are not coins.',
};

const Reason = () => <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>;

/** The badges this board gave to its first three. Rankings never pay coins. */
function Badges({ board }: { board: string }) {
  const can = useCan(), state = useLoad(`/rankings/${board}/badges`), [award, setAward] = useState<any>(null), [turning, setTurning] = useState(false), [done, setDone] = useState('');
  const finish = (m: string) => { setAward(null); setTurning(false); setDone(m); void state.reload(); };
  return (
    <Loaded state={state}>{(d) => (
      <section>
        <div className="top"><h2>Badges given</h2><button onClick={() => { setDone(''); setTurning(true); }}>{d.on ? 'Stop giving badges' : 'Give badges again'}</button></div>
        <p className="muted">{d.on ? 'The first three of every finished day, week and month wear a gold, silver or bronze badge for 1, 7 or 30 days. Rankings never pay coins.' : 'Badges are switched off for every ranking.'}{board === 'lucky' && d.on && ' The daily lucky ranking gives its Lucky Champion badge through its own daily event.'}</p>
        {done && <p className="notice good" role="status">{done}</p>}
        <Table head={['Ranking', 'Began', 'Place', 'Person', 'ID', ofPoints(board) ? 'Points' : 'Coins of gifts', 'Badge', '']} empty="No badges yet. They are given when a day, week or month is over.">
          {d.awards.map((w: any) => <tr key={w.id}><td>{LENGTH[w.period]}</td><td>{when(w.from)}</td><td className="n">{w.place}</td><td dir="auto">{can('users.read') ? <Link href={`/users/${w.userId}`}>{w.displayName}</Link> : w.displayName}</td><td>{w.publicId}</td><td className="n">{num(w.score)}</td><td>{w.badge}</td>
            <td>{w.revokedAt ? <>Taken back {when(w.revokedAt)}<br /><span className="muted">{w.revokeReason}</span></> : <button onClick={() => { setDone(''); setAward(w); }}>Take back</button>}</td></tr>)}
        </Table>
        {award && <Modal title={`Take back: ${award.badge}`} onClose={() => setAward(null)}><ActionForm submit="Take back" danger onCancel={() => setAward(null)} onSubmit={async (f) => { await api('POST', `/rankings/awards/${award.id}/revoke`, { reason: f.get('reason') as string }); finish('The badge was taken back.'); }}>
          <p className="muted">The badge leaves the bag of {award.displayName}.</p><Reason /></ActionForm></Modal>}
        {turning && <Modal title={d.on ? 'Stop giving badges' : 'Give badges again'} onClose={() => setTurning(false)}><ActionForm submit={d.on ? 'Stop' : 'Start'} danger={d.on} onCancel={() => setTurning(false)} onSubmit={async (f) => { await api('PUT', '/rankings/badges', { on: !d.on, reason: f.get('reason') as string }); finish(d.on ? 'Rankings give no badges now.' : 'Rankings give badges again.'); }}>
          <p className="muted">{d.on ? 'This counts for every ranking. Badges that people already have stay. Days, weeks and months that end meanwhile give none, also later.' : 'Every ranking that ends from now on gives its badges.'}</p><Reason /></ActionForm></Modal>}
      </section>
    )}</Loaded>
  );
}

export default function Rankings() {
  const [board, setBoard] = useState('givers'), [period, setPeriod] = useState('week'), [game, setGame] = useState('');
  const state = useLoad(`/rankings/${board}?${new URLSearchParams({ period, ...(ofGames(board) && game && { game }) })}`);
  return (
    <>
      <div className="top"><h1>Rankings</h1><button onClick={() => void state.reload()}>Refresh</button></div>
      <div className="row tabs" role="group" aria-label="Ranking">{Object.entries(BOARDS).map(([k, l]) => <button key={k} aria-pressed={board === k} onClick={() => setBoard(k)}>{l}</button>)}</div>
      <div className="row tabs" role="group" aria-label="Time">{Object.entries(PERIODS).map(([k, l]) => <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k)}>{l}</button>)}
        {ofGames(board) && <select aria-label="Game" value={game} onChange={(e) => setGame(e.target.value)}><option value="">Every game</option>{Object.entries(RANKED).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</div>
      <Loaded state={state}>{(d) => (
        <>
          <p className="muted">From {when(d.from)} until {when(d.until)}. {NOTE[d.board]} People see the same order in the app; blocked and suspended ones are left out.</p>
          <BoardTable board={d.board} items={d.items} empty={ofGames(d.board) ? 'No game counts here in this time.' : 'No gifts count here in this time.'} />
        </>
      )}</Loaded>
      <Badges key={board} board={board} />
    </>
  );
}
