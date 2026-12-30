'use client';
import { compact, num } from './format';

/** Small pieces shared by the host and agency pages of the panel and of the partner web pages. */
export const thisMonth = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
export const shiftMonth = (m: string, by: number) => { const [y, n] = m.split('-').map(Number); return new Date(Date.UTC(y, n - 1 + by, 1)).toISOString().slice(0, 7); };
export const monthName = (m: string, locale = 'en-GB') => new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC', numberingSystem: 'latn', calendar: 'gregory' }).format(new Date(`${m}-01T00:00:00Z`));
export const hours = (minutes: number) => `${num(Math.floor(minutes / 60))}h ${minutes % 60}m`;
export const percent = (bps: number) => `${bps / 100}%`;
export const inUsd = (earnings: number, perUsd: number) => `$${(earnings / perUsd).toLocaleString('en', { maximumFractionDigits: 2 })}`;

export function MonthSelect({ value, onChange, label = 'Month', count = 12, locale }: { value: string; onChange: (m: string) => void; label?: string; count?: number; locale?: string }) {
  const now = thisMonth();
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{Array.from({ length: count }, (_, i) => shiftMonth(now, -i)).map((m) => <option key={m} value={m}>{monthName(m, locale)}</option>)}</select>;
}
/** Progress towards a target. A target of 0 means none was set. */
export function Progress({ label, value, target, show = compact, none }: { label: string; value: number; target: number; show?: (n: number) => string; none: string }) {
  const part = target ? Math.min(100, Math.floor((value / target) * 100)) : 0;
  return (
    <div><div className="top" style={{ marginBottom: 0 }}><span className="muted">{label}</span><bdi dir="ltr">{show(value)}{target ? ` / ${show(target)}` : ''}</bdi></div>
      {target ? <div className="bar-track" role="progressbar" aria-label={label} aria-valuenow={part} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${part}%` }} /></div> : <span className="muted">{none}</span>}</div>
  );
}
