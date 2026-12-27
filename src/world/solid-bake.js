// A drawn shape as a grid of distances: how far each little cell is from its surface, minus inside. Baked once for each shape, in a worker
// behind the title (solids.js), and asked by solids.js many times a frame. Plain arrays in, plain arrays out: no three.js here.
//
// bake({ pos: Float32Array of x y z, index or null, cells: along the longest side, close: cells })
//   -> { h, o: [x, y, z] of the first cell, d: [nx, ny, nz], D: Int8Array (one step = h / 32, never more than 127 of them), b: the box }
// close: gaps narrower than twice this are filled (between two branches of a coral nobody swims), the outline stays the drawn one

const BAND = 4, STEP = 32;

export function bake({ pos, index, cells, close = 0 }) {
  const n = index ? index.length : pos.length / 3, T = new Float32Array(n * 3), b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let k = 0; k < n; k++) { const v = index ? index[k] : k; for (let j = 0; j < 3; j++) { const q = pos[v * 3 + j]; T[k * 3 + j] = q; if (q < b[j]) b[j] = q; if (q > b[j + 3]) b[j + 3] = q; } }
  const h = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / cells, band = BAND * h, pad = 3;
  const o = [b[0] - pad * h, b[1] - pad * h, b[2] - pad * h], d = [0, 1, 2].map((j) => Math.ceil((b[j + 3] - b[j]) / h) + pad * 2 + 1), X = d[1] * d[2], Y = d[2];
  let D = new Float32Array(X * d[0]).fill(band); const cols = new Map();
  for (let t = 0; t < T.length; t += 9) {
    const ax = T[t], ay = T[t + 1], az = T[t + 2], ex = T[t + 3] - ax, ey = T[t + 4] - ay, ez = T[t + 5] - az, fx = T[t + 6] - ax, fy = T[t + 7] - ay, fz = T[t + 8] - az;
    const span = (j) => { const p = T[t + j], q = T[t + 3 + j], r = T[t + 6 + j]; return [Math.max(0, Math.ceil((Math.min(p, q, r) - o[j]) / h - BAND)), Math.min(d[j] - 1, Math.floor((Math.max(p, q, r) - o[j]) / h + BAND))]; };
    const [x0, x1] = span(0), [y0, y1] = span(1), [z0, z1] = span(2);
    const e2 = ex * ex + ey * ey + ez * ez, ef = ex * fx + ey * fy + ez * fz, f2 = fx * fx + fy * fy + fz * fz, det = e2 * f2 - ef * ef, l3 = e2 + f2 - 2 * ef, dd = ex * fz - ez * fx;
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const px = o[0] + x * h - ax, pz = o[2] + z * h - az;
      for (let y = y0; y <= y1; y++) {
        const py = o[1] + y * h - ay, p1 = px * ex + py * ey + pz * ez, p2 = px * fx + py * fy + pz * fz, k = x * X + y * Y + z;
        const u = det > 1e-14 ? (f2 * p1 - ef * p2) / det : 0, v = det > 1e-14 ? (e2 * p2 - ef * p1) / det : 0; let w;
        const far = (uu, vv) => { const a = px - ex * uu - fx * vv, q = py - ey * uu - fy * vv, c = pz - ez * uu - fz * vv; return a * a + q * q + c * c; };
        if (det <= 1e-14 || u < 0 || v < 0 || u + v > 1) { // (outside the triangle: the nearest of its three edges)
          const s1 = Math.max(0, Math.min(1, p1 / (e2 || 1))), s2 = Math.max(0, Math.min(1, p2 / (f2 || 1))), s3 = Math.max(0, Math.min(1, (p2 - p1 - ef + e2) / (l3 || 1)));
          w = Math.min(far(s1, 0), far(0, s2), far(1 - s3, s3));
        } else w = far(u, v);
        w = Math.sqrt(w); if (w < D[k]) D[k] = w;
      }
      // the column that stands on this place: where it goes through the triangle (inside is where it does so an odd number of times above)
      if (Math.abs(dd) < 1e-12) continue;
      const qx = px + h * 1e-3, qz = pz + h * 1.3e-3, u = (qx * fz - qz * fx) / dd, v = (ex * qz - ez * qx) / dd; if (u < 0 || v < 0 || u + v > 1) continue;
      const c = x * d[2] + z; let l = cols.get(c); if (!l) cols.set(c, (l = [])); l.push(ay + ey * u + fy * v);
    }
  }
  for (const [c, ys] of cols) { const x = Math.floor(c / d[2]), z = c % d[2]; for (let y = 0; y < d[1]; y++) { const at = o[1] + y * h; let m = 0; for (const q of ys) if (q > at) m++; if (m & 1) D[x * X + y * Y + z] *= -1; } }

  // closing: wherever a ball of this size does not fit counts as solid
  if (close > 0) {
    const c = close * h, R = Math.ceil(close) + 2, near = []; for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) { const l = Math.hypot(i, j, k); if (l && l < close + 1.5) near.push([i, j, k, l * h]); }
    const E = new Float32Array(D);
    for (let x = 0; x < d[0]; x++) for (let y = 0; y < d[1]; y++) for (let z = 0; z < d[2]; z++) {
      const k = x * X + y * Y + z; if (D[k] >= c) continue;
      // (the way to the nearest place where the ball fits: from a free cell it can still move as far as that cell is free beyond c)
      let e = 1e9; for (const [i, j, l, q] of near) { const a = x + i, m = y + j, g = z + l; if (a < 0 || m < 0 || g < 0 || a >= d[0] || m >= d[1] || g >= d[2]) { e = Math.min(e, q); continue; } const w = D[a * X + m * Y + g]; if (w >= c) e = Math.min(e, Math.max(0, q - (w - c))); }
      E[k] = Math.max(-band, Math.min(D[k], c - e));
    }
    D = E;
  }
  const out = new Int8Array(D.length); for (let k = 0; k < D.length; k++) out[k] = Math.max(-127, Math.min(127, Math.round((D[k] / h) * STEP)));
  return { h, o, d, D: out, b };
}

// as a worker: one message for each shape, one answer
if (typeof window === 'undefined' && typeof self !== 'undefined') {
  self.onmessage = (e) => { const { name, ...job } = e.data, g = bake(job); self.postMessage({ name, g }, [g.D.buffer]); };
}
