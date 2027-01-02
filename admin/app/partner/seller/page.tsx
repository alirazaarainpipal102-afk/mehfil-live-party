'use client';
import { useState } from 'react';
import { num, pkr, usd, when } from '../../../lib/format';
import { hundredths, Pager, picture, priceAt, text } from '../../../lib/money';
import { papi, usePartnerLoad, useT } from '../../../lib/partner';
import { ActionForm, Loaded, Modal, Table } from '../../../lib/ui';

const STATE: Record<string, [string, string]> = {
  completed: ['Completed', 'مکمل'], disputed: ['Disputed', 'شکایت'], reversed: ['Reversed', 'واپس'], pending: ['Waiting for you', 'آپ کا انتظار'], under_review: ['With the office', 'دفتر کے پاس'], approved: ['Approved', 'منظور'],
  processing: ['To be paid', 'ادائیگی باقی'], rejected: ['Rejected', 'مسترد'], cancelled: ['Cancelled', 'منسوخ'], applied: ['Under review', 'زیرِ غور'], suspended: ['Suspended', 'معطل'],
};
const useBadge = () => { const t = useT(); return (s: string) => <span className="status">{STATE[s] ? t(...STATE[s]) : s}</span>; };

function Apply({ onDone }: { onDone: () => void }) {
  const t = useT();
  return (
    <div className="card"><h2>{t('Become a coin seller', 'کوائن سیلر بنیں')}</h2><p className="muted">{t('Sellers buy coins from Mehfil Live and sell them to customers. The office checks every application.', 'سیلر محفل لائیو سے کوائنز خرید کر کسٹمرز کو بیچتے ہیں۔ ہر درخواست دفتر دیکھتا ہے۔')}</p>
      <ActionForm submit={t('Send application', 'درخواست بھیجیں')} onSubmit={async (f) => { await papi('POST', '/seller/apply', { businessName: text(f, 'name'), contact: text(f, 'contact') }); onDone(); }}>
        <label>{t('Business name', 'کاروبار کا نام')}<input name="name" required minLength={3} maxLength={60} /></label><label>{t('Contact shown to customers', 'رابطہ جو کسٹمرز کو نظر آئے گا')}<input name="contact" required minLength={5} maxLength={100} placeholder="0300 1234567" /></label></ActionForm></div>
  );
}

function Sell({ rate, onClose, onDone }: { rate: number; onClose: () => void; onDone: (m: string) => void }) {
  const t = useT(), [buyer, setBuyer] = useState<any>(null), [requestId] = useState(() => crypto.randomUUID()), [coins, setCoins] = useState(0);
  return (
    <Modal title={t('Sell coins', 'کوائنز بیچیں')} onClose={onClose}>
      {!buyer ? <ActionForm key="find" submit={t('Find customer', 'کسٹمر تلاش کریں')} onCancel={onClose} onSubmit={async (f) => setBuyer(await papi('GET', `/seller/buyers/${encodeURIComponent(text(f, 'id'))}`))}>
        <label>{t('Customer ID', 'کسٹمر کی آئی ڈی')}<input name="id" dir="ltr" inputMode="numeric" pattern="[0-9]+" required autoFocus placeholder="10000001" /></label></ActionForm>
        : <ActionForm key="sell" submit={t('Send coins', 'کوائنز بھیجیں')} onCancel={onClose} onSubmit={async (f) => {
          const coins = Number(f.get('coins'));
          await papi('POST', '/seller/sales', { buyerPublicId: buyer.publicId, coins, pricePaisa: hundredths(f, 'price'), requestId });
          onDone(t(`${num(coins)} coins sent to ${buyer.displayName}.`, `${buyer.displayName} کو ${num(coins)} کوائنز بھیج دیے گئے۔`));
        }}>
          <p><strong>{buyer.displayName}</strong> <bdi dir="ltr" className="muted">@{buyer.username} · {buyer.publicId}</bdi></p>
          <p className="notice">{t('Check the name with your customer and take the money first. You cannot undo a sale.', 'پہلے کسٹمر سے نام کی تصدیق کریں اور رقم وصول کریں۔ فروخت واپس نہیں ہو سکتی۔')}</p>
          <label>{t('Coins', 'کوائنز')}<input name="coins" type="number" dir="ltr" min={1} step={1} required autoFocus onChange={(e) => setCoins(Number(e.target.value))} /></label><label>{t('Money you received, in PKR', 'وصول شدہ رقم، روپے میں')}<input key={coins} name="price" type="number" dir="ltr" min={0} step={0.01} required defaultValue={coins ? priceAt(coins, rate) / 100 : undefined} /></label></ActionForm>}
    </Modal>
  );
}

