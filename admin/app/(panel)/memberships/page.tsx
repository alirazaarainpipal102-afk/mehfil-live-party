'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { Check, optional } from '../../../lib/content';
import { num, when } from '../../../lib/format';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../lib/ui';

type Track = 'vip' | 'svip';
const NAME: Record<Track, string> = { vip: 'VIP', svip: 'SVIP' };
const given = (l: any) => [l.privileges.goldName && 'name colour', l.privileges.listFirst && 'first in the list', l.privileges.enterFullRooms && 'full rooms', l.privileges.extraModerators > 0 && `${l.privileges.extraModerators} more moderators`,
  l.privileges.invisibleEntry && 'invisible entry', l.privileges.kickProtection && 'kick protection', l.privileges.globalEntryBanner && 'entry banner in every room'].filter(Boolean).join(', ');
const needs = (l: any) => [l.requiredSpend > 0 && `${num(l.requiredSpend)} coins spent`, l.requiresPrevious && `level ${l.level - 1} first`, l.eligibility?.minVipLevel > 0 && `VIP ${l.eligibility.minVipLevel}`, l.eligibility?.goldenGlory && 'Golden Glory'].filter(Boolean).join(', ');

function Pick({ name, label, value, list }: { name: string; label: string; value: string | null; list: any[] }) {
  return <label>{label}<select name={name} defaultValue={value ?? ''}><option value="">None</option>{list.filter((d) => d.active || d.id === value).map((d) => <option key={d.id} value={d.id}>{d.name}{d.assetUrl ? '' : ' (no art yet)'}{d.active ? '' : ' (off)'}</option>)}</select></label>;
}

function LevelForm({ track, l, d, onClose, onDone }: { track: Track; l: any; d: any; onClose: () => void; onDone: (m: string) => void }) {
  const [renewable, setRenewable] = useState<boolean>(l.renewable), label = `${NAME[track]} ${l.level}`;
  return (
    <Modal title={`Set up ${label}`} onClose={onClose}>
      <ActionForm submit="Save level" onCancel={onClose} onSubmit={async (f) => {
        const on = (k: string) => f.get(k) === 'on', id = (k: string) => (f.get(k) as string) || null;
        await api('PUT', `/memberships/levels/${track}/${l.level}`, {
          name: f.get('name') as string, enabled: on('enabled'), priceCoins: optional(f.get('priceCoins')), durationDays: Number(f.get('durationDays')),
          renewable, renewalPriceCoins: renewable ? optional(f.get('renewalPriceCoins')) : null, renewalGraceDays: renewable ? Number(f.get('renewalGraceDays')) : 0,
          requiredSpend: Number(f.get('requiredSpend')), requiresPrevious: on('requiresPrevious'), frameId: id('frameId'), badgeId: id('badgeId'), entranceId: id('entranceId'), bubbleId: id('bubbleId'),
          privileges: { goldName: on('goldName'), listFirst: on('listFirst'), enterFullRooms: on('enterFullRooms'), extraModerators: Number(f.get('extraModerators')), invisibleEntry: on('invisibleEntry'), kickProtection: on('kickProtection'), globalEntryBanner: on('globalEntryBanner') },
          ...(track === 'svip' && { eligibility: { minVipLevel: Number(f.get('minVipLevel')), goldenGlory: on('goldenGlory') } }), reason: f.get('reason') as string,
        });
        onDone(`Saved: ${label}.`);
      }}>
        <div className="pair">
          <label>Name<input name="name" required maxLength={20} defaultValue={l.name} /></label>
          <label>Days it lasts<input name="durationDays" type="number" required min={1} max={3650} step={1} defaultValue={l.durationDays} /></label>
          <label>Price in coins<input name="priceCoins" type="number" min={1} max={1e12} step={1} defaultValue={l.priceCoins ?? ''} /></label>
          {renewable && <label>Renewal price (empty: same)<input name="renewalPriceCoins" type="number" min={1} max={1e12} step={1} defaultValue={l.renewalPriceCoins ?? ''} /></label>}
        </div>
        <label className="inline"><input type="checkbox" checked={renewable} onChange={(e) => setRenewable(e.target.checked)} />Members can renew before it ends</label>
        {renewable && <label>Days after the end when the renewal price still counts<input name="renewalGraceDays" type="number" required min={0} max={365} step={1} defaultValue={l.renewalGraceDays} /></label>}
        <h2 className="actions-start">Conditions to join</h2>
        <label>Coins spent in the app so far (0: none)<input name="requiredSpend" type="number" required min={0} max={1e12} step={1} defaultValue={l.requiredSpend} /></label>
        {l.level > 1 && <Check name="requiresPrevious" label={`Must hold ${NAME[track]} ${l.level - 1} first`} value={l.requiresPrevious} />}
        {track === 'svip' && <><label>Lowest VIP level (0: none)<input name="minVipLevel" type="number" required min={0} max={10} step={1} defaultValue={l.eligibility.minVipLevel} /></label>
          <Check name="goldenGlory" label="Must have a complete Golden Glory collection" value={l.eligibility.goldenGlory} /></>}
        <h2 className="actions-start">What members get</h2>
        <Pick name="frameId" label="Frame" value={l.frameId} list={d.frames} />
        <Pick name="badgeId" label="Badge" value={l.badgeId} list={d.badges} />
        <Pick name="entranceId" label="Entrance effect" value={l.entranceId} list={d.entrances} />
        <Pick name="bubbleId" label="Chat bubble" value={l.bubbleId} list={d.bubbles} />
        <Check name="goldName" label="Name in the colour of the level" value={l.privileges.goldName} />
        <Check name="listFirst" label="First among the guests in a room's list" value={l.privileges.listFirst} />
        <Check name="enterFullRooms" label="May enter full rooms" value={l.privileges.enterFullRooms} />
        <label>Extra moderators in their own room<input name="extraModerators" type="number" required min={0} max={50} step={1} defaultValue={l.privileges.extraModerators} /></label>
        <Check name="invisibleEntry" label="May come into rooms without being announced" value={l.privileges.invisibleEntry} />
        <Check name="kickProtection" label="Cannot be kicked from a room" value={l.privileges.kickProtection} />
        <Check name="globalEntryBanner" label="Entry is shown in every room" value={l.privileges.globalEntryBanner} />
        <p className="muted">Price, days and items apply to later purchases. Privileges change at once for everybody who holds this level.</p>
        <Check name="enabled" label="On sale in the app" value={l.enabled} />
        <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>
      </ActionForm>
    </Modal>
  );
}

