'use client';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Door } from '../../lib/door';
import { ActionForm, CodeField } from '../../lib/ui';

type Step = { at: 'password' } | { at: 'code' } | { at: 'enrol'; secret: string; qr: string } | { at: 'recovery'; codes: string[] };

export default function Login() {
  const [step, setStep] = useState<Step>({ at: 'password' }), [recovery, setRecovery] = useState(false);
  const open = () => location.assign('/');
  async function second() {
    const me = await api('GET', '/auth/me');
    if (me.mfa) return open();
    if (me.mfaEnabled) return setStep({ at: 'code' });
    const e = await api('POST', '/auth/mfa/enrol', {});
    setStep({ at: 'enrol', secret: e.secret, qr: await QRCode.toDataURL(e.uri, { margin: 1, width: 190 }) });
  }
  // Someone already signed in goes straight to the panel.
  useEffect(() => { api('GET', '/auth/me').then((m) => { if (m.mfa) open(); }, () => {}); }, []);
  const verify = async (f: FormData) => {
    const r = await api('POST', '/auth/mfa/verify', { code: (f.get('code') as string).trim() });
    if (r.recoveryCodes) setStep({ at: 'recovery', codes: r.recoveryCodes }); else open();
  };

  if (step.at === 'password') return (
    <Door title="Sign in">
      <ActionForm submit="Continue" onSubmit={async (f) => { await api('POST', '/auth/login', { email: f.get('email') as string, password: f.get('password') as string }); await second(); }}>
        <label>Email<input name="email" type="email" required autoComplete="username" autoFocus /></label>
        <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
      </ActionForm>
      <p className="muted">Forgot your password? A Super Admin can send you a new one-time link.</p>
    </Door>
  );
  if (step.at === 'enrol') return (
    <Door title="Set up two-step verification">
      <p className="muted">Scan this with Google Authenticator or a similar app, then enter the 6 digits it shows.</p>
      <img className="qr" src={step.qr} width={190} height={190} alt="QR code for your authenticator app" />
      <p>Or type this key: <code>{step.secret}</code></p>
      <ActionForm submit="Turn on and sign in" onSubmit={verify}><CodeField /></ActionForm>
    </Door>
  );
  if (step.at === 'recovery') return (
    <Door title="Save your recovery codes">
      <p>Each code signs you in once if you lose your phone. They will not be shown again. Keep them somewhere safe, not on this phone.</p>
      <ul className="codes">{step.codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <button className="primary" onClick={open}>I have saved them</button>
    </Door>
  );
  return (
    <Door title="Two-step verification">
      <ActionForm key={String(recovery)} submit="Sign in" onSubmit={verify}><CodeField label={recovery ? 'Recovery code' : undefined} recovery={recovery} /></ActionForm>
      <button className="link" onClick={() => setRecovery(!recovery)}>{recovery ? 'Use my authenticator app' : 'Use a recovery code'}</button>
    </Door>
  );
}
