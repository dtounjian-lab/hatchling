// Fully grown is a state, not a jump. From that moment five of her kind come up from behind, pass her and swim ahead of her to where the
// others gather. She follows when she is ready: until she is there nothing changes, wherever she is and whatever she is looking at. Only
// there do the years go by (flow/passage.js). For two, both have to be there, or the first one says she will not wait.
import { TUNE } from '../tuning.js';
import { School, Group } from '../creatures/school.js';
import { clamp, dampAngle } from '../core/util.js';

export const MEET = { x: -90, y: -14, z: -930 };
// (what she may be in the middle of, as it is said of her in the other window)
const BUSY = ['', 'on her way into the deep', 'down in the deep', 'at the old ship', 'caught in a net', 'following the glow'];
const toMeet = (p) => Math.hypot(p.x - MEET.x, p.z - MEET.z);
// what every meal, and every piece of plastic, has done for her clutch so far
export const eggsSoFar = (s) => Math.round(100 + clamp(((s.eaten || 0) - 22) * 0.6, -6, 9) - Math.min(12, 3 * Math.max(0, (s.plastic || 0) - 2)));

export class Meeting {
  constructor(chapter) { this.chapter = chapter; this.game = chapter.game; this.on = false; this.school = null; this.g = new Group('file', 0, -10, 0); this.gone = false; this.wait = ''; }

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
    if (!there) { this.wait = ''; return; }
    const busy = this.mateBusy; this.wait = busy ? `${this.mate.name} is ${busy}. The gathering waits for you both` : '';
    if (busy) return;
    if (!G.passage.gate('meet', (Q) => G.passage.mateCh === 3 && toMeet(Q.pos) < T.here + 25 && Q.pos.y > -60, 'still on her way')) { this.wait = 'The gathering waits for you both'; return; }
    this.gone = true; this.wait = ''; G.goto(4);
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

  // where the others are, for the compass, and the line that goes with it
  offer() { this.game.parts.way.offer('meet', { pos: MEET, label: 'The gathering', rank: 2, patience: 1e9 }); }
  get line() { return this.wait || (this.mate && toMeet(this.game.player.pos) < TUNE.meet.here ? '' : 'Turtles are gathering. Follow them when you are ready'); }

  exit() { if (this.school) { this.school.clear(); this.school = null; } this.on = false; }
}