/** What the customer was promised. */
const owes = (w: any) => (w.payoutCoins ? `${num(w.payoutCoins)} coins` : w.payoutPaisa === null ? usd(w.usdCents) : pkr(w.payoutPaisa));

function Payouts({ onChange }: { onChange: () => void }) {
  const t = useT(), badge = useBadge(), state = usePartnerLoad<any[]>('/seller/withdrawals'), [open, setOpen] = useState<{ w: any; step: 'accept' | 'paid' | 'decline' } | null>(null);
  const go = async (body: object) => { await papi('POST', `/seller/withdrawals/${open!.w.id}/${open!.step}`, body); setOpen(null); void state.reload(); onChange(); };
  const NAME = { accept: t('Accept', 'قبول کریں'), paid: t('I have paid', 'میں نے رقم بھیج دی'), decline: t('Decline', 'انکار کریں') };
  return (
    <><h2>{t('Customer withdrawals', 'کسٹمرز کی رقم نکالنے کی درخواستیں')}</h2>
      <Loaded state={state}>{(rows) => <Table head={[t('When', 'کب'), t('Customer', 'کسٹمر'), t('Amount', 'رقم'), t('Pay to', 'کس اکاؤنٹ میں'), t('Status', 'حالت'), '']} empty={t('No requests.', 'کوئی درخواست نہیں۔')}>
        {rows.map((w) => <tr key={w.id}><td><bdi dir="ltr">{when(w.createdAt)}</bdi></td><td><bdi dir="ltr">@{w.username}</bdi><br /><span className="muted">{w.userPublicId}</span></td><td className="n">{owes(w)}{w.payoutPaisa !== null && <><br /><span className="muted">{w.payoutCoins ? pkr(w.payoutPaisa) : usd(w.usdCents)}</span></>}</td>
          <td>{w.payoutAccount ? <><bdi dir="ltr">{w.payoutAccount}</bdi><br /><span className="muted">{w.payoutMethod}, {w.payoutName}</span></> : '—'}</td>
          <td>{w.status === 'processing' && w.paidAt ? <span className="status">{t('Waiting for the customer', 'کسٹمر کی تصدیق کا انتظار')}</span> : w.waitingForOffice ? <span className="status">{t('Waiting for the office', 'دفتر کی منظوری کا انتظار')}</span> : badge(w.status)}{w.settled && <><br /><span className="muted">{t('Settled', 'حساب ہو گیا')}</span></>}{w.decisionReason && <><br /><span className="muted">{w.decisionReason}</span></>}</td>
          <td><div className="row">{w.canAccept && <button className="primary" onClick={() => setOpen({ w, step: 'accept' })}>{NAME.accept}</button>}{w.status === 'processing' && !w.paidAt && <button className="primary" onClick={() => setOpen({ w, step: 'paid' })}>{NAME.paid}</button>}{['pending', 'under_review', 'approved', 'processing'].includes(w.status) && !w.paidAt && <button onClick={() => setOpen({ w, step: 'decline' })}>{NAME.decline}</button>}</div></td></tr>)}
      </Table>}</Loaded>
      {open && <Modal title={NAME[open.step]} onClose={() => setOpen(null)}>
        {open.step === 'accept' && <p>{open.w.payoutCoins ? t(`${num(open.w.payoutCoins)} coins go from your stock to this customer at once. The office pays you ${pkr(open.w.payoutPaisa)} with your commission.`, `${num(open.w.payoutCoins)} کوائنز فوراً آپ کے اسٹاک سے اس کسٹمر کو چلے جائیں گے۔ دفتر آپ کو ${pkr(open.w.payoutPaisa)} کمیشن کے ساتھ ادا کرے گا۔`) : t(`You agree to pay ${owes(open.w)} to this customer from your own money. The office pays you back with your commission.`, `آپ اپنی رقم سے اس کسٹمر کو ${owes(open.w)} ادا کریں گے۔ دفتر آپ کو کمیشن کے ساتھ واپس ادا کرے گا۔`)}</p>}
        <ActionForm submit={NAME[open.step]} danger={open.step === 'decline'} onCancel={() => setOpen(null)} onSubmit={async (f) => {
          if (open.step === 'accept') return go({});
          if (open.step === 'decline') return go({ reason: text(f, 'reason') });
          const file = picture(f, 'proof');
          return go({ paymentReference: text(f, 'reference'), paidPaisa: hundredths(f, 'amount'), ...(file && { proofFileId: (await papi('POST', '/files/payout-proof', file)).id }) });
        }}>
          {open.step === 'paid' && <><p><bdi dir="ltr">{open.w.payoutAccount}</bdi>, {open.w.payoutName}: <strong>{owes(open.w)}</strong></p><label>{t('Transaction number', 'ٹرانزیکشن نمبر')}<input name="reference" dir="ltr" required minLength={6} maxLength={80} /></label><label>{t('Amount sent, in PKR', 'بھیجی گئی رقم، روپے میں')}<input name="amount" type="number" dir="ltr" min={1} step={0.01} required defaultValue={open.w.payoutPaisa === null ? undefined : open.w.payoutPaisa / 100} /></label><label>{t('Screenshot (optional, 2 MB)', 'اسکرین شاٹ (اختیاری، 2 ایم بی)')}<input name="proof" type="file" accept="image/jpeg,image/png,image/webp" /></label></>}
          {open.step === 'decline' && <label>{t('Reason (the customer sees this)', 'وجہ (کسٹمر کو نظر آئے گی)')}<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>}
        </ActionForm></Modal>}</>
  );
}
function History() {
  const t = useT(), badge = useBadge(), [page, setPage] = useState(1), state = usePartnerLoad(`/seller/transactions?page=${page}`), paid = usePartnerLoad<any[]>('/seller/settlements');
  const KIND: Record<string, string> = { stock_in: t('Stock bought', 'اسٹاک خریدا'), stock_out: t('Stock taken back', 'اسٹاک واپس لیا گیا'), sale: t('Sale', 'فروخت') };
  return (
    <><h2>{t('Stock and sales', 'اسٹاک اور فروخت')}</h2><Loaded state={state}>{(d) => <><Table head={[t('When', 'کب'), t('What', 'کیا'), t('Coins', 'کوائنز'), t('Price', 'قیمت'), t('Customer', 'کسٹمر'), t('Status', 'حالت')]} empty={t('Nothing yet.', 'ابھی کچھ نہیں۔')}>
      {d.rows.map((x: any) => <tr key={x.id}><td><bdi dir="ltr">{when(x.createdAt)}</bdi></td><td>{KIND[x.kind]}</td><td className="n">{num(x.coins)}{x.commissionCoins > 0 && <><br /><span className="muted">{num(x.commissionCoins)} {t('commission', 'کمیشن')}</span></>}</td><td className="n">{x.pricePaisa === null ? '—' : pkr(x.pricePaisa)}</td><td>{x.buyerUsername ? <bdi dir="ltr">@{x.buyerUsername}</bdi> : '—'}</td><td>{badge(x.status)}</td></tr>)}</Table><Pager page={page} total={d.total} onPage={setPage} /></>}</Loaded>
      <h2>{t('Payments from the office', 'دفتر کی طرف سے ادائیگیاں')}</h2><Loaded state={paid}>{(rows) => <Table head={[t('When', 'کب'), t('Withdrawals', 'درخواستیں'), t('Amount', 'رقم'), t('Sent', 'بھیجی گئی'), t('Reference', 'حوالہ')]} empty={t('None yet.', 'ابھی کوئی نہیں۔')}>
        {rows.map((x) => <tr key={x.id}><td><bdi dir="ltr">{when(x.createdAt)}</bdi></td><td className="n">{x.withdrawals}</td><td className="n">{usd(x.usdCents + x.commissionCents)}</td><td className="n">{pkr(x.paidPaisa)}</td><td><bdi dir="ltr">{x.paymentReference}</bdi></td></tr>)}</Table>}</Loaded></>
  );
}

