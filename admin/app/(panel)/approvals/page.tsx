'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { num, pkr, when, words } from '../../../lib/format';
import { ActionForm, Loaded, Modal, Table, useAdmin, useCan, useLoad } from '../../../lib/ui';

const what = (r: any): string[] => r.action === 'gift_reversal'
  ? [`Reverse gift: ${r.payload.gift}`, `${num(r.payload.amount)} coins go back to the sender`]
  : r.action === 'seller_stock' ? [`+${num(r.payload.amount)}`, `${words(r.payload.account)}: ${num(r.payload.paidCoins)} bought for ${pkr(r.payload.pricePaisa)}, ${num(r.payload.commissionCoins)} commission`]
  : [`${r.payload.amount > 0 ? '+' : ''}${num(r.payload.amount)}`, words(r.payload.account)];

export default function Approvals() {
  const me = useAdmin(), can = useCan(), [status, setStatus] = useState('pending'), state = useLoad<any[]>(`/finance/approvals?status=${status}`);
  const [deciding, setDeciding] = useState<{ r: any; approve: boolean } | null>(null);
  return (
    <>
      <div className="top"><h1>Approvals</h1><div className="row" role="group" aria-label="Status">{['pending', 'approved', 'rejected'].map((s) => <button key={s} aria-pressed={status === s} onClick={() => setStatus(s)}>{words(s)}</button>)}</div></div>
      <p className="muted">Large balance adjustments, gift reversals and coin seller stock wait here for a second administrator.</p>
      <Loaded state={state}>{(rows) => (
        <Table head={['Requested', 'User', 'Change', 'Reason', status === 'pending' ? 'Decision' : 'Decided']} empty={status === 'pending' ? 'Nothing is waiting.' : 'None.'}>
          {rows.map((r) => (
            <tr key={r.id}><td>{when(r.requestedAt)}<br /><span className="muted">{r.requestedBy}</span></td><td><Link href={`/users/${r.payload.userId}`}>@{r.username}</Link><br /><span className="muted">{r.userPublicId}</span></td>
              <td>{what(r).map((x, i) => i ? <span key={i} className="muted"><br />{x}</span> : x)}</td><td>{r.reason}<br /><span className="muted">Ref: {r.payload.referenceTransaction ?? r.payload.giftTransactionId}</span></td>
              <td>{r.status !== 'pending' ? <>{r.decidedBy}, {when(r.decidedAt)}<br /><span className="muted">{r.decisionNote}</span></>
                : r.requestedById === me.id ? <span className="muted">Someone else must decide</span>
                : can('wallets.approve') ? <div className="row"><button onClick={() => setDeciding({ r, approve: true })}>Approve</button><button onClick={() => setDeciding({ r, approve: false })}>Reject</button></div> : <span className="muted">Waiting</span>}</td></tr>
          ))}
        </Table>
      )}</Loaded>
      {deciding && <Modal title={deciding.approve ? 'Approve this change' : 'Reject this change'} onClose={() => setDeciding(null)}>
        <p>{what(deciding.r).join('. ')}. User: @{deciding.r.username}</p>
        <ActionForm submit={deciding.approve ? 'Approve' : 'Reject'} danger={!deciding.approve} onCancel={() => setDeciding(null)} onSubmit={async (f) => { await api('POST', `/finance/approvals/${deciding.r.id}`, { approve: deciding.approve, note: f.get('note') as string }); setDeciding(null); void state.reload(); }}>
          <label>What did you check?<textarea name="note" required minLength={3} maxLength={500} rows={2} /></label>
        </ActionForm>
      </Modal>}
    </>
  );
}
