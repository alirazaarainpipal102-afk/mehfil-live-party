'use client';
import { monthName, shiftMonth, thisMonth } from './work';

export const Reason = ({ label = 'Reason' }: { label?: string }) => <label>{label}<textarea name="reason" required minLength={5} maxLength={500} rows={2} /></label>;
export const FromMonth = ({ label, name = 'from' }: { label: string; name?: string }) => (
  <label>{label}<select name={name} defaultValue={shiftMonth(thisMonth(), 1)}>{[0, 1, 2, 3].map((i) => shiftMonth(thisMonth(), i)).map((m, i) => <option key={m} value={m}>{monthName(m)}{i === 0 ? ' (this month)' : ''}</option>)}</select></label>
);
export const HostTargets = ({ minutes, earnings }: { minutes?: number; earnings?: number }) => (
  <>
    <label>Monthly target: hours on the microphone (0 for none)<input name="hours" type="number" min={0} max={744} step={1} required defaultValue={minutes === undefined ? '' : Math.round(minutes / 60)} /></label>
    <label>Monthly target: gift earnings (0 for none)<input name="earnings" type="number" min={0} max={1e12} step={1} required defaultValue={earnings ?? ''} /></label>
  </>
);
export const readTargets = (f: FormData) => ({ targetMinutes: Math.round(Number(f.get('hours')) * 60), targetEarnings: Number(f.get('earnings')) });
export interface Terms { commissionBps: number; monthlyTarget: number; targetRequired: boolean }
/** Left empty on purpose when there are no terms yet: the panel never suggests a number. */
export const AgencyTerms = ({ terms }: { terms?: Terms | null }) => (
  <>
    <label>Commission, % of its hosts’ gift earnings<input name="commission" type="number" min={0} max={50} step={0.01} required defaultValue={terms ? terms.commissionBps / 100 : ''} /></label>
    <label>Monthly target: gift earnings of all its hosts (0 for none)<input name="target" type="number" min={0} max={1e12} step={1} required defaultValue={terms?.monthlyTarget ?? ''} /></label>
    <label className="inline"><input name="required" type="checkbox" defaultChecked={terms?.targetRequired} /> No commission in a month that misses the target</label>
  </>
);
export const readTerms = (f: FormData): Terms => ({ commissionBps: Math.round(Number(f.get('commission')) * 100), monthlyTarget: Number(f.get('target')), targetRequired: f.get('required') === 'on' });
