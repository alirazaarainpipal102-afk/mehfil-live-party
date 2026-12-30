import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { totp, totpStep } from '../server/dist/src/common/crypto.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.SHOTS, base = 'http://localhost:3100';
const browser = await chromium.launch(), context = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
const page = await context.newPage(), problems = [];
page.setDefaultTimeout(15_000);
page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !/status of 40[013]/.test(m.text())) problems.push(m.text()); });
const shot = (n, p = page) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png` });
const click = (name, scope = page) => scope.getByRole('button', { name, exact: true }).click();

// First administrator: password from the one-time link, then two-step verification.
await page.goto(process.env.LINK);
await page.getByLabel('New password').fill('a long test password');
await page.getByLabel('Type it again').fill('a long test password');
await click('Save password');
await page.getByRole('link', { name: 'Go to sign in' }).click();
await page.getByLabel('Email').fill('owner@example.com');
await page.getByLabel('Password').fill('wrong password');
await click('Continue');
await page.getByText('Wrong email or password').waitFor();
await page.getByLabel('Password').fill('a long test password');
await click('Continue');
const secret = await page.locator('code').innerText();
await shot('admin-two-step');
// Codes work once, so each use takes a later 30-second step (one step ahead is accepted).
let used = totpStep() - 2;
const code = async () => {
  while (totpStep() + 1 <= used) await page.waitForTimeout(1000);
  used = Math.max(used + 1, totpStep() - 1);
  return totp(secret, used);
};
await page.getByLabel('Authenticator code').fill(await code());
await click('Turn on and sign in');
await page.locator('.codes li').nth(9).waitFor();
await click('I have saved them');

await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
await page.getByText('Registered users').waitFor();
assert.equal(await page.locator('.tile', { hasText: 'Registered users' }).locator('strong').innerText(), '2');
await click('Last 30 days');
await page.locator('.plot').first().hover();
await page.locator('.tip').first().waitFor();
await shot('admin-dashboard');
const [file] = await Promise.all([page.waitForEvent('download'), click('Download report (CSV)')]);
assert.match(file.suggestedFilename(), /^mehfil-.*\.csv$/);

// A user: warning, ban, small and large adjustment.
await page.getByRole('link', { name: 'Users' }).click();
await page.getByLabel('Search users').fill('nobody here');
await page.getByText('Nobody matches').waitFor();
await page.getByLabel('Search users').fill('sana');
await page.getByRole('link', { name: 'Test Sana' }).click();
await click('Ban');
let dialog = page.getByRole('dialog');
await dialog.getByLabel('Reason').fill('Test of the ban');
await click('Ban', dialog);
await page.getByText('Done: ban.').waitFor();
await click('Lift all blocks');
await dialog.getByLabel('Reason').fill('Test finished');
await click('Lift all blocks', dialog);
await page.getByText('Done: lift all blocks.').waitFor();
const adjust = async (amount) => {
  await click('Adjust balance');
  await dialog.getByLabel('Amount').fill(String(amount));
  await dialog.getByLabel('Reference transaction').fill('TEST-1');
  await dialog.getByLabel('Reason').fill('End-to-end test');
  await click('Record adjustment', dialog);
};
await adjust(1_000_000);
await page.getByText('Adjustment recorded.').waitFor();
await page.getByRole('cell', { name: '+1,000,000' }).waitFor();
await shot('admin-user');
await adjust(50_000_000);
await page.getByText('a second administrator must approve').waitFor();

// A live room: edit, mute, lock and unlock, settings.
await page.getByRole('link', { name: 'Rooms', exact: true }).click();
await page.getByRole('link', { name: 'Test Mehfil' }).click();
await page.getByRole('heading', { name: 'Test Mehfil' }).waitFor();
await shot('admin-room');
const act = async (button, submit, done) => { await click(button); await dialog.getByLabel('Reason').fill('End-to-end test'); await click(submit, dialog); await page.getByText(done).waitFor(); };
await click('Edit');
await dialog.getByLabel('Title').fill('Renamed Mehfil');
await dialog.locator('[name=seatCount]').selectOption('16');
await dialog.getByLabel('Reason').fill('End-to-end test');
await click('Save', dialog);
await page.getByRole('heading', { name: 'Renamed Mehfil' }).waitFor();
await page.getByRole('cell', { name: '16', exact: true }).waitFor();
await act('Mute', 'Mute', 'Muted by a moderator');
await page.getByRole('cell', { name: 'Test message' }).waitFor();
const roomPage = new URL(page.url()).pathname;
await page.locator('.top').first().getByRole('button', { name: 'Lock', exact: true }).click();
await dialog.getByLabel('Reason').fill('End-to-end test');
await click('Lock', dialog);
await page.getByText('Nobody is here now.').waitFor();
await act('Unlock', 'Unlock', 'Done: Unlock room.');
await page.getByRole('link', { name: 'Rooms', exact: true }).click();
await click('Room settings');
await dialog.getByLabel('Blocked words').fill('one\ntwo');
await dialog.getByLabel('32').uncheck();
await dialog.getByLabel('Reason').fill('End-to-end test');
await click('Save settings', dialog);
await page.getByText('Room settings saved.').waitFor();
await click('Create room');
assert.deepEqual(await dialog.locator('[name=seatCount]').locator('option').allInnerTexts(), ['8', '12', '16']);
await dialog.getByLabel("Owner's user ID").fill('10000001');
await dialog.getByLabel('Title').fill('Made by an administrator');
await dialog.getByLabel('Reason').fill('End-to-end test');
await click('Create', dialog);
await page.getByRole('heading', { name: 'Made by an administrator' }).waitFor();

await page.getByRole('link', { name: 'Approvals' }).click();
await page.getByText('Someone else must decide').waitFor();
await page.getByRole('link', { name: 'Reconciliation' }).click();
await page.getByText('Every balance matches').waitFor();

// Gifts: upload artwork, create, preview; then a real gift between two users, reversed in the panel.
const gif = (frames, seed) => Buffer.concat([Buffer.from('GIF89a'), Buffer.from([1, 0, 1, 0, 0x80, 0, 0, 0xf3, 0xc0, 0x4b, seed, 0, 0]), ...Array(frames).fill(Buffer.from([0x21, 0xf9, 4, 0, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0])), Buffer.from([0x3b])]);
const picked = (name, frames, seed) => ({ name, mimeType: 'image/gif', buffer: gif(frames, seed) });
await page.getByRole('link', { name: 'Gifts', exact: true }).click();
await page.getByText('The receiver earns 50% of the price.').waitFor();
await click('New gift');
await dialog.getByLabel('Name', { exact: true }).fill('Attar');
await dialog.getByLabel('Price in coins').fill('30000');
await dialog.getByLabel('Animation', { exact: true }).setInputFiles(picked('still.gif', 1, 1));
await dialog.getByText('This file does not move').waitFor();
await dialog.getByLabel('Animation', { exact: true }).setInputFiles(picked('moving.gif', 2, 1));
await dialog.getByLabel('Picture').setInputFiles(picked('still.gif', 1, 1));
await dialog.getByText(/Uploaded, 1 KB/).nth(1).waitFor();
await click('Save gift', dialog);
await page.getByText('Saved: Attar.').waitFor();
const picture = page.getByRole('img', { name: 'Attar' });
await picture.scrollIntoViewIfNeeded();
await page.waitForFunction((i) => i.complete && i.naturalWidth === 1, await picture.elementHandle());
await click('Preview');
await page.getByAltText('Animation of Attar').waitFor();
await page.getByText('Finished after 2 seconds').waitFor();
await click('Close');
await page.getByRole('button', { name: 'Edit Golden Rose' }).click();
await dialog.getByText('are fixed').waitFor();
assert.equal(await dialog.getByLabel('Price in coins').count(), 0);
await click('Cancel', dialog);
await shot('admin-gifts');

const phoneApi = async (method, path, token, data) => {
  const r = await fetch(`http://127.0.0.1:4100/v1${path}`, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: data && JSON.stringify(data) });
  assert.ok(r.ok, `${path}: ${r.status}`);
  return r.json();
};
const signIn = async (phone) => { await phoneApi('POST', '/auth/otp/request', '', { phone }); return phoneApi('POST', '/auth/otp/verify', '', { phone, code: '731902', deviceId: `e2e-${phone}` }); };
const sana = await signIn(process.env.SANA_PHONE), friend = await signIn(process.env.FRIEND_PHONE);
const attar = (await phoneApi('GET', '/gifts', sana.accessToken)).gifts.find((g) => g.name === 'Attar');
await phoneApi('POST', '/gifts/send', sana.accessToken, { giftId: attar.id, priceCoins: 30000, receiverId: friend.userId, quantity: 2, requestId: crypto.randomUUID() });
await page.getByRole('link', { name: 'Gift transactions' }).click();
await page.getByRole('cell', { name: 'Attar × 2' }).waitFor();
await click('Reverse');
await dialog.getByText('60,000 coins go back to @test_sana, and 30,000 earnings').waitFor();
await dialog.getByLabel('Reason').fill('End-to-end test');
await click('Reverse gift', dialog);
await page.getByText('The gift was reversed.').waitFor();
assert.equal((await phoneApi('GET', '/me/wallet', sana.accessToken)).purchasedCoins, 1_000_000);

