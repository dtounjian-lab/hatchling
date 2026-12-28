// Co-op networking: one WebSocket to a private room (a Cloudflare Durable Object,
// see worker/index.js). Two players at most. Each client is the authority over its
// own turtle and sends her state 15 times a second; the host (the lowest seat in the
// room) also simulates the shared world: siblings, predators, sky and clock (world.js
// packs and unpacks that stream; here it is only carried).
// Everything here is optional: with no room, the game is exactly the solo game.
//
// Two real laptops on two real lines: a line stalls, drops, or goes quiet without a word (a lid is closed). So:
//   words that count   a find, a rescue, who won: numbered, kept until the room says it has them, and said again after a
//                      drop. The room does the same toward this window (worker/index.js). `event`, `setShared`
//   words of the moment   where she is, the world's stream: never kept. If the line is choked they are left out, not queued
//   a silent line      the room answers a ping every 2.5 s. Nothing heard for 6.5 s: the line is given up and taken up anew
//   `joined`           she is in the room, though the line may be down for a moment. `active`: the line is up right now
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const RATE = 1 / 15;
const PING = 2500, QUIET = 6500, HURRY = 2500, KEEP = 90000; // ms: how often, how long a silence is one too long, the same just after waking, how long a word is worth saying again
const CHOKED = 6000; // characters still waiting to go out: words of the moment are left out
// (said once and gone: nobody wants to hear these late)
const MOMENT = (k, d) => k === 'emote' || k === 'w:need' || k === 'w:grab' || k === 'w:free' || k === 'w:circle' || (k === 'pl' && d && d.k === 'w') || (k === 'cv' && d && d.k !== 'shot');
// (a word that comes late, after a drop: up to how many ms it still means something)
const LATE = { rescue: 6000, note: 4000, jnote: 1500, ring: 5000, wash: 20000, bitten: 5000, 'w:bite': 3000 };

