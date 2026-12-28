// Fully grown is a state, not a jump. From that moment five of her kind come up from behind, pass her and swim ahead of her to where the
// others gather. She follows when she is ready: until she is there nothing changes, wherever she is and whatever she is looking at. Only
// there do the years go by (flow/passage.js). For two, both have to be there. The first one may go on alone, by a key and never by a clock:
// then the other one stays where she is, and comes after them when she has done what she is doing.
import { TUNE } from '../tuning.js';
import { School, Group } from '../creatures/school.js';
import { eggsOf } from '../play/clutch.js';
import { clamp, dampAngle } from '../core/util.js';

export const MEET = { x: -90, y: -14, z: -930 };
// (what she may be in the middle of, as it is said of her in the other window)
const BUSY = ['', 'on her way into the deep', 'down in the deep', 'at the old ship', 'caught in a net', 'following the glow'];
const toMeet = (p) => Math.hypot(p.x - MEET.x, p.z - MEET.z);
// what every meal, and every piece of plastic, has done for her clutch so far (what the other one brought her counts half, as at the nest)
export const eggsSoFar = (s) => eggsOf({ meals: (s.eaten || 0) + 0.5 * (s.fed || 0), plastic: s.plastic });

export class Meeting {
  constructor(chapter) { this.chapter = chapter; this.game = chapter.game; this.on = false; this.school = null; this.g = new Group('file', 0, -10, 0); this.gone = false; this.wait = ''; this.stayT = 0; }

  get mate() { return this.game.passage.mate; }
  // is the other one in the middle of something nobody should fetch her out of? (she says so herself: what: see BUSY)
  get mateBusy() { return this.mate && this.game.passage.mateCh === 3 ? BUSY[this.mateAt || 0] || '' : ''; }
  // what this one is in the middle of, for the other window: when it changes, and now and then for somebody who has just come
  tell(what, dt) { if (!this.mate) { this.told = 0; return; } this.tellT = (this.tellT || 0) - dt; if (what === (this.told || 0) && (!what || this.tellT > 0)) return; this.told = what; this.tellT = 5; this.chapter.say('busy', { b: what }); }

  // she is fully grown (this one is, or the other one: the five come for both)
  begin() {
    if (this.on) return; const P = this.game.player;
    this.chapter.say('five', { x: Math.round(P.pos.x), y: Math.round(P.pos.y), z: Math.round(P.pos.z), w: +P.yaw.toFixed(2) });
  }
  hear(d) {
    if (this.on || !Number.isFinite(d.x + d.y + d.z + d.w)) return; const T = TUNE.meet, G = this.game, g = this.g;
    this.on = true; g.kind = 'file'; g.yaw = d.w; g.x = d.x - Math.sin(d.w) * T.from + Math.cos(d.w) * 5; g.z = d.z - Math.cos(d.w) * T.from - Math.sin(d.w) * 5; g.y = clamp(d.y + 2, -40, -5);
    this.make(); if (!d.late) { G.audio.chirp(); G.later(0.5, () => G.audio.chirp()); }
  }
  make() { if (!this.school) this.school = new School(this.game, 5, (this.game.skySeed ?? this.game.worldSeed) + 5, [this.g]).spawn(); }