function Levels({ track }: { track: Track }) {
  const state = useLoad('/memberships/levels'), [editing, setEditing] = useState<any>(null), [done, setDone] = useState('');
  return (
    <>
      {done && <p className="notice good" role="status">{done}</p>}
      <Loaded state={state}>{(d) => {
        const item = (list: any[], id: string | null) => list.find((x) => x.id === id)?.name, rows: any[] = d[track];
        return (
          <>
            {rows.every((l) => !l.enabled) && <p className="notice">No {NAME[track]} level is on sale. Set a price and benefits, then tick “On sale in the app”.</p>}
            <Table head={['Level', 'Price', 'Lasts', 'Conditions', 'Members get', 'Members', 'Coins paid', 'Status', '']} empty="">
              {rows.map((l) => (
                <tr key={l.level}><td>{l.name}</td><td className="n">{l.priceCoins ? num(l.priceCoins) : 'Not set'}{l.renewalPriceCoins && <><br /><span className="muted">renewal {num(l.renewalPriceCoins)}</span></>}</td><td>{l.durationDays} days</td><td>{needs(l) || '—'}</td>
                  <td>{[item(d.frames, l.frameId), item(d.badges, l.badgeId), item(d.entrances, l.entranceId), item(d.bubbles, l.bubbleId), given(l)].filter(Boolean).join(', ') || '—'}</td><td className="n">{num(l.members)}</td><td className="n">{num(l.coinsPaid)}</td><td><Status value={l.enabled ? 'on' : 'off'} /></td>
                  <td><button aria-label={`Set up ${NAME[track]} ${l.level}`} onClick={() => { setDone(''); setEditing(l); }}>Set up</button></td></tr>
              ))}
            </Table>
            {editing && <LevelForm track={track} l={editing} d={d} onClose={() => setEditing(null)} onDone={(m) => { setEditing(null); setDone(m); void state.reload(); }} />}
          </>
        );
      }}</Loaded>
    </>
  );
}

