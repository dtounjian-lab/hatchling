// What can come over the lens between two places: a slide of sand, the foam of a wave, light through the water. Drawn by the PAGE, not by
// the graphics card's shaders: three pictures painted once behind the title and only ever moved and faded after that. The browser goes on
// moving them even while the game is too busy to draw, and nothing has to be built when one is wanted.
//   sand   falls over the lens from above, and runs on down and off it. Ragged at both ends, whole in the middle
//   foam   rushes up over the lens and slides back down
//   glare  soft light with the sun in its middle. Never plain white, and never all of the picture (TUNE.pass.glare)
import { TUNE } from '../tuning.js';
import { clamp, smoothstep, mulberry32 } from '../core/util.js';

const W = 1024, H = 1200;
const TALL = { sand: 1.72, foam: 2.1, glare: 1 };   // how many times as high as the window each picture stands (style.css has the same numbers)
const END = { sand: 0.2, foam: 0.255 };             // how much of its height each ragged end takes: just what hangs out when it is shut
const KINDS = ['sand', 'glare', 'foam'];            // (in this order: whoever presses Begin at once needs the sand, and only it)
const PLAIN = { sand: '#b99a72', foam: '#cfdde4', glare: '#8fc4d4' };
// How long the painter may work in a frame, in ms (0: not now). The game says so: while it finds out what this computer can do nothing is
// painted (it was taken for slower than it is, and got a smaller picture), and what is not wanted yet waits until the sea is loaded
let slice = () => 6; export const paintFor = (f) => { slice = f; };
const beat = () => new Promise((r) => { let d = false; const f = () => { if (!d) { d = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 60); });

// smooth noise that repeats, in a table: the painter asks for it a few million times
class Field {
  constructor(n, seed) { const r = mulberry32(seed); this.n = n; this.v = new Float32Array(n * n).map(() => r()); }
  at(x, y) {
    const n = this.n, X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const x0 = ((X % n) + n) % n, x1 = (x0 + 1) % n, y0 = (((Y % n) + n) % n) * n, y1 = ((((Y + 1) % n) + n) % n) * n, V = this.v;
    return (V[y0 + x0] * (1 - u) + V[y0 + x1] * u) * (1 - v) + (V[y1 + x0] * (1 - u) + V[y1 + x1] * u) * v;
  }
  sum(x, y, o = 4) { let s = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { s += this.at(x, y) * a; t += a; a *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 + 5.3; } return s / t; }
}
// cells of foam: how far the wall between two bubbles is (0 at the wall)
const cells = (n, seed) => { const r = mulberry32(seed), p = new Float32Array(n * n * 2).map(() => r()), o = [0]; return (x, y) => {
  const X = Math.floor(x), Y = Math.floor(y); let a = 9, b = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const q = ((((Y + j) % n) + n) % n) * n + ((((X + i) % n) + n) % n), dx = X + i + p[q * 2] - x, dy = Y + j + p[q * 2 + 1] - y, d = dx * dx + dy * dy;
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  o[0] = Math.sqrt(b) - Math.sqrt(a); return o;
}; };

// how solid the picture is at this height: 0 at its very ends, 1 in the whole middle
const body = (v, kind) => clamp(Math.min(v, 1 - v) / END[kind], 0, 1);

// (the painter's turn: how long it may work now)
const turn = async (kind) => { let ms; do await beat(); while (!(ms = slice(kind))); return ms; };

async function paint(kind, row, after) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), img = x.createImageData(W, H);
  let ms = await turn(kind), t = performance.now();
  for (let y = 0; y < H; y++) { row(img.data, y); if (performance.now() - t > ms) { ms = await turn(kind); t = performance.now(); } }
  x.putImageData(img, 0, 0);
  if (after) after(x);
  return c;
}

