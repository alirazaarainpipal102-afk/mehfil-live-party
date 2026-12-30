'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { num, when } from '../../../lib/format';
import { FromMonth, Reason } from '../../../lib/partner-forms';
import { ActionForm, Loaded, Modal, Table, useCan, useLoad } from '../../../lib/ui';
import { hours, inUsd, monthName } from '../../../lib/work';

export default function HostPay() {
  const can = useCan(), rules = useLoad('/host-pay-rules'), months = useLoad<any[]>('/payroll'), [adding, setAdding] = useState(false), [ending, setEnding] = useState<any>(null), [old, setOld] = useState(false), [done, setDone] = useState('');
  const finish = (m: string) => { setAdding(false); setEnding(null); setDone(m); void rules.reload(); };
  return (
    <>
      <div className="top"><h1>Host pay</h1>{can('hosts.manage') && <button className="primary" onClick={() => { setDone(''); setAdding(true); }}>Add pay rule</button>}</div>
      {done && <p className="notice good" role="status">{done}</p>}
      <div className="card"><h2>How pay is worked out</h2>
        <ol style={{ margin: 0, paddingInlineStart: 20 }}>
          <li>Work counts by calendar month in Pakistan time, from the day a host is approved: time on the microphone, and earnings from gifts that were not reversed.</li>
          <li>A host gets one reward: the highest rule whose time and gift earnings are both reached. Hosts see these rules on their dashboard.</li>
          <li>An agency gets its commission on the gift earnings of its hosts while they were its members. The platform pays it; nothing is taken from the host.</li>
          <li>After the month ends, it is prepared here, checked, and paid into Eligible Earnings. Large months need two administrators.</li>
        </ol></div>
      <h2>Pay rules</h2>
      <Loaded state={rules}>{(d) => {
        const live = d.rules.filter((r: any) => !r.until || r.until > d.month), shown = old ? d.rules : live;
        return (
          <>
            {live.length === 0 && <p className="notice">No pay rule is set, so hosts earn from gifts only and get no monthly reward.</p>}
            {shown.length > 0 && <Table head={['Rule', 'Time on mic', 'Gift earnings', 'Reward', 'From', 'Until', '']} empty="None.">{shown.map((r: any) => (
              <tr key={r.id}><td>{r.name}{r.description && <><br /><span className="muted">{r.description}</span></>}</td><td className="n">{r.minMinutes ? hours(r.minMinutes) : 'Any'}</td><td className="n">{r.minGiftEarnings ? num(r.minGiftEarnings) : 'Any'}</td>
                <td className="n">{num(r.rewardEarnings)}<br /><span className="muted">≈ {inUsd(r.rewardEarnings, d.earningsPerUsd)}</span></td><td>{monthName(r.from)}</td><td>{r.until ? r.until === r.from ? 'Never used' : `Before ${monthName(r.until)}` : 'No end'}</td>
                <td>{can('hosts.manage') && !r.until && <button aria-label={`End ${r.name}`} onClick={() => { setDone(''); setEnding(r); }}>End</button>}</td></tr>))}</Table>}
            {d.rules.length > live.length && <p><button className="link" onClick={() => setOld(!old)}>{old ? 'Hide ended rules' : 'Show ended rules'}</button></p>}
          </>
        );
      }}</Loaded>
      <h2>Months</h2>
      <Loaded state={months}>{(rows) => (
        <Table head={['Month', 'Ready to pay', 'Held', 'Paid', 'Prepared']} empty="No month has finished since the first host or agency was approved.">
          {rows.map((m) => <tr key={m.month}><td><Link href={`/host-pay/${m.month}`}>{monthName(m.month)}</Link></td><td className="n">{num(m.ready)}</td><td className="n">{num(m.held)}</td><td className="n">{num(m.paid)}</td><td>{m.preparedAt ? when(m.preparedAt) : 'Not yet'}</td></tr>)}
        </Table>
      )}</Loaded>
      {adding && <Modal title="Add pay rule" onClose={() => setAdding(false)}><ActionForm submit="Add pay rule" onCancel={() => setAdding(false)} onSubmit={async (f) => {
        await api('POST', '/host-pay-rules', { name: f.get('name') as string, description: f.get('description') as string, minMinutes: Math.round(Number(f.get('hours')) * 60), minGiftEarnings: Number(f.get('gifts')), rewardEarnings: Number(f.get('reward')), from: f.get('from') as string, reason: f.get('reason') as string });
        finish('Pay rule added.');
      }}><label>Name<input name="name" required minLength={2} maxLength={60} /></label><label>Hours on the microphone in the month (0 for any)<input name="hours" type="number" min={0} max={744} step={1} required /></label>
        <label>Gift earnings in the month (0 for any)<input name="gifts" type="number" min={0} max={1e12} step={1} required /></label><label>Reward in Eligible Earnings<input name="reward" type="number" min={1} max={1e12} step={1} required /></label>
        <FromMonth label="First month" /><label>Note for hosts (optional)<textarea name="description" maxLength={500} rows={2} /></label><Reason /></ActionForm></Modal>}
      {ending && <Modal title={`End rule: ${ending.name}`} onClose={() => setEnding(null)}><ActionForm submit="End rule" danger onCancel={() => setEnding(null)} onSubmit={async (f) => { await api('POST', `/host-pay-rules/${ending.id}/end`, { until: f.get('from') as string, reason: f.get('reason') as string }); finish('The end of the rule is saved.'); }}>
        <FromMonth label="First month without this rule" /><p className="muted">Hosts have been working towards this rule, so ending it from next month is fairer than from this month.</p><Reason /></ActionForm></Modal>}
    </>
  );
}