  // free: she has her head free, and nothing else leads her
  update(dt, free = true) {
    if (!this.on) return; const G = this.game, P = G.player, g = this.g, T = TUNE.meet, lead = G.world.leads;
    this.make();
    if (lead) this.drive(dt); else if (!this.heard) return;
    this.school.update(dt);
    if (!this.chapter.grown || this.gone) return;
    // ---- she is there
    const there = free && toMeet(P.pos) < T.here && P.pos.y > -60 && P.mode !== 'locked' && !P.entangled && !G.passage.on;
    if (!there) { this.hereT = 0; if (this.wait) { this.wait = ''; G.passage.unGate('meet'); } return; }
    const busy = this.mateBusy, Q = this.mate, near = !!Q && G.passage.mateCh === 3 && !busy && toMeet(Q.pos) < T.here + 25 && Q.pos.y > -60;
    if (!G.passage.gate('meet', () => near, busy || 'still on her way', true, 'join the gathering alone')) {
      // (it is said of her only once she stays: whoever just touched the edge of it and swam on was not waiting for anybody)
      const h = this.hereT || 0; this.hereT = h + dt; if (h < TUNE.meet.waits && this.hereT >= TUNE.meet.waits) this.chapter.say('waits'); this.wait = busy ? `${Q.name} is ${busy}. The gathering waits for you both` : 'The gathering waits for you both'; return;
    }
    // (by her own key, and the other one not here: she goes alone, and nobody is fetched off the reef or out of the deep)
    const alone = !!Q && G.passage.mateCh === 3 && !near; if (alone) this.chapter.say('went'); this.gone = true; this.wait = ''; G.goto(4, alone ? { alone: true } : {});
  }
  // what this one is told of it, wherever she is
  word(k) {
    const G = this.game, Q = this.mate; if (!Q) return;
    if (k === 'waits') { if (toMeet(G.player.pos) > TUNE.meet.here) G.ui.toast(`${Q.name} is waiting at the gathering`, 'good', true); }
    else if (this.chapter.stays()) G.ui.toast(`${Q.name} has gone on with the others. Take your time`, 'good', true);
  }
  // Whoever follows the five and stays with them, with the drop still on the compass, has given her answer: after a moment she is asked, and then
  // the drop lets her be. (Not while she is only passing on her way there: d, how far it still is. The deep stays open to her for years)
  stay(dt, d) {
    const P = this.game.player; if (!this.on || toMeet(P.pos) > TUNE.meet.here || P.pos.y < -60 || (this.stayD !== undefined && d < this.stayD - 8)) { this.stayT = 0; this.stayD = d; return false; }
    this.stayD = Math.min(this.stayD ?? d, d); this.stayT += dt; return this.stayT > TUNE.meet.stay;
  }
  // The five: ahead of whoever is nearer to them, never so far that she loses them, and round and round the place once they are there
  drive(dt) {
    const G = this.game, g = this.g, T = TUNE.meet, P = G.player, Q = this.mate; let who = P, d = Math.hypot(P.pos.x - g.x, P.pos.y - g.y, P.pos.z - g.z);
    if (Q && Q.visible && G.passage.mateCh === 3) { const e = Math.hypot(Q.pos.x - g.x, Q.pos.y - g.y, Q.pos.z - g.z); if (e < d) { d = e; who = Q; } }
    const far = toMeet(g), ahead = far < toMeet(who.pos), arrived = far < 9, sp = who.vel.length(), come = !this.passed && !arrived, waits = !come && ahead && d > T.wait;
    // (first they come up to her, close by, and she sees them pass)
    if (come && (d < 9 || (this.comeT = (this.comeT || 0) + dt) > 20)) this.passed = true;
    g.kind = arrived || waits ? 'mill' : 'file';
    const v = come ? Math.max(6.5, sp + 4) : arrived ? 0 : waits ? 0 : ahead ? clamp(Math.max(3.6, sp) + (T.five - d) * 0.5, 1.5, 11) : Math.max(7, sp + 4.5);
    const s = Math.sin(who.yaw), c = Math.cos(who.yaw), want = come ? Math.atan2(who.pos.x + c * 5.5 + s * 3 - g.x, who.pos.z - s * 5.5 + c * 3 - g.z) : Math.atan2(MEET.x - g.x, MEET.z - g.z); if (!arrived) g.yaw = dampAngle(g.yaw, want, come ? 2.2 : 0.9, dt);
    const k = 1 - Math.exp(-1.6 * dt); g.vx += (Math.sin(g.yaw) * v - g.vx) * k; g.vz += (Math.cos(g.yaw) * v - g.vz) * k;
    const y = far < 60 ? MEET.y : clamp(who.pos.y + 1.5, -40, -5); g.vy += (clamp((y - g.y) * 0.5, -3, 3) - g.vy) * k;
  }

  pack() { if (!this.on) return null; const a = [1]; this.g.pack(a); return a; }
  apply(a, age) { if (!a || !a[0] || a.length < 1 + Group.N) return; if (!this.on) { this.on = true; this.g.x = 1e5; this.g.apply(a, 1, age); this.make(); } this.heard = true; this.g.apply(a, 1, age); }

  // are the five near enough to be seen by her?
  get seen() { const g = this.g, p = this.game.player.pos; return this.on && Math.hypot(g.x - p.x, g.y - p.y, g.z - p.z) < 30; }
  // where the others are, for the compass, and the line that goes with it
  offer() { this.game.parts.way.offer('meet', { pos: MEET, label: 'The gathering', rank: 2, patience: 1e9 }); }
  get line() {
    if (this.wait) return this.wait; const Q = this.mate, ch = this.game.passage.mateCh; if (Q && ch === 3 && this.mateAt in { 1: 1, 2: 1, 5: 1 }) return `${Q.name} is ${BUSY[this.mateAt]}. The gathering waits for you both`; // (the two of them have different goals for a while)
    if (Q && toMeet(this.game.player.pos) < TUNE.meet.here) return '';
    return Q && (ch > 3 || (ch === 3 && toMeet(Q.pos) < TUNE.meet.here && Q.pos.y > -60)) ? `${Q.name} is with the others. Follow them when you are ready` : 'Turtles are gathering. Follow them when you are ready';
  }

  exit() { if (this.school) { this.school.clear(); this.school = null; } this.on = false; }
}
