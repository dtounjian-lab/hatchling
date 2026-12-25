// Sea fans, grown rather than drawn. The kit's own fan is a square lattice on a sheet and reads as a piece of net. Here
// the veins find their way the way a real fan's do: every spot of a round outline that has no branch yet pulls the
// nearest one toward it, so a few stout ribs leave the holdfast and split and split again until the rim is lace. Drawn
// once at load into one picture with two fans side by side: a broad one, and a tall one in lobes.
import * as THREE from 'three';
import { mulberry32 } from '../core/util.js';

// how far the rim is from the middle of the fan, by direction (0 up, PI down): [radius, middle height]
const OUTLINE = [
  (a) => 0.47 * (1 + 0.05 * Math.sin(a * 5 + 0.7) + 0.045 * Math.sin(a * 9 + 2.1) + 0.03 * Math.sin(a * 17)) * (1 - 0.1 * Math.cos(a * 2)),
  (a) => 0.45 * (0.8 + 0.2 * Math.pow(Math.abs(Math.cos(a * 2.5 + 0.35)), 0.7) + 0.04 * Math.sin(a * 13)) * (0.9 + 0.12 * Math.cos(a)),
];
const MID = [0.52, 0.54];

function grow(which, seed, spots) {
  const r = mulberry32(seed), rim = OUTLINE[which], cy = MID[which], X = [0.5, 0.5, 0.5], Y = [0.0, 0.03, 0.06], up = [-1, 0, 1];
  const at = [];
  for (let t = 0; t < 60000 && at.length < spots; t++) {
    const x = r(), y = r(), dx = x - 0.5, dy = y - cy, a = Math.atan2(dx, dy);
    if (Math.hypot(dx, dy) > rim(a)) continue;
    if (y < 0.16 && Math.abs(dx) > y * 0.9) continue; // (nothing below the shoulders but the stem)
    at.push({ x, y, d: 1e9, n: 0 });
  }
  const STEP = 0.0076, KILL = 0.0082, look = (from) => { for (const p of at) for (let i = from; i < X.length; i++) { const d = (X[i] - p.x) ** 2 + (Y[i] - p.y) ** 2; if (d < p.d) { p.d = d; p.n = i; } } };
  const kids = new Map();
  look(0);
  for (let it = 0; it < 190 && at.length; it++) {
    const pull = new Map();
    for (const p of at) { const l = Math.sqrt(p.d) || 1, q = pull.get(p.n) || [0, 0, 1e9, p]; q[0] += (p.x - X[p.n]) / l; q[1] += (p.y - Y[p.n]) / l; if (p.d < q[2]) { q[2] = p.d; q[3] = p; } pull.set(p.n, q); }
    const from = X.length;
    for (const [n, q] of pull) {
      let l = Math.hypot(q[0], q[1]) || 1, a = q[0] / l, b = q[1] / l; const had = kids.get(n) || [];
      // (pulled two ways at once it would put out the same twig again and again: then it goes to the nearest spot, or rests)
      const again = () => l < 0.05 || had.some((k) => a * k[0] + b * k[1] > 0.93);
      if (again()) { const d = Math.sqrt(q[2]) || 1; l = 1; a = (q[3].x - X[n]) / d; b = (q[3].y - Y[n]) / d; if (again() || had.length > 3) { q[3].n = -1; continue; } }
      had.push([a, b]); kids.set(n, had);
      X.push(X[n] + a * STEP + (r() - 0.5) * 0.002); Y.push(Y[n] + b * STEP + (r() - 0.5) * 0.002); up.push(n);
    }
    for (let i = at.length - 1; i >= 0; i--) if (at[i].n < 0) { at[i] = at[at.length - 1]; at.pop(); }
    if (X.length === from) break;
    look(from);
    for (let i = at.length - 1; i >= 0; i--) if (at[i].d < KILL * KILL) { at[i] = at[at.length - 1]; at.pop(); }
  }
  // each branch is as stout as all it carries
  const w = new Float32Array(X.length);
  for (let i = X.length - 1; i > 0; i--) { w[i] += w[i] ? 0 : 1; w[up[i]] += w[i]; }
  return { X, Y, up, w };
}

