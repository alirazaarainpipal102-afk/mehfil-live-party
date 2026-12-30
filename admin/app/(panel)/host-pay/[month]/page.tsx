'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { downloadCsv, num, when } from '../../../../lib/format';
import { Reason } from '../../../../lib/partner-forms';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../../lib/ui';
import { hours, monthName, percent } from '../../../../lib/work';

export default function PayMonth() {
  const { month } = useParams<{ month: string }>(), can = useCan(), state = useLoad(`/payroll/${month}`), [open, setOpen] = useState<'prepare' | 'pay' | { line: any } | null>(null), [done, setDone] = useState('');
  const finish = (m: string) => { setOpen(null); setDone(m); void state.reload(); }, close = () => setOpen(null), show = (o: typeof open) => { setDone(''); setOpen(o); };
  return (
    <Loaded state={state}>{(d) => (
      <>
        <p><Link href="/host-pay">← Host pay</Link></p>
        <div className="top"><h1>{monthName(d.month)}</h1><div className="row">
          {can('hosts.manage') && d.finished && <button className={d.prepared ? undefined : 'primary'} onClick={() => show('prepare')}>{d.prepared ? 'Prepare again' : 'Prepare'}</button>}
          {d.lines.length > 0 && <button onClick={() => downloadCsv(`mehfil-host-pay-${d.month}`, d.lines.map((l: any) => ({ type: l.kind, agency: l.agencyName, payeeId: l.publicId, payee: l.displayName, minutes: l.minutes, giftEarnings: l.giftEarnings, rule: l.ruleName, bonus: l.bonus, daysMet: l.daysMet, weeksMet: l.weeksMet, agencyBonus: l.agencyBonus, commissionPercent: l.commissionBps === null ? null : l.commissionBps / 100, amount: l.amount, status: l.status, paidAt: l.paidAt, transaction: l.transactionId })))}>Download (CSV)</button>}
          {d.mayPay && d.totals.ready > 0 && <button className="primary" onClick={() => show('pay')}>Pay {num(d.totals.ready)}</button>}</div></div>
        {done && <p className="notice good" role="status">{done}</p>}
        {!d.finished && <p className="notice">This month has not finished.</p>}
        {d.finished && !d.prepared && <p className="notice">Not prepared yet. Preparing works out every reward and commission from the records. It pays nothing.</p>}
        {d.prepared && <>
          <div className="tiles">{([['Ready to pay', d.totals.ready], ['Held', d.totals.held], ['Paid', d.totals.paid]] as const).map(([l, v]) => <div className="tile" key={l}><span>{l}</span><strong className="long">{num(v)}</strong></div>)}</div>
          <p className="muted">Prepared by {d.prepared.preparedBy}, {when(d.prepared.preparedAt)}. Amounts are Eligible Earnings.</p>
          {d.totals.ready > 0 && !d.mayPay && <p className="notice">{can('wallets.approve') ? 'This month is large, so a different administrator must pay it.' : 'An administrator with finance approval pays this.'}</p>}
          <Table head={['Paid to', 'For', 'Work', 'Amount', 'Status', '']} empty="No reward or commission is due for this month.">{d.lines.map((l: any) => (
            <tr key={l.id}><td>{l.displayName}<br /><span className="muted">{l.publicId}</span></td><td>{l.kind === 'host' ? <Link href={`/hosts/${l.hostId}`}>{l.ruleName ? `Salary: ${l.ruleName}` : 'Host bonus'}</Link> : <Link href={`/agencies/${l.agencyId}`}>Commission: {l.agencyName}</Link>}</td>
              <td>{l.kind === 'host' ? <>{hours(l.minutes)}<br />{num(l.giftEarnings)} gift earnings<br /><span className="muted">{[l.amount > l.bonus + l.agencyBonus && `salary ${num(l.amount - l.bonus - l.agencyBonus)}`, l.bonus > 0 && `bonus ${num(l.bonus)} (${l.daysMet} days, ${l.weeksMet} weeks)`, l.agencyBonus > 0 && `from the agency ${num(l.agencyBonus)}`].filter(Boolean).join(', ')}</span></> : <>{percent(l.commissionBps)} of {num(l.giftEarnings)}<br /><span className="muted">{l.hosts} {l.hosts === 1 ? 'host' : 'hosts'}{l.agencyBonus > 0 && `, less ${num(l.agencyBonus)} given to them`}</span></>}</td>
              <td className="n">{num(l.amount)}</td><td><Status value={l.status} />{l.holdReason && <><br /><span className="muted">{l.holdReason}</span></>}{l.paidAt && <><br /><span className="muted">{when(l.paidAt)}, {l.paidBy}</span></>}</td>
              <td>{can('hosts.manage') && l.status !== 'paid' && (l.status === 'ready' || l.heldByPerson) && <button aria-label={`${l.status === 'held' ? 'Release' : 'Hold'} ${l.displayName}`} onClick={() => show({ line: l })}>{l.status === 'held' ? 'Release' : 'Hold'}</button>}</td></tr>))}</Table></>}
        {open === 'prepare' && <Modal title={`Prepare ${monthName(d.month)}`} onClose={close}><ActionForm submit="Prepare" onCancel={close} onSubmit={async (f) => { const r = await api('POST', `/payroll/${month}/prepare`, { reason: f.get('reason') as string }); finish(`Prepared: ${num(r.lines)} ${r.lines === 1 ? 'line' : 'lines'}.`); }}><p className="muted">Nothing is paid by this. Lines already paid stay as they are.</p><Reason /></ActionForm></Modal>}
        {open === 'pay' && <Modal title={`Pay ${monthName(d.month)}`} onClose={close}><ActionForm submit={`Pay ${num(d.totals.ready)}`} onCancel={close} onSubmit={async (f) => { const r = await api('POST', `/payroll/${month}/pay`, { expectedTotal: d.totals.ready, reason: f.get('reason') as string }); finish(`Paid ${num(r.total)} to ${num(r.paid)}${r.skipped ? `. ${num(r.skipped)} not paid because they changed meanwhile` : ''}.`); }}>
          <p>{num(d.totals.ready)} Eligible Earnings go to {num(d.lines.filter((l: any) => l.status === 'ready').length)} wallets. This cannot be taken back here; a mistake needs a balance adjustment.</p><Reason label="What did you check?" /></ActionForm></Modal>}
        {open && typeof open === 'object' && <Modal title={`${open.line.status === 'held' ? 'Release' : 'Hold'}: ${open.line.displayName}`} onClose={close}><ActionForm submit={open.line.status === 'held' ? 'Release' : 'Hold'} onCancel={close} onSubmit={async (f) => { await api('POST', `/payroll/lines/${open.line.id}/hold`, { hold: open.line.status !== 'held', reason: f.get('reason') as string }); finish(open.line.status === 'held' ? 'Released.' : 'Held. It will not be paid until released.'); }}><Reason /></ActionForm></Modal>}
      </>
    )}</Loaded>
  );
}
