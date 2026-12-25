// Where the river of the race runs. Pure numbers: nothing here draws, and nothing needs a screen, so the same file is
// used by the game, by the robots and by the check that measures the whole course against the rocks and the seabed.
//
// One closed loop round the reef garden, and a second, shorter stream that leaves it before the stone arch and joins
// again behind it. A stream is a list of places one stride apart: where its middle is, which way it runs, how wide it
// is to either side (w), how high (h), how sharply it bends. Inside it a place is told by three numbers: s (how far
// along), u (across, -1 at the left bank, 1 at the right) and v (-1 at the bottom, 1 at the top).
import * as THREE from 'three';
import { groundHeight } from '../world/terrain.js';
import { smoothstep, wrapAngle } from '../core/util.js';

// [x, y, z, half width, half height]. The sunlit straight with the line on it, the drop on the far side, round the
// boulder in the deep, back under the ledges, and then either over the wall (wide) or through the arch (short).
export const MAIN = [
  [-24, -4.0, -168, 5.8, 2.5],
  [0, -3.9, -166, 5.8, 2.5],
  [21, -3.9, -168, 5.8, 2.5],
  [35, -4.1, -180, 5.6, 2.5],
  [33, -4.2, -197, 5.4, 2.5],
  [24, -4.8, -211, 5.4, 2.5],
  [21, -8.2, -229, 5.4, 2.6],
  [30, -8.4, -246, 5.4, 2.6],
  [42, -8.2, -261, 5.4, 2.6],
  [43, -8.3, -279, 5.4, 2.6],
  [32, -8.8, -293, 5.6, 2.6],
  [15, -9.5, -294, 5.4, 2.6],
  [1, -9.9, -302, 5.4, 2.6],
  [-14, -10.1, -312, 5.4, 2.6],
  [-31, -9.7, -306, 5.4, 2.6],
  [-37, -9.2, -289, 5.4, 2.6],
  [-45, -8.2, -272, 5.6, 2.5],
  [-38, -6.4, -254, 5.6, 2.5],
  [-27.5, -4.4, -243.5, 5.6, 2.5],
  [-26.5, -4.4, -231, 5.6, 2.5],
  [-34.8, -4.5, -221.2, 5.6, 2.5],
  [-46.5, -4.9, -211.5, 5.6, 2.5],
  [-54, -5.0, -196, 5.6, 2.5],
  [-46, -4.5, -177, 5.6, 2.5],
];
// The short way, from the parting of the ways to where they meet again: how far across the big stream it begins and
// ends, and between those the places it goes through, in the order [x, y, z, half width, half height]
export const CUT = {
  mid: [
    [-46.4, -9.3, -254, 3.0, 1.8],
    [-46, -9.9, -245, 2.3, 1.2],
    [-46, -9.95, -238, 2.2, 1.0],
    [-46, -9.9, -231, 2.3, 1.2],
    [-46.4, -8.2, -221, 3.1, 1.9],
  ],
  from: -267, to: -205, // (the z where it leaves the big stream and where it is back in it)
};

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const lerp = (a, b, t) => a + (b - a) * t;

