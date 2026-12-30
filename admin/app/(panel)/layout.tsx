'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from '../../lib/api';
import { words } from '../../lib/format';
import { AdminContext, ConfirmHost, type Admin } from '../../lib/ui';

/** Address, label, and the permission it needs (a|b: either one). */
const NAV: [string, string, string][] = [
  ['/', 'Dashboard', 'dashboard.read'], ['/users', 'Users', 'users.read'], ['/rooms', 'Rooms', 'rooms.read'], ['/families', 'Families', 'families.manage'],
  ['/rankings', 'Rankings', 'games.manage'], ['/events', 'Events', 'games.manage'], ['/games', 'Games', 'games.manage'],
  ['/reports', 'Reports', 'reports.review'], ['/support', 'Support', 'support.manage|support.escalated'], ['/notifications', 'Notifications', 'notifications.send'],
  ['/gifts', 'Gifts', 'content.read'], ['/golden-glory', 'Golden Glory', 'golden_glory.read'], ['/decor', 'Frames and entrances', 'content.read'], ['/banners', 'Banners', 'content.read'],
  ['/memberships', 'VIP and SVIP', 'membership.manage'], ['/bags', 'Bags', 'inventory.read'],
  ['/hosts', 'Hosts', 'hosts.read'], ['/agencies', 'Agencies', 'hosts.read'], ['/host-pay', 'Host pay', 'hosts.read'],
  ['/recharge', 'Recharge', 'recharge.read'], ['/withdrawals', 'Withdrawals', 'withdrawals.read'], ['/sellers', 'Coin sellers', 'sellers.read'],
  ['/gift-transactions', 'Gift transactions', 'wallets.read'], ['/approvals', 'Approvals', 'wallets.read'], ['/reconciliation', 'Reconciliation', 'dashboard.finance'],
  ['/money-settings', 'Money settings', 'dashboard.finance'], ['/admins', 'Administrators', 'admins.manage'], ['/audit', 'Activity log', 'audit.read'],
];

export default function PanelLayout({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<Admin | null>(null), [error, setError] = useState(''), path = usePathname();
  useEffect(() => {
    api('GET', '/auth/me').then((m) => (m.mfa ? setAdmin(m) : location.assign('/login')), (e) => (e.status === 401 ? location.assign('/login') : setError(e.message)));
  }, []);
  if (error) return <main><p className="notice bad" role="alert">{error} <button className="link" onClick={() => location.reload()}>Try again</button></p></main>;
  if (!admin) return <main><p className="muted" role="status">Loading…</p></main>;
  const may = (need: string) => need.split('|').some((p) => admin.permissions.includes(p)), items = NAV.filter(([, , p]) => may(p)), here = NAV.find(([href]) => (href === '/' ? path === '/' : path.startsWith(href)));
  return (
    <AdminContext.Provider value={admin}>
      <div className="shell">
        <nav className="side" aria-label="Main">
          <div className="brand"><img src="/logo.svg" alt="" width={38} height={38} /><div>Mehfil Live<small>Administration</small></div></div>
          {items.map(([href, label]) => <Link key={href} href={href} aria-current={here?.[0] === href ? 'page' : undefined}>{label}</Link>)}
          <div className="who"><div>{admin.name}<br /><span className="muted">{admin.roles.map(words).join(', ')}</span></div>
            <button onClick={async () => { await api('POST', '/auth/logout', {}).catch(() => {}); location.assign('/login'); }}>Sign out</button></div>
        </nav>
        <main>{here && !may(here[2]) ? <p className="notice">Your role does not include this page.</p> : children}</main>
      </div>
      <ConfirmHost />
    </AdminContext.Provider>
  );
}
