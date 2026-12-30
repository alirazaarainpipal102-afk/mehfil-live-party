'use client';
import { useState } from 'react';
import { DayChart } from '../../../lib/chart';
import { num } from '../../../lib/format';
import { papi, usePartnerLoad, useT } from '../../../lib/partner';
import { Adult, Amount, State, Tile, useDate } from '../../../lib/partner-ui';
import { ActionForm, Loaded, Modal, Table } from '../../../lib/ui';
import { hours, inUsd, monthName, MonthSelect, Progress, thisMonth } from '../../../lib/work';

function Apply({ again, onDone }: { again: boolean; onDone: () => void }) {
  const t = useT();
  return (
    <div className="card"><h2>{again ? t('Apply again', 'دوبارہ درخواست دیں') : t('Become a host', 'ہوسٹ بنیں')}</h2>
      <p className="muted">{t('Hosts run voice rooms, earn from gifts and can earn a monthly reward. Our team checks every application.', 'ہوسٹ وائس رومز چلاتے ہیں، گفٹس سے کماتے ہیں اور ماہانہ انعام بھی حاصل کر سکتے ہیں۔ ہماری ٹیم ہر درخواست دیکھتی ہے۔')}</p>
      <ActionForm submit={t('Send application', 'درخواست بھیجیں')} onSubmit={async (f) => { const agencyCode = (f.get('code') as string).trim(); await papi('POST', '/me/host/apply', { about: f.get('about') as string, ...(agencyCode && { agencyCode }), adult: true }); onDone(); }}>
        <label>{t('What will you do in your rooms?', 'آپ اپنے رومز میں کیا کریں گے؟')}<textarea name="about" required minLength={5} maxLength={500} rows={3} /></label>
        <label>{t('Agency ID (optional)', 'ایجنسی آئی ڈی (اختیاری)')}<input name="code" dir="ltr" pattern="[A-Za-z0-9]{3,12}" /></label><Adult />
      </ActionForm></div>
  );
}

