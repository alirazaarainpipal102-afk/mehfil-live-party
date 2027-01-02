'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { num, usd, when, words } from '../../../../lib/format';
import { AgencyTerms, FromMonth, readTerms, Reason } from '../../../../lib/partner-forms';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../../lib/ui';
import { hours, monthName, MonthSelect, percent, Progress, thisMonth } from '../../../../lib/work';

type Open = 'approve' | 'reject' | 'suspend' | 'reactivate' | 'terms' | 'edit' | 'add' | { remove: any };
const LABEL = { approve: 'Approve', reject: 'Reject', suspend: 'Suspend', reactivate: 'Reactivate' };
const NEXT: Record<string, (keyof typeof LABEL)[]> = { applied: ['approve', 'reject'], rejected: ['approve'], approved: ['suspend'], suspended: ['reactivate'] };

export default function AgencyPage() {
  const { id } = useParams<{ id: string }>(), can = useCan(), [month, setMonth] = useState(thisMonth), state = useLoad(`/agencies/${id}?month=${month}`);
  const [open, setOpen] = useState<Open | null>(null), [done, setDone] = useState(''), start = useLoad('/host-pay-rules');
  const finish = (m: string) => { setOpen(null); setDone(m); void state.reload(); }, show = (o: Open) => { setDone(''); setOpen(o); }, close = () => setOpen(null);
  return (
    <Loaded state={state}>{(a) => {
      const s = a.report?.stats, decision = typeof open === 'string' && open in LABEL ? (open as keyof typeof LABEL) : null;
      return (
        <>
          <p><Link href="/agencies">← Agencies</Link></p>
          <div className="top"><div><h1>{a.name}</h1><span className="muted">{a.code ? `Agency ID ${a.code}` : 'No ID yet'} · owner <Link href={`/users/${a.ownerId}`}>{a.displayName}</Link> ({a.publicId})</span></div>
            {can('hosts.manage') && <div className="row">{(NEXT[a.status] ?? []).map((x) => <button key={x} className={x === 'suspend' ? 'danger' : undefined} onClick={() => show(x)}>{LABEL[x]}</button>)}
              {a.approvedAt && <><button onClick={() => show('terms')}>Commission and target</button><button onClick={() => show('edit')}>Edit</button></>}{a.status === 'approved' && <button onClick={() => show('add')}>Add member</button>}</div>}</div>
          {done && <p className="notice good" role="status">{done}</p>}
          <div className="two gap">
            <div className="card"><h2>Agency</h2><dl>
              <dt>Status</dt><dd><Status value={a.status} />{a.blocked && <> <span className="muted">the owner’s user account is blocked</span></>}</dd>
              {a.reason && <><dt>Last decision</dt><dd>{a.reason}{a.decidedBy && <><br /><span className="muted">{a.decidedBy}</span></>}</dd></>}
              <dt>Applied</dt><dd>{when(a.appliedAt)}</dd><dt>Approved</dt><dd>{when(a.approvedAt)}</dd><dt>Contact</dt><dd>{a.contact || '—'}</dd></dl></div>
            {s && <div className="card"><div className="top"><h2 style={{ margin: 0 }}>{monthName(a.report.month)}</h2><div className="row"><MonthSelect value={month} onChange={setMonth} /></div></div>
              <Progress label="Gift earnings of its hosts" value={s.giftEarnings} target={s.monthlyTarget} show={num} none="No target set" />
              <dl className="gap"><dt>Rank</dt><dd>{s.rank} of {s.of}</dd><dt>Commission</dt><dd>{percent(s.commissionBps)}{s.targetRequired && ', only if the target is met'}</dd><dt>Commission so far</dt><dd>{num(s.commission)}</dd>{s.hostBonus > 0 && <><dt>Given to its hosts</dt><dd>{num(s.hostBonus)}, leaves {num(s.net)}</dd></>}
                <dt>Its target for hosts</dt><dd>{a.plan ? `${hours(a.plan.minMinutes)} and ${num(a.plan.minGiftEarnings)} gift earnings; ${percent(a.plan.shareBps)} of the commission on their gifts` : 'None set by the agency'}</dd></dl></div>}
          </div>
          {a.report && <>
            <h2>Members in {monthName(a.report.month)}</h2>
            <Table head={['Member', 'Role', 'Time on mic', 'Gift earnings', 'Joined', '']} empty="No members.">{a.report.members.map((m: any) => (
              <tr key={m.userId}><td>{m.hostStatus ? <Link href={`/hosts/${m.userId}`}>{m.displayName}</Link> : <Link href={`/users/${m.userId}`}>{m.displayName}</Link>}<br /><span className="muted">{m.publicId}</span></td><td>{m.current ? words(m.role) : 'Left'}</td>
                <td className="n">{hours(m.minutes)}</td><td className="n">{num(m.giftEarnings)}</td><td>{when(m.joinedAt)}</td><td>{can('hosts.manage') && m.current && m.role !== 'owner' && <button aria-label={`Remove ${m.displayName}`} onClick={() => show({ remove: m })}>Remove</button>}</td></tr>))}</Table>
            <h2>Commission payments</h2>
            <Table head={['Month', 'Gift earnings', 'Rate', 'Commission', 'Payment']} empty="Nothing prepared yet.">{a.report.history.map((h: any) => <tr key={h.month}><td>{monthName(h.month)}</td><td className="n">{num(h.giftEarnings)}</td><td className="n">{percent(h.commissionBps)}</td><td className="n">{num(h.amount)}</td><td><Status value={h.status} /> {h.paidAt && when(h.paidAt)}</td></tr>)}</Table>
          </>}
          {a.terms.length > 0 && <><h2>Commission and target history</h2><Table head={['From', 'Commission', 'Target', 'Target required', 'Set by']} empty="None.">{a.terms.map((t: any) => <tr key={t.from}><td>{monthName(t.from)}</td><td className="n">{percent(t.commissionBps)}</td><td className="n">{t.monthlyTarget ? num(t.monthlyTarget) : 'None'}</td><td>{t.targetRequired ? 'Yes' : 'No'}</td><td>{t.setBy}, {when(t.setAt)}</td></tr>)}</Table></>}
          {a.withdrawals && <><h2>Owner’s withdrawals</h2><Table head={['Requested', 'Earnings', 'Value', 'Channel', 'Status']} empty="No withdrawal requests.">{a.withdrawals.map((w: any) => <tr key={w.id}><td>{when(w.createdAt)}</td><td className="n">{num(w.earnings)}</td><td className="n">{usd(w.usdCents)}</td><td>{words(w.channel)}</td><td><Status value={w.status} /></td></tr>)}</Table></>}

          {decision && <Modal title={`${LABEL[decision]}: ${a.name}`} onClose={close}><ActionForm submit={LABEL[decision]} danger={decision === 'reject' || decision === 'suspend'} onCancel={close} onSubmit={async (f) => {
            const code = ((f.get('code') as string) ?? '').trim();
            await api('POST', `/agencies/${id}/decision`, { action: decision, reason: f.get('reason') as string, ...(decision === 'approve' && { terms: readTerms(f), ...(code && { code }) }) });
            finish(`Done: ${LABEL[decision].toLowerCase()}.`);
          }}>{decision === 'approve' && <><label>Agency ID (empty: chosen for you)<input name="code" pattern="[A-Za-z0-9]{3,12}" title="3 to 12 letters and digits" defaultValue={a.code ?? ''} /></label><AgencyTerms terms={start.data && { commissionBps: start.data.defaults.commissionBps, monthlyTarget: start.data.defaults.agencyTarget, targetRequired: false }} key={start.data ? 'ready' : 'wait'} /></>}
            <Reason label={decision === 'reject' || decision === 'suspend' ? 'Reason (the owner will see this)' : 'Reason'} /></ActionForm></Modal>}
          {open === 'terms' && <Modal title="Commission and target" onClose={close}><ActionForm submit="Save" onCancel={close} onSubmit={async (f) => { await api('PUT', `/agencies/${id}/terms`, { terms: readTerms(f), from: f.get('from') as string, reason: f.get('reason') as string }); finish('Commission and target saved.'); }}>
            <FromMonth label="In force from" /><AgencyTerms terms={a.terms[0]} /><p className="muted">Finished months keep the numbers they had.</p><Reason /></ActionForm></Modal>}
          {open === 'edit' && <Modal title={`Edit: ${a.name}`} onClose={close}><ActionForm submit="Save" onCancel={close} onSubmit={async (f) => {
            const owner = Number(f.get('owner'));
            await api('PUT', `/agencies/${id}`, { name: f.get('name') as string, code: f.get('code') as string, ...(owner !== a.publicId && { ownerPublicId: owner }), reason: f.get('reason') as string }); finish('Agency saved.');
          }}><label>Agency name<input name="name" required minLength={3} maxLength={40} defaultValue={a.name} /></label><label>Agency ID<input name="code" required pattern="[A-Za-z0-9]{3,12}" title="3 to 12 letters and digits" defaultValue={a.code} /></label>
            <label>Owner: user ID number<input name="owner" type="number" min={1} required defaultValue={a.publicId} /></label><p className="muted">A new owner receives all commission not paid yet, and the old owner leaves the agency.</p><Reason /></ActionForm></Modal>}
          {open === 'add' && <Modal title="Add member" onClose={close}><ActionForm submit="Add" onCancel={close} onSubmit={async (f) => {
            const q = (f.get('who') as string).trim(), found = (await api('GET', `/users?q=${encodeURIComponent(q)}`)).users.find((u: any) => String(u.publicId) === q);
            if (!found) throw new Error('No user has this ID number.');
            await api('PUT', `/hosts/${found.id}/agency`, { agencyId: id, role: f.get('role') as string, reason: f.get('reason') as string }); finish(`${found.displayName} added.`);
          }}><label>User ID number<input name="who" inputMode="numeric" pattern="[0-9]+" required /></label><label>Role<select name="role"><option value="host">Host (must be approved)</option><option value="manager">Manager</option></select></label>
            <p className="muted">Someone in another agency is moved here.</p><Reason /></ActionForm></Modal>}
          {open && typeof open === 'object' && <Modal title={`Remove: ${open.remove.displayName}`} onClose={close}><ActionForm submit="Remove" danger onCancel={close} onSubmit={async (f) => { await api('PUT', `/hosts/${open.remove.userId}/agency`, { agencyId: null, reason: f.get('reason') as string }); finish(`${open.remove.displayName} removed.`); }}>
            <p className="muted">What they earned for the agency until now still counts.</p><Reason /></ActionForm></Modal>}
        </>
      );
    }}</Loaded>
  );
}
