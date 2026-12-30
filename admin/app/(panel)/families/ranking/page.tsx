'use client';
import Link from 'next/link';
import { useState } from 'react';
import { num, when } from '../../../../lib/format';
import { Loaded, Table, useLoad } from '../../../../lib/ui';

const PERIODS = { week: 'This week', last_week: 'Last week', month: 'This month' };

export default function FamilyRanking() {
  const [period, setPeriod] = useState('week'), state = useLoad(`/families/ranking?period=${period}`);
  return (
    <>
      <p><Link href="/families">← Families</Link></p>
      <div className="top"><h1>Family ranking</h1><button onClick={() => void state.reload()}>Refresh</button></div>
      <div className="row" style={{ marginBottom: 16 }}>{Object.entries(PERIODS).map(([k, label]) => <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k)}>{label}</button>)}</div>
      <Loaded state={state}>{(d) => (
        <>
          <p className="muted">From {when(d.from)} until {when(d.until)}. Coins that members spent on gifts while they were in the family. People see the same order in the app; suspended and closed families are left out.</p>
          <Table head={['Place', 'Family', 'ID', 'Owner', 'Coins', 'Members who gave', 'Members']} empty="No family has sent gifts in this time.">
            {d.families.map((f: any) => <tr key={f.id}><td className="n">{num(f.rank)}</td><td><Link href={`/families/${f.id}`}>{f.name}</Link><br /><span className="muted">{f.tag}</span></td><td>{f.publicId}</td><td>{f.owner.name}<br /><span className="muted">{f.owner.publicId}</span></td><td className="n">{num(f.coins)}</td><td className="n">{num(f.givers)}</td><td className="n">{num(f.members)}</td></tr>)}
          </Table>
        </>
      )}</Loaded>
    </>
  );
}
