'use client';
import { useState } from 'react';
import { BOARDS, BoardTable } from '../../../lib/boards';
import { when } from '../../../lib/format';
import { Loaded, useLoad } from '../../../lib/ui';

const PERIODS = { week: 'This week', last_week: 'Last week', month: 'This month' };
const NOTE: Record<string, string> = {
  givers: 'Coins each person spent on gifts.', receivers: 'Coins of the gifts each person received.', rooms: 'Coins of the gifts sent inside the room. Invite-only rooms are left out.', hosts: 'Coins of the gifts each approved host received since their approval.',
  families: 'Coins that members spent on gifts while they were in the family.', agencies: 'Coins of the gifts that hosts received while they were in the agency.',
};

export default function Rankings() {
  const [board, setBoard] = useState('givers'), [period, setPeriod] = useState('week'), state = useLoad(`/rankings/${board}?period=${period}`);
  return (
    <>
      <div className="top"><h1>Rankings</h1><button onClick={() => void state.reload()}>Refresh</button></div>
      <div className="row tabs" role="group" aria-label="Ranking">{Object.entries(BOARDS).map(([k, l]) => <button key={k} aria-pressed={board === k} onClick={() => setBoard(k)}>{l}</button>)}</div>
      <div className="row tabs" role="group" aria-label="Time">{Object.entries(PERIODS).map(([k, l]) => <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k)}>{l}</button>)}</div>
      <Loaded state={state}>{(d) => (
        <>
          <p className="muted">From {when(d.from)} until {when(d.until)}. {NOTE[d.board]} People see the same order in the app; blocked and suspended ones are left out.</p>
          <BoardTable board={d.board} items={d.items} empty="No gifts count here in this time." />
        </>
      )}</Loaded>
    </>
  );
}
