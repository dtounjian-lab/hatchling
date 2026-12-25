// The rules of the tooth beds and nothing else: no picture, no sound and no sea, so that the same file is played by the two of
// them, by the robots, and by the check that plays a thousand rounds in a minute (tools/teeth-test.mjs balance).
//
//   a slot     a tooth that shows somewhere: which tooth, on which site, how far it is dug out, and who is at it
//   carry      what each of the two has in the beak: a number out of `items`, or -1
//   the word   the lead's window decides and writes down what happened (`log`). The other takes the whole state over, and plays
//              whatever is new in the log (`take`), so a lost message costs nothing
import { TEETH as K } from './tune.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// What is really found off Venice: how often (w), and how long, in inches along the slant
export const KINDS = [
  { id: 'lemon', name: 'Lemon shark', w: 27, inch: [0.5, 1.15] },
  { id: 'bull', name: 'Bull shark', w: 20, inch: [0.55, 1.35] },
  { id: 'dusky', name: 'Dusky shark', w: 16, inch: [0.5, 1.2] },
  { id: 'sand_tiger', name: 'Sand tiger', w: 13, inch: [0.8, 1.7] },
  { id: 'tiger', name: 'Tiger shark', w: 11, inch: [0.7, 1.45] },
  { id: 'mako', name: 'Mako', w: 9, inch: [1.2, 2.5] },
  { id: 'great_white', name: 'Great white', w: 4, inch: [1.5, 2.8] },
  { id: 'megalodon', name: 'Megalodon', w: 0, inch: [3.6, 7] },
];
const sum = KINDS.reduce((a, k) => a + k.w, 0);
export const inches = (n) => (n < 10 ? n : 9.95).toFixed(2).replace(/0$/, ''); // 1.45, 2.0
export const digFor = (inch) => K.dig[0] + (K.dig[1] - K.dig[0]) * clamp((inch - K.digAt[0]) / (K.digAt[1] - K.digAt[0]), 0, 1);

// Every tooth of a round, in the order in which they come to light: the same list in both windows. No two of one length, so there is never a tie
export function layOut(r, n = 64) {
  const out = [], used = new Set();
  const size = (k, u) => { let v = Math.round((k.inch[0] + (k.inch[1] - k.inch[0]) * u) * 100), d = 0; while (used.has(v + d) && Math.abs(d) < 60) d = d > 0 ? -d : 1 - d; used.add(v + d); return Math.max(0.35, (v + d) / 100); };
  for (let i = 0; i < n; i++) { let p = r() * sum, k = 0; while (k < KINDS.length - 1 && (p -= KINDS[k].w) > 0) k++; out.push({ k, inch: size(KINDS[k], r() ** (k > 4 ? 2.2 : 1.35)), tint: Math.floor(r() * 997), yaw: r() * 6.283, lean: 0.5 + r() * 0.5 }); }
  // (small ones are common and big ones rare, among the big kinds most of all: a round's best must not always be the same)
  // (and a round with nothing in it worth fighting for would be a dull one)
  let have = out.slice(0, K.soon).filter((o) => o.inch >= K.good).length;
  for (; have < K.goods; have++) { let i; do i = Math.floor(r() * K.soon); while (out[i].inch >= K.good); const k = r() < 0.7 ? 5 : 6; out[i].k = k; out[i].inch = size(KINDS[k], 0.35 + 0.65 * r() ** 1.6); }
  if (r() < K.meg) { const o = out[3 + Math.floor(r() * 15)]; o.k = 7; o.inch = size(KINDS[7], r() ** 2); }
  return out;
}

export class Beds {
  // sites: [[x, z], ...] on the gravel; r: the lead's own dice
  constructor(sites, r) { this.sites = sites; this.r = r; this.reset([], true); }
  reset(items, solo) {
    this.items = items; this.solo = solo; this.q = 0; this.log = []; this.carry = [-1, -1]; this.lock = 0; this.looked = [0, 0]; this.next = 0; this.stun = [0, 0]; this.up = 0;
    this.slots = Array.from({ length: solo ? K.soloGlints : K.glints }, () => ({ site: -1, item: -1, dug: 0, by: -1, wait: -99, born: -9 }));
    this.sting = -1; // (alone: the item with a ray lying on it)
    if (solo) { const g = items.findIndex((o, i) => i >= K.ray.first && o.inch >= 1.6); this.sting = g >= 0 && g < 16 ? g : K.ray.first; }
  }
  get time() { return this.solo ? K.solo : K.time; }
  size(s) { const c = this.carry[s]; return c < 0 ? 0 : this.items[c].inch; }
  quiet(t) { return !this.solo && t >= K.time - K.last; }
  note(...a) { this.log.push([++this.q, ...a]); if (this.log.length > 5) this.log.shift(); }

