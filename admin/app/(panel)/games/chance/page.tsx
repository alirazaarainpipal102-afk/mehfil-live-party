'use client';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { Check } from '../../../../lib/content';
import { num } from '../../../../lib/format';
import { GameTabs, PLAY, SPOTS } from '../../../../lib/games';
import { ActionForm, Loaded, Modal, Status, Table, useLoad } from '../../../../lib/ui';

const Whole = ({ name, label, value, min, max }: { name: string; label: string; value: number; min: number; max: number }) => <label>{label}<input name={name} type="number" required min={min} max={max} step={1} defaultValue={value} /></label>;
const percent = (n: number) => `${(n * 100).toLocaleString('en', { maximumFractionDigits: 2 })}%`;

export default function Chance() {
  const play = useLoad('/games/play'), [open, setOpen] = useState<any>(null), [done, setDone] = useState('');
  const show = (what: any) => { setDone(''); setOpen(what); };
  const finish = (m: string) => { setOpen(null); setDone(m); void play.reload(); };
  return (
    <>
      <div className="top"><h1>Play points</h1><button onClick={() => void play.reload()}>Refresh</button></div>
      <GameTabs at="/games/chance" />
      {done && <p className="notice good" role="status">{done}</p>}
      <Loaded state={play}>{(d) => (
        <>
          <p className="muted">Games of chance use play points only. They are free, come once a day, and cannot be bought, sent, exchanged or withdrawn. The server draws every result; nobody can choose or change it.</p>
          <div className="card gap"><h2>Free play points</h2><p>{num(d.daily)} a day for each person. Taken today by {num(d.takenToday)}.</p><button onClick={() => show({ kind: 'daily', daily: d.daily })}>Change amount</button></div>
          <Table head={['Game', 'State', 'Least', 'Most in one round', 'Players today', 'Points played today', 'Points won today', '']} empty="">
            {d.games.map((g: any) => <tr key={g.game}><td>{PLAY[g.game]}</td><td><Status value={g.enabled ? 'on' : 'off'} /></td><td className="n">{num(g.config.minBet)}</td><td className="n">{num(g.config.maxRound)}</td><td className="n">{num(g.people)}</td><td className="n">{num(g.staked)}</td><td className="n">{num(g.won)}</td>
              <td className="row"><button aria-label={`Settings of ${PLAY[g.game]}`} onClick={() => show({ kind: 'game', g })}>Settings</button><button aria-label={`Chances of ${PLAY[g.game]}`} onClick={() => show({ kind: 'chances', g })}>Chances</button></td></tr>)}
          </Table>
        </>
      )}</Loaded>
      {open?.kind === 'daily' && <Modal title="Free play points" onClose={() => setOpen(null)}><ActionForm submit="Save" onCancel={() => setOpen(null)} onSubmit={async (f) => { await api('PUT', '/games/play/daily', { daily: Number(f.get('daily')) }); finish('Saved: free play points.'); }}><Whole name="daily" label="Play points a day" value={open.daily} min={100} max={1000000} /></ActionForm></Modal>}
      {open?.kind === 'game' && <Modal title={`${PLAY[open.g.game]}: settings`} onClose={() => setOpen(null)}><ActionForm submit="Save" onCancel={() => setOpen(null)} onSubmit={async (f) => {
        const n = (k: string) => Number(f.get(k));
        await api('PUT', `/games/play/${open.g.game}`, { enabled: f.get('enabled') === 'on', config: { ...(open.g.config.seconds && { seconds: n('seconds') }), minBet: n('minBet'), maxRound: n('maxRound') } });
        finish(`Saved: ${PLAY[open.g.game]}.`);
      }}>
        <Check name="enabled" label="The game is open in the app" value={open.g.enabled} />
        {open.g.config.seconds && <Whole name="seconds" label="Seconds to choose" value={open.g.config.seconds} min={10} max={60} />}
        <Whole name="minBet" label="Least play points at once" value={open.g.config.minBet} min={1} max={10000} /><Whole name="maxRound" label="Most play points of one person in a round" value={open.g.config.maxRound} min={10} max={1000000} />
      </ActionForm></Modal>}
      {open?.kind === 'chances' && <Modal title={`${PLAY[open.g.game]}: chances`} onClose={() => setOpen(null)}><p className="muted">Players see the same numbers in the app.</p><Table head={['Result', 'Chance', 'Pays', 'Given back on average']} empty="">{open.g.chances.map((c: any) => <tr key={c.id}><td>{SPOTS[c.id]}</td><td className="n">{percent(c.chance)}</td><td className="n">{c.pay / 100}×</td><td className="n">{percent((c.chance * c.pay) / 100)}</td></tr>)}</Table>{open.g.game === 'dawat_line' && <p className="muted">Each line is won by three of the same, so the averages of all results add up to {percent(open.g.chances.reduce((n: number, c: any) => n + (c.chance * c.pay) / 100, 0))}.</p>}</Modal>}
    </>
  );
}
