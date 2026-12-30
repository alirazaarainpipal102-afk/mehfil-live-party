'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { Art } from '../../../lib/content';
import { num, when } from '../../../lib/format';
import { Loaded, Table, useCan, useLoad } from '../../../lib/ui';

export default function GoldenGlory() {
  const can = useCan(), overview = useLoad('/golden-glory');
  const [text, setText] = useState(''), [q, setQ] = useState(''), [complete, setComplete] = useState(''), [page, setPage] = useState(1), [check, setCheck] = useState<any>(null), [error, setError] = useState('');
  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [text]);
  const people = useLoad(`/golden-glory/collectors?${new URLSearchParams({ q, page: String(page), ...(complete && { complete }) })}`);
  return (
    <>
      <div className="top"><h1>Golden Glory</h1><button onClick={async () => { setError(''); try { setCheck(await api('GET', '/golden-glory/check')); } catch (e) { setError((e as Error).message); } }}>Check all records</button></div>
      <p className="muted">Receiving all ten different gifts unlocks the tag, frame, entrance, badge and showcase automatically. Nobody, including administrators, can mark a collection complete by hand.</p>
      {error && <p className="notice bad" role="alert">{error}</p>}
      {check && (check.healthy ? <p className="notice good" role="status">Every collection, completion and reward matches its gift transactions. Checked {when(check.checkedAt)}.</p>
        : <div className="notice bad" role="alert"><strong>Problems found:</strong><ul>{check.problems.map((p: any, i: number) => <li key={i}><Link href={`/golden-glory/${p.userId}`}>User</Link>: {p.problem}</li>)}</ul></div>)}
      <Loaded state={overview}>{(d) => (
        <>
          <div className="tiles"><div className="tile"><span>Complete collections</span><strong>{num(d.holders)}</strong></div><div className="tile"><span>People collecting</span><strong>{num(d.collectors)}</strong></div></div>
          <div className="top"><h2>The ten gifts</h2>{can('content.read') && <span className="muted">Change artwork and animations under <Link href="/gifts">Gifts</Link>; the frame, entrance and badge under <Link href="/decor">Frames and entrances</Link>.</span>}</div>
          <div className="set">{d.gifts.map((g: any) => <div className="card" key={g.id}><Art url={g.imageUrl} name={g.name} /><strong>{g.goldenGloryPosition}. {g.name}</strong><span className="muted">{num(g.priceCoins)} coins</span><span className="muted">Sent: {num(g.sent)}</span><span className="muted">Collectors: {num(g.holders)}</span></div>)}</div>
        </>
      )}</Loaded>
      <div className="top"><h2>Collectors</h2><div className="row"><input type="search" aria-label="Search collectors" placeholder="ID, username or name" value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Progress" value={complete} onChange={(e) => { setComplete(e.target.value); setPage(1); }}><option value="">Everyone</option><option value="true">Complete</option><option value="false">Not complete</option></select></div></div>
      <Loaded state={people}>{(d) => (
        <>
          <Table head={['User', 'ID', 'Collected', 'Last gift', 'Completed']} empty={q || complete ? 'Nobody matches.' : 'Nobody has received a Golden Glory gift yet.'}>
            {d.users.map((u: any) => <tr key={u.id}><td><Link href={`/golden-glory/${u.id}`}>{u.displayName}</Link><br /><span className="muted">@{u.username}</span></td><td>{u.publicId}</td><td>{u.collected} of 10</td><td>{when(u.lastReceivedAt)}</td><td>{when(u.completedAt)}</td></tr>)}
          </Table>
          {d.total > 25 && <div className="row"><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.ceil(d.total / 25)}</span><button disabled={page * 25 >= d.total} onClick={() => setPage(page + 1)}>Next</button></div>}
        </>
      )}</Loaded>
    </>
  );
}
