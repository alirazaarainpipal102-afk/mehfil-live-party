'use client';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { BOARDS, ofGames, ofPoints } from '../../../lib/boards';
import { Check, DateField, fromField } from '../../../lib/content';
import { RANKED } from '../../../lib/games';
import { ActionForm, Loaded, Modal, useLoad } from '../../../lib/ui';

export const KINDS: Record<string, string> = {
  gift: 'Gift competition', game: 'Game tournament', room: 'Room competition', family: 'Family competition', host: 'Host competition', daily: 'Daily event', weekly: 'Weekly event', monthly: 'Monthly event', seasonal: 'Seasonal event', promotion: 'Limited-time promotion',
};
export const ITEM: Record<string, string> = { frames: 'Frame', entrances: 'Entrance', badges: 'Badge' };
const USUAL: Record<string, string> = { room: 'rooms', family: 'families', host: 'hosts', game: 'players', promotion: '' }, PERSONAL = ['givers', 'receivers', 'hosts', 'players', 'lucky', 'golden_glory'], REPEATS = ['daily', 'weekly', 'monthly'];
const BLANK = { title: '', titleUr: '', description: '', descriptionUr: '', kind: 'gift', board: 'givers', startsAt: null, endsAt: null, repeats: false, rules: { categories: [], minAccountDays: 0, minScore: 0 }, rewards: [], bannerId: null };
interface Prize { key: number; from: number; to: number; item: string; days: number | '' }

