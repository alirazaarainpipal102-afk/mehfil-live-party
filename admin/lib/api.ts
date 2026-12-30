export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

/** Set by the confirmation dialog: asks for a code and resolves true once the server accepted it. */
export const confirmation: { ask: () => Promise<boolean> } = { ask: async () => false };

export async function api<T = any>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: object): Promise<T> {
  const file = body instanceof Blob; // a picture is sent as it is
  const r = await fetch(`/api/v1/admin${path}`, {
    method, cache: 'no-store',
    headers: { 'x-mehfil-admin': '1', ...(body && { 'content-type': file ? body.type : 'application/json' }) }, body: file ? body : body && JSON.stringify(body),
  }).catch(() => { throw new ApiError(0, 'network', 'Could not reach the server. Check your connection.'); });
  const data = r.status === 204 ? null : await r.json().catch(() => null);
  if (r.ok) return data as T;
  const e = new ApiError(r.status, data?.error?.code ?? 'unknown', data?.error?.message ?? 'The server did not answer correctly.');
  if (e.code === 'confirmation_required') {
    if (await confirmation.ask()) return api(method, path, body);
    throw new ApiError(403, 'cancelled', 'Cancelled: the action was not confirmed.');
  }
  if (e.status === 401 && !path.startsWith('/auth/') && typeof location !== 'undefined') location.assign('/login');
  throw e;
}
