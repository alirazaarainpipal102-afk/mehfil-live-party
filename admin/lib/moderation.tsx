'use client';
import { api } from './api';
import { ActionForm, Modal } from './ui';

export type Moderation = 'warning' | 'restrict_messaging' | 'restrict_rooms' | 'suspend' | 'ban' | 'lift' | 'verify' | 'unverify';
export const MODERATION: Record<Moderation, string> = { warning: 'Send warning', restrict_messaging: 'Restrict messaging', restrict_rooms: 'Restrict rooms', suspend: 'Suspend', ban: 'Ban', lift: 'Lift all blocks', verify: 'Verify account', unverify: 'Remove verification' };
const LENGTHS: [string, number][] = [['1 day', 1], ['3 days', 3], ['7 days', 7], ['30 days', 30], ['90 days', 90]];

/** The same form on a user's page and inside a report; only the address differs. */
export function ModerationModal({ action, name, path, onClose, onDone }: { action: Moderation; name: string; path: string; onClose: () => void; onDone: (m: string) => void }) {
  return (
    <Modal title={`${MODERATION[action]}: ${name}`} onClose={onClose}>
      <ActionForm submit={MODERATION[action]} danger={action === 'ban' || action === 'suspend'} onCancel={onClose} onSubmit={async (f) => {
        const days = Number(f.get('days') ?? 0);
        await api('POST', path, { action, reason: f.get('reason') as string, ...(days && { until: new Date(Date.now() + days * 864e5).toISOString() }) });
        onDone(`Done: ${MODERATION[action].toLowerCase()}.`);
      }}>
        {['suspend', 'ban', 'restrict_messaging', 'restrict_rooms'].includes(action) && <label>How long<select name="days" defaultValue="7">{LENGTHS.map(([l, d]) => <option key={d} value={d}>{l}</option>)}{(action === 'ban' || action === 'suspend') && <option value="0">{action === 'ban' ? 'Permanent' : 'Until lifted'}</option>}</select></label>}
        <label>{action === 'warning' ? 'Message to the user' : 'Reason'}<textarea name="reason" required minLength={5} maxLength={500} rows={3} /></label>
      </ActionForm>
    </Modal>
  );
}
