'use client';
import { Children, createContext, isValidElement, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, confirmation } from './api';

export interface Admin { id: string; email: string; name: string; roles: string[]; permissions: string[] }
export const AdminContext = createContext<Admin | null>(null);
export const useAdmin = () => useContext(AdminContext)!;
export const useCan = () => { const a = useAdmin(); return (p: string) => a.permissions.includes(p); };

const adminGet = (path: string) => api('GET', path);
/** Loads on mount and whenever the path changes; a late answer to an old path is ignored. `get` must keep its identity. */
export function useLoad<T = any>(path: string | null, get: (path: string) => Promise<T> = adminGet) {
  const [state, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    if (!path) return;
    const n = ++latest.current;
    set((s) => ({ ...s, loading: true, error: undefined }));
    try { const data = await get(path); if (n === latest.current) set({ data, loading: false }); }
    catch (e) { if (n === latest.current) set({ error: (e as Error).message, loading: false }); }
  }, [path, get]);
  useEffect(() => { void reload(); }, [reload]);
  return { ...state, reload };
}

export function Loaded<T>({ state, children }: { state: { data?: T; error?: string; loading: boolean; reload: () => void }; children: (d: T) => ReactNode }) {
  if (state.error) return <div className="notice bad" role="alert">{state.error} <button className="link" onClick={state.reload}>Try again</button></div>;
  if (!state.data) return <p className="muted" role="status">Loading…</p>;
  return <div className={state.loading ? 'stale' : undefined}>{children(state.data)}</div>;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}><h2>{title}</h2>{children}</dialog>;
}

/** A form that shows its own error and cannot be sent twice. */
export function ActionForm({ onSubmit, submit, danger, onCancel, children }: { onSubmit: (f: FormData) => Promise<void>; submit: string; danger?: boolean; onCancel?: () => void; children: ReactNode }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function go(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    setBusy(true); setError('');
    try { await onSubmit(data); } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={go}>
      {children}
      {error && <p className="notice bad" role="alert">{error}</p>}
      <div className="actions">
        {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
        <button className={danger ? 'danger' : 'primary'} disabled={busy}>{busy ? 'Please wait…' : submit}</button>
      </div>
    </form>
  );
}
export const CodeField = ({ label = 'Authenticator code', recovery }: { label?: string; recovery?: boolean }) => (
  <label>{label}<input name="code" required autoFocus autoComplete="one-time-code" inputMode={recovery ? 'text' : 'numeric'} pattern={recovery ? undefined : '[0-9]{6}'} title="The 6 digits in your authenticator app" /></label>
);

export function ConfirmHost() {
  const [resolve, setResolve] = useState<((ok: boolean) => void) | null>(null);
  useEffect(() => { confirmation.ask = () => new Promise<boolean>((r) => setResolve(() => r)); }, []);
  if (!resolve) return null;
  const done = (ok: boolean) => { resolve(ok); setResolve(null); };
  return (
    <Modal title="Confirm it is you" onClose={() => done(false)}>
      <p className="muted">This is a sensitive action. Enter a new code from your authenticator app. A code you already used will not work; wait for the next one.</p>
      <ActionForm submit="Confirm" onCancel={() => done(false)} onSubmit={async (f) => { await api('POST', '/auth/confirm', { code: f.get('code') as string }); done(true); }}><CodeField /></ActionForm>
    </Modal>
  );
}

const good = ['active', 'approved', 'posted', 'paid', 'signed_in', 'live', 'completed', 'resolved', 'sent', 'showing', 'on', 'running'];
const bad = ['banned', 'suspended', 'rejected', 'held', 'locked', 'wrong_password', 'wrong_code', 'unknown_email', 'reversed', 'escalated', 'cancelled'];
export const Status = ({ value }: { value: string }) => <span className={`status ${good.includes(value) ? 'ok' : bad.includes(value) ? 'no' : ''}`}>{value.replace(/_/g, ' ')}</span>;
/** A heading takes the side of its column: right for number cells (class "n"). */
type Cell = { className?: string; children?: ReactNode };
const numeric = (rows: ReactNode[], i: number) => {
  const cell = isValidElement<Cell>(rows[0]) ? Children.toArray(rows[0].props.children)[i] : null;
  return isValidElement<Cell>(cell) && cell.props.className === 'n';
};
export const Table = ({ head, children, empty }: { head: string[]; children: ReactNode[]; empty: string }) => (
  <div className="scroll"><table><thead><tr>{head.map((h, i) => <th key={h} className={numeric(children, i) ? 'n' : undefined}>{h}</th>)}</tr></thead><tbody>{children.length ? children : <tr><td colSpan={head.length} className="muted">{empty}</td></tr>}</tbody></table></div>
);

/** Shows a one-time link. It is never stored in the panel. */
export function LinkOnce({ link, onClose }: { link: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal title="One-time link" onClose={onClose}>
      <p className="muted">Send this privately to the administrator. It works once, expires in one hour, and cannot be shown again.</p>
      <input readOnly value={link} aria-label="One-time link" onFocus={(e) => e.target.select()} />
      <div className="actions"><button onClick={onClose}>Done</button><button className="primary" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); }}>{copied ? 'Copied' : 'Copy link'}</button></div>
    </Modal>
  );
}
