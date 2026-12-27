// Her own body, as she sees it: in the egg, in the chamber, and on the sand when the lens is behind her eyes (V). It is the very body the
// others see, shell and belly and flippers with their own materials, but bent the way a neck lets her see it: chin on her chest, she looks
// down over the seams of her belly to her hind flippers and the tip of her tail. Drawn round the lens and for this window only; the body
// that swims and crawls is not drawn then (player.js hides most of it, this the rest), or its shoulders would stand behind her eyes.
// Nothing here is a new mesh but the scar: a hatchling still carries the mark where the yolk went in.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, damp, wrapAngle, TAU } from '../core/util.js';
import { std, U } from '../core/shared.js';

// Where the body is, seen from the lens (she looks along +z, up is +y, a body length is about 1): how far it is tipped over (tip: 0 on her
// belly, half a turn on her back), its middle (at), where the arms point (arm: 0 ahead, below it up), and the front flippers, right then left:
// twist, sweep (minus is forward), lift, and how far the shoulder goes along. hind: the rear ones
const POSE = {
  egg: { tip: 2.75, at: [-0.42, 0.26], arm: -1.0, hind: [0, 1.0, -0.3] },
  climb: { tip: 4.1, at: [-0.6, 0.12], arm: -1.05, hind: [0, 1.0, 0.1] },
  land: { tip: 3.98, at: [-0.555, 0.3], arm: 0.15, hind: [0, 1.0, 0] },
};
// how far down she may look (up and down are the game's own otherwise)
const EDGE = new THREE.Color(0.5, 0.29, 0.13);
const DOWN = { land: -1.15, locked: -1.2 };

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new THREE.Vector3(), _f = new THREE.Vector3();

