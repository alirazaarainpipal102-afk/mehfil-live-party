'use client';
import { useState } from 'react';

export const CATEGORIES = ['music', 'game', 'poetry', 'friendship', 'funny', 'family'];
export const Reason = () => <label>Reason<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>;
export function Visibility({ value = 'public' }: { value?: string }) {
  const [v, set] = useState(value);
  return <><label>Who may enter<select name="visibility" value={v} onChange={(e) => set(e.target.value)}><option value="public">Everyone</option><option value="password">People with the password</option><option value="invite">Invited people only</option></select></label>
    {v === 'password' && <label>Password<input name="password" required={value !== 'password'} minLength={4} maxLength={20} autoComplete="off" placeholder={value === 'password' ? 'Leave empty to keep the current one' : undefined} /></label>}</>;
}
export const Seats = ({ counts, value }: { counts: number[]; value?: number }) => <label>Seats, with the host<select name="seatCount" defaultValue={value ?? counts[0]}>{[...new Set([...counts, ...(value ? [value] : [])])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}</select></label>;
export const Permission = ({ value = 'open' }: { value?: string }) => <label>Who may take a microphone<select name="seatPermission" defaultValue={value}><option value="open">Anyone, if it is free</option><option value="request">People a moderator accepts</option><option value="moderators">People a moderator invites</option></select></label>;
