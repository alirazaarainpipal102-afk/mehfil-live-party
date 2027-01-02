'use client';
import { useState, type ReactNode } from 'react';
import { api } from './api';
import { downloadCsv, today } from './format';

/** Coins at the official rate, PKR 300 for 1,000,000, in paisa. */
/** The price of coins at a rate given in coins for PKR 1,000. */
export const priceAt = (coins: number, per1000: number) => Math.round((coins * 100_000) / per1000);
/** What a person types in rupees or dollars, as whole paisa or cents. */
export const hundredths = (f: FormData, name: string) => Math.round(Number(f.get(name)) * 100);
export const text = (f: FormData, name: string) => String(f.get(name) ?? '').trim();

export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: readonly (readonly [T, string])[]; label: string }) {
  return <div className="row tabs" role="group" aria-label={label}>{items.map(([k, l]) => <button key={k} aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>)}</div>;
}
export function Pager({ page, total, size = 25, onPage }: { page: number; total: number; size?: number; onPage: (p: number) => void }) {
  if (total <= size) return null;
  return <div className="row"><button disabled={page === 1} onClick={() => onPage(page - 1)}>Previous</button><span className="muted">Page {page} of {Math.ceil(total / size)}</span><button disabled={page * size >= total} onClick={() => onPage(page + 1)}>Next</button></div>;
}
/** Money leaves the panel in rupees and dollars, not paisa and cents. */
const readable = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).map(([k, v]) => {
  const unit = /Paisa$/.test(k) ? 'Pkr' : /Cents$/.test(k) ? 'Usd' : null;
  return unit ? [k.replace(/(Paisa|Cents)$/, unit), v === null ? '' : Number(v) / 100] : [k, v];
}));
export function Export({ path, name, columns }: { path: (from: string, to: string) => string; name: string; columns?: string }) {
  const [from, setFrom] = useState(today(29)), [to, setTo] = useState(today()), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  return (
    <div className="card"><h2>Report</h2><div className="row">
      <input type="date" aria-label="From" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /><input type="date" aria-label="To" value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} />
      <button disabled={busy || !from || !to} onClick={async () => {
        setBusy(true); setNote('');
        try { const rows = await api<Record<string, unknown>[]>('GET', path(from, to)); if (rows.length) downloadCsv(`mehfil-${name}-${from}-to-${to}`, rows.map(readable)); setNote(rows.length ? `${rows.length} records downloaded.` : 'No records on these days.'); }
        catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
      }}>Download report (CSV)</button><span className="muted" role="status">{note}</span></div>
      {columns && <p className="muted">{columns}</p>}</div>
  );
}
export const Picture = ({ id, alt }: { id: string; alt: string }) => <a href={`/api/v1/admin/files/${id}`} target="_blank" rel="noreferrer"><img className="receipt" src={`/api/v1/admin/files/${id}`} alt={alt} /></a>;
export const Warn = ({ items }: { items: ReactNode[] }) => (items.length ? <div className="notice bad" role="alert"><strong>Check before you decide</strong><ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null);
/** An optional picture from a form, or undefined. */
export function picture(f: FormData, name: string) {
  const file = f.get(name);
  if (!(file instanceof File) || !file.size) return undefined;
  if (file.size > 2 * 1024 * 1024) throw new Error('The picture is larger than 2 MB. Take a screenshot instead of a photo, or crop it.');
  return file;
}
