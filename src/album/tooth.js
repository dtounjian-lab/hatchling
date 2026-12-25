// Fossil shark teeth as the beach at Venice gives them up: a lens of glossy enamel thinning to a cutting edge,
// on a thick, dull, two-lobed root. Each kind is lofted once from cross sections and shared by the beach, the
// sea bed, the finds chest and the field guide. One material does for all of them: what is enamel and what is
// root is written into the mesh, the minerals and the wear are drawn per tooth in the shader.
import * as THREE from 'three';
import { std } from '../core/shared.js';

// ---------------------------------------------------------------- shapes
// Each edge is a run of [v, x, y]: v = 0 at the foot of the root lobe, `vr` where the enamel begins, 1 at the
// tip. x across, y from the root (0) to the tip (1). Rows of the mesh join the two edges at the same v.
//   bow, archP   how high and how pointed the arch between the root lobes is
//   chev         how far the root climbs up the middle of the inner face; bourl: the dark band above it
//   tc, kc       crown thickness [inner, outer]: at most tc, and no more than kc times the width there
//   tr, boss     root thickness [inner, outer], and the bulge in the middle of its inner face
//   saw          depth of the serrations; rows / lite: rows up the crown in the full and the light mesh
const KIND = {
  sand_tiger: {
    L: [[0, -0.33, 0.0], [0.12, -0.39, 0.09], [0.25, -0.29, 0.28], [0.33, -0.16, 0.365], [0.42, -0.112, 0.45], [0.7, -0.05, 0.78], [1, 0.03, 1.0]],
    R: [[0, 0.32, 0.0], [0.12, 0.39, 0.09], [0.25, 0.3, 0.28], [0.33, 0.17, 0.365], [0.42, 0.124, 0.45], [0.7, 0.088, 0.78], [1, 0.03, 1.0]],
    vr: 0.33, bow: 0.27, vb: 0.42, archP: 1.25, chev: 0.05, bourl: 0.03, tc: [0.074, 0.034], kc: [0.5, 0.22], pc: [0.62, 0.8],
    tr: [0.085, 0.034], boss: 1.0, saw: 0, rows: 26, lite: 14, curl: (c) => 0.11 * c * (1 - 0.62 * c),
    cusps: [[-0.185, 0.33, 0.15, 0.07, -0.2], [0.195, 0.33, 0.15, 0.07, 0.2]],
  },
  lemon: {
    L: [[0, -0.48, 0.02], [0.12, -0.52, 0.1], [0.24, -0.45, 0.19], [0.4, -0.2, 0.25], [0.5, -0.118, 0.34], [0.75, -0.052, 0.7], [1, 0.0, 1.0]],
    R: [[0, 0.48, 0.02], [0.12, 0.52, 0.1], [0.24, 0.45, 0.19], [0.4, 0.21, 0.25], [0.5, 0.126, 0.34], [0.75, 0.07, 0.7], [1, 0.0, 1.0]],
    vr: 0.24, bow: 0.055, archP: 2, chev: 0.1, bourl: 0.025, tc: [0.052, 0.02], kc: [0.3, 0.1], pc: [1.25, 1.1],
    tr: [0.07, 0.03], boss: 0.6, saw: 0, rows: 28, lite: 16, curl: (c) => 0.04 * c * c,
  },
  bull: {
    L: [[0, -0.44, 0.01], [0.14, -0.53, 0.12], [0.3, -0.49, 0.27], [0.55, -0.3, 0.5], [0.8, -0.1, 0.77], [1, 0.05, 1.0]],
    R: [[0, 0.44, 0.02], [0.14, 0.53, 0.13], [0.3, 0.49, 0.27], [0.55, 0.365, 0.5], [0.8, 0.215, 0.76], [1, 0.05, 1.0]],
    vr: 0.3, bow: 0.12, archP: 1.5, chev: 0.07, bourl: 0.02, tc: [0.062, 0.022], kc: [0.12, 0.05], pc: [0.85, 0.7],
    tr: [0.085, 0.034], boss: 0.4, saw: 0.011, rows: 56, lite: 28, curl: (c) => 0.03 * c * c,
  },
  tiger: {
    L: [[0, -0.44, 0.01], [0.13, -0.54, 0.14], [0.28, -0.5, 0.28], [0.5, -0.33, 0.56], [0.72, -0.04, 0.77], [0.88, 0.24, 0.78], [1, 0.44, 0.66]],
    R: [[0, 0.44, 0.02], [0.13, 0.55, 0.14], [0.28, 0.52, 0.28], [0.42, 0.4, 0.385], [0.52, 0.28, 0.42], [0.6, 0.19, 0.4], [0.72, 0.21, 0.49], [0.86, 0.3, 0.585], [1, 0.44, 0.66]],
    vr: 0.28, bow: 0.13, archP: 1.5, chev: 0.08, bourl: 0.02, tc: [0.056, 0.02], kc: [0.12, 0.05], pc: [0.85, 0.7],
    tr: [0.085, 0.034], boss: 0.4, saw: 0.011, rows: 60, lite: 30, curl: (c) => 0.03 * c * c,
    // the shoulder behind the notch carries the coarse teeth, each with smaller ones on it
    sawAt: (side, v, i) => (side > 0 && v > 0.31 && v < 0.565 ? 0.03 * [1, 0.5, 0.8, 0.12][i % 4] : -1),
  },
  megalodon: {
    L: [[0, -0.4, 0.0], [0.12, -0.5, 0.11], [0.3, -0.48, 0.31], [0.62, -0.27, 0.64], [0.85, -0.1, 0.87], [1, 0.02, 1.0]],
    R: [[0, 0.41, 0.02], [0.12, 0.51, 0.13], [0.3, 0.48, 0.32], [0.62, 0.3, 0.63], [0.85, 0.14, 0.86], [1, 0.02, 1.0]],
    vr: 0.3, bow: 0.2, archP: 1.2, chev: 0.11, bourl: 0.075, tc: [0.085, 0.03], kc: [0.13, 0.05], pc: [0.85, 0.7],
    tr: [0.12, 0.044], boss: 0.3, saw: 0.007, rows: 64, lite: 30, curl: (c) => 0.035 * c * c,
    // one honest chip out of the edge, as most of them have
    chip: { side: -1, v0: 0.5, v1: 0.6, depth: 0.045 },
  },
};

