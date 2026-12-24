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
// Planes minutus: a smooth, nearly square carapace, stout flattened legs held close, two small equal claws.
// Carapace one unit wide, facing +Z, standing on y = 0.
function crabGeometry() {
  const parts = [];
  const shell = new THREE.SphereGeometry(0.5, 28, 16);
  const p = shell.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // a rounded square in plan (a superellipse), a touch wider toward the front, domed above, nearly flat below
    const r = Math.hypot(x, z), a = Math.atan2(x, z), k = r > 1e-5 ? Math.pow(Math.pow(Math.abs(Math.sin(a)), 3.4) + Math.pow(Math.abs(Math.cos(a)), 3.4), -1 / 3.4) : 1;
    const X = Math.sin(a) * r * k, Z = Math.cos(a) * r * k;
    // (a shallow groove behind the eyes and a faint ridge to each side: the regions of a crab's back)
    const groove = 0.018 * Math.exp(-Math.pow((Z - 0.12) / 0.07, 2)) * Math.exp(-Math.pow(X / 0.3, 2)) * (y > 0 ? 1 : 0);
    p.setXYZ(i, X * (1 + 0.1 * Z) * 1.0, (y > 0 ? y * 0.34 - groove : y * 0.16) + 0.19, Z * 0.9);
  }
  shell.computeVertexNormals();
  // chestnut and olive, paler on the crown of the back, with the pale blotch many of them carry
  parts.push(piece(shell, (x, y, z, c) => {
    const top = clamp((y - 0.19) / 0.17, 0, 1), blotch = Math.exp(-((x * x) / 0.02 + ((z + 0.12) * (z + 0.12)) / 0.012)) * top;
    const speck = hash(Math.round(x * 23) + Math.round(z * 29) * 57, 3);
    c.set(0x55311a).lerp(_tmp.set(0x8e6233), top * (0.55 + 0.35 * speck)).lerp(_tmp.set(0xd9c9a4), clamp(blotch * 1.1, 0, 0.7));
  }, 0, 0));
  const reach = (x, y, z) => clamp((Math.hypot(x, z) - 0.42) / 0.42, 0, 1);
  const legPaint = (x, y, z, c) => { const r = reach(x, y, z); c.set(0x6b411f).lerp(_tmp.set(0xc49a5c), r * r).multiplyScalar(0.85 + 0.3 * Math.abs(Math.sin(r * 9))); };
  for (const s of [-1, 1]) {
    // four walking legs a side: short, flat, bent down at the knee, fanned from the shoulder back to the hip
    for (let k = 0; k < 4; k++) {
      const th = (52 + k * 28) * Math.PI / 180, sp = (40 + k * 36) * Math.PI / 180;
      const base = V(s * 0.43 * Math.sin(th), 0.17, 0.4 * Math.cos(th));
      const d = V(s * Math.sin(sp), 0, Math.cos(sp));
      const knee = base.clone().addScaledVector(d, 0.22).setY(0.25);
      const ankle = knee.clone().addScaledVector(d, 0.15).setY(0.11);
      const tip = ankle.clone().addScaledVector(d, 0.05).setY(0);
      const id = k + (s > 0 ? 4 : 0) + 1;
      parts.push(piece(limb(base, knee, 0.075, 0.066, 0.5, 7), legPaint, id, reach));
      parts.push(piece(limb(knee, ankle, 0.064, 0.046, 0.55, 7), legPaint, id, reach));
      parts.push(piece(limb(ankle, tip, 0.044, 0.01, 0.7, 5), legPaint, id, reach));
      parts.push(piece(ball(knee.x, knee.y, knee.z, 0.062, 7, 5).scale(1, 0.8, 1).translate(0, knee.y * 0.2, 0), legPaint, id, reach));
      parts.push(piece(ball(ankle.x, ankle.y, ankle.z, 0.045, 6, 4), legPaint, id, reach));
    }
    // the claws: stout and equal, folded across the front
    const sh = V(s * 0.3, 0.15, 0.38), el = V(s * 0.47, 0.13, 0.55), wr = V(s * 0.24, 0.11, 0.69), g = 9 + (s > 0 ? 1 : 0);
    const claw = (x, y, z, c) => c.set(0x7a4a22).lerp(_tmp.set(0xf1e4c6), clamp((0.26 - Math.abs(x)) * 5, 0, 1) * clamp((z - 0.58) * 7, 0, 1));
    const cw = (x, y, z) => clamp((z - 0.4) * 0.8, 0, 0.26);
    parts.push(piece(limb(sh, el, 0.07, 0.085, 0.8, 7), claw, g, cw));
    parts.push(piece(limb(el, wr, 0.105, 0.085, 0.72, 8), claw, g, cw));
    parts.push(piece(ball(el.x, el.y, el.z, 0.09, 8, 6), claw, g, cw));
    parts.push(piece(limb(wr, V(s * 0.04, 0.135, 0.735), 0.062, 0.014, 0.8, 6), claw, g, cw));
    parts.push(piece(limb(wr, V(s * 0.06, 0.07, 0.73), 0.05, 0.012, 0.8, 6), claw, g, cw));
    // eyes on short stalks at the front corners
    parts.push(piece(limb(V(s * 0.34, 0.2, 0.37), V(s * 0.37, 0.27, 0.41), 0.032, 0.03, 1, 6), 0x5a3418, 0, 0));
    parts.push(piece(ball(s * 0.375, 0.29, 0.415, 0.05, 9, 7), 0x0b0907, 0, 0));
  }
  return mergeGeometries(parts);
}
const _tmp = new THREE.Color();

