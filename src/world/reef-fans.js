// Sea fans, grown rather than drawn. The kit's own fan is a square lattice on a sheet and reads as a piece of net. Here
// the veins find their way the way a real fan's do: every spot of a round outline that has no branch yet pulls the
// nearest one toward it, so a few stout ribs leave the holdfast and split and split again until the rim is lace. Drawn
// once at load into one picture with two fans side by side: a broad one, and a tall one in lobes.
import * as THREE from 'three';
import { mulberry32 } from '../core/util.js';

const SIZE = 512;
// how far the rim is from the middle of the fan, by direction (0 up, PI down): [radius, middle height]
const OUTLINE = [
  (a) => 0.47 * (1 + 0.05 * Math.sin(a * 5 + 0.7) + 0.045 * Math.sin(a * 9 + 2.1) + 0.03 * Math.sin(a * 17)) * (1 - 0.1 * Math.cos(a * 2)),
  (a) => 0.45 * (0.8 + 0.2 * Math.pow(Math.abs(Math.cos(a * 2.5 + 0.35)), 0.7) + 0.04 * Math.sin(a * 13)) * (0.9 + 0.12 * Math.cos(a)),
];
const MID = [0.52, 0.54];

function grow(which, seed) {
  const r = mulberry32(seed), rim = OUTLINE[which], cy = MID[which], X = [0.5, 0.5, 0.5], Y = [0.0, 0.03, 0.06], up = [-1, 0, 1];
  const at = [];
  for (let t = 0; t < 60000 && at.length < 4200; t++) {
    const x = r(), y = r(), dx = x - 0.5, dy = y - cy, a = Math.atan2(dx, dy);
    if (Math.hypot(dx, dy) > rim(a)) continue;
    if (y < 0.16 && Math.abs(dx) > y * 0.9) continue; // (nothing below the shoulders but the stem)
    at.push({ x, y, d: 1e9, n: 0 });
  }
  const STEP = 0.0085, KILL = 0.0105, look = (from) => { for (const p of at) for (let i = from; i < X.length; i++) { const d = (X[i] - p.x) ** 2 + (Y[i] - p.y) ** 2; if (d < p.d) { p.d = d; p.n = i; } } };
  look(0);
  for (let it = 0; it < 150 && at.length; it++) {
    const pull = new Map();
    for (const p of at) { const l = Math.sqrt(p.d) || 1, q = pull.get(p.n) || [0, 0]; q[0] += (p.x - X[p.n]) / l; q[1] += (p.y - Y[p.n]) / l; pull.set(p.n, q); }
    const from = X.length;
    for (const [n, q] of pull) {
      const l = Math.hypot(q[0], q[1]); if (l < 0.05) continue;
      X.push(X[n] + (q[0] / l) * STEP + (r() - 0.5) * 0.002); Y.push(Y[n] + (q[1] / l) * STEP + (r() - 0.5) * 0.002); up.push(n);
    }
    if (X.length === from) break;
    look(from);
    for (let i = at.length - 1; i >= 0; i--) if (at[i].d < KILL * KILL) { at[i] = at[at.length - 1]; at.pop(); }
  }
  // each branch is as stout as all it carries
  const w = new Float32Array(X.length);
  for (let i = X.length - 1; i > 0; i--) { w[i] += w[i] ? 0 : 1; w[up[i]] += w[i]; }
  return { X, Y, up, w };
}

