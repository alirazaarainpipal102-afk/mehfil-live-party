'use client';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { Art, Check, optional, Preview, UploadField } from '../../../lib/content';
import { num } from '../../../lib/format';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../lib/ui';

type Kind = 'frames' | 'entrances' | 'badges';
const KINDS: [Kind, string, string][] = [['frames', 'Frames', 'frame'], ['entrances', 'Entrance effects', 'entrance effect'], ['badges', 'Badges', 'badge']];
const WHO: Record<string, string> = { all: 'Everyone', vip: 'VIP', svip: 'SVIP', golden_glory: 'Golden Glory holders', event: 'Event reward only' };
const BLANK = { name: '', assetUrl: '', priceCoins: null, durationDays: 30, eligibility: 'all', minLevel: 0, active: true, animationMs: 3000, goldenGloryReward: false };

function DecorForm({ kind, label, item, onClose, onDone }: { kind: Kind; label: string; item: any; onClose: () => void; onDone: (m: string) => void }) {
  const d = item ?? BLANK, reward = d.goldenGloryReward, [who, setWho] = useState<string>(d.eligibility);
  return (
    <Modal title={item ? `Edit ${label}: ${item.name}` : `New ${label}`} onClose={onClose}>
      <ActionForm submit="Save" onCancel={onClose} onSubmit={async (f) => {
        const body = {
          name: f.get('name') as string, assetUrl: f.get('assetUrl') as string, eligibility: who, minLevel: who === 'vip' || who === 'svip' ? Number(f.get('minLevel')) : 0,
          priceCoins: reward || who === 'event' ? null : optional(f.get('priceCoins')), durationDays: reward ? null : optional(f.get('durationDays')), active: reward || f.get('active') === 'on',
          ...(kind === 'entrances' && { animationMs: Math.round(Number(f.get('seconds')) * 1000) }),
        };
        await (item ? api('PUT', `/decor/${kind}/${item.id}`, body) : api('POST', `/decor/${kind}`, body));
        onDone(`Saved: ${body.name}.`);
      }}>
        <label>Name<input name="name" required maxLength={40} defaultValue={d.name} /></label>
        <UploadField name="assetUrl" label={kind === 'entrances' ? 'Animation' : 'Picture or animation'} value={d.assetUrl} moving={kind === 'entrances'} />
        {kind === 'entrances' && <label>Length in seconds<input name="seconds" type="number" required min={0} max={30} step={0.1} defaultValue={d.animationMs / 1000} /></label>}
        {reward ? <p className="notice">This is the reward for a complete Golden Glory collection. It is permanent and not for sale.</p> : <>
          <label>Who can have it<select value={who} onChange={(e) => setWho(e.target.value)}>{Object.entries(WHO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          {(who === 'vip' || who === 'svip') && <label>Lowest {WHO[who]} level<input name="minLevel" type="number" required min={1} max={10} step={1} defaultValue={d.minLevel || 1} /></label>}
          {who !== 'event' && <label>Price in coins (empty: not for sale)<input name="priceCoins" type="number" min={1} max={1e12} step={1} defaultValue={d.priceCoins ?? ''} /></label>}
          <label>Days until it expires (empty: permanent)<input name="durationDays" type="number" min={1} max={3650} step={1} defaultValue={d.durationDays ?? ''} /></label>
          <Check name="active" label="Active" value={d.active} />
        </>}
      </ActionForm>
    </Modal>
  );
}

export default function Decor() {
  const can = useCan(), [kind, setKind] = useState<Kind>('frames'), state = useLoad<any[]>(`/decor/${kind}`), label = KINDS.find(([k]) => k === kind)![2];
  const [editing, setEditing] = useState<any>(null), [playing, setPlaying] = useState<any>(null), [done, setDone] = useState('');
  return (
    <>
      <div className="top"><h1>Frames and entrances</h1><div className="row" role="group" aria-label="Kind">{KINDS.map(([k, l]) => <button key={k} aria-pressed={kind === k} onClick={() => { setKind(k); setDone(''); }}>{l}</button>)}</div></div>
      <div className="top"><p className="muted" style={{ margin: 0 }}>A change applies to later purchases. Items people already own keep their end date.</p>{can('content.manage') && <button className="primary" onClick={() => { setDone(''); setEditing('new'); }}>New {label}</button>}</div>
      {done && <p className="notice good" role="status">{done}</p>}
      <Loaded state={state}>{(rows) => (
        <Table head={['', 'Name', 'Who', 'Price', 'Lasts', 'Owners', 'Status', '']} empty={`No ${label} yet.`}>
          {rows.map((d) => (
            <tr key={d.id}><td><Art url={d.assetUrl} name={d.name} /></td><td>{d.name}{d.goldenGloryReward && <><br /><span className="muted">Golden Glory reward</span></>}</td><td>{WHO[d.eligibility]}{d.minLevel > 0 && ` ${d.minLevel} and above`}</td><td className="n">{d.priceCoins ? num(d.priceCoins) : 'Not for sale'}</td><td>{d.durationDays ? `${d.durationDays} days` : 'Permanent'}</td><td className="n">{num(d.owners)}</td><td><Status value={d.active ? 'active' : 'off'} /></td>
              <td><div className="row">{kind === 'entrances' && d.assetUrl && <button onClick={() => setPlaying(d)}>Preview</button>}{can('content.manage') && <button aria-label={`Edit ${d.name}`} onClick={() => { setDone(''); setEditing(d); }}>Edit</button>}</div></td></tr>
          ))}
        </Table>
      )}</Loaded>
      {editing && <DecorForm kind={kind} label={label} item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={(m) => { setEditing(null); setDone(m); void state.reload(); }} />}
      {playing && <Preview name={playing.name} url={playing.assetUrl} ms={playing.animationMs} onClose={() => setPlaying(null)} />}
    </>
  );
}
