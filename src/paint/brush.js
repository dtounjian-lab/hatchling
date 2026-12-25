// The brush, and the eleven patterns it paints: plain canvas work, so that it runs on the title screen and in a worker alike.
// What the three channels mean, and what is done with them: shellArt.js.
import { mulberry32 } from '../core/util.js';

// ---------------------------------------------------------------- the brush
// Painted looking straight down on her: x to her side, y toward her head. The margin of the shell is the ellipse
// x = 0.816, y = 1. SPAN leaves room around it for the edge that turns under.
const HW = 0.816, SPAN = 0.47;
const INK = { a: [0, 0], b: [255, 0], c: [0, 255] };
const TAU = Math.PI * 2;

class Brush {
  constructor(size, seed) {
    this.S = size; this.r = mulberry32(seed);
    const mk = (fill) => {
      const c = typeof document === 'undefined' ? new OffscreenCanvas(size, size) : document.createElement('canvas'); c.width = c.height = size;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.fillStyle = fill; x.fillRect(0, 0, size, size);
      x.setTransform((SPAN / HW) * size, 0, 0, -SPAN * size, size / 2, size / 2);
      x.lineCap = 'round'; x.lineJoin = 'round';
      return x;
    };
    this.c = mk('rgb(0,0,0)'); this.t = mk('rgb(128,128,128)');
  }
  R(a, b) { return a + (b - a) * this.r(); }
  col(ink, a = 1) { const k = INK[ink]; return `rgba(${k[0]},${k[1]},0,${a})`; }
  // the wash under everything: broad, overlapping strokes, no two as thick
  wash(n = 260) {
    const t = this.t;
    for (let i = 0; i < n; i++) {
      const x = this.R(-1, 1), y = this.R(-1.1, 1.1), a = Math.atan2(y, x) + Math.PI / 2 + this.R(-0.5, 0.5), l = this.R(0.08, 0.26), v = this.r() < 0.5 ? 0 : 255;
      t.strokeStyle = `rgba(${v},${v},${v},${this.R(0.03, 0.1)})`; t.lineWidth = this.R(0.02, 0.08);
      t.beginPath(); t.moveTo(x - Math.cos(a) * l, y - Math.sin(a) * l); t.quadraticCurveTo(x + this.R(-0.05, 0.05), y + this.R(-0.05, 0.05), x + Math.cos(a) * l, y + Math.sin(a) * l); t.stroke();
    }
  }
  // One stroke of a loaded brush along pts. w: width, or a function of 0..1 along it. Its edges tremble a little, and the hairs show
  stroke(pts, w, ink, { alpha = 1, wob = 0.05, hairs = 1, tone = 0 } = {}) {
    const n = Math.max(8, pts.length * 5), P = [], W = typeof w === 'function' ? w : () => w;
    for (let i = 0; i <= n; i++) P.push(spline(pts, i / n));
    const L = [], Q = []; let ph = this.R(0, 9);
    for (let i = 0; i <= n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d;
      const h = (W(i / n) / 2) * (1 + wob * Math.sin(i * 0.9 + ph) + wob * this.R(-1, 1));
      L.push([P[i][0] + nx * h, P[i][1] + ny * h]); Q.push([P[i][0] - nx * h, P[i][1] - ny * h]);
    }
    const shape = (x) => { x.beginPath(); smooth(x, L, true); smooth(x, Q.slice().reverse(), false); x.closePath(); };
    this.c.fillStyle = this.col(ink, alpha); shape(this.c); this.c.fill();
    const wm = W(0.5), t = this.t;
    if (tone) { t.fillStyle = tone > 0 ? `rgba(255,255,255,${tone})` : `rgba(0,0,0,${-tone})`; shape(t); t.fill(); }
    if (!hairs || wm < 0.012) return;
    const m = Math.min(16, Math.round((wm / 0.008) * hairs));
    for (let k = 0; k < m; k++) {
      const o = this.R(-0.46, 0.46), i0 = Math.floor(this.R(0, 0.35) * n), i1 = Math.floor(this.R(0.6, 1) * n), v = this.r() < 0.55 ? 255 : 0;
      t.strokeStyle = `rgba(${v},${v},${v},${this.R(0.08, 0.26)})`; t.lineWidth = this.R(0.002, 0.006);
      t.beginPath();
      for (let i = i0; i <= i1; i++) { const x = L[i][0] + (Q[i][0] - L[i][0]) * (o + 0.5), y = L[i][1] + (Q[i][1] - L[i][1]) * (o + 0.5); if (i === i0) t.moveTo(x, y); else t.lineTo(x, y); }
      t.stroke();
    }
  }
  // a filled shape with an uneven, painted edge. pts: its outline
  blob(pts, ink, { alpha = 1, tone = 0 } = {}) {
    for (const [x, st] of [[this.c, this.col(ink, alpha)], tone ? [this.t, tone > 0 ? `rgba(255,255,255,${tone})` : `rgba(0,0,0,${-tone})`] : []]) {
      if (!x) continue;
      x.fillStyle = st; x.beginPath(); smooth(x, [...pts, pts[0], pts[1]], true); x.closePath(); x.fill();
    }
  }
  dot(x, y, r, ink, o = {}) {
    const pts = [], n = 9, p = this.R(0, 9), e = o.wob ?? 0.1;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + p, q = r * (1 + this.R(-e, e)); pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); }
    this.blob(pts, ink, o);
    // (a drop of paint stands a little proud: light on one side, shade on the other)
    if (r > 0.012 && !o.flat) { const t = this.t; for (const [v, s] of [[255, 1], [0, -1]]) { t.fillStyle = `rgba(${v},${v},${v},0.16)`; t.beginPath(); t.arc(x - r * 0.22 * s, y + r * 0.26 * s, r * 0.6, 0, TAU); t.fill(); } }
  }
  ring(x, y, r, w, ink, o = {}) { const a0 = this.R(0, TAU), pts = []; for (let i = 0; i <= 22; i++) { const a = a0 + (i / 21) * TAU, q = r * (1 + this.R(-0.012, 0.012)); pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); } this.stroke(pts, w, ink, o); }
  finish() {
    const S = this.S, c = this.c.getImageData(0, 0, S, S), t = this.t.getImageData(0, 0, S, S).data, d = c.data;
    for (let i = 0; i < d.length; i += 4) { d[i + 2] = t[i]; d[i + 3] = 255; }
    this.c.putImageData(c, 0, 0);
    return this.c.canvas;
  }
}
function spline(p, u) {
  const n = p.length - 1, f = Math.min(n - 1e-6, Math.max(0, u * n)), i = Math.floor(f), t = f - i, a = p[Math.max(0, i - 1)], b = p[i], c = p[Math.min(n, i + 1)], d = p[Math.min(n, i + 2)], o = [];
  for (let k = 0; k < 2; k++) o[k] = 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
  return o;
}
function smooth(x, p, move) {
  if (move) x.moveTo(p[0][0], p[0][1]); else x.lineTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length - 1; i++) x.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
  x.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
}
const polar = (x, y, a, r) => [x + Math.cos(a) * r, y + Math.sin(a) * r];
const taper = (w, a = 0.15, b = 0.15) => (u) => w * Math.min(1, u / a + 0.12, (1 - u) / b + 0.12);

