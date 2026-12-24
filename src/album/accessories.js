// Hitchhikers: the only things a sea turtle really wears. A Columbus crab riding by her tail, a remora under
// her plastron (at sea only), a sprig of sargassum caught on her carapace, a cluster of goose barnacles.
// Small procedural meshes, one draw each, moved a little in the vertex shader (the crab shifts its legs, the
// remora trails, the sprig and the barnacles sway). They hang on a TurtleModel through its one hook,
// `model.setAccessory(id)`, which calls the outfitter this file installs.
//
// Where a rider sits is found on the shell itself: a ray dropped onto the sculpted carapace (or sent up into
// the plastron) in the shell's own unit space, once per shell shape, so every species and every age fits.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/shared.js';
import { TurtleModel } from '../player/turtleModel.js';
import { HITCHHIKERS, byId } from './data.js';
import { lerp, clamp, mulberry32, TAU } from '../core/util.js';

const KEY = 'hatchling.wear';
const H = byId(HITCHHIKERS);
const _c = new THREE.Color(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- building blocks
// A piece of a rider: non-indexed, painted (a color, or fn(x, y, z, color)), with its part number and how
// freely each vertex moves (a number, or fn(x, y, z) -> 0..1) for the vertex shader.
function piece(geo, color, id = 0, weight = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  const p = g.attributes.position, n = p.count;
  const col = new Float32Array(n * 3), mv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (typeof color === 'function') color(x, y, z, _c); else _c.set(color);
    col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    mv[i * 2] = id; mv[i * 2 + 1] = typeof weight === 'function' ? weight(x, y, z) : weight;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aMove', new THREE.BufferAttribute(mv, 2));
  return g;
}
// a tapered limb from a to b (radius r0 at a, r1 at b), flattened across by `flat`
function limb(a, b, r0, r1, flat = 1, sides = 6) {
  const d = _b.copy(b).sub(a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1);
  g.translate(0, len / 2, 0);
  g.scale(1, 1, flat);
  g.applyQuaternion(_q.setFromUnitVectors(UP, d.normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}
const ball = (x, y, z, r, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h).translate(x, y, z);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const hash = (i, k = 0) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------- the Columbus crab
// Carapace one unit wide, facing +Z, standing on y = 0.
function crabGeometry() {
  const parts = [];
  const shell = new THREE.SphereGeometry(0.5, 24, 14);
  const p = shell.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // squarish with rounded corners, a touch wider toward the front, domed above and nearly flat below
    const sx = Math.sign(x) * Math.pow(Math.abs(x) * 2, 0.7) * 0.5, sz = Math.sign(z) * Math.pow(Math.abs(z) * 2, 0.78) * 0.5;
    p.setXYZ(i, sx * (1 + 0.1 * sz), (y > 0 ? y * 0.4 : y * 0.2) + 0.21, sz * 0.9);
  }
  shell.computeVertexNormals();
  // chestnut, paler toward the middle of the back, with the pale blotch many of them carry
  parts.push(piece(shell, (x, y, z, c) => {
    const blotch = Math.exp(-((x * x) / 0.02 + ((z + 0.06) * (z + 0.06)) / 0.012));
    c.set(0x6a3d1c).lerp(_tmp.set(0x9a6a36), clamp(y * 3.2 - 0.6, 0, 1) * 0.7).lerp(_tmp.set(0xe6dcc2), blotch * 0.85 * (y > 0.25 ? 1 : 0));
  }, 0, 0));
  const reach = (x, y, z) => clamp((Math.hypot(x, z) - 0.44) / 0.6, 0, 1);
  for (const s of [-1, 1]) {
    // four walking legs a side, flattened, fanned from the shoulder back to the hip
    for (let k = 0; k < 4; k++) {
      const th = (48 + k * 29) * Math.PI / 180, sp = (36 + k * 37) * Math.PI / 180;
      const base = V(s * 0.44 * Math.sin(th), 0.2, 0.42 * Math.cos(th));
      const d = V(s * Math.sin(sp), 0, Math.cos(sp));
      const knee = base.clone().addScaledVector(d, 0.3).setY(0.3);
      const ankle = knee.clone().addScaledVector(d, 0.25).setY(0.14);
      const tip = ankle.clone().addScaledVector(d, 0.1).setY(0);
      const id = k + (s > 0 ? 4 : 0) + 1;
      const paint = (x, y, z, c) => c.set(0x7a4a22).lerp(_tmp.set(0xb98a4e), reach(x, y, z));
      parts.push(piece(limb(base, knee, 0.062, 0.05, 0.6), paint, id, reach));
      parts.push(piece(limb(knee, ankle, 0.05, 0.034, 0.6), paint, id, reach));
      parts.push(piece(limb(ankle, tip, 0.034, 0.008, 0.7, 5), paint, id, reach));
      parts.push(piece(ball(knee.x, knee.y, knee.z, 0.052, 7, 5), paint, id, reach));
      parts.push(piece(ball(ankle.x, ankle.y, ankle.z, 0.036, 6, 4), paint, id, reach));
    }
    // the claws: small, equal, folded in front of the mouth
    const sh = V(s * 0.3, 0.17, 0.4), el = V(s * 0.44, 0.13, 0.6), wr = V(s * 0.22, 0.11, 0.72);
    const claw = (x, y, z, c) => c.set(0x8a5426).lerp(_tmp.set(0xe9d9b8), clamp((0.3 - Math.abs(x)) * 4, 0, 1) * clamp((z - 0.6) * 6, 0, 1));
    const cw = (x, y, z) => clamp((z - 0.4) * 0.9, 0, 0.3);
    parts.push(piece(limb(sh, el, 0.06, 0.07, 0.8), claw, 9 + (s > 0 ? 1 : 0), cw));
    parts.push(piece(limb(el, wr, 0.085, 0.07, 0.75, 7), claw, 9 + (s > 0 ? 1 : 0), cw));
    parts.push(piece(ball(el.x, el.y, el.z, 0.075, 7, 5), claw, 9 + (s > 0 ? 1 : 0), cw));
    parts.push(piece(limb(wr, V(s * 0.05, 0.13, 0.76), 0.05, 0.012, 0.8, 5), claw, 9 + (s > 0 ? 1 : 0), cw));
    parts.push(piece(limb(wr, V(s * 0.07, 0.07, 0.75), 0.04, 0.01, 0.8, 5), claw, 9 + (s > 0 ? 1 : 0), cw));
    // eyes on short stalks at the front corners
    parts.push(piece(limb(V(s * 0.33, 0.24, 0.4), V(s * 0.35, 0.31, 0.44), 0.03, 0.03, 1, 5), 0x5a3418, 0, 0));
    parts.push(piece(ball(s * 0.35, 0.33, 0.445, 0.048, 8, 6), 0x0b0907, 0, 0));
  }
  return mergeGeometries(parts);
}
const _tmp = new THREE.Color();

// ---------------------------------------------------------------- goose barnacles
// A cluster about one unit tall, rooted at the origin, leaning toward -Z (the way the water goes by).
function barnacleGeometry() {
  const parts = [], R = mulberry32(77);
  const N = 7;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU + R() * 0.7, r0 = i === 0 ? 0 : 0.1 + R() * 0.16;
    const size = i === 0 ? 1 : 0.5 + R() * 0.42;
    const base = V(Math.cos(a) * r0, 0, Math.sin(a) * r0 * 0.8);
    // each stalk leans out from the middle of the cluster and back
    const dir = V(Math.cos(a) * r0 * 1.6, 1, Math.sin(a) * r0 * 1.2 - 0.32).normalize();
    const stalkLen = 0.34 * size, mid = base.clone().addScaledVector(dir, stalkLen * 0.55), top = base.clone().addScaledVector(dir, stalkLen);
    mid.z -= 0.02;
    const wt = (x, y, z) => clamp(y / 0.95, 0, 1);
    // the rubbery stalk, dark as wet leather
    parts.push(piece(limb(base, mid, 0.07 * size, 0.06 * size, 1, 7), 0x33242a, i + 1, wt));
    parts.push(piece(limb(mid, top, 0.06 * size, 0.07 * size, 1, 7), 0x3b2a30, i + 1, wt));
    // the shell: five pale plates, flattened, coming to a point, with a dark seam and a rusty edge where it opens
    const cap = new THREE.SphereGeometry(0.5, 18, 14);
    const p = cap.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k) + 0.5, z = p.getZ(k);
      const taper = 1 - 0.55 * Math.pow(y, 1.8);
      p.setXYZ(k, x * 0.46 * taper + 0.07 * y * y, y * 0.62, z * 0.2 * (0.6 + 0.4 * taper));
    }
    cap.computeVertexNormals();
    const yaw = R() * TAU;
    cap.rotateY(yaw);
    cap.scale(size, size, size);
    cap.applyQuaternion(_q.setFromUnitVectors(UP, dir));
    const inv = _q.clone().invert();
    cap.translate(top.x, top.y, top.z);
    const cs = Math.cos(-yaw), sn = Math.sin(-yaw);
    parts.push(piece(cap, (x, y, z, c) => {
      // back in the plate's own frame, to draw its seams
      _a.set(x - top.x, y - top.y, z - top.z).applyQuaternion(inv).divideScalar(size);
      const lx = _a.x * cs + _a.z * sn, ly = _a.y;
      const seam = Math.exp(-Math.pow((lx - 0.02 - 0.12 * ly) / 0.035, 2)) + Math.exp(-Math.pow((ly - 0.3 - lx * 0.5) / 0.035, 2)) * (lx < 0.05 ? 1 : 0);
      const edge = clamp((lx - 0.1 - 0.1 * ly) * 9, 0, 1) * clamp(ly * 4, 0, 1);
      c.set(0xe8ecee).lerp(_tmp.set(0x9fb2bd), clamp(0.25 - ly, 0, 1) * 1.2).lerp(_tmp.set(0x2a2228), clamp(seam, 0, 1) * 0.75).lerp(_tmp.set(0xc8742c), edge * 0.8);
    }, i + 1, wt));
  }
  return mergeGeometries(parts);
}