export class Stream {
  // pts: [x, y, z, w, h]; closed: a loop; lift: raise it wherever the seabed would stand in it
  constructor(pts, closed, { step = 1, lift = false } = {}) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), closed, 'centripetal');
    curve.arcLengthDivisions = 1200;
    this.closed = closed;
    this.len = curve.getLength();
    const n = this.n = Math.round(this.len / step);
    this.step = this.len / n;
    const N = closed ? n : n + 1;
    this.N = N;
    for (const k of ['x', 'y', 'z', 'tx', 'ty', 'tz', 'nx', 'nz', 'w', 'h', 'k', 'rise']) this[k] = new Float32Array(N);
    const m = pts.length - (closed ? 0 : 1);
    for (let i = 0; i < N; i++) {
      const u = i / n, t = curve.getUtoTmapping(u), f = t * m, i0 = Math.floor(f) % pts.length, i1 = closed ? (i0 + 1) % pts.length : Math.min(pts.length - 1, i0 + 1);
      let g = f - Math.floor(f); g = g * g * (3 - 2 * g);
      curve.getPoint(t, _a);
      this.x[i] = _a.x; this.y[i] = _a.y; this.z[i] = _a.z;
      this.w[i] = lerp(pts[i0][3], pts[i1][3], g); this.h[i] = lerp(pts[i0][4], pts[i1][4], g);
    }
    this.frames();
    if (lift) { this.clearBed(); this.frames(); }
  }
  // The bed is never quite flat: the river rides over whatever it does, a little above the sand from bank to bank
  clearBed(over = 0.45) {
    const { N } = this, need = new Float32Array(N), wide = new Float32Array(N), R = 7;
    for (let i = 0; i < N; i++) for (let u = -0.85; u < 0.9; u += 0.17) {
      const g = groundHeight(this.x[i] + this.nx[i] * this.w[i] * u, this.z[i] + this.nz[i] * this.w[i] * u);
      need[i] = Math.max(need[i], g + over + this.h[i] - this.y[i]);
    }
    for (let i = 0; i < N; i++) for (let j = -R; j <= R; j++) wide[i] = Math.max(wide[i], need[(i + j + N) % N]);
    for (let i = 0; i < N; i++) { let s = 0; for (let j = -R; j <= R; j++) s += wide[(i + j + N) % N]; this.y[i] += s / (2 * R + 1); }
  }
  // Directions and bends out of the places
  frames() {
    const { N, closed } = this, at = (i) => (closed ? (i + N) % N : Math.max(0, Math.min(N - 1, i)));
    for (let i = 0; i < N; i++) {
      const a = at(i - 1), b = at(i + 1);
      _b.set(this.x[b] - this.x[a], this.y[b] - this.y[a], this.z[b] - this.z[a]).normalize();
      this.tx[i] = _b.x; this.ty[i] = _b.y; this.tz[i] = _b.z;
      // (to her right, level: the river never banks, so its edges stay where the eye expects them)
      const l = Math.hypot(_b.x, _b.z) || 1;
      this.nx[i] = -_b.z / l; this.nz[i] = _b.x / l;
      this.rise[i] = Math.asin(_b.y);
    }
    // how much the heading turns per unit (positive: to the left, as her yaw grows), smoothed over a turtle's length or two
    const raw = new Float32Array(N), R = 4;
    for (let i = 0; i < N; i++) {
      const a = at(i - 1), b = at(i + 1);
      let d = Math.atan2(this.tx[b], this.tz[b]) - Math.atan2(this.tx[a], this.tz[a]);
      if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
      raw[i] = d / (Math.max(1, closed ? 2 : b - a) * this.step);
    }
    for (let i = 0; i < N; i++) { let s = 0; for (let j = -R; j <= R; j++) s += raw[at(i + j)]; this.k[i] = s / (2 * R + 1); }
  }
  wrap(s) { return this.closed ? ((s % this.len) + this.len) % this.len : Math.max(0, Math.min(this.len, s)); }
  // one of the lists, read between two places
  read(list, s) {
    const f = this.wrap(s) / this.step, i = Math.floor(f), g = f - i, N = this.N;
    const a = this.closed ? i % N : Math.min(i, N - 1), b = this.closed ? (i + 1) % N : Math.min(i + 1, N - 1);
    return list[a] + (list[b] - list[a]) * g;
  }
  // The point at s, `across` units to the right of the middle and `up` above it
  at(s, across = 0, up = 0, out = new THREE.Vector3()) {
    out.set(this.read(this.x, s), this.read(this.y, s) + up, this.read(this.z, s));
    if (across) { out.x += this.read(this.nx, s) * across; out.z += this.read(this.nz, s) * across; }
    return out;
  }
  dir(s, out = new THREE.Vector3()) { return out.set(this.read(this.tx, s), this.read(this.ty, s), this.read(this.tz, s)).normalize(); }
  heading(s) { return Math.atan2(this.read(this.tx, s), this.read(this.tz, s)); }
  // Where in the stream a point is. near: the s it was at a moment ago (looks only round there), or null (looks everywhere)
  locate(p, near, out) {
    const { N, step, closed } = this;
    let bi = 0, bd = 1e9;
    const try1 = (i) => { const dx = p.x - this.x[i], dz = p.z - this.z[i], dy = p.y - this.y[i], d = dx * dx + dz * dz + dy * dy * 0.4; if (d < bd) { bd = d; bi = i; } };
    if (near == null) for (let i = 0; i < N; i++) try1(i);
    else {
      const c = Math.round(near / step), R = Math.ceil(16 / step);
      for (let j = -R; j <= R; j++) { let i = c + j; if (closed) i = ((i % N) + N) % N; else if (i < 0 || i >= N) continue; try1(i); }
    }
    const dx = p.x - this.x[bi], dy = p.y - this.y[bi], dz = p.z - this.z[bi];
    const cp = Math.hypot(this.tx[bi], this.tz[bi]) || 1, along = (dx * this.tx[bi] + dz * this.tz[bi]) / cp;
    let s = bi * step + Math.max(-step, Math.min(step, along / cp));
    s = closed ? this.wrap(s) : Math.max(-6, Math.min(this.len + 6, s));
    out.s = s; out.i = bi;
    const w = this.read(this.w, s), h = this.read(this.h, s);
    out.across = (p.x - this.read(this.x, s)) * this.read(this.nx, s) + (p.z - this.read(this.z, s)) * this.read(this.nz, s);
    out.up = p.y - this.read(this.y, s);
    // (past either end of the short stream she is not in it, however near its middle)
    out.end = closed ? 0 : Math.max(0, -(bi * step + along), bi * step + along - this.len);
    out.w = w; out.h = h; out.u = out.across / w; out.v = out.up / h;
    // (nearly a box with round corners: at any depth the bank is where the ribbon of light says it is)
    out.r = Math.pow(out.u ** 4 + Math.min(4, Math.abs(out.v)) ** 4, 0.25) + out.end * 0.5;
    return out;
  }
}