function draw(trees) {
  const cv = () => { const c = document.createElement('canvas'); c.width = SIZE * trees.length; c.height = SIZE; const g = c.getContext('2d', { willReadFrequently: true }); g.lineCap = 'round'; return [c, g]; };
  const [, cut] = cv(), [, col] = cv(), W = SIZE * trees.length;
  cut.fillStyle = '#000'; cut.fillRect(0, 0, W, SIZE);
  col.fillStyle = 'rgb(205,205,205)'; col.fillRect(0, 0, W, SIZE);
  // between the veins a fan is not empty but netted, finer than a picture can hold: too thin to pass the test near by, where
  // the holes are seen, and from a few lengths off a veil of color
  trees.forEach((t, k) => {
    cut.fillStyle = 'rgb(112,112,112)'; cut.beginPath();
    for (let i = 0; i <= 120; i++) { const a = (i / 120) * Math.PI * 2, q = OUTLINE[k](a > Math.PI ? a - Math.PI * 2 : a) * 0.97, x = 0.5 + Math.sin(a) * q, y = Math.max(0.05, MID[k] + Math.cos(a) * q); cut.lineTo((k + 0.02 + x * 0.96) * SIZE, (1 - y * 0.98) * SIZE); }
    cut.fill();
    const px = (i) => (k + 0.02 + t.X[i] * 0.96) * SIZE, py = (i) => (1 - t.Y[i] * 0.98) * SIZE;
    const line = (g, i, l) => { g.lineWidth = l; g.beginPath(); g.moveTo(px(t.up[i]), py(t.up[i])); g.lineTo(px(i), py(i)); g.stroke(); };
    for (let i = 1; i < t.X.length; i++) {
      const l = 1.75 + 0.5 * Math.pow(t.w[i], 0.46), v = Math.round(238 - 95 * Math.min(1, Math.pow(t.w[i] / 1600, 0.4)));
      cut.strokeStyle = '#fff'; line(cut, i, l);
      col.strokeStyle = `rgb(${v},${v},${v})`; line(col, i, l + 2.5);
    }
    // (rounder than a paper cut: a light edge along the stouter ones)
    for (let i = 1; i < t.X.length; i++) if (t.w[i] > 12) { col.strokeStyle = 'rgba(255,255,255,0.3)'; line(col, i, 0.25 * (1.75 + 0.5 * Math.pow(t.w[i], 0.46))); }
  });
  const A = cut.getImageData(0, 0, W, SIZE).data, C = col.getImageData(0, 0, W, SIZE).data, out = new Uint8Array(W * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < W; x++) { const a = (y * W + x) * 4, b = ((SIZE - 1 - y) * W + x) * 4; out[b] = C[a]; out[b + 1] = C[a + 1]; out[b + 2] = C[a + 2]; out[b + 3] = A[a]; }
  const tex = new THREE.DataTexture(out, W, SIZE, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return tex;
}

// The sheet they are drawn on: about half a meter tall like the real thing, a little cupped, its rim not quite flat.
// How far a point gives to the surge goes with its height.
function sheet(which, w, h, cup) {
  const nx = 8, ny = 7, P = [], U = [], W = [], I = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / ny, x = (u - 0.5) * w, y = v * h, q = (u - 0.5) * 2;
    P.push(x * (1 - 0.06 * v * q * q), y, cup * q * q * (0.3 + 0.7 * v) + 0.018 * Math.sin(x * 21 + y * 9 + which * 2) * v);
    U.push((which + 0.02 + u * 0.96) / 2, v * 0.98);
    W.push(0.13 * Math.pow(v, 1.6), 0, 0, 1);
    if (i < nx && j < ny) { const a = j * (nx + 1) + i; I.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); }
  }
  const g = new THREE.BufferGeometry(), n = P.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('aW', new THREE.Float32BufferAttribute(W, 4));
  g.setAttribute('aRoot', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aH', new THREE.BufferAttribute(new Float32Array(n).fill(h), 1));
  g.setIndex(I);
  g.computeVertexNormals(); g.computeBoundingBox();
  return g;
}

export const FANS = ['fan_round', 'fan_tall'];
export function makeFans() {
  return { map: draw([grow(0, 41), grow(1, 97)]), geo: { fan_round: sheet(0, 0.6, 0.54, 0.1), fan_tall: sheet(1, 0.5, 0.62, -0.08) }, size: SIZE };
}
