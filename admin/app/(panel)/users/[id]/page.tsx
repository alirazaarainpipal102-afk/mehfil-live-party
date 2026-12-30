'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { num, when, words } from '../../../../lib/format';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../../lib/ui';

type Action = 'warning' | 'restrict_messaging' | 'restrict_rooms' | 'suspend' | 'ban' | 'lift' | 'verify' | 'unverify';
const LABEL: Record<Action, string> = { warning: 'Send warning', restrict_messaging: 'Restrict messaging', restrict_rooms: 'Restrict rooms', suspend: 'Suspend', ban: 'Ban', lift: 'Lift all blocks', verify: 'Verify account', unverify: 'Remove verification' };
const LENGTHS: [string, number][] = [['1 day', 1], ['3 days', 3], ['7 days', 7], ['30 days', 30], ['90 days', 90]];

function Ledger({ id }: { id: string }) {
  const [unit, setUnit] = useState<'coin' | 'earning'>('coin'), [before, setBefore] = useState<number[]>([]);
  const state = useLoad<any[]>(`/users/${id}/ledger?unit=${unit}&limit=30${before.length ? `&before=${before.at(-1)}` : ''}`);
  return (
    <section>
      <div className="top"><h2>Wallet history</h2><div className="row" role="group" aria-label="Ledger">
        {([['coin', 'Coins'], ['earning', 'Earnings']] as const).map(([u, l]) => <button key={u} aria-pressed={unit === u} onClick={() => { setUnit(u); setBefore([]); }}>{l}</button>)}</div></div>
      <Loaded state={state}>{(rows) => (
        <>
          <Table head={['When', 'Type', 'Account', 'Amount', 'Balance after', 'Reason']} empty="No transactions.">
            {rows.map((r) => <tr key={r.id}><td>{when(r.createdAt)}</td><td>{words(r.type)}</td><td>{words(r.account)}</td><td className="n">{r.amount > 0 ? '+' : ''}{num(r.amount)}</td><td className="n">{num(r.balanceAfter)}</td><td>{r.reason ?? '—'}<br /><span className="muted">{r.transactionId}</span></td></tr>)}
          </Table>
          <div className="row">{before.length > 0 && <button onClick={() => setBefore(before.slice(0, -1))}>Newer</button>}{rows.length === 30 && <button onClick={() => setBefore([...before, rows.at(-1)!.id])}>Older</button>}</div>
        </>
      )}</Loaded>
    </section>
  );
}

function Adjust({ id, name, onClose, onDone }: { id: string; name: string; onClose: () => void; onDone: (m: string) => void }) {
  // One id for the life of the form: pressing twice, or retrying after a lost reply, posts once.
  const [requestId] = useState(() => crypto.randomUUID());
  return (
    <Modal title={`Adjust balance: ${name}`} onClose={onClose}>
      <ActionForm submit="Record adjustment" onCancel={onClose} onSubmit={async (f) => {
        const amount = Number(f.get('amount')) * (f.get('direction') === 'remove' ? -1 : 1);
        const r = await api('POST', '/finance/adjustments', { userId: id, account: f.get('account') as string, amount, reason: f.get('reason') as string, referenceTransaction: f.get('reference') as string, requestId });
        onDone(r.status === 'posted' ? 'Adjustment recorded.' : 'Nothing has changed yet: a second administrator must approve this under Approvals.');
      }}>
        <label>Account<select name="account"><option value="purchased_coins">Purchased Coins</option><option value="eligible_earnings">Eligible Earnings</option></select></label>
        <label>Direction<select name="direction"><option value="add">Add</option><option value="remove">Remove</option></select></label>
        <label>Amount<input name="amount" type="number" min={1} max={1e12} step={1} required /></label>
        <label>Reference transaction<input name="reference" required minLength={3} maxLength={100} placeholder="Payment, ticket or transaction number" /></label>
        <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>
      </ActionForm>
    </Modal>
  );
}

