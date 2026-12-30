'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { KIND, SOURCE, sourceName } from '../../../lib/bags';
import { Art } from '../../../lib/content';
import { num, when } from '../../../lib/format';
import { Loaded, Status, Table, useLoad } from '../../../lib/ui';

export default function Bags() {
  const [q, setQ] = useState(''), [kind, setKind] = useState(''), [source, setSource] = useState(''), [show, setShow] = useState(''), [page, setPage] = useState(1);
  const state = useLoad(`/inventory?${new URLSearchParams({ q, page: String(page), ...(kind && { kind }), ...(source && { source }), ...(show && { state: show }) })}`);
  const [check, setCheck] = useState<any>(null), [error, setError] = useState('');
  const pick = (f: () => void) => { f(); setPage(1); };
  return (
    <>
      <div className="top"><h1>Bags</h1><button onClick={async () => { setError(''); try { setCheck(await api('GET', '/inventory/check')); } catch (e) { setError((e as Error).message); } }}>Check all records</button></div>
      <p className="muted">What people own. This page only shows; items come from purchases, memberships, collections and prizes.</p>
      {error && <p className="notice bad" role="alert">{error}</p>}
      {check && (check.healthy ? <p className="notice good" role="status">Every item and membership matches its payment or record.</p>
        : <div className="notice bad" role="alert">{num(check.problems.length)} records do not match:<ul>{check.problems.map((p: any) => <li key={p.problem + p.reference}><Link href={`/bags/${p.userId}`}>@{p.username}</Link>: {p.problem} <span className="muted">{p.reference}</span></li>)}</ul></div>)}
      <div className="row gap-s">
        <input aria-label="Search bags" placeholder="User, user ID or item" value={q} onChange={(e) => pick(() => setQ(e.target.value))} />
        <select aria-label="Kind" value={kind} onChange={(e) => pick(() => setKind(e.target.value))}><option value="">All kinds</option>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select aria-label="Came from" value={source} onChange={(e) => pick(() => setSource(e.target.value))}><option value="">From anywhere</option>{Object.entries(SOURCE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select aria-label="State" value={show} onChange={(e) => pick(() => setShow(e.target.value))}><option value="">Any state</option><option value="active">Active</option><option value="expired">Expired</option><option value="removed">Removed</option></select>
      </div>
      <Loaded state={state}>{(d) => (
        <>
          <Table head={['', 'Item', 'Owner', 'From', 'Since', 'Until', 'State']} empty="No items match.">
            {d.rows.map((i: any) => <tr key={i.id}><td><Art url={i.assetUrl} name={i.name} /></td><td>{i.name}<br /><span className="muted">{KIND[i.kind]}</span></td><td><Link href={`/bags/${i.userId}`}>{i.displayName}</Link><br /><span className="muted">@{i.username} · {i.publicId}</span></td><td>{sourceName(i.source)}</td><td>{when(i.acquiredAt)}</td><td>{i.expiresAt ? when(i.expiresAt) : 'Permanent'}</td><td><Status value={i.state} /></td></tr>)}
          </Table>
          <div className="row">{page > 1 && <button onClick={() => setPage(page - 1)}>Newer</button>}{d.total > page * 25 && <button onClick={() => setPage(page + 1)}>Older</button>}<span className="muted">{num(d.total)} items</span></div>
        </>
      )}</Loaded>
    </>
  );
}
