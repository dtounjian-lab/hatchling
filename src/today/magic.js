// Four things that happen out here hardly ever, and that nobody is told about: water that glows and can be written in, a night of
// falling stars with one that comes down into the sea, a manta twice as wide as the one she knows, and a white whale.
//
//   T.magic = new Magic(game)            once, with the sea's models: every shape and picture there will be, made hidden and in the dark
//   T.magic.enter({ night, ms, day })    an outing begins: is it to be one of them, and when
//   T.magic.update(dt)                   every frame of the outing while no game is on
//   T.magic.quietly(v)                   a game begins or ends
//   T.magic.leave()                      the outing is over
//
// Never announced: no word, no name, no sound of victory. The goal line and the list step aside while one is there, and afterwards the
// field guide has a page more (magic-book.js).
//
// In a room one window decides (the host's, if she is out there) and says so in one small record that the room keeps:
//   mg: { v, d, n, id, t0, x, z, a, s, r }   which outing, its date, night, what ('' = nothing), when it begins by the room's clock (0: not
//                                            yet), where, which way, a number for everything that is chance in it, and when a ride began
// Everything that moves is worked out from that record and the clock, so both see the same, and one of them can go home in the middle.
import { hash } from './day.js';
import { mulberry32, wrapAngle } from '../core/util.js';
import { Glow } from './magic-glow.js';
import { Manta } from './magic-manta.js';
import { Stars } from './magic-stars.js';
import { Whale } from './magic-whale.js';
import { Book } from './magic-book.js';

// ---------------------------------------------------------------- the numbers
export const ODDS = {
  glow: 1 / 8, //         of all Florida nights: the water glows
  stars: 1 / 15, //       of all Florida nights: falling stars (and always on the nights below)
  manta: 1 / 20, //       of all visits by day
  whale: 1 / 50, //       of all visits by day
  whaleBy: 80, //         by this visit she has met the whale, whatever the dice said
  dry: 12, //             after so many visits with nothing at all the odds are doubled
  from: 60, to: 180, //   seconds into the visit: somewhere in here it begins
  test: 8, //             and with ?magic=... after so many
  counts: 60, //          a visit shorter than this many seconds is no visit
};
const SHOWERS = [['08-11', '08-13'], ['12-13', '12-15']]; // the Perseids and the Geminids
const KEY = 'hatchling-magic', TEST = new URLSearchParams(location.search).get('magic');
const NIGHT = ['stars', 'glow'], DAY = ['whale', 'manta'];

// the date of the evening a night belongs to: at two in the morning it is still the night of the day before
const eve = (ms) => { const p = {}; for (const { type, value } of new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(ms - 12 * 3600e3)) p[type] = value; return `${p.year}-${p.month}-${p.day}`; };

