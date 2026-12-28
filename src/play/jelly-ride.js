// Passing through jellyfish.
//   clear ones (moon, comb, salp)   give her a push. One after the other makes a chain: each link is faster, and the notes climb
//   orange ones (sea nettle) and the man o' war with its sail   sting: she is slower for a moment, and the chain is over. They flare and hum as she comes near
//   golden ones                     are food (food.js). A meal on the way keeps a chain alive
// Every window looks after its own turtle. The other one's passes come as an event and are drawn at the same place, by place and not by number:
// Low has a third of the animals. Not in the games: there both must have the same sea.
import * as THREE from 'three';
import { Part } from '../core/part.js';
import { TUNE } from '../tuning.js';
import { clamp, damp } from '../core/util.js';

const _d = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _p = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const LADDER = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83], hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const SAYS = { nettle: 'Orange jellyfish sting. Go round them', manowar: "A man o' war. Its long threads sting" };
const CLEAR = new THREE.Color('#a9f1ff'), WARM = new THREE.Color('#ffab5e');

export class JellyRide extends Part {
  static id = 'jelly';
  constructor(game) {
    super(game);
    game.toldJelly = true; // (what is said about jellyfish is said here)
    this.met = new Map(); this.best = 0; this.told = {}; this.tally(); this.blank();
  }
  // how many in a row, beside her: from the second one on, with a line under it that runs out. (Alone nobody ever said that there was a chain)
  tally() {
    const css = document.createElement('style');
    css.textContent = `.jride { position: absolute; left: 0; top: 0; opacity: 0; transition: opacity 0.25s; text-align: center; color: #d5fbff; text-shadow: 0 0 14px rgba(120,235,255,0.65), 0 1px 3px rgba(0,14,20,0.7); }
.jride.on { opacity: 1; } .jride b { display: block; min-width: 34px; font: 400 38px/1 var(--display); font-variant-numeric: tabular-nums; }
.jride i { display: block; height: 2px; margin: 4px auto 0; width: 30px; border-radius: 2px; background: currentColor; box-shadow: 0 0 8px currentColor; }
.jride.many { color: var(--moon); text-shadow: 0 0 16px rgba(255,214,120,0.7), 0 1px 3px rgba(0,14,20,0.7); }
.jride.pop b { animation: jride 0.42s cubic-bezier(0.2, 1.4, 0.4, 1); } @keyframes jride { 0% { transform: scale(1); } 30% { transform: scale(1.55); color: #fff; } 100% { transform: scale(1); } }`;
    document.head.append(css); const e = (this.el = document.createElement('div')); e.className = 'jride'; e.innerHTML = '<b></b><i></i>'; (document.getElementById('hud') || document.body).append(e);
    e.firstChild.addEventListener('animationend', () => e.classList.remove('pop')); this.at = { x: 0, y: 0, n: 0, on: false };
  }
  late(dt) {
    const G = this.game, P = G.player, A = this.at, E = this.el, on = this.on && this.c > 1 && this.left > 0;
    if (on && A.n !== this.c) { A.n = this.c; E.firstChild.textContent = this.c; E.classList.toggle('many', this.c >= 5); E.classList.remove('pop'); void E.offsetWidth; E.classList.add('pop'); }
    if (on !== A.on) { E.classList.toggle('on', on); if (!on) A.n = 0; }
    if (!on) { A.on = false; return; }
    // (at her shoulder, whatever the lens does)
    const c = G.camera, w = innerWidth, h = innerHeight; _p.copy(P.pos).project(c); const d = c.position.distanceTo(P.pos), r = ((P.size * 0.55) / Math.max(0.5, d)) * (h / 2 / Math.tan((c.fov * Math.PI) / 360)), first = G.rig.view === 'first' || _p.z > 1;
    const x = first ? w * 0.56 : clamp((_p.x * 0.5 + 0.5) * w + r + 12, 60, w - 90), y = first ? h * 0.42 : clamp((0.5 - _p.y * 0.5) * h - r * 0.55 - 40, 120, h - 160), k = A.on ? 1 - Math.exp(-dt * 9) : 1;
    A.on = true; A.x += (x - A.x) * k; A.y += (y - A.y) * k; E.style.transform = `translate(${A.x.toFixed(1)}px, ${A.y.toFixed(1)}px)`; E.lastChild.style.transform = `scaleX(${clamp(this.left / this.span, 0, 1).toFixed(2)})`;
  }
  // the time to the next one (a rip carries her from one string of them to the next: there it bridges the gap)
  get span() { return this.game.currents && this.game.currents.rip ? TUNE.jelly.chainRip : TUNE.jelly.chain; }
  blank() {
    this.c = 0; this.left = 0; this.up = 1; this.hold = 0; this.now = 1; this.stungT = 0; this.restT = 0; this.wide = 0; this.trail = 0; this.pair = false; this.last = -1; this.noteT = 0; this.humT = 0; this.ate = 0; this.warn = 0;
    if (this.at.on) { this.at.on = false; this.at.n = 0; this.el.classList.remove('on'); }
    this.met.clear(); const P = this.game.player; if (P) P.ride = 1;
  }
  // a garland in each of the three rips, so that the first chain comes by itself: the water carries her from one to the next
  async load() {
    const J = this.game.jellies, T = TUNE.jelly.garland, rips = this.game.currents.list.filter((c) => c.rip); if (!J || !J.ready || !rips.length) return;
    this.garland = J.addSwarm({ kind: 'moon', along: rips, count: rips.length * T.groups * T.each[J.low ? 0 : 1], groups: T.groups, gap: T.gap, scale: T.scale, speed: T.speed, far: 90, seed: (J.seed || 1) + 40 });
  }
  onChapter() { this.blank(); }
  onDeath() { this.blank(); }
  rest() { this.blank(); this.game.rig && (this.game.rig.wide = 0); }

