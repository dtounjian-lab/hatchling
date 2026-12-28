// The one owner of the compass. Everybody else only proposes where to go; what the needle and the words show is decided here, once a
// frame, after everything has moved (parts.js runs this part last).
//
//   way.offer(id, { pos, label, rank, patience, ... })   "this is worth going to". It stands until it is dropped or the chapter ends; said again
//                                                        with the same id it is only brought up to date
//   way.drop(id)                                         it is no longer wanted (eaten, reached, gone)
//   way.rest(s)                                          nothing is shown for so long (called every frame while it should stay away). Offers stand
//   way.hush(s)                                          no new place is named for so long (a net is coming at her). What is shown stays
//   way.now                                              what she is being led to: { id, label, state, d, ... }, or null. way.at: the spot itself
//   way.state(id)      '' unknown, 'wait' standing by, 'lead' shown, 'here' she has just arrived, 'there' it is over, 'left' she did not care for it
//
// One thing at a time. What is shown stays until it is met, dropped, or she has come no nearer for `patience` seconds; whatever else is offered
// meanwhile waits for that moment. rank 3: help, takes over at once. 2: a place. 1: a meal. 1.5 to 2: what there is once no meal is left. Under 1: when there is nothing better. (Fractions
// only settle who goes first among those that wait.) A place also keeps some distance to the last one and to a net, as long as there is a meal
// to be going on with (TUNE.way).
//
// More of what an offer may have: key (another key under the same id is another target: a hand over) · there (units, or a function (distance)
// that says whether she has arrived; without it the owner drops it) · onLead, onThere, onLeft · path [[x, z], ...] with the way counted along it ·
// y (how high it lies, if pos has none. For a path also a function (x, z): how high it runs there) · by {x, z} (the way there leads past this) · meal (above and below are said in words, near by) ·
// after (the id it follows on from without a pause) · pair (for two: whoever comes to it first names it, and the other one hears it) · own (she
// has picked it herself: no pause, and no net takes it away) · yields (the id of a better way to the same place, which may take its place) ·
// words (the whole line, ready made)
//
// The old way still works: ui.compass(angle, words) and ui.compass(null) are offers of rank 0 here.
import { Part } from '../core/part.js';
import { TUNE } from '../tuning.js';
import { clamp, wrapAngle } from '../core/util.js';
import { Solids } from '../world/solids.js';

const DOT = '  ·  ', PALE = 0.35;
const meters = (d) => Math.round(d * 0.9);

export class Way extends Part {
  static id = 'way';
  constructor(game) {
    super(game);
    game.solids = new Solids(game); // (it listens for the reef, which is built after the parts are made)
    const ui = game.ui; this.paint = ui.compass.bind(ui); ui.compass = (a, l) => this.raw(a, l);
    const $ = (id) => document.getElementById(id);
    this.box = $('hudCompass'); this.needle = $('compassNeedle'); this.label = $('compassLabel');
    // (above or below her: a small arrow on both sides of the ring, to be seen without reading)
    const css = document.createElement('style');
    css.textContent = `.way-lift { position: absolute; top: 32px; left: 50%; width: 0; height: 0; opacity: 0; transition: opacity 0.25s; pointer-events: none; }
.way-lift.on { opacity: 0.95; }
.way-lift i { position: absolute; width: 13px; height: 13px; margin: -7px 0 0 -7px; border: solid var(--moon); border-width: 2.5px 0 0 2.5px; border-radius: 2px 0 0 0; filter: drop-shadow(0 0 5px rgba(244,230,189,0.5)) drop-shadow(0 1px 2px rgba(0,14,20,0.7)); }
.way-lift i:nth-child(1), .way-lift i:nth-child(3) { left: -50px; } .way-lift i:nth-child(2), .way-lift i:nth-child(4) { left: 50px; }
.way-lift i { transform: rotate(45deg); } .way-lift.down i { transform: rotate(225deg); }
.way-lift i:nth-child(n+3) { display: none; } .way-lift.big i:nth-child(n+3) { display: block; top: 9px; } .way-lift.big i:nth-child(-n+2) { top: -1px; }
.way-lift.on { animation: wayUp 1.3s ease-in-out infinite; } .way-lift.on.down { animation-name: wayDown; }
@keyframes wayUp { 50% { transform: translateY(-4px); } } @keyframes wayDown { 50% { transform: translateY(4px); } }`;
    document.head.append(css);
    this.liftEl = document.createElement('div'); this.liftEl.className = 'way-lift'; this.liftEl.innerHTML = '<i></i><i></i><i></i><i></i>'; this.box.append(this.liftEl);
    this.list = new Map(); this.at = { x: 0, y: null, z: 0 }; this.clock = 0; this.placeAt = -99; this.lastPlace = ''; this.netT = 0; this.restT = 0; this.hushT = 0; this.lift = 0;
    this.blank();
  }

