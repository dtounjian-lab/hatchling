// How her egg comes open. A turtle's egg is leather: it does not break, it is slit from inside with the egg tooth, and the pieces fold
// out. Five slits run out from the place she cuts at, one after the other, a little farther with every tap; between them five flaps.
//   starTexture(rnd)   one picture, seen from that place: R how far to the nearest slit (root), G when that bit of it is cut (0 to 1 of
//                      all the taps; a little less than 1 at the very end, or the light of the last bit is only half there), B how far inside the star (0.5: on its edge), A how wide the slit is there
//   flapGeometry()     the five flaps, two skins and the torn edge between them, lying exactly on the wall until they are lifted
// The wall itself has a hole in it under the flaps (its shader leaves the star out: nestInterior.js), so what opens is really open.
import * as THREE from 'three';

export const CUT = 0.62; // where she cuts, seen from the middle of the egg: so far up from straight ahead
export const REACH = 1.08; // how far the slits run in the end (62 degrees)
const SPAN = 1.35, N = 512, NEAR = 0.3, STEPS = 16, TALL = 1.06;
// when each slit is cut: [at so many taps, as far as this]. The first one runs on and forks, a second one crosses it (two halves of one
// line), then the fifth, then all of them to the end
const PLAN = [
  [[0, 0], [1, 0.31], [2, 0.6], [4, 0.8], [6, 1.08]],
  [[4, 0], [5, 0.8], [6, 1.08]],
  [[2, 0], [3, 0.46], [4, 0.8], [6, 1.08]],
  [[2, 0], [3, 0.4], [4, 0.76], [6, 1.08]],
  [[5, 0], [6, 1.08]],
];
const TAPS = 6;
const bornAt = (plan, r) => { for (let i = 1; i < plan.length; i++) if (r <= plan[i][1]) { const [t0, r0] = plan[i - 1], [t1, r1] = plan[i]; return (t0 + (t1 - t0) * (r1 > r0 ? (r - r0) / (r1 - r0) : 1)) / TAPS; } return 1; };

// the slits as lines of points in the flat picture (radians from the place she cuts at, x to her side, y up)
export function makeStar(rnd) {
  const rays = [], twigs = [], turn = Math.PI * 0.62 + (rnd() - 0.5) * 0.3;
  for (let i = 0; i < 5; i++) {
    const a = turn + (i * 2 * Math.PI) / 5 + (rnd() - 0.5) * 0.24, c = Math.cos(a), s = Math.sin(a), pts = [], w1 = rnd() * 6, w2 = rnd() * 6, k1 = 0.045 + rnd() * 0.03;
    for (let j = 0; j <= STEPS; j++) {
      const r = (REACH * j) / STEPS, u = j / STEPS, off = Math.sin(u * Math.PI) * (Math.sin(u * 7 + w1) * k1 + Math.sin(u * 17 + w2) * 0.016) + (j && j < STEPS ? (rnd() - 0.5) * 0.03 : 0);
      pts.push([c * r - s * off, s * r + c * off, bornAt(PLAN[i], r)]);
    }
    rays.push(pts);
    // short side slits, cut a moment after the long one has gone by. The first one's fork is a real one
    const n = i === 0 ? 3 : 1 + Math.floor(rnd() * 2);
    for (let q = 0; q < n; q++) {
      const j = i === 0 && q === 0 ? 6 : 3 + Math.floor(rnd() * 11), P = pts[j], side = rnd() < 0.5 ? -1 : 1, b = a + side * (0.6 + rnd() * 0.5), L = i === 0 && q === 0 ? 0.26 : 0.07 + rnd() * 0.13, t = [];
      for (let m = 0; m <= 4; m++) { const l = (L * m) / 4, o = m ? (rnd() - 0.5) * 0.022 : 0; t.push([P[0] + Math.cos(b) * l - Math.sin(b) * o, P[1] + Math.sin(b) * l + Math.cos(b) * o, Math.min(1, P[2] + 0.03 + (0.13 * m) / 4), 0.55 * (1 - m / 4.6)]); }
      twigs.push(t);
    }
  }
  return { rays, twigs };
}

