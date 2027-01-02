import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T, port: number, staff: Awaited<ReturnType<typeof newAdmin>>, other: typeof staff;
before(async () => { t = await setup(); await t.app.listen(0, '127.0.0.1'); port = (t.app.getHttpServer().address() as AddressInfo).port; [staff, other] = [await newAdmin(t, ['super_admin']), await newAdmin(t, ['game_admin'])]; });
after(() => t.close());

async function phone(token: string) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/v1/live`), events: any[] = [];
  ws.on('message', (d) => events.push(JSON.parse(String(d))));
  await new Promise((r, x) => { ws.once('open', r); ws.once('error', x); });
  ws.send(JSON.stringify({ token }));
  const event = async (type: string, f: (e: any) => boolean = () => true) => {
    for (const end = Date.now() + 4000; Date.now() < end; await new Promise((r) => setTimeout(r, 20))) { const e = events.find((x) => x.type === type && f(x)); if (e) return e; }
    throw new Error(`never came: ${type} ${JSON.stringify(events)}`);
  };
  await event('ready');
  return { ws, events, event };
}
const as = (a: typeof staff, method: string, path: string, body?: object) => http(t.app, method, `/v1/admin${path}`, { cookie: a.cookie, body });

test('a global banner reaches everybody who has the app open, and whoever opens it in time', async () => {
  const [ali, sana] = [await newUser(t), await newUser(t)], a = await phone(ali.accessToken);
  assert.equal((await as(other, 'POST', '/global-banners', { body: 'Hello all', requestId: randomUUID() })).status, 403);
  assert.equal((await as(staff, 'POST', '/global-banners', { body: 'Hi', requestId: randomUUID() })).status, 400);
  assert.equal((await as(staff, 'POST', '/global-banners', { body: 'Hello all', eventId: randomUUID(), requestId: randomUUID() })).status, 404);
  const body = { body: 'Eid Mubarak!', bodyUr: 'عید مبارک!', minutes: 5, requestId: randomUUID() };
  const [one, again] = [await as(staff, 'POST', '/global-banners', body), await as(staff, 'POST', '/global-banners', body)];
  assert.equal(one.status, 201, JSON.stringify(one.body)); assert.equal(again.body.id, one.body.id, 'a repeated request makes one banner');
  assert.deepEqual([(await a.event('global_banner')).banner.body, (await a.event('global_banner')).banner.bodyUr], ['Eid Mubarak!', 'عید مبارک!']);
  const s = await phone(sana.accessToken);
  assert.equal((await s.event('global_banner')).banner.id, one.body.id, 'opened the app a little later');
  const two = await as(staff, 'POST', '/global-banners', { body: 'Gift Night has begun', minutes: 1, requestId: randomUUID() });
  await a.event('global_banner', (e) => e.banner.id === two.body.id);
  assert.deepEqual((await as(staff, 'GET', '/global-banners')).body.banners.map((b: any) => [b.body, b.showing]), [['Gift Night has begun', true], ['Eid Mubarak!', false]]);
  assert.equal((await as(staff, 'POST', `/global-banners/${two.body.id}/end`, {})).status, 204);
  assert.equal((await as(staff, 'POST', `/global-banners/${two.body.id}/end`, {})).status, 409);
  await a.event('global_banner_end', (e) => e.id === two.body.id);
  const late = await phone(ali.accessToken);
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(!late.events.some((e) => e.type === 'global_banner'), 'the older one does not come back');
  assert.deepEqual((await t.db.query(`SELECT action FROM audit_logs WHERE admin_id = $1 AND action LIKE 'global_banner%' ORDER BY id`, [staff.id])).map((r) => r.action), ['global_banner.sent', 'global_banner.sent', 'global_banner.ended']);
  for (const p of [a, s, late]) p.ws.close();
});

test('the dashboard shows totals since the beginning to those who may see money', async () => {
  const day = new Date().toISOString().slice(0, 10), path = `/dashboard?from=${day}&to=${day}`;
  const d = (await as(staff, 'GET', path)).body;
  assert.deepEqual(Object.keys(d.finance.total).sort(), ['completedWithdrawals', 'giftCoins', 'giftsSent', 'rechargePaisa', 'recharges', 'withdrawnUsdCents']);
  assert.equal((await as(other, 'GET', path)).body.finance ?? null, null);
});
