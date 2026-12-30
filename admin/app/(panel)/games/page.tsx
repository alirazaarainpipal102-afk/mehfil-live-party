'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { Check } from '../../../lib/content';
import { num, when } from '../../../lib/format';
import { GAMES, GameTabs, LANGUAGES, MODES } from '../../../lib/games';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../lib/ui';

const PLACES = ['1st', '2nd', '3rd', '4th'];
const Whole = ({ name, label, value, min, max }: { name: string; label: string; value: number; min: number; max: number }) => <label>{label}<input name={name} type="number" required min={min} max={max} step={1} defaultValue={value} /></label>;

function Settings({ item, onClose, onDone }: { item: any; onClose: () => void; onDone: (m: string) => void }) {
  const c = item.config, quiz = c.questions !== undefined, ranked = item.game !== 'teenpatti', name = GAMES[item.game];
  return (
    <Modal title={`${name}: settings`} onClose={onClose}>
      <ActionForm submit="Save" onCancel={onClose} onSubmit={async (f) => {
        const n = (k: string) => Number(f.get(k)), modes = f.getAll('mode') as string[];
        if (!modes.length) throw new Error('Choose at least one mode. To close the game, switch it off instead.');
        await api('PUT', `/games/settings/${item.game}`, { enabled: f.get('enabled') === 'on', config: {
          modes, seconds: n('seconds'), ...(ranked && { points: PLACES.map((p) => n(p)), dailyCounted: n('dailyCounted') }), ...(quiz && { questions: n('questions'), perCorrect: n('perCorrect'), speedBonus: n('speedBonus') }),
        } });
        onDone(`Saved: ${name}.`);
      }}>
        <Check name="enabled" label="The game is open in the app" value={item.enabled} />
        <fieldset className="gap-s"><b>Modes</b>{item.allModes.map((m: any) => <label key={m.mode} className="inline"><input type="checkbox" name="mode" value={m.mode} defaultChecked={c.modes.includes(m.mode)} />{MODES[m.mode]} <span className="muted">({m.min} to {m.max} players)</span></label>)}</fieldset>
        <Whole name="seconds" label={quiz ? 'Seconds for each question' : 'Seconds for each turn'} value={c.seconds} min={10} max={120} />
        {quiz && <><Whole name="questions" label="Questions in one game" value={c.questions} min={3} max={20} />
          <div className="pair"><Whole name="perCorrect" label="Score for a right answer" value={c.perCorrect} min={1} max={1000} /><Whole name="speedBonus" label="Most extra for speed" value={c.speedBonus} min={0} max={1000} /></div></>}
        {ranked ? <><fieldset><b>Ranking points for each place</b><div className="pair">{PLACES.map((p, i) => <Whole key={p} name={p} label={p} value={c.points[i]} min={0} max={1000} />)}</div></fieldset>
        <Whole name="dailyCounted" label="Games a day that give a person points" value={c.dailyCounted} min={0} max={500} />
        <p className="muted">Points only move people up the player ranking. They are not coins. Games that are being played now keep their old settings.</p></> : <p className="muted">Played with free play points. It gives no ranking points and no coins.</p>}
      </ActionForm>
    </Modal>
  );
}

export default function Games() {
  const can = useCan(), state = useLoad('/games'), [edit, setEdit] = useState<any>(null), [done, setDone] = useState('');
  return (
    <>
      <div className="top"><h1>Games</h1><button onClick={() => void state.reload()}>Refresh</button></div>
      <GameTabs at="/games" />
      {done && <p className="notice good" role="status">{done}</p>}
      <Loaded state={state}>{(d) => (
        <>
          <Table head={['Game', 'State', 'Modes', 'Active questions', 'Being played', 'Waiting', 'Finished, 7 days', '']} empty="">
            {d.games.map((g: any) => <tr key={g.game}><td>{GAMES[g.game]}</td><td><Status value={g.enabled ? 'on' : 'off'} /></td><td>{g.config.modes.map((m: string) => MODES[m]).join(', ')}</td>
              <td>{g.config.questions === undefined ? '—' : Object.entries(LANGUAGES).map(([l, label]) => `${label} ${num(g.questions[l] ?? 0)}`).join(', ')}</td>
              <td className="n">{num(g.playing)}</td><td className="n">{num(g.waiting)}</td><td className="n">{num(g.week)}</td><td><button aria-label={`Settings of ${GAMES[g.game]}`} onClick={() => { setDone(''); setEdit(g); }}>Settings</button></td></tr>)}
          </Table>
          <div className="two gap">
            <div className="card"><h2>Lucky Blind Box</h2><p><Status value={d.blindBox.enabled ? 'on' : 'off'} /> Opened {num(d.blindBox.today)} {d.blindBox.today === 1 ? 'time' : 'times'} today.</p><p className="muted">One free box a day for each person. It never costs or gives coins.</p><Link href="/games/box">Contents and chances</Link></div>
            <div className="card"><h2>Weekly room rewards</h2>{d.weekly
              ? <p><Link href={`/events/${d.weekly.id}`}>{d.weekly.title}</Link><br /><span className="muted">{when(d.weekly.startsAt)} to {when(d.weekly.endsAt)}, {num(d.weekly.rewards)} {d.weekly.rewards === 1 ? 'reward' : 'rewards'}</span></p>
              : <p className="muted">None is published. Make a weekly event in which rooms compete, and let it repeat.</p>}<Link href="/events">Events</Link></div>
            <div className="card"><h2>Tournaments</h2><p className="muted">A tournament is an event in which game players compete. Choose the type &ldquo;Game tournament&rdquo;.</p><p><Link href="/events">Events</Link> · <Link href="/rankings">Player ranking</Link></p></div>
            <div className="card"><h2>Cheating reports</h2><p>{num(d.cheatingReports)} not closed.</p>{can('reports.review') && <Link href="/reports">Reports</Link>}</div>
          </div>
        </>
      )}</Loaded>
      {edit && <Settings item={edit} onClose={() => setEdit(null)} onDone={(m) => { setEdit(null); setDone(m); void state.reload(); }} />}
    </>
  );
}
