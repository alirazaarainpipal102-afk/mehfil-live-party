'use client';
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Door } from '../../lib/door';
import { ActionForm } from '../../lib/ui';

export default function Setup() {
  const [token, setToken] = useState<string | null>(null), [done, setDone] = useState(false);
  useEffect(() => { setToken(location.hash.slice(1)); history.replaceState(null, '', '/setup'); }, []);
  if (done) return <Door title="Password saved"><p>Sign in now to set up two-step verification.</p><a href="/login">Go to sign in</a></Door>;
  if (token === '') return <Door title="Link not complete"><p>Open the full link you were given, or ask for a new one.</p></Door>;
  return (
    <Door title="Choose your password">
      <ActionForm submit="Save password" onSubmit={async (f) => {
        if (f.get('password') !== f.get('again')) throw new Error('The two passwords are not the same.');
        await api('POST', '/auth/setup', { token: token!, password: f.get('password') as string });
        setDone(true);
      }}>
        <label>New password (at least 12 characters)<input name="password" type="password" minLength={12} required autoComplete="new-password" /></label>
        <label>Type it again<input name="again" type="password" minLength={12} required autoComplete="new-password" /></label>
      </ActionForm>
    </Door>
  );
}