  update(dt) { this.game.solids.dt = dt; }

  // ---------------------------------------------------------------- what the others say
  offer(id, o) {
    let q = this.list.get(id);
    if (q && o.key !== undefined && q.key !== o.key) { if (q === this.now) this.over(q); q = null; }
    if (!q) { q = { id, state: 'wait', rank: 1, label: '', patience: TUNE.way.place, best: 1e9, still: 0, off: false, again: 0, d: 0, flat: 0, dy: 0, shownT: 0 }; this.list.set(id, q); }
    Object.assign(q, o); q.of = this.game.chapter;
    return q;
  }
  drop(id) { const q = this.list.get(id); if (!q) return; this.list.delete(id); if (q === this.now) this.over(q); }
  has(id) { return this.list.has(id); }
  state(id) { const q = this.list.get(id); return q ? q.state : ''; }
  rest(s = 0.3) { this.restT = Math.max(this.restT, s); }
  hush(s = 0.3) { this.hushT = Math.max(this.hushT, s); }
  // for two: has the other one been told of this place just now? (What was said of it with it, or null.) And which of the two has been there already
  called(id) { const G = this.game, w = this.mate && G.net.shared.way; return w && w.k === id && w.s === (G.coop.ss ?? null) ? w : null; }
  been(id) { const N = this.game.net, s = this.game.coop.ss ?? null, k = 'been' + (N.slot ? 1 : 0), w = N.active && N.shared[k]; if (N.active && !(w && w.s === s && w.l.includes(id))) N.setShared({ [k]: { s, l: [...(w && w.s === s ? w.l : []), id] } }); }
  mateBeen(id) { const N = this.game.net, w = N.active && N.shared['been' + (N.slot ? 0 : 1)]; return !!w && w.s === (this.game.coop.ss ?? null) && w.l.includes(id); }

  raw(a, l) {
    const G = this.game;
    // (nothing moves: a chapter is changing, the pause, a test that puts words there by hand)
    if (G.state !== 'play' || G.paused || G.frozen) { this.blank(); this.paint(a, l); return; }
    if (a == null) { this.drop('word'); return; }
    const i = l.indexOf(DOT); this.offer('word', { key: i < 0 ? l : l.slice(0, i), rank: 0, patience: 1e9, bearing: G.player.yaw - a, words: l });
  }

  // ---------------------------------------------------------------- one after the other
  place(q) { return q.rank >= 2 && q.rank < 3; }
  over(q) { this.now = null; if (this.place(q)) { this.placeAt = this.clock; this.lastPlace = q.id; } }
  finish(q, how) { q.state = how; this.over(q); const f = how === 'left' ? q.onLeft : null; if (f) f(); }
  // the other one, if the two of them are out here together: then one of them names the places
  get mate() { const G = this.game, c = G.coop, p = c && c.here ? c.partner : null; return p && p.visible && p.mode === 'swim' && p.pos.y > -95 && G.player.pos.y > -95 && p.pos.distanceTo(G.player.pos) < TUNE.way.apart ? p : null; }

