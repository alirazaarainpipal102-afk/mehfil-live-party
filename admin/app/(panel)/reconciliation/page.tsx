'use client';
import { downloadCsv, num, when, words } from '../../../lib/format';
import { Loaded, Table, useLoad } from '../../../lib/ui';

const NAMES: Record<string, string> = { sys_coins_issued: 'Platform: coins issued', sys_coins_spent: 'Platform: coins spent', sys_earnings_issued: 'Platform: earnings issued', sys_earnings_paid: 'Platform: earnings paid out' };
export default function Reconciliation() {
  const state = useLoad('/finance/reconciliation');
  return (
    <>
      <div className="top"><h1>Reconciliation</h1><button onClick={state.reload} disabled={state.loading}>Check again</button></div>
      <p className="muted">Adds up every ledger entry from the beginning and compares the result with each stored balance.</p>
      <Loaded state={state}>{(d) => (
        <>
          <p className={`notice ${d.healthy ? 'good' : 'bad'}`} role="status">{d.healthy ? '✓ Every balance matches its history, and every transaction adds up to zero.' : `✕ ${d.mismatches.length} balances do not match and ${d.unbalanced.length} transactions do not add up. Stop payouts and investigate.`} <span className="muted">Checked {when(d.checkedAt)}</span></p>
          <div className="top"><h2>Totals by account</h2><button onClick={() => downloadCsv('mehfil-reconciliation', d.accounts)}>Download (CSV)</button></div>
          <Table head={['Account', 'Unit', 'Accounts', 'Total of entries']} empty="No accounts.">{d.accounts.map((a: any) => <tr key={a.kind}><td>{NAMES[a.kind] ?? words(a.kind)}</td><td>{a.unit === 'coin' ? 'Coins' : 'Earnings'}</td><td className="n">{num(a.accounts)}</td><td className="n">{num(a.entriesTotal)}</td></tr>)}</Table>
          {d.mismatches.length > 0 && <><h2>Balances that do not match</h2><Table head={['User', 'Account', 'Stored', 'From history']} empty="">{d.mismatches.map((m: any) => <tr key={m.id}><td>{m.userId}</td><td>{words(m.kind)}</td><td className="n">{num(m.balance)}</td><td className="n">{num(m.entriesTotal)}</td></tr>)}</Table></>}
        </>
      )}</Loaded>
    </>
  );
}
