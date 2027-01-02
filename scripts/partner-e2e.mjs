// Hosts and agencies in a browser: the partner web pages and the administrator pages together. Run by e2e.sh after e2e.mjs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { totp, totpStep } from '../server/dist/src/common/crypto.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.SHOTS, base = 'http://localhost:3100', owner = JSON.parse(await readFile(process.env.OWNER_FILE, 'utf8'));
const sql = (q) => execFileSync('psql', ['-qtA', process.env.DATABASE_URL, '-c', q], { encoding: 'utf8' }).trim();
const browser = await chromium.launch(), problems = [];
async function open() {
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 40\d/.test(m.text())) problems.push(m.text()); });
  return page;
}
const shot = (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });
const click = (p, name, scope = p) => scope.getByRole('button', { name, exact: true }).click();
const publicId = (name) => sql(`SELECT public_id FROM users WHERE username = '${name}'`);

// Sana applies as a host, Bilal registers an agency.
async function partner(phone) {
  const p = await open();
  await p.goto(`${base}/partner`);
  await p.getByLabel(/Phone number/).fill(phone);
  await click(p, 'Send code');
  await p.getByLabel(/6-digit code/).fill('731902');
  await click(p, 'Sign in');
  await p.getByRole('heading', { name: 'Host dashboard' }).waitFor();
  return p;
}
const [sana, bilal, admin] = [await partner(`0${process.env.SANA}`), await partner(`0${process.env.BILAL.slice(0, 3)}-${process.env.BILAL.slice(3)}`), await open()];
await sana.getByLabel('What will you do').fill('Ghazal evenings and poetry');
await sana.getByLabel('I am 18 or older').check();
await click(sana, 'Send application');
await sana.getByText('Your application was sent on').waitFor();
await bilal.getByRole('link', { name: 'Agency' }).click();
await bilal.getByLabel('Agency name').fill('Lahore Stars');
await bilal.getByLabel('How we can reach you').fill('0300 1112244');
await bilal.getByLabel('I am 18 or older').check();
await click(bilal, 'Send application');
await bilal.getByText('The application for Lahore Stars was sent').waitFor();

// The administrator approves both.
let used = owner.used;
const code = async () => { while (totpStep() + 1 <= used) await admin.waitForTimeout(1000); used = Math.max(used + 1, totpStep()); return totp(owner.secret, used); };
await admin.goto(`${base}/login`);
await admin.getByLabel('Email').fill('owner@example.com');
await admin.getByLabel('Password').fill('a long test password');
await click(admin, 'Continue');
await admin.getByLabel('Authenticator code').fill(await code());
await click(admin, 'Sign in');
const dialog = admin.getByRole('dialog');
await admin.getByRole('link', { name: 'Hosts' }).click();
await admin.getByRole('link', { name: 'Host Sana' }).click();
await click(admin, 'Approve');
await dialog.getByLabel('Reason').fill('Voice test passed');
await click(admin, 'Approve', dialog);
await admin.getByText('Done: approve.').waitFor();
await click(admin, 'Set targets');
await dialog.getByLabel(/hours on the microphone/).fill('40');
await dialog.getByLabel(/gift earnings/).fill('3000000');
await dialog.getByLabel('Reason').fill('Starting target');
await click(admin, 'Save targets', dialog);
await admin.getByText('Targets saved.').waitFor();
await admin.getByRole('link', { name: 'Agencies', exact: true }).click();
await admin.getByRole('link', { name: 'Lahore Stars' }).click();
await click(admin, 'Approve');
assert.equal(await dialog.getByLabel(/Commission, %/).inputValue(), '10', 'the starting commission');
await dialog.getByLabel(/Commission, %/).fill('7.5');
await dialog.getByLabel(/Monthly target/).fill('0');
await dialog.getByLabel('Reason').fill('Known in Lahore');
await click(admin, 'Approve', dialog);
await admin.getByText('Done: approve.').waitFor();

// Bilal invites Sana, who accepts.
await bilal.reload();
await bilal.getByLabel('User ID').fill(publicId('host_sana'));
await click(bilal, 'Send invitation');
await bilal.getByText('Invitation sent.').waitFor();
await sana.reload();
await sana.getByText('Lahore Stars invites you to join.').waitFor();
await click(sana, 'Accept');
await sana.getByRole('button', { name: 'Leave agency' }).waitFor();

// Bilal sets a target for all hosts and one for Sana.
await bilal.reload();
await click(bilal, 'Change target');
const box = bilal.getByRole('dialog');
await box.getByLabel(/Hours on/).fill('30');
await box.getByLabel(/Diamonds from gifts/).fill('90000000');
await box.getByLabel(/Bonus/).fill('20');
await click(bilal, 'Save', box);
await bilal.getByText('Saved. It counts from').waitFor();
await click(bilal, 'Set target for Host Sana');
await box.getByLabel(/Hours on/).fill('44');
await click(bilal, 'Save', box);
await bilal.getByText('/ 44h 0m').waitFor();
await sana.reload();
await sana.getByText('Target of my agency').waitFor();
await sana.getByText('Daily target').waitFor();
await shot(sana, 'partner-host-now');

