// The sea star on the wet sand: to a hatchling it is as long as three of her, so its edge has to stand being looked at from a hand's
// width. (The museum scan it replaces was a dried, flat one: three thousand triangles spread over a crisp torn rim.) This one is alive:
// five soft round arms that taper and lie a little crooked, webbed where they meet, and rows of small blunt spines along them.
// Made once from numbers, one mesh with its colors in its corners, so it needs no pictures. About as many triangles as the scan had.
// One unit long. Its edge meets the sand at y = SKIRT; what is below that goes down into the sand, so no arm shows a gap under it.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, clamp, lerp, smoothstep } from '../core/util.js';

const ARMS = 5, SKIRT = 0.12, TAU = Math.PI * 2;
export const STAR = { skirt: SKIRT, sink: 0.13 }; // (how much of it is meant to be under the sand, in its own units)

export function seaStarGeometry(seed = 5) {
  const rnd = mulberry32(seed);
  // each arm: which way it points, how long it is, how it bends on its way out
  const arms = Array.from({ length: ARMS }, (_, k) => ({ a: (k / ARMS) * TAU + (rnd() - 0.5) * 0.13, len: 0.5 * (0.93 + 0.1 * rnd()), bend: (rnd() - 0.5) * 0.16 }));
  // a point u along an arm (0 the middle of the star, 1 its tip), v across it
  const wide = (u) => lerp(0.142, 0.046, Math.pow(clamp(u, 0, 1), 0.86));
  const axis = (A, u) => { const r = u * A.len, side = A.bend * u * u * A.len, c = Math.cos(A.a), s = Math.sin(A.a); return [c * r - s * side, s * r + c * side]; };
  // how far inside the star a point is: the nearest arm, and near the middle all of them flowing together
  const depth = (x, z) => {
    let sum = 0;
    for (const A of arms) {
      const c = Math.cos(A.a), s = Math.sin(A.a), along = x * c + z * s, R = A.len - wide(1), u = clamp(along / A.len, 0, R / A.len), p = axis(A, u), d = wide(u) - Math.hypot(x - p[0], z - p[1]);
      sum += Math.exp(d * 30);
    }
    return Math.log(sum) / 30 - 0.022;
  };
  const rise = (d, u) => { const w = wide(u) * 0.98, q = clamp(d / w, 0, 1); return w * 0.86 * Math.sqrt(1 - (1 - q) * (1 - q)) + 0.012 * smoothstep(0.1, 0, u); };
  // the droop: an arm lies along the sand it rests on
  const top = (x, z) => { const r = Math.hypot(x, z) * 2, d = Math.max(0, depth(x, z)); return SKIRT + rise(d, r * 0.96) - 0.012 * r * r; };

  const pos = [], col = [], idx = [];
  const FLESH = [0.44, 0.145, 0.072], EDGE = [0.24, 0.07, 0.045], KNOB = [0.62, 0.40, 0.25];
  const put = (x, y, z, c, k = 1) => { pos.push(x, y, z); col.push(c[0] * k, c[1] * k, c[2] * k); return pos.length / 3 - 1; };
  const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  const N0 = 4, S1 = 13, S = 17, W = 5; // stations along an arm (up to N0 it meets its neighbors, from S1 on they go round its tip), steps across each half of it
  for (let k = 0; k < ARMS; k++) {
    const A = arms[k];
    for (const side of [1, -1]) {
      // the seam to the next arm: half way between the two
      const B = arms[(k + side + ARMS) % ARMS]; let db = B.a - A.a; if (db * side < 0) db += TAU * side; const seam = A.a + db / 2;
      let notch = 0.05; while (depth(Math.cos(seam) * notch, Math.sin(seam) * notch) > 0.0005 && notch < 0.4) notch += 0.002;
      const rows = [], tip = 1 - wide(1) / A.len;
      for (let i = 0; i <= S; i++) {
        const u = tip * Math.min(1, i / S1), p = axis(A, u); let e;
        if (i <= N0) { const r = notch * (i / N0); e = [Math.cos(seam) * r, Math.sin(seam) * r]; }
        else {
          // outward from the arm's middle line until the edge
          const dir = A.a + A.bend * 2 * u + side * (Math.PI / 2 - (i > S1 ? ((i - S1) / (S - S1)) * Math.PI / 2 : 0));
          let r = 0; while (depth(p[0] + Math.cos(dir) * r, p[1] + Math.sin(dir) * r) > 0.0005 && r < 0.3) r += 0.0015;
          e = [p[0] + Math.cos(dir) * r, p[1] + Math.sin(dir) * r];
        }
        const row = [];
        for (let j = 0; j <= W; j++) {
          // (closer together toward the edge, where it curves down)
          const q = Math.sin((j / W) * Math.PI / 2), x = lerp(p[0], e[0], q), z = lerp(p[1], e[1], q), mid = i < N0 && j === W, y = j === W && !mid ? SKIRT - 0.048 * (x * x + z * z) : top(x, z);
          const deep = i < N0 ? 1 : Math.sqrt(1 - q * q);
          row.push(put(x, y, z, mix3(EDGE, FLESH, smoothstep(0, 0.75, deep)), 0.92 + 0.12 * Math.sin(x * 23 + z * 17 + seed)));
        }
        // under the edge: curled in, then down into the sand (at the notch toward the middle, where the neighbor puts its own)
        const to = i === N0 ? [0, 0] : p; row.push(i < N0 ? row[W] : put(lerp(e[0], to[0], 0.12), 0, lerp(e[1], to[1], 0.12), EDGE, 0.5));
        rows.push(row);
      }
      for (let i = 0; i < S; i++) for (let j = 0; j <= (i < N0 ? W - 1 : W); j++) {
        const a = rows[i][j], b = rows[i + 1][j], c = rows[i + 1][j + 1], d = rows[i][j + 1];
        const T = side > 0 ? [[a, c, b], [a, d, c]] : [[a, b, c], [a, c, d]];
        for (const t of T) if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) idx.push(...t);
      }
    }
  }
  // the blunt spines: a row down the middle of every arm, one along each side of it, small ones along the edge, a ring in the middle
  const knob = (x, z, r0, h0) => {
    const big = 0.78 + 0.4 * rnd(), r = r0 * big, h = h0 * big;
    const y = top(x, z), n = 5, base = [], a0 = rnd() * TAU, e = 0.012, nx = (top(x - e, z) - top(x + e, z)) / (2 * e), nz = (top(x, z - e) - top(x, z + e)) / (2 * e), l = Math.hypot(nx, 1, nz);
    const N = [nx / l, 1 / l, nz / l], at = (dx, dz, up) => [x + dx + N[0] * up, y - nx * dx - nz * dz + N[1] * up, z + dz + N[2] * up];
    for (const [k, up, c] of [[1, -0.003, 0.42], [0.72, h * 0.72, 0.9]]) for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU, q = at(Math.cos(a) * r * k, Math.sin(a) * r * k, up); base.push(put(q[0], q[1], q[2], c < 0.6 ? FLESH : KNOB, c < 0.6 ? 0.62 : 0.95)); }
    const q = at(0, 0, h), t = put(q[0], q[1], q[2], KNOB, 1.08);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(base[i], base[n + i], base[j], base[j], base[n + i], base[n + j], base[n + i], t, base[n + j]); }
  };
  for (const A of arms) {
    const c = Math.cos(A.a), s = Math.sin(A.a);
    for (let i = 0; i < 9; i++) { const u = 0.14 + i * 0.094, p = axis(A, u), r = lerp(0.0135, 0.0075, u); knob(p[0] + (rnd() - 0.5) * 0.006, p[1] + (rnd() - 0.5) * 0.006, r, r * 1.25); }
    for (const sd of [1, -1]) {
      for (let i = 0; i < 7; i++) { const u = 0.23 + i * 0.105, p = axis(A, u), o = wide(u) * 0.5 * sd, r = lerp(0.0115, 0.006, u); knob(p[0] - s * o + (rnd() - 0.5) * 0.006, p[1] + c * o + (rnd() - 0.5) * 0.006, r, r * 1.15); }
      for (let i = 0; i < 6; i++) { const u = 0.36 + i * 0.105, p = axis(A, u), o = wide(u) * 0.8 * sd, r = lerp(0.0085, 0.005, u); knob(p[0] - s * o, p[1] + c * o, r, r * 1.1); }
    }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  // (the two halves of an arm and the arms among themselves share their seam: one round skin, no crease)
  g = mergeVertices(g, 5e-4);
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.computeBoundingBox();
  return g;
}