function sandPicture() {
  // Sand on its way down: soft sheets that slide over one another, grains at two sizes, chips of shell and a few crumbs in it. No long
  // threads: sand has none
  const F = new Field(64, 11), R = mulberry32(5), LIPS = 7, GAP = H / (LIPS - 1.5), lips = new Float32Array(LIPS * W);
  for (let i = 0; i < LIPS; i++) for (let x = 0; x < W; x++) lips[i * W + x] = i * GAP + (F.sum(x * 0.0062 + i * 9.7, i * 3.1, 2) - 0.5) * 260 + (F.at(x * 0.03 + i * 5, i * 7.7) - 0.5) * 16;
  let old = new Float32Array(W);
  return paint('sand', (D, y) => {
    const e = body(y / H, 'sand'), now = new Float32Array(W); for (let x = 0; x < W; x++) now[x] = R();
    for (let x = 0; x < W; x++) {
      // which sheet lies on top here (the nearest lip below), and how far this place is under the one above
      let d = 1e4, up = 1e4, k = 0;
      for (let i = 0; i < LIPS; i++) { const g = lips[i * W + x] - y; if (g >= 0) { if (g < d) { d = g; k = i; } } else if (-g < up) up = -g; }
      const big = F.sum(x * 0.0095 + k * 3, y * 0.0082 + k * 11, 3), lit = big - F.sum(x * 0.0095 + k * 3 - 0.03, y * 0.0082 + k * 11 - 0.11, 3), fine = F.at(x * 0.3, y * 0.27);
      // grains at two sizes: each lit by itself, and small heaps of them
      const l1 = Math.max(0, x - 1), g = now[x], g2 = (now[x] + now[l1] + old[x] + old[l1]) / 4, i = (y * W + x) * 4, speck = g > 0.993 ? 0.36 : g < 0.012 ? -0.34 : 0;
      const shade = 0.17 * Math.exp(-up / 34) + 0.1 * Math.exp(-up / 7), rim = 0.07 * Math.exp(-d / 12);
      const l = clamp(0.82 + (big - 0.5) * 0.34 + lit * 1.5 + (fine - 0.5) * 0.16 + (g2 - 0.5) * 0.36 + (g - 0.5) * 0.17 + speck + rim - shade, 0.18, 1.14);
      const dry = clamp(0.55 + (big - 0.5) * 1.3, 0, 1); // (the damp of it is grayer and browner)
      D[i] = (216 + 22 * dry) * l; D[i + 1] = (190 + 26 * dry) * l; D[i + 2] = (155 + 32 * dry) * l;
      // (at the ends the last sheet breaks up into tongues, and those into single grains)
      if (e >= 1) { D[i + 3] = 255; continue; }
      const n = F.sum(x * 0.012 + 31, y * 0.006, 4), a = smoothstep(0.1, 0.62, e * 1.35 - (n - 0.32) * 1.15 - (fine - 0.5) * 0.12);
      D[i + 3] = 255 * (a > 0.97 ? 1 : R() < a * 0.8 + e * e * 0.07 ? Math.min(1, 0.6 + a) : a * a * 0.55);
    }
    old = now;
  }, (x) => {
    const q = mulberry32(77), at = () => [q() * W, H * (END.sand * 0.62 + q() * (1 - END.sand * 1.24))];
    for (let i = 0; i < 150; i++) { // crumbs of damp sand: uneven little lumps, lit from above, with their shade under them
      const [cx, cy] = at(), r = 2.5 + q() * q() * q() * 15, n = 7, p = Array.from({ length: n }, (_, k) => { const a = k / n * 6.2832, l = r * (0.66 + q() * 0.5); return [Math.cos(a) * l, Math.sin(a) * l * 0.78]; });
      const blob = (dx, dy, m) => { x.beginPath(); for (let k = 0; k <= n; k++) { const a = p[k % n], b = p[(k + 1) % n], mx = (a[0] + b[0]) / 2 * m + dx, my = (a[1] + b[1]) / 2 * m + dy; if (!k) x.moveTo(mx, my); else x.quadraticCurveTo(a[0] * m + dx, a[1] * m + dy, mx, my); } x.fill(); };
      x.save(); x.translate(cx, cy); x.filter = `blur(${(r * 0.22).toFixed(1)}px)`; x.fillStyle = 'rgba(66,44,24,0.42)'; blob(r * 0.12, r * 0.42, 1.08);
      x.filter = 'blur(0.8px)'; const g = x.createLinearGradient(0, -r, 0, r); g.addColorStop(0, 'rgba(214,186,146,0.92)'); g.addColorStop(1, 'rgba(142,112,78,0.9)'); x.fillStyle = g; blob(0, 0, 1); x.restore();
      x.fillStyle = 'rgba(70,46,26,0.5)'; for (let k = 0; k < r * 2; k++) x.fillRect(cx + (q() - 0.5) * r * 1.5, cy + (q() - 0.5) * r * 1.1, 1, 1); // (grains on it too)
      x.fillStyle = 'rgba(250,232,204,0.7)'; for (let k = 0; k < r * 2; k++) x.fillRect(cx + (q() - 0.5) * r * 1.4, cy - q() * r * 0.6, 1, 1);
    }
    for (let i = 0; i < 230; i++) { // shell: curved chips, white, cream, rose, a few gray
      const [cx, cy] = at(), r = 1.5 + q() * q() * 9, a = q() * 7, c = [[246, 238, 224], [238, 214, 188], [232, 190, 172], [150, 142, 138], [252, 248, 240]][Math.floor(q() * 5)];
      x.save(); x.translate(cx, cy); x.rotate(a);
      x.fillStyle = 'rgba(60,40,22,0.35)'; x.beginPath(); x.ellipse(0.8, 1.6, r, r * 0.55, 0, 0, 7); x.fill();
      x.fillStyle = `rgba(${c},0.95)`; x.beginPath(); x.moveTo(-r, 0); x.quadraticCurveTo(0, -r * (0.6 + q()), r, 0); x.quadraticCurveTo(r * 0.2, r * 0.42 * q(), -r, 0); x.fill();
      if (r > 5) { x.strokeStyle = 'rgba(150,110,84,0.4)'; x.lineWidth = 0.7; for (let k = -2; k <= 2; k++) { x.beginPath(); x.moveTo(0, r * 0.12); x.lineTo(k * r * 0.28, -r * 0.5); x.stroke(); } }
      x.restore();
    }
  });
}