// ---------------------------------------------------------------- the remora
// One unit long, nose toward +Z. The origin is the middle of the sucker plate on top of its head, so the node
// can be pressed against her plastron; the body trails away behind and a little below.
function remoraGeometry() {
  const parts = [];
  const RINGS = 28, SIDES = 16;
  const pos = [], idx = [], col = [], mv = [];
  const prof = (t) => Math.pow(Math.sin(Math.PI * Math.pow(clamp(t, 0, 1), 0.62)), 0.75); // blunt head, long taper
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS, z = 0.5 - t * 0.86;
    const k = Math.max(prof(t * 0.97 + 0.02), 0.06);
    const rx = 0.052 * k * (t < 0.3 ? 1.15 : 1), ry = 0.046 * k;
    const flatTop = t < 0.34 ? 1 - 0.55 * (1 - t / 0.34) * 0.9 : 1; // the head is flat on top, where the plate sits
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * TAU, cx = Math.sin(a), cy = Math.cos(a);
      const y = cy > 0 ? cy * ry * flatTop : cy * ry * 1.05;
      pos.push(cx * rx, y - 0.02, z);
      // dark slate, a darker band along each flank edged above and below with a pale line
      const side = Math.abs(cy);
      _c.set(0x3a4046);
      if (side < 0.2) _c.set(0x16191c);
      else if (side < 0.5 && t > 0.06 && t < 0.92) _c.set(0xc9cfcc);
      else if (cy < 0) _c.set(0x444a50);
      col.push(_c.r, _c.g, _c.b);
      mv.push(0, t);
    }
  }
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SIDES; j++) {
    const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES, c = a + SIDES, d = b + SIDES;
    idx.push(a, c, b, b, c, d);
  }
  // nose and tail caps
  const nose = pos.length / 3; pos.push(0, -0.024, 0.512); _c.set(0x2c3136); col.push(_c.r, _c.g, _c.b); mv.push(0, 0);
  for (let j = 0; j < SIDES; j++) idx.push(nose, j, (j + 1) % SIDES);
  let body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  body.setAttribute('aMove', new THREE.Float32BufferAttribute(mv, 2));
  body.setIndex(idx);
  body = body.toNonIndexed();
  body.computeVertexNormals();
  parts.push(body);
  const along = (x, y, z) => clamp((0.5 - z) / 0.98, 0, 1);
  // the sucker plate: an oval of cross slats, pale with dark gaps
  for (let i = 0; i < 16; i++) {
    const u = (i + 0.5) / 16, z = 0.445 - u * 0.25, w = 0.043 * Math.sqrt(Math.max(0, 1 - Math.pow(u * 2 - 1, 2))) + 0.006;
    const slat = new THREE.BoxGeometry(w * 2, 0.005, 0.0105).translate(0, 0.001, z);
    parts.push(piece(slat, i % 2 ? 0xb9c0bd : 0x7f8a8a, 0, along));
  }
  parts.push(piece(new THREE.CylinderGeometry(0.05, 0.05, 0.004, 16).scale(1, 1, 2.7).translate(0, -0.003, 0.32), 0x23272b, 0, along));
  // fins: thin dark blades with a pale edge
  const fin = (pts, pale = 0.7) => {
    // pts: [root front, root back, tip] ; a two-sided triangle with a little thickness is not worth it at this size
    const g = new THREE.BufferGeometry();
    const [a, b, c] = pts;
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...b], 3));
    g.computeVertexNormals();
    return piece(g, (x, y, z, cc) => { const tip = Math.abs(x - c[0]) + Math.abs(y - c[1]) + Math.abs(z - c[2]) < 1e-4; cc.set(0x23272b).lerp(_tmp.set(0xdfe4e1), tip ? pale : 0); }, 0, along);
  };
  parts.push(fin([[0, 0.012, -0.02], [0, 0.0, -0.3], [0, 0.07, -0.16]])); // the long low fin of the back
  parts.push(fin([[0, -0.05, -0.02], [0, -0.03, -0.3], [0, -0.115, -0.16]])); // and its twin underneath
  parts.push(fin([[0, -0.02, -0.33], [0, -0.02, -0.37], [0, 0.065, -0.5]], 0.9)); // tail, two lobes
  parts.push(fin([[0, -0.02, -0.33], [0, -0.02, -0.37], [0, -0.105, -0.5]], 0.9));
  parts.push(fin([[0, -0.02, -0.34], [0, -0.03, -0.37], [0, -0.02, -0.47]], 0.2));
  for (const s of [-1, 1]) {
    parts.push(fin([[s * 0.045, -0.015, 0.2], [s * 0.045, -0.03, 0.14], [s * 0.13, -0.035, 0.06]], 0.5)); // pectorals
    parts.push(fin([[s * 0.02, -0.062, 0.16], [s * 0.02, -0.062, 0.11], [s * 0.05, -0.1, 0.04]], 0.5)); // pelvics
    parts.push(piece(ball(s * 0.046, -0.012, 0.4, 0.0085, 7, 5), 0x0a0a0a, 0, along)); // eyes
  }
  // (the plate, not the middle of the fish, is what touches her)
  return mergeGeometries(parts).translate(0, 0, -0.32);
}

