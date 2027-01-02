'use client';
import { useState } from 'react';
import { num } from '../../../lib/format';
import { papi, usePartnerLoad, useT } from '../../../lib/partner';
import { Adult, Amount, State, Tile, useDate, useWords } from '../../../lib/partner-ui';
import { ActionForm, Loaded, Modal, Table } from '../../../lib/ui';
import { hours, inUsd, monthName, MonthSelect, percent, Progress, thisMonth } from '../../../lib/work';

function Numbers({ minutes, gifts }: { minutes: number; gifts: number }) {
  const t = useT();
  return <><label>{t('Hours on the microphone in a month (0 for none)', 'مہینے میں مائیک کے گھنٹے (0 = کوئی نہیں)')}<input name="hours" dir="ltr" type="number" min={0} max={744} step={1} required defaultValue={Math.round(minutes / 60)} /></label>
    <label>{t('Diamonds from gifts in a month (0 for none)', 'مہینے میں گفٹس کے ہیرے (0 = کوئی نہیں)')}<input name="gifts" dir="ltr" type="number" min={0} max={1e12} step={1} required defaultValue={gifts} /></label></>;
}

export default function AgencyDashboard() {
  const t = useT(), date = useDate(), words = useWords(), locale = t('en-GB', 'ur-PK'), [month, setMonth] = useState(thisMonth), state = usePartnerLoad(`/me/agency?month=${month}`);
  const [removing, setRemoving] = useState<any>(null), [target, setTarget] = useState<any>(null), [planning, setPlanning] = useState(false), [error, setError] = useState(''), [done, setDone] = useState('');
  const decide = async (id: string, accept: boolean) => { setError(''); setDone(''); try { await papi('POST', `/me/agency/requests/${id}`, { accept }); } catch (e) { setError((e as Error).message); } void state.reload(); };
  return (
    <Loaded state={state}>{(d) => {
      const a = d.agency, s = d.report?.stats, active = a?.status === 'approved', usd = (n: number) => inUsd(n, d.earningsPerUsd);
      const say = (p: any) => `${t(`${p.minMinutes / 60} hours and ${num(p.minGiftEarnings)} diamonds`, `${p.minMinutes / 60} گھنٹے اور ${num(p.minGiftEarnings)} ہیرے`)}. ${t(`Bonus: ${percent(p.shareBps)} of the commission on their gifts.`, `بونس: ان کے گفٹس کے کمیشن کا ${percent(p.shareBps)}`)}`, latest = d.nextPlan ?? d.plan;
      return (
        <>
          <div className="top"><div><h1>{a?.approvedAt ? a.name : t('Agency dashboard', 'ایجنسی ڈیش بورڈ')}</h1>{a?.code && <span className="muted">{t('Agency ID', 'ایجنسی آئی ڈی')} <bdi dir="ltr">{a.code}</bdi></span>}</div>
            {a && <div className="row"><State value={a.status} />{d.report && <MonthSelect label={t('Month', 'مہینہ')} value={month} onChange={setMonth} locale={locale} />}</div>}</div>
          {error && <p className="notice bad" role="alert">{error}</p>}{done && <p className="notice good" role="status">{done}</p>}
          {a?.status === 'applied' && <p className="notice">{t(`The application for ${a.name} was sent on ${date(a.appliedAt)}. You will get a notification when it is decided.`, `${a.name} کی درخواست ${date(a.appliedAt)} کو بھیجی گئی۔ فیصلہ ہونے پر آپ کو اطلاع ملے گی۔`)}</p>}
          {a && ['rejected', 'suspended'].includes(a.status) && <p className="notice bad">{a.status === 'rejected' ? t('Your application was not accepted.', 'آپ کی درخواست منظور نہیں ہوئی۔') : t('This agency is suspended.', 'یہ ایجنسی معطل ہے۔')} {a.reason}</p>}
          {(!a || (a.status === 'rejected' && a.owner)) && <div className="card"><h2>{t('Register an agency', 'ایجنسی رجسٹر کریں')}</h2>
            <p className="muted">{t('An agency brings hosts together and earns commission on their gift earnings. Our team checks every application and sets the commission.', 'ایجنسی ہوسٹس کو اکٹھا کرتی ہے اور ان کی گفٹس کی کمائی پر کمیشن پاتی ہے۔ ہماری ٹیم ہر درخواست دیکھتی ہے اور کمیشن طے کرتی ہے۔')}</p>
            <ActionForm submit={t('Send application', 'درخواست بھیجیں')} onSubmit={async (f) => { await papi('POST', '/me/agency/apply', { name: f.get('name') as string, contact: f.get('contact') as string, adult: true }); void state.reload(); }}>
              <label>{t('Agency name', 'ایجنسی کا نام')}<input name="name" required minLength={3} maxLength={40} defaultValue={a?.name} /></label><label>{t('How we can reach you (WhatsApp or email)', 'آپ سے رابطہ (واٹس ایپ یا ای میل)')}<input name="contact" dir="ltr" required minLength={5} maxLength={100} /></label><Adult /></ActionForm></div>}

          {s && <>
            <div className="tiles">
              <Tile label={t('Hosts', 'ہوسٹس')}>{num(d.report.members.filter((m: any) => m.current && m.role === 'host').length)}</Tile>
              <Tile label={t('Gift earnings of your hosts', 'آپ کے ہوسٹس کی گفٹس کی کمائی')}><Amount n={s.giftEarnings} /></Tile>
              <Tile label={t('Rank', 'درجہ')}><bdi dir="ltr">{s.rank} / {s.of}</bdi></Tile>
              {a.owner && <Tile label={month === thisMonth() ? t('Commission so far', 'اب تک کا کمیشن') : t('Commission', 'کمیشن')} note={`${percent(s.commissionBps)}${s.hostBonus ? ` · ${t('to hosts', 'میزبانوں کو')} ${num(s.hostBonus)}` : ''} · ≈ ${usd(s.net)}`}><Amount n={s.net} /></Tile>}
            </div>
            <div className="two gap">
              <div className="card"><h2>{t('Monthly target', 'ماہانہ ہدف')}</h2><Progress label={t('Gift earnings of your hosts', 'آپ کے ہوسٹس کی گفٹس کی کمائی')} value={s.giftEarnings} target={s.monthlyTarget} show={num} none={t('No target set', 'کوئی ہدف مقرر نہیں')} />
                {a.owner && s.targetRequired && <p className="muted">{t('Commission is paid only for months that reach the target.', 'کمیشن صرف ان مہینوں کا ملتا ہے جن میں ہدف پورا ہو۔')}</p>}</div>
              <div className="card"><div className="top"><h2 style={{ margin: 0 }}>{t('Target for my hosts', 'میرے میزبانوں کا ہدف')}</h2>{a.owner && active && <button onClick={() => { setDone(''); setPlanning(true); }}>{t('Change target', 'ہدف بدلیں')}</button>}</div>
                <p>{d.plan ? say(d.plan) : t('You have not set a target for your hosts.', 'آپ نے اپنے میزبانوں کا ہدف مقرر نہیں کیا۔')}</p>{d.nextPlan && <p className="muted">{t(`From ${monthName(d.nextPlan.from, locale)}:`, `${monthName(d.nextPlan.from, locale)} سے:`)} {say(d.nextPlan)}</p>}</div>
              {active && <div className="card"><h2>{t('Invite a host', 'ہوسٹ کو دعوت دیں')}</h2><ActionForm submit={t('Send invitation', 'دعوت بھیجیں')} onSubmit={async (f) => { setDone(''); await papi('POST', '/me/agency/invitations', { publicId: Number(f.get('id')) }); setDone(t('Invitation sent.', 'دعوت بھیج دی گئی۔')); void state.reload(); }}>
                <label>{t('User ID', 'یوزر آئی ڈی')}<input name="id" dir="ltr" inputMode="numeric" pattern="[0-9]{1,12}" required /></label></ActionForm></div>}
            </div>
          </>}
          {active && d.requests.length > 0 && <><h2>{t('Requests and invitations', 'درخواستیں اور دعوتیں')}</h2>
            <Table head={[t('Person', 'فرد'), t('Kind', 'قسم'), t('Date', 'تاریخ'), '']} empty="">{d.requests.map((r: any) => <tr key={r.id}><td>{r.displayName}<br /><span className="muted">{r.publicId}</span></td><td>{r.kind === 'request' ? t('Wants to join', 'شامل ہونا چاہتے ہیں') : t('Invited, no answer yet', 'دعوت دی گئی، جواب باقی')}</td><td>{date(r.createdAt)}</td>
              <td><div className="row">{r.kind === 'request' && (r.hostStatus === 'approved' ? <button className="primary" onClick={() => decide(r.id, true)}>{t('Accept', 'قبول کریں')}</button> : <span className="muted">{t('Not an approved host yet', 'ابھی منظور شدہ ہوسٹ نہیں')}</span>)}<button onClick={() => decide(r.id, false)}>{r.kind === 'request' ? t('Decline', 'انکار کریں') : t('Withdraw', 'واپس لیں')}</button></div></td></tr>)}</Table></>}
          {d.report && <><h2>{t(`Members in ${monthName(month, locale)}`, `${monthName(month, locale)} کے ارکان`)}</h2>
            <Table head={[t('Person', 'فرد'), t('Role', 'کردار'), t('Time on microphone', 'مائیک پر وقت'), t('Gift earnings', 'گفٹس کی کمائی'), t('Today', 'آج'), '']} empty={t('No members.', 'کوئی رکن نہیں۔')}>{d.report.members.map((m: any) => <tr key={m.userId}><td>{m.displayName}<br /><span className="muted">{m.publicId}</span></td><td>{m.current ? words(m.role) : t('Left', 'چھوڑ گئے')}{m.current && m.role === 'host' && m.hostStatus !== 'approved' && <> <State value={m.hostStatus} /></>}</td>
              <td className="n"><bdi dir="ltr">{hours(m.minutes)}{m.targetMinutes > 0 && ` / ${hours(m.targetMinutes)}`}</bdi></td><td className="n"><Amount n={m.giftEarnings} />{m.targetEarnings > 0 && <><br /><span className="muted">{t('of', 'ہدف')} <Amount n={m.targetEarnings} /></span></>}</td>
              <td className="n">{m.now ? <><Amount n={m.now.day.giftEarnings} /><br /><span className="muted">{t('week', 'ہفتہ')} <Amount n={m.now.week.giftEarnings} /></span></> : '—'}</td><td>{active && m.current && m.role === 'host' && <div className="row"><button aria-label={t(`Set target for ${m.displayName}`, `${m.displayName} کا ہدف`)} onClick={() => setTarget(m)}>{t('Target', 'ہدف')}</button><button aria-label={t(`Remove ${m.displayName}`, `${m.displayName} کو نکالیں`)} onClick={() => setRemoving(m)}>{t('Remove', 'نکالیں')}</button></div>}</td></tr>)}</Table></>}
          {a?.owner && d.report && <><h2>{t('Commission payments', 'کمیشن کی ادائیگیاں')}</h2>
            <Table head={[t('Month', 'مہینہ'), t('Gift earnings', 'گفٹس کی کمائی'), t('Commission', 'کمیشن'), t('Payment', 'ادائیگی')]} empty={t('Nothing yet. Commission is worked out after a month ends.', 'ابھی کچھ نہیں۔ کمیشن مہینہ ختم ہونے کے بعد طے ہوتا ہے۔')}>{d.report.history.map((h: any) => <tr key={h.month}><td>{monthName(h.month, locale)}</td><td className="n"><Amount n={h.giftEarnings} /></td><td className="n"><Amount n={h.amount} /> <span className="muted">({percent(h.commissionBps)})</span></td><td><State value={h.status} /></td></tr>)}</Table></>}
          {target && <Modal title={t(`Target: ${target.displayName}`, `ہدف: ${target.displayName}`)} onClose={() => setTarget(null)}><ActionForm submit={t('Save', 'محفوظ کریں')} onSubmit={async (f) => { await papi('PUT', `/me/agency/hosts/${target.userId}/targets`, { targetMinutes: Number(f.get('hours')) * 60, targetEarnings: Number(f.get('gifts')) }); setTarget(null); void state.reload(); }}>
            <Numbers minutes={target.targetMinutes} gifts={target.targetEarnings} /></ActionForm></Modal>}
          {planning && <Modal title={t('Target for my hosts', 'میرے میزبانوں کا ہدف')} onClose={() => setPlanning(false)}><ActionForm submit={t('Save', 'محفوظ کریں')} onSubmit={async (f) => {
            const r = await papi('PUT', '/me/agency/plan', { minMinutes: Number(f.get('hours')) * 60, minGiftEarnings: Number(f.get('gifts')), shareBps: Math.round(Number(f.get('share')) * 100) }); setPlanning(false); setDone(t(`Saved. It counts from ${monthName(r.from, locale)}.`, `محفوظ ہو گیا۔ یہ ${monthName(r.from, locale)} سے لاگو ہے۔`)); void state.reload();
          }}><p className="muted">{t('The bonus comes out of your commission, never out of the host’s diamonds. A change starts next month.', 'بونس آپ کے کمیشن سے جاتا ہے، میزبان کے ہیروں سے کبھی نہیں۔ تبدیلی اگلے مہینے سے شروع ہوتی ہے۔')}</p>
            <Numbers minutes={latest?.minMinutes ?? 0} gifts={latest?.minGiftEarnings ?? 0} /><label>{t('Bonus: % of the commission on the host’s gifts (0 to 90)', 'بونس: میزبان کے گفٹس کے کمیشن کا % (0 سے 90)')}<input name="share" dir="ltr" type="number" min={0} max={90} step={1} required defaultValue={(latest?.shareBps ?? 0) / 100} /></label></ActionForm></Modal>}
          {removing && <Modal title={t('Remove host', 'ہوسٹ کو نکالیں')} onClose={() => setRemoving(null)}><ActionForm submit={t('Remove', 'نکالیں')} danger onSubmit={async () => { await papi('DELETE', `/me/agency/hosts/${removing.userId}`); setRemoving(null); void state.reload(); }}><p>{t(`Remove ${removing.displayName} from the agency? What they earned until now still counts for you.`, `${removing.displayName} کو ایجنسی سے نکال دیں؟ اب تک کی کمائی آپ کے حساب میں رہے گی۔`)}</p></ActionForm></Modal>}
        </>
      );
    }}</Loaded>
  );
}