  get on() { const G = this.game, P = G.player; return G.state === 'play' && P.mode === 'swim' && P.alive && !(G.play && G.play.on) && G.jellies && G.jellies.ready; }

  update(dt) {
    const G = this.game, P = G.player, T = TUNE.jelly;
    if (!this.on) { if (this.now !== 1 || this.c) this.blank(); if (this.wide > 0 && !(G.play && G.play.on)) { this.wide = 0; G.rig.wide = 0; } return; }
    this.left -= dt; this.restT -= dt; this.noteT -= dt; this.humT -= dt;
    if (this.c && this.left <= 0) this.over();
    // (what she eats on the way counts as going on)
    if (G.stats.eaten !== this.ate) { if (this.c && this.left > 0) this.left = this.span; this.ate = G.stats.eaten; }
    if (P.control && !P.entangled && !P.grabbed) this.look(P, T, dt);
    // her speed: held for a moment, then it falls. With a river and the other one's flippers never more than so much in all
    if (this.hold > 0) this.hold -= dt; else this.up += (1 - this.up) * (1 - Math.exp((-dt * 3) / T.fall));
    if (this.up < 1.004) this.up = 1;
    this.stungT = Math.max(0, this.stungT - dt);
    const others = (P.inCurrent ? 1.55 : 1) * (P.linkBoost || 1);
    P.ride = this.now = this.stungT > 0 ? T.sting.slow : Math.max(1, Math.min(this.up, T.most / others));
    const k = clamp((this.up - 1) / 0.4, 0, 1), wide = Math.min(T.lens[1], T.lens[0] * this.c) * k;
    this.wide = damp(this.wide, wide, wide > this.wide ? 5 : 1.6, dt); if (this.wide < 0.01) this.wide = 0; if (this.wide || G.rig.wide) G.rig.wide = this.wide;
    if (k > 0.12) this.light(P, dt, k);
    if (G.food.metJelly && !this.told.gold && !G.ui.hush && !G.ui.calm) { this.told.gold = true; G.ui.toast(P.species.id === 'leatherback' ? 'Golden jellyfish are her favorite meal' : 'Golden jellyfish are a small snack', 'gold'); }
  }

