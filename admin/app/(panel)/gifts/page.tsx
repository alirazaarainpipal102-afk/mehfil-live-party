'use client';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { Art, Check, DateField, fromField, Preview, UploadField, type Gift } from '../../../lib/content';
import { downloadCsv, num, today, when } from '../../../lib/format';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../lib/ui';

type Category = { key: string; name: string };
type Odds = { multiplier: number; weight: number };
type Lucky = { enabled: boolean; odds: Odds[]; milestones: { points: number; name: string; kind: string; assetUrl: string }[] };
type Settings = { receiverShareBps: number; sendingEnabled: boolean; bannerMinCoins: number };
const BLANK: Omit<Gift, 'id'> = { name: '', nameUr: '', category: 'normal', priceCoins: 0, imageUrl: '', animationUrl: '', animationMs: 2000, enabled: true, availableFrom: null, availableUntil: null, sortOrder: 0, goldenGloryPosition: null };

function GiftForm({ gift, categories, onClose, onDone }: { gift: Gift | null; categories: Category[]; onClose: () => void; onDone: (m: string) => void }) {
  const g = gift ?? BLANK, fixed = g.goldenGloryPosition !== null;
  return (
    <Modal title={gift ? `Edit gift: ${gift.name}` : 'New gift'} onClose={onClose}>
      <ActionForm submit="Save gift" onCancel={onClose} onSubmit={async (f) => {
        const body = {
          name: f.get('name') as string, nameUr: f.get('nameUr') as string, imageUrl: f.get('imageUrl') as string, animationUrl: f.get('animationUrl') as string,
          animationMs: Math.round(Number(f.get('seconds')) * 1000), enabled: f.get('enabled') === 'on', sortOrder: Number(f.get('sortOrder')),
          category: fixed ? g.category : f.get('category') as string, priceCoins: fixed ? g.priceCoins : Number(f.get('priceCoins')),
          availableFrom: fixed ? null : fromField(f.get('availableFrom')), availableUntil: fixed ? null : fromField(f.get('availableUntil')),
        };
        await (gift ? api('PUT', `/gifts/${gift.id}`, body) : api('POST', '/gifts', body));
        onDone(`Saved: ${body.name}.`);
      }}>
        <label>Name<input name="name" required maxLength={40} defaultValue={g.name} /></label>
        <label>Name in Urdu<input name="nameUr" dir="rtl" lang="ur" maxLength={40} defaultValue={g.nameUr} /></label>
        {fixed ? <p className="notice">Golden Glory gift {g.goldenGloryPosition} of 10. Its price ({num(g.priceCoins)} coins), category and dates are fixed.</p> : <>
          <label>Category<select name="category" defaultValue={g.category}>{categories.filter((c) => c.key !== 'golden_glory').map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</select></label>
          <label>Price in coins<input name="priceCoins" type="number" required min={1} max={1e12} step={1} defaultValue={g.priceCoins || ''} /></label>
        </>}
        <UploadField name="imageUrl" label="Picture" value={g.imageUrl} />
        <UploadField name="animationUrl" label="Animation" value={g.animationUrl} moving />
        <label>Animation length in seconds<input name="seconds" type="number" required min={0} max={30} step={0.1} defaultValue={g.animationMs / 1000} /></label>
        <label>Order in its category<input name="sortOrder" type="number" required min={0} max={100000} step={1} defaultValue={g.sortOrder} /></label>
        {!fixed && <><DateField name="availableFrom" label="Available from" value={g.availableFrom} /><DateField name="availableUntil" label="Available until" value={g.availableUntil} /></>}
        <Check name="enabled" label="Can be sent" value={g.enabled} />
      </ActionForm>
    </Modal>
  );
}

function SettingsForm({ s, onClose, onDone }: { s: Settings; onClose: () => void; onDone: (m: string) => void }) {
  const [percent, setPercent] = useState(s.receiverShareBps / 100);
  return (
    <Modal title="Gift settings" onClose={onClose}>
      <ActionForm submit="Save settings" onCancel={onClose} onSubmit={async (f) => {
        await api('PUT', '/gifts/settings', { receiverShareBps: Math.round(percent * 100), sendingEnabled: f.get('sendingEnabled') === 'on', bannerMinCoins: Number(f.get('bannerMinCoins')), reason: f.get('reason') as string });
        onDone('Gift settings saved. They apply to gifts sent from now on.');
      }}>
        <label>Receiver&apos;s share of the price, in percent<input type="number" required min={0} max={100} step={0.01} value={percent} onChange={(e) => setPercent(Number(e.target.value))} /></label>
        <p className="muted">A gift of 1,000,000 coins gives the receiver {num(Math.floor(percent * 10_000))} Eligible Earnings.</p>
        <label>Announce in every room from this many coins<input name="bannerMinCoins" type="number" required min={100000} max={1e12} step={1} defaultValue={s.bannerMinCoins} /></label>
        <Check name="sendingEnabled" label="People can send gifts" value={s.sendingEnabled} />
        <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>
      </ActionForm>
    </Modal>
  );
}

function LuckyForm({ l, onClose, onDone }: { l: Lucky; onClose: () => void; onDone: (m: string) => void }) {
  const [odds, setOdds] = useState(l.odds), total = odds.reduce((n, o) => n + (o.weight || 0), 0);
  const change = (i: number, o: Partial<Odds>) => setOdds(odds.map((x, n) => (n === i ? { ...x, ...o } : x)));
  const average = total ? odds.reduce((n, o) => n + o.multiplier * o.weight, 0) / total : 0;
  return (
    <Modal title="Lucky gifts" onClose={onClose}>
      <ActionForm submit="Save lucky gifts" onCancel={onClose} onSubmit={async (f) => {
        await api('PUT', '/gifts/lucky', { enabled: f.get('enabled') === 'on', odds, reason: f.get('reason') as string });
        onDone('Lucky gifts saved. The app shows the new chances from now on.');
      }}>
        <p className="notice">The receiver earns the normal share. The sender gets lucky points: price ÷ 1,000 × the number drawn. Points are never coins and cannot be withdrawn; they only unlock badges and frames.</p>
        <Check name="enabled" label="Lucky gifts can be sent" value={l.enabled} />
        <table><thead><tr><th>Multiplier</th><th>Weight</th><th>Chance</th><th /></tr></thead><tbody>
          {odds.map((o, i) => <tr key={i}>
            <td><input type="number" aria-label={`Multiplier ${i + 1}`} required min={1} max={1000} step={1} value={o.multiplier || ''} onChange={(e) => change(i, { multiplier: Number(e.target.value) })} /></td>
            <td><input type="number" aria-label={`Weight ${i + 1}`} required min={1} max={1000000} step={1} value={o.weight || ''} onChange={(e) => change(i, { weight: Number(e.target.value) })} /></td>
            <td className="n">{total ? `${+((o.weight / total) * 100).toFixed(3)}%` : ''}</td>
            <td>{odds.length > 1 && <button type="button" className="link" aria-label={`Remove row ${i + 1}`} onClick={() => setOdds(odds.filter((_, n) => n !== i))}>Remove</button>}</td></tr>)}
        </tbody></table>
        {odds.length < 12 && <button type="button" onClick={() => setOdds([...odds, { multiplier: 0, weight: 0 }])}>Add a result</button>}
        <p className="muted">On average {average.toFixed(2)} points for each 1,000 coins. Everybody sees these chances before sending.</p>
        <p className="muted">Rewards: {l.milestones.map((m) => `${m.name} at ${num(m.points)}`).join(', ')}. Their pictures are changed on the Frames and Badges pages.</p>
        <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>
      </ActionForm>
    </Modal>
  );
}

function Analytics() {
  const [from, setFrom] = useState(today(29)), [to, setTo] = useState(today());
  const state = useLoad(from && to && from <= to ? `/gifts/analytics?from=${from}&to=${to}` : null);
  return (
    <>
      <div className="row gap"><input type="date" aria-label="From" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /><input type="date" aria-label="To" value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} /></div>
      <Loaded state={state}>{(d) => (
        <>
          <div className="tiles">{([['Times sent', d.totals.sends], ['Gifts', d.totals.quantity], ['Coins', d.totals.coins], ['Earnings given', d.totals.earnings]] as const).map(([l, v]) => <div className="tile" key={l}><span>{l}</span><strong className="long">{num(v)}</strong></div>)}</div>
          <div className="top"><h2>Most popular first, by coins</h2><button onClick={() => downloadCsv(`gifts-${from}-to-${to}`, d.gifts)}>Download report (CSV)</button></div>
          <Table head={['Gift', 'Times sent', 'Gifts', 'Senders', 'Coins', 'Earnings given']} empty="No gifts.">
            {d.gifts.map((g: any) => <tr key={g.id}><td>{g.name}</td><td className="n">{num(g.sends)}</td><td className="n">{num(g.quantity)}</td><td className="n">{num(g.senders)}</td><td className="n">{num(g.coins)}</td><td className="n">{num(g.earnings)}</td></tr>)}
          </Table>
        </>
      )}</Loaded>
    </>
  );
}