  // where it lies from her: q.d (what is left of the way), q.flat, q.dy, and the bearing of what the needle should show
  look(q) {
    const P = this.game.player.pos, A = this.at;
    if (q.bearing !== undefined) { this.want = q.bearing; return; }
    if (q.up) { this.want = this.game.player.yaw; return; }
    if (q.path) {
      // the nearest spot of the path, what is left from there, and the spot a little further on
      const L = q.path; let bd = 1e18, bi = 0, bu = 0;
      for (let i = 0; i < L.length - 1; i++) {
        const ax = L[i][0], az = L[i][1], dx = L[i + 1][0] - ax, dz = L[i + 1][1] - az, u = clamp(((P.x - ax) * dx + (P.z - az) * dz) / (dx * dx + dz * dz), 0, 1), d = (ax + dx * u - P.x) ** 2 + (az + dz * u - P.z) ** 2;
        if (d < bd) { bd = d; bi = i; bu = u; }
      }
      let left = Math.sqrt(bd), go = TUNE.way.ahead, seen = false; const len = (i) => Math.hypot(L[i + 1][0] - L[i][0], L[i + 1][1] - L[i][1]);
      A.x = L[L.length - 1][0]; A.z = L[L.length - 1][1];
      for (let i = bi; i < L.length - 1; i++) {
        const l = len(i), from = i === bi ? bu * l : 0, rest = l - from; left += rest;
        if (!seen && go <= rest) { const u = (from + go) / l; A.x = L[i][0] + (L[i + 1][0] - L[i][0]) * u; A.z = L[i][1] + (L[i + 1][1] - L[i][1]) * u; seen = true; } else go -= rest;
      }
      q.d = left; q.flat = Math.hypot(L[L.length - 1][0] - P.x, L[L.length - 1][1] - P.z); 
      // (a way that runs far below her is one she cannot see: then an arrow, and the word)
      A.y = typeof q.y === 'function' ? q.y(A.x, A.z) : q.y ?? null; q.dy = A.y === null ? 0 : A.y - P.y; q.under = q.dy < -TUNE.way.under * (q.under ? 0.6 : q.wasIn ? 1.5 : 1); if (A.y !== null && !q.under) q.wasIn = true;
      this.want = Math.atan2(A.x - P.x, A.z - P.z); return;
    }
    if (q.state === 'here') return; // (there: she swims about it, and the needle went round and round)
    A.x = q.pos.x; A.z = q.pos.z; A.y = q.y ?? q.pos.y ?? null;
    q.flat = Math.hypot(A.x - P.x, A.z - P.z); q.dy = A.y === null ? 0 : A.y - P.y; q.d = Math.hypot(q.flat, q.dy);
    // (right on top of it no direction means anything: the needle stays as it is)
    const b = q.by || A; if (q.by || q.flat > Math.max(0.4, this.game.player.size * 0.6) || this.want === null) this.want = Math.atan2(b.x - P.x, b.z - P.z);
  }

  late(dt) {
    const G = this.game, P = G.player, T = TUNE.way;
    for (const q of this.list.values()) if (q.of !== G.chapter) { this.list.delete(q.id); if (q === this.now) this.now = null; } // (what another chapter wanted)
    // (a net takes her mind off the place she was on her way to: it waits its turn again, and a meal comes first)
    if (P.entangled) { this.netT = T.net; this.rest(); const q = this.now; if (q && this.place(q) && q.state === 'lead' && !q.own) { q.state = 'wait'; this.now = null; } } else this.netT = Math.max(0, this.netT - dt);
    this.hushT = Math.max(0, this.hushT - dt);
    this.restT = Math.max(0, this.restT - dt);
    const quiet = this.restT > 0 || !P.alive;
    if (!quiet) { this.clock += dt; this.lead(dt, P, T); }
    if (this.now) this.look(this.now);
    this.draw(dt, quiet ? null : this.now, P, T);
  }