export default function HostDashboard() {
  const t = useT(), date = useDate(), locale = t('en-GB', 'ur-PK'), [month, setMonth] = useState(thisMonth), state = usePartnerLoad(`/me/host?month=${month}`);
  const [leaving, setLeaving] = useState(false), [error, setError] = useState('');
  const act = async (fn: () => Promise<unknown>) => { setError(''); try { await fn(); } catch (e) { setError((e as Error).message); } void state.reload(); };
  return (
    <Loaded state={state}>{(d) => {
      const h = d.host, s = d.report?.stats, current = month === thisMonth(), usd = (n: number) => inUsd(n, d.earningsPerUsd);
      const need = s && current ? d.rules.find((r: any) => r.period === 'month' && r.rewardEarnings > s.salary) : null, each: Record<string, string> = { day: t('Day', 'دن'), week: t('Week', 'ہفتہ'), month: t('Month (salary)', 'مہینہ (تنخواہ)') };
      const goals = s && current ? (['day', 'week'] as const).flatMap((p) => {
        const mine = d.rules.filter((r: any) => r.period === p), have = d.report.now[p], got = mine.filter((r: any) => have.minutes >= r.minMinutes && have.giftEarnings >= r.minGiftEarnings).at(-1), next = mine.find((r: any) => r.rewardEarnings > (got?.rewardEarnings ?? 0));
        return mine.length ? [{ p, have, got, next }] : [];
      }) : [];
      return (
        <>
          <div className="top"><h1>{t('Host dashboard', 'ہوسٹ ڈیش بورڈ')}</h1>{h && <div className="row"><State value={h.status} />{d.report && <MonthSelect label={t('Month', 'مہینہ')} value={month} onChange={setMonth} locale={locale} />}</div>}</div>
          {error && <p className="notice bad" role="alert">{error}</p>}
          {h?.status === 'applied' && <p className="notice">{t(`Your application was sent on ${date(h.appliedAt)}. You will get a notification when it is decided.`, `آپ کی درخواست ${date(h.appliedAt)} کو بھیجی گئی۔ فیصلہ ہونے پر آپ کو اطلاع ملے گی۔`)}</p>}
          {h && ['rejected', 'suspended'].includes(h.status) && <p className="notice bad">{h.status === 'rejected' ? t('Your application was not accepted.', 'آپ کی درخواست منظور نہیں ہوئی۔') : t('Your host account is suspended.', 'آپ کا ہوسٹ اکاؤنٹ معطل ہے۔')} {h.reason}</p>}
          {(!h || h.status === 'rejected') && <Apply again={!!h} onDone={state.reload} />}

          {d.requests.map((r: any) => <div className="notice top" key={r.id}><span>{r.kind === 'invitation' ? `${t(`${r.agencyName} invites you to join.`, `${r.agencyName} نے آپ کو شامل ہونے کی دعوت دی ہے۔`)}${h?.status === 'approved' ? '' : ` ${t('You can accept when you are an approved host.', 'میزبان منظور ہونے کے بعد آپ قبول کر سکتے ہیں۔')}`}` : t(`You asked to join ${r.agencyName}.`, `آپ نے ${r.agencyName} میں شامل ہونے کی درخواست دی ہے۔`)}</span>
            <span className="row">{r.kind === 'invitation' && h?.status === 'approved' && <button className="primary" onClick={() => act(() => papi('POST', `/me/host/requests/${r.id}`, { accept: true }))}>{t('Accept', 'قبول کریں')}</button>}
              <button onClick={() => act(() => papi('POST', `/me/host/requests/${r.id}`, { accept: false }))}>{r.kind === 'invitation' ? t('Decline', 'انکار کریں') : t('Withdraw', 'واپس لیں')}</button></span></div>)}

          {s && <>
            <div className="tiles">
              <Tile label={t('Time on microphone', 'مائیک پر وقت')}><bdi dir="ltr">{hours(s.minutes)}</bdi></Tile>
              <Tile label={t('Gift earnings', 'گفٹس کی کمائی')} note={`≈ ${usd(s.giftEarnings)}`}><Amount n={s.giftEarnings} /></Tile>
              <Tile label={t('Rank', 'درجہ')}><bdi dir="ltr">{s.rank} / {s.of}</bdi></Tile>
              <Tile label={t('Days worked', 'کام کے دن')}>{s.days}</Tile>
              <Tile label={current ? t('Salary and bonus so far', 'اب تک کی تنخواہ اور بونس') : t('Salary and bonus', 'تنخواہ اور بونس')} note={s.reward ? `≈ ${usd(s.reward)}` : undefined}><Amount n={s.reward} /></Tile>
            </div>
            <div className="two gap">
              <div className="card"><h2>{t('My targets', 'میرے ہدف')}</h2>
                <Progress label={t('Time on microphone', 'مائیک پر وقت')} value={s.minutes} target={h.targetMinutes} show={hours} none={t('No target set', 'کوئی ہدف مقرر نہیں')} />
                <Progress label={t('Gift earnings', 'گفٹس کی کمائی')} value={s.giftEarnings} target={h.targetEarnings} show={num} none={t('No target set', 'کوئی ہدف مقرر نہیں')} /></div>
              <div className="card"><h2>{t('Salary and bonus', 'تنخواہ اور بونس')}</h2><dl><dt>{t('Salary', 'تنخواہ')}{s.ruleName && ` · ${s.ruleName}`}</dt><dd><Amount n={s.salary} /></dd>
                <dt>{t(`Target bonus (${s.daysMet} days, ${s.weeksMet} weeks)`, `اہداف کا بونس (${s.daysMet} دن، ${s.weeksMet} ہفتے)`)}</dt><dd><Amount n={s.bonus} /></dd><dt>{t('Bonus from the agency', 'ایجنسی کی طرف سے بونس')}</dt><dd><Amount n={s.agencyBonus} /></dd></dl></div>
              {goals.map(({ p, have, got, next }) => <div className="card" key={p}><h2>{p === 'day' ? t('Daily target', 'روزانہ کا ہدف') : t('Weekly target', 'ہفتے کا ہدف')}</h2>
                {got && <p>✓ {t('Bonus reached:', 'بونس حاصل:')} <Amount n={got.rewardEarnings} /></p>}
                {next ? <><p className="muted">{t('Next bonus:', 'اگلا بونس:')} <Amount n={next.rewardEarnings} /></p>{next.minMinutes > 0 && <Progress label={t('Time on microphone', 'مائیک پر وقت')} value={have.minutes} target={next.minMinutes} show={hours} none="" />}{next.minGiftEarnings > 0 && <Progress label={t('Gift earnings', 'گفٹس کی کمائی')} value={have.giftEarnings} target={next.minGiftEarnings} show={num} none="" />}</> : <p>{t('All targets reached. Well done!', 'سب اہداف پورے ہو گئے۔ شاباش!')}</p>}</div>)}
              {d.plan && <div className="card"><h2>{t('Target of my agency', 'میری ایجنسی کا ہدف')}</h2>{d.plan.shareBps > 0 && <p className="muted">{t(`Reach it in the month and your agency gives you ${d.plan.shareBps / 100}% of its commission on your gifts.`, `مہینے میں یہ پورا کریں تو ایجنسی آپ کے گفٹس کے کمیشن کا ${d.plan.shareBps / 100}% آپ کو دیتی ہے۔`)}</p>}
                {d.plan.minMinutes > 0 && <Progress label={t('Time on microphone', 'مائیک پر وقت')} value={s.minutes} target={d.plan.minMinutes} show={hours} none="" />}{d.plan.minGiftEarnings > 0 && <Progress label={t('Gift earnings', 'گفٹس کی کمائی')} value={s.giftEarnings} target={d.plan.minGiftEarnings} show={num} none="" />}</div>}
              {need && <div className="card"><h2>{t(`Next salary: ${need.name}`, `اگلی تنخواہ: ${need.name}`)}</h2>
                <p><Amount n={need.rewardEarnings} /> <span className="muted">≈ {usd(need.rewardEarnings)}</span></p>
                {need.minMinutes > 0 && <Progress label={t('Time on microphone', 'مائیک پر وقت')} value={s.minutes} target={need.minMinutes} show={hours} none="" />}{need.minGiftEarnings > 0 && <Progress label={t('Gift earnings', 'گفٹس کی کمائی')} value={s.giftEarnings} target={need.minGiftEarnings} show={num} none="" />}</div>}
              <div dir="ltr"><DayChart title={t('Minutes on microphone per day', 'روزانہ مائیک پر منٹ')} rows={d.report.daily.map((x: any) => ({ day: x.day, n: x.minutes }))} value={hours} /></div>
              <div dir="ltr"><DayChart title={t('Gift earnings per day', 'روزانہ گفٹس کی کمائی')} rows={d.report.daily.map((x: any) => ({ day: x.day, n: x.giftEarnings }))} value={num} /></div>
            </div>
          </>}

          {h && h.status !== 'rejected' && <div className="card"><h2>{t('My agency', 'میری ایجنسی')}</h2>
            {d.agency ? <div className="top" style={{ margin: 0 }}><span>{d.agency.name} <span className="muted"><bdi dir="ltr">{d.agency.code}</bdi> · {t('since', 'از')} {date(d.agency.joinedAt)}</span></span>{d.agency.role !== 'owner' && <button onClick={() => setLeaving(true)}>{t('Leave agency', 'ایجنسی چھوڑیں')}</button>}</div>
              : h.status !== 'suspended' && <ActionForm submit={t('Ask to join', 'شامل ہونے کی درخواست')} onSubmit={async (f) => { await papi('POST', '/me/host/join', { agencyCode: f.get('code') as string }); void state.reload(); }}><p className="muted">{t('You are not in an agency. You can work without one.', 'آپ کسی ایجنسی میں نہیں ہیں۔ آپ اس کے بغیر بھی کام کر سکتے ہیں۔')}</p><label>{t('Agency ID', 'ایجنسی آئی ڈی')}<input name="code" dir="ltr" required pattern="[A-Za-z0-9]{3,12}" /></label></ActionForm>}</div>}

          <h2>{t(`Reward rules for ${monthName(month, locale)}`, `${monthName(month, locale)} کے انعام کے اصول`)}</h2>
          {d.rules.length === 0 ? <p className="muted">{t('No monthly reward is set for this month. You earn from gifts.', 'اس مہینے کے لیے کوئی ماہانہ انعام مقرر نہیں۔ آپ گفٹس سے کماتے ہیں۔')}</p> : <>
            <Table head={[t('Rule', 'اصول'), t('For each', 'ہر'), t('Time on microphone', 'مائیک پر وقت'), t('Gift earnings', 'گفٹس کی کمائی'), t('Reward', 'انعام')]} empty="">{d.rules.map((r: any) => <tr key={r.id}><td>{r.name}{r.description && <><br /><span className="muted">{r.description}</span></>}</td><td>{each[r.period]}</td><td className="n">{r.minMinutes ? <bdi dir="ltr">{hours(r.minMinutes)}</bdi> : t('Any', 'کوئی بھی')}</td><td className="n">{r.minGiftEarnings ? <Amount n={r.minGiftEarnings} /> : t('Any', 'کوئی بھی')}</td><td className="n"><Amount n={r.rewardEarnings} /><br /><span className="muted">≈ {usd(r.rewardEarnings)}</span></td></tr>)}</Table>
            <p className="muted">{t('You get the highest rule you reach: one salary a month, and one bonus for each day and each week (Monday to Sunday). It is checked after the month ends and then added to your diamonds.', 'آپ کو وہ سب سے بڑا انعام ملتا ہے جس کی شرطیں آپ پوری کریں: مہینے میں ایک تنخواہ، اور ہر دن اور ہر ہفتے (پیر سے اتوار) کا ایک بونس۔ مہینہ ختم ہونے پر جانچ کے بعد یہ آپ کے ہیروں میں شامل ہوتا ہے۔')}</p></>}
          {d.report && <><h2>{t('My months', 'میرے مہینے')}</h2>
            <Table head={[t('Month', 'مہینہ'), t('Time on microphone', 'مائیک پر وقت'), t('Gift earnings', 'گفٹس کی کمائی'), t('Reward', 'انعام'), t('Payment', 'ادائیگی')]} empty="">{d.report.history.map((m: any) => <tr key={m.month}><td>{monthName(m.month, locale)}</td><td className="n"><bdi dir="ltr">{hours(m.minutes)}</bdi></td><td className="n"><Amount n={m.giftEarnings} /></td><td className="n">{m.reward ? <Amount n={m.reward} /> : '—'}</td><td>{m.status ? <State value={m.status} /> : '—'}</td></tr>)}</Table></>}
          {leaving && <Modal title={t('Leave agency', 'ایجنسی چھوڑیں')} onClose={() => setLeaving(false)}><ActionForm submit={t('Leave', 'چھوڑیں')} danger onSubmit={async () => { await papi('DELETE', '/me/host/agency'); setLeaving(false); void state.reload(); }}><p>{t(`Leave ${d.agency?.name}? To return, the agency must accept you again.`, `${d.agency?.name} چھوڑ دیں؟ واپسی کے لیے ایجنسی کی منظوری دوبارہ چاہیے ہوگی۔`)}</p></ActionForm></Modal>}
        </>
      );
    }}</Loaded>
  );
}
