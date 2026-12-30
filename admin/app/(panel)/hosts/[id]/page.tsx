'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { DayChart } from '../../../../lib/chart';
import { num, usd, when, words } from '../../../../lib/format';
import { HostTargets, readTargets, Reason } from '../../../../lib/partner-forms';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../../lib/ui';
import { hours, monthName, MonthSelect, Progress, thisMonth } from '../../../../lib/work';

const LABEL = { approve: 'Approve', reject: 'Reject', suspend: 'Suspend', reactivate: 'Reactivate' };
const NEXT: Record<string, (keyof typeof LABEL)[]> = { applied: ['approve', 'reject'], rejected: ['approve'], approved: ['suspend'], suspended: ['reactivate'] };

function Agency({ host, onClose, onDone }: { host: any; onClose: () => void; onDone: () => void }) {
  const list = useLoad('/agencies?status=approved&limit=100');
  return (
    <Modal title={`Agency: ${host.displayName}`} onClose={onClose}>
      <Loaded state={list}>{(d) => (
        <ActionForm submit="Save" onCancel={onClose} onSubmit={async (f) => { await api('PUT', `/hosts/${host.userId}/agency`, { agencyId: (f.get('agency') as string) || null, ...(f.get('agency') && { role: f.get('role') as string }), reason: f.get('reason') as string }); onDone(); }}>
          <label>Agency<select name="agency" defaultValue={host.agencyId ?? ''}><option value="">No agency</option>{d.agencies.map((a: any) => <option key={a.id} value={a.id}>{a.name} ({a.code})</option>)}</select></label>
          <label>Role<select name="role" defaultValue={host.agencyRole === 'manager' ? 'manager' : 'host'}><option value="host">Host</option><option value="manager">Manager (runs the agency’s hosts, earns it no commission)</option></select></label>
          <p className="muted">Gifts received before this moment stay with the previous agency.</p><Reason />
        </ActionForm>
      )}</Loaded>
    </Modal>
  );
}

