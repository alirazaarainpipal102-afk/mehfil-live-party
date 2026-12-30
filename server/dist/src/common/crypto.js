import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
export const sha256 = (s) => createHash('sha256').update(s).digest('hex');
export const hmac = (key, s) => createHmac('sha256', key).update(s).digest('hex');
export const token = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const digits = (n) => String(randomInt(10 ** n)).padStart(n, '0');
export function same(a, b) {
    const x = Buffer.from(a), y = Buffer.from(b);
    return x.length === y.length && timingSafeEqual(x, y);
}
const derive = (password, salt, o) => new Promise((ok, no) => scrypt(password.normalize('NFKC'), salt, 32, { ...o, maxmem: 256 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))));
// OWASP minimum for scrypt: N=2^17, r=8, p=1.
export async function hashPassword(password) {
    const salt = randomBytes(16), o = { N: 2 ** 17, r: 8, p: 1 };
    return `scrypt$${o.N}$${o.r}$${o.p}$${salt.toString('base64')}$${(await derive(password, salt, o)).toString('base64')}`;
}
const DUMMY = `scrypt$${2 ** 17}$8$1$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(32).toString('base64')}`;
/** With no stored hash it still does the work, so timing does not reveal which accounts exist. */
export async function verifyPassword(password, stored) {
    const [, N, r, p, salt, key] = (stored ?? DUMMY).split('$');
    const k = await derive(password, Buffer.from(salt, 'base64'), { N: +N, r: +r, p: +p });
    return timingSafeEqual(k, Buffer.from(key, 'base64')) && !!stored;
}
export function encrypt(plain, key64) {
    const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', Buffer.from(key64, 'base64'), iv);
    const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
export function decrypt(sealed, key64) {
    const b = Buffer.from(sealed, 'base64');
    const d = createDecipheriv('aes-256-gcm', Buffer.from(key64, 'base64'), b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(b) {
    let bits = '', out = '';
    for (const x of b)
        bits += x.toString(2).padStart(8, '0');
    for (let i = 0; i < bits.length; i += 5)
        out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
    return out;
}
function unbase32(s) {
    let bits = '';
    for (const c of s)
        bits += B32.indexOf(c).toString(2).padStart(5, '0');
    return Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2)));
}
export const newTotpSecret = () => base32(randomBytes(20));
/** RFC 6238, SHA-1, 6 digits, 30 seconds: what every authenticator app uses. */
export function totp(secret, step) {
    const m = Buffer.alloc(8);
    m.writeBigUInt64BE(BigInt(step));
    const h = createHmac('sha1', unbase32(secret)).update(m).digest(), o = h[19] & 15;
    return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
export const totpStep = (at = Date.now()) => Math.floor(at / 30_000);
/** Returns the matching time step, or undefined. Steps up to `lastStep` were already used and are refused. */
export function checkTotp(secret, code, lastStep, at = Date.now()) {
    const now = totpStep(at);
    return [now, now - 1, now + 1].find((s) => s > lastStep && same(totp(secret, s), code));
}
