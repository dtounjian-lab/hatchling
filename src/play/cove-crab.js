// The hermit crab of the cove. A thinstripe hermit, the kind that lives on this coast: brown legs with pale stripes down
// them, orange toes, eyes on stalks, long feelers, one claw larger than the other, and behind all that a soft bare tail that
// it is ashamed of and keeps in whatever fits.
//   CrabBody   how it looks and moves: one skinned mesh made here, its feet planted in the sand and stepping by themselves
//   CrabMind   what it does: tiptoes when nobody looks, stands stock still when somebody does, runs when it knows
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { clamp, damp, lerp, smoothstep, wrapAngle, TAU } from '../core/util.js';
import { resolve } from '../world/colliders.js';
import { COVE as C } from './tune.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), MOUTH = V(0, 0.13, -0.1); // (where it goes in)
const _a = V(), _b = V(), _c = V(), _d = V(), _u = V(), _x = V(), _y = V(), _z = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _ey = new THREE.Euler(0, 0, 0, 'YXZ'), _B = new THREE.Quaternion(), _h = new THREE.Quaternion(), _k = new THREE.Color();

// ---------------------------------------------------------------- the shape
const BONES = ['body', 'shell', 'tail', 'eyeL', 'eyeR', 'antL', 'antR', 'armL', 'handL', 'fingL', 'armR', 'handR', 'fingR', 'u0', 'l0', 'u1', 'l1', 'u2', 'l2', 'u3', 'l3'];
const ID = Object.fromEntries(BONES.map((b, i) => [b, i]));
const UPPER = 0.27, LOWER = 0.36;
const PAL = { dark: '#4a2a1a', leg: '#6b3a20', pale: '#d8b98c', toe: '#e2742c', claw: '#8a4526', tip: '#2a1710', skin: '#d99a80' };