// Both streams together, and where in them a turtle is
export class River {
  constructor() {
    const M = this.main = new Stream(MAIN, true, { lift: true }), o = {}, p = new THREE.Vector3();
    this.len = M.len;
    // (the short stream leaves the big one and comes back to it along the big one's own direction: nobody meets a corner)
    const find = (z) => { let b = 0, bd = 1e9; for (let i = 0; i < M.N; i++) { const d = Math.abs(M.z[i] - z) + (M.x[i] < -32 ? 0 : 1e3); if (d < bd) { bd = d; b = i; } } return b * M.step; };
    const a = find(CUT.from), b = find(CUT.to), end = (s, ac, w) => { M.at(s, ac, 0, p); return [p.x, p.y, p.z, w, 2.4]; };
    this.cut = new Stream([end(a - 5, 0.6, 4.6), end(a + 3, 1.4, 4.4), ...CUT.mid, end(b - 3, 1.4, 4.4), end(b + 5, 0.6, 4.6)], false);
    this.forkS = M.locate(this.cut.at(0), null, o).s; this.joinS = M.locate(this.cut.at(this.cut.len), null, o).s;
    this.saves = this.joinS - this.forkS - this.cut.len; // how much shorter the short way is
    // the quick water: a band that winds from side to side and leans into the bends. In the middle at the line, so it is
    // as near to the one as to the other. q: how far across its middle is
    const q = M.q = new Float32Array(M.N), raw = new Float32Array(M.N), R = 6, turn = (Math.PI * 2) / M.N;
    for (let i = 0; i < M.N; i++) raw[i] = M.w[i] * Math.max(-0.58, Math.min(0.58, (-Math.max(-1, Math.min(1, M.k[i] * 14)) * 0.34 + 0.3 * Math.sin(i * turn * 7 + 0.6) + 0.14 * Math.sin(i * turn * 12)) * smoothstep(4, 26, Math.min(i, M.N - i) * M.step)));
    for (let i = 0; i < M.N; i++) { let s = 0; for (let j = -R; j <= R; j++) s += raw[(i + j + M.N) % M.N]; q[i] = s / (2 * R + 1); }
    this._m = {}; this._c = {};
  }
  // st: { s, way: 0 the big stream or 1 the short one, near: null at first } is brought up to date for a turtle at p, and
  // given u, v, r (inside below 1), the stream it is in (st.S) with its own s there (st.at), and st.s: how far round the lap.
  // st.lean: where both would have it, which one it wants (above 0 the short one)
  locate(p, st) {
    const m = this.main.locate(p, st.near ?? null, this._m);
    st.near = m.s;
    let L = m, way = 0;
    if (m.s > this.forkS - 4 && m.s < this.joinS + 4) {
      const c = this.cut.locate(p, null, this._c), keep = 0.12;
      // (only its mouth is a way in: where they meet again, whoever is in the big one stays in it)
      if (c.r < m.r - (st.way === 1 ? -keep : keep) + (st.lean || 0) && (st.way === 1 || c.s < 26 || m.r > 1.2)) { L = c; way = 1; }
    }
    st.way = way; st.S = way ? this.cut : this.main;
    st.at = L.s; st.u = L.u; st.v = L.v; st.r = L.r; st.across = L.across; st.up = L.up; st.w = L.w; st.h = L.h;
    st.s = way ? this.forkS + (Math.max(0, Math.min(this.cut.len, L.s)) / this.cut.len) * (this.joinS - this.forkS) : m.s;
    return st;
  }
  // how much of the quick water there is at s: none where the ways part, or the long one would be the quicker
  quick(s) { return 1 - smoothstep(this.forkS - 16, this.forkS - 4, s) * (1 - smoothstep(this.joinS, this.joinS + 12, s)); }
  // in the mouth, looking the way of one of them is choosing it: the bend throws everybody toward the short one
  lean(st, yaw, pitch) {
    const at = st.near - this.forkS;
    if (!(at > -5 && at < 26)) return (st.lean = 0);
    const M = this.main, C = this.cut, hm = M.heading(st.near + 7), hc = C.heading(Math.max(0, at) + 7), d = wrapAngle(hc - hm), pm = M.read(M.rise, st.near + 7), pc = C.read(C.rise, Math.max(0, at) + 7);
    const side = wrapAngle(yaw - hm - d / 2) * Math.sign(d) * smoothstep(0.08, 0.3, Math.abs(d)) * 3 + (pm + pc - 2 * pitch) * 0.7;
    return (st.lean = Math.max(-0.6, Math.min(0.6, side)));
  }
}