export class SelfView {
  constructor(game) {
    this.game = game; const P = game.player, M = P.model, mesh = (o) => { const m = new THREE.Mesh(o.geometry, o.material); m.frustumCulled = false; m.userData.of = o; return m; };
    this.group = new THREE.Group(); this.group.matrixAutoUpdate = false; this.group.visible = false; this.group.name = 'her own eyes';
    this.body = new THREE.Group(); this.parts = {};
    for (const k of ['shell', 'flesh', 'tail', 'rfR', 'rfL', 'ffR', 'ffL']) { const m = (this.parts[k] = mesh(M[k])); m.rotation.order = M[k].rotation.order; if (k[0] !== 'f' || k === 'flesh') this.body.add(m); }
    this.arms = new THREE.Group(); this.arms.add(this.parts.ffR, this.parts.ffL);
    const g = new THREE.SphereGeometry(1, 18, 10); { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), n = 1 + 0.16 * Math.sin(z * 9 + p.getX(i) * 5); p.setX(i, p.getX(i) * n); } g.computeVertexNormals(); }
    this.scar = new THREE.Mesh(g, std({ color: 0xb9705f, roughness: 0.42 }, { key: 'scar', caustics: 0, rim: 0.05 })); this.scar.frustumCulled = false; this.body.add(this.scar);
    this.group.add(this.body, this.arms); M.group.add(this.group);
    this.now = null; this.R = [0, 0, 0, 0]; this.L = [0, 0, 0, 0];
    // her eyes go farther down than the lens behind her does
    const look = P.look.bind(P);
    P.look = (dx, dy) => { if (!this.mine(P)) return look(dx, dy); P.aimYaw -= dx; P.aimPitch = clamp(P.aimPitch - dy, DOWN[P.mode] || -1, P.mode === 'land' ? 0.75 : 1.3); };
  }
  mine(P) { return this.game.rig.view === 'first' && (P.mode === 'land' || P.mode === 'locked'); }

  late(dt) {
    const G = this.game, P = G.player, M = P.model, rig = G.rig, own = this.mine(P), held = !!(rig.override && rig.blend > 0.35);
    const on = own && !held && P.visible && !(G.photo && G.photo.on);
    // (somebody else holds the lens and shows her from outside: then all of her is there)
    if (own && held) { M.headPivot.visible = M.shell.visible = M.tail.visible = M.rfR.visible = M.rfL.visible = true; M.flesh.visible = P.species.id !== 'leatherback'; }
    if (own && !held) { M.ffR.visible = M.ffL.visible = false; this.hid = true; } else if (this.hid) { M.ffR.visible = M.ffL.visible = true; this.hid = false; }
    // (back behind her, the lens comes up again by itself)
    if (!own && P.mode === 'land' && P.aimPitch < -0.45) P.aimPitch = damp(P.aimPitch, -0.4, 5, dt);
    // (no blue of the night round every edge in there: the light in an egg is the color of its shell, and the sky comes in with the hole)
    if (G.buried && G.chapter) U.uRimColor.value.lerp(EDGE, G.inEgg ? 0.9 : 0.65 - 0.45 * (G.chapter.prog || 0));
    this.group.visible = on; if (!on) { this.now = null; return; }
    this.pose(dt, P, M); this.place(P, M);
  }

  pose(dt, P, M) {
    const C = this.game.chapter, stage = P.mode === 'locked' && C ? C.stage : null, egg = stage === 'dark' || stage === 'pip' || stage === 'push', k = egg ? 'egg' : stage ? 'climb' : 'land', T = POSE[k], N = (this.now ||= { tip: T.tip, y: T.at[0], z: T.at[1], arm: T.arm, hind: [...T.hind], fresh: true }), r = 5;
    const first = N.fresh; N.fresh = false; const go = (a, b, l = r) => (first ? b : damp(a, b, l, dt)), t = this.game.time, breath = Math.sin(t * 0.6 * TAU);
    const down = smoothstep(0.35, -0.35, this.pitch ?? P.aimPitch); // how far she is looking at herself
    N.tip = go(N.tip, T.tip); N.y = go(N.y, T.at[0]); N.z = go(N.z, T.at[1]); N.arm = go(N.arm, T.arm); for (let i = 0; i < 3; i++) N.hind[i] = go(N.hind[i], T.hind[i]);
    const R = this.R, L = this.L, w = M.rig, set = (A, x, y, z, s, l) => { A[0] = go(A[0], x, l); A[1] = go(A[1], y, l); A[2] = go(A[2], z, l); A[3] = go(A[3], s, l); };
    let hr = 0, hl = 0, lift = 0;
    if (k === 'egg') {
      // folded against the shell. Each tap one of them strikes, right, left; then both push, and part as the way opens
      const hit = C.wob || 0, side = (C.taps || 0) % 2 ? 1 : -1, push = C.push || 0, held = stage === 'push' ? clamp(0.35 + push * 3, 0, 1) * (0.94 + 0.06 * Math.sin(t * 23) * hit) : 0, open = smoothstep(0.15, 0.62, push), up = 1 - 0.8 * down;
      const one = (A, s) => { const h = stage === 'push' ? 0 : side === s ? hit * hit * (3 - 2 * hit) : 0; set(A, lerp(0.3, -0.35, Math.max(h, held)), lerp(-1.22 + 0.03 * breath, -1.62, h) + (-0.36 + 0.62 * open) * held, 0.1 + 0.2 * h * (1 - held) + 0.12 * held, up * (0.12 + 0.02 * breath + 0.3 * h + (0.27 + 0.16 * open) * held), h > 0.5 ? 40 : 12); };
      one(R, 1); one(L, -1); hr = 0.12 * Math.max(0, Math.sin(t * 1.7)) ** 6 + 0.25 * held * Math.sin(t * 9); hl = 0.12 * Math.max(0, Math.sin(t * 1.3 + 2)) ** 6 - 0.25 * held * Math.sin(t * 9 + 1); lift = 0.012 * breath;
    } else if (k === 'climb') {
      // hauling herself up: over the head and down past her sides, one after the other
      const ph = P.stroke * TAU, a = P.amp, up = 1 - 0.75 * down;
      const one = (A, p, s) => { const u = 0.5 + 0.5 * Math.sin(p); set(A, 0.25 + 0.35 * Math.cos(p) * a, lerp(-0.75, -1.5, u) * (0.45 + 0.55 * a) - 0.35 * (1 - a), 0.05 + 0.22 * Math.max(0, Math.cos(p)) * a, up * lerp(0.1, 0.44, u) * (0.35 + 0.65 * a), 16); void s; };
      one(R, ph); one(L, ph + Math.PI); hr = 0.3 * Math.sin(ph + 2) * a; hl = -0.3 * Math.sin(ph + 2) * a; lift = 0.02 * Math.sin(ph * 2) * a;
    } else {
      // on the sand they row as they are seen to row from behind
      // (looking ahead she sees their tips come by at the edge of her eye)
      const a = M.ffR.rotation, b = M.ffL.rotation, out = lerp(0.02, 0.3, smoothstep(-0.75, -0.15, this.pitch ?? 0)); set(R, a.x, a.y - 0.12 - out * 0.5, a.z, out, 40); set(L, b.x, -b.y - 0.12 - out * 0.5, -b.z, out, 40); hr = 0.2 * Math.sin(P.stroke * TAU) * P.amp; hl = -hr; lift = 0.012 * Math.abs(Math.sin(P.stroke * TAU)) * P.amp;
    }
    const Q = this.parts;
    for (const n in Q) { const o = M[n], m = Q[n]; if (m.geometry !== o.geometry) m.geometry = o.geometry; if (m.material !== o.material) m.material = o.material; m.scale.copy(o.scale); m.position.copy(o.position); }
    Q.flesh.visible = P.species.id !== 'leatherback';
    this.body.position.set(0, N.y + lift, N.z); this.body.rotation.set(N.tip, 0, 0);
    Q.rfR.rotation.set(N.hind[0], N.hind[1] + hr, N.hind[2] + 0.5 * hr); Q.rfL.rotation.set(N.hind[0], -(N.hind[1] + hl), -(N.hind[2] + 0.5 * hl)); Q.tail.rotation.y = 0.18 * Math.sin(t * 2.3);
    // the shoulders are where the body has them, the arms point where she means them to
    const c = Math.cos(N.tip), s = Math.sin(N.tip), y = w.ff.p[1], z = w.ff.p[2]; this.arms.position.set(0, N.y + lift + y * c - z * s, N.z + y * s + z * c); this.arms.rotation.set(N.arm, 0, 0);
    Q.ffR.position.set(w.ff.p[0] - 0.12 * R[3], 0, R[3]); Q.ffL.position.set(-w.ff.p[0] + 0.12 * L[3], 0, L[3]);
    Q.ffR.rotation.set(R[0], R[1], R[2]); Q.ffL.rotation.set(L[0], -L[1], -L[2]);
    // the scar, in the middle of her belly
    const young = 1 - smoothstep(0.02, 0.12, P.growth); this.scar.visible = young > 0.01; this.scar.scale.set(0.017 * young, 0.007, 0.052 * young); this.scar.position.set(0, w.shell.p[1] - 0.35 * w.shell.s[1] + 0.002, -0.02);
  }

  // round the lens, turned as her body is turned
  place(P, M) {
    const cam = this.game.camera, s = P.size * (P.displayScale || 1); cam.getWorldDirection(_f); this.pitch = Math.asin(clamp(_f.y, -1, 1));
    const at = Math.hypot(_f.x, _f.z) > 0.05 ? Math.atan2(_f.x, _f.z) : P.aimYaw, yaw = at + clamp(wrapAngle(P.yaw - at), -0.6, 0.6);
    _q.setFromEuler(_e.set(P.mode === 'land' ? -P.pitch * 0.6 : 0, yaw, P.roll * 0.5)); _m.compose(cam.position, _q, _s.setScalar(s));
    M.group.updateMatrixWorld(); this.group.matrix.copy(M.group.matrixWorld).invert().multiply(_m); this.group.matrixWorldNeedsUpdate = true; this.group.updateMatrixWorld(true);
  }
}
