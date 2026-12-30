'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { num, when } from '../../../lib/format';
import { Loaded, Status, Table, useCan, useLoad } from '../../../lib/ui';

export default function Users() {
  const can = useCan(), [text, setText] = useState(''), [q, setQ] = useState(''), [status, setStatus] = useState(''), [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [text]);
  const state = useLoad(`/users?${new URLSearchParams({ q, page: String(page), ...(status && { status }) })}`);
  return (
    <>
      <div className="top"><h1>Users</h1>
        <div className="row">
          <input type="search" aria-label="Search users" placeholder={can('users.phone') ? 'ID, username, name or phone' : 'ID, username or name'} size={30} value={text} onChange={(e) => setText(e.target.value)} />
          <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Any status</option>{['active', 'suspended', 'banned', 'deleted'].map((s) => <option key={s}>{s}</option>)}</select>
        </div>
      </div>
      <Loaded state={state}>{(d) => (
        <>
          <Table head={['User', 'ID', 'Phone', 'Status', 'Level', 'Joined', 'Last seen']} empty={q || status ? 'Nobody matches this search.' : 'Nobody has registered yet.'}>
            {d.users.map((u: any) => (
              <tr key={u.id}><td><Link href={`/users/${u.id}`}>{u.displayName}</Link>{u.verified && ' ✓'}<br /><span className="muted">@{u.username}</span></td><td>{u.publicId}</td><td>{u.phone ?? '—'}</td>
                <td><Status value={u.blocked || u.status === 'active' ? u.status : 'active'} /></td><td>{u.level}</td><td>{when(u.createdAt)}</td><td>{when(u.lastSeenAt)}</td></tr>
            ))}
          </Table>
          <div className="top"><span className="muted">{num(d.total)} {d.total === 1 ? 'user' : 'users'}</span>
            {d.total > 25 && <div className="row"><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.ceil(d.total / 25)}</span><button disabled={page * 25 >= d.total} onClick={() => setPage(page + 1)}>Next</button></div>}
          </div>
        </>
      )}</Loaded>
    </>
  );
}
