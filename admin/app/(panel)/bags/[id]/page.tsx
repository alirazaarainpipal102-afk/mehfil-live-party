'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { KIND, sourceName } from '../../../../lib/bags';
import { Art } from '../../../../lib/content';
import { num, when } from '../../../../lib/format';
import { Loaded, Status, Table, useCan, useLoad } from '../../../../lib/ui';

export default function Bag() {
  const { id } = useParams<{ id: string }>(), can = useCan(), state = useLoad(`/inventory/users/${id}`);
  return (
    <Loaded state={state}>{(d) => (
      <>
        <p><Link href="/bags">← Bags</Link></p>
        <div className="top"><div><h1>Bag of {d.user.displayName}</h1><span className="muted">@{d.user.username} · ID {d.user.publicId}</span></div>
          <div className="row">{can('golden_glory.read') && <Link className="button" href={`/golden-glory/${id}`}>Golden Glory: {d.user.goldenGloryGifts} of 10</Link>}{can('users.read') && <Link className="button" href={`/users/${id}`}>User page</Link>}</div></div>
        <h2>Items</h2>
        <Table head={['', 'Item', 'From', 'Record', 'Since', 'Until', 'State']} empty="Nothing in this bag.">
          {d.items.map((i: any) => <tr key={i.id}><td><Art url={i.assetUrl} name={i.name} /></td><td>{i.name}<br /><span className="muted">{KIND[i.kind]}{i.equipped && i.state === 'active' && ', in use'}</span></td><td>{sourceName(i.source)}</td><td className="muted">{i.reference}</td><td>{when(i.acquiredAt)}</td><td>{i.revokedAt ? `Removed ${when(i.revokedAt)}` : i.expiresAt ? when(i.expiresAt) : 'Permanent'}</td><td><Status value={i.state} /></td></tr>)}
        </Table>
        <h2>VIP and SVIP periods</h2>
        <Table head={['Level', 'From', 'To', 'Payment', 'State']} empty="Never a member.">
          {d.memberships.map((m: any) => <tr key={m.id}><td>{m.track.toUpperCase()} {m.level}</td><td>{when(m.startsAt)}</td><td>{when(m.endsAt)}</td><td className="muted">{m.transactionId ?? 'None'}</td><td><Status value={m.state} /></td></tr>)}
        </Table>
        <h2>Payments for items and memberships</h2>
        <Table head={['When', 'For', 'Coins', 'Record']} empty="No payments.">
          {d.payments.map((p: any) => <tr key={p.id}><td>{when(p.createdAt)}</td><td>{p.name}{p.days && <span className="muted"> · {p.days} days</span>}{p.reversed && <> <Status value="reversed" /></>}</td><td className="n">{num(p.coins)}</td><td className="muted">{p.id}</td></tr>)}
        </Table>
      </>
    )}</Loaded>
  );
}
