'use client';
import { useRef, useState } from 'react';
import { compact, dayLabel } from './format';

/** One measure per day as columns: one hue, one axis, a tooltip for mouse and keyboard. */
export function DayChart({ title, rows, value }: { title: string; rows: { day: string; n: number }[]; value: (n: number) => string }) {
  const [at, setAt] = useState<number | null>(null), box = useRef<HTMLDivElement>(null);
  const W = 560, H = 200, L = 46, B = 24, T = 10, max = Math.max(...rows.map((r) => r.n), 0);
  const step = (() => { const raw = Math.max(max, 1) / 4, p = 10 ** Math.floor(Math.log10(raw)); return Math.max(1, [1, 2, 5, 10].find((m) => m * p >= raw)! * p); })();
  const top = Math.max(step, Math.ceil(max / step) * step), ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const y = (n: number) => T + (H - T - B) * (1 - n / top), band = (W - L) / rows.length, bw = Math.max(1, Math.min(24, band - 2)), x = (i: number) => L + band * (i + .5);
  const every = Math.ceil(rows.length / 6), total = rows.reduce((s, r) => s + r.n, 0);
  const column = (i: number, n: number) => { const h = H - B - y(n), r = Math.min(4, bw / 2, h), l = x(i) - bw / 2; return `M${l},${H - B}v${-(h - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${h - r}z`; };
  const pick = (clientX: number) => { const b = box.current!.getBoundingClientRect(); setAt(Math.min(rows.length - 1, Math.max(0, Math.floor((((clientX - b.left) / b.width) * W - L) / band)))); };
  return (
    <figure className="card chart">
      <figcaption>{title}</figcaption>
      <div ref={box} className="plot" tabIndex={0} role="img" aria-label={`${title}, ${rows.length} days. Highest ${value(max)}. Use the arrow keys to read each day.`}
        onPointerMove={(e) => pick(e.clientX)} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onFocus={() => setAt((v) => v ?? rows.length - 1)}
        onKeyDown={(e) => { const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (d) { e.preventDefault(); setAt((v) => Math.min(rows.length - 1, Math.max(0, (v ?? 0) + d))); } }}>
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden>
          {ticks.map((t) => <g key={t}><line x1={L} x2={W} y1={y(t)} y2={y(t)} className="grid" /><text x={L - 8} y={y(t) + 4} textAnchor="end">{compact(t)}</text></g>)}
          {rows.map((r, i) => <g key={r.day}>{r.n > 0 && <path d={column(i, r.n)} className={at === i ? 'bar on' : 'bar'} />}{i % every === 0 && <text x={x(i)} y={H - 6} textAnchor="middle">{dayLabel(r.day)}</text>}</g>)}
        </svg>
        {at !== null && rows[at] && <div className="tip" style={{ left: `${Math.min(88, Math.max(18, (x(at) / W) * 100))}%` }} role="status"><strong>{value(rows[at].n)}</strong><span>{dayLabel(rows[at].day)}</span></div>}
      </div>
      {total === 0 && <p className="muted">Nothing recorded in this period.</p>}
    </figure>
  );
}