// all of it in one list of points: each piece is drawn round its own joint, and the joint carries it
class Shape {
  constructor() { this.p = []; this.n = []; this.c = []; this.l = []; this.s = []; this.i = []; }
  add(g, bone, color, { rough = 0.55, glow = 0, at = null, turn = null, scale = null } = {}) {
    if (scale) g.scale(...scale); if (turn) g.applyQuaternion(_q.setFromEuler(_e.set(...turn))); if (at) g.translate(...at);
    if (!g.attributes.normal || scale) g.computeVertexNormals();
    const o = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    for (let i = 0; i < P.count; i++) {
      this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i));
      _k.set(typeof color === 'function' ? color(U ? U.getX(i) : 0, U ? U.getY(i) : 0, P.getX(i), P.getY(i), P.getZ(i)) : color); this.c.push(_k.r, _k.g, _k.b); this.l.push(rough, glow); this.s.push(ID[bone], 0, 0, 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.i.push(o + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.i.push(o + i);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aLook', f(this.l, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.s, 4)); const w = new Float32Array(this.p.length / 3 * 4); for (let i = 0; i < w.length; i += 4) w[i] = 1; g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4)); g.setIndex(this.i);
    return g;
  }
}
// a limb along a line of points, as thick as `rad` says (0..1 along it), a little flattened, closed at both ends. uv: along it, round it
function limb(points, rad, { seg = 14, side = 9, flat = 1 } = {}) {
  const cur = new THREE.CatmullRomCurve3(points.map((q) => V(...q))), pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg; cur.getPoint(t, _a); cur.getTangent(t, _x).normalize(); _z.crossVectors(_x, UP); if (_z.lengthSq() < 1e-4) _z.set(0, 0, 1); _z.normalize(); _y.crossVectors(_z, _x);
    const r = Math.max(0.0008, rad(t));
    for (let j = 0; j <= side; j++) { const a = (j / side) * TAU; _b.copy(_a).addScaledVector(_y, Math.cos(a) * r).addScaledVector(_z, Math.sin(a) * r * flat); pos.push(_b.x, _b.y, _b.z); uv.push(t, j / side); if (i < seg && j < side) { const o = i * (side + 1) + j, w = side + 1; idx.push(o, o + 1, o + w, o + 1, o + w + 1, o + w); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const ball = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const mix = (a, b, t) => `#${new THREE.Color(a).lerp(new THREE.Color(b), clamp(t, 0, 1)).getHexString()}`;
// the stripes: three pale lines down a brown leg, gone at the joints
const stripe = (base) => (t, a) => { const s = Math.pow(Math.abs(Math.sin(a * Math.PI * 3 + 0.5)), 12); return mix(base, PAL.pale, s * 0.85 * smoothstep(0.02, 0.12, t) * (1 - smoothstep(0.9, 0.99, t))); };

// a snail's house, wound as a whelk winds it: each turn a good half larger than the last
function snail() {
  const TURNS = 4.6, W = 1.72, N = 74, S = 15, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * TURNS * TAU, k = Math.pow(W, th / TAU - TURNS), open = smoothstep(0.93, 1, i / N);
    for (let j = 0; j <= S; j++) {
      const a = (j / S) * TAU, rr = 0.36 * k * (1 + 0.12 * open) * (1 + 0.07 * Math.max(0, Math.sin(a)) * (1 + Math.sin(th * 9)));
      const d = 0.3 * k + Math.cos(a) * rr, y = -1.02 * k + Math.sin(a) * rr * 1.2;
      pos.push(Math.cos(th) * d, y, Math.sin(th) * d); uv.push(i / N, j / S);
      if (i < N && j < S) { const o = i * (S + 1) + j, w = S + 1; idx.push(o, o + w, o + 1, o + 1, o + w, o + w + 1); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function build() {
  const S = new Shape();
  // the shield, and the small face at the front of it
  const mott = (x, y, z) => 0.5 + 0.5 * Math.sin(x * 60 + Math.sin(z * 47) * 2) * Math.cos(z * 52 + y * 30);
  S.add(ball(1, 18, 12), 'body', (u, v, x, y, z) => mix(mix(PAL.leg, PAL.dark, mott(x, y, z) * 0.7), PAL.pale, 0.35 * smoothstep(0.11, 0.2, z)), { scale: [0.105, 0.075, 0.17], at: [0, 0.17, 0.05] });
  S.add(ball(1, 12, 8), 'body', PAL.leg, { scale: [0.08, 0.055, 0.07], at: [0, 0.135, 0.175] });
  for (const s of [-1, 1]) { S.add(limb([[s * 0.03, 0.12, 0.21], [s * 0.035, 0.09, 0.25], [s * 0.02, 0.06, 0.26]], (t) => 0.014 * (1 - t * 0.6), { seg: 5, side: 6 }), 'body', PAL.pale); S.add(limb([[s * 0.018, 0.175, 0.2], [s * 0.03, 0.23, 0.26], [s * 0.028, 0.235, 0.33]], (t) => 0.009 * (1 - t * 0.7), { seg: 6, side: 5 }), 'body', PAL.toe); }
  // the tail: soft, curled to one side, and pinker than it would like
  S.add(limb([[0, 0.14, -0.06], [0.02, 0.15, -0.2], [0.09, 0.13, -0.33], [0.19, 0.1, -0.36], [0.24, 0.085, -0.27], [0.19, 0.08, -0.2]], (t) => 0.094 * Math.pow(1 - t, 0.55) * (1 + 0.05 * Math.sin(t * 44)) + 0.012, { seg: 26, side: 12 }), 'tail', (t) => mix(PAL.skin, '#a8543c', 0.25 + 0.3 * Math.sin(t * 44)), { rough: 0.35 });
  // eyes on stalks
  for (const s of ['L', 'R']) {
    S.add(limb([[0, 0, 0], [0, 0.06, 0.012], [0, 0.125, 0.03]], (t) => 0.0155 - 0.004 * Math.sin(t * Math.PI), { seg: 6, side: 8 }), 'eye' + s, (t) => mix(PAL.pale, PAL.leg, 0.6 * (1 - t)));
    S.add(ball(0.027, 12, 10), 'eye' + s, (u, v, x, y, z) => (z > 0.045 && y > 0.155 && Math.abs(x) < 0.012 ? '#cfe8ff' : mix('#0a1412', '#1d5a58', smoothstep(0.12, 0.17, y) * 0.6)), { scale: [0.92, 1.15, 0.92], at: [0, 0.143, 0.034], rough: 0.08 });
    S.add(limb([[0, 0, 0], [0, 0.05, 0.16], [0, 0.13, 0.36], [0, 0.15, 0.62]], (t) => 0.0085 * (1 - t * 0.85), { seg: 12, side: 5 }), 'ant' + s, (t) => mix('#d9622a', PAL.pale, 0.5 + 0.5 * Math.sin(t * 60)));
  }
  // walking legs: from hip to knee, and from knee to toe
  for (let i = 0; i < 4; i++) {
    S.add(limb([[0, 0, 0], [UPPER * 0.5, 0.012, 0], [UPPER, 0, 0]], (t) => 0.026 + 0.017 * Math.sin(Math.min(1, t * 1.1) * Math.PI), { seg: 9, side: 10, flat: 0.75 }), 'u' + i, stripe(PAL.leg));
    S.add(ball(0.03, 9, 7), 'l' + i, PAL.claw);
    S.add(limb([[0, 0, 0], [LOWER * 0.3, 0.018, 0], [LOWER * 0.55, 0.014, 0], [LOWER * 0.8, 0.0, 0], [LOWER, -0.03, 0]], (t) => (t < 0.55 ? lerp(0.031, 0.026, t / 0.55) : lerp(0.026, 0.002, Math.pow((t - 0.55) / 0.45, 0.9))), { seg: 15, side: 10, flat: 0.8 }), 'l' + i, (t, a) => (t > 0.9 ? PAL.tip : t > 0.54 ? mix(PAL.toe, PAL.pale, 0.25 * Math.pow(Math.abs(Math.sin(a * TAU)), 4)) : stripe(PAL.leg)(t * 1.7, a)));
  }
  // the claws. The right one is the one it is proud of
  for (const [s, k] of [['L', 0.72], ['R', 1]]) {
    const bump = (x, y, z) => smoothstep(0.55, 0.95, Math.sin(x * 130) * Math.sin(y * 130 + 1) * Math.sin(z * 120 + 2)), skin = (u, v, x, y, z) => mix(mix(PAL.claw, PAL.dark, 0.35 * mott(x, y, z)), PAL.pale, bump(x, y, z));
    S.add(limb([[0, 0, 0], [0.09 * k, 0.014, 0], [0.18 * k, 0, 0]], (t) => (0.03 + 0.022 * Math.sin(t * Math.PI * 0.8)) * k, { seg: 8, side: 10 }), 'arm' + s, stripe(PAL.claw));
    S.add(ball(0.05 * k, 10, 8), 'hand' + s, skin);
    S.add(ball(1, 18, 14), 'hand' + s, skin, { scale: [0.13 * k, 0.068 * k, 0.088 * k], at: [0.115 * k, 0, 0] });
    S.add(limb([[0.17 * k, -0.004, -0.03 * k], [0.25 * k, 0, -0.04 * k], [0.32 * k, 0.004, -0.012 * k]], (t) => 0.036 * k * Math.pow(1 - t, 0.6) + 0.004, { seg: 9, side: 9 }), 'hand' + s, (t, a, x, y, z) => mix(skin(0, 0, x, y, z), PAL.tip, smoothstep(0.62, 0.9, t)));
    S.add(limb([[-0.02 * k, 0, 0], [0.07 * k, 0.004, 0.026 * k], [0.15 * k, 0, 0]], (t) => 0.031 * k * Math.pow(1 - t, 0.55) + 0.004, { seg: 9, side: 9 }), 'fing' + s, (t, a, x, y, z) => mix(skin(0, 0, x, y, z), PAL.tip, smoothstep(0.6, 0.9, t)));
  }
  // its own house, for the days when it has nothing better
  S.add(snail(), 'shell', (t, a) => { const f = 0.5 + 0.5 * Math.sin(t * 150 + 2.4 * Math.sin(a * TAU * 2)), band = Math.pow(Math.abs(Math.sin(a * Math.PI * 4)), 6); return t > 0.985 ? '#e8b79a' : mix(mix('#c4a678', '#6a3a1e', f * f * 0.9), '#452614', band * 0.6); }, { rough: 0.5, scale: [0.42, 0.42, 0.42], turn: [-1.32, 0.35, 0], at: [0, 0.17, -0.3] });
  return S.geometry();
}

export class CrabBody {
  constructor(scene, ground) {
    this.ground = ground;
    const mat = std({ color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.7 }, {
      key: 'coveCrab', caustics: 0.55, rim: 0.12, vertexHead: 'attribute vec2 aLook; varying vec2 vLook;', vertexTransform: 'vLook = aLook;', fragHead: 'varying vec2 vLook;', fragRoughness: 'roughnessFactor = vLook.x;',
      fragDiffuse: 'diffuseColor.rgb *= 0.56 + 0.26 * vnoise(vObj.xy * 70.0 + vObj.z * 50.0);',
    });
    this.bones = BONES.map(() => new THREE.Bone());
    const m = (this.mesh = new THREE.SkinnedMesh(build(), mat));
    for (const b of this.bones) m.add(b);
    m.bind(new THREE.Skeleton(this.bones), new THREE.Matrix4()); m.frustumCulled = false; m.visible = false; m.receiveShadow = true; m.userData.shadowDone = true; m.userData.shadowCast = 2; m.name = 'cove:crab';
    m.scale.setScalar(C.crab.size); scene.add(m);
    this.legs = [[1, 0.36, 0.36], [1, 0.47, 0.05], [-1, 0.36, 0.36], [-1, 0.47, 0.05]].map(([s, x, z], i) => ({ s, hip: V(s * 0.075, 0.15, i % 2 ? 0.04 : 0.11), home: V(s * x, 0, z), at: V(), from: V(), up: 0, k: 0, i }));
    this.ph = 0; this.y = 0; this.hide = 1; this.tall = 0; this.low = 0; this.bare = 0; this.own = 1; this.hands = 0; this.look = V(); this.lookK = 0; this.blink = 0; this.blinkT = 1; this.placed = false;
    this.pos = V(); this.last = V(); this.vel = V(); this.yaw = 0; this.sway = 0; this.t = 0; this.wearY = 0; this.tip = 0; this.rollS = 0;
    this.up = V(0, 1, 0);
  }
  bone(name) { return this.bones[ID[name]]; }
  // a joint: where it is and which way its limb points, in the crab's own space (drawn in toward the door as it hides)
  set(name, p, q, s = 1) { const b = this.bone(name), k = Math.max(0.001, 1 - this.hide); b.position.copy(p).sub(MOUTH).multiplyScalar(k).add(MOUTH); b.quaternion.copy(q); b.scale.setScalar(Math.max(0.001, s * k)); }
  along(dir, up, out = _q) { _x.copy(dir); if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0); _x.normalize(); _z.crossVectors(_x, up); if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1); _z.normalize(); _y.crossVectors(_z, _x); return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); }

  // to: { pos, yaw } where it is, w: how it feels { hide, tall, low, bare, own, hands, look (a point or null) }
  update(dt, to, w) {
    const m = this.mesh, sc = m.scale.x, t = (this.t += dt);
    if (!this.placed || this.pos.distanceToSquared(to.pos) > 9) { this.last.copy(to.pos); this.vel.set(0, 0, 0); this.yaw = to.yaw; }
    this.pos.copy(to.pos); this.vel.lerp(_a.copy(to.pos).sub(this.last).divideScalar(Math.max(dt, 1e-3)), Math.min(1, dt * 12)); this.vel.y = 0; this.last.copy(to.pos); this.yaw = to.yaw;
    const sp = this.vel.length();
    this.hide = damp(this.hide, w.hide, w.hide > this.hide ? 16 : 7, dt); if (w.hide > 0.99 && this.hide > 0.985) this.hide = 1; else if (w.hide < 0.01 && this.hide < 0.01) this.hide = 0;
    this.tall = damp(this.tall, w.tall, 9, dt); this.low = damp(this.low, w.low, 9, dt); this.hands = damp(this.hands, w.hands, 10, dt); this.bare = w.bare; this.own = w.own;
    // ---- the body rides on its legs: up on its toes, or flat out
    const stride = lerp(0.42, 0.24, this.tall) * sc, cad = clamp(sp / stride, 0, 9);
    this.ph += dt * cad;
    const bob = Math.sin(this.ph * TAU * 2) * 0.012 * Math.min(1, sp), lift = 0.075 * this.tall - 0.05 * this.low + bob + 0.05 * this.hands;
    this.sway = damp(this.sway, Math.sin(this.ph * TAU) * Math.min(1, sp * 0.3) * (0.12 + 0.1 * this.low), 16, dt);
    m.position.copy(this.pos); m.position.y = this.ground(this.pos.x, this.pos.z); m.rotation.set(0, this.yaw, 0); m.updateMatrixWorld(true);
    const roll = this.sway, pitch = 0.1 * this.low - 0.12 * this.tall - 0.22 * this.hands, B = _B.setFromEuler(_ey.set(pitch, 0, roll));
    const at = (x, y, z, out) => out.set(x, y, z).applyQuaternion(B).add(_d.set(0, lift, 0));
    this.set('body', at(0, 0, 0, _a), B);
    // the tail is only there to be seen when there is nothing to hide it in
    this.set('tail', at(0, 0, 0, _a), _q.setFromEuler(_ey.set(pitch + 0.1 * Math.sin(t * 9) * this.bare, Math.sin(t * 13) * 0.16 * this.bare, roll)), this.bare ? 1 : 0.001);
    // whatever it wears sits on its back, tips with its run, and stands flat on the sand when it has gone in
    const out = 1 - this.hide; this.wearY = out * (0.1 + lift) * sc; this.tip = -out * (0.3 + 0.1 * this.hands) + pitch * out; this.rollS = roll * 1.5 * out;
    { const b = this.bone('shell'); b.position.set(0, 0.1 + this.wearY / sc, -0.16); b.quaternion.setFromEuler(_ey.set(this.tip, 0, this.rollS)); b.scale.setScalar(this.own ? 1 : 0.001); }
    // ---- eyes: they turn before anything else does
    this.blinkT -= dt; if (this.blinkT < 0) { this.blink = 1; this.blinkT = 1.4 + Math.random() * 3; } this.blink = Math.max(0, this.blink - dt * 5.5);
    let ey = 0, ep = 0; if (w.look) { _a.copy(w.look).sub(m.position); const c = Math.cos(-this.yaw), s = Math.sin(-this.yaw), lx = _a.x * c + _a.z * s, lz = -_a.x * s + _a.z * c; ey = Math.atan2(lx, lz); ep = clamp(_a.y / (Math.hypot(lx, lz) + 0.5), -0.4, 1); }
    this.ey = damp(this.ey || 0, clamp(ey, -2.6, 2.6), 11, dt); this.ep = damp(this.ep || 0, ep, 11, dt);
    for (const [n, s] of [['eyeL', 1], ['eyeR', -1]]) { _q.setFromEuler(_ey.set(0.35 - this.ep * 0.5 + Math.sin(this.blink * Math.PI) * 1.1 - 0.3 * this.tall, this.ey * 0.9, s * -0.26 + 0.05 * Math.sin(t * 1.7 + s))); this.set(n, at(s * 0.042, 0.205, 0.165, _a), _q, 1 + 0.25 * this.tall + 0.3 * this.hands); }
    for (const [n, s] of [['antL', 1], ['antR', -1]]) { const flick = Math.sin(t * 2.3 + s * 1.9) * 0.25 + Math.sin(t * 7.1 + s) * 0.08; _q.setFromEuler(_ey.set(-0.25 + 0.15 * Math.sin(t * 1.9 + s * 2) + 0.5 * this.low, s * (0.5 + flick + this.low * 1.9), 0)); this.set(n, at(s * 0.07, 0.17, 0.18, _a), _q); }
    // ---- claws: carried like a boxer's, held dainty on tiptoe, and both in the air when it is up
    for (const [n, s, k] of [['L', 1, 0.72], ['R', -1, 1]]) {
      const work = Math.sin(t * 2.1 + s * 1.3) * 0.5 + 0.5, H = this.hands, T = this.tall;
      at(s * 0.085, 0.135, 0.13, _a);
      _b.set(s * (0.85 - 0.45 * T), -0.12 + 0.5 * T + 1.7 * H, 0.85 - 0.5 * H).applyQuaternion(B); this.along(_b, UP); this.set('arm' + n, _a, _q);
      _b.normalize().multiplyScalar(0.18 * k).add(_a); _c.copy(_b); // the wrist
      _b.set(s * (-0.35 + 0.5 * H + 0.15 * Math.sin(t * 15 + s) * H), -0.1 + 0.12 * work - 0.55 * T * (1 - H) + 1.6 * H, 1.0 - 0.9 * H).applyQuaternion(B).normalize();
      this.along(_b, _u.set(0, 0.35, -s).normalize()); this.set('hand' + n, _c, _q); // (the hand lies on its side: the fingers close level)
      const open = 0.18 + 0.2 * Math.pow(work, 4) + 0.5 * H * (0.5 + 0.5 * Math.sin(t * 13)); const hq = _h.copy(_q); _a.set(0.18 * k, 0, 0.035 * k).applyQuaternion(hq).add(_c); this.set('fing' + n, _a, hq.multiply(_q.setFromAxisAngle(UP, -open)));
    }
    // ---- feet: planted, and lifted one pair after the other
    for (const L of this.legs) {
      const spread = 1 - 0.24 * this.tall + 0.14 * this.low; _a.set(L.home.x * spread, 0, L.home.z).multiplyScalar(sc).applyAxisAngle(UP, this.yaw).add(this.pos);
      if (!this.placed) { L.at.copy(_a); L.up = 0; }
      const g = (L.i === 0 || L.i === 3) ? 0 : 0.5, f = (((this.ph + g) % 1) + 1) % 1, duty = 0.46;
      if (sp > 0.12 && f < duty) { if (!L.up) { L.up = 1; L.from.copy(L.at); } const u = f / duty; _b.copy(_a).addScaledVector(this.vel, clamp(0.3 / Math.max(cad, 0.8), 0, 0.3)); L.at.lerpVectors(L.from, _b, u * u * (3 - 2 * u)); L.k = Math.sin(u * Math.PI) * lerp(0.07, 0.15, this.tall); }
      else {
        if (L.up === 1) { L.up = 0; L.k = 0; }
        if (!L.up && L.at.distanceToSquared(_a) > (sp > 0.12 ? 0.2 : 0.012) && !this.legs.some((q) => q.up === 2)) { L.up = 2; L.u = 0; L.from.copy(L.at); }
        if (L.up === 2) { L.u += dt / 0.14; const u = Math.min(1, L.u); L.at.lerpVectors(L.from, _a, u); L.k = Math.sin(u * Math.PI) * 0.06; if (u >= 1) { L.up = 0; L.k = 0; } }
      }
      _b.set(L.at.x, this.ground(L.at.x, L.at.z) + L.k * sc, L.at.z); m.worldToLocal(_b);
      at(L.hip.x, L.hip.y, L.hip.z, _a); this.bend(L, _a, _b);
    }
    this.placed = true;
    m.visible = this.hide < 0.995 || !!this.own;
  }
  bend(L, hip, foot) {
    const a = UPPER, b = LOWER; _c.copy(foot).sub(hip); const d = clamp(_c.length(), Math.abs(a - b) + 0.02, a + b - 0.006); if (_c.lengthSq() < 1e-6) _c.set(L.s, -1, 0); _c.normalize();
    _u.set(L.s * 0.25, 1, 0); _u.addScaledVector(_c, -_u.dot(_c)); if (_u.lengthSq() < 1e-5) _u.set(L.s, 0, 0); _u.normalize();
    const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x)), hx = hip.x, hy = hip.y, hz = hip.z;
    const kx = hx + _c.x * x + _u.x * h, ky = hy + _c.y * x + _u.y * h, kz = hz + _c.z * x + _u.z * h, ux = _u.x, uy = _u.y, uz = _u.z, fx = hx + _c.x * d, fy = hy + _c.y * d, fz = hz + _c.z * d;
    this.along(_b.set(kx - hx, ky - hy, kz - hz), _d.set(ux, uy, uz)); this.set('u' + L.i, _a.set(hx, hy, hz), _q);
    this.along(_b.set(fx - kx, fy - ky, fz - kz), _d.set(ux, uy, uz)); this.set('l' + L.i, _a.set(kx, ky, kz), _q);
  }
  hidden() { this.mesh.visible = false; this.placed = false; }
}

// ---------------------------------------------------------------- what it does
// st: sit (gone in: only the thing on the sand) · still (caught in the open, not moving, hoping) · tip · start (it knows) ·
//     run · up (caught: hands in the air) · bare (home, without a stitch) · gone
export const STATES = ['gone', 'sit', 'still', 'tip', 'start', 'run', 'up', 'bare'];
export class CrabMind {
  constructor(place) { this.place = place; this.pos = V(); this.yaw = 0; this.st = 'gone'; this.t = 0; this.home = true; this.wind = 1; this.runs = 0; this.head = 0; this.goal = V(); this.goalT = 0; this.heard = null; this.r = Math.random; this.sat = 0; }
  put(x, z, yaw, home) { this.pos.set(x, this.place.floorY(x, z), z); this.yaw = yaw; this.home = home; this.wind = 1; this.runs = 0; this.jinks = C.crab.jinks; this.go('sit'); }
  go(st) { if (this.st !== st) { this.st = st; this.t = 0; if (this.heard) this.heard(st); } }
  // eyes: [{ pos, fwd }] of everybody about
  think(dt, eyes, things) {
    const K = C.crab; this.t += dt; if (this.st === 'gone') return;
    let near = 1e9, who = null, seen = false;
    for (const q of eyes) {
      _a.copy(this.pos).sub(q.pos); const d = _a.length(); if (d < near) { near = d; who = q; }
      if (d < K.see && _a.dot(q.fwd) / Math.max(d, 0.01) > (d < 5 ? 0.35 : K.cone)) seen = true;
    }
    const away = who ? Math.atan2(this.pos.x - who.pos.x, this.pos.z - who.pos.z) : this.yaw;
    if (this.st === 'up') { if (this.t > K.upFor) { this.go('bare'); this.head = away; } return; }
    if (this.st === 'bare') { this.walk(dt, K.bare, this.t < 0.6 ? away : Math.atan2(this.place.x - this.pos.x, this.place.z - this.pos.z), 5); if (this.t > K.bareFor) this.go('gone'); return; }
    if (this.st === 'start') { this.yaw += wrapAngle((who ? away + Math.PI : this.yaw) - this.yaw) * Math.min(1, dt * 14); if (this.t > K.startle) { this.runs++; this.head = away + (this.r() - 0.5) * 1.5; this.turnT = 0.5; this.go('run'); } return; }
    if (this.st === 'run') {
      this.wind = Math.max(0, this.wind - dt / K.wind); this.turnT -= dt;
      if (this.turnT < 0) { this.turnT = 0.45 + this.r() * 0.6; this.head = away + (this.r() - 0.5) * 1.9; } // (it does not run far in one direction)
      // (nearly had: it doubles back past her, and a turtle needs a good deal of sea to turn round in)
      if (near < K.jink && this.jinks > 0 && this.t > 0.35) { this.jinks--; this.t = 0; this.turnT = 0.9; this.wind = Math.max(this.wind, 0.55); this.head = away + (this.r() < 0.5 ? 1 : -1) * (1.7 + this.r() * 0.7); if (this.heard) this.heard('jink'); }
      const far = this.place.dist(this.pos); if (far > K.roam) this.head = Math.atan2(this.place.x - this.pos.x, this.place.z - this.pos.z) + (this.r() - 0.5);
      // (off the mark it turns on the spot: it has eight legs to do it with)
      this.walk(dt, lerp(K.tired, K.run, smoothstep(0, 0.7, this.wind)), this.head, this.t < 0.3 ? 26 : 6);
      if (this.t > K.runFor && near > K.lost) this.go('sit');
      return;
    }
    // ---- it thinks nobody knows
    if (!this.home && near < K.near && (seen || near < K.near * 0.6)) { this.go('start'); return; }
    const duck = this.home ? K.shy : K.duck;
    if (seen) { this.sat = 0; this.go(near < duck ? 'sit' : 'still'); return; }
    this.sat += dt; this.wind = Math.min(1, this.wind + dt / 9);
    if (near < duck * 0.7 && who) { this.go('sit'); return; }
    if (this.st === 'sit' && this.sat < K.wait) return;
    if (this.st === 'still' && this.sat < K.wait * 0.5) return;
    // on tiptoe: away from whoever is nearest, or, at home, to have a look at something
    this.goalT -= dt; if (this.goalT < 0 || this.pos.distanceTo(this.goal) < 0.4) {
      this.goalT = 3 + this.r() * 4;
      if (this.home) { const q = things && things.length && this.r() < 0.7 ? things[Math.floor(this.r() * things.length)] : null, a = this.r() * TAU, d = 2 + this.r() * (C.floor - 2); if (q) { const b = Math.atan2(this.pos.x - q.x, this.pos.z - q.z); this.goal.set(q.x + Math.sin(b) * 1.15, 0, q.z + Math.cos(b) * 1.15); } else this.goal.set(this.place.x + Math.sin(a) * d, 0, this.place.z + Math.cos(a) * d); } else { const a = away + (this.r() - 0.5) * 1.6; this.goal.set(this.pos.x + Math.sin(a) * 5, 0, this.pos.z + Math.cos(a) * 5); if (this.place.dist(this.goal) > K.roam) this.goal.set(this.place.x, 0, this.place.z); }
    }
    this.go('tip'); this.walk(dt, K.tip, Math.atan2(this.goal.x - this.pos.x, this.goal.z - this.pos.z), 4);
  }
  walk(dt, sp, head, turn) {
    this.yaw += clamp(wrapAngle(head - this.yaw), -turn * dt, turn * dt); const x0 = this.pos.x, z0 = this.pos.z;
    this.pos.x += Math.sin(this.yaw) * sp * dt; this.pos.z += Math.cos(this.yaw) * sp * dt; this.pos.y = this.place.floorY(this.pos.x, this.pos.z) + 0.3;
    if (resolve(this.pos, 0.55)) { this.goalT -= dt * 4; this.head += (this.side ||= this.r() < 0.5 ? 1 : -1) * 4 * dt; if (Math.hypot(this.pos.x - x0, this.pos.z - z0) < sp * dt * 0.3) this.yaw += this.side * 3 * dt; } else if (this.r() < dt) this.side = 0;
    this.pos.y = this.place.floorY(this.pos.x, this.pos.z);
  }
}