export default function UserPage() {
  const { id } = useParams<{ id: string }>(), can = useCan(), state = useLoad(`/users/${id}`);
  const [action, setAction] = useState<Action | null>(null), [adjusting, setAdjusting] = useState(false), [done, setDone] = useState(''), [version, setVersion] = useState(0);
  const finish = (m: string) => { setAction(null); setAdjusting(false); setDone(m); setVersion((v) => v + 1); void state.reload(); };
  return (
    <Loaded state={state}>{(u) => {
      const now = Date.now(), restricted = [u.messagingBlockedUntil, u.roomsBlockedUntil].some((x) => x && Date.parse(x) > now);
      const actions: Action[] = u.status === 'deleted' ? [] : [
        ...(can('users.verify') ? [u.verifiedAt ? 'unverify' : 'verify'] as Action[] : []),
        ...(can('users.moderate') ? ['warning', 'restrict_messaging', 'restrict_rooms', 'suspend', 'ban', ...(u.blocked || restricted ? ['lift'] : [])] as Action[] : []),
      ];
      return (
        <>
          <p><Link href="/users">← Users</Link></p>
          <div className="top"><div><h1>{u.displayName}{u.verifiedAt && ' ✓'}</h1><span className="muted">@{u.username} · ID {u.publicId}</span></div>
            <div className="row">{actions.map((a) => <button key={a} className={a === 'ban' ? 'danger' : undefined} onClick={() => { setDone(''); setAction(a); }}>{LABEL[a]}</button>)}
              {can('wallets.adjust') && u.status !== 'deleted' && <button onClick={() => { setDone(''); setAdjusting(true); }}>Adjust balance</button>}</div></div>
          {done && <p className="notice good" role="status">{done}</p>}
          <div className="two gap">
            <div className="card"><h2>Account</h2><dl>
              <dt>Status</dt><dd><Status value={u.blocked || u.status === 'active' ? u.status : 'active'} />{u.blocked && u.status !== 'deleted' && <> {u.statusUntil ? `until ${when(u.statusUntil)}` : 'until lifted'}<br /><span className="muted">{u.statusReason}</span></>}</dd>
              {u.messagingBlockedUntil && Date.parse(u.messagingBlockedUntil) > now && <><dt>Messaging</dt><dd>Restricted until {when(u.messagingBlockedUntil)}</dd></>}
              {u.roomsBlockedUntil && Date.parse(u.roomsBlockedUntil) > now && <><dt>Rooms</dt><dd>Restricted until {when(u.roomsBlockedUntil)}</dd></>}
              <dt>Phone</dt><dd>{u.phone ?? '—'}</dd><dt>Sign-in</dt><dd>{[u.phone && 'Phone', ...u.signInProviders.map(words)].filter(Boolean).join(', ') || '—'}</dd>
              <dt>Joined</dt><dd>{when(u.createdAt)}</dd><dt>Last seen</dt><dd>{when(u.lastSeenAt)}</dd><dt>Country</dt><dd>{u.country ?? '—'}</dd><dt>Reports against</dt><dd>{num(u.reportsAgainst)}</dd>
            </dl></div>
            <div className="card"><h2>Activity</h2><dl>
              <dt>Level</dt><dd>{u.level}</dd><dt>VIP</dt><dd>{u.vipLevel ?? 'None'}</dd><dt>SVIP</dt><dd>{u.svipLevel ?? 'None'}</dd><dt>Family</dt><dd>{u.family ?? 'None'}</dd>
              <dt>Gifts sent</dt><dd>{num(u.gifts.sent)}</dd><dt>Gifts received</dt><dd>{num(u.gifts.received)}</dd><dt>Golden Glory</dt><dd>{can('golden_glory.read') ? <Link href={`/golden-glory/${id}`}>{u.goldenGloryGifts} of 10</Link> : `${u.goldenGloryGifts} of 10`}{u.goldenGloryComplete && ' (complete)'}</dd><dt>Room visits</dt><dd>{num(u.roomVisits)}</dd>
            </dl></div>
            {u.wallet && <div className="card"><h2>Wallet</h2><dl><dt>Purchased Coins</dt><dd>{num(u.wallet.purchasedCoins)}</dd><dt>Eligible Earnings</dt><dd>{num(u.wallet.eligibleEarnings)}</dd><dt>Pending Earnings</dt><dd>{num(u.wallet.pendingEarnings)}</dd><dt>Reserved for withdrawal</dt><dd>{num(u.wallet.reservedForWithdrawal)}</dd></dl></div>}
            {u.sessions && <div className="card"><h2>Signed-in devices</h2>{u.sessions.length ? <dl>{u.sessions.map((s: any) => <div key={s.id} style={{ display: 'contents' }}><dt>{s.deviceName || 'Unnamed device'}</dt><dd>{s.ip} · {when(s.lastUsedAt)}</dd></div>)}</dl> : <p className="muted">None.</p>}</div>}
          </div>
          <h2>Moderation history</h2>
          <Table head={['When', 'Action', 'Reason', 'Until', 'By']} empty="No actions so far.">{u.moderation.map((m: any) => <tr key={m.id}><td>{when(m.at)}</td><td>{words(m.action)}</td><td>{m.reason}</td><td>{when(m.until)}</td><td>{m.adminName}</td></tr>)}</Table>
          {u.wallet && <Ledger key={version} id={id} />}
          {adjusting && <Adjust id={id} name={u.displayName} onClose={() => setAdjusting(false)} onDone={finish} />}
          {action && <Modal title={`${LABEL[action]}: ${u.displayName}`} onClose={() => setAction(null)}>
            <ActionForm submit={LABEL[action]} danger={action === 'ban' || action === 'suspend'} onCancel={() => setAction(null)} onSubmit={async (f) => {
              const days = Number(f.get('days') ?? 0);
              await api('POST', `/users/${id}/moderation`, { action, reason: f.get('reason') as string, ...(days && { until: new Date(Date.now() + days * 864e5).toISOString() }) });
              finish(`Done: ${LABEL[action].toLowerCase()}.`);
            }}>
              {['suspend', 'ban', 'restrict_messaging', 'restrict_rooms'].includes(action) && <label>How long<select name="days" defaultValue="7">{LENGTHS.map(([l, d]) => <option key={d} value={d}>{l}</option>)}{(action === 'ban' || action === 'suspend') && <option value="0">{action === 'ban' ? 'Permanent' : 'Until lifted'}</option>}</select></label>}
              <label>{action === 'warning' ? 'Message to the user' : 'Reason'}<textarea name="reason" required minLength={5} maxLength={500} rows={3} /></label>
            </ActionForm>
          </Modal>}
        </>
      );
    }}</Loaded>
  );
}
