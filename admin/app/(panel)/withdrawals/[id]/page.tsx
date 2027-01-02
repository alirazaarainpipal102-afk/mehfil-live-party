'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '../../../../lib/api';
import { num, pkr, usd, when, words } from '../../../../lib/format';
import { hundredths, Picture, picture, text, Warn } from '../../../../lib/money';
import { ActionForm, Loaded, Modal, Status, Table, useAdmin, useCan, useLoad } from '../../../../lib/ui';

type Action = 'review' | 'approve' | 'process' | 'complete' | 'reject';
const LABEL: Record<Action, string> = { review: 'Start review', approve: 'Approve', process: 'Start payment', complete: 'Mark completed', reject: 'Reject' };
export default function Withdrawal() {
  const name = (a: Action, seller: boolean) => (a === 'review' && seller ? 'Hold' : LABEL[a]);
  const { id } = useParams<{ id: string }>(), me = useAdmin(), can = useCan(), state = useLoad(`/withdrawals/${id}`);
  const [action, setAction] = useState<Action | null>(null), [done, setDone] = useState('');
  return (
    <Loaded state={state}>{(w) => {
      const seller = w.channel === 'seller', unchecked = seller && w.large && w.status === 'completed' && !w.approvedById, blocked = w.large && !seller && w.approvedById === me.id;
      const actions: Action[] = !can('withdrawals.review') ? [] : [
        ...(w.status === 'pending' ? ['review'] : []), ...((seller ? ['under_review'] : ['pending', 'under_review']).includes(w.status) || unchecked ? ['approve'] : []),
        ...(w.status === 'approved' && !seller && !blocked ? ['process'] : []), ...(w.status === 'processing' && (!seller || w.paidAt) ? ['complete'] : []),
        ...(['pending', 'under_review', 'approved', 'processing'].includes(w.status) ? ['reject'] : []),
      ] as Action[];
      return (
        <>
          <p><Link href="/withdrawals">← Withdrawals</Link></p>
          <div className="top"><div><h1>{w.payoutPaisa === null ? usd(w.usdCents) : pkr(w.payoutPaisa)} for @{w.username}</h1><span className="muted">{w.id}</span></div><div className="row">{actions.map((a) => <button key={a} className={a === 'reject' ? 'danger' : a === actions.at(-2) ? 'primary' : undefined} onClick={() => { setDone(''); setAction(a); }}>{name(a, seller)}</button>)}</div></div>
          {done && <p className="notice good" role="status">{done}</p>}
          {w.status === 'approved' && blocked && <p className="notice">You approved this large withdrawal, so a different administrator must send the payment.</p>}
          {unchecked && <p className="notice">Large amount paid by the seller. Check it and approve; then a different administrator can settle with the seller.</p>}
          {seller && w.status === 'under_review' && <p className="notice">On hold: the seller can accept only after you approve.</p>}
          {seller && ['pending', 'approved'].includes(w.status) && <p className="notice">Waiting for the seller to accept. {w.status === 'pending' && 'No approval is needed; use Hold if something looks wrong.'}</p>}
          {seller && w.status === 'processing' && <p className="notice">{w.paidAt ? 'The seller says it is paid. The user can confirm it, or you can after checking the proof.' : 'The seller accepted and has not paid yet.'}</p>}
          {!['completed', 'rejected', 'cancelled'].includes(w.status) && <Warn items={[
            ...(w.checks.othersWithThisAccount ? [`${w.checks.othersWithThisAccount} other user(s) also withdrew to this account.`] : []), ...(w.checks.reportsAgainst ? [`${w.checks.reportsAgainst} report(s) against this user.`] : []),
            ...(w.checks.userStatus !== 'active' ? [`This account is ${w.checks.userStatus}.`] : []), ...(w.sources.some((s: any) => s.type === 'adjustment' && s.total > 0) ? ['Some of these earnings were added by an administrator.'] : []),
          ]} />}
          <div className="two gap">
            <div className="card"><h2>Pay to</h2><dl><dt>Status</dt><dd><Status value={w.status} /></dd><dt>Account</dt><dd><code>{w.payoutAccount}</code></dd><dt>Name</dt><dd>{w.payoutName}</dd><dt>Method</dt><dd>{words(w.payoutMethod)}</dd>{w.payoutPaisa !== null && <><dt>{w.payoutCoins ? 'Worth' : 'Send exactly'}</dt><dd><strong>{pkr(w.payoutPaisa)}</strong> (PKR {num(w.paisaPerUsd / 100)} per USD)</dd></>}{w.payoutCoins && <><dt>Seller sends</dt><dd><strong>{num(w.payoutCoins)} coins</strong> from their own stock</dd></>}<dt>Amount</dt><dd>{usd(w.usdCents)} ({num(w.earnings)} earnings at {num(w.earningsPerUsd)} per USD)</dd>
              <dt>Channel</dt><dd>{seller ? <>Seller <Link href={`/sellers/${w.sellerId}`}>{w.sellerCode} {w.sellerName}</Link></> : 'Official'}</dd><dt>Requested</dt><dd>{when(w.createdAt)}</dd><dt>Due</dt><dd>{when(w.dueAt)}</dd>
              {w.approvedBy && <><dt>Approved by</dt><dd>{w.approvedBy}</dd></>}{w.paidPaisa && <><dt>Paid</dt><dd>{pkr(w.paidPaisa)}, {when(w.paidAt)}</dd><dt>Reference</dt><dd>{w.paymentReference ?? '—'}</dd></>}{w.decisionReason && <><dt>Reason</dt><dd>{w.decisionReason}</dd></>}</dl></div>
            <div className="card"><h2>About the user</h2><dl><dt>User</dt><dd><Link href={`/users/${w.userId}`}>@{w.username}</Link> · {w.userPublicId}</dd><dt>Member since</dt><dd>{when(w.checks.userSince)}</dd><dt>Verified</dt><dd>{w.checks.verified ? 'Yes' : 'No'}</dd><dt>Completed withdrawals</dt><dd>{num(w.checks.completedBefore)}</dd></dl>
              <h2 style={{ marginTop: 18 }}>Where the earnings came from</h2><dl>{w.sources.map((s: any) => <div key={s.type} style={{ display: 'contents' }}><dt>{words(s.type)}</dt><dd>{num(s.total)}</dd></div>)}</dl></div>
            {w.proofFileId && <div className="card"><h2>Proof of payment</h2><Picture id={w.proofFileId} alt="Proof of payment" /></div>}
          </div>
          <h2>History</h2>
          <Table head={['When', 'Status', 'By', 'Note']} empty="">{w.events.map((e: any) => <tr key={e.id}><td>{when(e.at)}</td><td><Status value={e.to} /></td><td>{e.adminName ?? (e.username && `@${e.username}`)}</td><td>{e.note ?? '—'}</td></tr>)}</Table>
          {action && <Modal title={name(action, seller)} onClose={() => setAction(null)}>
            {action === 'process' && <p className="muted">Do this when you begin the transfer. The user can no longer cancel.</p>}
            {action === 'reject' && <p className="muted">{num(w.earnings)} earnings go back to the user. {w.status === 'processing' && 'Make sure no money was sent.'}</p>}
            {action === 'complete' && seller && <p className="muted">The seller reports {pkr(w.paidPaisa)} with reference {w.paymentReference}. Completing adds {usd(w.usdCents)} to what we owe this seller.</p>}
            <ActionForm submit={name(action, seller)} danger={action === 'reject'} onCancel={() => setAction(null)} onSubmit={async (f) => {
              const note = text(f, 'note'), body: Record<string, unknown> = { action };
              if (action === 'reject') body.reason = note; else if (note) body.note = note;
              if (action === 'complete' && !seller) {
                const file = picture(f, 'proof');
                Object.assign(body, { paymentReference: text(f, 'reference'), paidPaisa: hundredths(f, 'amount'), ...(file && { proofFileId: (await api('POST', '/files/payout-proof', file)).id }) });
              }
              const r = await api('POST', `/withdrawals/${id}/action`, body);
              setAction(null); setDone(`Now ${r.status.replace('_', ' ')}.`); void state.reload();
            }}>
              {action === 'complete' && !seller && <><label>Payment reference<input name="reference" required minLength={6} maxLength={80} autoComplete="off" /></label><label>Amount sent, in PKR<input name="amount" type="number" min={1} step={0.01} required defaultValue={w.payoutPaisa === null ? undefined : w.payoutPaisa / 100} /></label><label>Proof (picture, optional, 2 MB)<input name="proof" type="file" accept="image/jpeg,image/png,image/webp" /></label></>}
              <label>{action === 'reject' ? 'Reason (the user sees this)' : action === 'complete' ? 'What did you check?' : 'Note (optional)'}<textarea name="note" rows={2} maxLength={500} required={action === 'reject' || action === 'complete'} minLength={action === 'reject' ? 5 : action === 'complete' ? 3 : undefined} /></label>
            </ActionForm>
          </Modal>}
        </>
      );
    }}</Loaded>
  );
}
