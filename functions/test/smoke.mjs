// End-to-end check over real HTTP: Auth -> callable functions -> Firestore -> triggers.
// firebase emulators:exec --only auth,functions,firestore --project demo-mehfil "node functions/test/smoke.mjs"
import assert from 'node:assert/strict';
const P = 'demo-mehfil', json = { 'content-type': 'application/json' };
const post = async (u, b, h = {}) => (await fetch(u, { method: 'POST', headers: { ...json, ...h }, body: JSON.stringify(b) })).json();
const signUp = async () => { const r = await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x', { returnSecureToken: true }); return { uid: r.localId, tok: r.idToken }; };
const fn = async (name, data, tok) => { const r = await post(`http://127.0.0.1:5001/${P}/asia-south1/${name}`, { data }, tok ? { authorization: `Bearer ${tok}` } : {}); if (r.error) throw new Error(`${r.error.status}: ${r.error.message}`); return r.result; };
const doc = async (p) => (await fetch(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents/${p}`, { headers: { authorization: 'Bearer owner' } })).json();

await assert.rejects(fn('bootstrapUser', {}), /UNAUTHENTICATED/);
const a = await signUp(), b = await signUp();
for (const u of [a, b]) await fn('bootstrapUser', { displayName: 'Smoke' }, u.tok);
await assert.rejects(fn('adminCatalog', { op: 'seed' }, a.tok), /PERMISSION_DENIED/);
const { roomId } = await fn('createRoom', { title: 'Smoke room', category: 'music', type: 'public', seatCount: 8 }, a.tok);
await fn('joinRoom', { roomId }, a.tok); await fn('joinRoom', { roomId }, b.tok);
const t = await fn('agoraToken', { roomId }, a.tok);
assert.ok(t.token.length > 100 && t.speaker === true); assert.equal((await fn('agoraToken', { roomId }, b.tok)).speaker, false);
assert.equal((await doc(`rooms/${roomId}`)).fields.onlineCount.integerValue, '2');
await assert.rejects(fn('sendGift', { roomId, giftId: 'rose', count: 1, receivers: [a.uid], requestId: 'smoke-request-1' }, b.tok), /NOT_FOUND/);
const cid = [a.uid, b.uid].sort().join('_');
await post(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents/messages/${cid}/items`, { fields: { uid: { stringValue: a.uid }, type: { stringValue: 'text' }, text: { stringValue: 'salam' }, createdAt: { timestampValue: new Date().toISOString() } } }, { authorization: 'Bearer owner' });
let c; for (let i = 0; i < 30 && !c?.fields; i++) { await new Promise((r) => setTimeout(r, 500)); c = await doc(`messages/${cid}`); }
assert.equal(c.fields.last.stringValue, 'salam'); assert.equal(c.fields.unread.mapValue.fields[b.uid].integerValue, '1');
const w = await post(`http://127.0.0.1:5001/${P}/asia-south1/jazzcashCallback`, { pp_TxnRefNo: 'x' }).catch(() => 'rejected');
assert.equal(w, 'rejected');
await fn('leaveRoom', { roomId }, b.tok); await fn('deleteAccount', { confirm: 'DELETE' }, b.tok);
assert.equal((await doc(`users/${b.uid}`)).fields.displayName.stringValue, 'Deleted user');
console.log('SMOKE OK');
