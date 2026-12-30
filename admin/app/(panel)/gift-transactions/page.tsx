'use client';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { num, when } from '../../../lib/format';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../lib/ui';

const VIEWS = [['all', 'All'], ['golden_glory', 'Golden Glory'], ['duplicates', 'Possible duplicates'], ['reversed', 'Reversed']] as const;

function Reverse({ t, onClose, onDone }: { t: any; onClose: () => void; onDone: (m: string) => void }) {
  const [requestId] = useState(() => crypto.randomUUID());
  return (
    <Modal title={`Reverse gift: ${t.gift}`} onClose={onClose}>
      <p>{num(t.totalCoins)} coins go back to @{t.senderName}, and {num(t.receiverEarnings)} earnings are taken back from @{t.receiverName}. If this gift counts for a Golden Glory collection, the collection is corrected too.</p>
      <ActionForm submit="Reverse gift" danger onCancel={onClose} onSubmit={async (f) => {
        const r = await api('POST', `/gifts/transactions/${t.id}/reverse`, { reason: f.get('reason') as string, requestId });
        onDone(r.status === 'reversed' ? 'The gift was reversed.' : 'Nothing has changed yet: a second administrator must approve this under Approvals.');
      }}><label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label></ActionForm>
    </Modal>
  );
}

export default function GiftTransactions() {
  const can = useCan(), [text, setText] = useState(''), [q, setQ] = useState(''), [view, setView] = useState<string>('all'), [page, setPage] = useState(1), [reversing, setReversing] = useState<any>(null), [done, setDone] = useState('');
  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [text]);
  const state = useLoad(`/gifts/transactions?${new URLSearchParams({ q, view, page: String(page) })}`);
  return (
    <>
      <div className="top"><h1>Gift transactions</h1><input type="search" aria-label="Search gift transactions" placeholder="User ID, username or transaction" size={32} style={{ width: 'auto', maxWidth: '100%', margin: 0 }} value={text} onChange={(e) => setText(e.target.value)} /></div>
      <div className="row gap" role="group" aria-label="View">{VIEWS.map(([v, l]) => <button key={v} aria-pressed={view === v} onClick={() => { setView(v); setPage(1); }}>{l}</button>)}</div>
      {view === 'duplicates' && <p className="muted">The same Golden Glory gift, sent again by the same person to the same person within ten minutes. It may be intended: ask before reversing.</p>}
      {done && <p className="notice good" role="status">{done}</p>}
      <Loaded state={state}>{(d) => (
        <>
          <Table head={['When', 'Gift', 'From', 'To', 'Coins', 'Receiver earned', 'Status', '']} empty="No gift transactions.">
            {d.transactions.map((t: any) => (
              <tr key={t.id}><td>{when(t.createdAt)}<br /><span className="muted">{t.id}</span></td><td>{t.gift}{t.quantity > 1 && ` × ${num(t.quantity)}`}</td><td>@{t.senderName}</td><td>@{t.receiverName}</td><td className="n">{num(t.totalCoins)}</td><td className="n">{num(t.receiverEarnings)}</td><td><Status value={t.status} /></td>
                <td>{t.reversalPending ? <span className="muted">Reversal waits for approval</span> : t.status === 'completed' && can('wallets.adjust') && <button onClick={() => { setDone(''); setReversing(t); }}>Reverse</button>}</td></tr>
            ))}
          </Table>
          <div className="top"><span className="muted">{num(d.total)} {d.total === 1 ? 'transaction' : 'transactions'}</span>
            {d.total > 25 && <div className="row"><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.ceil(d.total / 25)}</span><button disabled={page * 25 >= d.total} onClick={() => setPage(page + 1)}>Next</button></div>}</div>
        </>
      )}</Loaded>
      {reversing && <Reverse t={reversing} onClose={() => setReversing(null)} onDone={(m) => { setReversing(null); setDone(m); void state.reload(); }} />}
    </>
  );
}