  lead(dt, P, T) {
    const q = this.now;
    if (q && q.state === 'lead') {
      this.look(q); q.shownT += dt;
      // (getting on is coming nearer: also after she has turned away and come back, not only once she beats her nearest. A meal was taken from her in the middle
      // of the way back to it, at 17 meters, because she had once been at 14. (Twice, for a meal: whoever goes round and round it is shown another one.) And the
      // time only runs while she swims: whoever takes her hands off the keys to look around finds the same thing shown when she goes on)
      if (q.bearing !== undefined) q.still = 0;
      else if (q.d < q.best - T.step) { q.best = q.d; q.still = 0; if (q.off) { q.off = false; q.again++; } }
      else { const lost = q.meal ? T.astray : T.lost; if (q.d > q.best + lost && (!q.meal || (q.d > T.near && q.again < 2))) { q.best = q.d - lost; q.off = true; } if (P.control && P.pushing) q.still += q.meal && q.d < T.near ? dt / 2 : dt; } // (close by she may be going round it: that is not turning away from it)
      if (q.there !== undefined && (typeof q.there === 'function' ? q.there(q.d) : q.d < q.there)) { q.state = 'here'; q.hereT = T.stay; q.waitT = 0; if (q.pair) this.been(q.id); if (q.onThere) q.onThere(); }
      else if (q.still > q.patience) this.finish(q, 'left');
    } else if (q && q.state === 'here') {
      // (the first one there waits a little for the other, if she is on her way and near. Never for somebody who has been there and gone on)
      const m = q.pair && !this.mateBeen(q.id) ? this.mate : null, far = m ? Math.hypot(m.pos.x - this.at.x, m.pos.z - this.at.z) : 0;
      this.waits = m && far > 16 && far < T.near2 && q.waitT < T.wait ? m.name || 'her' : ''; if (this.waits) { q.waitT += dt; q.hereT = Math.max(q.hereT, 0.4); }
      if ((q.hereT -= dt) <= 0) this.finish(q, 'there');
    }
    const n = this.next(T);
    if (n && (!this.now || (n.rank >= 3 && this.now.rank < 3) || (n.rank >= 1 && this.now.rank < 1) || (this.now.yields === n.id && this.now.shownT > T.stand))) {
      if (this.now && this.now.state === 'lead') this.now.state = 'wait';
      n.state = 'lead'; n.best = 1e9; n.still = n.shownT = 0; this.now = n; if (n.onLead && !n.led) n.onLead(); n.led = true;
      if (n.pair && this.game.net.active && !this.called(n.id)) this.game.net.setShared({ way: { k: n.id, s: this.game.coop.ss ?? null, x: n.x ?? 0 } });
    }
  }

  // whose turn it would be
  next(T) {
    let best = null, meal = false; for (const q of this.list.values()) if (q.rank >= 1 && q.rank < 1.5 && (q.state === 'wait' || q.state === 'lead')) meal = true;
    for (const q of this.list.values()) {
      if (q.state !== 'wait' || (best && best.rank >= q.rank)) continue;
      if (this.place(q) && !q.own) {
        if (this.hushT > 0 || this.netT > (meal ? 0 : T.net - T.breathe)) continue; // (with nothing to eat about, only a moment to breathe after the net)
        if (meal && q.after !== this.lastPlace && this.clock - this.placeAt < T.gap) continue;
      }
      best = q;
    }
    return best;
  }

