// Recharge, withdrawals and coin sellers: administrator pages and the seller dashboard in a browser. Run by e2e.sh.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import pg from '../server/node_modules/pg/lib/index.js';
import { totp, totpStep } from '../server/dist/src/common/crypto.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.SHOTS, base = 'http://localhost:3100', server = 'http://127.0.0.1:4100/v1';
const browser = await chromium.launch(), size = { viewport: { width: 1360, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 };
const page = await (await browser.newContext(size)).newPage(), partner = await (await browser.newContext(size)).newPage(), problems = [];
for (const p of [page, partner]) {
  p.setDefaultTimeout(15_000);
  p.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/status of 40[0139]/.test(m.text())) problems.push(m.text()); });
}
const shot = (n, p = page) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png` });
const click = (name, scope = page) => scope.getByRole('button', { name, exact: true }).click();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// The customer uses the API, as the phone app will.
const call = async (token, method, path, body) => {
  const raw = Buffer.isBuffer(body);
  const r = await fetch(server + path, { method, headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && { 'content-type': raw ? 'image/png' : 'application/json' }) }, body: raw ? body : body && JSON.stringify(body) });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path}: ${JSON.stringify(data)}`);
  return data;
};
const signIn = async (phone) => { await call(null, 'POST', '/auth/otp/request', { phone }); return (await call(null, 'POST', '/auth/otp/verify', { phone, code: '731902', deviceId: 'e2e-device-1' })).accessToken; };
const customer = await signIn(process.env.CUSTOMER), me = await call(customer, 'GET', '/me');

// Administrator sign-in.
await page.goto(process.env.LINK);
await page.getByLabel('New password').fill('a long test password');
await page.getByLabel('Type it again').fill('a long test password');
await click('Save password');
await page.getByRole('link', { name: 'Go to sign in' }).click();
await page.getByLabel('Email').fill('money@example.com');
await page.getByLabel('Password').fill('a long test password');
await click('Continue');
const secret = await page.locator('code').innerText();
await page.getByLabel('Authenticator code').fill(totp(secret, totpStep()));
await click('Turn on and sign in');
await page.locator('.codes li').nth(9).waitFor();
await click('I have saved them');
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
// Stands in for waiting until the next code. The confirmation dialog itself is covered by the last step.
const confirmed = () => db.query(`UPDATE admin_sessions SET confirmed_at = now() WHERE revoked_at IS NULL`);
await confirmed();
const dialog = page.getByRole('dialog'), nav = (name) => page.getByRole('link', { name, exact: true }).click();

// Payment method, then open the switches.
await nav('Money settings');
await page.getByText('The server needs a Google Play key first').waitFor();
const jazz = page.locator('.card', { hasText: 'JazzCash' });
await click('Edit', jazz);
await dialog.getByLabel('Instructions for customers').fill('Test account 0300 0000000');
await dialog.getByLabel('Customers can use this').check();
await click('Save', dialog);
await jazz.getByText('On', { exact: true }).waitFor();
for (const name of ['coin purchases', 'withdrawals', 'coin seller sales']) {
  await click(`Open ${name}`);
  await dialog.getByLabel('Reason').fill('End-to-end test');
  await click('Open', dialog);
  await page.getByRole('button', { name: `Close ${name}`, exact: true }).waitFor();
}
await click('Edit rates');
await dialog.getByLabel('Bought in the app').fill('9999999');
await dialog.getByLabel('Reason').fill('Slip of the finger');
await click('Save', dialog);
await dialog.getByText('the app must give the fewest coins').waitFor();
await click('Cancel', dialog);
await shot('admin-money-settings');

// A package at a special price.
await nav('Recharge');
await click('Packages');
await click('New package');
await dialog.getByLabel('Name').fill('Test offer');
await dialog.getByLabel('Bonus coins').fill('100000');
await dialog.getByText('10% more').waitFor();
await dialog.getByLabel('Google Play product ID').fill('test_offer');
await dialog.getByLabel('Price in PKR').fill('3');
await click('Save', dialog);
await dialog.getByText('more than twice').waitFor();
await dialog.getByLabel('Price in PKR').fill('300');
await click('Save', dialog);
await page.getByRole('cell', { name: 'Test offer' }).waitFor();
await page.getByText('Google Play: test_offer').waitFor();
await shot('admin-packages');