// ---------------------------------------------------------------- goose barnacles
// Lepas: a dark rubbery stalk, and on it a flat almond of five pale plates with dark seams and a rusty lip.
// A cluster about one unit tall, rooted at the origin, trailing toward -Z (the way the water goes by).
function barnacleGeometry() {
  const parts = [], R = mulberry32(31);
  const N = 6;
  for (let i = 0; i < N; i++) {
    const a = (i / (N - 1)) * 2.4 - 1.2 + (R() - 0.5) * 0.3, r0 = i === 2 ? 0.02 : 0.1 + R() * 0.12;
    const size = [0.62, 0.8, 1, 0.9, 0.7, 0.52][i] * (0.92 + R() * 0.16);
    const base = V(Math.sin(a) * r0, 0, -Math.abs(Math.cos(a)) * r0 * 0.5 + (R() - 0.5) * 0.08);
    // each stalk fans out to the side and trails back
    const dir = V(Math.sin(a) * 0.55, 1, -0.55 - R() * 0.25).normalize();
    const stalk = 0.36 * size, r = 0.062 * size;
    const wt = (x, y, z) => clamp(Math.hypot(y, z) / 0.9, 0, 1);
    // the stalk: wrinkled, dark as wet leather, a little thicker where it meets the shell
    let prev = base.clone();
    for (let k = 1; k <= 4; k++) {
      const next = base.clone().addScaledVector(dir, stalk * k / 4);
      next.z -= 0.02 * size * Math.sin(k * 0.8);
      parts.push(piece(limb(prev, next, r * (k % 2 ? 1.12 : 0.98), r * (k % 2 ? 0.98 : 1.1), 1, 7), (x, y, z, c) => c.set(0x2c1f25).lerp(_tmp.set(0x5a3f44), k / 5), i + 1, wt));
      prev = next;
    }
    const top = prev;
    // the shell
    const cap = new THREE.SphereGeometry(0.5, 20, 12);
    const p = cap.attributes.position;
    const prof = (t) => Math.max(Math.pow(Math.sin(Math.PI * Math.pow(clamp(t, 0, 1), 0.78)), 0.5), 0.34 * (1 - t));
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k) * 2, t = p.getY(k) + 0.5, z = p.getZ(k) * 2, w = prof(t);
      p.setXYZ(k, x * 0.25 * w + 0.06 * t * t, t * 0.6, z * 0.075 * (0.45 + 0.55 * w));
    }
    cap.computeVertexNormals();
    // painted in its own frame: x across (the lip is +x, the keel -x), y up
    const painted = piece(cap, (x, y, z, c) => {
      const t = y / 0.6, w = 0.25 * prof(t), u = (x - 0.06 * t * t) / Math.max(w, 1e-3); // -1 keel .. +1 lip
      const line = (d, wd) => Math.exp(-Math.pow(d / wd, 2));
      const seam = Math.max(line(u + 0.52, 0.09), line(t - (0.47 + 0.14 * u), 0.03) * (u > -0.52 ? 1 : 0), line(t - 0.07, 0.035));
      const lip = clamp((u - 0.72) * 5, 0, 1) * clamp((t - 0.12) * 6, 0, 1) * clamp((0.93 - t) * 8, 0, 1);
      c.set(0xe9eef2).lerp(_tmp.set(0xaebfcb), clamp(0.5 - t, 0, 0.5) * 0.9 + 0.12 * Math.abs(Math.sin(t * 34))).lerp(_tmp.set(0x231c22), clamp(seam, 0, 1) * 0.85).lerp(_tmp.set(0xd07a26), lip * 0.9);
    }, i + 1, 0);
    painted.rotateY((R() - 0.5) * 1.0 + (Math.sin(a) > 0 ? 0.5 : -0.5));
    painted.scale(size, size, size);
    painted.applyQuaternion(_q.setFromUnitVectors(UP, dir));
    painted.translate(top.x, top.y - 0.03 * size, top.z);
    // (how freely it moves is known only now that it stands where it stands)
    const pp = painted.attributes.position, mv = painted.attributes.aMove;
    for (let k = 0; k < pp.count; k++) mv.setY(k, wt(pp.getX(k), pp.getY(k), pp.getZ(k)));
    painted.computeVertexNormals();
    parts.push(painted);
  }
  return mergeGeometries(parts);
}