// ---------------------------------------------------------------- the sargassum sprig
// Built over a surface: `at(u)` gives a point and its normal along the strand for u = 0..1 (in the space the
// leaves should be true to shape in), `out(v)` turns a finished vertex into the space the mesh lives in.
function sprigGeometry(at, out = null, seed = 5, scale = 1) {
  const parts = [], R = mulberry32(seed), K = scale;
  const STEPS = 15;
  const pts = [], nrm = [];
  for (let i = 0; i <= STEPS; i++) { const s = at(i / STEPS); pts.push(s.p.clone().addScaledVector(s.n, 0.012 * K)); nrm.push(s.n.clone()); }
  const sway = (i) => clamp((i / STEPS - 0.25) / 0.75, 0, 1); // the free end moves the most
  for (let i = 0; i < STEPS; i++) {
    const w0 = sway(i), w1 = sway(i + 1);
    const g = limb(pts[i], pts[i + 1], 0.0075 * K, 0.0068 * K, 1, 5);
    parts.push(piece(g, 0x6d5220, i, (x, y, z) => lerp(w0, w1, clamp(_a.set(x, y, z).sub(pts[i]).length() / pts[i].distanceTo(pts[i + 1]), 0, 1)) * 0.6));
    const dir = _b.copy(pts[i + 1]).sub(pts[i]).normalize().clone(), n = nrm[i], side = new THREE.Vector3().crossVectors(n, dir).normalize();
    // leaves: narrow, saw edged, alternating, lying nearly flat with their tips lifted
    for (const s of i % 2 ? [1] : [-1, 1]) {
      if (R() < 0.12) continue;
      const len = (0.07 + R() * 0.05) * K, wid = len * (0.2 + R() * 0.06), ang = (0.7 + R() * 0.5) * s, lift = 0.25 + R() * 0.5;
      const ld = dir.clone().multiplyScalar(Math.cos(ang)).addScaledVector(side, Math.sin(ang)).addScaledVector(n, lift * 0.35).normalize();
      const lw = new THREE.Vector3().crossVectors(n, ld).normalize();
      const root = pts[i].clone().lerp(pts[i + 1], R());
      const P = [], N = 6;
      for (let k = 0; k <= N; k++) {
        const u = k / N, half = wid * Math.sin(Math.PI * Math.pow(u, 0.75)) * (k % 2 ? 1 : 0.8) + 0.0012 * K;
        const c = root.clone().addScaledVector(ld, len * u).addScaledVector(n, len * 0.3 * u * u * lift);
        P.push(c.clone().addScaledVector(lw, -half), c.clone().addScaledVector(lw, half));
      }
      const arr = [];
      for (let k = 0; k < N; k++) { const a = P[k * 2], b = P[k * 2 + 1], c = P[k * 2 + 2], d = P[k * 2 + 3]; for (const v of [a, b, c, b, d, c]) arr.push(v.x, v.y, v.z); }
      const g2 = new THREE.BufferGeometry();
      g2.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      g2.computeVertexNormals();
      const tone = 0.75 + R() * 0.5, ws = sway(i);
      parts.push(piece(g2, (x, y, z, c) => c.set(0xa8842c).multiplyScalar(tone).lerp(_tmp.set(0xd9b850), clamp(_a.set(x, y, z).sub(root).length() / len, 0, 1) * 0.5), i + 0.5 * s,
        (x, y, z) => clamp(ws * 0.6 + 0.5 * _a.set(x, y, z).sub(root).length() / len, 0, 1)));
      // the gas bladders that keep the weed afloat: small beads on short stalks
      if (R() < 0.62) {
        const br = (0.0085 + R() * 0.004) * K, bp = root.clone().addScaledVector(ld, len * 0.22).addScaledVector(n, br * 1.5 + 0.004 * K).addScaledVector(lw, (R() - 0.5) * wid);
        parts.push(piece(limb(root, bp, 0.003 * K, 0.003 * K, 1, 4), 0x7d6126, i, ws * 0.7));
        parts.push(piece(ball(bp.x, bp.y, bp.z, br, 8, 6), (x, y, z, c) => c.set(0xcfae4c).lerp(_tmp.set(0xf0dc8e), clamp((y - bp.y) / br * 0.5 + 0.3, 0, 1) * 0.5), i, ws * 0.8));
      }
    }
  }
  const g = mergeGeometries(parts);
  if (out) {
    // (into the shell's own unit space: positions divide by her scale, normals multiply by it)
    const p = g.attributes.position, nn = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      out(_a.fromBufferAttribute(p, i), false); p.setXYZ(i, _a.x, _a.y, _a.z);
      out(_a.fromBufferAttribute(nn, i), true); _a.normalize(); nn.setXYZ(i, _a.x, _a.y, _a.z);
    }
  }
  return g;
}

