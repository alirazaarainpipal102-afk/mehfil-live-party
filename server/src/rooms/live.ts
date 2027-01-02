import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { Redis } from 'ioredis';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { Tokens } from '../auth/tokens.js';
import { BLOCKED } from '../common/access.js';
import { Db } from '../common/db.js';
import { Limiter } from '../common/limiter.js';
import { bannerNow } from '../notifications/global-banner.js';
import { recentMessages, roomState } from './snapshot.js';

/**
 * `refresh` sends the room's current state to everyone in it. `event` goes to the whole room, or only to one person in it.
 * An event of type `left` also ends the connection. With `users` it goes to those people wherever they are in the app, with `everywhere` to every room, and with `everybody` to everyone who has the app open.
 */
export type Outgoing = { roomId: string; refresh: true } | { roomId: string; userId?: string; event: Event } | { users: string[]; event: Event } | { everywhere: true; event: Event } | { everybody: true; event: Event };
interface Event { type: string; [k: string]: unknown }
/** roomId: a room, or `me:` and the person's id for a personal connection. */
interface Client { ws: WebSocket; userId: string; sessionId: string; roomId: string; alive: boolean }

const CHANNEL = 'mehfil:live';
export const BEAT_MS = 20_000;
const hello = z.object({ token: z.string().max(2000), roomId: z.uuid().optional() });
const personal = (userId: string) => `me:${userId}`, isRoom = (key: string) => !key.startsWith('me:');

/**
 * Live connection of phones to their room, at /v1/live. The first message is {"token", "roomId"}; after that only the server
 * speaks: `room` (full state), `messages`, `message`, `message_deleted`, `emoji`, `gift`, `gift_banner` (a big gift in some room), `joined`, `entry_banner`, `game_table`, `left`. Actions go through the HTTP API.
 * Without a roomId it is the person's own connection, for private and family chat: `ready`, `chat`, `chat_deleted`, `chat_read`, `people`, `family`, `game`, `global_banner` (also to whoever connects while it is shown), `global_banner_end`.
 * Close codes: 4401 sign in again, 4403 join the room first, 4400 bad first message.
 * Events travel through Redis, so several copies of the server can run side by side.
 */
