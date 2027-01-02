'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { Modal } from './ui';

export interface Gift {
  id: string; code?: string; name: string; nameUr: string; category: string; priceCoins: number; imageUrl: string; animationUrl: string; animationMs: number;
  enabled: boolean; availableFrom: string | null; availableUntil: string | null; sortOrder: number; goldenGloryPosition: number | null;
}
/** `inApp`: the app carries its own picture for this gift. */
export const Art = ({ url, name, wide, inApp }: { url: string; name: string; wide?: boolean; inApp?: boolean }) =>
  url ? <img className={`art ${wide ? 'wide' : ''}`} src={`/api${url}`} alt={name} loading="lazy" /> : <span className={`art none ${wide ? 'wide' : ''}`}>{inApp ? 'In the app' : 'No art'}</span>;

/** Dates are typed and shown in Pakistan time, which has no summer time. */
export const toField = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 5 * 36e5).toISOString().slice(0, 16) : '');
export const fromField = (v: FormDataEntryValue | null) => (v ? `${v}:00+05:00` : null);
export const DateField = ({ name, label, value }: { name: string; label: string; value: string | null }) => <label>{label} (Pakistan time)<input type="datetime-local" name={name} defaultValue={toField(value)} /></label>;
export const Check = ({ name, label, value }: { name: string; label: string; value: boolean }) => <label className="inline"><input type="checkbox" name={name} defaultChecked={value} />{label}</label>;
export const optional = (v: FormDataEntryValue | null) => (v ? Number(v) : null);

/** Uploads as soon as a file is chosen; the form carries only the resulting path and cannot be sent before it is ready. */
export function UploadField({ name, label, value, moving, wide }: { name: string; label: string; value: string; moving?: boolean; wide?: boolean }) {
  const [url, setUrl] = useState(value), [state, setState] = useState(''), file = useRef<HTMLInputElement>(null);
  async function choose(f: File | undefined) {
    if (!f) return;
    file.current!.setCustomValidity('Wait for the upload to finish.');
    setState('Uploading…');
    try {
      const r = await api('POST', '/media', f);
      if (moving && !r.animated) throw new Error('This file does not move. Choose an animated WebP, GIF or PNG.');
      setUrl(r.url); setState(`Uploaded, ${Math.max(1, Math.round(r.bytes / 1024))} KB`);
    } catch (e) { setState((e as Error).message); file.current!.value = ''; } finally { file.current!.setCustomValidity(''); }
  }
  return (
    <div>
      <label>{label}<span className="upload"><Art url={url} name="" wide={wide} /><input ref={file} type="file" aria-label={label} accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => void choose(e.target.files?.[0])} /></span></label>
      <input type="hidden" name={name} value={url} />
      <p className="muted" role="status">{state || (moving ? 'Animated WebP, GIF or PNG, up to 8 MB.' : 'PNG, WebP or JPEG, up to 2 MB.')}{url && <> <button type="button" className="link" onClick={() => { setUrl(''); setState(''); file.current!.value = ''; }}>Remove</button></>}</p>
    </div>
  );
}

/** Plays an animation for its set length, as the app will. */
export function Preview({ name, url, ms, onClose }: { name: string; url: string; ms: number; onClose: () => void }) {
  const [run, setRun] = useState(1), [on, setOn] = useState(true);
  useEffect(() => { setOn(true); const t = setTimeout(() => setOn(false), ms); return () => clearTimeout(t); }, [run, ms]);
  return (
    <Modal title={`Preview: ${name}`} onClose={onClose}>
      <div className="stage">{on ? <img key={run} src={`/api${url}?play=${run}`} alt={`Animation of ${name}`} /> : <span className="muted">Finished after {ms / 1000} seconds</span>}</div>
      <div className="actions"><button onClick={() => setRun(run + 1)}>Play again</button><button className="primary" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
