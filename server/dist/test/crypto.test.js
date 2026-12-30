import assert from 'node:assert/strict';
import { test } from 'node:test';
import { base32, checkTotp, decrypt, encrypt, hashPassword, totp, verifyPassword } from '../src/common/crypto.js';
import { loadConfig } from '../src/common/config.js';
test('authenticator codes match the RFC 6238 test vectors', () => {
    const s = base32(Buffer.from('12345678901234567890'));
    for (const [time, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']])
        assert.equal(totp(s, Math.floor(time / 30)), code);
});
test('an authenticator code works once and only near its time', () => {
    const s = base32(Buffer.from('12345678901234567890')), at = 59_000;
    assert.equal(checkTotp(s, '287082', 0, at), 1);
    assert.equal(checkTotp(s, '287082', 1, at), undefined);
    assert.equal(checkTotp(s, '287082', 0, at + 90_000), undefined);
});
test('passwords', async () => {
    const h = await hashPassword('secret one');
    assert.ok(await verifyPassword('secret one', h));
    assert.ok(!await verifyPassword('secret two', h));
    assert.ok(!await verifyPassword('', null));
});
test('sealed secrets open only with the right key and detect changes', () => {
    const k = Buffer.alloc(32, 1).toString('base64'), sealed = encrypt('hello', k);
    assert.equal(decrypt(sealed, k), 'hello');
    assert.throws(() => decrypt(sealed, Buffer.alloc(32, 2).toString('base64')));
    const b = Buffer.from(sealed, 'base64');
    b[b.length - 1] ^= 1;
    assert.throws(() => decrypt(b.toString('base64'), k));
});
test('production refuses development SMS and short secrets', () => {
    const ok = { NODE_ENV: 'production', DATABASE_URL: 'x', REDIS_URL: 'x', JWT_SECRET: 'x'.repeat(32), OTP_SECRET: 'x'.repeat(32), MFA_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64') };
    loadConfig(ok);
    assert.throws(() => loadConfig({ ...ok, SMS_PROVIDER: 'log' }), /not allowed in production/);
    assert.throws(() => loadConfig({ ...ok, JWT_SECRET: 'short' }), /JWT_SECRET/);
});