// heaps of froth: how high the nearest round one stands here (1 on top of it, with a crease where two meet)
const heaps = (n, seed) => { const r = mulberry32(seed), p = new Float32Array(n * n * 3).map(() => r()); return (x, y) => {
  const X = Math.floor(x), Y = Math.floor(y); let h = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const q = ((((Y + j) % n) + n) % n) * n + ((((X + i) % n) + n) % n), dx = X + i + p[q * 3] - x, dy = Y + j + p[q * 3 + 1] - y, s = 0.5 + 0.44 * p[q * 3 + 2], v = s - (dx * dx + dy * dy) * 0.95; // (never wider than one place, or it would be cut off where the search ends)
    if (v > h) h = v;
  }
  return h;
}; };

function foamPicture() {
  // White water, seen from as near as it comes: a lace of bubbles over the green sea. Where much of it lies the holes are small and few, where
  // it thins out they grow, and toward the ends only threads are left. White all through, and what shade there is has the green of the water
  // in it: heaped up, with creases and a gray shade, it was taken for bare rock and sand
  const F = new Field(64, 23), h1 = heaps(16, 5), h2 = heaps(32, 6), net = cells(24, 4), net2 = cells(48, 9), net3 = cells(96, 12), net4 = cells(192, 15);
  const S = (x, y, o) => F.sum(x * 0.8 - y * 0.6, x * 0.6 + y * 0.8, o); // (turned a little: along the page the noise shows its squares)
  const lace = (d, most, soft) => smoothstep(most - soft, most + soft, d); // 1 in a hole, 0 in the wall round it
  return paint('foam', (D, y) => {
    const e = body(y / H, 'foam');
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, wx = (S(x * 0.0045, y * 0.003, 3) - 0.5) * 150, wy = (S(x * 0.0045 + 40, y * 0.003, 3) - 0.5) * 190, X = x + wx, Y = y + wy;
      // how much of it lies here: in long drifts, the way the wave runs, up the picture
      const n = S(X * 0.0066 + 3, Y * 0.0036, 3), m = S(X * 0.021 + 9, Y * 0.012, 2), t = clamp(e * 1.3 - 0.74 - (n - 0.5) * 2 - (m - 0.5) * 1.1, 0, 1);
      const a = lace(net((X + wx * 0.4) / 66, Y / 78)[0], 0.1 + t * 1.25, 0.07), b = lace(net2(X / 29, (Y + wy * 0.3) / 33)[0], 0.09 + t * 0.98, 0.09);
      const c = lace(net3(X / 12.5, Y / 13.5)[0], 0.12 + t * 0.72, 0.14), d = lace(net4(X / 5.6, Y / 5.8)[0], 0.3 + t * 0.4, 0.22);
      // (in a wide hole a thinner lace hangs, and in that a finer one)
      const thin = 1 - a * (0.42 + 0.58 * b * (0.55 + 0.45 * c)), k = clamp(thin * (1 - b * (1 - t) * 0.5) * (1 - c * 0.44 * (1.15 - t)) * (1 - d * 0.17), 0, 1);
      const high = h1(X / 170, Y / 200) + h2(X / 74, Y / 84) * 0.5, sh = clamp((1.05 - high) * 0.62 + (m - 0.5) * 0.4, 0, 0.6); // (soft, wide swellings: no edge anywhere)
      const deep = 0.92 + (n - 0.5) * 0.7;
      D[i] = 74 * deep * (1 - k) + (246 - 92 * sh) * k; D[i + 1] = 158 * deep * (1 - k) + (251 - 38 * sh) * k; D[i + 2] = 166 * deep * (1 - k) + (252 - 30 * sh) * k;
      D[i + 3] = e >= 1 ? 255 : 255 * clamp(k * smoothstep(0, 0.16, e) + smoothstep(0.62, 1, e) + smoothstep(0.2, 0.8, e) * 0.4, 0, 1);
    }
  }, (x) => {
    // loose bubbles that have caught the light
    const q = mulberry32(31);
    for (let i = 0; i < 620; i++) {
      const r = 1.4 + q() * q() * q() * 11, cx = q() * W, cy = H * (0.03 + q() * 0.94), v = Math.min(cy, H - cy) / H / END.foam; if (q() > 0.3 + v) continue;
      x.fillStyle = 'rgba(96,178,186,0.2)'; x.strokeStyle = `rgba(255,255,255,${0.5 + q() * 0.45})`; x.lineWidth = 0.8 + r * 0.1; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); x.stroke();
      x.fillStyle = 'rgba(255,255,255,0.9)'; x.beginPath(); x.arc(cx - r * 0.35, cy - r * 0.4, Math.max(0.6, r * 0.18), 0, 7); x.fill();
    }
  });
}