// ---------------------------------------------------------------- where things sit on her
// A vertical ray against a shell part in its own unit space: the highest point under (x, z), or the lowest.
const TRI = new WeakMap();
function tris(geo) {
  let t = TRI.get(geo);
  if (!t) {
    const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const v = ix ? ix.getX(i) : i; a[i * 3] = p.getX(v); a[i * 3 + 1] = p.getY(v); a[i * 3 + 2] = p.getZ(v); }
    TRI.set(geo, (t = a));
  }
  return t;
}
function cast(geo, x, z, fromAbove = true) {
  const t = tris(geo);
  let best = null, by = fromAbove ? -1e9 : 1e9;
  for (let i = 0; i < t.length; i += 9) {
    const ax = t[i], az = t[i + 2], bx = t[i + 3], bz = t[i + 5], cx = t[i + 6], cz = t[i + 8];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v;
    if (u < 0 || v < 0 || w < 0) continue;
    const y = u * t[i + 1] + v * t[i + 4] + w * t[i + 7];
    if (fromAbove ? y > by : y < by) { by = y; best = i; }
  }
  if (best === null) return null;
  const i = best;
  _a.set(t[i + 3] - t[i], t[i + 4] - t[i + 1], t[i + 5] - t[i + 2]); _b.set(t[i + 6] - t[i], t[i + 7] - t[i + 1], t[i + 8] - t[i + 2]);
  const n = new THREE.Vector3().crossVectors(_a, _b).normalize();
  if (fromAbove ? n.y < 0 : n.y > 0) n.negate();
  return { p: new THREE.Vector3(x, by, z), n };
}
// the same, averaged over a small patch (one facet of a sculpted scute is a poor judge of which way is up)
function seat(geo, x, z, fromAbove = true, r = 0.06) {
  const c = cast(geo, x, z, fromAbove);
  if (!c) return null;
  for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { const s = cast(geo, x + dx, z + dz, fromAbove); if (s) c.n.add(s.n); }
  c.n.normalize();
  return c;
}