  // ---------------------------------------------------------------- what is seen
  words(q, P) {
    if (q.words) return q.words;
    if (q.state === 'here') return this.waits ? `Waiting for ${this.waits}` : `${q.label}${DOT}here`;
    if (q.meal) {
      if (q.d < P.size * 0.75) return `${q.label}${DOT}here`;
      if (q.d < TUNE.way.near) return `${q.label}${DOT}${Math.max(1, meters(q.d))} m${this.lift ? DOT + (this.lift > 0 ? 'above' : 'below') : ''}`;
    }
    if (q.path) return `${q.label}${DOT}${meters(q.d)} m${q.under ? DOT + 'below' : ''}`;
    // (one way of counting: the whole way there, down as well as along. Counted along and then, right over it, down, the number grew while she came nearer)
    return `${q.label}${DOT}${meters(q.d)} m${Math.abs(q.dy) > 3 + P.size && Math.abs(q.dy) > q.flat * 1.3 ? DOT + (q.dy < 0 ? 'below' : 'above') : ''}`;
  }

  draw(dt, q, P, T) {
    const id = q ? `${q.id}|${q.key ?? ''}|${q.label}` : '', E = this.on;
    // the words: out, changed, in again
    const fade = E.meal && q && q.meal ? T.mealFade : T.fade;
    if (id !== E.id) {
      E.k = Math.max(0, E.k - dt / fade);
      if (E.k === 0) { const first = !E.id; E.id = id; E.meal = !!(q && q.meal); if (q) { if (first) { E.b = this.want; E.pale = 0; } if (q.rank >= 2 && q.rank < 3) this.game.audio.note(2, T.note); } }
    } else if (q) E.k = Math.min(1, E.k + dt / fade);
    if (!E.id) { if (E.shown !== false) { E.shown = false; this.box.classList.add('hidden'); } this.setLift(0, false); return; }
    // the needle comes round to it, never faster than one can follow. (Her own turning shows at once: only the direction in the world is eased)
    let off = 0;
    if (q && this.want !== null) { off = wrapAngle(this.want - E.b); const most = (T.most / 57.3) * dt; E.b = wrapAngle(E.b + clamp(off * (1 - Math.exp(-T.ease * dt)), -most, most)); }
    const pale = !q ? 0 : Math.abs(off) > 0.5 ? PALE : 1; E.pale += (pale - E.pale) * Math.min(1, dt * 9);
    if (q && id === E.id) {
      // above or below: at once a word and an arrow, and let go of a little later
      const reach = P.size * 0.6 + 0.4, d = q.up ? 9 : q.dy, near = (q.meal && q.d < T.near) || q.under || (!q.path && Math.abs(d) > 3 + P.size && Math.abs(d) > q.flat * 1.3);
      this.lift = q.up || (near && Math.abs(d) > reach * (this.lift && Math.sign(d) === this.lift ? 0.7 : 1)) ? Math.sign(d) : 0;
      const w = this.words(q, P); if (w !== E.w) { E.w = w; this.label.textContent = w; }
      this.setLift(q.state === 'here' ? 0 : this.lift, Math.abs(d) > T.big && !q.up);
    }
    if (!E.shown) { E.shown = true; this.box.classList.remove('hidden'); }
    const a = -wrapAngle(E.b - P.yaw), put = (el, k, v) => { if (el[k] !== v) { el[k] = v; el.style[k === '_t' ? 'transform' : 'opacity'] = v; } };
    put(this.needle, '_t', `rotate(${a.toFixed(3)}rad)`); put(this.needle, '_o', E.pale.toFixed(2)); put(this.label, '_o', E.k.toFixed(2)); this.angle = a;
  }
  setLift(s, big) { const c = s ? `way-lift on${s < 0 ? ' down' : ''}${big ? ' big' : ''}` : 'way-lift'; if (this.liftEl.className !== c) this.liftEl.className = c; }

  // nothing shown and nothing in between: the next thing begins afresh
  blank() {
    this.now = null; this.want = null; this.on = { id: '', k: 0, b: 0, pale: 0, w: '', shown: null, meal: false }; this.waits = '';
    for (const q of this.list.values()) if (q.state === 'lead' || q.state === 'here') q.state = 'wait';
    this.needle._t = this.needle._o = this.label._o = undefined; this.needle.style.opacity = this.label.style.opacity = ''; this.setLift(0, false);
  }
}