export default function SellerPage() {
  const t = useT(), badge = useBadge(), state = usePartnerLoad('/seller'), [selling, setSelling] = useState(false), [done, setDone] = useState(''), [version, setVersion] = useState(0);
  return (
    <Loaded state={state}>{({ seller: s, stats, owed, tradingEnabled, coinsPer1000Pkr }) => {
      if (!s) return <Apply onDone={state.reload} />;
      if (s.status !== 'approved') return <><div className="card"><div className="top"><h1>{s.businessName}</h1>{badge(s.status)}</div><p>{s.status === 'applied' ? t('Your application is being checked.', 'آپ کی درخواست دیکھی جا رہی ہے۔') : s.decisionReason}</p></div>{s.status === 'rejected' && <Apply onDone={state.reload} />}</>;
      const left = s.dailySaleLimit === null ? null : Math.max(0, s.dailySaleLimit - stats.soldToday);
      const tiles: [string, string][] = [[t('Coins in stock', 'اسٹاک میں کوائنز'), num(stats.inventory)], [t('Sold today', 'آج کی فروخت'), num(stats.soldToday)], ...(left === null ? [] : [[t('You can still sell today', 'آج مزید بیچ سکتے ہیں'), num(left)] as [string, string]]),
        [t('Sold in total', 'کل فروخت'), num(stats.soldTotal)], [t('Money from sales', 'فروخت کی رقم'), pkr(stats.salesPaisa)], [t('The office owes you', 'دفتر پر آپ کی رقم'), owed.payoutPaisa > 0 ? pkr(owed.payoutPaisa) : usd(owed.usdCents + owed.commissionCents)], [t('Open withdrawal requests', 'کھلی درخواستیں'), num(stats.openWithdrawals)]];
      return (
        <>
          <div className="top"><div><h1>{s.businessName}</h1><span className="muted">{t('Seller ID', 'سیلر آئی ڈی')} <bdi dir="ltr">{s.code}</bdi> · {t('Stock commission', 'اسٹاک کمیشن')} {s.commissionBps / 100}%</span></div><button className="primary" disabled={!tradingEnabled} onClick={() => { setDone(''); setSelling(true); }}>{t('Sell coins', 'کوائنز بیچیں')}</button></div>
          {!tradingEnabled && <p className="notice">{t('Sales are not open yet.', 'فروخت ابھی شروع نہیں ہوئی۔')}</p>}
          {done && <p className="notice good" role="status">{done}</p>}
          <div className="tiles">{tiles.map(([l, v]) => <div className="tile" key={l}><span>{l}</span><strong className={v.length > 9 ? 'long' : undefined}>{v}</strong></div>)}</div>
          {(s.canPayWithdrawals || stats.openWithdrawals > 0) && <Payouts onChange={state.reload} />}
          <History key={version} />
          {selling && <Sell rate={coinsPer1000Pkr} onClose={() => setSelling(false)} onDone={(m) => { setSelling(false); setDone(m); setVersion((v) => v + 1); void state.reload(); }} />}
        </>
      );
    }}</Loaded>
  );
}
