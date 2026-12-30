'use client';
import { useState } from 'react';
import { when, words } from '../../../lib/format';
import { Loaded, Status, Table, useLoad } from '../../../lib/ui';

export default function Audit() {
  const [tab, setTab] = useState<'audit' | 'login-events'>('audit'), [before, setBefore] = useState<number[]>([]);
  const state = useLoad<any[]>(`/${tab}?limit=50${before.length ? `&before=${before.at(-1)}` : ''}`);
  return (
    <>
      <div className="top"><h1>Activity log</h1><div className="row" role="group" aria-label="Log">{([['audit', 'Actions'], ['login-events', 'Sign-ins']] as const).map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => { setTab(k); setBefore([]); }}>{l}</button>)}</div></div>
      <p className="muted">Entries cannot be edited or deleted.</p>
      <Loaded key={tab} state={state}>{(rows) => (
        <>
          {/* While switching tabs the old rows are still shown for a moment, so the shape is checked per row. */}
          {tab === 'audit'
            ? <Table head={['When', 'Administrator', 'Action', 'Target', 'Reason', 'Details']} empty="No actions yet.">{rows.filter((r) => 'action' in r).map((r) => <tr key={r.id}><td>{when(r.at)}</td><td>{r.adminName ?? 'Server command line'}<br /><span className="muted">{r.ip}</span></td><td>{words(r.action)}</td><td>{words(r.targetType)}<br /><span className="muted">{r.targetId}</span></td><td>{r.reason ?? '—'}</td><td>{Object.keys(r.detail).length ? <details><summary>Show</summary><pre>{JSON.stringify(r.detail, null, 1)}</pre></details> : '—'}</td></tr>)}</Table>
            : <Table head={['When', 'Email', 'Result', 'IP address', 'Device']} empty="No sign-ins yet.">{rows.filter((r) => 'outcome' in r).map((r) => <tr key={r.id}><td>{when(r.at)}</td><td>{r.email}</td><td><Status value={r.outcome} />{r.newDevice && r.outcome === 'signed_in' && <span className="muted"> new device</span>}</td><td>{r.ip}</td><td className="muted">{r.userAgent}</td></tr>)}</Table>}
          <div className="row">{before.length > 0 && <button onClick={() => setBefore(before.slice(0, -1))}>Newer</button>}{rows.length === 50 && <button onClick={() => setBefore([...before, rows.at(-1)!.id])}>Older</button>}</div>
        </>
      )}</Loaded>
    </>
  );
}