  // ---------------------------------------------------------------- the lead, every frame. pos: where the two of them are
  step(dt, t, pos) {
    if (t < 0 && this.slots[0].site >= 0) return;
    const quiet = this.quiet(t);
    for (const o of this.slots) {
      if (o.site < 0) { if (!quiet && t >= o.wait) this.show(o, t, pos); continue; }
      if (o.by < 0) continue;
      if (quiet) { o.by = -1; continue; }
      const T = digFor(this.items[o.item].inch); o.dug = Math.min(1, o.dug + dt / T);
      if (o.item === this.sting && o.dug * T >= K.ray.after) { this.sting = -1; this.note('ray', o.by, this.slots.indexOf(o)); this.stun[o.by] = t + K.ray.stun; o.by = -1; continue; }
      if (o.dug >= 1) this.found(o, t);
    }
  }
  // a new one catches the light: away from both of them, and from the others
  show(o, t, pos) {
    let best = -1, bs = -1e9;
    for (let k = 0; k < 14; k++) {
      const i = Math.floor(this.r() * this.sites.length), [x, z] = this.sites[i]; let sc = this.r() * 1.5;
      for (const p of this.slots) if (p.site >= 0) { const d = Math.hypot(this.sites[p.site][0] - x, this.sites[p.site][1] - z); if (d < K.spread) sc -= 8 * (K.spread - d) + 8; }
      for (const p of pos) if (p) { const d = Math.hypot(p.x - x, p.z - z); if (d < K.clear) sc -= 3 * (K.clear - d); }
      if (sc > bs) { bs = sc; best = i; }
    }
    o.site = best; o.item = this.next++ % this.items.length; o.dug = 0; o.by = -1; o.born = t < 0 ? -9 : t;
  }
  found(o, t) {
    const s = o.by, i = o.item, was = this.carry[s], keep = was < 0 || this.items[i].inch > this.items[was].inch;
    if (keep) this.carry[s] = i;
    this.note('up', s, i, keep ? 1 : 0, was, o.site); this.up++;
    o.site = -1; o.item = -1; o.by = -1; o.dug = 0; o.wait = t + K.again;
  }

  // ---------------------------------------------------------------- what somebody asks for. Each says whether it was done
  dig(s, i, t) { const o = this.slots[i]; if (!o || o.site < 0 || o.by >= 0 || this.quiet(t) || t < this.stun[s]) return false; this.stop(s); o.by = s; return true; }
  stop(s) { for (const o of this.slots) if (o.by === s) o.by = -1; }
  // (whoever has nothing has nothing to swap: that one is only pushed off the hole. Otherwise a careless dash would give a good tooth away)
  bump(s, t) {
    if (this.solo || t < this.lock) return false;
    const v = 1 - s, had = this.carry[v], mine = this.carry[s], dug = this.slots.some((o) => o.by === v);
    if (had < 0 && !dug) return false;
    this.stop(v); this.stop(s); this.stun[v] = t + K.knock; this.lock = t + (had < 0 ? 1.2 : K.peace);
    if (had < 0) this.note('knock', s); else { this.carry[s] = had; this.carry[v] = mine; this.note('swap', s, had, mine); }
    return true;
  }
  look(s, t) { if (this.solo || this.looked[s] || this.carry[1 - s] < 0 || t < 0) return false; this.looked[s] = 1; this.note('look', s, this.carry[1 - s]); return true; }

