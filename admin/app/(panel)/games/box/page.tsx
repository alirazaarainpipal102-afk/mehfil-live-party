'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { num, when } from '../../../../lib/format';
import { GameTabs } from '../../../../lib/games';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../../lib/ui';
import { ITEM } from '../../events/form';
import { Reason } from '../../rooms/fields';

interface Line { key: number; name: string; weight: number | ''; item: string; days: number | '' }
const chance = (part: number, total: number) => (total ? `${((part / total) * 100).toLocaleString('en', { maximumFractionDigits: 2 })}%` : '—');

function Contents({ box, onClose, onDone }: { box: any; onClose: () => void; onDone: () => void }) {
  const [lines, setLines] = useState<Line[]>(box.rewards.map((r: any, key: number) => ({ key, name: r.name, weight: r.weight, item: r.kind ? `${r.kind}:${r.itemId}` : '', days: r.days ?? '' })));
  const set = (key: number, change: Partial<Line>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...change } : l))), total = lines.reduce((s, l) => s + (l.weight || 0), 0);
  // A result whose item was switched off meanwhile still shows what it was.
  const items = [...box.items, ...box.rewards.filter((r: any) => r.kind && !box.items.some((x: any) => x.kind === r.kind && x.id === r.itemId)).map((r: any) => ({ kind: r.kind, id: r.itemId, name: `${r.itemName || r.name} (off)` }))];
  return (
    <Modal title="What is in the box" onClose={onClose}>
      <ActionForm submit="Save" onCancel={onClose} onSubmit={async (f) => {
        await api('PUT', '/games/blind-box', { reason: f.get('reason') as string, rewards: lines.map((l) => { const [kind, itemId] = l.item ? l.item.split(':') : [null, null]; return { name: l.name, weight: l.weight, kind, itemId, days: l.item && l.days ? l.days : null }; }) });
        onDone();
      }}>
        <p className="muted">People see these chances in the app before they open the box.</p>
        {!box.items.length && <p className="notice">There are no event items yet. In <Link href="/decor">Frames and entrances</Link>, make a frame, entrance or badge for &ldquo;Event reward only&rdquo;.</p>}
        {lines.map((l, i) => (
          <fieldset key={l.key} className="card" aria-label={`Result ${i + 1}`}>
            <label>Item<select value={l.item} onChange={(e) => { const x = items.find((y: any) => `${y.kind}:${y.id}` === e.target.value); set(l.key, { item: e.target.value, ...(x && !l.name && { name: x.name }) }); }}><option value="">Nothing this time</option>{items.map((x: any) => <option key={x.id} value={`${x.kind}:${x.id}`}>{ITEM[x.kind]}: {x.name}</option>)}</select></label>
            <label>Name in the app<input required minLength={2} maxLength={60} value={l.name} onChange={(e) => set(l.key, { name: e.target.value })} /></label>
            <div className="pair"><label>Parts<input type="number" required min={1} max={1000000} step={1} value={l.weight} onChange={(e) => set(l.key, { weight: e.target.value ? Number(e.target.value) : '' })} /></label><div>Chance<br /><strong>{chance(l.weight || 0, total)}</strong></div></div>
            {l.item && <label>Days (empty: permanent)<input type="number" min={1} max={3650} step={1} value={l.days} onChange={(e) => set(l.key, { days: e.target.value ? Number(e.target.value) : '' })} /></label>}
            <button type="button" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>Remove result</button>
          </fieldset>
        ))}
        {lines.length < 50 && <button type="button" className="gap-s" onClick={() => setLines([...lines, { key: Math.max(-1, ...lines.map((l) => l.key)) + 1, name: '', weight: 1, item: '', days: '' }])}>Add result</button>}
        <Reason />
      </ActionForm>
    </Modal>
  );
}

export default function Box() {
  const can = useCan(), state = useLoad('/games/blind-box'), [open, setOpen] = useState<'edit' | 'switch' | null>(null), [done, setDone] = useState('');
  const finish = (m: string) => { setOpen(null); setDone(m); void state.reload(); }, show = (w: 'edit' | 'switch') => { setDone(''); setOpen(w); };
  return (
    <>
      <div className="top"><h1>Lucky Blind Box</h1></div>
      <GameTabs at="/games/box" />
      {done && <p className="notice good" role="status">{done}</p>}
      <Loaded state={state}>{(d) => {
        const given = d.rewards.reduce((s: number, r: any) => s + r.given, 0);
        return (
          <>
            <div className="card gap"><div className="top" style={{ margin: 0 }}><div><Status value={d.enabled ? 'on' : 'off'} /> One free box a day for each person. It never costs or gives coins.</div>
              <div className="row"><button onClick={() => show('edit')}>Change contents</button><button className={d.enabled ? 'danger' : 'primary'} onClick={() => show('switch')}>{d.enabled ? 'Close the box' : 'Open the box'}</button></div></div></div>
            <h2>Results and chances</h2>
            <Table head={['Result', 'Item', 'Lasts', 'Parts', 'Chance', 'Came out', 'Really']} empty="The box is empty.">
              {d.rewards.map((r: any) => <tr key={r.id}><td dir="auto">{r.name}</td><td>{r.kind ? `${ITEM[r.kind]}: ${r.itemName}` : 'Nothing'}</td><td>{r.kind ? (r.days ? `${num(r.days)} ${r.days === 1 ? 'day' : 'days'}` : 'Permanent') : '—'}</td><td className="n">{num(r.weight)}</td><td className="n">{chance(r.weight, d.total)}</td><td className="n">{num(r.given)}</td><td className="n">{chance(r.given, given)}</td></tr>)}
            </Table>
            <h2>Last opened</h2>
            <Table head={['When', 'Person', 'ID', 'Result']} empty="Nobody has opened it yet.">{d.last.map((x: any) => <tr key={x.id}><td>{when(x.createdAt)}</td><td dir="auto">{can('users.read') ? <Link href={`/users/${x.userId}`}>{x.displayName}</Link> : x.displayName}</td><td>{x.publicId}</td><td dir="auto">{x.name}</td></tr>)}</Table>
            {open === 'edit' && <Contents box={d} onClose={() => setOpen(null)} onDone={() => finish('Saved. The app shows the new chances at once.')} />}
            {open === 'switch' && <Modal title={d.enabled ? 'Close the box' : 'Open the box'} onClose={() => setOpen(null)}><ActionForm submit={d.enabled ? 'Close' : 'Open'} danger={d.enabled} onCancel={() => setOpen(null)} onSubmit={async () => { await api('PUT', '/games/blind-box/open', { enabled: !d.enabled }); finish(d.enabled ? 'The box is closed.' : 'The box is open in the app.'); }}>
              <p>{d.enabled ? 'It disappears from the app. Items that people already got stay with them.' : 'Everybody can open one free box a day from now on.'}</p></ActionForm></Modal>}
          </>
        );
      }}</Loaded>
    </>
  );
}
