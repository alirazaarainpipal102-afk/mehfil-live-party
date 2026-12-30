'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Pager } from '../../../../lib/cases';
import { when, words } from '../../../../lib/format';
import { GAMES, GameTabs, MODES } from '../../../../lib/games';
import { Loaded, Status, Table, useLoad } from '../../../../lib/ui';

export default function Matches() {
  const [text, setText] = useState(''), [f, setF] = useState({ user: '', game: '', status: '' }), [page, setPage] = useState(1);
  const set = (o: Partial<typeof f>) => { setF((v) => ({ ...v, ...o })); setPage(1); };
  useEffect(() => { const t = setTimeout(() => set({ user: text.trim() }), 300); return () => clearTimeout(t); }, [text]);
  const state = useLoad(`/games/matches?${new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page: String(page) })}`);
  return (
    <>
      <div className="top"><h1>Matches</h1><button onClick={() => void state.reload()}>Refresh</button></div>
      <GameTabs at="/games/matches" />
      <div className="row tabs">
        <input type="search" aria-label="Player" placeholder="Player ID or username" size={24} maxLength={40} value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Game" value={f.game} onChange={(e) => set({ game: e.target.value })}><option value="">Any game</option>{Object.entries(GAMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select aria-label="State" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">Any state</option>{['waiting', 'playing', 'finished', 'cancelled'].map((s) => <option key={s} value={s}>{words(s)}</option>)}</select>
      </div>
      <Loaded state={state}>{(d) => (
        <>
          <Table head={['Match', 'Players', 'Room', 'State', 'Started', 'Finished']} empty="No matches here.">
            {d.items.map((m: any) => <tr key={m.id}><td><Link href={`/games/matches/${m.id}`}>{GAMES[m.game]}</Link><br /><span className="muted">{MODES[m.mode]}</span></td>
              <td>{(m.players ?? []).map((p: any) => <div key={p.id} dir="auto">{p.place && `${p.place}. `}{p.name}{p.points > 0 && <span className="muted"> · {p.points} points</span>}</div>)}</td>
              <td dir="auto">{m.room ?? '—'}</td><td><Status value={m.voided ? 'voided' : m.status} /></td><td>{when(m.createdAt)}</td><td>{when(m.finishedAt)}</td></tr>)}
          </Table>
          <Pager page={page} total={d.total} one="match" many="matches" set={setPage} />
        </>
      )}</Loaded>
    </>
  );
}