  // ---------------------------------------------------------------- the whole of it, in a few numbers
  tell() { const S = []; for (const o of this.slots) S.push(o.site, o.item, Math.round(o.dug * 100), o.by, Math.round(o.born * 10)); return { q: this.q, c: this.carry, l: Math.round(this.lock * 100), k: this.looked, s: S, g: this.log }; }
  // the other window: take it over, and hear what is new. fn(kind, ...what)
  take(d, fn) {
    if (d.q < this.q) return; // (an old one that came late)
    const from = this.q; this.q = d.q; this.carry = d.c.slice(); this.lock = d.l / 100; this.looked = d.k.slice(); this.log = d.g;
    this.slots.forEach((o, i) => { const [site, item, dug, by, born] = d.s.slice(i * 5, i * 5 + 5), same = o.item === item; o.site = site; o.item = item; o.by = by; o.born = born / 10; if (!same || Math.abs(o.dug - dug / 100) > 0.12 || by < 0) o.dug = dug / 100; });
    for (const [q, ...a] of d.g) if (q > from) fn(...a);
  }
  // (between two words it goes on digging by itself, but the last grain is the lead's)
  guess(dt) { for (const o of this.slots) if (o.by >= 0 && o.site >= 0) o.dug = Math.min(0.97, o.dug + dt / digFor(this.items[o.item].inch)); }
  // her partner is gone: this one goes on with what she has, as seat 0
  alone(was) { this.carry = [this.carry[was], -1]; this.solo = true; this.sting = -1; this.lock = 0; for (const o of this.slots) o.by = o.by === was ? 0 : -1; this.stun = [this.stun[was], 0]; this.looked = [1, 1]; }
}

// ---------------------------------------------------------------- the dash into the other one
// Would a dash from here reach them? Where they will be, tenth by tenth of a second, against how far it has carried her by then
export function canReach(P, Q, digs) {
  const touch = K.touch[digs ? 1 : 0];
  const dx = Q.pos.x - P.pos.x, dy = Q.pos.y - P.pos.y, dz = Q.pos.z - P.pos.z;
  for (let k = 1; k * 0.1 <= K.attack + 0.05; k++) {
    const T = k * 0.1, x = dx + Q.vel.x * T, y = dy + Q.vel.y * T, z = dz + Q.vel.z * T, d = Math.hypot(x, y, z);
    if (d > K.dashPace * 0.95 * T + touch) continue;
    return d < 1.8 || (Math.abs(wrap(Math.atan2(x, z) - P.yaw)) < K.aim[0] + 1 / d && Math.abs(Math.asin(clamp(y / d, -1, 1)) - P.pitch) < K.aim[1]);
  }
  return false;
}
// On its way it bends toward them, up and down as far as it takes, sideways only a little
export function bendTo(P, Q, dt) {
  const v = Math.hypot(P.vel.x, P.vel.y, P.vel.z); if (v > K.dashPace) { const k = 1 + (K.dashPace / v - 1) * (1 - Math.exp(-12 * dt)); P.vel.x *= k; P.vel.y *= k; P.vel.z *= k; }
  let x = Q.pos.x - P.pos.x, y = Q.pos.y - P.pos.y, z = Q.pos.z - P.pos.z; const l = Math.hypot(x, y, z); if (l > 13 || l < 0.7) return;
  const T = Math.min(0.6, l / K.dashPace); x += Q.vel.x * T; y += Q.vel.y * T; z += Q.vel.z * T;
  const d = Math.max(0.1, Math.hypot(x, y, z)), side = wrap(Math.atan2(x, z) - P.yaw), up = Math.asin(clamp(y / d, -1, 1)) - P.pitch; if (Math.abs(side) > 0.8) return;
  const a = clamp(side, -K.bend[0] * dt, K.bend[0] * dt), b = clamp(up, -K.bend[1] * dt, K.bend[1] * dt);
  P.yaw += a; P.aimYaw += a; P.pitch = clamp(P.pitch + b, -1.3, 1.3); P.aimPitch = clamp(P.aimPitch + b * 0.6, -1.3, 1.3);
  const w = Math.hypot(P.vel.x, P.vel.y, P.vel.z), c = Math.cos(P.pitch), k = 1 - Math.exp(-11 * dt);
  P.vel.x += (Math.sin(P.yaw) * c * w - P.vel.x) * k; P.vel.y += (Math.sin(P.pitch) * w - P.vel.y) * k; P.vel.z += (Math.cos(P.yaw) * c * w - P.vel.z) * k;
}
// how near she is to the other one's body, which is a line and not a point
export function toBody(P, Q) {
  const c = Math.cos(Q.pitch), fx = Math.sin(Q.yaw) * c, fy = Math.sin(Q.pitch), fz = Math.cos(Q.yaw) * c, hx = P.pos.x + Math.sin(P.yaw) * 0.9 - Q.pos.x, hy = P.pos.y + Math.sin(P.pitch) * 0.9 - Q.pos.y, hz = P.pos.z + Math.cos(P.yaw) * 0.9 - Q.pos.z;
  const k = clamp(hx * fx + hy * fy + hz * fz, -0.9, 0.9); return Math.hypot(hx - fx * k, hy - fy * k, hz - fz * k);
}
// whoever runs after the other is carried along in the wake
export function paceOf(B, P, Q) {
  let m = 1;
  if (Q && !B.solo) { const x = Q.pos.x - P.pos.x, y = Q.pos.y - P.pos.y, z = Q.pos.z - P.pos.z, d = Math.hypot(x, y, z); if (d < K.wakeFar && x * Math.sin(P.yaw) + z * Math.cos(P.yaw) > 0.6 * d) m *= K.wake; }
  return m;
}
// the tooth she would dig for now: -1, or its slot. why (when there is none near enough): 'far' or 'high'
const _n = { i: -1, why: 'far', d: 99 };
export function nearest(B, P, floor) {
  _n.i = -1; _n.why = 'far'; _n.d = 99; const c = Math.cos(P.pitch) * 1.1, x = P.pos.x + Math.sin(P.yaw) * c, z = P.pos.z + Math.cos(P.yaw) * c;
  B.slots.forEach((o, i) => { if (o.site < 0) return; const [sx, sz] = B.sites[o.site], d = Math.min(Math.hypot(sx - x, sz - z), Math.hypot(sx - P.pos.x, sz - P.pos.z)); if (d < _n.d) { _n.d = d; _n.i = i; } });
  if (_n.d > K.reach) _n.i = -1; else if (P.pos.y - floor > K.low) { _n.i = -1; _n.why = 'high'; }
  return _n;
}

