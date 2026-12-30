'use client';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { when } from '../../../lib/format';
import { ActionForm, LinkOnce, Loaded, Modal, Status, Table, useAdmin, useLoad } from '../../../lib/ui';

type Open = { kind: 'create' } | { kind: 'roles' | 'status' | 'reset'; admin: any };
const Roles = ({ roles, selected = [] }: { roles: any[]; selected?: string[] }) => (
  <fieldset style={{ border: 0, padding: 0, margin: '0 0 14px' }}><legend style={{ fontWeight: 500, marginBottom: 6 }}>Roles</legend>
    {roles.map((r) => <label className="inline" key={r.key} title={r.description}><input type="checkbox" name="roles" value={r.key} defaultChecked={selected.includes(r.key)} />{r.name}</label>)}</fieldset>
);
const Reason = () => <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>;
const picked = (f: FormData) => { const r = f.getAll('roles') as string[]; if (!r.length) throw new Error('Choose at least one role.'); return r; };

export default function Admins() {
  const me = useAdmin(), admins = useLoad<any[]>('/admins'), roles = useLoad<any[]>('/roles'), [open, setOpen] = useState<Open | null>(null), [link, setLink] = useState('');
  const close = () => setOpen(null), done = (l?: string) => { close(); if (l) setLink(l); void admins.reload(); };
  const nameOf = (k: string) => roles.data?.find((r) => r.key === k)?.name ?? k;
  return (
    <>
      <div className="top"><h1>Administrators</h1><button className="primary" disabled={!roles.data} onClick={() => setOpen({ kind: 'create' })}>Add administrator</button></div>
      <Loaded state={admins}>{(rows) => (
        <Table head={['Name', 'Roles', 'Status', 'Two-step', 'Last sign-in', '']} empty="">
          {rows.map((a) => <tr key={a.id}><td>{a.name}<br /><span className="muted">{a.email}</span></td><td>{a.roles.map(nameOf).join(', ')}</td><td><Status value={a.status} /></td><td>{a.mfaEnabled ? 'On' : 'Not set up'}</td><td>{when(a.lastSignIn)}</td>
            <td>{a.id === me.id ? <span className="muted">You</span> : <div className="row"><button onClick={() => setOpen({ kind: 'roles', admin: a })}>Roles</button>{a.status !== 'suspended' && <button onClick={() => setOpen({ kind: 'reset', admin: a })}>New link</button>}<button onClick={() => setOpen({ kind: 'status', admin: a })}>{a.status === 'suspended' ? 'Reactivate' : 'Suspend'}</button></div>}</td></tr>)}
        </Table>
      )}</Loaded>
      <h2>What each role can do</h2>
      <Loaded state={roles}>{(rs) => <Table head={['Role', 'Purpose', 'Permissions']} empty="">{rs.map((r) => <tr key={r.key}><td>{r.name}</td><td>{r.description}</td><td className="muted">{r.permissions.length} of {rs.find((x) => x.key === 'super_admin')?.permissions.length}</td></tr>)}</Table>}</Loaded>

      {open?.kind === 'create' && <Modal title="Add administrator" onClose={close}><ActionForm submit="Create" onCancel={close} onSubmit={async (f) => { const r = await api('POST', '/admins', { email: f.get('email') as string, name: f.get('name') as string, roles: picked(f) }); done(r.setupLink); }}>
        <label>Name<input name="name" required minLength={2} maxLength={80} /></label><label>Email<input name="email" type="email" required /></label><Roles roles={roles.data!} /></ActionForm></Modal>}
      {open?.kind === 'roles' && <Modal title={`Roles: ${open.admin.name}`} onClose={close}><ActionForm submit="Save roles" onCancel={close} onSubmit={async (f) => { await api('PUT', `/admins/${open.admin.id}/roles`, { roles: picked(f), reason: f.get('reason') as string }); done(); }}><Roles roles={roles.data!} selected={open.admin.roles} /><Reason /></ActionForm></Modal>}
      {open?.kind === 'status' && <Modal title={`${open.admin.status === 'suspended' ? 'Reactivate' : 'Suspend'}: ${open.admin.name}`} onClose={close}><ActionForm danger={open.admin.status !== 'suspended'} submit={open.admin.status === 'suspended' ? 'Reactivate' : 'Suspend'} onCancel={close}
        onSubmit={async (f) => { await api('PUT', `/admins/${open.admin.id}/status`, { status: open.admin.status === 'suspended' ? 'active' : 'suspended', reason: f.get('reason') as string }); done(); }}><Reason /></ActionForm></Modal>}
      {open?.kind === 'reset' && <Modal title={`New link: ${open.admin.name}`} onClose={close}><ActionForm submit="Create link" onCancel={close} onSubmit={async (f) => { const r = await api('POST', `/admins/${open.admin.id}/reset`, { resetMfa: f.get('mfa') === 'on', reason: f.get('reason') as string }); done(r.setupLink); }}>
        <p className="muted">Lets them choose a new password.</p><label className="inline"><input type="checkbox" name="mfa" />They also lost their authenticator</label><Reason /></ActionForm></Modal>}
      {link && <LinkOnce link={link} onClose={() => setLink('')} />}
    </>
  );
}
