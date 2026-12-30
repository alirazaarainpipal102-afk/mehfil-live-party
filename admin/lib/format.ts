const zone = 'Asia/Karachi';
const full = new Intl.NumberFormat('en'), short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
export const num = (n: number) => full.format(n);
export const compact = (n: number) => (Math.abs(n) < 10_000 ? full.format(n) : short.format(n));
export const pkr = (paisa: number) => `PKR ${full.format(paisa / 100)}`;
export const usd = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
export const when = (v: string | null | undefined) => (v ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: zone }).format(new Date(v)) : '—');
export const today = (minusDays = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(Date.now() - minusDays * 864e5));
export const dayLabel = (d: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
export const words = (s: string) => { const t = s.replace(/[._]/g, ' '); return t[0].toUpperCase() + t.slice(1); };
export function downloadCsv(name: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  // A leading = + - @ would run as a formula in a spreadsheet; numbers are safe.
  const cell = (v: unknown) => { const s = String(v ?? ''); return `"${(typeof v !== 'number' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
  const url = URL.createObjectURL(new Blob([[keys.join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\r\n')], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