// In a real one the fine branches run into each other and close to a net. Every thin twig looks round for a neighbor that is
// not its own stem and holds on to it: a few thousand short, thin threads.
function net(t) {
  const tip = new Uint8Array(t.X.length).fill(1); for (let i = 1; i < t.X.length; i++) tip[t.up[i]] = 0;
  const cell = 0.024, at = new Map(), key = (x, y) => Math.floor(x / cell) * 512 + Math.floor(y / cell), link = [];
  for (let i = 0; i < t.X.length; i++) { const k = key(t.X[i], t.Y[i]); if (!at.has(k)) at.set(k, []); at.get(k).push(i); }
  for (let i = 3; i < t.X.length; i++) {
    if (!tip[i] || i % 5 === 0) continue;
    const kin = new Set(); for (let j = i, n = 0; j > 0 && n < 9; j = t.up[j], n++) kin.add(j);
    let best = -1, d0 = 0.02 ** 2;
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of at.get(key(t.X[i], t.Y[i]) + u * 512 + v) || []) {
      if (kin.has(j)) continue;
      let q = j, own = false; for (let n = 0; q > 0 && n < 9; n++) { if (kin.has(q)) { own = true; break; } q = t.up[q]; }
      const d = (t.X[i] - t.X[j]) ** 2 + (t.Y[i] - t.Y[j]) ** 2;
      if (!own && d < d0) { d0 = d; best = j; }
    }
    if (best >= 0) link.push(i, best);
  }
  return link;
}

// The picture holds no color but the form of round branches: red how stout (0 a thread, 1 the stem), green and blue which way the
// surface leans across the branch, alpha what is there. Lit in the shader as the round things they are (fanMaterial in reefkit.js).
// flat: the same in plain grey, for the small pictures that are taken of it for the distance.
function draw(trees, S) {
  const W = S * trees.length, high = new Float32Array(W * S).fill(-1e9), out = new Uint8Array(W * S * 4), flat = new Uint8Array(W * S * 4), px1 = S / 1024;
  for (let i = 0; i < W * S; i++) { out[i * 4] = 40; out[i * 4 + 1] = out[i * 4 + 2] = 128; out[i * 4 + 3] = 0; flat[i * 4] = flat[i * 4 + 1] = flat[i * 4 + 2] = 215; }
  trees.forEach((t, k) => {
    // (between the threads there is a finer net still, too thin to pass the test near by where the holes are seen, and from a few
    // lengths off a veil of color)
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x / S - 0.02) / 0.96 - 0.5, v = y / S / 0.98 - MID[k], q = OUTLINE[k](Math.atan2(u, v)) * 0.96, d = Math.hypot(u, v);
      if (d < q && !(v + MID[k] < 0.16 && Math.abs(u) > (v + MID[k]) * 0.9)) out[(y * W + k * S + x) * 4 + 3] = Math.round(118 * Math.min(1, (q - d) * 14));
    }
    const px = (i) => (k + 0.02 + t.X[i] * 0.96) * S, py = (i) => t.Y[i] * 0.98 * S;
    // a branch: a rod from a to b, ra thick at one end and rb at the other
    const rod = (a, b, ra, rb, stout) => {
      const ax = px(a), ay = py(a), bx = px(b), by = py(b), dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, R = Math.max(ra, rb) + 2.6;
      const x0 = Math.max(k * S, Math.floor(Math.min(ax, bx) - R)), x1 = Math.min(k * S + S - 1, Math.ceil(Math.max(ax, bx) + R)), y0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), y1 = Math.min(S - 1, Math.ceil(Math.max(ay, by) + R));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const h = Math.max(0, Math.min(1, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / l2)), ex = x + 0.5 - ax - dx * h, ey = y + 0.5 - ay - dy * h, d = Math.hypot(ex, ey), r = ra + (rb - ra) * h;
        if (d > r + 2.6) continue;
        const o = y * W + x, z = d < r ? Math.sqrt(r * r - d * d) + r * 0.5 : r - d, c = Math.max(0, Math.min(1, r - d + 0.5));
        out[o * 4 + 3] = Math.max(out[o * 4 + 3], Math.round(c * 255));
        if (z <= high[o]) continue;
        high[o] = z;
        const e = Math.min(1, d / Math.max(r, 0.8)) / (d || 1), g = Math.round(228 - 90 * stout - 46 * Math.min(1, d / r));
        out[o * 4] = Math.round(255 * stout); out[o * 4 + 1] = Math.round(127.5 + 127 * ex * e); out[o * 4 + 2] = Math.round(127.5 + 127 * ey * e);
        flat[o * 4] = flat[o * 4 + 1] = flat[o * 4 + 2] = g;
      }
    };
    const kids = new Uint8Array(t.X.length); for (let i = 1; i < t.X.length; i++) kids[t.up[i]] = 1;
    // (thin at the ends: a twig tapers over its last steps, the stem is some fifteen times as stout)
    const R = (i) => (0.86 + (kids[i] ? 0.45 : 0) + 0.6 * Math.pow(t.w[i], 0.47)) * Math.max(px1, 0.62), stout = (i) => Math.min(1, Math.pow(t.w[i] / 2200, 0.42));
    const L = net(t);
    for (let i = 0; i < L.length; i += 2) rod(L[i], L[i + 1], 0.85 * Math.max(px1, 0.7), 0.85 * Math.max(px1, 0.7), 0);
    for (let i = 1; i < t.X.length; i++) rod(t.up[i], i, Math.min(R(t.up[i]), R(i) * 1.35), R(i), stout(i));
  });
  for (let i = 0; i < W * S; i++) flat[i * 4 + 3] = out[i * 4 + 3];
  const tex = (d, space) => { const x = new THREE.DataTexture(d, W, S, THREE.RGBAFormat); x.colorSpace = space; x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter; x.magFilter = THREE.LinearFilter; x.needsUpdate = true; return x; };
  return [tex(out, THREE.NoColorSpace), tex(flat, THREE.SRGBColorSpace)];
}