// ---------------------------------------------------------------- eleven patterns
const PAINT = {
  // scalloped waves, row over row, foam on every crest
  waves(B) {
    const r = 0.235, dy = 0.118;
    let row = 0;
    for (let y = 1.12; y > -1.35; y -= dy, row++) for (let x = -1.1 + (row % 2 ? r : 0); x < 1.2; x += r * 2) {
      const cx = x + B.R(-0.006, 0.006), cy = y + B.R(-0.006, 0.006) - 0.06;
      B.dot(cx, cy, r * 0.99, 'a', { flat: true, wob: 0.012, tone: B.R(-0.12, 0.06) });
      for (const [q, w, ink] of [[0.9, 0.038, 'b'], [0.62, 0.024, 'b'], [0.37, 0.026, 'c']]) {
        const pts = []; for (let i = 0; i <= 10; i++) pts.push(polar(cx, cy, Math.PI * (0.02 + 0.96 * (i / 10)), r * q * (1 + B.R(-0.012, 0.012))));
        B.stroke(pts, taper(w, 0.06, 0.06), ink);
      }
      B.dot(cx, cy + r * 0.1, r * 0.13, 'b');
      for (let i = 0; i < 4; i++) if (B.r() < 0.6) { const p = polar(cx, cy, B.R(0.35, 2.8), r * B.R(0.7, 0.8)); B.dot(p[0], p[1], B.R(0.006, 0.013), 'c'); }
    }
  },
  hibiscus(B) {
    const leaf = (x, y, a, l) => {
      const p = [], n = 7; for (let i = 0; i <= n; i++) { const q = polar(x, y, a, (l * i) / n); p.push(polar(q[0], q[1], a + Math.PI / 2, Math.sin((i / n) * Math.PI) * l * 0.12)); }
      B.stroke(p, (u) => l * 0.42 * Math.pow(Math.sin(Math.min(1, u * 1.02 + 0.02) * Math.PI), 0.8) + 0.004, 'c', { alpha: 0.62, tone: -0.12 });
      B.stroke(p, 0.008, 'a', { hairs: 0 });
    };
    const flower = (x, y, s, a) => {
      for (let i = 0; i < 5; i++) {
        const b = a + (i / 5) * TAU, tip = polar(x, y, b, s), L = polar(x, y, b + 0.5, s * 0.86), R = polar(x, y, b - 0.5, s * 0.86), l2 = polar(x, y, b + 0.34, s * 0.42), r2 = polar(x, y, b - 0.34, s * 0.42);
        const wave = (p) => [p[0] + B.R(-0.05, 0.05) * s, p[1] + B.R(-0.05, 0.05) * s];
        B.blob([[x, y], l2, wave(L), wave(polar(x, y, b + 0.24, s * 1.03)), wave(tip), wave(polar(x, y, b - 0.24, s * 1.03)), wave(R), r2], 'b', { tone: i % 2 ? 0.1 : -0.1 });
        for (let k = -3; k <= 3; k++) B.stroke([polar(x, y, b + k * 0.05, s * 0.2), polar(x, y, b + k * 0.115, s * B.R(0.6, 0.86))], taper(s * 0.03, 0.1, 0.7), k % 2 ? 'a' : 'c', { alpha: 0.4, hairs: 0 });
      }
      B.dot(x, y, s * 0.2, 'a', { tone: -0.25 });
      const e = polar(x, y, a + 0.5, s * 0.72);
      B.stroke([[x, y], polar(x, y, a + 0.7, s * 0.4), e], s * 0.075, 'c');
      for (let i = 0; i < 9; i++) { const q = polar(e[0], e[1], B.R(0, TAU), s * B.R(0.05, 0.16)); B.dot(q[0], q[1], s * 0.036, 'c', { flat: true }); }
    };
    const F = [[0.02, 0.6, 0.27, 0.3], [-0.03, -0.04, 0.32, 1.1], [0.05, -0.7, 0.26, 2.0], [0.52, 0.27, 0.24, 0.7], [-0.52, 0.33, 0.24, 2.4], [0.54, -0.4, 0.24, 1.7], [-0.53, -0.38, 0.25, 0.1]];
    for (const [x, y, s] of F) for (let i = 0; i < 5; i++) leaf(x, y, B.R(0, 0.5) + (i / 5) * TAU, s * B.R(1.35, 1.7));
    for (const f of F) flower(...f);
    for (let i = 0; i < 60; i++) { const x = B.R(-0.8, 0.8), y = B.R(-1, 1); if (F.every((f) => Math.hypot(f[0] - x, f[1] - y) > f[2] * 1.15)) B.dot(x, y, B.R(0.006, 0.014), 'c'); }
  },
  sunburst(B) {
    const n = 18, cy = -0.02;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * TAU, k = i % 2, p0 = polar(0, cy, a, 0.2), p1 = polar(0, cy, a + 0.05, 0.62), p2 = polar(0, cy, a - 0.02, 1.25);
      B.stroke([p0, p1, p2], (u) => 0.03 + u * (k ? 0.24 : 0.2), 'b', { tone: k ? 0.05 : -0.04, wob: 0.035 });
      B.stroke([polar(0, cy, a, 0.3), polar(0, cy, a + 0.04, 0.66), polar(0, cy, a - 0.02, 1.2)], (u) => 0.01 + u * 0.075, 'c', { wob: 0.05 });
      const q = ((i + 1) / n) * TAU; for (let j = 0; j < 6; j++) { const z = polar(0, cy, q + 0.01, 0.36 + j * 0.13); B.dot(z[0], z[1], 0.011 + j * 0.0036, 'c'); }
    }
    B.dot(0, cy, 0.215, 'b', { wob: 0.02 }); B.ring(0, cy, 0.2, 0.02, 'a'); B.dot(0, cy, 0.15, 'c', { wob: 0.03 });
    for (let i = 0; i < 12; i++) { const z = polar(0, cy, (i / 12) * TAU, 0.176); B.dot(z[0], z[1], 0.012, 'a'); }
    const sp = []; for (let i = 0; i <= 26; i++) sp.push(polar(0, cy, i * 0.52, 0.012 + i * 0.0046)); B.stroke(sp, 0.017, 'b');
  },
  // wind you can see, a moon and eleven stars
  starry(B) {
    const eddies = [[-0.3, 0.28, 0.34, 1], [0.32, -0.12, 0.38, -1], [-0.26, -0.56, 0.28, 1], [0.38, 0.62, 0.22, 1]];
    const flow = (x, y) => { let vx = 0.55, vy = 0.25; for (const [ex, ey, s, d] of eddies) { const dx = x - ex, dy = y - ey, q = Math.exp(-(dx * dx + dy * dy) / (s * s)) * 6; vx += (-dy * d * q) / s; vy += (dx * d * q) / s; } const l = Math.hypot(vx, vy) || 1; return [vx / l, vy / l]; };
    for (let i = 0; i < 620; i++) {
      let x = B.R(-0.95, 0.95), y = B.R(-1.1, 1.1); const p = [[x, y]], n = 4 + Math.floor(B.r() * 4);
      for (let k = 0; k < n; k++) { const v = flow(x, y); x += v[0] * 0.034; y += v[1] * 0.034; p.push([x, y]); }
      const u = B.r(); B.stroke(p, taper(B.R(0.012, 0.024), 0.2, 0.3), u < 0.62 ? 'b' : u < 0.74 ? 'c' : 'a', { alpha: u < 0.62 ? B.R(0.35, 0.95) : u < 0.74 ? 0.55 : 1, hairs: 0.6, tone: B.R(-0.2, 0.2) });
    }
    const star = (x, y, s) => {
      for (let q = 3; q > 0; q--) for (let i = 0; i < 9 + q * 3; i++) { const a = (i / (9 + q * 3)) * TAU + B.R(-0.1, 0.1), r = s * (0.42 + q * 0.28); B.stroke([polar(x, y, a, r), polar(x, y, a + 0.22 / q + 0.16, r)], s * 0.13, 'c', { alpha: 1 - q * 0.17, hairs: 0 }); }
      B.dot(x, y, s * 0.42, 'c', { tone: 0.35 });
    };
    for (const s of [[0.02, 0.02, 0.1], [-0.55, 0.66, 0.085], [-0.6, -0.12, 0.1], [0.02, 0.5, 0.075], [0.62, 0.3, 0.09], [0.62, -0.42, 0.095], [0.1, -0.55, 0.08], [-0.55, -0.62, 0.075], [0.24, -0.88, 0.08], [-0.14, -0.9, 0.06], [0.1, 0.9, 0.075]]) star(...s);
    star(-0.2, 0.74, 0.0001);
    B.dot(0.34, 0.66, 0.15, 'c', { wob: 0.03, tone: 0.2 }); B.dot(0.4, 0.69, 0.125, 'b', { wob: 0.03, flat: true, tone: -0.1 });
  },
  coral(B) {
    const grow = (x, y, a, l, w, d) => {
      const p = [[x, y]]; let q = a; const n = 4;
      for (let i = 0; i < n; i++) { q += B.R(-0.2, 0.2); x += (Math.cos(q) * l) / n; y += (Math.sin(q) * l) / n; p.push([x, y]); }
      B.stroke(p, (u) => w * (1 - 0.34 * u), 'b', { tone: d % 2 ? 0.06 : -0.08 });
      if (d <= 0 || w < 0.013) { B.dot(x, y, w * 0.95, 'c'); return; }
      B.dot(x, y, w * 0.36, 'b', { flat: true });
      const k = B.r() < 0.4 ? 3 : 2; for (let i = 0; i < k; i++) grow(x, y, q + (i - (k - 1) / 2) * B.R(0.62, 0.92), l * B.R(0.72, 0.86), w * 0.7, d - 1);
    };
    const n = 9; for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TAU + 0.18, x = Math.cos(a) * HW * 1.06, y = Math.sin(a) * 1.06; grow(x, y, Math.atan2(-y, -x) + B.R(-0.15, 0.15), B.R(0.24, 0.3), 0.074, 4); }
    for (let i = 0; i < 46; i++) { const a = B.R(0, TAU), q = Math.sqrt(B.r()) * 0.97, x = Math.cos(a) * HW * q, y = Math.sin(a) * q, r = B.R(0.01, 0.028); B.ring(x, y, r, 0.006, 'c', { hairs: 0 }); if (r > 0.018) B.dot(x - r * 0.3, y + r * 0.3, r * 0.18, 'c', { flat: true }); }
  },
  mandala(B) {
    const petal = (a, r0, r1, w, ink, o) => { const m = polar(0, 0, a, (r0 + r1) / 2), e = (q, s) => { const p = polar(0, 0, a, q); return polar(p[0], p[1], a + Math.PI / 2, s); }; B.blob([polar(0, 0, a, r0), e(r0 + (r1 - r0) * 0.3, w * 0.8), e(r0 + (r1 - r0) * 0.62, w), polar(0, 0, a, r1), polar(0, 0, a, r1), e(r0 + (r1 - r0) * 0.62, -w), e(r0 + (r1 - r0) * 0.3, -w * 0.8)], ink, o); return m; };
    B.t.save(); B.c.save();
    for (const x of [B.c, B.t]) x.scale(0.9, 1.08); // (it stretches with her)
    const dots = (n, r, s, ink, ph = 0) => { for (let i = 0; i < n; i++) { const p = polar(0, 0, ((i + ph) / n) * TAU + Math.PI / 2, r); B.dot(p[0], p[1], s * B.R(0.92, 1.08), ink); } };
    const fan = (n, r0, r1, w, ink, ph = 0, o = {}) => { for (let i = 0; i < n; i++) petal(((i + ph) / n) * TAU + Math.PI / 2, r0, r1, w, ink, { tone: i % 2 ? 0.07 : -0.05, ...o }); };
    fan(24, 0.7, 1.03, 0.09, 'b'); fan(24, 0.74, 0.95, 0.05, 'a'); fan(24, 0.78, 0.9, 0.022, 'c'); dots(24, 0.96, 0.016, 'c', 0.5);
    B.ring(0, 0, 0.685, 0.03, 'c'); dots(36, 0.735, 0.012, 'c', 0.5);
    fan(12, 0.34, 0.66, 0.1, 'b', 0.5); fan(12, 0.36, 0.6, 0.066, 'c', 0.5, { alpha: 0.75 }); fan(12, 0.38, 0.52, 0.034, 'a', 0.5); dots(12, 0.6, 0.024, 'c', 0); dots(12, 0.53, 0.016, 'b', 0); dots(12, 0.475, 0.011, 'c', 0);
    B.ring(0, 0, 0.33, 0.026, 'b'); dots(24, 0.33, 0.009, 'c');
    fan(8, 0.06, 0.29, 0.062, 'c'); fan(8, 0.08, 0.23, 0.036, 'b'); fan(8, 0.1, 0.3, 0.02, 'b', 0.5); dots(8, 0.27, 0.015, 'c', 0.5);
    B.dot(0, 0, 0.075, 'b'); B.dot(0, 0, 0.042, 'c'); B.dot(0, 0, 0.018, 'a');
    B.t.restore(); B.c.restore();
  },
  // two of them, circling
  koi(B) {
    for (const [x, y, n] of [[0.02, 0.0, 7], [0.5, 0.78, 3], [-0.52, -0.76, 3]]) for (let i = 1; i <= n; i++) { const pts = [], a0 = B.R(0, TAU), l = B.R(3.2, 5.4); for (let k = 0; k <= 14; k++) pts.push(polar(x, y, a0 + (k / 14) * l, i * 0.14 + B.R(-0.004, 0.004))); B.stroke(pts, taper(0.014, 0.2, 0.2), 'c', { alpha: 0.55, hairs: 0 }); }
    const fish = (ph, flip) => {
      const P = (u, off = 0) => { const a = ph + u * 2.35, r = 0.47 + off; return [Math.cos(a) * r * 0.92, Math.sin(a) * r * 1.22]; };
      const w = (u) => 0.315 * Math.pow(Math.sin(Math.min(1, 0.1 + u * 0.93) * Math.PI), 0.66) * (1 - 0.62 * u) + 0.012;
      // tail, then fins, under the body
      const veil = (at, dirs, l, k) => { const o = P(at); for (const d of dirs) { const q = P(at + 0.05), b = Math.atan2(q[1] - o[1], q[0] - o[0]) + d; B.stroke([o, polar(o[0], o[1], b, l * 0.5), polar(o[0], o[1], b + 0.18 * Math.sign(d || 1), l)], (u) => 0.012 + k * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, u * 0.97 + 0.02), 1.5)), 0.8), 'c', { alpha: 0.86, hairs: 1.6 }); } };
      veil(0.88, [-0.46, 0.46, 0], 0.34, 0.12); veil(0.28, [0.95], 0.3, 0.13); veil(0.28, [-0.95], 0.3, 0.13); veil(0.6, [0.7], 0.17, 0.07); veil(0.6, [-0.7], 0.17, 0.07);
      const body = []; for (let i = 0; i <= 12; i++) body.push(P(i / 12)); B.stroke(body, w, 'b', { wob: 0.012, tone: 0.12, hairs: 0.5 });
      for (let i = 2; i < 24; i++) for (let k = -2; k <= 2; k++) { const u = i / 26, o = (k / 2.6) * w(u) * 0.46; if (Math.abs(o) < w(u) * 0.42) { const p = P(u, o); B.ring(p[0], p[1], 0.017, 0.004, 'a', { alpha: 0.35, hairs: 0 }); } }
      for (const [u, o, s] of [[0.2, 0.2, 0.085], [0.44, -0.15, 0.07], [0.66, 0.1, 0.045]]) { const p = P(u, o * w(u)); B.dot(p[0], p[1], s, 'c', { wob: 0.28 }); B.dot(p[0] + 0.03, p[1] - 0.02, s * 0.6, 'c', { wob: 0.3, flat: true }); }
      for (const s of [-1, 1]) { const p = P(0.075, s * w(0.075) * 0.33); B.dot(p[0], p[1], 0.017, 'a', { tone: -0.5, flat: true }); }
      const spine = []; for (let i = 0; i <= 8; i++) spine.push(P(0.22 + i * 0.065)); B.stroke(spine, taper(0.022, 0.3, 0.5), 'a', { alpha: 0.6 });
    };
    fish(0.55); fish(0.55 + Math.PI);
    for (let i = 0; i < 34; i++) { const a = B.R(0, TAU), q = B.R(0.8, 1), p = [Math.cos(a) * HW * q, Math.sin(a) * q]; B.dot(p[0], p[1], B.R(0.008, 0.018), 'c'); }
  },
  peacock(B) {
    const f = [];
    for (let row = 6; row >= 0; row--) { const r = 0.12 + row * 0.155, n = 7 + row * 4; for (let i = 0; i < n; i++) f.push([((i + (row % 2) * 0.5) / n) * TAU, r, 0.155 + row * 0.006]); }
    for (const [a, r, s] of f) {
      const c = [Math.cos(a) * r * 0.87, Math.sin(a) * r * 1.07 - 0.02], d = Math.atan2(c[1] + 0.02, c[0]), e = (q, o) => { const p = polar(c[0], c[1], d, q * s); return polar(p[0], p[1], d + Math.PI / 2, o * s); };
      const drop = (k, sh = 0) => [e(-1.1 * k + sh, 0), e(-0.5 * k + sh, 0.34 * k), e(0.2 * k + sh, 0.56 * k), e(0.72 * k + sh, 0.4 * k), e(0.92 * k + sh, 0), e(0.72 * k + sh, -0.4 * k), e(0.2 * k + sh, -0.56 * k), e(-0.5 * k + sh, -0.34 * k)];
      B.blob(drop(1.08), 'a', { tone: -0.3 });
      for (let i = -6; i <= 6; i++) B.stroke([e(-0.9, 0), e(0.0, i * 0.075), e(0.86 - Math.abs(i) * 0.05, i * 0.1)], 0.009, i % 2 ? 'a' : 'b', { alpha: 0.75, hairs: 0, tone: i % 2 ? 0.2 : 0 });
      B.blob(drop(0.62, 0.22), 'c', { tone: 0.05 }); B.blob(drop(0.46, 0.24), 'b', { tone: -0.05 }); B.blob(drop(0.24, 0.32), 'a', { tone: -0.4 });
      const g = e(0.46, 0.08); B.dot(g[0], g[1], s * 0.05, 'c', { flat: true });
    }
    B.dot(0, -0.02, 0.085, 'b'); B.dot(0, -0.02, 0.045, 'c');
  },
  tiger(B) {
    for (const s of [-1, 1]) for (let i = 0; i < 11; i++) {
      const y = 0.94 - i * 0.19 + (s > 0 ? 0.05 : -0.04), x0 = s * HW * 1.12, x1 = s * B.R(0.05, 0.2), sag = B.R(-0.16, -0.06), k = 0.5 * Math.cos(y * 1.2);
      const p = [[x0, y * 1.02], [s * 0.6, y + sag * 0.4 + B.R(-0.03, 0.03)], [s * 0.36, y + sag + B.R(-0.03, 0.03)], [x1, y + sag * 1.3 - 0.02]];
      B.stroke(p, (u) => 0.012 + (0.088 + 0.03 * k) * Math.pow(1 - u, 0.7) * (0.82 + 0.3 * Math.sin(u * 9 + i)), 'b', { wob: 0.1 });
      if (i % 2 === 0) B.stroke([[x0, y - 0.085], [s * 0.66, y - 0.1 + sag * 0.3], [s * 0.5, y - 0.09 + sag * 0.7]], (u) => 0.006 + 0.04 * (1 - u), 'b', { wob: 0.1 });
      B.stroke(p.map(([a, b]) => [a, b + 0.066]), taper(0.017, 0.1, 0.5), 'c', { alpha: 0.75 });
    }
    for (let i = 0; i < 7; i++) { const y = 0.8 - i * 0.26; B.stroke([[B.R(-0.02, 0.02), y + 0.09], [B.R(-0.035, 0.035), y], [B.R(-0.02, 0.02), y - 0.08]], taper(0.05, 0.4, 0.4), 'b', { wob: 0.12 }); }
  },
  // an eight-pointed star of diamonds, the way they are sewn
  quilt(B) {
    const n = 8, u = 0.172, half = Math.PI / n;
    for (const x of [B.c, B.t]) { x.save(); x.scale(0.93, 1.12); }
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + half, e1 = polar(0, 0, a - half, u), e2 = polar(0, 0, a + half, u);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
        const p = (s, t) => [e1[0] * (i + s) + e2[0] * (j + t), e1[1] * (i + s) + e2[1] * (j + t)], g = 0.055, m = (i + j) % 4;
        const q = [p(g, g), p(1 - g, g), p(1 - g, 1 - g), p(g, 1 - g)], ink = ['b', 'c', 'a', 'b'][m];
        const w = q.map(([x, y]) => [x + B.R(-0.003, 0.003), y + B.R(-0.003, 0.003)]);
        for (const [x, st] of [[B.c, B.col(ink, m === 3 ? 0.55 : 1)], [B.t, `rgba(${m === 2 ? 0 : 255},${m === 2 ? 0 : 255},${m === 2 ? 0 : 255},${B.R(0.02, 0.2)})`]]) { x.fillStyle = st; x.beginPath(); w.forEach(([X, Y], l) => (l ? x.lineTo(X, Y) : x.moveTo(X, Y))); x.closePath(); x.fill(); }
        // (the stitches)
        for (let l = 0; l < 4; l++) for (let z = 0.16; z < 0.9; z += 0.2) { const A = q[l], C = q[(l + 1) % 4], M = p(0.5, 0.5), o = (v, h) => A[h] + (C[h] - A[h]) * v, s = (v) => [o(v, 0) + (M[0] - o(v, 0)) * 0.2, o(v, 1) + (M[1] - o(v, 1)) * 0.2]; B.stroke([s(z), s(z + 0.1)], 0.0055, m === 1 ? 'b' : 'c', { hairs: 0, alpha: 0.8 }); }
      }
    }
    for (const x of [B.c, B.t]) x.restore();
  },
  splash(B) {
    const throwPaint = (x, y, s, ink) => {
      const pts = [], n = 22, spikes = []; for (let i = 0; i < n; i++) { const a = (i / n) * TAU, k = B.r() < 0.34 ? B.R(1.25, 1.75) : B.R(0.72, 0.95); pts.push(polar(x, y, a, s * k)); if (k > 1.2) spikes.push([a, k]); }
      B.blob(pts, ink, { tone: 0.05 });
      for (const [a, k] of spikes) { const e = polar(x, y, a, s * k * B.R(1.1, 1.5)); B.stroke([polar(x, y, a, s * 0.7), e], (u) => s * (0.2 - 0.15 * u), ink, { hairs: 0 }); B.dot(e[0], e[1], s * B.R(0.06, 0.13), ink); const f = polar(x, y, a + B.R(-0.05, 0.05), s * k * B.R(1.6, 2.4)); B.dot(f[0], f[1], s * B.R(0.03, 0.09), ink); }
      const t = B.t; t.strokeStyle = 'rgba(255,255,255,0.3)'; t.lineWidth = s * 0.07; t.beginPath(); t.arc(x, y, s * 0.55, 1.9, 3.1); t.stroke();
    };
    const at = [[-0.3, 0.52, 0.2, 'b'], [0.34, 0.26, 0.23, 'c'], [-0.26, -0.12, 0.17, 'c'], [0.2, -0.42, 0.24, 'b'], [-0.42, -0.6, 0.17, 'b'], [0.12, 0.8, 0.12, 'c'], [0.62, -0.16, 0.12, 'b'], [-0.62, 0.16, 0.13, 'b'], [0.05, 0.12, 0.11, 'b'], [-0.04, -0.82, 0.14, 'c'], [0.52, 0.66, 0.1, 'b'], [0.56, -0.62, 0.11, 'c'], [-0.62, 0.7, 0.08, 'c']];
    for (const a of at) throwPaint(...a);
    for (let i = 0; i < 230; i++) { const q = B.r(); B.dot(B.R(-0.9, 0.9), B.R(-1.05, 1.05), 0.004 + 0.02 * q * q * q, B.r() < 0.5 ? 'b' : 'c'); }
    for (let i = 0; i < 9; i++) { const x = B.R(-0.7, 0.7), y = B.R(-0.8, 0.8), a = B.R(0, TAU); B.stroke([[x, y], polar(x, y, a, 0.2), polar(x, y, a + 0.5, 0.42), polar(x, y, a + 0.35, 0.62)], (u) => 0.004 + 0.011 * Math.abs(Math.sin(u * 7 + i)), i % 2 ? 'b' : 'c', { hairs: 0 }); }
  },
};

export function paintMask(id, size = 1024) {
  const B = new Brush(size, 1701 + (1 + Object.keys(PAINT).indexOf(id)) * 97);
  B.wash();
  if (PAINT[id]) PAINT[id](B);
  return B.finish();
}
