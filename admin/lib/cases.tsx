'use client';
import { useState } from 'react';
import { api } from './api';
import { num, pkr, usd, when, words } from './format';
import { Modal, Status, useAdmin, useLoad } from './ui';

/** What tickets and reports have in common. */
export function Pager({ page, total, size = 25, one, many, set }: { page: number; total: number; size?: number; one: string; many: string; set: (p: number) => void }) {
  return (
    <div className="top"><span className="muted">{num(total)} {total === 1 ? one : many}</span>
      {total > size && <div className="row"><button disabled={page === 1} onClick={() => set(page - 1)}>Previous</button><span>Page {page} of {Math.ceil(total / size)}</span><button disabled={page * size >= total} onClick={() => set(page + 1)}>Next</button></div>}
    </div>
  );
}

export function Assignee({ base, path, current, disabled, onDone }: { base: string; path: string; current: { id: string | null; name: string | null }; disabled?: boolean; onDone: () => void }) {
  const me = useAdmin(), staff = useLoad<{ id: string; name: string }[]>(`${base}/staff`), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function give(adminId: string | null) {
    setBusy(true); setError('');
    try { await api('PUT', path, { adminId }); onDone(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  // Somebody who has since lost the role is still shown as the current person.
  const people = [...(staff.data ?? []), ...(current.id && !staff.data?.some((s) => s.id === current.id) ? [{ id: current.id, name: current.name ?? '' }] : [])];
  return (
    <div className="row"><select aria-label="Assigned to" value={current.id ?? ''} disabled={disabled || busy} onChange={(e) => give(e.target.value || null)}><option value="">Nobody</option>{people.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      {current.id !== me.id && people.some((s) => s.id === me.id) && !disabled && <button disabled={busy} onClick={() => give(me.id)}>Take it</button>}
      {(error || staff.error) && <span role="alert">{error || staff.error}</span>}</div>
  );
}

export function Images({ ids }: { ids: string[] }) {
  const [open, setOpen] = useState<string | null>(null), src = (id: string) => `/api/v1/admin/attachments/${id}`;
  if (!ids.length) return null;
  return (
    <div className="shots">{ids.map((id, i) => <button key={id} aria-label={`Open image ${i + 1}`} onClick={() => setOpen(id)}><img src={src(id)} alt={`Image ${i + 1} from the user`} loading="lazy" /></button>)}
      {open && <Modal title="Image" onClose={() => setOpen(null)}><img className="full" src={src(open)} alt="Image from the user" /><div className="actions"><button onClick={() => setOpen(null)}>Close</button></div></Modal>}</div>
  );
}

export function Transaction({ value }: { value: { reference: string; found: any[] } | null }) {
  if (!value) return null;
  return (
    <div className="card"><h2>Transaction reference</h2><p><code>{value.reference}</code></p>
      {value.found.length ? value.found.map((x) => (
        <p key={`${x.type}${x.id}${x.unit ?? ''}${x.amount ?? ''}`}>{words(x.type)} {x.type === 'ledger' ? words(x.status) : <Status value={x.status} />}<br />
          {x.type === 'recharge' && `${num(x.coins)} coins for ${pkr(x.pricePaisa)}`}{x.type === 'withdrawal' && `${num(x.earnings)} earnings, ${usd(x.usdCents)}`}{x.type === 'ledger' && `${x.amount > 0 ? '+' : ''}${num(x.amount)} ${x.unit === 'coin' ? 'coins' : 'earnings'}`}
          <br /><span className="muted">{when(x.createdAt)} · {x.id}</span></p>
      )) : <p className="muted">No record of this user that your role can see has this reference. Check it before you promise anything.</p>}
    </div>
  );
}