// The customer orders and pays; the administrator checks it.
const { packages, methods } = await call(customer, 'GET', '/recharge/options');
assert.equal(methods[0].instructions, 'Test account 0300 0000000');
const order = await call(customer, 'POST', '/recharge/orders', { packageId: packages.find((p) => p.name === 'Test offer').id, requestId: crypto.randomUUID() });
const receipt = await call(customer, 'POST', '/files/receipt', PNG);
await call(customer, 'POST', `/recharge/orders/${order.id}/payment`, { method: 'jazzcash', reference: 'TID 556677', receiptFileId: receipt.id });
await click('Payments');
await page.getByRole('link', { name: 'Review' }).click();
await page.waitForFunction(() => document.querySelector('.receipt')?.naturalWidth > 0);
await shot('admin-recharge-review');
await click('Approve');
await dialog.getByLabel('Reference on your statement').fill('TID556678');
await dialog.getByLabel('Amount received, in PKR').fill('300');
await dialog.getByLabel('What did you check?').fill('Statement of today');
await click('Approve', dialog);
await dialog.getByText('is not the one the customer sent').waitFor();
await dialog.getByLabel('Reference on your statement').fill('tid-556677');
await click('Approve', dialog);
await page.getByText('The coins are in the wallet').waitFor();
assert.equal((await call(customer, 'GET', '/me/wallet')).purchasedCoins, 1_100_000);
await nav('Recharge');
const [file] = await Promise.all([page.waitForEvent('download'), click('Download report (CSV)')]);
assert.match(file.suggestedFilename(), /^mehfil-recharges-/);

// Coin seller: applies on the web, is approved, gets stock, sells.
await partner.goto(`${base}/partner/seller`);
await partner.getByLabel(/Phone number/).fill(process.env.SELLER);
await click('Send code', partner);
await partner.getByLabel(/6-digit code/).fill('731902');
await click('Sign in', partner);
await partner.getByLabel('Business name').fill('Test Coins Lahore');
await partner.getByLabel('Contact shown to customers').fill('0300 0000000');
await click('Send application', partner);
await partner.getByText('Your application is being checked').waitFor();
await nav('Coin sellers');
await page.getByRole('link', { name: 'Review' }).click();
await click('Approve');
await dialog.getByLabel('Reason').fill('Checked by phone');
await click('Approve', dialog);
await page.getByText('Set their commission').waitFor();
await click('Edit');
await dialog.getByLabel('Stock commission, %').fill('5');
await dialog.getByLabel('Payout commission, %').fill('2');
await dialog.getByLabel('May pay out customer withdrawals').check();
await dialog.getByLabel('Reason').fill('Agreed terms');
await click('Save', dialog);
await page.getByText('Saved.').waitFor();
await click('Stock');
await dialog.getByLabel('Coins', { exact: true }).fill('2000000');
await dialog.getByText('100,000 are commission').waitFor();
await dialog.getByLabel('Amount received, in PKR').fill('600');
await dialog.getByLabel('Payment reference').fill('STOCK1001');
await dialog.getByLabel('Reason').fill('First stock');
await click('Add stock', dialog);
await page.getByText('Stock updated.').waitFor();
await partner.reload();
const pdialog = partner.getByRole('dialog');
await click('Sell coins', partner);
await pdialog.getByLabel('Customer ID').fill(String(me.publicId));
await click('Find customer', pdialog);
await pdialog.getByText(`@${me.username}`).waitFor();
await pdialog.getByLabel('Coins').fill('500000');
await pdialog.getByLabel('Money you received, in PKR').fill('150');
await click('Send coins', pdialog);
await partner.getByText('500,000 coins sent').waitFor();
assert.equal((await call(customer, 'GET', '/me/wallet')).purchasedCoins, 1_600_000);

// Earnings for the customer, added as an adjustment, then one withdrawal per channel.
await db.query(`DO $$ DECLARE t uuid; a uuid; BEGIN
  INSERT INTO accounts (user_id, kind) VALUES ('${me.id}', 'eligible_earnings') ON CONFLICT DO NOTHING;
  SELECT id INTO a FROM accounts WHERE user_id = '${me.id}' AND kind = 'eligible_earnings';
  INSERT INTO ledger_transactions (type, reference) VALUES ('host_reward', 'e2e-earnings') RETURNING id INTO t;
  INSERT INTO ledger_entries (transaction_id, account_id, amount) VALUES (t, a, 10000000);
  INSERT INTO ledger_entries (transaction_id, account_id, amount) SELECT t, id, -10000000 FROM accounts WHERE kind = 'sys_earnings_issued'; END $$`);
const withdraw = (extra) => call(customer, 'POST', '/withdrawals', { earnings: 4_000_000, payoutMethod: 'easypaisa', payoutAccount: '03001234567', payoutName: 'Test Customer', requestId: crypto.randomUUID(), ...extra });
const official = await withdraw({ channel: 'official' });
await nav('Withdrawals');
await page.getByRole('link', { name: 'Open' }).click();
for (const [button, now] of [['Start review', 'under review'], ['Approve', 'approved'], ['Start payment', 'processing']]) { await click(button); await click(button, dialog); await page.getByText(`Now ${now}.`).waitFor(); }
await click('Mark completed');
await dialog.getByLabel('Payment reference').fill('OFFICE1001');
await dialog.getByLabel('Amount sent, in PKR').fill('560');
await dialog.getByLabel(/Proof/).setInputFiles({ name: 'proof.png', mimeType: 'image/png', buffer: PNG });
await dialog.getByLabel('What did you check?').fill('Transfer done');
await click('Mark completed', dialog);
await page.getByText('Now completed.').waitFor();
await page.getByRole('heading', { name: 'Proof of payment' }).waitFor();
await shot('admin-withdrawal');
assert.equal((await call(customer, 'GET', `/withdrawals/${official.id}`)).status, 'completed');

