// Hatchling co-op server (hatchling-next only). Static assets are served by the
// platform; this Worker only handles /room/<code>/ws, handing each private room to
// its own Durable Object. A room holds at most two players and relays between them.
// No accounts: a room is known only by its unguessable code in the shared link.
import { DurableObject } from 'cloudflare:workers';

const CODE_RE = /^[a-z0-9]{6,16}$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = /^\/room\/([^/]+)\/ws$/.exec(url.pathname);
    if (m) {
      const code = m[1].toLowerCase();
      if (!CODE_RE.test(code)) return new Response('bad room code', { status: 400 });
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
    }
    if (url.pathname === '/room/health') return new Response('ok');
    return env.ASSETS.fetch(request);
  },
};

const MAX_MSG = 16 * 1024;

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // keep-alive pings are answered without waking the object
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.room = null; // { seed, created, slots: [pid|null, pid|null], shared: {...}, last: [state|null, state|null] }
  }

  async load() {
    if (this.room) return this.room;
    this.room = (await this.ctx.storage.get('room')) || {
      seed: (Math.random() * 0x7fffffff) | 0, created: Date.now(), slots: [null, null], names: ['', ''], species: ['', ''],
      shared: {}, last: [null, null],
    };
    return this.room;
  }
  save() { return this.ctx.storage.put('room', this.room); }

  sockets() { return this.ctx.getWebSockets(); }
  slotOf(ws) { const a = ws.deserializeAttachment(); return a ? a.slot : -1; }
  send(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch (e) { /* closing */ } }
  others(ws, obj) { const s = typeof obj === 'string' ? obj : JSON.stringify(obj); for (const o of this.sockets()) if (o !== ws) { try { o.send(s); } catch (e) { /* closing */ } } }

  async fetch(request) {
    const room = await this.load();
    const url = new URL(request.url);
    const pid = (url.searchParams.get('pid') || '').slice(0, 40);
    if (!pid) return new Response('missing pid', { status: 400 });
    // a returning player takes their old seat; otherwise the first free one
    const live = new Set(this.sockets().map((w) => this.slotOf(w)));
    let slot = room.slots.indexOf(pid);
    if (slot >= 0 && live.has(slot)) {
      // same player, new tab or a reconnect that raced the old socket: replace the old one
      for (const w of this.sockets()) if (this.slotOf(w) === slot) { try { w.close(4001, 'replaced'); } catch (e) { /* gone */ } }
    } else if (slot < 0) {
      slot = [0, 1].find((i) => !live.has(i) && !room.slots[i]);
      if (slot === undefined) slot = [0, 1].find((i) => !live.has(i));
      if (slot === undefined) return new Response('room full', { status: 409 });
      room.slots[slot] = pid;
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ slot, pid });
    await this.save();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return;
    const room = await this.load();
    const slot = this.slotOf(ws);
    if (slot < 0) return;
    // player state: the hot path. Relay as is, remember the latest for a rejoin.
    if (raw.charCodeAt(0) === 91) { // '['
      room.last[slot] = raw;
      this.others(ws, `{"t":"p","slot":${slot},"s":${raw}}`);
      return;
    }
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || typeof msg.t !== 'string') return;
    if (msg.t === 'hello') {
      room.names[slot] = String(msg.name || '').slice(0, 16);
      room.species[slot] = String(msg.species || '').slice(0, 20);
      await this.save();
      const peers = this.sockets().filter((w) => w !== ws).map((w) => { const s = this.slotOf(w); return { slot: s, name: room.names[s], species: room.species[s], last: room.last[s] }; });
      this.send(ws, { t: 'welcome', slot, seed: room.seed, now: Date.now(), shared: room.shared, peers, host: this.hostSlot() });
      this.others(ws, { t: 'join', slot, name: room.names[slot], species: room.species[slot], host: this.hostSlot() });
    } else if (msg.t === 'shared') {
      // room-wide state (chapter, sky clock, progress): last writer wins per key, kept for rejoins
      if (msg.patch && typeof msg.patch === 'object') {
        Object.assign(room.shared, msg.patch);
        await this.save();
        this.others(ws, { t: 'shared', patch: msg.patch, from: slot });
      }
    } else if (msg.t === 'ev' || msg.t === 'w') {
      // gameplay events and host world snapshots: relay only
      msg.from = slot;
      this.others(ws, msg);
    } else if (msg.t === 'time') {
      this.send(ws, { t: 'time', c: msg.c, now: Date.now() });
    }
  }

  // the lowest connected slot simulates the shared world
  hostSlot() { const live = this.sockets().map((w) => this.slotOf(w)).filter((s) => s >= 0); return live.length ? Math.min(...live) : 0; }

  async webSocketClose(ws, code) {
    const slot = this.slotOf(ws);
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch (e) { /* already closed */ }
    if (code === 4001) return; // replaced by the same player's new socket
    const left = this.sockets().filter((w) => w !== ws);
    const host = left.length ? Math.min(...left.map((w) => this.slotOf(w))) : 0;
    for (const o of left) this.send(o, { t: 'leave', slot, host });
  }
  async webSocketError(ws) { await this.webSocketClose(ws, 1011); }
}