// A pay rule through the panel, then last month's work placed directly in the test database.
await admin.getByRole('link', { name: 'Host pay' }).click();
await admin.getByText('Weekly 2').waitFor();
await shot(admin, 'admin-host-pay-rules');
await click(admin, 'Change starting numbers');
await dialog.getByLabel(/Agency commission/).fill('12');
await dialog.getByLabel('Reason').fill('End-to-end test');
await click(admin, 'Save', dialog);
await admin.getByText('12%').waitFor();
await click(admin, 'Add pay rule');
await dialog.getByLabel('Name').fill('Example rule');
await dialog.getByLabel(/Hours on the microphone/).fill('20');
await dialog.getByLabel(/Gift earnings in that time/).fill('1000000');
await dialog.getByLabel(/Reward in Eligible/).fill('500000');
await dialog.getByLabel('Reason').fill('End-to-end test');
await click(admin, 'Add pay rule', dialog);
await admin.getByText('Pay rule added.').waitFor();
sql(`
  UPDATE hosts SET approved_at = now() - interval '70 days'; UPDATE agencies SET approved_at = now() - interval '70 days';
  UPDATE agency_membership_history SET joined_at = now() - interval '70 days'; UPDATE agency_terms SET effective_from = '2026-01-01'; UPDATE compensation_rules SET effective_from = '2026-01-01';
  INSERT INTO rooms (title, owner_id) SELECT 'Test room', id FROM users WHERE username = 'host_sana';
  INSERT INTO mic_sessions (room_id, user_id, started_at, ended_at) SELECT r.id, r.owner_id, d + interval '20 hours', d + interval '20 hours' + make_interval(mins => 60 + 17 * extract(day FROM d)::int % 90)
    FROM rooms r, generate_series(date_trunc('month', now()) - interval '1 month', now() - interval '1 day', interval '1 day') d WHERE r.title = 'Test room' AND extract(dow FROM d) <> 1;
  DO $$ DECLARE d timestamptz; t uuid; s uuid; b uuid; n bigint; BEGIN
    SELECT id INTO s FROM users WHERE username = 'host_sana'; SELECT id INTO b FROM users WHERE username = 'agent_bilal';
    INSERT INTO accounts (user_id, kind) VALUES (s, 'eligible_earnings') ON CONFLICT DO NOTHING;
    FOR d IN SELECT generate_series(date_trunc('month', now()) - interval '1 month' + interval '1 day', now() - interval '1 day', interval '1 day') LOOP
      n := 20000 + 13000 * (extract(day FROM d)::int % 7);
      INSERT INTO ledger_transactions (type, reference) VALUES ('gift', 'e2e:' || d) RETURNING id INTO t;
      INSERT INTO ledger_entries (transaction_id, account_id, amount) SELECT t, id, n FROM accounts WHERE user_id = s AND kind = 'eligible_earnings';
      INSERT INTO ledger_entries (transaction_id, account_id, amount) SELECT t, id, -n FROM accounts WHERE kind = 'sys_earnings_issued';
      INSERT INTO gift_transactions (gift_id, sender_id, receiver_id, quantity, unit_coins, total_coins, receiver_earnings, ledger_transaction_id, created_at) SELECT id, b, s, 1, n * 2, n * 2, n, t, d + interval '16 hours' FROM gifts WHERE code = 'rose';
    END LOOP; END $$`);

// Last month is prepared, checked and paid.
await admin.reload();
await admin.locator('table').last().getByRole('link').first().click();
await click(admin, 'Prepare');
await dialog.getByLabel('Reason').fill('Month is over');
await click(admin, 'Prepare', dialog);
await admin.getByText('Prepared: 2 lines.').waitFor();
await admin.getByText('Salary: Example rule').waitFor();
await shot(admin, 'admin-host-pay');
await click(admin, 'Hold Agent Bilal');
await dialog.getByLabel('Reason').fill('Checking the owner');
await click(admin, 'Hold', dialog);
await admin.getByText('Held. It will not be paid until released.').waitFor();
await click(admin, 'Pay 500,000');
await dialog.getByLabel('What did you check?').fill('Hours and gifts compared');
await click(admin, 'Pay 500,000', dialog);
await admin.getByText('Paid 500,000 to 1.').waitFor();
await admin.getByRole('link', { name: 'Agencies', exact: true }).click();
await admin.getByRole('link', { name: 'Lahore Stars' }).waitFor();
await shot(admin, 'admin-agencies');
await admin.getByRole('link', { name: 'Hosts' }).click();
await admin.getByRole('link', { name: 'Host Sana' }).click();
await admin.getByText('Minutes on microphone per day').waitFor();
await shot(admin, 'admin-host');

// What the host and the agency see, in both languages and on a phone.
await sana.reload();
const last = await sana.getByLabel('Month').locator('option').nth(1).getAttribute('value');
await sana.getByLabel('Month').selectOption(last);
await sana.getByText('Bonus from the agency').waitFor();
await sana.getByText('paid', { exact: true }).waitFor();
await shot(sana, 'partner-host');
await bilal.reload();
await bilal.getByLabel('Month').selectOption(last);
await bilal.getByText('on hold').waitFor();
await shot(bilal, 'partner-agency');
for (const p of [sana, bilal]) {
  await click(p, 'اردو');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(400);
  assert.equal(await p.locator('.partner').getAttribute('dir'), 'rtl');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'too wide for a phone');
}
await shot(sana, 'partner-host-urdu');
await admin.setViewportSize({ width: 390, height: 844 });
for (const path of ['/hosts', '/agencies', '/host-pay', `/host-pay/${last}`]) {
  await admin.goto(base + path);
  await admin.locator('h1').waitFor();
  await admin.waitForTimeout(400);
  assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} is too wide for a phone`);
}

// Partners cannot reach administrator routes, and signing out ends the session.
assert.equal(await sana.evaluate(() => fetch('/api/v1/admin/hosts').then((r) => r.status)), 401);
await click(sana, 'سائن آؤٹ');
await sana.getByRole('heading', { name: 'سائن اِن' }).waitFor();
assert.equal(sql(`SELECT count(*) FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.username = 'host_sana' AND s.revoked_at IS NULL`), '0');
assert.deepEqual(problems, []);
await browser.close();
console.log('partner test passed');