// where each rider sits, in shell unit space (x to her right... the shell is symmetric; +z is her head)
const SEATS = {
  crab: { x: 0.0, z: -0.74, above: true },
  barnacles: { x: 0.4, z: -0.3, above: true },
  remora: { x: 0.16, z: 0.3, above: false },
};
// the sprig's strand: over her left shoulder, across the first scutes and off the edge of the shell
const STRAND = [[-0.08, 0.52], [-0.22, 0.44], [-0.38, 0.33], [-0.52, 0.2], [-0.66, 0.06], [-0.8, -0.08], [-0.96, -0.2], [-1.1, -0.3], [-1.22, -0.42]];
const S0 = new THREE.Vector3(0.4, 0.185, 0.5); // a shell's usual scale: the sprig is true to shape at this, and close to it at any age
function strandOn(geo) {
  // points and normals along the strand, in body proportions (unit space times S0)
  const pts = [];
  let last = null;
  for (const [x, z] of STRAND) {
    const c = cast(geo, x, z, true);
    if (c && c.p.y > -0.05) { last = { p: c.p.clone().multiply(S0), n: c.n.clone().divide(S0).normalize() }; pts.push(last); }
    else if (last) {
      // past the rim it hangs free, sagging a little
      const k = pts.length;
      pts.push({ p: new THREE.Vector3(x, 0, z).multiply(S0).setY(last.p.y - 0.012 * (k - 3)), n: new THREE.Vector3(-0.5, 0.86, 0).normalize() });
    }
  }
  if (pts.length < 3) return null;
  const curve = new THREE.CatmullRomCurve3(pts.map((q) => q.p));
  return (u) => {
    const f = u * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), k = f - i;
    return { p: curve.getPoint(u), n: pts[i].n.clone().lerp(pts[i + 1].n, k).normalize() };
  };
}