  // every animal she passes on the way of this frame
  look(P, T, dt) {
    const J = this.game.jellies, a = P.prevPos, b = P.pos, t = this.game.time, r0 = P.size * T.reach[0]; let near = 0, whose = '', rang = false;
    for (const s of J.swarms) {
      if (!s.fresh || !s.active) continue;
      const K = s.K, stings = !!K.sting, more = stings ? T.sting.warn : 0; if (b.distanceTo(s.center) > s.radius + 3 + more) continue;
      for (let i = 0; i < s.n; i++) {
        if (s.fade[i] < 0.3) continue;
        const o = i * 3, x = s.pos[o], w = s.scale[i] * K.size; let y = s.pos[o + 1]; const z = s.pos[o + 2];
        if (Math.abs(x - b.x) > 9 || Math.abs(z - b.z) > 9) continue;
        if (stings) y = clamp(b.y, y - s.scale[i] * K.hang, y); // (its threads hang down, and they are what stings)
        const d = seg(a, b, x, y, z), id = s.index * 1024 + i;
        if (stings) {
          if (d < more) { if (1 - d / more > near) { near = 1 - d / more; whose = s.kind; } s.flash[i] = Math.max(s.flash[i], (1 - d / more) * (0.55 + 0.45 * Math.sin(t * 7))); }
          if (d < r0 * 0.8 + w * 0.4 && this.restT <= 0) this.sting(P, s, i, id);
          continue;
        }
        if (d > r0 + Math.min(T.reach[1], 0.3 + w * 0.5)) continue;
        if (s.note[i] >= 0 && id !== this.last && this.noteT <= 0) { this.last = id; this.noteT = 0.16; rang = true; this.ring(s.note[i], id); }
        const was = this.met.get(id); if (was !== undefined && t - was < T.again && t >= was) continue;
        this.met.set(id, t); this.pass(P, s, i, id, T, rang);
        if (this.met.size > 60) for (const [k, v] of this.met) if (t - v > T.again || t < v) this.met.delete(k);
      }
    }
    this.warn = damp(this.warn, near, 6, dt);
    if (near > 0.15) {
      const A = this.game.audio, thick = P.species.id === 'leatherback';
      if (!thick && this.humT <= 0 && A.ready) { this.humT = 0.55; A.tone(A.now, 'triangle', 118, 104, 0.6, 0.075 * near); }
      const tell = thick ? 'thick' : whose; if (!this.told[tell] && near > 0.3) { this.told[tell] = true; this.game.ui.toast(thick ? 'Her skin is too thick for a sting' : SAYS[whose], 'meh'); } // (each kind by what it looks like)
    }
  }
  // (the jellyfish of the trench are the instrument of the hunt and of the tune of the day)
  ring(n, id) {
    const G = this.game; G.audio.note && G.audio.note(n, 0.13); G.stats.notes = (G.stats.notes || 0) + 1;
    if (G.today) G.today.onNote(n, id);
  }

  // through a clear one
  pass(P, s, i, id, T, rang) {
    const G = this.game, o = i * 3; this.c = this.left > 0 ? this.c + 1 : 1; this.left = this.span;
    this.up = T.up[Math.min(this.c, T.up.length) - 1]; this.hold = T.hold;
    // (a push there and then, along her nose: less the faster she is already)
    const base = P.maxSpeed / (P.ride || 1), f = P.forward(_d), on = P.vel.dot(f), give = Math.min(base * T.push, Math.max(0, base * T.most - on)); P.vel.addScaledVector(f, give);
    P.stretchT = Math.max(P.stretchT || 0, 0.25);
    if (this.c % T.dash === 0) P.dashCD = 0;
    _p.set(s.pos[o], s.pos[o + 1], s.pos[o + 2]); G.jellies.touch(id); this.wreath(_p, f, Math.max(s.scale[i] * s.K.size * 0.6, P.size * 0.42), P.vel, 1); this.burst(P, f, this.c);
    this.sound(this.c, 1, rang);
    if (this.c === 1 && !this.told.push && !G.ui.calm) { this.told.push = true; G.ui.toast('Clear jellyfish give her a push. Chain them', 'good'); }
    if (G.net.active) G.net.event('jnote', { id, n: s.note[i], k: s.kind, c: this.c, p: [_p.x, _p.y, _p.z].map((v) => Math.round(v * 10) / 10) });
  }
  // the chain is over: what it came to
  over() {
    const G = this.game, n = this.c, two = this.pair; this.c = 0; this.pair = false;
    if (n >= 3 && n > this.best && !G.ui.calm) { const first = !this.best; this.best = G.stats.jride = n; G.ui.toast(two ? `A ride for two  ·  ${n} in a row` : first ? `Jellyfish ride  ·  ${n} in a row` : `Her longest ride yet  ·  ${n}`, 'gold'); }
  }