// ---------------------------------------------------------------- a crude player, for the tests. It knows what a person would know: its own
// tooth, that the other one has one, and how big that was when it last saw it
export function makeBot(R = Math.random, o = {}) {
  return { react: 0.22 + 0.25 * R(), aim: 0.06 + 0.16 * R(), ph: R() * 9, bold: R(), happy: 1.2 + 1.1 * R(), patience: 0.7 + 0.5 * R(), keen: 0.5 + 0.5 * R(), think: 0, goal: -1, goalT: 0, known: 0, sure: false, q: 0, mood: 'dig', moodT: 0, looked: false, fights: true, turn: R() < 0.5 ? 1 : -1, R, ...o };
}
// out: { yaw, pitch, go, dash, dig, look }
const OUT = { yaw: 0, pitch: 0, go: true, dash: false, dig: false, look: false };
export function think(b, dt, t, B, s, P, Q, at, floor) {
  const R = b.R, o = OUT, quiet = B.quiet(t); o.go = true; o.dash = o.dig = o.look = false;
  const mine = B.size(s), has = !!Q && B.carry[1 - s] >= 0;
  // (what it has seen of the other's tooth: a swap shows both, and a new find makes the old knowledge worthless)
  for (const [q, k, by, x, keep] of B.log) if (q > b.q) { b.q = q; if (k === 'swap') { b.known = B.size(1 - s); b.sure = true; b.mood = 'dig'; b.moodT = 0; } else if (k === 'up' && by !== s && keep) b.sure = false; else if (k === 'look' && by === s) { b.known = B.items[x].inch; b.sure = true; } else if (k === 'ray') b.goal = -1; }
  const theirs = !has ? 0 : b.sure ? b.known : 1.25 + 0.55 * clamp(t / 60, 0, 1), behind = theirs > mine + 0.03;
  let wx = 0, wy = 0, wz = 0; const home = Math.hypot(P.pos.x - at[0], P.pos.z - at[1]);
  const dig = B.slots.find((q) => q.by === 1 - s), locked = t < B.lock;
  if ((b.moodT -= dt) <= 0) {
    b.moodT = 0.8 + R() * 1.2;
    if (quiet) b.mood = !b.fights ? 'flee' : behind ? 'hunt' : 'flee';
    else if (b.fights && Q && has && !locked && behind && b.sure && R() < 0.3 + 0.6 * b.bold) b.mood = 'hunt';
    else if (b.fights && Q && dig && dig.dug > 0.3 && R() < 0.55 * b.bold && (has || !locked)) b.mood = 'hunt';
    else if (b.fights && Q && has && !locked && mine > 0 && mine < 1.1 && R() < 0.25 * b.bold) b.mood = 'hunt';
    else b.mood = 'dig';
    if (!b.looked && has && !b.sure && t > 35 + 30 * b.keen) { b.looked = true; o.look = true; }
  }
  const run = () => { const dx = P.pos.x - Q.pos.x, dz = P.pos.z - Q.pos.z, d = Math.max(1, Math.hypot(dx, dz)), g = Math.min(1.6, 9 / d); wx = Math.sin(P.yaw) * 0.8 + (dx / d) * g; wz = Math.cos(P.yaw) * 0.8 + (dz / d) * g; if (home > 9) { const k = (home - 9) / 6, cx = (at[0] - P.pos.x) / home, cz = (at[1] - P.pos.z) / home, side = Math.sign(Math.sin(P.yaw) * -cz + Math.cos(P.yaw) * cx) || b.turn; wx += cx * k * 1.2 + side * cz * k * -1; wz += cz * k * 1.2 + side * cx * k; } wy = clamp((floor + 3 - P.pos.y) * 0.2, -0.4, 0.4); if (d < 6 && P.dashCD <= 0 && (Q.dashT > 0 || d < 4) && R() < dt * 3 * b.keen) o.dash = true; };
  if (Q && b.mood === 'hunt') {
    const l = Math.hypot(Q.pos.x - P.pos.x, Q.pos.z - P.pos.z), T = Math.min(0.9, l / 14); wx = Q.pos.x + Q.vel.x * T - P.pos.x; wy = Q.pos.y - P.pos.y; wz = Q.pos.z + Q.vel.z * T - P.pos.z;
    if (locked && t > B.lock - 1) { /* (it closes in while it waits) */ } if (P.dashCD <= 0 && !locked && (canReach(P, Q, dig) || l > 14)) { if ((b.think += dt) > b.react) { b.think = 0; o.dash = true; } } else b.think = 0;
  } else if (Q && b.mood === 'flee') run();
  else {
    // the next glint: near, and (now and then, for those who have learnt it) the bigger one
    const g = b.goal >= 0 ? B.slots[b.goal] : null; b.goalT -= dt;
    if (!g || g.site < 0 || (g.by >= 0 && g.by !== s) || b.goalT <= 0) {
      let best = 1e9; b.goal = -1; b.goalT = 6;
      B.slots.forEach((q, i) => { if (q.site < 0 || (q.by >= 0 && q.by !== s)) return; const [x, z] = B.sites[q.site], d = Math.hypot(x - P.pos.x, z - P.pos.z), seen = d < 13 || R() < 0.25; const w = d + (seen ? 0 : 9) + R() * 4 - q.dug * 6 - (d < 9 ? B.items[q.item].inch * 2.2 * b.keen : 0); if (w < best) { best = w; b.goal = i; } });
    }
    if (b.goal >= 0) {
      const [x, z] = B.sites[B.slots[b.goal].site], d = Math.hypot(x - P.pos.x, z - P.pos.z); wx = x - P.pos.x; wz = z - P.pos.z; wy = floor + 1.5 - P.pos.y;
      if (d < K.reach * 0.8 && P.pos.y - floor < K.low) { o.go = false; o.dig = true; }
      // (somebody comes for what she has: she lets go of the hole and runs, if she sees it in time)
      if (Q && has && !locked && mine > theirs && (Q.dashT > 0 || !b.fights) && Math.hypot(Q.pos.x - P.pos.x, Q.pos.z - P.pos.z) < 8 && R() < dt * 2 * b.keen) { b.mood = 'flee'; b.moodT = 1; o.dig = false; }
    } else { wx = at[0] - P.pos.x + 5 * Math.sin(t + b.ph); wz = at[1] - P.pos.z + 5 * Math.cos(t + b.ph); wy = floor + 2 - P.pos.y; }
  }
  const e = clamp(wrap(Math.atan2(wx, wz) + b.aim * Math.sin(t * 1.7 + b.ph) - P.yaw), -1.1, 1.1), p = clamp(Math.atan2(wy, Math.hypot(wx, wz)), -0.9, 0.9) + b.aim * 0.4 * Math.sin(t * 2.3 + b.ph);
  o.yaw = P.yaw + wrap(P.aimYaw - P.yaw) + (e - wrap(P.aimYaw - P.yaw)) * (1 - Math.exp(-9 * dt)); o.pitch = P.aimPitch + (p - P.aimPitch) * (1 - Math.exp(-7 * dt));
  return o;
}