export default function HostPage() {
  const { id } = useParams<{ id: string }>(), can = useCan(), [month, setMonth] = useState(thisMonth), state = useLoad(`/hosts/${id}?month=${month}`);
  const [open, setOpen] = useState<keyof typeof LABEL | 'targets' | 'agency' | null>(null), [done, setDone] = useState('');
  const finish = (m: string) => { setOpen(null); setDone(m); void state.reload(); }, show = (o: typeof open) => { setDone(''); setOpen(o); };
  return (
    <Loaded state={state}>{(h) => {
      const s = h.report?.stats;
      return (
        <>
          <p><Link href="/hosts">← Hosts</Link></p>
          <div className="top"><div><h1>{h.displayName}{h.verified && ' ✓'}</h1><span className="muted">@{h.username} · <Link href={`/users/${id}`}>ID {h.publicId}</Link></span></div>
            {can('hosts.manage') && <div className="row">{(NEXT[h.status] ?? []).map((a) => <button key={a} className={a === 'suspend' ? 'danger' : undefined} onClick={() => show(a)}>{LABEL[a]}</button>)}
              <button onClick={() => show('targets')}>Set targets</button>{h.status === 'approved' && h.agencyRole !== 'owner' && <button onClick={() => show('agency')}>Change agency</button>}</div>}</div>
          {done && <p className="notice good" role="status">{done}</p>}
          <div className="two gap">
            <div className="card"><h2>Host account</h2><dl>
              <dt>Status</dt><dd><Status value={h.status} />{h.blocked && <> <Status value="suspended" /> <span className="muted">user account is blocked</span></>}</dd>
              {h.reason && <><dt>Last decision</dt><dd>{h.reason}{h.decidedBy && <><br /><span className="muted">{h.decidedBy}</span></>}</dd></>}
              <dt>Applied</dt><dd>{when(h.appliedAt)}</dd><dt>Approved</dt><dd>{when(h.approvedAt)}</dd>
              <dt>Agency</dt><dd>{h.agencyId ? <><Link href={`/agencies/${h.agencyId}`}>{h.agencyName}</Link> ({h.agencyRole})</> : 'None'}</dd>
              <dt>Age</dt><dd>{h.ageKnown ? '18 or older by the profile' : 'Not in the profile; stated as 18 or older when applying'}</dd>{h.about && <><dt>About</dt><dd>{h.about}</dd></>}
            </dl></div>
            {s && <div className="card"><div className="top"><h2 style={{ margin: 0 }}>{monthName(h.report.month)}</h2><div className="row"><MonthSelect value={month} onChange={setMonth} /></div></div>
              <Progress label="Time on microphone" value={s.minutes} target={h.targetMinutes} show={hours} none="No target set" /><Progress label="Gift earnings" value={s.giftEarnings} target={h.targetEarnings} show={num} none="No target set" />
              <dl className="gap"><dt>Rank</dt><dd>{s.rank} of {s.of}</dd><dt>Days worked</dt><dd>{s.days}</dd><dt>Gifts received</dt><dd>{num(s.gifts)}</dd><dt>Salary</dt><dd>{num(s.salary)}{s.ruleName && ` (${s.ruleName})`}</dd><dt>Bonus</dt><dd>{num(s.bonus)} ({s.daysMet} days, {s.weeksMet} weeks)</dd><dt>From the agency</dt><dd>{num(s.agencyBonus)}</dd><dt>Together</dt><dd>{num(s.reward)}</dd>
                <dt>Today</dt><dd>{hours(h.report.now.day.minutes)}, {num(h.report.now.day.giftEarnings)} gift earnings</dd><dt>This week</dt><dd>{hours(h.report.now.week.minutes)}, {num(h.report.now.week.giftEarnings)} gift earnings</dd></dl></div>}
          </div>
          {h.report && <>
            <div className="two gap"><DayChart title="Minutes on microphone per day" rows={h.report.daily.map((d: any) => ({ day: d.day, n: d.minutes }))} value={hours} /><DayChart title="Gift earnings per day" rows={h.report.daily.map((d: any) => ({ day: d.day, n: d.giftEarnings }))} value={num} /></div>
            <h2>Months</h2>
            <Table head={['Month', 'Time on mic', 'Gift earnings', 'Reward', 'Payment']} empty="No finished work yet.">{h.report.history.map((m: any) => <tr key={m.month}><td>{monthName(m.month)}</td><td className="n">{hours(m.minutes)}</td><td className="n">{num(m.giftEarnings)}</td><td className="n">{m.reward ? num(m.reward) : '—'}</td><td>{m.status ? <><Status value={m.status} /> {m.paidAt && when(m.paidAt)}</> : '—'}</td></tr>)}</Table>
          </>}
          <h2>Agencies</h2>
          <Table head={['Agency', 'Role', 'Joined', 'Left']} empty="Never in an agency.">{h.agencies.map((a: any, i: number) => <tr key={i}><td>{a.name}</td><td>{words(a.role)}</td><td>{when(a.joinedAt)}</td><td>{when(a.leftAt)}</td></tr>)}</Table>
          {h.withdrawals && <><h2>Withdrawals</h2><Table head={['Requested', 'Earnings', 'Value', 'Channel', 'Status']} empty="No withdrawal requests.">{h.withdrawals.map((w: any) => <tr key={w.id}><td>{when(w.createdAt)}</td><td className="n">{num(w.earnings)}</td><td className="n">{usd(w.usdCents)}</td><td>{words(w.channel)}</td><td><Status value={w.status} /></td></tr>)}</Table></>}
          {open === 'agency' && <Agency host={h} onClose={() => setOpen(null)} onDone={() => finish('Agency saved.')} />}
          {open === 'targets' && <Modal title={`Targets: ${h.displayName}`} onClose={() => setOpen(null)}><ActionForm submit="Save targets" onCancel={() => setOpen(null)} onSubmit={async (f) => { await api('PUT', `/hosts/${id}/targets`, { ...readTargets(f), reason: f.get('reason') as string }); finish('Targets saved.'); }}>
            <p className="muted">Targets show progress to the host. Pay follows the pay rules, not these.</p><HostTargets minutes={h.targetMinutes} earnings={h.targetEarnings} /><Reason /></ActionForm></Modal>}
          {open && open in LABEL && <Modal title={`${LABEL[open as 'approve']}: ${h.displayName}`} onClose={() => setOpen(null)}><ActionForm submit={LABEL[open as 'approve']} danger={open === 'reject' || open === 'suspend'} onCancel={() => setOpen(null)} onSubmit={async (f) => { await api('POST', `/hosts/${id}/decision`, { action: open, reason: f.get('reason') as string }); finish(`Done: ${LABEL[open as 'approve'].toLowerCase()}.`); }}>
            <Reason label={open === 'reject' || open === 'suspend' ? 'Reason (the host will see this)' : 'Reason'} /></ActionForm></Modal>}
        </>
      );
    }}</Loaded>
  );
}
