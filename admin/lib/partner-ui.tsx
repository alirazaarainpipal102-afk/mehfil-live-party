'use client';
import type { ReactNode } from 'react';
import { num } from './format';
import { useT } from './partner';

const UR: Record<string, string> = { applied: 'زیرِ غور', approved: 'منظور', rejected: 'نامنظور', suspended: 'معطل', ready: 'تیار', held: 'روکی گئی', paid: 'ادا ہو گئی', owner: 'مالک', manager: 'منیجر', host: 'ہوسٹ' };
const EN: Record<string, string> = { applied: 'waiting for a decision', ready: 'being checked', held: 'on hold' };
export const useWords = () => { const t = useT(); return (s: string) => t(EN[s] ?? s, UR[s] ?? s); };
export function State({ value }: { value: string }) {
  const w = useWords();
  return <span className={`status ${['approved', 'paid'].includes(value) ? 'ok' : ['rejected', 'suspended', 'held'].includes(value) ? 'no' : ''}`}>{w(value)}</span>;
}
export const Adult = () => { const t = useT(); return <label className="inline"><input type="checkbox" required /> {t('I am 18 or older', 'میری عمر 18 سال یا اس سے زیادہ ہے')}</label>; };
export const Tile = ({ label, children, note }: { label: string; children: ReactNode; note?: string }) => <div className="tile"><span>{label}</span><strong className="long">{children}</strong>{note && <span>{note}</span>}</div>;
/** A number, always read left to right. */
export const Amount = ({ n }: { n: number }) => <bdi dir="ltr">{num(n)}</bdi>;
export const useDate = () => { const t = useT(); return (v: string | null) => (v ? new Intl.DateTimeFormat(t('en-GB', 'ur-PK-u-nu-latn-ca-gregory'), { dateStyle: 'medium', timeZone: 'Asia/Karachi' }).format(new Date(v)) : '—'); };
