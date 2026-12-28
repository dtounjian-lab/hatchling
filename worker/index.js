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
    if (url.pathname === '/room/weather') return weather();
    return env.ASSETS.fetch(request);
  },
};

// [florida] The weather off Casey Key, for the day at sea. One fixed point in the Gulf, asked at most every twenty minutes for
// everybody together: nothing about whoever is playing is looked at, passed on or kept. Weather data by Open-Meteo.com (CC BY 4.0,
// free for non-commercial use, no key). Whatever goes wrong the answer is null, and the game has its own weather.
const WEATHER = 'https://api.open-meteo.com/v1/forecast?latitude=27.15&longitude=-82.5&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m&temperature_unit=fahrenheit&wind_speed_unit=mph';
const FRESH = 20 * 60;
let known = null; // { t, body }
async function weather() {
  const now = Date.now(), say = (body, age = 0) => new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${Math.max(30, FRESH - Math.round(age / 1000))}` } });
  if (known && now - known.t < FRESH * 1000) return say(known.body, now - known.t);
  try {
    const r = await fetch(WEATHER, { signal: AbortSignal.timeout(2500), headers: { accept: 'application/json', 'user-agent': 'weather-client/1.0' }, cf: { cacheTtl: FRESH, cacheEverything: true } });
    const c = r.ok && (await r.json()).current, ok = c && [c.temperature_2m, c.weather_code, c.cloud_cover].every(Number.isFinite);
    if (!ok) throw new Error('no weather');
    known = { t: now, body: JSON.stringify({ f: Math.round(c.temperature_2m), code: Math.round(c.weather_code), cloud: Math.round(c.cloud_cover), wind: Math.round(c.wind_speed_10m) || 0 }) };
    return say(known.body);
  } catch (e) {
    return new Response('null', { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } });
  }
}

// A line that has said nothing for this long (a ping comes every 2.5 s) belongs to a laptop that is asleep or offline: its seat is
// kept, the other one is told. And how long a word that counts is kept for somebody who is away, and how many of them
const SILENT = 9000, KEEP = 100000, KEPT = 300;
const MAX_MSG = 16 * 1024, MAX_HOME = 48 * 1024; // (a clue in a bottle is a small picture)
// [home] what a room keeps besides its garden: small named records, each under its own key (src/net/home.js)
const HOME_KEYS = 400, HOME_KEY = /^[a-z0-9][a-z0-9._:-]{0,63}$/i;
// [today] the reef garden a room keeps: sixteen plots, up to five relics, cuttings waiting to be planted
const PLOTS = 16, RELICS = 5, KINDS = 32;
const newGarden = () => ({ v: 1, plots: new Array(PLOTS).fill(null), relics: [], cut: 0, earned: 0, ids: [] });
const text = (v, n) => String(v ?? '').slice(0, n);
const whole = (v, a, b) => (Number.isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : a);

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // keep-alive pings are answered without waking the object
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.room = null; // { seed, created, slots: [pid|null, pid|null], shared: {...}, last: [state|null, state|null] }
    this.garden = null; // [today] kept under its own key, so it outlives everything else about the room
    this.home = null; // [home]
    // per seat: the words that count, both ways. { sid: her page, e: this count's own number, in: the last one heard from her,
    // n: the last one said to her, q: what was said lately, to be said again after a drop }
    this.lines = [null, null];
    this.seen = new Map(); this.sweptAt = 0;
  }
  line(slot, sid) {
    let L = this.lines[slot];
    if (!L || (sid !== undefined && L.sid !== sid)) L = this.lines[slot] = { sid: sid ?? (L && L.sid) ?? '', e: 1 + Math.floor(Math.random() * 1e9), in: 0, n: 0, q: [] };
    return L;
  }
  // to whoever else is (or was a moment ago) in the room: numbered, and kept for a while
  tell(from, obj) {
    const now = Date.now();
    for (const slot of [0, 1]) {
      const there = this.sockets().find((w) => this.slotOf(w) === slot);
      if (slot === from || (!there && !this.lines[slot])) continue;
      const L = this.line(slot, there ? there.deserializeAttachment().sid : undefined), o = { ...obj, r: [L.e, ++L.n] };
      if (obj.t !== 'shared') { L.q.push({ at: now, o }); while (L.q.length > KEPT || (L.q.length && now - L.q[0].at > KEEP)) L.q.shift(); } // (what is shared is told whole on coming back)
      // (a window that is back but has not said hello yet gets nothing out of turn: what she missed comes first, or she would take it for old and drop it)
      if (there && there.deserializeAttachment().up) this.send(there, o);
    }
  }
  // Whose line has gone quiet? (A laptop that is closed does not hang up)
  sweep(now = Date.now()) {
    if (now - this.sweptAt < 2000) return;
    this.sweptAt = now;
    for (const w of this.sockets()) {
      const a = w.deserializeAttachment(), pong = this.ctx.getWebSocketAutoResponseTimestamp(w), last = Math.max(a.at || 0, this.seen.get(w) || 0, pong ? pong.getTime() : 0);
      if (now - last > SILENT) { this.gone(w, true); try { w.close(4002, 'quiet'); } catch (e) { /* gone */ } }
    }
  }
  // she is out: her seat stays hers, the others are told (lost: the line went, she did not say goodbye)
  gone(ws, lost) {
    const slot = this.slotOf(ws);
    if (slot < 0) return;
    ws.serializeAttachment({ slot: -1 }); this.seen.delete(ws);
    if (!lost) this.lines[slot] = null;
    for (const o of this.sockets()) this.send(o, { t: 'leave', slot, host: this.hostSlot(), lost: lost ? 1 : 0 });
  }

  // [today] The garden lives in the room's storage: it is there when both have left and come back another day.
  async loadGarden() {
    if (this.garden) return this.garden;
    const g = await this.ctx.storage.get('garden');
    this.garden = g && Array.isArray(g.plots) ? g : newGarden();
    return this.garden;
  }
  // One change to the garden, decided here (so a plot belongs to whoever planted first by the room's clock)
  // and told to everyone in the room, the sender included.
  async gardenOp(ws, slot, msg) {
    const g = await this.loadGarden();
    const ev = { op: text(msg.op, 8), from: slot };
    if (msg.op === 'earn') {
      // a stamp of a day or a finished hunt: once per id, whoever says it and however often
      const id = text(msg.id, 40);
      if (!/^[a-z0-9:_-]{3,40}$/i.test(id) || g.ids.includes(id)) { this.send(ws, { t: 'g', g }); return; }
      g.ids.push(id);
      if (g.ids.length > 80) g.ids.shift();
      g.cut = Math.min(99, g.cut + whole(msg.n, 1, 2));
      if (msg.stamp) g.earned++;
      if (msg.relic && g.relics.length < RELICS) { g.relics.push({ k: g.relics.length, t: Date.now(), by: text(msg.by, 16) }); ev.relic = 1; }
      ev.id = id;
    } else if (msg.op === 'plant') {
      const i = whole(msg.plot, -1, PLOTS - 1);
      if (i < 0 || msg.plot !== i) { this.send(ws, { t: 'g', g }); return; }
      ev.i = i;
      // (taken a moment ago by the other turtle, or nothing left to plant: only the asker is told)
      if (g.plots[i] || g.cut < 1) { ev.op = 'taken'; this.send(ws, { t: 'g', g, ev }); return; }
      g.plots[i] = { k: whole(msg.k, 0, KINDS - 1), s: whole(msg.s, 0, 1e9), t: Date.now(), by: text(msg.by, 16), sp: text(msg.sp, 20) };
      g.cut--;
    } else { this.send(ws, { t: 'g', g }); return; } // ('get', or anything else: the garden as it stands)
    await this.ctx.storage.put('garden', g);
    const s = JSON.stringify({ t: 'g', g, ev });
    for (const o of this.sockets()) { try { o.send(s); } catch (e) { /* closing */ } }
  }

  // [home] The records live one by one in the room's storage. Changes are made here, in the order they arrive, so two at
  // once both count and one thing cannot be taken twice.
  async loadHome() {
    if (this.home) return this.home;
    this.home = new Map();
    for (const [k, v] of await this.ctx.storage.list({ prefix: 'h:' })) this.home.set(k.slice(2), v);
    return this.home;
  }
  homeAll() { const d = {}; for (const [k, v] of this.home) if (!k.startsWith('pic.') && !k.startsWith('once.')) d[k] = v; return { t: 'h', all: 1, d }; }
  async homeOp(ws, slot, msg) {
    const H = await this.loadHome(), n = Number.isFinite(msg.n) ? msg.n : 0;
    if (typeof msg.get === 'string') { this.send(ws, { t: 'h', n, from: slot, v: H.get(msg.get) ?? null }); return; }
    if (!Array.isArray(msg.ops) || msg.ops.length > 12) return;
    const put = {}, gone = [], d = {};
    let got = null;
    const set = (k, v) => { H.set(k, v); put['h:' + k] = v; if (!k.startsWith('pic.') && !k.startsWith('once.')) d[k] = v; };
    if (msg.id) { const id = 'once.' + text(msg.id, 60); if (!HOME_KEY.test(id) || H.has(id)) { this.send(ws, { t: 'h', n, from: slot, d: {} }); return; } set(id, Date.now()); }
    // (what was given once is remembered for the last three hundred things, and takes no room from the records)
    const ids = [...H.keys()].filter((k) => k.startsWith('once.'));
    if (ids.length > 300) for (const k of ids.sort((x, y) => H.get(x) - H.get(y)).slice(0, ids.length - 300)) { H.delete(k); gone.push('h:' + k); }
    let room = HOME_KEYS - (H.size - Math.min(300, ids.length));
    for (const o of msg.ops) {
      if (!Array.isArray(o) || typeof o[1] !== 'string' || !HOME_KEY.test(o[1]) || o[1].startsWith('once.')) continue;
      const [op, k, v] = o;
      if (op === 'add' && Number.isFinite(v)) set(k, Math.max(-1e9, Math.min(1e9, (Number(H.get(k)) || 0) + v)));
      else if (op === 'take') { got = H.get(k) ?? null; if (H.delete(k)) { gone.push('h:' + k); d[k] = null; } } else if (op === 'set') {
        if (v === null || v === undefined) { if (H.delete(k)) { gone.push('h:' + k); d[k] = null; } } else if (JSON.stringify(v).length <= (k.startsWith('pic.') ? 40000 : 2000) && (H.has(k) || room-- > 0)) set(k, v);
      }
    }
    if (Object.keys(put).length) await this.ctx.storage.put(put);
    if (gone.length) await this.ctx.storage.delete(gone.filter((k) => !(k in put) || !H.has(k.slice(2))));
    const s = JSON.stringify({ t: 'h', d, from: slot, n });
    for (const o of this.sockets()) { if (o === ws) continue; try { o.send(s); } catch (e) { /* closing */ } }
    this.send(ws, { t: 'h', d, from: slot, n, got });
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

  sockets() { return this.ctx.getWebSockets().filter((w) => this.slotOf(w) >= 0); }
  slotOf(ws) { const a = ws.deserializeAttachment(); return a && a.slot >= 0 ? a.slot : -1; }
  send(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch (e) { /* closing */ } }
  others(ws, obj) { const s = typeof obj === 'string' ? obj : JSON.stringify(obj); for (const o of this.sockets()) if (o !== ws) { try { o.send(s); } catch (e) { /* closing */ } } }

  async fetch(request) {
    const room = await this.load();
    const url = new URL(request.url);
    const pid = (url.searchParams.get('pid') || '').slice(0, 40);
    if (!pid) return new Response('missing pid', { status: 400 });
    const sid = (url.searchParams.get('s') || '').slice(0, 20);
    this.sweptAt = 0; this.sweep();
    // a returning player takes their old seat; otherwise the first free one
    const live = new Set(this.sockets().map((w) => this.slotOf(w)));
    let slot = room.slots.indexOf(pid);
    if (slot >= 0 && live.has(slot)) {
      // same player, new tab or a reconnect that raced the old socket: replace the old one
      for (const w of this.sockets()) if (this.slotOf(w) === slot) { w.serializeAttachment({ slot: -1 }); try { w.close(4001, 'replaced'); } catch (e) { /* gone */ } }
    } else if (slot < 0) {
      slot = [0, 1].find((i) => !live.has(i) && !room.slots[i]);
      if (slot === undefined) slot = [0, 1].find((i) => !live.has(i));
      if (slot === undefined) {
        // (a page is never told why a socket was refused, only why one was closed: so it is taken, and hung up with a reason)
        const no = new WebSocketPair(); no[1].accept(); no[1].close(4009, 'room full');
        return new Response(null, { status: 101, webSocket: no[0] });
      }
      room.slots[slot] = pid;
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ slot, pid, sid, at: Date.now() });
    // (another page of hers: where the last one was says nothing about this one)
    if (!this.lines[slot] || this.lines[slot].sid !== sid) room.last[slot] = null;
    this.line(slot, sid);
    await this.save();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_HOME || (raw.length > MAX_MSG && !raw.startsWith('{"t":"h"'))) return;
    const room = await this.load();
    const slot = this.slotOf(ws);
    if (slot < 0) return;
    this.seen.set(ws, Date.now()); this.sweep();
    // player state: the hot path. Relay as is, remember the latest for a rejoin.
    if (raw.charCodeAt(0) === 91) { // '['
      room.last[slot] = raw;
      this.others(ws, `{"t":"p","slot":${slot},"s":${raw}}`);
      return;
    }
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || typeof msg.t !== 'string') return;
    const L = this.line(slot, ws.deserializeAttachment().sid);
    // (a word that counts: once, and she is told that it has arrived)
    if (Number.isFinite(msg.i)) { this.send(ws, { t: 'k', i: Math.max(msg.i, L.in) }); if (msg.i <= L.in) return; L.in = msg.i; }
    if (msg.t === 'hello') {
      room.names[slot] = String(msg.name || '').slice(0, 16);
      room.species[slot] = String(msg.species || '').slice(0, 20);
      await this.save();
      const garden = await this.loadGarden(); await this.loadHome(); // [today] [home]
      // (from here to the last word she missed nothing else gets a turn)
      const a = ws.deserializeAttachment(); if (a.slot < 0) return;
      ws.serializeAttachment({ ...a, up: 1 });
      const peers = this.sockets().filter((w) => w !== ws).map((w) => { const s = this.slotOf(w); return { slot: s, name: room.names[s], species: room.species[s], last: room.last[s] }; });
      this.send(ws, { t: 'welcome', slot, seed: room.seed, now: Date.now(), shared: room.shared, peers, host: this.hostSlot(), garden, in: L.in });
      this.send(ws, this.homeAll()); // [home]
      // (what she missed while her line was down)
      { const now = Date.now(), got = msg.e === L.e ? msg.got : 0; for (const q of L.q) if (q.o.r[1] > got && now - q.at < KEEP) this.send(ws, { ...q.o, late: now - q.at + (q.o.late || 0) }); }
      this.others(ws, { t: 'join', slot, name: room.names[slot], species: room.species[slot], host: this.hostSlot() });
    } else if (msg.t === 'shared') {
      // room-wide state (chapter, sky clock, progress): last writer wins per key, kept for rejoins
      if (msg.patch && typeof msg.patch === 'object') {
        const patch = msg.patch, S = room.shared;
        // (one more thing in a list: two at the same moment both count)
        for (const k in msg.add || {}) patch[k] = [...new Set([...(Array.isArray(S[k]) ? S[k] : []), msg.add[k]])].slice(0, 400);
        // (who won a round is said once. With the line down for a moment both windows may have decided it: the first word stands)
        const was = S.pr, now = patch.pr;
        if (was && now && was.n === now.n && was.seed === now.seed) { delete patch.pr; delete patch.pt; this.send(ws, { t: 'shared', patch: { pr: was, pt: S.pt }, from: slot }); }
        Object.assign(S, patch);
        await this.save();
        if (Object.keys(patch).length) this.tell(slot, { t: 'shared', patch, from: slot });
      }
    } else if (msg.t === 'ev' || msg.t === 'w') {
      // gameplay events and host world snapshots: relay only
      msg.from = slot;
      if (msg.i) { delete msg.i; this.tell(slot, msg); } else this.others(ws, msg);
    } else if (msg.t === 'time') {
      this.send(ws, { t: 'time', c: msg.c, now: Date.now() });
    } else if (msg.t === 'g') {
      await this.gardenOp(ws, slot, msg); // [today]
    } else if (msg.t === 'h') {
      await this.homeOp(ws, slot, msg); // [home]
    }
  }

  // the lowest connected slot simulates the shared world
  hostSlot() { const live = this.sockets().map((w) => this.slotOf(w)).filter((s) => s >= 0); return live.length ? Math.min(...live) : 0; }

  async webSocketClose(ws, code) {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch (e) { /* already closed */ }
    // (1000, 1001: she hung up or closed the page. Anything else is a line that broke. One replaced or found quiet is out already)
    this.gone(ws, !(code === 1000 || code === 1001 || code === 1005));
  }
  async webSocketError(ws) { await this.webSocketClose(ws, 1011); }
}