const inside = (rays, x, y) => { let d = 9; for (let i = 0; i < 5; i++) { const A = rays[i][STEPS], B = rays[(i + 1) % 5][STEPS], ex = B[0] - A[0], ey = B[1] - A[1], l = Math.hypot(ex, ey); d = Math.min(d, (ex * (y - A[1]) - ey * (x - A[0])) / l); } return d; };

export function paintStar(star) {
  const px = new Uint8Array(N * N * 4), best = new Float32Array(N * N).fill(NEAR), born = new Float32Array(N * N).fill(1), wide = new Float32Array(N * N), cell = (2 * SPAN) / N, pad = Math.ceil(NEAR / cell);
  const at = (v) => (v + SPAN) / cell - 0.5;
  const seg = (a, b, wa, wb) => {
    const x0 = Math.max(0, Math.floor(at(Math.min(a[0], b[0]))) - pad), x1 = Math.min(N - 1, Math.ceil(at(Math.max(a[0], b[0]))) + pad), y0 = Math.max(0, Math.floor(at(Math.min(a[1], b[1]))) - pad), y1 = Math.min(N - 1, Math.ceil(at(Math.max(a[1], b[1]))) + pad);
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-9;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const x = (i + 0.5) * cell - SPAN, y = (j + 0.5) * cell - SPAN, t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)), d = Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t), o = j * N + i;
      if (d < best[o]) { best[o] = d; born[o] = a[2] + (b[2] - a[2]) * t; wide[o] = wa + (wb - wa) * t; }
    }
  };
  for (const p of star.rays) for (let j = 0; j < STEPS; j++) seg(p[j], p[j + 1], 1 - (0.5 * j) / STEPS, 1 - (0.5 * (j + 1)) / STEPS);
  for (const p of star.twigs) for (let j = 0; j < p.length - 1; j++) seg(p[j], p[j + 1], p[j][3], p[j + 1][3]);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i, x = (i + 0.5) * cell - SPAN, y = (j + 0.5) * cell - SPAN;
    px[o * 4] = Math.round(Math.sqrt(best[o] / NEAR) * 255); px[o * 4 + 1] = Math.round(born[o] * 249); px[o * 4 + 2] = Math.round(Math.min(1, Math.max(0, 0.5 + inside(star.rays, x, y) * 2.5)) * 255); px[o * 4 + 3] = Math.round(wide[o] * 255);
  }
  return px;
}
export function starTexture(star) {
  const t = new THREE.DataTexture(paintStar(star), N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}
export const STAR_SIZE = N;

// reads that picture for a direction from the middle of the egg: x how far to a slit that is cut by now (0.3: none near), y how freshly it
// was cut (1: this very moment), z how far inside the star, w how wide it is
export const GLSL_STAR = /* glsl */ `
  uniform sampler2D uStar; uniform float uCrack; uniform float uLift[5];
  vec4 star(vec3 n){
    const vec3 C = vec3(0.0, ${Math.sin(CUT).toFixed(5)}, ${Math.cos(CUT).toFixed(5)}), V = vec3(0.0, ${Math.cos(CUT).toFixed(5)}, ${(-Math.sin(CUT)).toFixed(5)});
    float ca = dot(n, C); vec3 t = n - C * ca; float l = max(length(t), 1e-4), a = atan(l, ca);
    vec2 p = vec2(t.x, dot(t, V)) * (a / l);
    if (a > ${(SPAN - 0.02).toFixed(2)}) return vec4(${NEAR.toFixed(1)}, 0.0, -0.2, 0.0);
    vec4 s = texture2D(uStar, p / ${(2 * SPAN).toFixed(2)} + 0.5);
    float cut = smoothstep(-0.004, 0.012, uCrack - s.g);
    return vec4(mix(${NEAR.toFixed(1)}, s.r * s.r * ${NEAR.toFixed(1)}, cut), cut * (1.0 - smoothstep(0.0, 0.09, uCrack - s.g)), (s.b - 0.5) * 0.4, s.a);
  }
`;

// from the flat picture to a point on the wall (a ball a little taller than wide)
const dirOf = (x, y, out = new THREE.Vector3()) => { const a = Math.hypot(x, y), s = a > 1e-6 ? Math.sin(a) / a : 1, c = Math.cos(a), sc = Math.sin(CUT), cc = Math.cos(CUT); return out.set(x * s, sc * c + cc * y * s, cc * c - sc * y * s); };
const onWall = (d) => 1 / Math.hypot(d.x, d.y / TALL, d.z);

const ACROSS = 8;
export function flapGeometry(star) {
  const pos = [], dir = [], foot = [], axis = [], fold = [], idx = [], P = new THREE.Vector3(), Q = new THREE.Vector3();
  for (let f = 0; f < 5; f++) {
    const A = star.rays[f], B = star.rays[(f + 1) % 5], C = star.rays, base = [];
    const at = (s, j) => { const a = A[STEPS - j], b = B[STEPS - j]; return dirOf(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, new THREE.Vector3()); };
    const mid = (s) => { const d = at(s, 0); return d.multiplyScalar(onWall(d)); };
    void C;
    // (each column is hinged where it stands, all about one line: the way a flap of leather bends)
    const hinge = mid(1).sub(mid(0)).normalize(), tip = at(0.5, STEPS); tip.multiplyScalar(onWall(tip)).sub(mid(0.5));
    if (P.crossVectors(hinge, tip).dot(mid(0.5)) < 0) hinge.negate(); // (outward, whichever way round it was drawn)
    for (const skin of [0, 1]) {
      base.push(pos.length / 3);
      for (let j = 0; j <= STEPS; j++) for (let i = 0; i <= ACROSS; i++) {
        const s = i / ACROSS, d = at(s, j), m = mid(s); Q.copy(d).multiplyScalar(onWall(d));
        pos.push(Q.x, Q.y, Q.z); dir.push(d.x, d.y, d.z); foot.push(m.x, m.y, m.z); axis.push(hinge.x, hinge.y, hinge.z); fold.push(j / STEPS, f, skin);
      }
      const o = base[skin], w = ACROSS + 1;
      for (let j = 0; j < STEPS; j++) for (let i = 0; i < ACROSS; i++) { const a = o + j * w + i, b = a + 1, c = a + w, e = c + 1; if (skin) idx.push(a, c, b, b, c, e); else idx.push(a, b, c, b, e, c); }
    }
    // the torn edge, along both slits
    const w = ACROSS + 1; for (const i of [0, ACROSS]) for (let j = 0; j < STEPS; j++) { const a = base[0] + j * w + i, b = a + w, c = base[1] + j * w + i, e = c + w; if (i) idx.push(a, b, c, b, e, c); else idx.push(a, c, b, b, c, e); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3)); g.setAttribute('aFoot', new THREE.Float32BufferAttribute(foot, 3)); g.setAttribute('aAxis', new THREE.Float32BufferAttribute(axis, 3)); g.setAttribute('aFold', new THREE.Float32BufferAttribute(fold, 3)); g.setIndex(idx);
  return g;
}

// the vertex side of it: folds p (a point of the flap) and n (what it faces) outward about its foot. uLift: how far each flap is open
export const GLSL_FOLD = /* glsl */ `
  attribute vec3 aDir, aFoot, aAxis, aFold;
  uniform float uLift[5];
  vec3 turn(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
  float flapLift(){ return uLift[int(aFold.y + 0.5)]; }
  void foldOut(inout vec3 p, inout vec3 n, vec3 foot){
    float L = flapLift(), t = aFold.x, a = L * (1.35 * smoothstep(0.0, 0.3, t) + 0.75 * t * t * t * (0.4 + 0.6 * L)) * mix(pow(t, 1.4), 1.0, smoothstep(0.05, 0.4, L));
    p = foot + turn(p - foot, aAxis, a); n = turn(n, aAxis, a);
  }
`;
