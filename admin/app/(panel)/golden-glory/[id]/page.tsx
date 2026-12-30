'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Art } from '../../../../lib/content';
import { num, when, words } from '../../../../lib/format';
import { Loaded, Status, Table, useCan, useLoad } from '../../../../lib/ui';

export default function Collection() {
  const { id } = useParams<{ id: string }>(), can = useCan(), state = useLoad(`/golden-glory/users/${id}`);
  return (
    <Loaded state={state}>{(d) => (
      <>
        <p><Link href="/golden-glory">← Golden Glory</Link></p>
        <div className="top"><div><h1>{d.user.displayName}</h1><span className="muted">@{d.user.username} · ID {d.user.publicId}</span></div>{can('users.read') && <Link className="button" href={`/users/${id}`}>User profile</Link>}</div>
        <p className={d.completedAt ? 'notice good' : 'notice'}>{d.completedAt ? `Complete since ${when(d.completedAt)}.` : `${d.collected} of 10 gifts received.`}</p>
        <div className="set">{d.gifts.map((g: any) => <div className={`card ${g.receivedAt ? '' : 'missing'}`} key={g.id}><Art url={g.imageUrl} name={g.name} /><strong>{g.goldenGloryPosition}. {g.name}</strong><span className="muted">{g.receivedAt ? when(g.receivedAt) : 'Not received'}</span></div>)}</div>
        <h2>Gift transactions</h2>
        <Table head={['When', 'Gift', 'From', 'Quantity', 'Status', 'Transaction']} empty="No Golden Glory gifts received.">
          {d.records.map((r: any) => <tr key={r.id}><td>{when(r.createdAt)}</td><td>{d.gifts.find((g: any) => g.id === r.giftId)?.name}</td><td>@{r.senderName}</td><td className="n">{num(r.quantity)}</td><td><Status value={r.status} /></td><td>{r.id}<br /><span className="muted">{r.countsForCollection ? 'Counts for the collection' : r.status === 'reversed' ? 'Does not count' : 'Repeat of a gift already collected'}</span></td></tr>)}
        </Table>
        <h2>Rewards issued</h2>
        <Table head={['Reward', 'Issued', 'Because of', 'Withdrawn']} empty="None: the collection is not complete.">{d.rewards.map((r: any) => <tr key={r.id}><td>{words(r.kind)}</td><td>{when(r.issuedAt)}</td><td>{r.reference}</td><td>{when(r.revokedAt)}</td></tr>)}</Table>
      </>
    )}</Loaded>
  );
}