const available = (g: Gift) => (!g.enabled ? 'off' : g.availableUntil && Date.parse(g.availableUntil) <= Date.now() ? 'ended' : g.availableFrom && Date.parse(g.availableFrom) > Date.now() ? 'scheduled' : 'on');

export default function Gifts() {
  const can = useCan(), state = useLoad<{ categories: Category[]; gifts: Gift[]; settings: Settings; lucky: Lucky }>('/gifts');
  const [tab, setTab] = useState<'gifts' | 'analytics'>('gifts'), [category, setCategory] = useState(''), [done, setDone] = useState('');
  const [editing, setEditing] = useState<Gift | 'new' | null>(null), [playing, setPlaying] = useState<Gift | null>(null), [settings, setSettings] = useState(false), [lucky, setLucky] = useState(false);
  const finish = (m: string) => { setEditing(null); setSettings(false); setLucky(false); setDone(m); void state.reload(); };
  return (
    <>
      <div className="top"><h1>Gifts</h1><div className="row" role="group" aria-label="View">
        <button aria-pressed={tab === 'gifts'} onClick={() => setTab('gifts')}>Gift list</button><button aria-pressed={tab === 'analytics'} onClick={() => setTab('analytics')}>Analytics</button></div></div>
      {done && <p className="notice good" role="status">{done}</p>}
      {tab === 'analytics' ? <Analytics /> : <Loaded state={state}>{(d) => (
        <>
          <p className={d.settings.sendingEnabled ? 'notice' : 'notice bad'}>{d.settings.sendingEnabled ? 'Gifts are open.' : 'Gifts are closed: nobody can send one.'} The receiver earns {d.settings.receiverShareBps / 100}% of the price. {can('settings.manage') && <button className="link" onClick={() => { setDone(''); setSettings(true); }}>Change</button>}</p>
          <p className={d.lucky.enabled ? 'notice' : 'notice bad'}>{d.lucky.enabled ? 'Lucky gifts are open.' : 'Lucky gifts are closed.'} The sender wins points, never coins. {can('settings.manage') && <button className="link" onClick={() => { setDone(''); setLucky(true); }}>Lucky settings</button>}</p>
          <div className="top"><select aria-label="Category" style={{ width: 'auto', margin: 0 }} value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All categories</option>{d.categories.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</select>
            {can('content.manage') && <button className="primary" onClick={() => { setDone(''); setEditing('new'); }}>New gift</button>}</div>
          <Table head={['', 'Gift', 'Category', 'Price', 'Order', 'Available', '']} empty="No gifts in this category.">
            {d.gifts.filter((g) => !category || g.category === category).map((g) => (
              <tr key={g.id}><td><Art url={g.imageUrl} name={g.name} inApp={!g.code?.startsWith('gift_')} /></td><td>{g.name}<br /><span className="muted" lang="ur">{g.nameUr}</span></td><td>{d.categories.find((c) => c.key === g.category)?.name}</td><td className="n">{num(g.priceCoins)}</td><td className="n">{g.sortOrder}</td>
                <td><Status value={available(g)} />{(g.availableFrom || g.availableUntil) && <><br /><span className="muted">{when(g.availableFrom)} to {when(g.availableUntil)}</span></>}</td>
                <td><div className="row">{g.animationUrl && <button onClick={() => setPlaying(g)}>Preview</button>}{can('content.manage') && <button aria-label={`Edit ${g.name}`} onClick={() => { setDone(''); setEditing(g); }}>Edit</button>}</div></td></tr>
            ))}
          </Table>
          {editing && <GiftForm gift={editing === 'new' ? null : editing} categories={d.categories} onClose={() => setEditing(null)} onDone={finish} />}
          {lucky && <LuckyForm l={d.lucky} onClose={() => setLucky(false)} onDone={finish} />}
          {settings && <SettingsForm s={d.settings} onClose={() => setSettings(false)} onDone={finish} />}
        </>
      )}</Loaded>}
      {playing && <Preview name={playing.name} url={playing.animationUrl} ms={playing.animationMs} onClose={() => setPlaying(null)} />}
    </>
  );
}