async function glarePicture() {
  await turn('glare');
  const c = document.createElement('canvas'); c.width = 768; c.height = 480;
  const x = c.getContext('2d'), R = mulberry32(8), cx = 384, cy = 215;
  let g = x.createRadialGradient(cx, cy, 10, cx, cy, 480);
  g.addColorStop(0, '#fff6dc'); g.addColorStop(0.16, '#f2f3dd'); g.addColorStop(0.42, '#a9dbe0'); g.addColorStop(0.75, '#5fa9c4'); g.addColorStop(1, '#3f86ab');
  x.fillStyle = g; x.fillRect(0, 0, 768, 480);
  x.filter = 'blur(5px)';
  for (let i = 0; i < 90; i++) {
    if (i % 6 === 5) await turn('glare');
    const a = R() * 6.2832, w = 0.006 + R() * 0.03, l = 260 + R() * 300, k = 0.05 + R() * 0.13;
    g = x.createRadialGradient(cx, cy, 30, cx, cy, l); g.addColorStop(0, `rgba(255,252,232,${k})`); g.addColorStop(1, 'rgba(255,252,232,0)');
    x.fillStyle = g; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a - w) * l, cy + Math.sin(a - w) * l); x.lineTo(cx + Math.cos(a + w) * l, cy + Math.sin(a + w) * l); x.fill();
  }
  return c;
}