await page.getByRole('link', { name: 'Golden Glory', exact: true }).click();
await page.getByText('10. Golden Throne').waitFor();
await click('Check all records');
await page.getByText('Every collection, completion and reward matches').waitFor();
await shot('admin-golden-glory');
await page.getByRole('link', { name: 'Frames and entrances' }).first().click();
await page.getByText('Golden Glory reward').waitFor();
await click('New frame');
await dialog.getByLabel('Name').fill('Moon Frame');
await dialog.getByLabel('Who can have it').selectOption('vip');
await dialog.getByLabel('Lowest VIP level').fill('3');
await dialog.getByLabel('Price in coins').fill('100000');
await click('Save', dialog);
await page.getByText('VIP 3 and above').waitFor();
await click('Entrance effects');
await page.getByText('Golden Glory Entrance').waitFor();
await page.getByRole('link', { name: 'Banners' }).click();
await click('New banner');
await dialog.getByLabel('Title').fill('Eid Mubarak');
await dialog.getByLabel('Picture').setInputFiles(picked('banner.gif', 1, 2));
await dialog.getByText(/Uploaded/).waitFor();
await dialog.getByLabel('Starts').fill('2099-01-01T09:30');
await click('Save banner', dialog);
await page.getByText('1 Jan 2099, 09:30').waitFor();
await page.getByText('scheduled', { exact: true }).waitFor();