// ---------------------------------------------------------------- the remora
// A sharksucker: slender, flat headed, a dark band down each flank between two pale lines, long low fins, and on
// top of its head the oval plate of slats it holds on with. One unit long, nose toward +Z. The origin is the
// middle of that plate, so the node can be pressed against her plastron; the body trails away behind.
function remoraGeometry() {
  const parts = [];
  const RINGS = 30, SIDES = 20, Z0 = 0.5, LEN = 0.86;
  const spline = (pts) => { const c = new THREE.SplineCurve(pts.map(([t, v]) => new THREE.Vector2(t, v))); const tab = c.getSpacedPoints(120); return (t) => { let lo = 0; while (lo < tab.length - 2 && tab[lo + 1].x < t) lo++; const a = tab[lo], b = tab[lo + 1]; return a.y + (b.y - a.y) * clamp((t - a.x) / Math.max(b.x - a.x, 1e-5), 0, 1); }; };
  const RY = spline([[0, 0.014], [0.05, 0.03], [0.15, 0.043], [0.3, 0.052], [0.5, 0.05], [0.7, 0.038], [0.9, 0.02], [1, 0.012]]);
  const RX = spline([[0, 0.024], [0.05, 0.043], [0.15, 0.057], [0.3, 0.059], [0.5, 0.05], [0.7, 0.035], [0.9, 0.017], [1, 0.008]]);
  const pos = [], idx = [], col = [], mv = [];
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS, z = Z0 - t * LEN, rx = RX(t), ry = RY(t);
    // the head is flat on top, where the plate sits; the lower jaw runs out past the upper
    const flat = t < 0.36 ? 0.55 + 0.45 * smooth(0.1, 0.36, t) : 1;
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * TAU, cx = Math.sin(a), cy = Math.cos(a);
      pos.push(cx * rx, (cy > 0 ? cy * ry * flat : cy * ry) - 0.03 + (t < 0.05 && cy < 0 ? 0 : 0), z + (t < 0.04 && cy > 0.2 ? -0.012 : 0));
      const side = Math.abs(cy);
      if (side < 0.17) _c.set(0x101214);
      else if (side < 0.47 && t > 0.05 && t < 0.95) _c.set(0xe2e7e4);
      else if (cy > 0) _c.set(0x353b41);
      else _c.set(0x4a5158);
      col.push(_c.r, _c.g, _c.b);
      mv.push(0, t);
    }
  }
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SIDES; j++) {
    const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES, c = a + SIDES, d = b + SIDES;
    idx.push(a, c, b, b, c, d);
  }
  const nose = pos.length / 3; pos.push(0, -0.034, Z0 + 0.012); _c.set(0x2c3136); col.push(_c.r, _c.g, _c.b); mv.push(0, 0);
  for (let j = 0; j < SIDES; j++) idx.push(nose, j, (j + 1) % SIDES);
  let body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  body.setAttribute('aMove', new THREE.Float32BufferAttribute(mv, 2));
  body.setIndex(idx);
  body = body.toNonIndexed();
  body.computeVertexNormals();
  parts.push(body);
  const along = (x, y, z) => clamp((Z0 - z) / 0.98, 0, 1);
  // the plate: an oval rim, a seam down the middle, and a ladder of pale slats to either side
  const top = (t) => RY(t) * (0.55 + 0.45 * smooth(0.1, 0.36, t)) - 0.03;
  for (let i = 0; i < 18; i++) {
    const u = (i + 0.5) / 18, t = 0.045 + u * 0.27, z = Z0 - t * LEN, w = 0.046 * Math.sqrt(Math.max(0, 1 - Math.pow(u * 2 - 1, 2))) + 0.004;
    for (const s of [-1, 1]) parts.push(piece(new THREE.BoxGeometry(w - 0.003, 0.006, 0.0075).translate(s * (w * 0.5 + 0.002), top(t) + 0.002, z), 0xcfd6d2, 0, along));
  }
  parts.push(piece(new THREE.CylinderGeometry(0.052, 0.052, 0.006, 20).scale(1, 1, 2.35).translate(0, top(0.18) - 0.004, Z0 - 0.18 * LEN), 0x1d2125, 0, along));
  // fins: thin dark blades, paler toward the edge (given as fans of points, drawn on both faces)
  const fin = (pts, edge = 0x5c666c) => {
    const arr = [];
    for (let i = 1; i < pts.length - 1; i++) for (const q of [pts[0], pts[i], pts[i + 1], pts[0], pts[i + 1], pts[i]]) arr.push(q[0], q[1], q[2]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    const root = pts[0];
    return piece(g, (x, y, z, cc) => { const d = Math.hypot(x - root[0], y - root[1]); cc.set(0x1b1f23).lerp(_tmp.set(edge), clamp(d / 0.07, 0, 1)); }, 0, along);
  };
  const zt = (t) => Z0 - t * LEN, yb = (t) => RY(t) - 0.03, yu = (t) => -RY(t) - 0.03;
  // the long low fin of the back, and its twin underneath
  parts.push(fin([[0, yb(0.56) - 0.006, zt(0.56)], [0, yb(0.6) + 0.05, zt(0.62)], [0, yb(0.75) + 0.034, zt(0.77)], [0, yb(0.94) + 0.012, zt(0.95)], [0, yb(0.95) - 0.004, zt(0.95)]]));
  parts.push(fin([[0, yu(0.58) + 0.006, zt(0.58)], [0, yu(0.62) - 0.048, zt(0.64)], [0, yu(0.76) - 0.032, zt(0.78)], [0, yu(0.94) - 0.012, zt(0.95)], [0, yu(0.95) + 0.004, zt(0.95)]]));
  // the tail: a short fan with pale corners
  const zp = zt(0.985), zf = zt(1) - 0.125;
  parts.push(fin([[0, -0.03, zp + 0.02], [0, 0.048, zf], [0, -0.03, zf + 0.03], [0, -0.108, zf]], 0xe6ebe8));
  for (const s of [-1, 1]) {
    parts.push(fin([[s * RX(0.3) * 0.9, -0.022, zt(0.3)], [s * (RX(0.3) + 0.03), -0.03, zt(0.33)], [s * (RX(0.3) + 0.075), -0.045, zt(0.44)], [s * RX(0.36) * 0.9, -0.04, zt(0.37)]])); // pectorals
    parts.push(fin([[s * 0.015, yu(0.33) + 0.004, zt(0.33)], [s * 0.035, yu(0.36) - 0.02, zt(0.38)], [s * 0.03, yu(0.4) - 0.028, zt(0.45)], [s * 0.01, yu(0.4) + 0.004, zt(0.41)]])); // pelvics
    parts.push(piece(ball(s * RX(0.1) * 0.93, -0.024, zt(0.1), 0.0095, 8, 6), 0x060606, 0, along)); // eyes
  }
  // (the plate, not the middle of the fish, is what touches her)
  return mergeGeometries(parts).translate(0, -top(0.18), -(Z0 - 0.18 * LEN));
}
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- the sargassum sprig
// Built over a surface: `at(u)` gives a point and its normal along the strand for u = 0..1 (in the space the
// leaves should be true to shape in), `out(v)` turns a finished vertex into the space the mesh lives in.
function sprigGeometry(at, out = null, seed = 5, scale = 1) {
  const parts = [], R = mulberry32(seed), K = scale;
  const STEPS = 22;
  const pts = [], nrm = [];
  for (let i = 0; i <= STEPS; i++) { const s = at(i / STEPS); pts.push(s.p.clone().addScaledVector(s.n, 0.009 * K)); nrm.push(s.n.clone()); }
  const sway = (i) => clamp((i / STEPS - 0.3) / 0.7, 0, 1); // the free end moves the most
  for (let i = 0; i < STEPS; i++) {
    const w0 = sway(i), w1 = sway(i + 1), a0 = pts[i], a1 = pts[i + 1], seg = a0.distanceTo(a1);
    parts.push(piece(limb(a0, a1, 0.0062 * K, 0.0056 * K, 1, 5), 0x5f471c, i, (x, y, z) => lerp(w0, w1, clamp(_a.set(x, y, z).sub(a0).length() / seg, 0, 1)) * 0.6));
    const dir = a1.clone().sub(a0).normalize(), n = nrm[i], side = new THREE.Vector3().crossVectors(n, dir).normalize();
    // leaves: narrow, saw edged, to either side, lying nearly flat with their tips a little lifted
    for (const s of [-1, 1]) {
      if (R() < 0.22) continue;
      const len = (0.05 + R() * 0.04) * K, wid = len * (0.17 + R() * 0.06), ang = (0.75 + R() * 0.55) * s, lift = 0.15 + R() * 0.45;
      const ld = dir.clone().multiplyScalar(Math.cos(ang)).addScaledVector(side, Math.sin(ang)).addScaledVector(n, lift * 0.3).normalize();
      const lw = new THREE.Vector3().crossVectors(n, ld).normalize();
      const root = a0.clone().lerp(a1, R());
      const P = [], N = 8;
      for (let k = 0; k <= N; k++) {
        const u = k / N, half = wid * Math.sin(Math.PI * Math.pow(u, 0.7)) * (k % 2 ? 1.08 : 0.72) + 0.001 * K;
        const c = root.clone().addScaledVector(ld, len * u).addScaledVector(n, len * 0.22 * u * u * lift + 0.0025 * K * Math.sin(u * 9 + i));
        P.push(c.clone().addScaledVector(lw, -half), c.clone().addScaledVector(lw, half));
      }
      const arr = [];
      for (let k = 0; k < N; k++) { const a = P[k * 2], b = P[k * 2 + 1], c = P[k * 2 + 2], d = P[k * 2 + 3]; for (const v of [a, b, c, b, d, c]) arr.push(v.x, v.y, v.z); }
      const g2 = new THREE.BufferGeometry();
      g2.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      g2.computeVertexNormals();
      const tone = 0.78 + R() * 0.4, ws = sway(i), warm = R();
      parts.push(piece(g2, (x, y, z, c) => c.set(0x86702a).lerp(_tmp.set(0x9c7226), warm * 0.6).multiplyScalar(tone).lerp(_tmp.set(0xc4a54c), clamp(_a.set(x, y, z).sub(root).length() / len, 0, 1) * 0.45), i + 0.5 * s,
        (x, y, z) => clamp(ws * 0.6 + 0.5 * _a.set(x, y, z).sub(root).length() / len, 0, 1)));
      // the gas bladders that keep the weed afloat: small beads on short stalks
      if (R() < 0.5) {
        const br = (0.0068 + R() * 0.0034) * K, bp = root.clone().addScaledVector(ld, len * 0.24).addScaledVector(n, br * 1.3 + 0.003 * K).addScaledVector(lw, (R() - 0.5) * wid * 1.6);
        parts.push(piece(limb(root, bp, 0.0024 * K, 0.0024 * K, 1, 4), 0x6f5520, i, ws * 0.7));
        parts.push(piece(ball(bp.x, bp.y, bp.z, br, 9, 7), (x, y, z, c) => c.set(0xa98c3c).lerp(_tmp.set(0xe2cf86), clamp(_a.set(x, y, z).sub(bp).dot(n) / br * 0.5 + 0.35, 0, 1) * 0.55), i, ws * 0.8));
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
  crab: { x: -0.06, z: -0.6, above: true }, // on the last scutes of her back, over the tail
  barnacles: { x: 0.36, z: -0.6, above: true }, // near the rear margin, where the water leaves her
  remora: { x: 0.16, z: 0.3, above: false },
};
// the sprig's strand: over her left shoulder, across the first scutes and off the edge of the shell
const STRAND = [[-0.1, 0.64], [-0.26, 0.55], [-0.4, 0.42], [-0.5, 0.27], [-0.56, 0.1], [-0.62, -0.06], [-0.7, -0.2], [-0.8, -0.32]];
const S0 = new THREE.Vector3(0.4, 0.185, 0.5); // a shell's usual scale: the sprig is true to shape at this, and close to it at any age
function strandOn(geo) {
  // points and normals along the strand, in body proportions (unit space times S0)
  const pts = [];
  let last = null;
  for (const [x, z] of STRAND) {
    const c = cast(geo, x, z, true);
    if (c && c.p.y > -0.05) { last = { p: c.p.clone().multiply(S0), n: c.n.clone().divide(S0).normalize() }; pts.push(last); }
  }
  if (pts.length < 3) return null;
  {
    // the loose end slips a little way over the rim and hangs there
    const a = pts[pts.length - 2].p, b = last.p, d = b.clone().sub(a).setY(0).normalize();
    pts.push({ p: b.clone().addScaledVector(d, 0.05).setY(b.y - 0.035), n: d.clone().multiplyScalar(0.8).setY(0.6).normalize() });
  }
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
  crab: { roughness: 0.56, frag: 'diffuseColor.rgb *= 0.72 + 0.5 * vnoise(vObj.xz * 13.0 + 2.0) * vnoise(vObj.zx * 31.0);' },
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
    if (id === 'crab') { size = lerp(0.135, 0.1, m); fwd = _b.set(0.4, 0, -1); }
    else if (id === 'barnacles') { size = lerp(0.15, 0.125, m); fwd = _b.set(0, 0, 1); }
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