  sting(P, s, i, id) {
    const G = this.game, T = TUNE.jelly.sting, A = G.audio; this.restT = T.rest; s.flash[i] = 1;
    if (P.species.id === 'leatherback') return; // (they eat them, threads and all)
    this.c = 0; this.left = 0; this.pair = false; this.up = 1; this.hold = 0; this.stungT = T.for;
    if (P.invuln <= 0 && P.health > T.least) P.health = Math.max(T.least, P.health - T.hurt); // (a sting never is what kills her)
    P.vel.multiplyScalar(0.55); P.roll += 0.3 * (Math.random() < 0.5 ? -1 : 1);
    if (A.ready) { A.tone(A.now, 'triangle', 720, 250, 0.2, 0.17); A.noiseHit(A.now, 0.16, 'bandpass', 2600, 1200, 0.12, 1.2); }
    if (!G.rig.override) G.rig.shake(0.03 * P.size);
    for (let k = 0; k < 12; k++) G.particles.glow.spawn(P.pos.x + (Math.random() - 0.5) * P.size, P.pos.y + (Math.random() - 0.5) * P.size * 0.5, P.pos.z + (Math.random() - 0.5) * P.size, (Math.random() - 0.5) * 1.4, Math.random() * 0.8, (Math.random() - 0.5) * 1.4, 0.8, 0.05 + P.size * 0.02, WARM);
    if (G.net.active) G.net.event('jnote', { id, n: -1, k: s.kind, c: 0, p: [s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]].map((v) => Math.round(v * 10) / 10) });
  }

  // a ring of small bubbles off the rim of the bell, square to her way: she has gone through it
  wreath(at, f, r, vel, k) {
    const B = this.game.particles.bubbles, n = 18; _u.crossVectors(f, UP); if (_u.lengthSq() < 0.01) _u.set(1, 0, 0); _u.normalize(); _w.crossVectors(_u, f).normalize(); const drift = vel ? Math.min(3, vel.length()) * 0.22 : 0;
    for (let j = 0; j < n; j++) {
      const a = (j / n) * 6.2832 + Math.random() * 0.25, c = Math.cos(a), s = Math.sin(a), x = _u.x * c + _w.x * s, y = _u.y * c + _w.y * s, z = _u.z * c + _w.z * s, v = (0.9 + r * 0.9) * (0.85 + Math.random() * 0.3);
      B.spawn(at.x + x * r, Math.min(-0.05, at.y + y * r), at.z + z * r, x * v + f.x * drift, y * v + f.y * drift, z * v + f.z * drift, k, (0.05 + r * 0.1) * (0.7 + Math.random() * 0.6));
    }
  }
  // what it does to her: the edge of her shell lights up, brighter with each link, and the water she leaves behind goes past the lens in bubbles
  burst(P, f, c) {
    const G = this.game.particles, S = P.size, v = P.vel, n = Math.min(20, 8 + 2 * c), k = Math.min(1, 0.55 + c * 0.09); _u.crossVectors(f, UP); if (_u.lengthSq() < 0.01) _u.set(1, 0, 0); _u.normalize(); _w.crossVectors(_u, f).normalize();
    for (let j = 0; j < n; j++) {
      const a = (j / n) * 6.2832 + Math.random() * 0.3, x = Math.cos(a), y = Math.sin(a), r = S * 0.34, q = Math.random();
      G.glow.spawn(P.pos.x + (_u.x * x + f.x * y * 1.15) * r, P.pos.y + (_u.y * x + f.y * y * 1.15) * r + S * 0.03, P.pos.z + (_u.z * x + f.z * y * 1.15) * r, v.x * 0.8 + _u.x * x * S * 0.5, v.y * 0.8 + S * 0.15, v.z * 0.8 + _u.z * x * S * 0.5, 0.45 + 0.25 * k, (0.05 + S * 0.06) * k, CLEAR);
      const b = S * (0.45 + 0.4 * q), at = S * (Math.random() - 0.2); G.bubbles.spawn(P.pos.x + (_u.x * x + _w.x * y) * b + f.x * at, Math.min(-0.05, P.pos.y + (_u.y * x + _w.y * y) * b + f.y * at), P.pos.z + (_u.z * x + _w.z * y) * b + f.z * at, v.x * 0.12, v.y * 0.12 + 0.2, v.z * 0.12, 0.9 + 0.5 * q, (0.03 + S * 0.05) * (0.6 + 0.9 * Math.random()));
    }
  }
  // light runs off both her flippers while the push lasts
  light(P, dt, k) {
    this.trail += dt * 35 * k; const f = P.forward(_d); _u.crossVectors(f, UP).normalize(); const g = this.game.particles.glow, S = P.size;
    while (this.trail > 1) { this.trail--; const s = Math.random() < 0.5 ? -1 : 1, e = 0.3 + Math.random() * 0.25; g.spawn(P.pos.x + _u.x * s * S * e - f.x * S * 0.1, P.pos.y - S * 0.03 + (Math.random() - 0.5) * S * 0.12, P.pos.z + _u.z * s * S * e - f.z * S * 0.1, -f.x * 0.4 + (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25, -f.z * 0.4 + (Math.random() - 0.5) * 0.25, 0.75 + Math.random() * 0.4, (0.035 + S * 0.028) * (0.7 + 0.5 * k), CLEAR); }
  }
  sound(c, k, rang) {
    const A = this.game.audio; if (!A.ready) return; const t = A.now, m = LADDER[Math.min(c, LADDER.length) - 1];
    A.tone(t, 'sine', 290 + c * 12, 520 + c * 20, 0.12, 0.13 * k);
    if (!rang) { A.pluck(t + 0.02, hz(m), 0.075 * k); A.pluck(t + 0.024, hz(m) * 2, 0.03 * k); }
    if (c === 5 && k === 1) [62, 69, 74].forEach((n, i) => A.pluck(t + 0.1 + i * 0.05, hz(n), 0.055));
  }

  // The other one has passed through one: the animal of that kind that stands nearest there lights up here too. Side by side it counts for both
  heard(d) {
    const G = this.game, J = G.jellies, P = G.player, who = G.coop && G.coop.partner; if (!J || !J.ready || !d || !Array.isArray(d.p)) return;
    _p.set(+d.p[0] || 0, +d.p[1] || 0, +d.p[2] || 0); const at = J.like(d.k, _p, 2.5); if (at >= 0) J.touch(at);
    const far = _p.distanceTo(P.pos); if (far > 45) return;
    if (d.n >= 0) G.audio.note && G.audio.note(d.n, 0.07); else if (d.c > 0) this.sound(Math.min(12, d.c | 0), 0.4, false);
    if (!(d.c > 0)) return;
    if (who && who.visible) { who.vel.lengthSq() > 0.01 ? _d.copy(who.vel).normalize() : _d.set(0, 0, 1); this.wreath(_p, _d, 0.35 + who.size * 0.3, who.vel, 1); }
    if (this.on && this.c && this.left > 0 && far < TUNE.jelly.two) { const T = TUNE.jelly; this.pair = true; this.c++; this.left = this.span; this.up = T.up[Math.min(this.c, T.up.length) - 1]; this.hold = Math.max(this.hold, T.hold * 0.6); }
  }
}

// how far a place is from the way a to b
function seg(a, b, x, y, z) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = dx * dx + dy * dy + dz * dz, t = L > 1e-9 && L < 9 ? clamp(((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / L, 0, 1) : 1;
  return Math.hypot(a.x + dx * t - x, a.y + dy * t - y, a.z + dz * t - z);
}