/** A new event, or a change to one. After the start only texts, banner and repetition can change. */
export function EventForm({ item, onClose, onDone }: { item: any; onClose: () => void; onDone: (id: string) => void }) {
  const e = item ?? BLANK, fixed = item?.state === 'running' || item?.state === 'finishing', options = useLoad('/events/options');
  const [kind, setKind] = useState<string>(e.kind), [board, setBoard] = useState<string>(e.board ?? '');
  const [prizes, setPrizes] = useState<Prize[]>(e.rewards.map((r: any, key: number) => ({ key, from: r.from, to: r.to, item: `${r.kind}:${r.itemId}`, days: r.days ?? '' })));
  const usual = options.data?.usual;
  // A new event begins with the gold, silver and bronze event badges for 30 days; they can be changed or removed.
  useEffect(() => { if (!item && usual) setPrizes(usual.map((u: any, key: number) => ({ key, from: u.place, to: u.place, item: `badges:${u.id}`, days: 30 }))); }, [item, usual]);
  const set = (key: number, change: Partial<Prize>) => setPrizes(prizes.map((p) => (p.key === key ? { ...p, ...change } : p)));
  return (
    <Modal title={item ? `Edit event: ${item.title}` : 'New event'} onClose={onClose}>
      <Loaded state={options}>{(o) => {
        // A prize that was switched off meanwhile is still offered where it is in use.
        const items = [...o.items, ...e.rewards.filter((r: any) => !o.items.some((x: any) => x.kind === r.kind && x.id === r.itemId)).map((r: any) => ({ kind: r.kind, id: r.itemId, name: r.name }))];
        return (
          <ActionForm submit={item ? 'Save event' : 'Save as draft'} onCancel={onClose} onSubmit={async (f) => {
            const body = {
              title: f.get('title') as string, titleUr: f.get('titleUr') as string, description: f.get('description') as string, descriptionUr: f.get('descriptionUr') as string, bannerId: (f.get('bannerId') as string) || null,
              repeats: REPEATS.includes(kind) && f.get('repeats') === 'on',
              ...(fixed ? { kind: e.kind, board: e.board, startsAt: e.startsAt, endsAt: e.endsAt, rules: e.rules, rewards: e.rewards.map(({ from, to, kind: k, itemId, days }: any) => ({ from, to, kind: k, itemId, days })) } : {
                kind, board: board || null, startsAt: fromField(f.get('startsAt')), endsAt: fromField(f.get('endsAt')),
                rules: { ...(ofGames(board) ? { categories: [], games: f.getAll('game') } : { categories: board ? f.getAll('category') : [] }), minAccountDays: PERSONAL.includes(board) ? Number(f.get('minAccountDays')) : 0, minScore: board ? Number(f.get('minScore')) : 0 },
                rewards: board ? prizes.map((p) => { const [k, itemId] = p.item.split(':'); return { from: p.from, to: p.to, kind: k, itemId, days: p.days || null }; }) : [],
              }),
            };
            onDone(item ? (await api('PUT', `/events/${item.id}`, body), item.id) : (await api('POST', '/events', body)).id);
          }}>
            {fixed && <p className="notice">This event has started, so its dates, rules and rewards are fixed.</p>}
            <label>Title<input name="title" required minLength={3} maxLength={60} defaultValue={e.title} /></label>
            <label>Title in Urdu<input name="titleUr" dir="rtl" maxLength={60} defaultValue={e.titleUr} /></label>
            <label>Description<textarea name="description" rows={3} maxLength={1000} defaultValue={e.description} /></label>
            <label>Description in Urdu<textarea name="descriptionUr" dir="rtl" rows={3} maxLength={1000} defaultValue={e.descriptionUr} /></label>
            {!fixed && <>
              <label>Type<select value={kind} onChange={(x) => { setKind(x.target.value); setBoard(USUAL[x.target.value] ?? 'givers'); }}>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Who competes<select value={board} onChange={(x) => setBoard(x.target.value)}><option value="">Nobody, only an announcement</option>{Object.entries(BOARDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <DateField name="startsAt" label="Starts" value={e.startsAt} /><DateField name="endsAt" label="Ends" value={e.endsAt} />
            </>}
            {REPEATS.includes(kind) && <Check name="repeats" label="Start again by itself after it ends" value={e.repeats} />}
            <label>Banner<select name="bannerId" defaultValue={e.bannerId ?? ''}><option value="">None</option>{o.banners.map((b: any) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></label>
            {!fixed && board && <>
              {ofGames(board) ? <fieldset className="gap-s"><b>Games that count</b> <span className="muted">(none ticked: every game)</span>{Object.entries(RANKED).map(([k, l]) => <label key={k} className="inline"><input type="checkbox" name="game" value={k} defaultChecked={e.rules.games?.includes(k)} />{l}</label>)}</fieldset>
                : <fieldset className="gap-s"><b>Gifts that count</b> <span className="muted">(none ticked: every gift)</span>{o.categories.map((c: any) => <label key={c.key} className="inline"><input type="checkbox" name="category" value={c.key} defaultChecked={e.rules.categories.includes(c.key)} />{c.name}</label>)}</fieldset>}
              {PERSONAL.includes(board) && <label>Account must be this many days old at the start<input name="minAccountDays" type="number" required min={0} max={365} step={1} defaultValue={e.rules.minAccountDays} /></label>}
              <label>{ofPoints(board) ? 'Points' : 'Coins'} needed for a reward<input name="minScore" type="number" required min={0} max={1e12} step={1} defaultValue={e.rules.minScore} /></label>
              <h2>Rewards</h2>
              {!items.length && <p className="muted">No event items yet. In Frames and entrances, make a frame, entrance or badge for &ldquo;Event reward only&rdquo;.</p>}
              {prizes.map((p, i) => (
                <fieldset key={p.key} className="card" aria-label={`Reward ${i + 1}`}>
                  <label>Item<select required value={p.item} onChange={(x) => set(p.key, { item: x.target.value })}><option value="">Choose…</option>{items.map((x: any) => <option key={x.id} value={`${x.kind}:${x.id}`}>{ITEM[x.kind]}: {x.name}</option>)}</select></label>
                  <div className="pair"><label>From place<input type="number" required min={1} max={100} value={p.from || ''} onChange={(x) => set(p.key, { from: Number(x.target.value) })} /></label><label>To place<input type="number" required min={p.from} max={100} value={p.to || ''} onChange={(x) => set(p.key, { to: Number(x.target.value) })} /></label></div>
                  <label>Days (empty: permanent)<input type="number" min={1} max={3650} value={p.days} onChange={(x) => set(p.key, { days: x.target.value ? Number(x.target.value) : '' })} /></label>
                  <button type="button" onClick={() => setPrizes(prizes.filter((x) => x.key !== p.key))}>Remove reward</button>
                </fieldset>
              ))}
              {items.length > 0 && prizes.length < 20 && <button type="button" onClick={() => { const next = Math.min(100, Math.max(0, ...prizes.map((p) => p.to)) + 1); setPrizes([...prizes, { key: Math.max(-1, ...prizes.map((p) => p.key)) + 1, from: next, to: next, item: '', days: '' }]); }}>Add reward</button>}
              {['rooms', 'families', 'agencies'].includes(board) && <p className="muted">The owner receives the reward.</p>}
            </>}
          </ActionForm>
        );
      }}</Loaded>
    </Modal>
  );
}