// ---------------------------------------------------------------- materials
const GEO = {};
const geometry = (id) => GEO[id] || (GEO[id] = id === 'crab' ? crabGeometry() : id === 'barnacles' ? barnacleGeometry() : remoraGeometry());
const SPRIG = new WeakMap(); // one sprig per shell shape

const HEAD = 'attribute vec2 aMove; uniform vec4 uWear;'; // uWear: liveliness, a number of her own, how hard the water goes by, shown (0..1)
const MOTION = {
  // legs lift, reach and set down one after another; the claws fidget
  crab: /* glsl */ `
    {
      float w = aMove.y, ph = uTime * (1.4 + 2.2 * uWear.x) + aMove.x * 2.4 + uWear.y;
      float step = smoothstep(0.55, 1.0, sin(ph)) * w;
      transformed.y += step * 0.085;
      transformed.xz += normalize(position.xz + vec2(1e-4)) * cos(ph) * w * 0.03;
      // pressed down against her shell when the water rushes by
      transformed.y *= 1.0 - 0.22 * uWear.z * (1.0 - w);
    }`,
  barnacles: /* glsl */ `
    {
      float w = aMove.y * aMove.y;
      transformed.x += sin(uTime * 1.7 + aMove.x * 1.9 + uWear.y) * w * 0.05 * (0.4 + uWear.x);
      transformed.z += cos(uTime * 1.3 + aMove.x * 2.7 + uWear.y) * w * 0.04 * (0.4 + uWear.x) - w * 0.2 * uWear.z;
      transformed.y -= w * 0.06 * uWear.z;
    }`,
  // the head holds on; the body follows in a slow wave that tightens when she swims hard
  remora: /* glsl */ `
    {
      float t = aMove.y, w = t * t;
      float ph = uTime * (2.2 + 2.6 * uWear.x) - t * 5.2 + uWear.y;
      transformed.x += sin(ph) * w * (0.05 + 0.05 * uWear.x);
      transformed.y -= w * 0.1 * (1.0 - 0.75 * uWear.z);
    }`,
  // leaves and the free end stir; under way the whole strand streams back
  sprig: /* glsl */ `
    {
      float w = aMove.y;
      float ph = uTime * 1.6 + aMove.x * 1.3 + uWear.y;
      transformed.y += sin(ph) * w * 0.07 * (0.35 + uWear.x);
      transformed.x += cos(ph * 0.8) * w * 0.03 * (0.35 + uWear.x);
      transformed.z -= w * w * 0.16 * uWear.z;
    }`,
};
const LOOK = {
  crab: { roughness: 0.46, frag: 'diffuseColor.rgb *= 0.72 + 0.5 * vnoise(vObj.xz * 13.0 + 2.0) * vnoise(vObj.zx * 31.0);' },
  barnacles: { roughness: 0.38, frag: 'diffuseColor.rgb *= 0.86 + 0.2 * vnoise(vObj.xy * 18.0);' },
  remora: { roughness: 0.34, frag: '' },
  sprig: { roughness: 0.6, frag: 'diffuseColor.rgb *= 0.85 + 0.3 * vnoise(vObj.xz * 40.0);', translucency: 0.55, side: THREE.DoubleSide },
};
function material(id) {
  const L = LOOK[id];
  const m = std({ vertexColors: true, roughness: L.roughness, metalness: 0, side: L.side ?? THREE.FrontSide }, {
    key: 'wear_' + id, caustics: 0.7, rim: 0.06, translucency: L.translucency ?? 0,
    uniforms: { uWear: { value: new THREE.Vector4(0.3, Math.random() * 6.28, 0, 1) } },
    vertexHead: HEAD, vertexTransform: MOTION[id], fragDiffuse: L.frag,
  });
  return m;
}