@Injectable()
export class Live implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Live');
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  private readonly rooms = new Map<string, Set<Client>>();
  private readonly refreshing = new Map<string, { again: boolean }>();
  private sub?: Redis;
  private server?: Server;
  private timer?: NodeJS.Timeout;
  private waiting = 0;

  constructor(
    @Inject(Db) private readonly db: Db, @Inject(Limiter) private readonly limiter: Limiter,
    @Inject(Tokens) private readonly tokens: Tokens, @Inject(HttpAdapterHost) private readonly host: HttpAdapterHost,
  ) {}

  async onApplicationBootstrap() {
    this.sub = this.limiter.redis.duplicate({ maxRetriesPerRequest: null });
    this.sub.on('error', (e: Error) => this.log.error(`redis: ${e.message}`));
    this.sub.on('message', (_: string, raw: string) => { for (const o of JSON.parse(raw) as Outgoing[]) this.deliver(o); });
    // After a lost Redis connection updates may have been missed, so every room is sent again.
    this.sub.on('ready', () => { for (const id of this.rooms.keys()) { if (isRoom(id)) this.refresh(id); else this.deliver({ users: [id.slice(3)], event: { type: 'ready' } }); } });
    await this.sub.subscribe(CHANNEL);
    this.server = this.host.httpAdapter.getHttpServer() as Server;
    this.server.on('upgrade', this.upgrade);
    this.timer = setInterval(() => void this.beat().catch((e) => this.log.error(e)), BEAT_MS);
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
    this.server?.off('upgrade', this.upgrade);
    for (const ws of this.wss.clients) ws.terminate();
    this.sub?.disconnect();
  }

  /** Call after the database transaction has committed. The change itself is already saved, so a failure here is only logged. */
  async publish(out: Outgoing[]) {
    if (!out.length) return;
    try { await this.limiter.redis.publish(CHANNEL, JSON.stringify(out)); }
    catch (e) { this.log.error(`event not sent: ${(e as Error).message}`); }
  }

  private readonly upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (req.url?.split('?')[0] !== '/v1/live' || this.waiting >= 500) { socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n'); return; }
    this.wss.handleUpgrade(req, socket, head, (ws) => this.greet(ws));
  };

  private greet(ws: WebSocket) {
    this.waiting++;
    let counted = true;
    const done = () => { if (counted) { counted = false; this.waiting--; clearTimeout(late); } };
    const late = setTimeout(() => ws.close(4400, 'no first message'), 10_000);
    ws.on('error', () => ws.terminate());
    ws.once('close', done);
    ws.once('message', (raw) => {
      done();
      this.enter(ws, String(raw)).catch((e) => { this.log.error(e); ws.close(1011); });
    });
  }

  private async enter(ws: WebSocket, raw: string) {
    let first: z.output<typeof hello>;
    try { first = hello.parse(JSON.parse(raw)); } catch { return ws.close(4400, 'bad first message'); }
    const claims = await this.tokens.verify(first.token).catch(() => null);
    if (!claims || !(await this.validSessions([claims.sessionId])).has(claims.sessionId)) return ws.close(4401, 'sign in again');
    try { await this.limiter.hit(`live:${claims.userId}`, 60, 60); } catch { return ws.close(1013, 'too many connections'); }
    const { roomId } = first;
    const visit = async () => !roomId || !!(await this.db.one('UPDATE room_visits SET seen_at = now() WHERE user_id = $1 AND room_id = $2 AND left_at IS NULL RETURNING id', [claims.userId, roomId]));
    if (!(await visit())) return ws.close(4403, 'join the room first');
    if (ws.readyState !== WebSocket.OPEN) return;

    const c: Client = { ws, ...claims, roomId: roomId ?? personal(claims.userId), alive: true };
    // Listed before reading the state, so nothing that happens in between is missed.
    const set = this.rooms.get(c.roomId) ?? new Set();
    this.rooms.set(c.roomId, set.add(c));
    ws.on('pong', () => { c.alive = true; });
    ws.on('close', () => { set.delete(c); if (!set.size && this.rooms.get(c.roomId) === set) this.rooms.delete(c.roomId); });
    if (!roomId) {
      this.send(c, JSON.stringify({ type: 'ready' }));
      const banner = await bannerNow(this.db);
      if (banner) this.send(c, JSON.stringify({ type: 'global_banner', banner }));
      return;
    }
    // Removed from the room while the connection was being set up.
    if (!(await visit())) return ws.close(4403, 'join the room first');
    const [room, messages] = await Promise.all([roomState(this.db, c.roomId), recentMessages(this.db, c.roomId)]);
    this.send(c, JSON.stringify({ type: 'room', room }));
    this.send(c, JSON.stringify({ type: 'messages', messages }));
  }

  private send(c: Client, text: string) {
    if (c.ws.readyState !== WebSocket.OPEN) return;
    // A phone that cannot keep up reconnects and gets the current state instead of an endless queue.
    if (c.ws.bufferedAmount > 1_000_000) return c.ws.terminate();
    c.ws.send(text);
  }

  private deliver(o: Outgoing) {
    if ('users' in o) {
      const text = JSON.stringify(o.event);
      for (const id of o.users) for (const c of this.rooms.get(personal(id)) ?? []) this.send(c, text);
      return;
    }
    if ('everywhere' in o || 'everybody' in o) {
      const text = JSON.stringify(o.event), rooms = 'everywhere' in o;
      for (const [key, set] of this.rooms) if (isRoom(key) === rooms) for (const c of set) this.send(c, text);
      return;
    }
    const set = this.rooms.get(o.roomId);
    if (!set) return;
    if ('refresh' in o) return this.refresh(o.roomId);
    const text = JSON.stringify(o.event);
    for (const c of [...set]) {
      if (o.userId && o.userId !== c.userId) continue;
      this.send(c, text);
      if (o.event.type === 'left') { set.delete(c); c.ws.close(1000); }
    }
  }

  /** One read at a time per room: many quick changes become few messages, and an older state never follows a newer one. */
  private refresh(roomId: string) {
    const running = this.refreshing.get(roomId);
    if (running) { running.again = true; return; }
    const job = { again: false };
    this.refreshing.set(roomId, job);
    void (async () => {
      do {
        job.again = false;
        const set = this.rooms.get(roomId);
        if (!set?.size) break;
        const text = JSON.stringify({ type: 'room', room: await roomState(this.db, roomId) });
        for (const c of [...set]) this.send(c, text);
        await new Promise((r) => setTimeout(r, 50));
      } while (job.again);
    })().catch((e) => this.log.error(e)).finally(() => this.refreshing.delete(roomId));
  }

  private async validSessions(ids: string[]) {
    return new Set((await this.db.query(
      `SELECT s.id FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ANY($1::uuid[]) AND s.revoked_at IS NULL AND s.expires_at > now() AND NOT ${BLOCKED}`, [ids])).map((r) => r.id as string));
  }

  /** Drops dead or signed-out connections and marks everyone else as still present. */
  async beat() {
    const all = [...this.rooms.values()].flatMap((s) => [...s]);
    if (!all.length) return;
    const valid = await this.validSessions(all.map((c) => c.sessionId)), here: Client[] = [];
    for (const c of all) {
      if (!valid.has(c.sessionId)) { c.ws.close(4401, 'sign in again'); continue; }
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      c.ws.ping();
      here.push(c);
    }
    const users = here.map((c) => c.userId), inRoom = here.filter((c) => isRoom(c.roomId));
    await this.db.query(
      `UPDATE room_visits v SET seen_at = now() FROM unnest($1::uuid[], $2::uuid[]) AS x(user_id, room_id) WHERE v.user_id = x.user_id AND v.room_id = x.room_id AND v.left_at IS NULL`, [inRoom.map((c) => c.userId), inRoom.map((c) => c.roomId)]);
    await this.db.query(`UPDATE users SET last_seen_at = now() WHERE id = ANY($1::uuid[]) AND last_seen_at < now() - interval '1 minute'`, [users]);
  }
}
