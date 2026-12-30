'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { num, pkr, when } from '../../../../lib/format';
import { hundredths, Picture, text, Warn } from '../../../../lib/money';
import { ActionForm, Loaded, Modal, Status, useAdmin, useCan, useLoad } from '../../../../lib/ui';

const Orders = ({ ids }: { ids: string[] }) => <>{ids.map((x, i) => <span key={x}>{i > 0 && ', '}<Link href={`/recharge/${x}`}>order {i + 1}</Link></span>)}</>;
export default function Order() {
  const { id } = useParams<{ id: string }>(), me = useAdmin(), can = useCan(), state = useLoad(`/recharge/orders/${id}`);
  const [action, setAction] = useState<'approve' | 'reject' | 'refund' | null>(null), [done, setDone] = useState('');
  const send = async (body: object) => { const r = await api('POST', `/recharge/orders/${id}/${action}`, body); setAction(null); setDone(r.status === 'needs_second_approval' ? 'First approval recorded. No coins were added yet: a different administrator must approve this large recharge.' : r.status === 'paid' ? 'Approved. The coins are in the wallet.' : `Done: ${r.status}.`); void state.reload(); };
  return (
    <Loaded state={state}>{(o) => {
      const p = o.payments[0], play = p?.method === 'google_play', waiting = o.status === 'under_review', mine = p?.firstApprovedById === me.id;
      return (
        <>
          <p><Link href="/recharge">← Recharge</Link></p>
          <div className="top"><div><h1>{num(o.coins + o.bonusCoins)} coins for {pkr(o.pricePaisa)}</h1><span className="muted">{o.id}</span></div>
            {can('recharge.review') && <div className="row">{waiting && !mine && <button className="primary" onClick={() => setAction('approve')}>{p.firstApprovedById ? 'Give second approval' : 'Approve'}</button>}{waiting && <button className="danger" onClick={() => setAction('reject')}>Reject</button>}{o.status === 'paid' && !play && <button onClick={() => setAction('refund')}>Refund</button>}</div>}</div>
          {done && <p className="notice good" role="status">{done}</p>}
          {play && o.status === 'paid' && <p className="notice">Google Play confirmed this payment. Refund it in Play Console; the coins are then taken back by themselves.</p>}
          {o.refundShortfall > 0 && <p className="notice">Google returned the money, but {num(o.refundShortfall)} coins were already spent. They are taken from the next coins this person gets, and Google Play purchases are closed for them until then.</p>}
          {waiting && p.firstApprovedById && <p className="notice">First approval by {p.firstApprovedBy}, {when(p.firstApprovedAt)}. {mine ? 'Someone else must give the second one.' : 'Check the statement yourself before you approve.'}</p>}
          {p && <Warn items={[
            ...(p.sameReference.length ? [<>The same payment reference was sent with <Orders ids={p.sameReference} />.</>] : []),
            ...(p.samePicture.length ? [<>The same picture was sent with <Orders ids={p.samePicture} />.</>] : []),
            ...(o.userStatus !== 'active' ? [`This account is ${o.userStatus}.`] : []),
          ]} />}
          <div className="two gap">
            <div className="card"><h2>Order</h2><dl><dt>Status</dt><dd><Status value={o.status} /></dd><dt>User</dt><dd><Link href={`/users/${o.userId}`}>@{o.username}</Link> · {o.userPublicId}</dd><dt>Member since</dt><dd>{when(o.userSince)}</dd><dt>Earlier orders</dt><dd>{num(o.paidBefore)} paid, {num(o.rejectedBefore)} rejected</dd>
              <dt>Coins</dt><dd>{num(o.coins)}{o.bonusCoins > 0 && ` + ${num(o.bonusCoins)} bonus`}</dd><dt>Price</dt><dd>{pkr(o.pricePaisa)}</dd><dt>Made</dt><dd>{when(o.createdAt)}</dd>
              {o.transactionId && <><dt>Ledger</dt><dd>{o.transactionId}</dd></>}{o.refundTransactionId && <><dt>Refund ledger</dt><dd>{o.refundTransactionId}</dd></>}{o.refundReference && <><dt>Refund sent as</dt><dd>{o.refundReference}</dd></>}</dl></div>
            <div className="card"><h2>Payment</h2>{!p ? <p className="muted">The customer has not sent payment details.</p> : <><dl><dt>Method</dt><dd>{p.method}</dd><dt>Reference</dt><dd><code>{p.reference}</code></dd><dt>Sent</dt><dd>{when(p.createdAt)}</dd>
              {p.reviewedBy && <><dt>Reviewed</dt><dd>{p.reviewedBy}, {when(p.reviewedAt)}<br />{p.reviewNote}</dd><dt>Received</dt><dd>{p.status === 'rejected' ? '—' : pkr(p.amountPaisa)}</dd></>}</dl>
              {!play && <><h2 style={{ marginTop: 18 }}>Screenshot</h2>{p.receiptFileId ? <Picture id={p.receiptFileId} alt="Screenshot sent by the customer" /> : <p className="muted">None was sent.</p>}</>}</>}</div>
          </div>
          {action === 'approve' && <Modal title="Approve payment" onClose={() => setAction(null)}>
            <p className="muted">Open your own wallet or bank statement and find this payment there. A screenshot is not proof. Type what the statement shows.</p>
            <ActionForm submit="Approve" onCancel={() => setAction(null)} onSubmit={(f) => send({ reference: text(f, 'reference'), receivedPaisa: hundredths(f, 'amount'), note: text(f, 'note') })}>
              <label>Reference on your statement<input name="reference" required minLength={6} maxLength={80} autoComplete="off" /></label>
              <label>Amount received, in PKR<input name="amount" type="number" min={0.01} step={0.01} required /></label>
              <label>What did you check?<textarea name="note" required minLength={3} maxLength={500} rows={2} /></label>
            </ActionForm></Modal>}
          {action === 'reject' && <Modal title="Reject payment" onClose={() => setAction(null)}>
            <ActionForm submit="Reject" danger onCancel={() => setAction(null)} onSubmit={(f) => send({ reason: text(f, 'reason') })}><label>Reason (the customer sees this)<textarea name="reason" required minLength={5} maxLength={500} rows={3} /></label></ActionForm></Modal>}
          {action === 'refund' && <Modal title="Refund" onClose={() => setAction(null)}>
            <p className="muted">Takes {num(o.coins + o.bonusCoins)} coins back. If some were already spent, nothing happens. Send the money yourself first; the panel does not send it.</p>
            <ActionForm submit="Record refund" danger onCancel={() => setAction(null)} onSubmit={(f) => send({ reason: text(f, 'reason'), refundReference: text(f, 'reference') })}>
              <label>Reference of the money you sent back<input name="reference" required minLength={6} maxLength={80} /></label><label>Reason (the customer sees this)<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label></ActionForm></Modal>}
        </>
      );
    }}</Loaded>
  );
}
