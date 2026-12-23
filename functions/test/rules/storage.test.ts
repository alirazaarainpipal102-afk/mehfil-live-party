import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, test } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage';

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-mehfil', storage: { host: '127.0.0.1', port: 9199, rules: readFileSync(new URL('../../../storage.rules', import.meta.url), 'utf8') } });
}, 40_000);
afterAll(() => env?.cleanup());
const put = (uid: string | null, path: string, contentType: string, bytes = 100) =>
  uploadBytes(ref((uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).storage(), path), new Uint8Array(bytes), { contentType });
const get = (uid: string, path: string) => getBytes(ref(env.authenticatedContext(uid).storage(), path));

test('images: own folder, image types and size only', async () => {
  await assertSucceeds(put('ali', 'avatars/ali/a.jpg', 'image/jpeg'));
  await assertFails(put('ali', 'avatars/bob/a.jpg', 'image/jpeg'));
  await assertFails(put(null, 'avatars/ali/b.jpg', 'image/jpeg'));
  await assertFails(put('ali', 'avatars/ali/x.html', 'text/html'));
  await assertFails(put('ali', 'avatars/ali/x.svg', 'image/svg+xml'));
  await assertFails(put('ali', 'moments/ali/big.jpg', 'image/jpeg', 5 * 1024 * 1024 + 1));
  await assertFails(put('ali', 'other/ali/a.jpg', 'image/jpeg'));
  await assertSucceeds(get('bob', 'avatars/ali/a.jpg'));
  await assertFails(deleteObject(ref(env.authenticatedContext('bob').storage(), 'avatars/ali/a.jpg')));
  await assertSucceeds(deleteObject(ref(env.authenticatedContext('ali').storage(), 'avatars/ali/a.jpg')));
}, 40_000);

test('chat media: participants only', async () => {
  await assertSucceeds(put('ali', 'chat/ali_bob/ali/v.m4a', 'audio/mp4'));
  await assertSucceeds(get('bob', 'chat/ali_bob/ali/v.m4a'));
  await assertFails(get('eve', 'chat/ali_bob/ali/v.m4a'));
  await assertFails(put('eve', 'chat/ali_bob/eve/v.m4a', 'audio/mp4'));
  await assertFails(put('bob', 'chat/ali_bob/ali/w.m4a', 'audio/mp4'));
  await assertFails(put('ali', 'chat/ali_bob/ali/long.m4a', 'audio/mp4', 3 * 1024 * 1024 + 1));
}, 40_000);
