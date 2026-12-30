import assert from 'node:assert/strict';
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
await page.getByRole('link', { name: 'Approvals' }).click();
await page.getByText('Someone else must decide').waitFor();
await page.getByRole('link', { name: 'Reconciliation' }).click();
await page.getByText('Every balance matches').waitFor();

// Support: note, reply, escalation, and the user's picture.
await page.getByRole('link', { name: 'Support' }).click();
await page.getByRole('link', { name: '#1001 Coins missing' }).click();
await page.getByRole('button', { name: 'Open image 1' }).click();
await dialog.getByRole('img').waitFor();
assert.ok(await dialog.getByRole('img').evaluate((i) => i.complete && i.naturalWidth === 1), 'the picture loads');
await click('Close', dialog);
await click('Internal note');
await page.getByLabel('Note, seen by staff only').fill('Checking with finance');
await click('Save note');
await page.getByText('internal note', { exact: false }).first().waitFor();
await click('Reply to the user');
await page.getByLabel('Reply', { exact: true }).fill('We are checking your payment.');
await click('Send reply');
await page.locator('.talk .staff').waitFor();
assert.equal(await page.getByLabel('Ticket status').inputValue(), 'waiting_for_user');
await click('Escalate to finance');
await dialog.getByLabel('Reason').fill('Payment not credited');
await click('Escalate', dialog);
await page.getByText('the finance team can see').waitFor();
await shot('admin-ticket');
await page.getByLabel('Ticket status').selectOption('resolved');
await page.getByRole('cell', { name: 'Waiting for user to resolved' }).waitFor();

// Reports: warn the person inside the case, then close it.
await page.getByRole('link', { name: 'Reports', exact: true }).click();
await page.getByRole('link', { name: '#1001 Harassment' }).click();
await page.getByText('An unkind message').waitFor();
await click('Take it');
await page.getByRole('cell', { name: 'Assigned to Test Owner' }).waitFor();
await click('Send warning');
await dialog.getByLabel('Message to the user').fill('Please be polite in rooms.');
await click('Send warning', dialog);
await page.getByText('Done: send warning.').waitFor();
await shot('admin-report');
await click('Close case');
await dialog.getByLabel('Reason, seen by staff only').fill('Warned the person');
await click('Close case', dialog);
await page.getByText('Case closed.').waitFor();
await page.getByRole('button', { name: 'Reopen' }).waitFor();

// Notifications: send to one person now, schedule one for everybody and cancel it.
await page.getByRole('link', { name: 'Notifications' }).click();
await page.getByText('Phone push is not set up yet').waitFor();
await click('New notification');
await dialog.getByLabel('Type').selectOption('individual');
await dialog.getByLabel('Title', { exact: true }).fill('Welcome');
await dialog.getByLabel('Message', { exact: true }).fill('Good to have you here.');
await dialog.getByLabel('User IDs').fill('10000001, 99');
await click('Continue', dialog);
await dialog.getByText('No user has this ID: 99').waitFor();
await dialog.getByLabel('User IDs').fill('10000001');
await click('Continue', dialog);
await click('Send now', dialog);
await page.getByText('Sending has started.').waitFor();
await click('New notification');
await dialog.getByLabel('Type').selectOption('event');
await dialog.getByLabel('Title', { exact: true }).fill('Music night');
await dialog.getByLabel('Message', { exact: true }).fill('Join us on Friday.');
await dialog.getByLabel('Title in Urdu').fill('موسیقی کی رات');
await dialog.getByLabel('Message in Urdu').fill('جمعہ کو شامل ہوں۔');
await dialog.getByLabel('Send later').check();
await dialog.getByLabel('Date and time').fill('2099-01-01T20:00');
await click('Continue', dialog);
await dialog.getByText('1 Jan 2099, 20:00 (Pakistan time)').waitFor();
await shot('admin-notification-check');
await click('Schedule', dialog);
await page.getByText('Scheduled for').waitFor();
await click('Cancel', page.getByRole('row', { name: /Music night/ }));
await dialog.getByLabel('Reason').fill('Only a test');
await click('Cancel notification', dialog);
await page.getByText('Cancelled.').waitFor();
await page.waitForTimeout(5500); // the server sends every 5 seconds
await click('Refresh');
await page.getByRole('row', { name: /Welcome/ }).getByText('sent', { exact: true }).waitFor();
await shot('admin-notifications');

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
for (const path of ['/', '/users', '/reports', '/support', '/notifications', '/admins', '/audit']) {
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
assert.deepEqual(problems, []);
await browser.close();
console.log('panel test passed');