// a smooth run through knots given at their own v (cubic, tangents from the neighbours)
function run(pts) {
  const n = pts.length, m = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dv = b[0] - a[0];
    return [(b[1] - a[1]) / dv, (b[2] - a[2]) / dv];
  });
  return (v) => {
    let i = 0;
    while (i < n - 2 && v > pts[i + 1][0]) i++;
    const p = pts[i], q = pts[i + 1], h = q[0] - p[0], t = Math.min(1, Math.max(0, (v - p[0]) / h)), t2 = t * t, t3 = t2 * t;
    const a = 2 * t3 - 3 * t2 + 1, b = t3 - 2 * t2 + t, c = -2 * t3 + 3 * t2, d = t3 - t2;
    return [a * p[1] + b * h * m[i][0] + c * q[1] + d * h * m[i + 1][0], a * p[2] + b * h * m[i][1] + c * q[2] + d * h * m[i + 1][1]];
  };
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// aTooth per vertex: x = how far into the enamel (below 0 is root), y = across (-1..1, beyond 1 where the edge
// is chipped), z = how far through the bourlette (0..1 is the band), w = which face (1 inner, -1 outer, 0 the edge)
function loft(S, lite) {
  const U = lite ? [-1, -0.8, -0.35, 0.35, 0.8, 1] : [-1, -0.93, -0.72, -0.38, 0, 0.38, 0.72, 0.93, 1];
  const C = U.length - 1, ring = 2 * C, nr = lite ? 7 : 11, nc = lite ? S.lite : S.rows;
  const L = run(S.L), R = run(S.R), vb = S.vb || S.vr * 1.15;
  const vs = [];
  for (let i = 0; i < nr; i++) vs.push(S.vr * Math.pow(i / nr, 2.1));
  for (let i = 0; i <= nc; i++) vs.push(S.vr + (1 - S.vr) * (i / nc));
  const pos = [], att = [], idx = [];
  vs.forEach((v, j) => {
    const a = L(v), b = R(v), w = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, dx = (b[0] - a[0]) / w, dy = (b[1] - a[1]) / w;
    const cv = Math.max(0, (v - S.vr) / (1 - S.vr)), bow = S.bow * Math.pow(Math.max(0, 1 - v / vb), 1.4), ci = j - nr;
    for (let k = 0; k < ring; k++) {
      const col = k <= C ? k : ring - k, u = U[col], au = Math.abs(u), side = Math.sign(u);
      const face = col === 0 || col === C ? 0 : k < C ? 1 : -1, f = face < 0 ? 1 : 0;
      let x = a[0] + (b[0] - a[0]) * (u + 1) / 2, y = a[1] + (b[1] - a[1]) * (u + 1) / 2 + bow * (1 - Math.pow(au, S.archP));
      // where the enamel ends: higher up the middle of the inner face, a little lower on the outer one
      const ve = S.vr + (face > 0 ? S.chev * (1 - Math.pow(au, 1.3)) : face < 0 ? -0.03 * (1 - u * u) : 0), d = v - ve, c = sstep(-0.02, 0.05, d);
      const lens = Math.max(0, 1 - u * u);
      const tC = Math.min(S.tc[f], S.kc[f] * w) * Math.pow(lens, S.pc[f]);
      const tR = S.tr[f] * (1 + 0.13 * Math.sin(u * 4.3 + v * 31 + 1) * Math.cos(v * 17 - u * 2.1)) * Math.sqrt(Math.min(1, v / (0.11 * S.vr))) * Math.sqrt(lens) * (1 + (f ? 0 : S.boss * Math.exp(-u * u / 0.2) * sstep(0.15 * S.vr, 0.9 * S.vr, v)));
      let uOut = u;
      if (face === 0 && ci > 0) {
        // the edge: saw teeth on every other row, fading in from the shoulder and out at the tip
        let amp = S.saw * Math.min(1, cv / 0.06) * Math.min(1, (1 - cv) / 0.05) * (ci % 2);
        const own = S.sawAt ? S.sawAt(side, v, ci) : -1;
        if (own >= 0) amp = own;
        x += dx * side * amp; y += dy * side * amp;
      }
      if (S.chip && side === S.chip.side && au > 0.9 && v > S.chip.v0 && v < S.chip.v1) {
        // a bite out of the edge, ragged, with no saw left on it
        const t = (v - S.chip.v0) / (S.chip.v1 - S.chip.v0), bite = Math.sin(t * Math.PI) ** 0.6 * (0.8 + 0.2 * Math.sin(t * 23)) * S.chip.depth * (face === 0 ? 1 : 0.5);
        const ex = a[0] + (b[0] - a[0]) * (u + 1) / 2, ey = a[1] + (b[1] - a[1]) * (u + 1) / 2;
        if (face === 0) { x = ex; y = ey; }
        x -= dx * side * bite; y -= dy * side * bite;
        uOut = side * (1 + (face === 0 ? 1 : 0.6) * Math.sin(t * Math.PI));
      }
      const th = (tR + (tC - tR) * c) * (face === 0 ? 0 : face);
      pos.push(x, th + S.curl(cv), -(y - 0.45));
      att.push(d, uOut, S.bourl > 0 ? d / S.bourl : 9, face);
    }
  });
  for (let j = 0; j < vs.length - 1; j++) for (let k = 0; k < ring; k++) {
    const a = j * ring + k, b = j * ring + (k + 1) % ring, c = (j + 1) * ring + (k + 1) % ring, d = (j + 1) * ring + k;
    idx.push(a, b, c, a, c, d);
  }
  // the small side cusps of a sand tiger: a little blade of its own on each shoulder
  for (const [cx, cy, h, w, lean] of S.cusps || []) {
    const n0 = pos.length / 3, rows = lite ? 3 : 5, seg = 6;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, r = (1 - t) ** 0.8;
      for (let k = 0; k < seg; k++) {
        const an = (k / seg) * Math.PI * 2;
        pos.push(cx + Math.cos(an) * w * 0.5 * r + lean * h * t * t, 0.012 + Math.sin(an) * w * 0.34 * r + 0.03 * t, -(cy + h * t - 0.45));
        att.push(0.2 + t, Math.cos(an) * 0.7, 9, Math.sin(an));
      }
    }
    for (let j = 0; j < rows; j++) for (let k = 0; k < seg; k++) {
      const a = n0 + j * seg + k, b = n0 + j * seg + (k + 1) % seg, c = n0 + (j + 1) * seg + (k + 1) % seg, d = n0 + (j + 1) * seg + k;
      idx.push(a, b, c, a, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aTooth', new THREE.Float32BufferAttribute(att, 4));
  g.setIndex(idx);
  // lie on the outer face, pressed a little into the sand, as the cutouts did
  g.computeBoundingBox();
  g.translate(0, -0.05 - g.boundingBox.min.y, 0);
  smoothNormals(g);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

// Normals shared by every vertex at the same place: the foot of the root and the tip close without a seam.
function smoothNormals(g) {
  const p = g.attributes.position, ix = g.index.array, acc = new Map(), key = (i) => `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3(), keys = [];
  for (let i = 0; i < p.count; i++) { keys.push(key(i)); if (!acc.has(keys[i])) acc.set(keys[i], new THREE.Vector3()); }
  for (let t = 0; t < ix.length; t += 3) {
    A.fromBufferAttribute(p, ix[t]); B.fromBufferAttribute(p, ix[t + 1]).sub(A); Cc.fromBufferAttribute(p, ix[t + 2]).sub(A);
    B.cross(Cc); // (as long as the triangle is large: big faces count for more)
    for (let e = 0; e < 3; e++) acc.get(keys[ix[t + e]]).add(B);
  }
  const n = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const v = acc.get(keys[i]); if (v.lengthSq() < 1e-20) v.set(0, 1, 0); A.copy(v).normalize(); n[i * 3] = A.x; n[i * 3 + 1] = A.y; n[i * 3 + 2] = A.z; }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
}

const GEO = {};
// Lying flat: the tip toward -Z, the inner face up, one unit long. `lite` is the lighter mesh for the many
// scattered over the sea bed.
export function toothGeometry(kind, lite = false) {
  const k = KIND[kind] ? kind : 'bull', id = k + (lite ? '_lite' : '');
  return GEO[id] || (GEO[id] = loft(KIND[k], lite));
}

// ---------------------------------------------------------------- colors
// (the enamel of each kind as the book shows it. Fossil colors are whatever minerals the seabed had)
export const TOOTH_COLOR = { sand_tiger: 0x46525f, lemon: 0x76593a, bull: 0x1f2125, tiger: 0x4a3423, megalodon: 0x596068 };
// what the root and the wear of the book's own tooth of each kind come out as (see the shader)
const TOOTH_SEED = { sand_tiger: 0.153, lemon: 0.28, bull: 0.12, tiger: 0.42, megalodon: 0.02 };
// phosphate black and blue-grey are the common ones, then slate and brown, now and then a tan or a honey one
// (kept darker than the sand, or nobody would ever find them)
const FAMILY = [0x1c1d20, 0x232a33, 0x39424e, 0x5a4733, 0x211d1b, 0x3a4654, 0x3d2c20, 0x1a1b1e, 0x3f454d, 0x66502c, 0x2a2d33, 0x33271f];
const _c = new THREE.Color();
// one more kind, from somebody who has its shape (src/play/teeth-kinds.js)
export function addTooth(kind, shape, color, seed) { KIND[kind] = shape; TOOTH_COLOR[kind] = color; TOOTH_SEED[kind] = seed; }
// the enamel color of the n-th tooth somebody lays out
export function toothTint(n, out = _c) {
  return out.set(FAMILY[Math.abs(n) % FAMILY.length]).offsetHSL((((n * 37) % 7) - 3) * 0.004, 0, (((n * 53) % 5) - 2) * 0.01);
}

// ---------------------------------------------------------------- material
const VERT_HEAD = /* glsl */ `
  attribute vec4 aTooth; varying vec4 vTooth; varying float vSeed; uniform float uSeed;`;
// (every tooth on the sand is its own: its root and its wear go by its own color, so they stay with it as it moves)
const VERT_BODY = /* glsl */ `
  vTooth = aTooth;
  #ifdef USE_INSTANCING_COLOR
    vSeed = fract(dot(instanceColor.rgb, vec3(371.0, 917.0, 533.0)));
  #else
    vSeed = uSeed;
  #endif`;
const FRAG_HEAD = /* glsl */ `
  varying vec4 vTooth; varying float vSeed; uniform float uDetail;
  float gEn = 0.0, gH = 0.0, gRo = 0.5, gK = 0.0;
  // a height that exists only in the shader, turned into a slope of the surface
  vec3 toothBump(vec3 vp, vec3 n, float h) {
    vec3 sx = dFdx(vp), sy = dFdy(vp);
    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1);
    vec3 v = abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    float l = length(v);
    return l > 1e-12 ? v / l : n;
  }`;
const FRAG_DIFFUSE = /* glsl */ `
  {
    // (across and along the tooth; its height leans in a little, so the steep sides are not smeared)
    vec2 q = vObj.xz + vObj.y * vec2(0.6, 0.8);
    float sd = vSeed, s2 = fract(sd * 7.31 + 0.17), s3 = fract(sd * 13.7 + 0.61), s4 = fract(sd * 29.3 + 0.4);
    float wear = smoothstep(0.55, 1.0, s2);
    // (detail finer than a pixel only glitters: let it go as the tooth gets small)
    float px = fwidth(q.x) + fwidth(q.y);
    float kMid = clamp(1.0 - px * 45.0, 0.0, 1.0), kFine = uDetail > 0.5 ? clamp(1.0 - px * 90.0, 0.0, 1.0) : 0.0;
    float n1 = vnoise(q * 6.0 + sd * 31.0), n2 = vnoise(q * 23.0 + 7.0);
    float au = min(abs(vTooth.y), 1.0), ling = smoothstep(0.0, 0.5, vTooth.w);
    float d = vTooth.x + 0.03 * (n1 - 0.5) + 0.012 * (n2 - 0.5), aa = max(px * 0.7, 0.003);
    gEn = smoothstep(-aa, aa, d);
    vec3 base = diffuseColor.rgb;
    float lum = dot(base, vec3(0.3333));
    float stri = 0.5, crack = 0.0, pores = 0.0, grain = 0.0;
    if (kFine > 0.0) {
      // fine lines from root to tip, hairline cracks along them, and the pits of the root
      stri = vnoise(vec2(q.x * 64.0 + sd * 9.0, q.y * 2.5));
      float cr = abs(vnoise(vec2(q.x * 9.0 + 1.2 * n1, q.y * 1.1 + sd * 5.0)) - 0.5);
      crack = (1.0 - smoothstep(0.0, px * 10.0 + 0.001, cr)) * smoothstep(0.45, 0.7, n1) * kFine;
      // (a pit is a small round dot somewhere in its cell, and not every cell has one)
      vec2 pp = q * 70.0;
      float ph = hash12(floor(pp) + 17.0);
      vec2 pf = fract(pp) - 0.5 - (vec2(ph, fract(ph * 7.13)) - 0.5) * 0.7;
      pores = (1.0 - smoothstep(0.04, 0.1 + 0.16 * fract(ph * 3.7), length(pf))) * step(0.6, fract(ph * 5.3)) * kFine;
      grain = vnoise(q * 150.0 + 9.0) - 0.5;
    }
    // enamel: the mineral color, clouded; on some a second, paler mineral in patches
    vec3 enamel = base * (0.8 + 0.42 * n1);
    float mott = smoothstep(0.42, 0.7, vnoise(q * 3.1 + sd * 17.0)) * smoothstep(0.55, 0.8, s4);
    enamel = mix(enamel, lum * vec3(1.55, 1.7, 1.9) + 0.02, mott * 0.6);
    enamel *= 1.0 + (stri - 0.5) * 0.22 * kFine;
    enamel *= 1.0 - 0.35 * crack;
    // thin at the cutting edge it reads paler; the beach-worn ones are scuffed pale all over
    enamel = mix(enamel, enamel * 1.5 + 0.025, smoothstep(0.82, 1.0, au) * 0.4);
    enamel = mix(enamel, enamel * 1.25 + 0.03, wear * 0.5);
    // the bourlette: a dark matte band between enamel and root on the inner face
    float zb = vTooth.z + (n2 - 0.5) * 0.25;
    float bour = ling * smoothstep(0.0, 0.12, zb) * (1.0 - smoothstep(0.85, 1.05, zb));
    enamel = mix(enamel, base * 0.22 + 0.003, bour * 0.92);
    // chips along the edge show the paler dentine under the enamel
    float chip = max(clamp(abs(vTooth.y) - 1.0, 0.0, 1.0), smoothstep(0.93, 1.0, au) * smoothstep(0.7, 0.8, vnoise(vec2(q.y * 26.0, sd * 40.0))) * 0.8);
    enamel = mix(enamel, mix(vec3(0.3, 0.24, 0.17), base * 2.2 + 0.04, 0.5), chip);
    // the root is bone, not enamel: it took a mineral of its own (tan, grey, grey-green or charcoal)
    vec3 rc = mix(vec3(0.135, 0.09, 0.05), vec3(0.08, 0.081, 0.079), step(0.3, s3));
    rc = mix(rc, vec3(0.066, 0.08, 0.048), step(0.55, s3));
    rc = mix(rc, base * 0.25 + vec3(0.026, 0.024, 0.022), step(0.72, s3));
    rc = mix(rc, base * 1.4 + 0.012, 0.2);
    float rn = vnoise(q * 31.0 + 3.0);
    vec3 root = rc * (0.74 + 0.3 * n2 + 0.22 * rn + 0.3 * grain * kFine) * (1.0 - 0.3 * pores);
    // the nutrient groove down the middle of the root's inner face
    float groove = ling * (1.0 - smoothstep(0.0, 0.045, au + 0.02 * (n2 - 0.5))) * (1.0 - smoothstep(-0.09, -0.03, d)) * smoothstep(-0.22, -0.1, d);
    root *= 1.0 - 0.5 * groove;
    diffuseColor.rgb = mix(root, enamel, gEn);
    gRo = mix(0.93, mix(mix(0.2, 0.52, wear) + 0.12 * (n2 - 0.5), 0.5, max(bour, chip)), gEn);
    float sc = length(dFdx(vViewPosition)) / max(length(dFdx(vObj)), 1e-7);
    gH = sc * mix(0.006 * rn + 0.0012 * grain - 0.006 * pores - 0.02 * groove, 0.0006 * (stri - 0.5) - 0.0015 * crack - 0.004 * chip, gEn);
    gK = kMid;
  }`;
const OPTS = {
  key: 'tooth_fossil', caustics: 0.4, rim: 0.1,
  vertexHead: VERT_HEAD, vertexBody: VERT_BODY, fragHead: FRAG_HEAD, fragDiffuse: FRAG_DIFFUSE,
  fragRoughness: 'roughnessFactor = gRo;',
  fragNormal: 'if (uDetail > 0.5 && gK > 0.01) normal = toothBump(-vViewPosition, normal, gH * gK);',
  // (seen from a hatchling's height a glossy tooth would be all sky: a fossil must stay dark, with the sun's glint on it)
  fragAO: 'reflectedLight.indirectSpecular *= mix(0.15, 0.5, gEn) * (vWPos.y < -0.2 ? 0.55 : 1.0);',
};
// The color set on it (or per instance) is the enamel. `seed` picks root and wear for a tooth drawn on its own;
// instanced teeth with a color each take theirs from that color.
export function toothMaterial(plain = false, seed = 0.12) {
  if (plain) return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.05 });
  return std({ color: 0xffffff, roughness: 0.3, metalness: 0.04 }, { ...OPTS, uniforms: { uSeed: { value: seed } } });
}
// the book's own tooth of a kind: its color, its root, its wear
export function toothLook(kind) {
  const m = toothMaterial(false, TOOTH_SEED[kind] ?? 0.12);
  m.color.set(TOOTH_COLOR[kind] || 0x33363c);
  return m;
}
