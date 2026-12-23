import { randomInt } from 'node:crypto';
import { call, db, FieldValue, fail, id, need, pub, Timestamp, z, type DocumentData, type Transaction } from '../core.js';
import { engines, IllegalMove, type Base, type Engine, type GameKind } from './engines.js';

const TURN_MS = 45_000;
const rng = (n: number) => randomInt(n);
const secret = (g: string) => db.doc(`games/${g}/secret/state`);
const deadline = () => Timestamp.fromMillis(Date.now() + TURN_MS);

function save(tx: Transaction, gid: string, e: Engine<Base>, s: Base) {
  const over = !!s.winner || !!s.draw;
  tx.set(secret(gid), { json: JSON.stringify(s) });
  tx.update(db.doc(`games/${gid}`), { state: e.view(s), status: over ? 'finished' : 'playing', deadline: deadline(), updatedAt: FieldValue.serverTimestamp() });
  for (const p of s.players) { const h = e.hand(s, p); if (h) tx.set(db.doc(`games/${gid}/hands/${p}`), h); }
}

export const createGame = call('createGame', z.object({ kind: z.enum(['ludo', 'domino', 'cards', 'truth']), roomId: id.nullable().default(null) }).strict(), { limit: 10 },
  async ({ uid, data, user }) => {
    if (data.roomId) need((await db.doc(`room_members/${data.roomId}/members/${uid}`).get()).exists, 'Join the room first.', 'permission-denied');
    const ref = db.collection('games').doc();
    await ref.create({ kind: data.kind, roomId: data.roomId, ownerId: uid, uids: [uid], names: { [uid]: pub(user) }, status: 'waiting', state: null, max: engines[data.kind].max, createdAt: FieldValue.serverTimestamp() });
    return { gameId: ref.id };
  });

export const gameAction = call('gameAction', z.object({
  gameId: id, op: z.enum(['join', 'leave', 'start', 'move', 'timeout']),
  move: z.object({ t: z.string().max(10), i: z.number().int().min(0).max(120).optional(), end: z.enum(['l', 'r']).optional(), color: z.enum(['r', 'g', 'b', 'y']).optional(), kind: z.enum(['truth', 'dare']).optional() }).strict().optional(),
}).strict(), { limit: 120 }, async ({ uid, data, user }) => {
  const ref = db.doc(`games/${data.gameId}`);
  await db.runTransaction(async (tx) => {
    const [gs, sec] = await tx.getAll(ref, secret(data.gameId));
    const g = gs.data() as DocumentData | undefined;
    if (!g) return fail('not-found', 'Game not found.');
    const e = engines[g.kind as GameKind] as unknown as Engine<Base>;
    const inGame = g.uids.includes(uid);
    if (data.op === 'join') {
      if (inGame) return;
      need(g.status === 'waiting', 'The game has started.'); need(g.uids.length < g.max, 'The game is full.');
      if (g.roomId) need((await tx.get(db.doc(`room_members/${g.roomId}/members/${uid}`))).exists, 'Join the room first.', 'permission-denied');
      tx.update(ref, { uids: FieldValue.arrayUnion(uid), [`names.${uid}`]: pub(user) }); return;
    }
    need(inGame, 'You are not in this game.', 'permission-denied');
    if (data.op === 'leave') {
      if (g.status === 'waiting') {
        const left = g.uids.filter((u: string) => u !== uid);
        if (!left.length) tx.delete(ref); else tx.update(ref, { uids: left, ownerId: left[0] });
      } else if (g.status === 'playing') {
        // Leaving mid-game ends it: with two players the other one wins, otherwise nobody does.
        const others = g.uids.filter((u: string) => u !== uid);
        tx.update(ref, { status: 'finished', leftBy: uid, 'state.winner': others.length === 1 ? others[0] : null });
      }
      return;
    }
    if (data.op === 'start') {
      need(g.ownerId === uid, 'Only the creator can start.', 'permission-denied'); need(g.status === 'waiting', 'Already started.');
      need(g.uids.length >= e.min, `At least ${e.min} players are needed.`);
      save(tx, ref.id, e, e.init(g.uids, rng)); return;
    }
    need(g.status === 'playing', 'The game is not running.');
    const s = JSON.parse(sec.data()!.json) as Base;
    try {
      if (data.op === 'timeout') {
        need(g.deadline.toMillis() < Date.now(), 'Please wait for this player.');
        save(tx, ref.id, e, e.move(s, s.players[s.turn], e.auto(s), rng));
      } else {
        need(data.move, 'Move is missing.', 'invalid-argument');
        save(tx, ref.id, e, e.move(s, uid, data.move, rng));
      }
    } catch (err) { if (err instanceof IllegalMove) fail('failed-precondition', err.message); throw err; }
  });
  return { ok: true };
});
