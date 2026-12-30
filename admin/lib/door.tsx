import type { ReactNode } from 'react';
export const Door = ({ title, subtitle = 'Administration', children }: { title: string; subtitle?: string; children: ReactNode }) => (
  <div className="door"><div><header><img src="/logo.svg" alt="" width={76} height={76} /><h1>Mehfil Live</h1><span className="muted">{subtitle}</span></header><div className="card"><h2>{title}</h2>{children}</div></div></div>
);