// A second administrator with a smaller role, after the first confirmation has expired.
await page.getByRole('link', { name: 'Administrators' }).click();
await page.getByText('What each role can do').waitFor();
await shot('admin-administrators');
await click('Add administrator');
await dialog.getByLabel('Name').fill('Test Finance');
await dialog.getByLabel('Email').fill('finance@example.com');
await dialog.getByLabel('Finance Admin').check();
await click('Create', dialog);
assert.match(await page.getByRole('textbox', { name: 'One-time link' }).inputValue(), /\/setup#/);
await click('Done');
await page.getByRole('link', { name: 'Activity log' }).click();
await page.getByText('Wallet adjusted').first().waitFor();
await click('Sign-ins');
await page.getByText('signed in').first().waitFor();

// Phone width: nothing may be wider than the screen.
await page.setViewportSize({ width: 390, height: 844 });
for (const path of ['/', '/users', '/rooms', roomPage, '/admins', '/audit', '/gifts', '/golden-glory', `/golden-glory/${friend.userId}`, '/decor', '/banners', '/gift-transactions', '/approvals']) {
  await page.goto(base + path);
  await page.locator('h1').waitFor();
  await page.waitForTimeout(400);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} is too wide for a phone`);
}
await page.goto(base); await page.getByText('Registered users').waitFor(); await shot('admin-phone');

// Only admin routes pass through the panel, and sign-out really ends the session.
assert.equal((await page.request.get(`${base}/api/v1/me`)).status(), 404);
await click('Sign out');
await page.getByLabel('Password').waitFor();
await page.goto(`${base}/users`);
await page.waitForURL('**/login');
// The partner test signs in as this administrator again.
await writeFile(process.env.OWNER_FILE, JSON.stringify({ secret, used }), { mode: 0o600 });
assert.deepEqual(problems, []);
await browser.close();
console.log('panel test passed');
