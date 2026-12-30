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
for (const path of ['/', '/users', '/rooms', roomPage, '/admins', '/audit']) {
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
