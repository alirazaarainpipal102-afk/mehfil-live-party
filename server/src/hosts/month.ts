import { z } from 'zod';

/** "2026-12", in Pakistan time. */
export const monthKey = z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/, 'use the form 2026-12');
export const currentMonth = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
export const nextMonth = (m: string) => { const [y, n] = m.split('-').map(Number); return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`; };
export const firstDay = (m: string) => `${m}-01`;

/** SQL conditions. `p` is the parameter holding the first day of the month. */
export const inMonth = (column: string, p: string) =>
  `${column} >= ${p}::date::timestamp AT TIME ZONE 'Asia/Karachi' AND ${column} < (${p}::date + interval '1 month') AT TIME ZONE 'Asia/Karachi'`;
export const dayInMonth = (column: string, p: string) => `${column} >= ${p}::date AND ${column} < ${p}::date + interval '1 month'`;
export const ruleInMonth = (p: string) => `r.effective_from <= ${p}::date AND (r.effective_until IS NULL OR r.effective_until > ${p}::date)`;