// ---------------------------------------------------------------- one rider on one turtle
class Hitch {
  constructor(model, id) {
    this.model = model; this.id = id;
    this.mat = material(id);
    this.u = this.mat.userData.uniforms.uWear.value;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'hitch_' + id;
    this.node = new THREE.Group();
    this.node.add(this.mesh);
    this.t = Math.random() * 10;
    this.show = 0;
    this.live = 0.3; this.flow = 0;
    this.geo = null; this.m = -1;
    this.fit();
  }

  // (again when she changes species or grows: the seat follows the shell)
  fit() {
    const M = this.model, shell = M.shell, geo = shell.geometry, id = this.id;
    const sameShell = geo === this.geo;
    this.geo = geo; this.m = M.maturity;
    if (id === 'sprig') {
      if (!sameShell) {
        let g = SPRIG.get(geo);
        if (!g) {
          const at = strandOn(geo);
          g = at ? sprigGeometry(at, (v, isNormal) => (isNormal ? v.multiply(S0) : v.divide(S0))) : new THREE.BufferGeometry();
          SPRIG.set(geo, g);
        }
        this.mesh.geometry = g;
        if (this.node.parent !== shell) shell.add(this.node);
      }
      return;
    }
    if (this.node.parent !== M.body) M.body.add(this.node);
    if (!sameShell) { this.mesh.geometry = geometry(id); this.seat = seat(geo, SEATS[id].x, SEATS[id].z, SEATS[id].above); }
    const S = shell.scale, m = clamp(M.maturity, 0, 1);
    const s = this.seat || { p: new THREE.Vector3(0, SEATS[id].above ? 0.9 : -0.3, SEATS[id].z), n: new THREE.Vector3(0, SEATS[id].above ? 1 : -1, 0) };
    // from the shell's unit space into her body's (the shell is scaled unevenly: points multiply, normals divide)
    const p = _a.copy(s.p).multiply(S).add(shell.position), n = _n.copy(s.n).divide(S).normalize();
    this.home = (this.home || new THREE.Vector3()).copy(p);
    this.up = (this.up || new THREE.Vector3()).copy(n);
    let size, fwd;
    if (id === 'crab') { size = lerp(0.2, 0.115, m); fwd = _b.set(0.35, 0, -1); }
    else if (id === 'barnacles') { size = lerp(0.2, 0.15, m); fwd = _b.set(0, 0, 1); }
    else { size = lerp(0.62, 0.6, m); fwd = _b.set(-0.12, 0, 1); n.negate().lerp(UP, 0.5).normalize(); } // its back is toward her, and it hangs level
    // stand on the surface: y along its normal, z as near `fwd` as the surface allows
    const z = fwd.addScaledVector(n, -fwd.dot(n)).normalize(), x = new THREE.Vector3().crossVectors(n, z).normalize();
    this.node.quaternion.setFromRotationMatrix(_m.makeBasis(x, n, z));
    this.base = (this.base || new THREE.Quaternion()).copy(this.node.quaternion);
    this.side = (this.side || new THREE.Vector3()).copy(x);
    this.size = size;
    this.node.position.copy(p);
    if (id === 'remora') this.node.position.addScaledVector(n, -0.012);
    this.node.scale.setScalar(size);
  }