const { sellers } = await call(customer, 'GET', '/withdrawals/options');
const viaSeller = await withdraw({ channel: 'seller', sellerCode: sellers[0].code });
await partner.reload();
await click('Accept', partner); await click('Accept', pdialog);
await click('I have paid', partner);
await pdialog.getByLabel('Transaction number').fill('SELLER1001');
await pdialog.getByLabel('Amount sent, in PKR').fill('560');
await pdialog.getByLabel(/Screenshot/).setInputFiles({ name: 'proof.png', mimeType: 'image/png', buffer: PNG });
await click('I have paid', pdialog);
await partner.getByText('Waiting for the customer').waitFor();
await call(customer, 'POST', `/withdrawals/${viaSeller.id}/confirm`);
// The same in coins: finished as soon as the seller accepts.
await db.query(`UPDATE app_settings SET value = '1000000' WHERE key = 'min_withdrawal_earnings'`);
const inCoins = await withdraw({ channel: 'seller', sellerCode: sellers[0].code, payoutMethod: 'coins', earnings: 100_000 * 10 });
await partner.reload();
await click('Accept', partner);
await pdialog.getByText('583,333 coins go from your stock').waitFor();
await click('Accept', pdialog);
await partner.getByText('583,333 coins').first().waitFor();
assert.equal((await call(customer, 'GET', `/withdrawals/${inCoins.id}`)).status, 'completed');
await partner.reload();
await partner.getByText('PKR 714').first().waitFor();
await shot('seller-dashboard', partner);
await click('اردو', partner);
await partner.getByRole('button', { name: 'کوائنز بیچیں' }).waitFor();
await shot('seller-dashboard-urdu', partner);

// Settlement, with a real confirmation code.
await nav('Coin sellers');
await page.getByRole('link', { name: 'Open' }).click();
await db.query(`UPDATE admin_sessions SET confirmed_at = NULL`);
await click('Record settlement');
await dialog.getByLabel('Amount sent, in PKR').fill('714');
await dialog.getByLabel('Payment reference').fill('SETTLE1001');
await dialog.getByLabel('Note').fill('First settlement');
await click('Record settlement', dialog);
const confirmBox = page.getByRole('dialog', { name: 'Confirm it is you' });
await db.query('UPDATE admin_accounts SET mfa_last_step = 0');
await confirmBox.getByLabel('Authenticator code').fill(totp(secret, totpStep()));
await click('Confirm', confirmBox);
await page.getByText('Settlement recorded.').waitFor();
await shot('admin-seller');
await nav('Coin sellers');
await click('Performance');
await page.getByText('✓ matches').waitFor();
await shot('admin-seller-performance');

// A complaint, and reversing the sale.
const [purchase] = await call(customer, 'GET', '/coin-sellers/purchases');
await call(customer, 'POST', '/coin-sellers/complaints', { transactionId: purchase.id, description: 'Wrong amount of coins' });
await click('Complaints');
await click('Reverse the sale');
await dialog.getByLabel(/What did you find/).fill('Seller returned the money');
await click('Reverse the sale', dialog);
await page.getByText('No complaints.').waitFor();
assert.equal((await call(customer, 'GET', '/me/wallet')).purchasedCoins, 1_100_000);
await nav('Reconciliation');
await page.getByText('Every balance matches').waitFor();

// Phone width, both languages.
const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
await page.setViewportSize({ width: 390, height: 844 });
for (const path of ['/recharge', `/recharge/${order.id}`, '/withdrawals', `/withdrawals/${official.id}`, '/sellers', '/money-settings']) {
  await page.goto(base + path); await page.locator('h1').waitFor(); await page.waitForTimeout(400);
  assert.ok(await fits(page), `${path} is too wide for a phone`);
}
await partner.setViewportSize({ width: 390, height: 844 });
await partner.waitForTimeout(300);
assert.ok(await fits(partner), 'seller dashboard is too wide in Urdu');
await click('English', partner); await partner.waitForTimeout(300);
assert.ok(await fits(partner), 'seller dashboard is too wide in English');
// The panel address opens only the app routes its own pages use.
assert.equal((await page.request.get(`${base}/api/v1/recharge/options`)).status(), 404);
await db.end();
assert.deepEqual(problems, []);
await browser.close();
console.log('money test passed');
