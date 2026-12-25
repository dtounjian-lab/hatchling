// Co-op networking: one WebSocket to a private room (a Cloudflare Durable Object,
// see worker/index.js). Two players at most. Each client is the authority over its
// own turtle and sends her state 15 times a second; the host (the lowest seat in the
// room) also simulates the shared world: siblings, predators, sky and clock (world.js
// packs and unpacks that stream; here it is only carried).
// Everything here is optional: with no room, the game is exactly the solo game.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const RATE = 1 / 15;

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
    try { ws = new WebSocket(`${base}/room/${this.code}/ws?pid=${encodeURIComponent(this.pid)}`); } catch (e) { this.again(); return; }
    this.ws = ws;
    ws.onopen = () => { this.retry = 0; this.sendJSON({ t: 'hello', ...this.hello }); this.sendJSON({ t: 'time', c: Date.now() }); };
    ws.onmessage = (e) => this.message(e.data);
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.ws = null;
      for (const s of [...this.peers.keys()]) { this.peers.delete(s); this.emit('leave', s, true); }
      if (e.code === 4001) { this.closed = true; this.setStatus('off'); return; } // this seat was opened in another tab
      if (e.code === 4009) { this.again('full'); return; } // two are in there already: look again now and then
      this.again();
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  again(why = 'reconnecting') {
    if (this.closed) return;
    this.setStatus(why);
    const wait = why === 'full' ? 6000 : Math.min(8000, 500 * 2 ** this.retry++);
    setTimeout(() => this.open(), wait);
  }

  close() { this.closed = true; if (this.ws) this.ws.close(1000); this.ws = null; this.setStatus('off'); }

  sendJSON(o) { if (this.ws && this.ws.readyState === 1) { const s = JSON.stringify(o); this.ws.send(s); this.sent.all += s.length; return s.length; } return 0; }
  event(kind, data) { this.sendJSON({ t: 'ev', kind, data }); }
  world(data) { this.sent.world += this.sendJSON({ t: 'w', d: data }); }
  setShared(patch) { Object.assign(this.shared, patch); this.sendJSON({ t: 'shared', patch }); }
  // [today] the reef garden is the room's to keep: ask it to earn a cutting or plant one (worker/index.js answers everyone)
  garden(op) { return this.sendJSON({ t: 'g', ...op }); }

  message(raw) {
    if (raw === 'pong') return;
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    switch (m.t) {
      case 'p': this.emit('state', m.slot, m.s); break;
      case 'w': this.emit('world', m.d, m.from); break;
      case 'ev': this.emit('ev', m.kind, m.data, m.from); break;
      case 'shared': Object.assign(this.shared, m.patch); this.emit('shared', m.patch, m.from); break;
      case 'h': this.emit('home', m); break; // [home] what the room keeps for the two of them (home.js)
      case 'g': this.gardenState = m.g || null; this.emit('garden', m.g, m.ev || null); break; // [today]
      case 'welcome':
        this.slot = m.slot; this.host = m.host; this.seed = m.seed; this.shared = m.shared || {};
        this.gardenState = m.garden || null; // [today]
        this.offset = m.now - Date.now();
        this.bestRtt = 1e9;
        // (a few more readings of the room's clock straight away: the first is often the slowest)
        for (const ms of [250, 800, 2000]) setTimeout(() => this.sendJSON({ t: 'time', c: Date.now() }), ms);
        this.setStatus('open');
        this.emit('welcome', m);
        for (const p of m.peers) { this.peers.set(p.slot, p); this.emit('join', p.slot, p); if (p.last) { try { this.emit('state', p.slot, JSON.parse(p.last)); } catch (e) { /* stale */ } } }
        break;
      case 'join': this.host = m.host; this.peers.set(m.slot, m); this.emit('join', m.slot, m); break;
      case 'leave': this.host = m.host; this.peers.delete(m.slot); this.emit('leave', m.slot, false); break;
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
    if (this.timeT > 10) { this.timeT = 0; this.sendJSON({ t: 'time', c: Date.now() }); if (this.ws) this.ws.send('ping'); }
    if (this.acc < (this.peers.size ? RATE : 1)) return; // (nobody there to see her: once a second is enough for a rejoin)
    this.acc = this.peers.size ? this.acc % RATE : 0;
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
