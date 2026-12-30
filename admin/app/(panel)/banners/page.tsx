'use client';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { Art, Check, DateField, fromField, UploadField } from '../../../lib/content';
import { when } from '../../../lib/format';
import { ActionForm, Loaded, Modal, Status, Table, useCan, useLoad } from '../../../lib/ui';

const PLACES: Record<string, string> = { home: 'Home', event: 'Events', profile: 'Profile', promotion: 'Promotions', vip: 'VIP', svip: 'SVIP', golden_glory: 'Golden Glory' };
const BLANK = { placement: 'home', title: '', imageUrl: '', destination: '', priority: 0, active: true, startsAt: null, endsAt: null };

function BannerForm({ item, onClose, onDone }: { item: any; onClose: () => void; onDone: (m: string) => void }) {
  const b = item ?? BLANK;
  return (
    <Modal title={item ? `Edit banner: ${item.title}` : 'New banner'} onClose={onClose}>
      <ActionForm submit="Save banner" onCancel={onClose} onSubmit={async (f) => {
        if (!f.get('imageUrl')) throw new Error('Choose a picture.');
        const body = {
          placement: f.get('placement') as string, title: f.get('title') as string, imageUrl: f.get('imageUrl') as string, destination: f.get('destination') as string,
          priority: Number(f.get('priority')), active: f.get('active') === 'on', startsAt: fromField(f.get('startsAt')), endsAt: fromField(f.get('endsAt')),
        };
        await (item ? api('PUT', `/banners/${item.id}`, body) : api('POST', '/banners', body));
        onDone(`Saved: ${body.title}.`);
      }}>
        <label>Title<input name="title" required maxLength={80} defaultValue={b.title} /></label>
        <label>Where it shows<select name="placement" defaultValue={b.placement}>{Object.entries(PLACES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <UploadField name="imageUrl" label="Picture" value={b.imageUrl} wide />
        <label>Opens when tapped<input name="destination" maxLength={500} defaultValue={b.destination} placeholder="/wallet or https://…  (empty: nothing)" /></label>
        <label>Priority (higher shows first)<input name="priority" type="number" required min={0} max={1000} step={1} defaultValue={b.priority} /></label>
        <DateField name="startsAt" label="Starts" value={b.startsAt} /><DateField name="endsAt" label="Ends" value={b.endsAt} />
        <Check name="active" label="Active" value={b.active} />
      </ActionForm>
    </Modal>
  );
}

export default function Banners() {
  const can = useCan(), state = useLoad<any[]>('/banners'), [editing, setEditing] = useState<any>(null), [done, setDone] = useState('');
  return (
    <>
      <div className="top"><h1>Banners</h1>{can('content.manage') && <button className="primary" onClick={() => { setDone(''); setEditing('new'); }}>New banner</button>}</div>
      {done && <p className="notice good" role="status">{done}</p>}
      <Loaded state={state}>{(rows) => (
        <Table head={['', 'Title', 'Place', 'Opens', 'Priority', 'Dates', 'Status', '']} empty="No banners yet.">
          {rows.map((b) => <tr key={b.id}><td><Art url={b.imageUrl} name={b.title} wide /></td><td>{b.title}</td><td>{PLACES[b.placement]}</td><td>{b.destination || '—'}</td><td className="n">{b.priority}</td><td>{b.startsAt || b.endsAt ? <>{when(b.startsAt)} to {when(b.endsAt)}</> : 'Always'}</td><td><Status value={b.state} /></td>
            <td>{can('content.manage') && <button aria-label={`Edit ${b.title}`} onClick={() => { setDone(''); setEditing(b); }}>Edit</button>}</td></tr>)}
        </Table>
      )}</Loaded>
      {editing && <BannerForm item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={(m) => { setEditing(null); setDone(m); void state.reload(); }} />}
    </>
  );
}
