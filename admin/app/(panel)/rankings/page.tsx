'use client';
import { useState } from 'react';
import { BOARDS, BoardTable, ofGames } from '../../../lib/boards';
import { GAMES } from '../../../lib/games';
import { when } from '../../../lib/format';
import { Loaded, useLoad } from '../../../lib/ui';

const PERIODS = { today: 'Today', week: 'This week', last_week: 'Last week', month: 'This month' };
const NOTE: Record<string, string> = {
  givers: 'Coins each person spent on gifts.', receivers: 'Coins of the gifts each person received.', rooms: 'Coins of the gifts sent inside the room. Invite-only rooms are left out.', hosts: 'Coins of the gifts each approved host received since their approval.',
  families: 'Coins that members spent on gifts while they were in the family.', agencies: 'Coins of the gifts that hosts received while they were in the agency.',
  lucky: 'Lucky points from lucky gifts. They are not coins.', golden_glory: 'Coins each person spent on Golden Glory gifts.',
  players: 'Points from finished games. They are not coins.',
};

export default function Rankings() {
  const [board, setBoard] = useState('givers'), [period, setPeriod] = useState('week'), [game, setGame] = useState('');
  const state = useLoad(`/rankings/${board}?${new URLSearchParams({ period, ...(ofGames(board) && game && { game }) })}`);
  return (
    <>
      <div className="top"><h1>Rankings</h1><button onClick={() => void state.reload()}>Refresh</button></div>
      <div className="row tabs" role="group" aria-label="Ranking">{Object.entries(BOARDS).map(([k, l]) => <button key={k} aria-pressed={board === k} onClick={() => setBoard(k)}>{l}</button>)}</div>
      <div className="row tabs" role="group" aria-label="Time">{Object.entries(PERIODS).map(([k, l]) => <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k)}>{l}</button>)}
        {ofGames(board) && <select aria-label="Game" value={game} onChange={(e) => setGame(e.target.value)}><option value="">Every game</option>{Object.entries(GAMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</div>
      <Loaded state={state}>{(d) => (
        <>
          <p className="muted">From {when(d.from)} until {when(d.until)}. {NOTE[d.board]} People see the same order in the app; blocked and suspended ones are left out.</p>
          <BoardTable board={d.board} items={d.items} empty={ofGames(d.board) ? 'No game counts here in this time.' : 'No gifts count here in this time.'} />
        </>
      )}</Loaded>
    </>
  );
}