export class Net {
  constructor(game) {
    this.game = game;
    this.ws = null;
    this.code = null;
    this.status = 'off'; // off | connecting | open | reconnecting | full
    this.slot = 0;
    this.host = 0;
    this.seed = null;
    this.shared = {};
    this.peers = new Map(); // slot -> { name, species }
    this.acc = 0; this.seq = 0;
    this.offset = 0; // server clock minus local clock (ms)
    this.rtt = 0;
    this.bestRtt = 1e9;
    this.retry = 0;
    this.on = {}; // join, leave, state, ev, shared, world, status, garden
    this.gardenState = null; // [today] the room's reef garden, as the room last told it
    this.timeT = 0;
    this.sent = { all: 0, world: 0 }; // characters sent so far (the co-op test reads the rate from these)
    this.sid = Net.newCode(8); // this page (a reload is another one)
    this.known = false; // the room has let her in at least once
    this.out = []; this.outN = 0; // words that count, until the room has them
    this.inE = 0; this.inN = 0; // the last such word heard from the room (and which count of the room's it belongs to)
    this.heard = 0; this.pingAt = 0; this.tryAt = 0; this.tickAt = Date.now(); this.downAt = 0; this.drops = 0;
    this.pulse();
    const soon = () => { if (!this.closed && this.code && !this.ws && this.status !== 'full') { this.retry = 0; this.tryAt = 0; this.tick(); } };
    window.addEventListener('online', soon); window.addEventListener('pageshow', soon); window.addEventListener('focus', soon);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.tick(); soon(); } });
    // (a page that goes away hangs up. If it comes back out of the browser's memory, the line is taken up again as after any drop)
    window.addEventListener('pagehide', () => { if (this.ws) this.ws.close(1000); });
  }

  static newCode(n = 10) {
    const a = new Uint32Array(n);
    crypto.getRandomValues(a);
    return Array.from(a, (v) => ALPHABET[v % ALPHABET.length]).join('');
  }

  // one id per tab, kept across reloads so a refresh takes the same seat back
  get pid() {
    const q = new URLSearchParams(location.search).get('pid');
    if (q) return q;
    let p = null;
    try { p = sessionStorage.getItem('hatchling.pid'); if (!p) { p = Net.newCode(16); sessionStorage.setItem('hatchling.pid', p); } } catch (e) { p = this._pid || (this._pid = Net.newCode(16)); }
    return p;
  }

  get active() { return this.status === 'open'; }
  // in the room, though the line may be down for a moment: what is said now arrives when it is back
  get joined() { return this.known && !this.closed && !!this.code; }
  // how long the line has been down (s)
  get down() { return this.joined && this.downAt ? (Date.now() - this.downAt) / 1000 : 0; }
  get isHost() { return !this.active || this.slot === this.host; }
  now() { return Date.now() + this.offset; }
  link(code = this.code) { const u = new URL(location.href); u.search = ''; u.searchParams.set('room', code); return u.toString(); }

  emit(k, ...a) { const f = this.on[k]; if (f) f(...a); }
  setStatus(s) { if (s !== this.status) { this.status = s; this.emit('status', s); } }

  connect(code, hello) {
    this.code = code;
    this.hello = hello || this.hello || {};
    this.closed = false;
    this.open();
  }

  open() {
    if (this.closed) return;
    if (this.status !== 'full') this.setStatus(this.retry ? 'reconnecting' : 'connecting');
    const q = new URLSearchParams(location.search).get('net');
    const base = q || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
    let ws;
    try { ws = new WebSocket(`${base}/room/${this.code}/ws?pid=${encodeURIComponent(this.pid)}&s=${this.sid}`); } catch (e) { this.again(); return; }
    this.ws = ws; this.heard = Date.now();
    ws.onopen = () => { if (this.ws !== ws) return; this.heard = Date.now(); this.sendJSON({ t: 'hello', ...this.hello, e: this.inE, got: this.inN }); this.sendJSON({ t: 'time', c: Date.now() }); };
    ws.onmessage = (e) => { if (this.ws === ws) this.message(e.data); };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (e.code === 4001) { this.closed = true; this.lost(); this.setStatus('off'); return; } // this seat was opened in another tab
      if (e.code === 4009) { this.again('full'); return; } // two are in there already: look again now and then
      this.lost(); this.again();
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  // the line is down: whoever was there is held in her place for a while (main.js)
  lost() {
    if (this.known && !this.downAt) { this.downAt = Date.now(); this.drops++; }
    for (const s of [...this.peers.keys()]) { this.peers.delete(s); this.emit('leave', s, true); }
  }
  again(why = 'reconnecting') {
    if (this.closed) return;
    this.setStatus(why);
    // (at once the first time, then a little longer each time)
    this.tryAt = Date.now() + (why === 'full' ? 6000 : this.retry ? Math.min(5000, 400 * 2 ** this.retry) : 120); this.retry++;
    setTimeout(() => this.tick(), Math.max(20, this.tryAt - Date.now() + 5));
  }

  // Once a second, also while the game is paused or its window is hidden (a page's own timers sleep then, a worker's do not)
  pulse() {
    try {
      const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 1000)'], { type: 'text/javascript' })));
      w.onmessage = () => this.tick();
    } catch (e) { setInterval(() => this.tick(), 1000); }
  }
  tick() {
    const now = Date.now(), slept = now - this.tickAt; this.tickAt = now;
    if (!this.code || this.closed) return;
    this.emit('tick');
    const ws = this.ws;
    if (!ws) { if (this.tryAt && now >= this.tryAt) { this.tryAt = 0; this.open(); } return; }
    // (the lid was closed, or the page stood still: the line gets a moment to show that it is alive)
    // (longer than that and the room has given the line up already)
    if (slept > 9000 && ws.readyState === 1) this.heard = 0; else if (slept > 4000) { this.heard = Math.min(now, now - QUIET + HURRY); this.pingAt = 0; }
    if (ws.readyState === 1 && now - this.pingAt >= PING) { this.pingAt = now; try { ws.send('ping'); } catch (e) { /* closing */ } }
    // (with a word why: hung up without one, the room took it for a goodbye, and what the two of them were waiting for each other with was over)
    if (now - this.heard > QUIET) { this.ws = null; try { ws.close(4003, 'quiet'); } catch (e) { /* never opened */ } this.lost(); this.again(); }
  }

  close() { this.closed = true; if (this.ws) this.ws.close(1000); this.ws = null; this.setStatus('off'); }

  sendJSON(o) { if (this.ws && this.ws.readyState === 1) { const s = JSON.stringify(o); this.ws.send(s); this.sent.all += s.length; return s.length; } return 0; }
  get choked() { return !!this.ws && this.ws.bufferedAmount > CHOKED; }
  // a word that counts: numbered, and kept until the room says it has it
  say(o) {
    if (!this.joined) { this.sendJSON(o); return; }
    o.i = ++this.outN; this.out.push({ at: Date.now(), o });
    if (this.out.length > 400) this.out.shift();
    if (this.active) this.sendJSON(o);
  }
  event(kind, data) { const o = { t: 'ev', kind, data }; if (MOMENT(kind, data)) { if (this.active && !(kind === 'pl' && this.choked)) this.sendJSON(o); } else this.say(o); }
  // (false: the line is choked and this round was left out)
  world(data) { if (this.choked) return false; this.sent.world += this.sendJSON({ t: 'w', d: data }); return true; }
  setShared(patch) { Object.assign(this.shared, patch); this.say({ t: 'shared', patch }); }
  // one more thing in a list the room keeps: two at the same moment both count
  addShared(key, v) { const a = Array.isArray(this.shared[key]) ? this.shared[key] : []; if (!a.includes(v)) this.shared[key] = [...a, v]; this.say({ t: 'shared', patch: {}, add: { [key]: v } }); }
  // [today] the reef garden is the room's to keep: ask it to earn a cutting or plant one (worker/index.js answers everyone)
  // (never an `i` of its own: that is the number every word that counts goes by, and for a while each cutting was planted in the plot of that number)
  garden(op) { this.say({ t: 'g', ...op }); }

  // what this window has said and the room has not heard yet counts here already (only: just the keys of this patch)
  owed(only = null) {
    for (const { o } of this.out) if (o.t === 'shared') {
      for (const k in o.patch) if (!only || k in only) this.shared[k] = o.patch[k];
      for (const k in o.add) if (!only || k in only) this.shared[k] = [...new Set([...(Array.isArray(this.shared[k]) ? this.shared[k] : []), o.add[k]])];
    }
  }

  message(raw) {
    this.heard = Date.now();
    if (raw === 'pong') return;
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    // (a word that counts: once, however often it is said)
    if (m.r) { const [e, n] = m.r; if (e === this.inE && n <= this.inN) return; this.inE = e; this.inN = n; if (m.late > (m.kind === 'pl' && m.data && m.data.k === 'go' ? 8000 : LATE[m.kind] ?? 1e9)) return; }
    switch (m.t) {
      case 'k': while (this.out.length && this.out[0].o.i <= m.i) this.out.shift(); break;
      case 'p': this.emit('state', m.slot, m.s); break;
      case 'w': this.emit('world', m.d, m.from); break;
      case 'ev': this.emit('ev', m.kind, m.data, m.from); break;
      case 'shared': Object.assign(this.shared, m.patch); this.owed(m.patch); this.emit('shared', m.patch, m.from); break;
      case 'h': this.emit('home', m); break; // [home] what the room keeps for the two of them (home.js)
      case 'g': this.gardenState = m.g || null; this.emit('garden', m.g, m.ev || null); break; // [today]
      case 'welcome':
        this.slot = m.slot; this.host = m.host; this.seed = m.seed; this.shared = m.shared || {};
        this.gardenState = m.garden || null; // [today]
        // (the clock is already known from before a drop, and better than one reading can tell it)
        if (!this.known || Math.abs(m.now - Date.now() - this.offset) > 1500) { this.offset = m.now - Date.now(); this.bestRtt = 1e9; } else this.bestRtt *= 2;
        // (a few more readings of the room's clock straight away: the first is often the slowest)
        for (const ms of [60, 250, 500, 800, 1300, 2000]) setTimeout(() => this.sendJSON({ t: 'time', c: Date.now() }), ms);
        this.retry = 0;
        this.back = this.known && this.downAt ? (Date.now() - this.downAt) / 1000 : 0; // (how long she was gone: 0 the first time)
        this.downAt = 0; this.known = true;
        // what the room has not heard yet is said again, in order, and counts here already
        { const t = Date.now(); this.out = this.out.filter((q) => q.o.i > (m.in || 0) && t - q.at < (q.o.t === 'shared' ? 1e9 : KEEP)); }
        this.owed();
        this.setStatus('open');
        for (const { at, o } of this.out) this.sendJSON({ ...o, late: Date.now() - at });
        this.emit('welcome', m);
        for (const p of m.peers) { this.peers.set(p.slot, p); this.emit('join', p.slot, p); if (p.last) { try { this.emit('state', p.slot, JSON.parse(p.last)); } catch (e) { /* stale */ } } }
        break;
      case 'join': this.host = m.host; this.peers.set(m.slot, m); this.emit('join', m.slot, m); break;
      case 'leave': this.host = m.host; this.peers.delete(m.slot); this.emit('leave', m.slot, !!m.lost); break;
      case 'time': {
        // the room's clock, as well as the quickest answer so far can tell it (a slow answer is a poor ruler).
        // The shared game clock (world.js) hangs on this, so the bar creeps up and a changed route is learned again.
        const rtt = Date.now() - m.c;
        this.rtt = rtt;
        if (rtt <= this.bestRtt) { this.bestRtt = rtt; this.offset = m.now + rtt / 2 - Date.now(); }
        this.bestRtt = Math.min(this.bestRtt * 1.15 + 2, 1e9);
        break;
      }
    }
  }

  // Once per frame: send the local turtle's state at a fixed rate.
  update(dt, player) {
    if (!this.active) return;
    this.acc += dt;
    this.timeT += dt;
    if (this.timeT > 6) { this.timeT = 0; this.sendJSON({ t: 'time', c: Date.now() }); }
    if (this.acc < (this.peers.size ? RATE : 1)) return; // (nobody there to see her: once a second is enough for a rejoin)
    this.acc = this.peers.size ? this.acc % RATE : 0;
    if (this.choked) return; // (where she was a moment ago helps nobody)
    const P = player, r = (v) => Math.round(v * 1000) / 1000;
    // (the last two say whether a hunter in the other window may take her: she just escaped, or she is not in her own hands)
    const flags = (P.visible ? 1 : 0) | (P.alive ? 2 : 0) | (P.entangled ? 4 : 0) | (P.grabbed ? 8 : 0) | (P.digging ? 16 : 0) | (P.eggs ? 32 : 0) | (P.atSurface ? 64 : 0) | (P.reach ? 128 : 0)
      | (P.invuln > 0 ? 256 : 0) | (P.control && P.alive ? 512 : 0) | (P.game.state === 'play' && P.game.chapterIndex < 8 ? 1024 : 0); // (1024: out in a life, not on her title screen)
    const modes = { land: 0, swim: 1, air: 2, locked: 3 };
    const s = JSON.stringify([
      this.seq++, Math.round(performance.now()), r(P.pos.x), r(P.pos.y), r(P.pos.z), r(P.yaw), r(P.pitch), r(P.roll),
      modes[P.mode] ?? 3, r(P.growth), r(P.stroke % 1), r(P.amp), r(P.glide), r(P.vel.x), r(P.vel.y), r(P.vel.z), flags, r(P.aimYaw), r(P.aimPitch), r(P.displayScale || 1),
    ]);
    this.ws.send(s);
    this.sent.all += s.length;
  }
}