  // a: what TurtleModel.animate was given ({ mode, phase, amp, glide, turn })
  update(dt, a) {
    const M = this.model, id = this.id;
    if (M.shell.geometry !== this.geo || Math.abs(M.maturity - this.m) > 0.004) this.fit();
    const swim = a.mode === 'swim';
    // (a remora has no business on a beach: it lets go in the shallows and finds her again past the surf)
    const want = M.shell.visible && (id !== 'remora' || swim) ? 1 : 0;
    this.show += (want - this.show) * Math.min(1, dt * 3 + (dt === 0 ? 1 : 0));
    this.node.visible = M.shell.visible && this.show > 0.02;
    if (!this.node.visible) return;
    this.t += dt;
    const amp = a.amp ?? 0.3, glide = a.glide ?? 0;
    this.live += ((swim ? 0.25 + 0.5 * amp : 0.2 + 0.6 * amp) - this.live) * Math.min(1, dt * 2);
    this.flow += ((swim ? clamp(amp * 0.7 + glide * 0.5, 0, 1) : 0) - this.flow) * Math.min(1, dt * 1.5);
    this.u.x = this.live; this.u.z = this.flow; this.u.w = this.show;
    if (id === 'remora') {
      this.node.scale.setScalar(this.size * (0.3 + 0.7 * this.show));
    } else if (id === 'crab') {
      // every few seconds it shuffles a step sideways and turns to look about, then holds still again
      const k = this.t * 0.23, hop = Math.sin(k * TAU) * 0.6 + Math.sin(k * TAU * 2.7 + 1.3) * 0.4;
      this.node.position.copy(this.home).addScaledVector(this.side, hop * this.size * 0.16 * (1 - this.flow));
      this.node.quaternion.copy(this.base).multiply(_q.setFromAxisAngle(UP, Math.sin(k * TAU * 1.3 + 0.7) * 0.35 * (1 - 0.6 * this.flow)));
    }
  }

  dispose() {
    if (this.node.parent) this.node.parent.remove(this.node);
    this.mat.dispose();
  }
}

// A rider on its own, for the book's plates: plain materials (the studio has its own lights).
export function wearSubject(id) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: LOOK[id] ? LOOK[id].roughness : 0.5, metalness: 0, side: THREE.DoubleSide });
  let g;
  if (id === 'sprig') {
    if (!GEO.sprigFlat) {
      // laid out on a table: a gentle arc
      GEO.sprigFlat = sprigGeometry((u) => ({ p: new THREE.Vector3((u - 0.5) * 0.62, 0.03 * Math.sin(u * 3.1), 0.05 * Math.sin(u * 5.0)), n: new THREE.Vector3(0, 1, 0) }), null, 9, 1.25);
    }
    g = GEO.sprigFlat;
  } else g = geometry(id);
  return new THREE.Mesh(g, mat);
}

// ---------------------------------------------------------------- what she is wearing
export class Wardrobe {
  constructor(game, guide) {
    this.game = game; this.guide = guide;
    this.id = '';
    try { const v = localStorage.getItem(KEY); if (v && H[v]) this.id = v; } catch (e) { /* storage unavailable */ }
    this.onChange = null;
    TurtleModel.outfitter = (model, id) => (H[id] ? new Hitch(model, id) : null);
    this.apply();
  }
  unlocked(id) {
    const h = H[id];
    if (!h) return false;
    if (!h.need) return true;
    return (this.guide.progress[h.need[0]] || 0) >= h.need[1];
  }
  // how far along a locked one is: [have, need]
  toward(id) { const h = H[id]; return h && h.need ? [Math.min(this.guide.progress[h.need[0]] || 0, h.need[1]), h.need[1]] : [1, 1]; }
  // what she may choose from: nothing at all, then every rider she has earned
  options() { return ['', ...HITCHHIKERS.filter((h) => this.unlocked(h.id)).map((h) => h.id)]; }
  current() { return this.id && this.unlocked(this.id) ? this.id : null; }
  set(id) {
    id = id || '';
    if (id && !this.unlocked(id)) return false;
    this.id = id;
    try { localStorage.setItem(KEY, id); } catch (e) { /* storage unavailable */ }
    this.apply();
    if (this.onChange) this.onChange(this.current());
    return true;
  }
  cycle(d) { const o = this.options(), i = Math.max(0, o.indexOf(this.id)); this.set(o[(i + d + o.length) % o.length]); }
  apply() {
    const P = this.game.player, m = P && P.model, id = this.current();
    if (m && m.setAccessory && (m.accessoryId || null) !== id) m.setAccessory(id);
  }
}