// The body they are drawn on: about half a meter tall like the real thing. No fan is one flat leaf: the big blade is cupped and
// its rim waves, and from the same foot a smaller lobe leans out to each side, so from the edge there is still a fan to see.
// How far a point gives to the surge goes with its height.
function body(which, w, h, cup) {
  const P = [], U = [], W = [], I = [];
  // k: how big, turn: about the stem, lean: outward, nx by ny the cells
  const blade = (k, turn, lean, nx, ny, flip) => {
    const o = P.length / 3, c = Math.cos(turn), s = Math.sin(turn);
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = i / nx, v = j / ny, q = (u - 0.5) * 2, x = (u - 0.5) * w * k * (1 - 0.07 * v * q * q);
      const z = (cup * q * q * (0.25 + 0.75 * v) + 0.05 * v * v * Math.sin(q * 2.3 + which * 2 + turn * 5) + 0.022 * Math.sin(q * 6.1 + v * 5 + which) * v) * k + lean * v * v * h * k;
      P.push(x * c + z * s, v * h * k * (1 - 0.18 * lean * v), z * c - x * s);
      U.push((which + 0.02 + (flip ? 1 - u : u) * 0.96) / 2, v * 0.98);
      W.push(0.13 * Math.pow(v * k, 1.6), 0, 0, 1);
      if (i < nx && j < ny) { const a = o + j * (nx + 1) + i; I.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); }
    }
  };
  blade(1, 0, 0, 8, 6, false);
  blade(0.66, 0.42, 0.42, 5, 4, true);
  blade(0.54, -0.5, -0.5, 5, 4, false);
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
// size: how many pixels to a fan. Returns the picture, its plain grey twin for the bake, and the two bodies.
export function makeFans(size = 1024) {
  const spots = size > 600 ? 9000 : 5000; // (how fine the net is)
  const [map, flat] = draw([grow(0, 41, spots), grow(1, 97, spots)], size);
  return { map, flat, geo: { fan_round: body(0, 0.6, 0.54, 0.12), fan_tall: body(1, 0.5, 0.62, -0.1) }, size };
}
