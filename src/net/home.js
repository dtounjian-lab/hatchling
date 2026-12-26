// What the two of them have made of their sea, kept for good: small named records ("sweep.1" -> 42, "cove.k3f" -> {...}).
//   alone       in this browser (localStorage `hatchling.home`)
//   in a room   in the room's own storage (worker/index.js, homeOp), told to both windows, there when both come back
// The two are separate seas, as the two gardens are.
//
//   home.get(k)            the record, or undefined
//   home.keys('cove.')     the names that begin so
//   home.set(k, v)         put it (null: take it away). The last word wins
//   home.add(k, n)         count up: two at once both count
//   home.once(id, fn)      fn only the first time anybody says this id (a prize, a stage reached): fn may set and add
//   home.take(k, got)      two may reach for the same thing: got(record) in the window that had it first, got(null) in the other
//   home.fetch(k, got)     for "pic." records, which are not sent along with the rest
//   home.on(prefix, fn)    fn(k, v, mine) after every change, whoever made it (and for everything on joining: k = '*')
// Records are small (2 KB, "pic." ones 40 KB) and plain JSON.
const KEY = 'hatchling.home', MAX = 400;

export class Home {
  constructor(game) {
    this.game = game; game.home = this;
    this.mine = {};
    try { this.mine = JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { /* storage unavailable: it lasts for this visit */ }
    this.room = null; // the room's records, once told
    this.waiting = new Map(); // number -> what to do when the room answers
    this.n = 0; this.subs = []; this.owed = [];
  }
  get inRoom() { const N = this.game.net; return N.status !== 'off' && !!N.code; }
  get all() { return this.inRoom ? this.room || (this._none ||= {}) : this.mine; }
  // (in a room, until the room has told what it keeps, nothing should be drawn from it)
  get ready() { return !this.inRoom || !!this.room; }
  get(k) { return this.all[k]; }
  keys(p = '') { return Object.keys(this.all).filter((k) => k.startsWith(p)); }
  on(prefix, fn) { this.subs.push([prefix, fn]); }
  tell(k, v, mine) { for (const [p, fn] of this.subs) if (k === '*' || k.startsWith(p)) { try { fn(k, v, mine); } catch (e) { console.warn('home:', k, e); } } }

  set(k, v) { this.do([['set', k, v ?? null]]); }
  add(k, n = 1) { this.do([['add', k, n]]); }
  once(id, fn) { const ops = []; fn({ set: (k, v) => ops.push(['set', k, v ?? null]), add: (k, n = 1) => ops.push(['add', k, n]) }); this.do(ops, { id: String(id).slice(0, 60) }); }
  take(k, got) { this.do([['take', k]], { got }); }
  fetch(k, got) {
    if (!this.inRoom) { got(this.mine[k] ?? null); return; }
    const n = ++this.n; this.waiting.set(n, (m) => got(m.v ?? null)); this.word({ t: 'h', get: k, n });
  }

  // (kept and said again after a dropped line, or as soon as the room is open: net.js. An id makes it count once)
  word(msg) { const N = this.game.net; if (N.joined) N.say(msg); else this.owed.push(msg); }
  do(ops, { id = null, got = null } = {}) {
    if (this.inRoom) {
      const n = ++this.n, msg = { t: 'h', ops, id, n };
      this.word(msg);
      if (got) this.waiting.set(n, (m) => got(m.got ?? null));
      return;
    }
    const S = this.mine;
    if (id) { if (S['once.' + id]) return; S['once.' + id] = Date.now(); const ids = Object.keys(S).filter((k) => k.startsWith('once.')); if (ids.length > 300) { ids.sort((a, b) => S[a] - S[b]); for (const k of ids.slice(0, ids.length - 300)) delete S[k]; } }
    for (const [op, k, v] of ops) {
      if (op === 'set') { if (v === null) delete S[k]; else if (S[k] !== undefined || Object.keys(S).filter((q) => !q.startsWith('once.')).length < MAX) S[k] = v; } else if (op === 'add') S[k] = (+S[k] || 0) + v;
      else if (op === 'take') { const was = S[k] ?? null; delete S[k]; if (got) got(was); }
    }
    this.save();
    for (const [, k] of ops) this.tell(k, S[k] ?? null, true);
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.mine)); } catch (e) { /* storage unavailable or full */ } }

  // ---- the room's side (net.js hands these on)
  onMessage(m) {
    if (m.all) { this.room = m.d || {}; const o = this.owed; this.owed = []; for (const x of o) this.word(x); this.tell('*', null, false); return; }
    const w = m.n && m.from === this.game.net.slot && this.waiting.get(m.n);
    if (w) { this.waiting.delete(m.n); w(m); }
    if (!m.d) return;
    this.room ||= {};
    for (const k in m.d) { if (m.d[k] === null) delete this.room[k]; else this.room[k] = m.d[k]; }
    for (const k in m.d) this.tell(k, m.d[k], m.from === this.game.net.slot);
  }
  onStatus() { if (!this.inRoom && this.room) { this.room = null; this.tell('*', null, false); } }
}
