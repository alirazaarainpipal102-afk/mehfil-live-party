'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ApiError } from './api';
import { Door } from './door';
import { ActionForm, useLoad } from './ui';

/**
 * Web pages for app users who work with Mehfil Live (hosts, agencies, coin sellers). They sign in with their app account;
 * nothing here can reach administrator routes. The refresh token lives in this browser tab only, because every
 * refresh token works once and two tabs sharing one would look like a stolen token.
 */
const KEY = 'mehfil-partner-refresh', DEVICE = 'mehfil-partner-device';
let access: { token: string; until: number } | null = null, refreshing: Promise<boolean> | null = null;
const ended = { tell: () => {} };

async function call(method: string, path: string, body?: object, bearer?: string) {
  const file = body instanceof Blob;
  const r = await fetch(`/api/v1${path}`, {
    method, cache: 'no-store', body: file ? body : body && JSON.stringify(body),
    headers: { ...(bearer && { authorization: `Bearer ${bearer}` }), ...(body && { 'content-type': file ? body.type : 'application/json' }) },
  }).catch(() => { throw new ApiError(0, 'network', 'Could not reach the server. Check your connection.'); });
  const text = await r.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* reported below */ }
  if (r.ok) return data;
  throw new ApiError(r.status, data?.error?.code ?? 'unknown', data?.error?.message ?? 'The server did not answer correctly.');
}
const keep = (s: { accessToken: string; expiresInSeconds: number; refreshToken: string }) => {
  access = { token: s.accessToken, until: Date.now() + (s.expiresInSeconds - 30) * 1000 };
  sessionStorage.setItem(KEY, s.refreshToken);
};
const forget = () => { access = null; sessionStorage.removeItem(KEY); ended.tell(); };
const refresh = () => (refreshing ??= (async () => {
  const refreshToken = sessionStorage.getItem(KEY);
  if (!refreshToken) return false;
  try { keep(await call('POST', '/auth/refresh', { refreshToken })); return true; }
  catch (e) { if ((e as ApiError).status === 401) { forget(); return false; } throw e; }
})().finally(() => { refreshing = null; }));

/** Calls the API as the signed-in app user. A File is sent as it is. */
export async function papi<T = any>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: object): Promise<T> {
  if (!access || access.until < Date.now()) if (!await refresh()) throw new ApiError(401, 'unauthenticated', 'Please sign in.');
  try { return await call(method, path, body, access!.token); }
  catch (e) { if ((e as ApiError).status === 401) forget(); throw e; }
}
const get = (path: string) => papi('GET', path);
export const usePartnerLoad = <T = any,>(path: string | null) => useLoad<T>(path, get);

type Lang = 'en' | 'ur';
const LangContext = createContext<Lang>('en');
/** Both languages side by side at the place they are used: t('Hosts', 'ہوسٹس'). */
export const useT = () => { const lang = useContext(LangContext); return (en: string, ur: string) => (lang === 'ur' ? ur : en); };

const NAV: [string, string, string][] = [['/partner/host', 'Host', 'ہوسٹ'], ['/partner/agency', 'Agency', 'ایجنسی'], ['/partner/seller', 'Coin seller', 'کوائن سیلر']];

function SignIn({ onDone }: { onDone: () => void }) {
  const t = useT(), [phone, setPhone] = useState(''), [methods, setMethods] = useState<{ phone: boolean } | null>(null);
  useEffect(() => { call('GET', '/auth/methods').then(setMethods, () => setMethods({ phone: true })); }, []);
  if (methods && !methods.phone) return <p className="notice">{t('Phone sign-in is not set up yet.', 'فون سے سائن اِن ابھی دستیاب نہیں۔')}</p>;
  if (!phone) return (
    <ActionForm key="phone" submit={t('Send code', 'کوڈ بھیجیں')} onSubmit={async (f) => {
      // 0300 1234567 is how people in Pakistan write their number.
      const p = String(f.get('phone')).replace(/[\s-]/g, '').replace(/^00/, '+').replace(/^0(?=3\d{9}$)/, '+92');
      await call('POST', '/auth/otp/request', { phone: p });
      setPhone(p);
    }}>
      <label>{t('Phone number of your Mehfil Live account', 'آپ کے محفل لائیو اکاؤنٹ کا فون نمبر')}<input name="phone" type="tel" dir="ltr" required autoComplete="tel" placeholder="0300 1234567" /></label>
    </ActionForm>
  );
  return (
    <>
      <ActionForm key="code" submit={t('Sign in', 'سائن اِن')} onSubmit={async (f) => {
        let deviceId = localStorage.getItem(DEVICE);
        if (!deviceId) localStorage.setItem(DEVICE, deviceId = `web-${crypto.randomUUID()}`);
        keep(await call('POST', '/auth/otp/verify', { phone, code: f.get('code') as string, deviceId, deviceName: 'Web browser' }));
        onDone();
      }}>
        <label>{t('6-digit code sent to', '6 ہندسوں کا کوڈ، بھیجا گیا')} <bdi dir="ltr">{phone}</bdi><input name="code" dir="ltr" inputMode="numeric" pattern="[0-9]{6}" required autoFocus autoComplete="one-time-code" /></label>
      </ActionForm>
      <button className="link" onClick={() => setPhone('')}>{t('Use another number', 'دوسرا نمبر استعمال کریں')}</button>
    </>
  );
}

export function PartnerShell({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>('en'), [state, setState] = useState<'checking' | 'out' | 'in'>('checking'), path = usePathname();
  useEffect(() => {
    if (localStorage.getItem('mehfil-partner-lang') === 'ur') setLang('ur');
    ended.tell = () => setState('out');
    setState(sessionStorage.getItem(KEY) ? 'in' : 'out');
  }, []);
  const ur = lang === 'ur', t = (en: string, u: string) => (ur ? u : en);
  const language = <button lang={ur ? 'en' : 'ur'} onClick={() => { const l = ur ? 'en' : 'ur'; setLang(l); localStorage.setItem('mehfil-partner-lang', l); }}>{ur ? 'English' : 'اردو'}</button>;
  return (
    <LangContext.Provider value={lang}>
      <div lang={lang} dir={ur ? 'rtl' : 'ltr'} className="partner">
        {state === 'checking' ? <main><p className="muted" role="status">{t('Loading…', 'لوڈ ہو رہا ہے…')}</p></main>
          : state === 'out' ? <Door title={t('Sign in', 'سائن اِن')} subtitle={t('Hosts, agencies and coin sellers', 'ہوسٹس، ایجنسیاں اور کوائن سیلرز')}><SignIn onDone={() => setState('in')} /><p className="actions">{language}</p></Door>
          : <>
            <header className="partner-bar"><div className="brand"><img src="/logo.svg" alt="" width={38} height={38} /><div>Mehfil Live<small>{t('Hosts, agencies and coin sellers', 'ہوسٹس، ایجنسیاں اور کوائن سیلرز')}</small></div></div>
              <nav aria-label={t('Main', 'مرکزی')}>{NAV.map(([href, en, u]) => <Link key={href} href={href} aria-current={path.startsWith(href) ? 'page' : undefined}>{t(en, u)}</Link>)}</nav>
              <div className="row">{language}<button onClick={async () => { await papi('POST', '/auth/logout').catch(() => {}); forget(); }}>{t('Sign out', 'سائن آؤٹ')}</button></div></header>
            <main>{children}</main></>}
      </div>
    </LangContext.Provider>
  );
}