export class Magic {
  constructor(game) {
    this.game = game;
    this.in = false; this.off = false; this.on = null; this.rec = null; this.T = 0; this.t = 0;
    try { this.notes = { all: 0, dry: 0, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { this.notes = { all: 0, dry: 0 }; }
    // each of them: start(rec) in the instant it begins, update(dt, T) with the seconds since, stop(). over(T): it has gone
    this.acts = {}; this.book = new Book(game);
    const make = (id, f) => { try { this.acts[id] = f(); } catch (e) { console.warn(`magic: ${id} could not be made`, e); } };
    make('glow', () => new GlowNight(this)); make('manta', () => new Manta(this)); make('stars', () => new Stars(this)); make('whale', () => new Whale(this));
    const css = document.createElement('style');
    css.textContent = '#hudObjective, .today-list, #hudCompass, #tips { transition: opacity 1.6s ease } body.wonder .today-tag.name, body.wonder #hudObjective, body.wonder .today-list, body.wonder #hudCompass, body.wonder #tips { opacity: 0 !important }';
    document.head.appendChild(css);
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.notes)); } catch (e) { /* private window: this visit only */ } }
  get N() { return this.game.net; }
  get inRoom() { return this.game.today.inRoom; }
  // whose dice count: hers alone, or with both out here the host's
  get leads() { return !this.inRoom || !this.game.today.partnerIn || !this.N.active || this.N.isHost; }
  now() { return this.N.active ? this.N.now() : this.clock * 1000; }

  // ---------------------------------------------------------------- what this visit is to be
  roll(night, ms) {
    if (TEST && (NIGHT.includes(TEST) ? night : DAY.includes(TEST) && !night)) return TEST;
    const n = this.notes, k = n.dry >= ODDS.dry ? 2 : 1;
    if (!night) {
      if (!n.whale && n.all >= ODDS.whaleBy - 1) return 'whale';
      const r = Math.random(); return r < ODDS.whale * k ? 'whale' : r < (ODDS.whale + ODDS.manta) * k ? 'manta' : '';
    }
    // a night is the same for everybody who swims in it, however often they go in
    const d = eve(ms), md = d.slice(5), dice = mulberry32(hash(+d.replace(/-/g, '') * 7 + 3)), r = dice(), q = dice();
    // (through a closed sky no star is seen: then the night has nothing, or the water glows)
    const w = this.game.today.florida.w, open = !w || (w.code < 45 && w.cloud < 80);
    if (open && SHOWERS.some(([a, b]) => md >= a && md <= b)) return 'stars';
    return open && r < ODDS.stars * k ? 'stars' : q < ODDS.glow * k ? 'glow' : '';
  }
  enter({ night, ms, day }) {
    this.stop(); this.in = true; this.off = false; this.night = !!night; this.ms = ms; this.day = day; this.t = 0; this.clock = 0; this.rec = null; this.counted = false; this.told = false;
    this.at = TEST ? ODDS.test : ODDS.from + (ODDS.to - ODDS.from) * Math.random();
    const T = this.game.today, s = this.inRoom && T.partnerIn ? this.N.shared.mg : null;
    if (this.fits(s)) this.rec = { ...s };
  }
  fits(s) { return !!s && s.d === this.day && !!s.n === this.night; }
  // the window that leads says what it is to be; the other waits for its word
  decide() {
    if (!this.leads) { const s = this.N.shared.mg; if (this.fits(s) && !this.old(s)) this.rec = { ...s }; else if (this.t < 25) return; }
    if (!this.rec) { this.rec = { v: (Math.random() * 1e6) | 0, d: this.day, n: this.night ? 1 : 0, id: this.roll(this.night, this.night ? this.game.today.florida.now() : this.ms), t0: 0 }; this.say(); }
  }
  old(s) { return s === this.seen; }
  // something about it has changed here (a ride began): the first word counts
  tell(o) { Object.assign(this.rec, o); this.say(); }
  say() { if (this.N.active) this.N.setShared({ mg: { ...this.rec } }); }

  // Both may have said something at once. A ride begins with the earlier word, the star is his who was there first, and where a thing
  // is to happen is the host's to say
  join(s) {
    const A = this.rec, was = { ...A }; Object.assign(A, s);
    if (was.id === 'manta' && was.r && s.r) A.r = Math.min(was.r, s.r);
    if (was.k && s.k && (was.kt < s.kt || (was.kt === s.kt && was.k < s.k))) { A.k = was.k; A.kt = was.kt; }
    for (const o of [['b', 'sx', 'sz', 'sa'], ['r', 'x', 'z', 'y', 'a']]) if (o[0] === 'b' || was.id === 'whale') if (was[o[0]] && (!s[o[0]] || this.N.isHost)) for (const k of o) A[k] = was[k];
    if (was.r && !s.r) A.r = was.r; if (was.k && !s.k) { A.k = was.k; A.kt = was.kt; }
  }

  // nothing else has her attention: no game, no words, nobody's card
  quiet() {
    const G = this.game, L = G.play, P = G.player, has = (id) => { const e = document.getElementById(id); return !!e && e.classList.contains('show'); };
    if (this.off || G.paused || G.frozen || G.state !== 'play' || P.mode !== 'swim' || !P.control || G.ui.fadeValue > 0.02) return false;
    if (L && (L.on || L.picking || L.near || L.cardUp)) return false;
    if ((G.photo && G.photo.on) || (G.album && G.album.isOpen) || G.today.endOpen || (G.hunt && G.hunt.inside)) return false;
    if (has('card') || has('line') || has('zoneBanner') || has('hudPrompt') || document.querySelector('#toasts .toast')) return false;
    return true;
  }
  // (from the air the sea is a mirror, and whatever passes below is never seen: the two that come by day come to somebody who is down there)
  under() { return this.game.camera.position.y < -1.5 && this.game.player.pos.y < -2.5; }
  begin() {
    const R = this.rec, P = this.game.player, act = this.acts[R.id];
    // (where she looks, or if she swims, where she swims)
    const v = Math.hypot(P.vel.x, P.vel.z), a = v > 2 ? Math.atan2(P.vel.x, P.vel.z) : P.aimYaw;
    Object.assign(R, { t0: Math.round(this.now() + (this.inRoom ? 900 : 0)) || 1, x: +P.pos.x.toFixed(1), z: +P.pos.z.toFixed(1), a: +wrapAngle(a).toFixed(3), s: (Math.random() * 2 ** 31) | 0 });
    if (act.place && !act.place(R)) { R.t0 = 0; this.at = this.t + 2; return; } // (not here: a little later, somewhere else)
    this.say();
  }

  // ---------------------------------------------------------------- every frame of the outing
  update(dt) {
    if (!this.in) return;
    this.t += dt; this.clock += dt;
    if (!this.counted && this.t > ODDS.counts) { this.counted = true; this.notes.all++; this.notes.dry++; this.save(); }
    if (!this.rec && this.t > 3) this.decide();
    const R = this.rec; if (!R || !R.id) return;
    const act = this.acts[R.id]; if (!act) return;
    if (!R.t0) { if (this.leads && this.t > this.at && !act.wait) { if (this.quiet() && (this.night || this.under())) this.begin(); else this.at = Math.max(this.at, this.t + 0.5); } return; }
    // it has a beginning: from here on only the clock counts. (the room's, as long as there is one; her own runs along beside it)
    if (!this.on) {
      const T = (this.now() - R.t0) / 1000; if (T < 0 || this.done === R.v) return;
      if (act.over(T, R)) { this.done = R.v; return; }
      this.on = act; this.T = T; act.start(R, T); this.aside(act.aside !== false);
    }
    this.T += dt;
    if (this.N.active) { const d = (this.N.now() - R.t0) / 1000 - this.T; this.T += Math.abs(d) > 1.5 ? d : d * Math.min(1, dt * 2); }
    if (act.over(this.T, R)) { this.done = R.v; this.stop(); return; }
    act.update(dt, this.T, R);
    if (this.print) this.shoot();
  }
  // (the goal line, the list and the compass are not taken away, only not seen for a while)
  aside(v) { document.body.classList.toggle('wonder', v); }
  stop() { if (this.on) { this.on.stop(); this.on = null; } this.aside(false); this.print = null; }
  quietly(v) { this.off = v; if (v) { const R = this.rec; if (this.on) this.on.stop(); this.on = null; this.aside(false); if (R && !R.t0) this.at = Math.max(this.at, this.t + 20); } }
  leave() { this.stop(); this.in = false; this.seen = this.N.shared && this.N.shared.mg; this.rec = null; }
  // the other window said something new about it
  onShared(patch) {
    const s = patch.mg; if (!s || !this.in || !this.fits(s)) return;
    if (this.rec && this.rec.v === s.v) { this.join(s); } else if (!this.leads || !this.rec) { if (this.on) this.stop(); this.rec = { ...s }; }
  }

  // ---------------------------------------------------------------- she has met it
  // The best second: the book has it from now on, and a print is taken by itself. (The canvas can only be read right after it was drawn:
  // when this frame's work is done, and before the browser shows it)
  met(id) {
    if (this.told) return; this.told = true;
    this.notes.dry = 0; this.notes[id] = (this.notes[id] || 0) + 1; this.save(); this.print = id;
    const G = this.game, o = G.today.partnerIn && G.coop && G.coop.partner, me = (G.turtleName || '').trim(); this.book.met(id, { t: Date.now(), s: G.today.florida.stamp(), by: [me, o ? (o.name || '').trim() : ''].filter(Boolean).slice(0, 2) });
  }
  // she was first at the fallen star, and it is hers. (It goes into the chest: src/play/treasures.js)
  keepStar(rec) { this.notes.star = (this.notes.star || 0) + 1; this.save(); const F = this.game.treasures; try { if (F && F.def('star')) F.give('star', { once: `star${rec.v}`, quiet: true }); } catch (e) { /* no such thing */ } }
  shoot() {
    const G = this.game, id = this.print; this.print = null;
    Promise.resolve().then(() => { const c = G.renderer.domElement; if (!this.book.print(id, c) && (this.tries = (this.tries || 0) + 1) < 60) { this.print = id; return; } this.tries = 0; if (G.album && G.album.scrap) return G.album.scrap.keep(c, G.today.florida.stamp()); }).catch(() => {});
  }
}

// ---------------------------------------------------------------- the four
class GlowNight {
  constructor(M) { this.M = M; this.glow = new Glow(M.game); }
  over() { return false; } // (it lasts as long as she swims)
  start(R, T) { this.glow.start(T > 14); this.askT = 0; this.back = false; }
  stop() { this.glow.stop(); }
  update(dt, T) {
    this.glow.update(dt);
    if (T > 100 && !this.back) { this.back = true; this.M.aside(false); } // (it stays all night, and the day's list may come back)
    if (this.M.told || T < 26 || (this.askT -= dt) > 0) return;
    this.askT = 0.4; const n = this.glow.inView(); if (n > (T < 60 ? 90 : T < 120 ? 36 : 12)) this.M.met('glow');
  }
}