function GiveForm({ onClose, onDone }: { onClose: () => void; onDone: (m: string) => void }) {
  const [requestId] = useState(() => crypto.randomUUID());
  return (
    <Modal title="Give VIP or SVIP" onClose={onClose}>
      <ActionForm submit="Give" onCancel={onClose} onSubmit={async (f) => {
        const [track, level] = (f.get('level') as string).split(' ') as [Track, string];
        await api('POST', '/memberships/grants', { publicId: Number(f.get('publicId')), track, level: Number(level), days: Number(f.get('days')), reason: f.get('reason') as string, requestId });
        onDone(`Given: ${NAME[track]} ${level} to user ${f.get('publicId')}.`);
      }}>
        <label>User ID<input name="publicId" type="number" required min={1} step={1} /></label>
        <label>Level<select name="level">{(['vip', 'svip'] as const).flatMap((t) => Array.from({ length: 10 }, (_, i) => <option key={t + i} value={`${t} ${i + 1}`}>{NAME[t]} {i + 1}</option>))}</select></label>
        <label>Days<input name="days" type="number" required min={1} max={3650} step={1} defaultValue={30} /></label>
        <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>
        <p className="muted">No coins are taken. The person gets the frame, badge, entrance and bubble of the level and a notification. Your name and reason are kept.</p>
      </ActionForm>
    </Modal>
  );
}

function Members() {
  const can = useCan(), [q, setQ] = useState(''), [track, setTrack] = useState(''), [show, setShow] = useState('active'), [page, setPage] = useState(1);
  const [giving, setGiving] = useState(false), [ending, setEnding] = useState<any>(null), [done, setDone] = useState('');
  const state = useLoad(`/memberships/members?${new URLSearchParams({ q, state: show, page: String(page), ...(track && { track }) })}`);
  const pick = (f: () => void) => { f(); setPage(1); };
  const finish = (m: string) => { setGiving(false); setEnding(null); setDone(m); void state.reload(); };
  return (
    <>
      {done && <p className="notice good" role="status">{done}</p>}
      <div className="row gap-s">
        <input aria-label="Search members" placeholder="Name or user ID" value={q} onChange={(e) => pick(() => setQ(e.target.value))} />
        <select aria-label="VIP or SVIP" value={track} onChange={(e) => pick(() => setTrack(e.target.value))}><option value="">VIP and SVIP</option><option value="vip">VIP</option><option value="svip">SVIP</option></select>
        <select aria-label="State" value={show} onChange={(e) => pick(() => setShow(e.target.value))}><option value="active">Members now</option><option value="ended">Ended</option><option value="all">All</option></select>
        <button className="primary" onClick={() => { setDone(''); setGiving(true); }}>Give VIP or SVIP</button>
      </div>
      <Loaded state={state}>{(d) => (
        <>
          <Table head={['User', 'Level', 'From', 'To', 'Paid', 'State', '']} empty="No memberships here.">
            {d.rows.map((m: any) => <tr key={m.id}><td>{can('inventory.read') ? <Link href={`/bags/${m.userId}`}>{m.displayName}</Link> : m.displayName}<br /><span className="muted">@{m.username} · {m.publicId}</span></td><td>{NAME[m.track as Track]} {m.level}</td><td>{when(m.startsAt)}</td><td>{when(m.endsAt)}</td><td className="n">{m.givenBy ? <>Given<br /><span className="muted">{m.givenBy}: {m.givenBecause}</span></> : num(m.coins ?? 0)}</td><td><Status value={m.state} /></td><td>{m.givenBy && m.state !== 'ended' && <button className="danger" aria-label={`End ${NAME[m.track as Track]} ${m.level} of ${m.displayName}`} onClick={() => { setDone(''); setEnding(m); }}>End</button>}</td></tr>)}
          </Table>
          <div className="row">{page > 1 && <button onClick={() => setPage(page - 1)}>Newer</button>}{d.total > page * 25 && <button onClick={() => setPage(page + 1)}>Older</button>}<span className="muted">{num(d.total)} periods</span></div>
        </>
      )}</Loaded>
      {giving && <GiveForm onClose={() => setGiving(false)} onDone={finish} />}
      {ending && <Modal title={`End ${NAME[ending.track as Track]} ${ending.level} of ${ending.displayName}`} onClose={() => setEnding(null)}>
        <ActionForm danger submit="End now" onCancel={() => setEnding(null)} onSubmit={async (f) => { await api('POST', `/memberships/grants/${ending.id}/end`, { reason: f.get('reason') as string }); finish('Ended.'); }}>
          <p>The level and its items end now. A level that was paid for cannot be ended here.</p>
          <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>
        </ActionForm>
      </Modal>}
    </>
  );
}

export default function Memberships() {
  const [tab, setTab] = useState<Track | 'members'>('vip');
  return (
    <>
      <div className="top"><h1>VIP and SVIP</h1><div className="row" role="group" aria-label="Section">{([['vip', 'VIP levels'], ['svip', 'SVIP levels'], ['members', 'Members']] as const).map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div></div>
      {tab === 'members' ? <Members /> : <Levels key={tab} track={tab} />}
    </>
  );
}