export class Covers {
  constructor() {
    const box = (this.box = document.createElement('div')); box.id = 'covers'; box.setAttribute('aria-hidden', 'true');
    this.el = {}; this.own = {}; this.jobs = {}; this.kind = null; this.state = 'off'; this.till = 0; this.tone = {};
    for (const k of ['glare', 'foam', 'sand']) {
      const c = document.createElement('canvas'); c.className = k; c.width = k === 'glare' ? 768 : W; c.height = k === 'glare' ? 480 : H;
      this.el[k] = c; box.appendChild(c);
    }
    document.body.appendChild(box);
    this.still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  // one of them, or all, one after the other. Each has a promise of its own: nobody waits for the foam who only needs the sand
  load(kind) {
    if (!kind) return KINDS.reduce((p, k) => p.then(() => this.load(k)), Promise.resolve());
    return (this.jobs[kind] ||= (async () => {
      const make = { sand: sandPicture, foam: foamPicture, glare: glarePicture }[kind];
      try { this.own[kind] = await make(); } catch (e) {
        // (a page that cannot paint it: one plain color still hides what must not be seen)
        console.warn('a cover could not be painted', kind, e); const c = (this.own[kind] = document.createElement('canvas')); c.width = c.height = 8; const x = c.getContext('2d'); x.fillStyle = PLAIN[kind]; x.fillRect(0, 0, 8, 8);
      }
      this.tint(kind, this.tone[kind] || [1, 1, 1], true);
    })());
  }
  painted(kind) { return !!this.own[kind] && !!this[`_${kind}`]; }

  // the light of the hour on it: [r, g, b], 1 as it was painted
  tint(kind, rgb, force) {
    if (this.kind === kind && this.state !== 'off' && !force) return;
    const own = this.own[kind], key = rgb.map((v) => v.toFixed(2)).join(); this.tone[kind] = rgb;
    if (!own || (this[`_${kind}`] === key && !force)) return;
    this[`_${kind}`] = key;
    const c = this.el[kind], x = c.getContext('2d');
    x.globalCompositeOperation = 'copy'; x.drawImage(own, 0, 0, c.width, c.height);
    x.globalCompositeOperation = 'multiply'; x.fillStyle = `rgb(${rgb.map((v) => Math.round(clamp(v, 0, 1) * 255)).join()})`; x.fillRect(0, 0, c.width, c.height);
    if (kind !== 'glare') { x.globalCompositeOperation = 'destination-in'; x.drawImage(own, 0, 0, c.width, c.height); }
    x.globalCompositeOperation = 'source-over';
  }

  // while it hangs before the lens the hour changes behind it: it goes over into the light of where it will open
  turn(rgb, sec) { const k = this.kind; if (!k || !this.own[k]) return; this.turning = { kind: k, from: this.tone[k] || rgb, to: rgb, at: performance.now(), ms: sec * 1000 }; }
  step() {
    const T = this.turning; if (!T) return; if (T.kind !== this.kind) { this.turning = null; return; }
    if ((this.beat = !this.beat)) return; // (every other frame is enough)
    const k = clamp((performance.now() - T.at) / T.ms, 0, 1); this.tint(T.kind, T.from.map((v, i) => v + (T.to[i] - v) * k), true); if (k >= 1) this.turning = null;
  }

  move(el, frames, ms, easing) {
    const a = el.animate(frames, { duration: Math.max(1, ms), easing, fill: 'forwards' });
    if (this.anim) { const was = this.anim; a.ready.then(() => was.cancel()).catch(() => {}); }
    this.anim = a; this.till = performance.now() + ms;
  }

  // over the lens within `sec`. peak: how much the glare hides. False if there is no such picture yet: then nothing happens, and it is hurried up
  close(kind, sec = TUNE.pass.close, peak = TUNE.pass.glare) {
    if (!this.painted(kind)) { this.wanted = kind; this.load(kind); return false; }
    if (this.kind && this.kind !== kind) this.drop();
    const el = this.el[kind], t = TALL[kind], at = -50 * (t - 1) / t; this.kind = kind; this.state = 'closing'; this.peak = peak;
    this.box.classList.add('on'); el.classList.add('on');
    // (for whoever has asked her computer for less motion it only fades in. It must hang where it covers the window, or its ragged end shows)
    if (kind === 'glare' || this.still) this.move(el, [{ opacity: 0, transform: `translateY(${at}%) scale(1.06)` }, { opacity: kind === 'glare' ? peak : 1, transform: `translateY(${at}%) scale(1.1)` }], sec * 1000, 'ease-in-out');
    else if (kind === 'sand') this.move(el, [{ transform: 'translateY(-100%)' }, { transform: `translateY(${at}%)` }], sec * 1000, 'cubic-bezier(0.4, 0.1, 0.75, 0.85)');
    else this.move(el, [{ transform: `translateY(${100 / t}%)` }, { transform: `translateY(${at}%)` }], sec * 1000, 'cubic-bezier(0.15, 0.6, 0.45, 1)');
    return true;
  }

  // off again within `sec`
  open(sec = TUNE.pass.open) {
    const kind = this.kind; if (!kind) return;
    const el = this.el[kind], t = TALL[kind], y = -50 * (t - 1) / t, at = `translateY(${y}%)`; this.state = 'opening';
    if (kind === 'glare' || this.still) this.move(el, [{ opacity: kind === 'glare' ? this.peak : 1, transform: `${at} scale(1.1)` }, { opacity: 0, transform: `${at} scale(1.24)` }], sec * 1000, 'ease-out');
    else if (kind === 'sand') this.move(el, [{ transform: at }, { transform: `translateY(${100 / t}%)` }], sec * 1000, 'cubic-bezier(0.55, 0, 0.8, 0.6)');
    else this.move(el, [{ transform: at, opacity: 1 }, { transform: `translateY(${12 / t}%)`, opacity: 1, offset: 0.55 }, { transform: `translateY(${100 / t}%)`, opacity: 0.8 }], sec * 1000, 'cubic-bezier(0.45, 0, 0.7, 0.7)');
    const a = this.anim; a.finished.then(() => { if (this.anim === a) this.drop(); }).catch(() => {});
  }

  // is all of the lens covered, right now? (asked of the browser's own clock: what it shows is what counts)
  get shut() {
    if (this.state !== 'closing' && this.state !== 'shut') return false;
    if (this.state === 'closing' && this.anim && (this.anim.playState === 'finished' || performance.now() > this.till + 250)) this.state = 'shut';
    return this.state === 'shut';
  }
  get on() { return this.state !== 'off'; }

  drop() {
    if (this.anim) { try { this.anim.cancel(); } catch (e) { /* gone already */ } this.anim = null; }
    for (const k in this.el) this.el[k].classList.remove('on');
    this.box.classList.remove('on'); this.kind = null; this.state = 'off'; this.turning = null;
  }
}
