// The last wave, worked out before anybody sees it: who of them runs, who strays, whom a gull or a crab takes, and that more than eighty five in a
// hundred always reach the sea. Pure numbers and steps of a thirtieth of a second, no picture and no chance: the same seed, the same nest and the same
// calls give the same run in both windows and in tools/outro-test.mjs. chapters/outro.js draws it
import { FROM, travel } from '../creatures/skimRun.js';
export const STEP = 1 / 30;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
export const dice = (seed) => { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// how many of the hatched run in this first wave (the rest of them come up the next night)
export const waveOf = (hatched) => clamp(Math.round((hatched || 90) * 0.55), 40, 64);

// The fates. lost: at most 15 in 100, and always rounded down, so 85 in 100 is the least there can be
export function plan(seed, n) {
  const r = dice(seed * 7919 + n), L = Math.max(3, Math.floor(n * lerp(0.08, 0.15, r()))), lost = Math.min(L, Math.floor(n * 0.15)), gulls = Math.max(1, Math.round((lost * 2) / 3)), wrong = 4 + Math.floor(r() * 3);
  // (in the order in which they come up. The first four are safe, whoever strays comes from the middle, whoever is lost from everywhere behind the first)
  const kids = Array.from({ length: n }, (_, i) => ({ i, born: 2.2 + Math.pow(i / n, 0.8) * 5.2 + r() * 0.35, ox: (r() - 0.5) * 1.3, oz: (r() - 0.5) * 1.3, lane: (r() - 0.5) * 17, v: 3.3 + r() * 1.05, w: r() * 100, fate: 'run', near: '' }));
  const free = kids.slice(4).map((k) => k.i), take = (from, to) => free.splice(Math.floor(lerp(from, to, r()) * free.length), 1)[0];
  for (let i = 0; i < wrong; i++) { const k = kids[take(0.15, 0.7)]; k.fate = i ? 'stray' : 'last'; k.v = i ? 3.7 + r() * 0.5 : 3.35; }
  for (let i = 0; i < lost; i++) kids[take(0.1, 0.98)].fate = i < gulls ? 'gull' : 'crab';
  const near = 3 + Math.floor(r() * 2); for (let i = 0; i < near; i++) kids[take(0, 0.9)].near = i < near - 1 ? 'gull' : 'crab';
  return { seed, n, lost, gulls, crabs: lost - gulls, wrong, near, arrive: n - lost, kids };
}

// Everything that has a place on the beach: nest and lamp { x, z }, burrows and stones [{ x, z, r }], the machine { scale, speed, half } and the board { scale }, or null
export const QUAD = { track: 0.47, base: 0.64, tire: 0.125 }, BOARD = 0.26;
const skimWay = (t) => travel(FROM.skim + t)[0]; // (meters from where he begins to run, t seconds on the board)
export const EDGE = 9.4; // so many seconds after the boards the volunteer has the light put out
export const SECOND = { gap: 0.9, apart: 0.9, back: 2.2 }; // the other one of the two: so many seconds behind, so many units farther out, and back
const GULLS = 5, HOVER = 1.6, DIVE = 0.55;

export class Run {
  constructor(o) {
    this.o = o; this.P = plan(o.seed, o.n); this.t = 0; this.k = 0; this.calls = (o.calls || []).slice(); this.wave = 2.2; const N = o.nest, r = (this.r = dice(o.seed + 17));
    this.side = o.lamp && o.lamp.x < N.x ? -1 : 1; this.post = { x: N.x + clamp(((o.lamp ? o.lamp.x : N.x) - N.x) * 0.25, -3, 3), z: N.z + 8.6 }; // (where the volunteer kneels: between them and the lamp)
    this.gulls = Array.from({ length: GULLS }, () => ({ st: 'patrol', t: 0, kid: -1, hit: false, sx: 0, sz: 0, how: '' })); this.crabs = o.burrows.map((b) => ({ x: b.x, z: b.z, hx: b.x, hz: b.z, st: 'hidden', t: 0, kid: -1, hit: false, dx: 0, dz: 1, busy: false }));
    this.mid = clamp(N.x * 0.86, -34, 34); this.S = o.quad ? o.quad.scale : 0; this.half = (QUAD.track + QUAD.tire) * this.S; this.dir = r() < 0.5 ? 1 : -1;
    this.zq = this.line(clamp(N.z * 0.48, 18, 27), 9, this.half, 2 + this.half * 2); this.zs = this.line(4.6, 0.7, BOARD * (o.skim ? o.skim.scale : 1), 2.2);
    this.kids = this.P.kids.map((k) => ({ ...k, x: N.x + k.ox * 0.5, z: N.z + k.oz * 0.5, yaw: Math.PI + (k.w % 1.4) - 0.7, sp: 0, st: 'egg', t: 0, amp: 0, burrow: -1, rest: 0, boost: 0, lane: this.mid + k.lane }));
    // (a crab waits at the way of whoever it is meant for: that way leads past its hole)
    for (const k of this.kids) if (k.fate === 'crab' || k.near === 'crab') { let best = null; this.crabs.forEach((c, i) => { if (c.busy || c.z > N.z - 7 || c.z < 13 || (o.quad && c.z > this.zq - 9 && c.z < this.zq + 3.5)) return; const d = Math.abs(c.x - lerp(k.lane, N.x, c.z / N.z)) + Math.abs(c.z - N.z * 0.5) * 0.25; if (!best || d < best.d) best = { d, i }; }); if (best && best.d < 22) { this.crabs[best.i].busy = true; k.burrow = best.i; } else if (k.fate === 'crab') k.fate = 'gull'; else k.near = ''; }
    // when the machine and the board come: with the third of them that gets to the machine's line, and with the last third at the wash
    const way = this.kids.filter((k) => k.fate === 'run' || k.fate === 'gull').map((k) => k.born + 0.5 + (N.z - this.zq - 6) / (k.v * 0.93)).sort((a, b) => a - b);
    this.tq = o.quad ? Math.max(way[Math.floor(way.length * 0.22)] + 4.2, 8.2) : 0; this.tQuad = o.quad ? this.tq - (o.quad.half + this.dir * this.mid) / o.quad.speed : 0;
    const late = this.kids.filter((k) => k.fate === 'run').map((k) => k.born + 0.5 + (N.z - this.zs - 5) / (k.v * 0.93)).sort((a, b) => a - b);
    this.ts = o.skim ? Math.max(late[Math.floor(late.length * 0.55)] + 2.6 + (o.quad ? 1.5 : 0), 16.5) : 0; this.sdir = -this.dir; this.tSkim = this.ts - 15.35; this.xSkim = this.mid - this.sdir * skimWay(1.2) * (o.skim ? o.skim.scale : 1);
    // (the boards hold them back, and then most of them go in together: the light is put out, and those who strayed turn round, when that has been seen)
    this.turn = this.ts ? this.ts + EDGE : this.tq ? this.tq + 5 : o.brief ? 8 : 11.5; this.brave = []; this.wet = []; this.swerve = null; this.skid = null; this.reached = 0; this.lost = 0; this.log = [];
    this.last = this.kids.find((k) => k.fate === 'last'); this.stones = (o.stones || []).filter((s) => s.z > 0 && s.z < N.z + 14 && Math.abs(s.x - N.x) < 60 && !(Math.hypot(s.x - N.x, s.z - N.z) < s.r + 1.2)); this.stones = this.lumps(this.stones, N); this.cues = [this.tq ? this.tq - 3 : 6.5, this.ts ? this.ts + 1.6 : 18]; this.shy = 0;
  }
  // A line along the beach on which nothing stands that is as high as a wheel, as near as there is one to the wanted one. (Where they meet it needs
  // room toward the sea as well)
  line(at, far, half, side) {
    let best = null; const big = (this.o.stones || []).filter((s) => (s.h || 0) > 0.45 || s.r > 0.7);
    for (let i = 0; i <= far * 4; i++) for (const c of i ? [1, -1] : [1]) { const z = at + c * i * 0.25; if (far > 2 && (z < 16 || z > this.o.nest.z - 13)) continue; let bad = i * 0.05; for (const s of big) { const near = Math.abs(s.x - this.mid) < 16; if (s.z + s.r > z - half - 0.3 - (near ? side : 0) && s.z - s.r < z + half + 0.3) bad += near ? 3 : 1.5; } if (!best || bad < best.bad) best = { z, bad }; } return best.z;
  }
  // stones that nothing gets through between count as one
  lumps(l, N) {
    l = l.map((s) => ({ x: s.x, z: s.z, r: s.r })); for (let more = true; more;) { more = false; for (let i = 0; i < l.length && !more; i++) for (let j = i + 1; j < l.length && !more; j++) { const a = l[i], b = l[j], d = Math.hypot(b.x - a.x, b.z - a.z); if (d > a.r + b.r + 0.4) continue; const r = Math.max(a.r, b.r, (d + a.r + b.r) / 2), k = d < 1e-6 ? 0 : clamp((r - a.r) / d, 0, 1), c = { x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k), r }; if (Math.hypot(c.x - N.x, c.z - N.z) < r + 1.4) continue; l[i] = c; l.splice(j, 1); more = true; } }
    return l;
  }
  get done() { return this.t > 8 && this.kids.every((k) => k.st === 'sea' || k.st === 'lost'); }
  // where the machine is, and how far to the side (- toward the sea)
  quadAt(t) { const q = this.o.quad; if (!q) return null; const s = (t - this.tQuad) * q.speed; if (s < 0 || s > q.half * 2) return null; let z = this.zq; if (this.swerve) { const u = t - this.swerve.t; z -= this.swerve.d * smooth(0, 0.85, u) * smooth(3.1, 1.3, u); } return { x: this.dir * (s - q.half), z }; }
  // the i-th of the two with their boards, from the walk in to the walk away: on the board or on his feet
  skimmer(t, i = 0) { const q = this.o.skim, u = t - this.tSkim - i * SECOND.gap; if (!q || u < 0 || u > FROM.end) return null; let z = this.zs - i * SECOND.apart; if (this.skid) { const w = t - this.skid.t; z -= this.skid.d * smooth(0, 0.6, w) * smooth(3, 1.6, w); } const [s, v] = travel(u); return { x: this.xSkim + this.sdir * (s * q.scale - i * SECOND.back), z, v: v * q.scale, board: u >= FROM.skim && u <= FROM.off, u }; }
  boardAt(t, i = 0) { const b = this.skimmer(t, i); return b && b.board ? b : null; }
  // is one of the boards still on its way to her, or beside her
  boards(t, k, past, before) { return this.coming(this.boardAt(t), this.sdir, k, past, t < before) || this.coming(this.boardAt(t, 1), this.sdir, k, past, t < before + SECOND.gap); }

  // somebody calls them: whoever is near the middle of her picture runs quicker for two seconds, twice as much with two voices. It never says who gets there
  call(k, x, z, by) { this.calls.push({ k, x, z, by }); }

  step() {
    const t = (this.t = ++this.k * STEP), N = this.o.nest, K = this.kids;
    for (const c of this.calls) if (c.k <= this.k && !c.done) { c.done = true; for (const k of K) if ((k.st === 'run' || k.st === 'duck') && Math.hypot(k.x - c.x, k.z - c.z) < 12) { k.call ||= {}; k.call[c.by] = t + 2; } }
    this.road(t); this.feet = [0, 1].map((i) => this.skimmer(t, i)).filter((b) => b && !b.board).map((b) => ({ x: b.x, z: b.z, r: 0.5, v: b.v * this.sdir }));
    for (const k of K) this.one(k, t, N);
    // (they keep a body's breadth from each other)
    for (let i = 0; i < K.length; i++) { const a = K[i]; if (a.st !== 'run' && a.st !== 'duck' && a.st !== 'stray') continue; for (let j = i + 1; j < K.length; j++) { const b = K[j]; if (b.st !== 'run' && b.st !== 'duck' && b.st !== 'stray') continue; const dx = b.x - a.x, dz = b.z - a.z; if (Math.abs(dx) > 0.34 || Math.abs(dz) > 0.34) continue; const d = Math.hypot(dx, dz) || 0.01; if (d < 0.34) { const m = (0.34 - d) * 0.25 / d; if (a.st !== 'duck') { a.x -= dx * m; a.z -= dz * m; } if (b.st !== 'duck') { b.x += dx * m; b.z += dz * m; } } } }
    this.gullStep(t); this.crabStep(t);
  }

  // the machine and the board: who still gets over before them, who waits, and the few who stand right in the way
  road(t) {
    const front = (z, wide, more) => this.kids.filter((k) => k.st === 'run' && !k.near && z(k) && Math.abs(k.x - this.mid) < wide && more(k)).sort((a, b) => a.z - b.z).slice(0, 12), who = (l) => l.map((i) => this.kids[i]);
    if (this.tq) {
      const at = (x) => this.tq + (this.dir * (x - this.mid)) / this.o.quad.speed;
      if (!this.held && t >= this.tq - 4.2) { this.held = true; const g = this.bunch(front((k) => k.z > this.zq + 2.6 && k.z < this.zq + 9, 9, (k) => k.fate !== 'gull' && k.fate !== 'crab'), 4, 1.8); this.brave = g.map((k) => k.i); g.forEach((k, i) => { k.stop = { z: this.zq - 0.4 + ((i * 0.37) % 0.9), i, road: true }; }); }
      // (they still move while it comes: where it has to be out of their way, and until when, is asked again every step)
      if (this.held) { const T = who(this.brave).map((k) => at(k.x)), first = T.length ? Math.min(...T) : this.tq, last = T.length ? Math.max(...T) : this.tq; if (!this.swerve && t >= first - 1.32) this.swerve = { t: this.k * STEP, d: this.room(T.length ? this.half + 1.0 + (this.zq - Math.min(...who(this.brave).map((k) => k.stop.z))) : 0.8, at, t), n: T.length }; if (this.swerve && t - this.swerve.t > 0.95 && t < last + 0.42) this.swerve.t = t - 0.95; }
    }
    if (this.ts) {
      const S = this.o.skim.scale, at = (x) => { for (let u = 0; u < 3.4; u += 0.05) if (this.sdir * (this.xSkim + this.sdir * skimWay(u) * S - x) > 0) return this.ts - 1.2 + u; return this.ts + 2.2; };
      if (!this.heldS && t >= this.ts - 2.4) { this.heldS = true; const g = this.bunch(front((k) => k.z > this.zs + 1.6 && k.z < this.zs + 7.5, 5, (k) => k.fate === 'run' && this.sdir * (k.x - this.mid) > -2.5), 2, 1.8); this.wet = g.map((k) => k.i); g.forEach((k, i) => { k.stop = { z: this.zs + (i ? 0.35 : -0.15), i }; }); }
      if (this.heldS) { const T = who(this.wet).map((k) => at(k.x)), nose = this.sdir * (0.61 * S + 0.4), first = T.length ? Math.min(...who(this.wet).map((k) => at(k.x - nose))) : this.ts - 0.3; if (!this.skid && t >= first - 0.72) this.skid = { t: this.k * STEP, d: T.length ? BOARD * S + 1.05 + (this.zs - Math.min(...who(this.wet).map((k) => k.stop.z))) : 0.6, n: T.length }; if (this.skid && t - this.skid.t > 1.1) this.skid.t = t - 1.1; }
    }
  }

  // how far to the side: as far as the ones in front need, and if that would bring a wheel near somebody else, the nearest line that is free
  room(d, at, t) {
    const clear = (v) => { let m = 9; for (const k of this.kids) { if (k.st !== 'run' && k.st !== 'duck' && k.st !== 'stray') continue; const u = at(k.x) - t; if (u < 0 || (v >= 0 && k.z > this.zq + 2.2 && !(k.stop && !k.stop.gone))) continue; for (const w of k.stop && !k.stop.gone ? [k.stop.z] : k.sp < 0.6 ? [k.z] : [k.z + Math.cos(k.yaw) * k.sp * u, k.z + Math.cos(k.yaw) * k.sp * u * 0.5]) for (const c of [-1, 1]) m = Math.min(m, Math.abs(w - (this.zq - v + c * QUAD.track * this.S)) - QUAD.tire * this.S); } return m; };
    let best = d, most = clear(d); if (most > 0.85) return d; for (let i = 1; i < 24; i++) for (const c of [1, -1]) { const v = d + c * i * 0.25; if (v > 5 || v < -3.5) continue; const m = clear(v); if (m > 0.95) return v; if (m > most) { most = m; best = v; } } return best;
  }
  // where the machine will be to the side when its front and its back wheels are where she is, the higher one first
  under(t, u, q) { const w = (QUAD.base * this.S) / this.o.quad.speed + 0.03, a = (this.quadAt(t + Math.max(0, u - w)) || q).z, b = (this.quadAt(t + Math.max(0, u + w)) || q).z; return a > b ? [a, b] : [b, a]; }
  // is it still on its way to her, or beside her
  coming(q, dir, k, past, before) { return q ? dir * (k.x - q.x) > -past : before; }
  // of those in front, the ones that are side by side: they stand there together
  bunch(c, most, wide) { let best = []; for (const a of c) { const g = c.filter((k) => Math.abs(k.x - a.x) < wide).slice(0, most); if (g.length > best.length) best = g; } return best; }

  one(k, t, N) {
    const d = STEP; k.t += d;
    if (k.st === 'egg') { if (t >= k.born) { k.st = 'out'; k.t = 0; } return; }
    if (k.st === 'out') { k.amp = 0.8; k.sp = 0; k.x += k.ox * d * 1.1; k.z += k.oz * d * 1.1; if (k.t > 0.55) { k.st = k.fate === 'stray' || k.fate === 'last' ? 'stray' : 'run'; k.t = 0; } return; }
    if (k.st === 'up' || k.st === 'drag' || k.st === 'lost') return;
    if (k.st === 'sea') { k.yaw += wrap(Math.PI + Math.sin(k.w + t) * 0.3 - k.yaw) * 0.065; k.sp = 2.4; k.x += Math.sin(k.yaw) * k.sp * d; k.z += Math.cos(k.yaw) * k.sp * d; return; }
    let want, sp = k.v, turn = 3;
    if (k.st === 'stray') {
      // the lamp somebody left on: they crawl to it, slowly and not sure of it, until it goes out
      const L = this.post, u = this.turn + (k.fate === 'last' ? 2.6 : ((k.w * 7) % 2.2)), far = Math.hypot(L.x - k.x, L.z - k.z); want = Math.atan2(L.x + ((k.w % 3) - 1.5) * 1.6 - k.x, L.z - k.z) + Math.sin(t * 1.3 + k.w) * 0.5; sp = far > 1.7 + ((k.w * 3.7) % 1) * 2.3 ? 1.25 + 0.4 * Math.sin(t * 2 + k.w) : 0;
      if (t > u) { k.st = 'run'; k.t = 0; k.turned = t; } turn = 2.4;
    } else {
      const c = k.burrow >= 0 && this.crabs[k.burrow], past = !c || k.z < c.hz - 0.6 || k.met; const tx = past ? k.lane : c.hx + (k.fate === 'crab' ? 0.9 : 1.5) * (k.x < c.hx ? -1 : 1), tz = past ? Math.min(-6, k.z - 14) : c.hz - 0.5;
      want = Math.atan2(tx - k.x, tz - k.z) + Math.sin(t * 0.8 + k.w * 7) * (past ? 0.34 : 0.1); sp *= 0.93 + 0.07 * Math.sin(t * 3 + k.w * 11); if (k.turned && t - k.turned < 1.1) sp *= 0.25 + 0.6 * (t - k.turned);
    }
    // (round what lies in the way, on the side that is nearer, and in good time)
    if (k.st === 'run') for (const s of [...this.feet, ...this.stones]) { const ahead = k.z - s.z, dx = k.x - s.x; if (ahead < 0 || ahead > s.r + 2.2 || Math.abs(dx) > s.r + 0.32) continue; const c = (dx >= 0 ? 1 : -1), over = s.x + c * (s.r + 0.6) - k.x; want = Math.atan2(over, -Math.max(0.25, ahead - s.r * 0.6)); turn = 6; break; }
    // (caught in a corner between stones: to the side and a little back, and then the other side, farther each time)
    if (k.st === 'run' && !(k.rest > t)) { if (!k.mark || k.held || k.off > t) { k.mark = { t, z: k.z }; k.held = false; } else if (t - k.mark.t > 0.55) { if (k.mark.z - k.z < 0.2 && !(k.turned && t - k.turned < 2.5) && !(k.fear > t - 1)) { k.jam = Math.min(5, (k.jam || 0) + 1); k.way = (k.jam & 1 ? 1 : -1) * (k.lane > k.x ? 1 : -1); k.off = t + 0.4 + 0.2 * k.jam; } k.mark = { t, z: k.z }; } if (k.off > t) { want = Math.atan2(k.way, k.jam > 2 ? 0.5 : 0.15); turn = 9; } }
    // calls
    let b = 0; if (k.call) for (const q in k.call) if (k.call[q] > t) b += 0.15; k.boost += (b - k.boost) * 0.12; sp *= 1 + k.boost;
    // what makes them stop: the light and the noise of the machine, the board, a crab that rears up, and for the last one her own small strength
    let hold = false; const stop = k.stop;
    if (stop && !stop.gone && (stop.road ? this.coming(this.quadAt(t), this.dir, k, 4.4 + stop.i * 0.9, t < this.tq + 1) : this.boards(t, k, 2.9 + stop.i * 0.8, this.ts + 1))) { if (k.z <= stop.z + 0.12) hold = true; else if (k.z < stop.z + 1) sp *= 0.7; }
    else if (k.st !== 'stray') {
      if (stop) stop.gone = true;
      if (this.held && t < this.tq + 0.7 && k.z <= this.zq + 2.2 && k.z > this.zq - 9) sp *= 1.3; // (they feel it in the sand, and hurry)
      if (this.heldS && t < this.ts + 1 && k.z <= this.zs + BOARD * this.o.skim.scale + 0.75) sp *= 1.5;
      if (this.held && k.z > this.zq + 2.2 && this.coming(this.quadAt(t), this.dir, k, 5.2, t < this.tq)) { const line = this.zq + this.half + 1.0 + ((k.i * 0.618) % 1) * 1.5; if (k.z < line + 0.1) hold = true; }
      if (this.heldS && k.z > this.zs + BOARD * this.o.skim.scale + 0.75 && Math.abs(k.x - this.mid) < 24 && this.boards(t, k, 3.4, this.ts)) { const line = this.zs + BOARD * this.o.skim.scale + 1.3 + ((k.i * 0.618) % 1) * 1.4; if (k.z < line + 0.1) hold = true; }
      // (whoever comes late for whatever reason does not step in front of a wheel)
      if (!hold && this.held) { const q = this.quadAt(t); if (q) { const u = (this.dir * (k.x - q.x)) / this.o.quad.speed, L = this.under(t, u, q)[0] + this.half; if (u > -0.42 && u < 1.7 && k.z > L + 0.5 && k.z < L + 1.3) hold = true; } }
      if (!hold && this.heldS) for (const i of [0, 1]) { const b = this.skimmer(t, i); if (!b || b.u < FROM.skim) continue; const u = this.sdir * (k.x - b.x), L = b.board ? this.zs - i * SECOND.apart - (this.skid ? this.skid.d : 0) + BOARD * this.o.skim.scale : b.z + 0.35, w = b.board ? 1.2 : 0.9; if (u > (b.board ? -3 : -0.5) && u < (b.board ? 12 : b.v * 0.9) && k.z > L + 0.5 && k.z < L + w) hold = true; }
      if (k.fear > t) sp *= 0.3;
      if (k.fate === 'last' && !k.near2 && k.z < N.z * 0.62) { k.near2 = true; k.rest = t + 1.7; } if (k.fate === 'last' && !k.near3 && k.z < 11) { k.near3 = true; k.rest = t + 1.3; } if (k.rest > t) hold = true;
    }
    if (k.wince > t) hold = true;
    if (hold) { k.held = true; k.sp += (0 - k.sp) * 0.3; k.amp += (0 - k.amp) * 0.2; k.st = 'duck'; } else { if (k.st === 'duck') k.st = 'run'; k.sp += (sp - k.sp) * 0.2; k.amp += (1 - k.amp) * 0.25; k.yaw += clamp(wrap(want - k.yaw), -turn * d * 1.6, turn * d * 1.6); }
    if (hold && k.sp < 0.05) k.sp = 0;
    k.x += Math.sin(k.yaw) * k.sp * d; k.z += Math.cos(k.yaw) * k.sp * d;
    if (k.sp) for (const s of this.stones) { const dx = k.x - s.x, dz = k.z - s.z, m = s.r + 0.16; if (Math.abs(dx) > m || Math.abs(dz) > m) continue; const q = Math.hypot(dx, dz); if (q < m && q > 1e-4) { k.x = s.x + (dx / q) * m; k.z = s.z + (dz / q) * m; k.x += ((k.lane > s.x ? 1 : -1) * k.sp * d) * 0.6; } }
    // (nobody steps on her: she is out from under a foot before it comes down, away from where it goes)
    for (const s of this.feet) { const dx = k.x - s.x - s.v * 0.12, dz = k.z - s.z, q = Math.hypot(dx, dz), m = s.r + 0.3; if (q < m && k.st !== 'sea') { const a = (dz < 0 ? -1 : 1) * Math.max(0.5, Math.abs(dz) / (q || 1)), l = Math.hypot(dx, a * (q || 1)) || 1; k.x += clamp((dx / l) * (m - q), -5 * d, 5 * d); k.z += clamp((a * (q || 1) / l) * (m - q), -5 * d, 5 * d); } }
    // (and the last bit of the way out from under a wheel is hers: a wriggle to the side)
    if (this.held && this.swerve) { const q = this.quadAt(t), u = q ? (this.dir * (k.x - q.x)) / this.o.quad.speed : 9; if (u > -0.3 && u < 1.05) { const W = this.under(t, u, q).flatMap((z) => [z - QUAD.track * this.S, z + QUAD.track * this.S]), m = QUAD.tire * this.S + 0.7, free = (z) => W.every((w) => Math.abs(z - w) > m - 1e-3); if (!free(k.z) && !free(k.z + Math.cos(k.yaw) * k.sp * Math.max(0, u))) { let to = null; for (const w of W) for (const c of [-m, m]) if (free(w + c) && (to === null || Math.abs(w + c - k.z) < Math.abs(to - k.z))) to = w + c; if (to !== null) k.z += clamp(to - k.z, -2.2 * d, 2.2 * d); k.wince = t + 0.3; } } }
    if (k.z < 1.1) { k.st = 'sea'; k.t = 0; k.amp = 1; k.when = t; this.reached++; this.wave = t; }
  }

  // Five gulls. Who is meant for one is taken on the open sand, away from the nest and from the machine; the others are missed, and it ends with its face in the beach
  gullStep(t) {
    for (const k of this.kids) {
      if (k.told || k.st !== 'run' || k.fear > t) continue; const N = this.o.nest, from = N.z - 7 - ((k.w * 3) % (N.z * 0.3)); let hit = k.fate === 'gull', go = hit && k.z < from && k.z > 13;
      if (k.near === 'gull') { const c = this.cues[this.shy]; go = c !== undefined && t > c && k.z > 13 && k.z < N.z - 6; if (go) this.shy++; }
      if (k.fate === 'last') { hit = false; go = k.z < N.z * 0.8 && k.z > 14 && !k.rest; }
      if (!go || this.tq && Math.abs(t + HOVER + DIVE - this.tq) < 1.6 && Math.abs(k.z - 7 - this.zq) < 6) continue;
      const g = this.gulls.find((q) => q.st === 'patrol' && t - q.t > 0.8); if (!g) continue; k.told = true; g.st = 'hover'; g.t = t; g.kid = k.i; g.hit = hit; g.how = k.fate === 'last' || (k.w * 10) % 1 < 0.6 ? 'plant' : 'skim';
    }
    for (const g of this.gulls) {
      const u = t - g.t, k = this.kids[g.kid];
      if (g.st === 'hover' && u >= HOVER) { if (k.st !== 'run' && k.st !== 'duck') { g.st = 'rise'; g.t = t; g.hit = false; continue; } g.st = 'dive'; g.t = t; const f = k.sp * DIVE, s = (k.w * 17) % 1 < 0.5 ? 1 : -1; g.sx = k.x + Math.sin(k.yaw) * f; g.sz = k.z + Math.cos(k.yaw) * f; if (!g.hit) { g.sx += Math.sin(k.yaw) * 0.75 + Math.cos(k.yaw) * 0.62 * s; g.sz += Math.cos(k.yaw) * 0.75 - Math.sin(k.yaw) * 0.62 * s; } }
      else if (g.st === 'dive' && u >= DIVE) { g.t = t; if (g.hit && (k.st === 'run' || k.st === 'duck') && k.z > 3) { g.st = 'rise'; k.st = 'up'; k.t = 0; k.by = 'gull'; this.lost++; } else { if (g.hit) k.fate = 'run'; g.hit = false; g.st = g.how; if (k.st === 'run') k.yaw += (k.w % 1 < 0.5 ? 1 : -1) * 0.5; } }
      else if (g.st === 'rise' && u >= 2.4) { if (g.hit) k.st = 'lost'; g.st = 'patrol'; g.t = t; }
      else if (g.st === 'plant' && u >= 3.7) { g.st = 'flush'; g.t = t; } else if (g.st === 'skim' && u >= 1.5) { g.st = 'rise'; g.t = t; } else if (g.st === 'flush' && u >= 5) { g.st = 'patrol'; g.t = t; }
    }
  }
  crabStep(t) {
    for (const k of this.kids) { if (k.burrow < 0 || k.met || k.st !== 'run') continue; const c = this.crabs[k.burrow]; if (Math.hypot(k.x - c.hx, k.z - c.hz) < 4.2) { k.met = true; c.st = 'peek'; c.t = t; c.kid = k.i; c.hit = k.fate === 'crab'; } }
    for (const c of this.crabs) {
      if (c.st === 'hidden') continue; const u = t - c.t, k = this.kids[c.kid], dx = k.x - c.x, dz = k.z - c.z, L = Math.hypot(dx, dz) || 1;
      if (c.st === 'peek') { if (u >= 0.6) { c.st = 'threat'; c.t = t; k.fear = t + (c.hit ? 2.8 : 0.9); } }
      else if (c.st === 'threat') { if (u >= 0.8) { c.st = 'charge'; c.t = t; c.dx = dx / L; c.dz = dz / L; } }
      else if (c.st === 'charge') {
        const q = Math.min(1, u * 5) * 3.6 * STEP; if (c.hit) { c.dx = dx / L; c.dz = dz / L; } c.x += c.dx * q; c.z += c.dz * q;
        if (c.hit && L < 0.4 && (k.st === 'run' || k.st === 'duck')) { k.st = 'drag'; k.t = 0; k.by = 'crab'; this.lost++; c.st = 'drag'; c.t = t; }
        else if (u > (c.hit ? 2.8 : 0.85) || (c.hit && k.st !== 'run' && k.st !== 'duck')) { if (c.hit && k.fate === 'crab') { k.fate = 'run'; k.fear = 0; } c.st = 'tumble'; c.t = t; }
      } else if (c.st === 'tumble') { if (u < 0.4) { c.x += c.dx * 1.6 * STEP; c.z += c.dz * 1.6 * STEP; } if (u >= 2.1) { c.st = 'huff'; c.t = t; } }
      else if (c.st === 'huff') { if (u >= 1.25) { c.st = 'retreat'; c.t = t; } }
      else { const hx = c.hx - c.x, hz = c.hz - c.z, D = Math.hypot(hx, hz), v = (c.st === 'drag' ? 1.9 : 2.3) * STEP; if (D > v) { c.x += (hx / D) * v; c.z += (hz / D) * v; } else { c.x = c.hx; c.z = c.hz; } if (c.st === 'drag') { k.x = c.x; k.z = c.z; } if (D < 0.15) { if (c.st === 'drag') k.st = 'lost'; c.st = 'hidden'; c.t = t; } }
    }
  }
}
