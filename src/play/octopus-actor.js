// The octopus himself: how he sits, looks, reaches and disapproves. He knows nothing of the game he is in.
//
//   A.mood(name)          his skin changes (MOODS in octopus-skin.js), from the crown down
//   A.face(name)          lids and pupils (FACES)
//   A.arms(pose, which)   what the arms do (POSES), all of them or a list
//   A.reach(arm, v)       that arm's tip goes to v (a Vector3 that may move), null: lets go
//   A.look(v)             what he looks at (a Vector3 that may move); null: whoever is nearest
//   A.act([[t, fn], ..])  a piece of acting: every fn at its time. A new one replaces the old
//   A.carry(node, arm)    a hat in that arm; A.wear(node): on his head; A.drop(): his arms and head are empty
//
// Space: the group stands on the sand where the jar does, +z is the way he faces, his eyes about 2.4 up.
import * as THREE from 'three';
import { groundHeight } from '../world/terrain.js';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/util.js';
import { ARMS, NODES, ARM, EYE, CROWN, MOODS, RIM, thick, jarR, jarMesh, bodyGeometry, armGeometry, skinUniforms, bodyMaterial, armMaterial, patchSkinMaterial, eyeMaterial } from './octopus-skin.js';

const TAU = Math.PI * 2, SEG = ARM / (NODES - 1), KEYS = 7, SINK = 0.24; // (SINK: how deep the jar stands in the sand)
const NECK = RIM - 0.06; // where his body starts, above the jar's foot
const v3 = () => new THREE.Vector3(), _a = v3(), _b = v3(), _c = v3(), _d = v3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _x = v3(), _y = v3(), _z = v3();

// How steep an arm is at seven places along it (0: level and outward, -1.57: straight down) and how far it turns aside there,
// then: how much it wanders, how fast it gets there. Arms on his left are the mirror of those on his right
const POSES = {
  drape: [[0.55, -1.15, -1.5, -1.1, -0.2, 0.5, 2.0], [0, 0.05, 0.1, 0.15, 0.4, 0.7, 1.0], 1, 3],
  lie: [[0.5, -1.1, -1.45, -0.7, -0.05, 0.05, 1.3], [0, 0.1, 0.1, -0.3, -0.7, -0.2, 0.6], 1, 3],
  curl: [[0.6, -1.0, -1.4, -0.9, 0.5, 2.3, 4.6], [0, 0, 0.1, 0.1, 0.1, 0.1, 0.1], 0.9, 3],
  // folded in front of him, one over the other
  cross: [[0.35, 0.3, -0.05, -0.05, 0.1, 0.25, 0.5], [0.95, 0.35, -0.95, -1.9, -2.5, -2.9, -3.5], 0.25, 5],
  // on where his hips would be
  hips: [[0.5, 0.0, -0.5, -0.9, -0.5, 0.2, 0.9], [0.5, 0.9, 0.5, -0.6, -1.8, -2.4, -3.0], 0.25, 5],
  up: [[0.7, 0.95, 0.9, 0.6, 0.1, -0.7, -1.7], [0, 0.05, 0.1, 0.1, 0.2, 0.3, 0.4], 0.8, 6],
  // everything curls inward: something is very nice
  hug: [[0.7, 0.35, 0.5, 1.2, 2.3, 3.6, 5.4], [0, 0.1, 0.1, 0.1, 0, 0, 0], 0.7, 2.4],
  flinch: [[0.9, 0.2, 0.6, 1.5, 2.6, 3.8, 5.2], [0, 0, 0, 0, 0, 0, 0], 0.4, 12],
  // the same two for the pair in front: aside, or nobody sees his face
  hugIn: [[0.5, -0.1, -0.2, 0.5, 1.7, 3.2, 5.2], [0.8, 0.7, 0.5, 0.4, 0.3, 0.2, 0.2], 0.7, 2.4],
  flinchIn: [[0.7, 0.0, 0.3, 1.2, 2.4, 3.8, 5.4], [0.9, 0.9, 0.7, 0.5, 0.4, 0.3, 0.3], 0.4, 12],
};
// how high the upper lid stands, how low the lower one, how angry the slant; the pupil: half its width, half its height
const FACES = {
  flat: [0.36, -0.62, 0.26, 0.54, 0.1],
  keen: [0.92, -0.9, 0.02, 0.5, 0.2],
  stare: [0.5, -0.55, 0.12, 0.52, 0.12],
  narrow: [0.2, -0.27, 0.42, 0.56, 0.06],
  wide: [1.3, -1.2, -0.12, 0.44, 0.34],
  roll: [0.7, -0.8, 0.0, 0.5, 0.16],
  bliss: [-0.32, -0.3, -0.16, 0.5, 0.2],
  soft: [0.3, -0.4, -0.12, 0.5, 0.26],
};
// a spring with a little too much in it
const spr = (s, to, f, z, dt) => { const w = f * TAU; s.v += ((to - s.x) * w * w - 2 * z * w * s.v) * dt; s.x += s.v * dt; return s.x; };

export class OctopusActor {
  constructor(game, x, z, yaw) {
    this.game = game;
    const G = this.group = new THREE.Group(); G.name = 'octopus';
    this.foot = this.floor(x, z) - SINK; G.position.set(x, this.foot, z); G.rotation.y = yaw; this.yaw0 = yaw;
    const U = this.U = skinUniforms();
    this.jar = jarMesh(); this.jar.rotation.set(0.035, 2.9, -0.045); G.add(this.jar);

    // his body: a stand that tilts and turns, and the skin on it
    this.stand = new THREE.Group(); this.stand.position.y = NECK; this.stand.rotation.order = 'YXZ'; G.add(this.stand);
    const own = (m) => { m.frustumCulled = false; m.userData.shadowDone = true; m.userData.shadowCast = 0; m.castShadow = false; m.receiveShadow = true; return m; };
    this.body = own(new THREE.Mesh(bodyGeometry(), bodyMaterial(U))); this.stand.add(this.body);
    this.crown = new THREE.Group(); this.crown.position.set(0, CROWN[0] - 0.17, CROWN[1]); this.stand.add(this.crown);

    // the arms: where they are goes to the graphics card as a small picture
    this.tab = new Float32Array(NODES * ARMS * 2 * 4);
    this.tex = new THREE.DataTexture(this.tab, NODES, ARMS * 2, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; U.uSpine.value = this.tex;
    this.limbs = own(new THREE.Mesh(armGeometry(), armMaterial(U))); G.add(this.limbs);
    this.arm = Array.from({ length: ARMS }, (_, i) => ({ i, th: ((i + 0.5) / ARMS) * TAU, side: i < 4 ? 1 : -1, p: new Float32Array(KEYS), y: new Float32Array(KEYS), pose: POSES.drape, amp: 1, w: 0, on: 0, to: null, at: v3(), n: Array.from({ length: NODES }, v3), d: Array.from({ length: NODES }, v3), ph: i * 1.7, tap: 0, tapOn: 0, fast: 0 }));
    for (const a of this.arm) { a.p.set(a.pose[0]); a.y.set(a.pose[1]); }

    // the eyes: a ball, two lids in his own skin, the same skin round the socket
    const ball = new THREE.SphereGeometry(EYE.r, 32, 22), lid = new THREE.SphereGeometry(EYE.r * 1.085, 30, 11, 0, TAU, 0, Math.PI * 0.53), em = eyeMaterial(); this.pupil = em.userData.pupil;
    this.eyes = [1, -1].map((q) => {
      const g = new THREE.Group(), at = [q * (EYE.x + 0.085), EYE.y + 0.07, EYE.z + 0.095]; g.position.set(...at); g.rotation.set(-0.04, q * 0.5, 0, 'YXZ'); this.stand.add(g);
      const m = patchSkinMaterial(U, new THREE.Vector4(...at, 1)), b = own(new THREE.Mesh(ball, em)), up = own(new THREE.Mesh(lid, m)), lo = own(new THREE.Mesh(lid, m));
      up.rotation.order = lo.rotation.order = 'ZXY'; lo.scale.y = -1; g.add(b, up, lo);
      return { q, g, b, up, lo, base: g.quaternion.clone(), gaze: v3().set(0, 0, 1), l: new Float32Array(FACES.flat.slice(0, 3)) };
    });
    // the funnel he breathes out through, and is rude with
    const tube = new THREE.LatheGeometry([[0.13, -0.16], [0.12, 0], [0.088, 0.16], [0.075, 0.2], [0.06, 0.19], [0.07, 0.05]].map((p) => new THREE.Vector2(...p)), 18);
    this.funnel = own(new THREE.Mesh(tube, patchSkinMaterial(U, new THREE.Vector4(0.42, 0.1, 0.3, 1)))); this.funnel.position.set(0.5, 0.16, 0.2); this.funnel.rotation.set(0.95, 0, -0.95); this.stand.add(this.funnel);

    game.scene.add(G); G.updateMatrixWorld(true);

    // the ground round the jar, once, as a small fan of heights
    this.GA = 24; this.GR = 8; this.fan = new Float32Array(this.GA * this.GR);
    for (let i = 0; i < this.GA; i++) for (let j = 0; j < this.GR; j++) { const a = (i / this.GA) * TAU, r = 0.7 + j * 0.5; _a.set(Math.sin(a) * r, 0, Math.cos(a) * r).applyMatrix4(G.matrixWorld); this.fan[i * this.GR + j] = this.floor(_a.x, _a.z) - this.foot; }

    this.faceNow = FACES.flat; this.faceV = new Float32Array(FACES.flat); this.t = 0; this.blinkT = 2; this.blink = 0; this.eyeAt = null; this.near = v3(); this.seen = v3(); this.thing = v3(); this.brim = v3(); this.above = v3(); this.tipOn = 0; this.tipS = { x: 0, v: 0 }; this.tipSide = 1; this.roam = v3();
    this.s = { lift: { x: 0, v: 0 }, lean: { x: 0, v: 0 }, roll: { x: 0, v: 0 }, fat: { x: 0, v: 0 }, yaw: { x: 0, v: 0 }, nod: { x: 0, v: 0 } };
    this.to = { lift: 0, lean: 0, roll: 0, fat: 0, turn: 1 }; this.shake = 0; this.shakeT = 9; this.shakeN = 0; this.shiver = 0; this.gasp = 0; this.breath = 0;
    this.script = null; this.scriptT = 0; this.scriptI = 0; this.load = null; this.hat = null; this.hop = { x: 0, v: 0 }; this.front = 9; this.rate = 2.4; this.moodId = 'idle'; this.lost = 0;
    this.rest();
    this.lids();
  }

  floor(x, z) { const R = this.game.reef, s = R ? R.surface(x, z) : groundHeight(x, z), r = R ? R.rockY(x, z) : -1e9; return Math.max(s, r); }
  // how he sits when nothing is asked of him
  rest() {
    this.arms('drape'); this.arms('cross', [0, 7]); this.arms('curl', [2, 5]); this.arms('lie', [1, 4]);
    this.face('flat'); this.look(null); Object.assign(this.to, { lift: 0, lean: 0, roll: 0, fat: 0, turn: 1 }); for (const a of this.arm) { a.to = null; a.tapOn = 0; a.fast = 0; }
  }

  // ---------------------------------------------------------------- what he can be told
  mood(id, rate = 2.4) {
    if (id === this.moodId) return; const U = this.U, M = MOODS[id];
    // (what he wears now: if the last change was still on its way it is finished at once)
    if (this.front > 0.9) { U.uA0.value.copy(U.uB0.value); U.uA1.value.copy(U.uB1.value); U.uA2.value.copy(U.uB2.value); U.uAp.value.copy(U.uBp.value); }
    U.uB0.value.copy(M.c[0]); U.uB1.value.copy(M.c[1]); U.uB2.value.copy(M.c[2]); U.uBp.value.copy(M.p);
    this.moodId = id; this.front = -0.35; this.rate = rate;
  }
  face(id) { this.faceNow = FACES[id]; }
  arms(id, which) { for (const a of this.arm) if (!which || which.includes(a.i)) { a.pose = (!which && (a.i === 0 || a.i === 7) && POSES[id + 'In']) || POSES[id]; a.amp = a.pose[2]; } }
  reach(i, v, fast = 9) { const a = this.arm[i]; if (v && a.w < 0.05) a.at.copy(this.tip(i, _a)); a.to = v; a.fast = fast; }
  look(v) { this.eyeAt = v; }
  // (over a cut: he has already turned)
  facing(v) { _a.copy(v); this.group.worldToLocal(_a); this.s.yaw.x = this.s.yaw.t = Math.atan2(_a.x, _a.z); this.s.yaw.v = 0; this.seen.copy(v); }
  no(k = 1, n = 2) { this.shake = k; this.shakeT = 0; this.shakeN = n; }
  act(list) { this.script = list; this.scriptT = 0; this.scriptI = 0; }
  busy() { return !!this.script; }
  // the arm that is nearest to that side
  hand(v) { _a.copy(v); this.group.worldToLocal(_a); const h = Math.atan2(_a.x, _a.z); return Math.abs(h) < 1.2 ? (h >= 0 ? 0 : 7) : this.arm.reduce((b, a) => (Math.abs(wrapAngle(a.th - h)) < Math.abs(wrapAngle(b.th - h)) ? a : b)).i; }
  tip(i, v) { return v.copy(this.arm[i].n[NODES - 2]).applyMatrix4(this.group.matrixWorld); }
  local(x, y, z, v) { return v.set(x, y, z).applyMatrix4(this.group.matrixWorld); } // (a spot beside him, in the world)
  mouthAt(v) { return this.stand.localToWorld(v.set(0, 0.35, 0.75)); }
  crownAt(v, up = 0) { return this.stand.localToWorld(v.set(0, CROWN[0] + up, CROWN[1])); }
  eyesAt(v) { return this.stand.localToWorld(v.set(0, EYE.y + 0.1, EYE.z + 0.2)); }

  carry(node, i) { if (this.hat === node) this.hat = null; this.load = node; this.loadArm = i; if (node.parent !== this.group) { this.group.attach(node); } }
  wear(node, k = 1.18) { this.load = null; this.hat = node; this.crown.add(node); node.position.set(0, 0, 0); node.rotation.set(-0.2, 0.35, 0.13); node.scale.setScalar(k); this.hop.x = 0.16; this.hop.v = -1.6; this.s.fat.v += 1.6; }
  // a word of thanks without a word
  greet(at) {
    if (!this.hat || this.busy()) return; const i = this.hand(at); this.tipSide = this.arm[i].side;
    this.act([[0, () => { this.look(at); this.face('soft'); this.to.lean = 0.1; }], [0.25, () => this.reach(i, this.brim, 11)], [0.75, () => { this.tipOn = 1; this.voice('hm'); }], [1.9, () => { this.tipOn = 0; this.to.lean = 0; }], [2.6, () => { this.reach(i, null); this.face('flat'); }], [4, () => this.look(null)]]);
  }
  drop() { const n = this.load || this.hat; this.load = this.hat = null; return n; }

  // ---------------------------------------------------------------- every frame
  update(dt, who) {
    const cam = this.game.camera.position, far = cam.distanceTo(this.group.position);
    const show = far < 85; if (this.group.visible !== show) this.group.visible = show;
    dt = Math.min(dt, 0.05); this.t += dt;
    if (this.script) {
      this.scriptT += dt; const L = this.script;
      while (this.script === L && this.scriptI < L.length && L[this.scriptI][0] <= this.scriptT) L[this.scriptI++][1]();
      if (this.script === L && this.scriptI >= L.length) this.script = null;
    }
    if (!show) return;
    const U = this.U, S = this.s, T = this.to, t = this.t;
    if (who) this.near.copy(who); else this.near.copy(this.local(Math.sin(t * 0.13) * 6, 2.4, 9, _a));
    this.front = Math.min(9, this.front + this.rate * dt); U.uFront.value = this.front;
    U.uBliss.value = damp(U.uBliss.value, this.moodId === 'bliss' ? 1 : 0, 2, dt);

    // what he looks at, a moment late, and never quite still
    const aim = this.eyeAt || this.near; this.seen.lerp(aim, 1 - Math.exp(-9 * dt));
    _a.copy(aim); this.group.worldToLocal(_a); const h = Math.atan2(_a.x, _a.z), up = Math.atan2(_a.y - 2.4, Math.hypot(_a.x, _a.z));
    // the body follows the eyes, but only when it has to
    const lazy = clamp(Math.abs(wrapAngle(h - S.yaw.x)) - 0.38, 0, 9) * Math.sign(wrapAngle(h - S.yaw.x)); if (T.turn) { S.yaw.t = S.yaw.x + lazy; }
    this.shakeT += dt; const sh = this.shakeN ? (() => { const q = this.shakeT / 0.62; if (q >= this.shakeN) { this.shakeN = 0; return 0; } return Math.sin(q * TAU) * 0.42 * this.shake * smoothstep(0, 0.2, q) * smoothstep(this.shakeN, this.shakeN - 0.35, q); })() : 0;
    spr(S.yaw, S.yaw.t || 0, 0.75, 0.95, dt); S.yaw.x = Math.abs(S.yaw.x) > Math.PI ? wrapAngle(S.yaw.x) : S.yaw.x;
    spr(S.lift, T.lift, 1.5, 0.62, dt); spr(S.lean, T.lean + clamp(-up * 0.22, -0.25, 0.25), 1.4, 0.7, dt); spr(S.roll, T.roll, 1.5, 0.6, dt); spr(S.fat, T.fat, 2.1, 0.32, dt); spr(this.hop, 0, 2.3, 0.35, dt);
    this.shiver = damp(this.shiver, 0, 3.2, dt); this.gasp = damp(this.gasp, 0, 1.6, dt);
    const sv = this.shiver * Math.sin(t * 46) * 0.05;
    this.breath += dt * (1.5 + 3 * this.gasp); const br = Math.sin(this.breath) * 0.5 + 0.5;
    U.uBreath.value = -0.012 + 0.05 * br * (1 + this.gasp) + S.fat.x * 0.06;
    this.stand.position.set(Math.sin(t * 0.5) * 0.015 + sv, NECK + S.lift.x + br * 0.012, 0);
    this.stand.rotation.set(S.lean.x, S.yaw.x + sh, S.roll.x + sv * 0.6 + sh * 0.12);
    const thin = 1 - 0.28 * smoothstep(-0.25, -1.1, S.lift.x), f = 1 + S.fat.x * 0.16; this.stand.scale.set(thin * f, 1 / (0.35 + 0.65 * f), thin * f);
    // (his hat, lifted to somebody)
    const tp = clamp(spr(this.tipS, this.tipOn, 1.5, 0.75, dt), -0.02, 1.2), side = this.tipSide;
    this.crown.position.set(side * tp * 0.3, CROWN[0] - 0.17 + U.uBreath.value * 0.8 + Math.max(-0.05, this.hop.x) + tp * 0.62, CROWN[1] + tp * 0.25); this.crown.rotation.set(-0.02 + 0.02 * Math.sin(t * 1.3) + tp * 0.28, 0, 0.03 * Math.sin(t * 0.9) - sh * 0.25 - side * tp * 0.3);
    this.stand.updateMatrixWorld(true);
    this.crown.localToWorld(this.brim.set(side * 0.62, 0.05, 0.12)); this.crownAt(this.above, 0.55); const has = this.load || this.hat; if (has) { has.getWorldPosition(this.thing); this.thing.y += 0.3; }
    this.lids(dt); this.limb(dt); this.hold();
  }

  lids(dt = 1) {
    // now and then he blinks; slowly, if he is unimpressed
    const F = this.faceNow, V = this.faceV; this.blinkT -= dt; if (this.blinkT < 0) { this.blinkT = 2.2 + Math.random() * 4.5; this.blink = 1; }
    this.blink = Math.max(0, this.blink - dt * (F === FACES.flat ? 2.6 : 5)); const sh = Math.sin(Math.min(1, this.blink) * Math.PI);
    for (let i = 0; i < 5; i++) V[i] = damp(V[i], F[i], 13, dt);
    this.pupil.set(V[3], V[4]);
    for (const e of this.eyes) {
      // where he looks, in the head's own space, and no farther aside than an eye can go
      _a.copy(this.seen); this.stand.worldToLocal(_a).sub(e.g.position); if (dt < 1) { _a.x += Math.sin(this.t * 3.1) * 0.04 * _a.length() * 0.3; }
      _a.normalize(); _b.set(0, 0, 1).applyQuaternion(e.base); const c = _a.dot(_b), MAX = 0.62; if (c < MAX) { _c.copy(_a).addScaledVector(_b, -c).normalize(); _a.copy(_b).multiplyScalar(MAX).addScaledVector(_c, Math.sqrt(1 - MAX * MAX)); }
      e.gaze.lerp(_a, 1 - Math.exp(-16 * dt)).normalize();
      // (the slot stays level with the sea, however he holds his head)
      _y.set(0, 1, 0).applyQuaternion(_q.copy(this.stand.quaternion).invert()); _z.copy(e.gaze); _x.crossVectors(_y, _z).normalize(); _y.crossVectors(_z, _x); _m.makeBasis(_x, _y, _z);
      e.b.quaternion.setFromRotationMatrix(_m); e.g.quaternion.identity(); // (the ball is aimed in head space, the lids in the socket's)
      const gy = Math.asin(clamp(e.gaze.y, -1, 1)) * 0.45, shut = -0.12;
      const u = lerp(V[0] + gy, shut, sh), l = lerp(V[1] + gy, shut, sh), yw = e.q * 0.5 + (Math.atan2(e.gaze.x, e.gaze.z) - e.q * 0.5) * 0.35;
      for (const [m, a] of [[e.up, u], [e.lo, l]]) { _q.setFromAxisAngle(_x.set(0, 1, 0), yw); m.quaternion.copy(_q); _q.setFromAxisAngle(_x.set(0, 0, 1), e.q * V[2]); m.quaternion.multiply(_q); _q.setFromAxisAngle(_x.set(1, 0, 0), -a); m.quaternion.multiply(_q); }
    }
  }

  groundAt(x, z) {
    const r = clamp((Math.hypot(x, z) - 0.7) / 0.5, 0, this.GR - 1.001), a = ((Math.atan2(x, z) / TAU + 1) % 1) * this.GA, i = Math.floor(a) % this.GA, i2 = (i + 1) % this.GA, j = Math.floor(r), u = a - Math.floor(a), v = r - j, F = this.fan, R = this.GR;
    return lerp(lerp(F[i * R + j], F[i * R + j + 1], v), lerp(F[i2 * R + j], F[i2 * R + j + 1], v), u);
  }
  limb(dt) {
    const t = this.t, S = this.s, sink = S.lift.x, tab = this.tab;
    for (const a of this.arm) {
      const [P, Y, , lam] = a.pose, k = 1 - Math.exp(-Math.max(lam, a.fast * 0.3) * dt), q = a.side, w = a.amp;
      a.tap = damp(a.tap, a.tapOn, 5, dt);
      for (let i = 0; i < KEYS; i++) {
        const s = i / (KEYS - 1), tip = s * s;
        // (never still, never together)
        const wp = (Math.sin(t * 0.7 + a.ph + s * 3.2) * 0.12 + Math.sin(t * 1.13 + a.ph * 2.1 - s * 4) * 0.2 * tip) * w + this.shiver * Math.sin(t * 38 + i + a.ph) * 0.12 + (i > 4 ? a.tap * 0.7 * Math.max(0, Math.sin(t * 8.5 + a.ph)) : 0);
        const wy = (Math.sin(t * 0.53 + a.ph * 1.7 - s * 2.6) * 0.22 * s + Math.sin(t * 0.91 + a.ph) * 0.25 * tip) * w;
        a.p[i] += (P[i] + wp - a.p[i]) * k; a.y[i] += (Y[i] * q + wy - a.y[i]) * k;
      }
      // from the root outward
      const N = a.n, D = a.d, cy = Math.cos(S.yaw.x * 0.25), sy = Math.sin(S.yaw.x * 0.25);
      let th = a.th; const rx = Math.sin(th) * 0.44, rz = Math.cos(th) * 0.44; N[0].set(rx * cy + rz * sy + this.stand.position.x, NECK + 0.04 + sink * 0.85, rz * cy - rx * sy);
      for (let j = 1; j < NODES; j++) {
        const f = ((j - 0.5) / (NODES - 1)) * (KEYS - 1), i = Math.min(KEYS - 2, Math.floor(f)), u = f - i, pt = lerp(a.p[i], a.p[i + 1], u), hd = th + S.yaw.x * 0.25 + lerp(a.y[i], a.y[i + 1], u);
        const sh = Math.sin(hd), ch = Math.cos(hd), sp = Math.sin(pt), cp = Math.cos(pt);
        N[j].set(N[j - 1].x + sh * cp * SEG, N[j - 1].y + sp * SEG, N[j - 1].z + ch * cp * SEG); D[j].set(sh * sp, -cp, ch * sp);
      }
      D[0].copy(D[1]);
      // reaching: the tip goes where it is asked to, the rest follows as it can
      a.w = damp(a.w, a.to ? 1 : 0, a.to ? 7 : 4, dt); if (!a.to && a.w < 0.004) a.w = 0;
      if (a.to) { _a.copy(a.to); this.group.worldToLocal(_a); a.at.x = damp(a.at.x, _a.x, a.fast, dt); a.at.y = damp(a.at.y, _a.y, a.fast, dt); a.at.z = damp(a.at.z, _a.z, a.fast, dt); if (a.w < 0.06) { a.at.copy(N[NODES - 2]); } }
      if (a.w > 0) {
        const E = NODES - 2; _b.copy(N[E]).lerp(a.at, a.w); const reach = SEG * E * 0.985; _c.copy(N[0]); if (_d.subVectors(_b, _c).length() > reach) _b.copy(_c).addScaledVector(_d.normalize(), reach);
        for (let it = 0; it < 4; it++) {
          N[E].copy(_b); for (let j = E - 1; j > 0; j--) { _d.subVectors(N[j], N[j + 1]); N[j].copy(N[j + 1]).addScaledVector(_d, SEG / Math.max(1e-4, _d.length())); }
          for (let j = 1; j <= E; j++) { _d.subVectors(N[j], N[j - 1]); N[j].copy(N[j - 1]).addScaledVector(_d, SEG / Math.max(1e-4, _d.length())); }
        }
        _d.subVectors(N[E], N[E - 1]); N[E + 1].copy(N[E]).add(_d);
      }
      // out of the jar, out of himself, off the sand
      for (let it = 0; it < 2; it++) for (let j = 1; j < NODES; j++) {
        const n = N[j]; if (it) { _d.subVectors(n, N[j - 1]); n.copy(N[j - 1]).addScaledVector(_d, SEG / Math.max(1e-4, _d.length())); }
        const th2 = thick(j / (NODES - 1)) * 0.92, r = Math.hypot(n.x, n.z); let out = 0;
        if (n.y < RIM + 0.03 + th2 && r < 0.86 && n.y > RIM - 0.25 && j < 6) n.y = RIM + 0.03 + th2 * 0.9;
        else if (n.y < RIM + 0.03) out = jarR(Math.max(0.05, n.y)) + th2;
        else if (j > 2 && sink > -0.5) out = lerp(0.5, 0.72, smoothstep(NECK + 0.9, NECK + 1.3, n.y)) * (1 - smoothstep(NECK + 1.6, NECK + 2, n.y)) + th2 * 0.9;
        if (out && r < out) { const g = out / Math.max(0.05, r); n.x *= g; n.z *= g; }
        const gy = this.groundAt(n.x, n.z) + th2 * 0.8; if (n.y < gy) n.y = gy;
      }
      // (an arm has no corners, whatever it lies across)
      for (let it = 0; it < 2; it++) { _c.copy(N[0]); for (let j = 1; j < NODES - 1; j++) { _d.copy(N[j]); N[j].multiplyScalar(0.5).addScaledVector(_c, 0.25).addScaledVector(N[j + 1], 0.25); _c.copy(_d); } }
      const row = a.i * 2 * NODES * 4, slim = 1 - 0.1 * a.w;
      for (let j = 0; j < NODES; j++) {
        const o = row + j * 4, e = row + (NODES + j) * 4, n = N[j], d = D[j], s = j / (NODES - 1);
        if (a.w > 0) { _d.subVectors(N[Math.min(NODES - 1, j + 1)], N[Math.max(0, j - 1)]).normalize(); d.addScaledVector(_d, -d.dot(_d)).normalize(); }
        tab[o] = n.x; tab[o + 1] = n.y; tab[o + 2] = n.z; tab[o + 3] = thick(s) * slim; tab[e] = d.x; tab[e + 1] = d.y; tab[e + 2] = d.z; tab[e + 3] = 0;
      }
    }
    this.tex.needsUpdate = true;
  }
  // what he has in his arm hangs from the end of it
  hold() {
    const n = this.load; if (!n) return; const a = this.arm[this.loadArm], e = a.n[NODES - 2];
    n.position.lerp(_a.set(e.x, e.y - 0.12, e.z), 0.5); n.rotation.set(Math.sin(this.t * 2.2) * 0.12, n.rotation.y, Math.sin(this.t * 1.7) * 0.14); const s = damp(n.scale.x, 1.1, 8, 1 / 60); n.scale.setScalar(s);
  }

  // ---------------------------------------------------------------- his voice: wet, low, and tired of this
  loud() { return clamp(1.25 - this.group.position.distanceTo(this.game.player.pos) / 45, 0.12, 1); }
  voice(kind, k = 1) {
    const A = this.game.audio; if (!A || !A.ready) return; const t = A.now, v = this.loud() * k, hum = (at, f0, f1, d, g) => { A.tone(at, 'triangle', f0, f1, d, g * v); A.tone(at, 'sine', f0 * 2.02, f1 * 1.98, d * 0.9, g * 0.35 * v); A.noiseHit(at, d, 'bandpass', f0 * 4, f1 * 4, g * 0.12 * v, 5); };
    if (kind === 'hm') { hum(t, 150, 215, 0.28, 0.3); } // interested, against his will
    else if (kind === 'no') { hum(t, 190, 150, 0.17, 0.36); hum(t + 0.3, 160, 104, 0.34, 0.36); }
    else if (kind === 'huff') { A.noiseHit(t, 0.26, 'lowpass', 1500, 260, 0.36 * v, 0.8); hum(t + 0.02, 130, 92, 0.2, 0.2); }
    else if (kind === 'closer') { hum(t, 140, 176, 0.22, 0.3); hum(t + 0.26, 176, 196, 0.26, 0.28); }
    else if (kind === 'oh') { hum(t, 176, 250, 0.5, 0.3); }
    else if (kind === 'sigh') { hum(t, 262, 124, 1.5, 0.21); hum(t + 0.06, 330, 156, 1.4, 0.11); A.noiseHit(t, 1.5, 'lowpass', 1700, 240, 0.2 * v, 0.7); for (let i = 0; i < 6; i++) A.bubble(t + 0.25 + i * 0.17, 0.2 * v); }
    else if (kind === 'eek') { hum(t, 240, 420, 0.16, 0.3); }
    else if (kind === 'slap') { A.noiseHit(t, 0.07, 'lowpass', 1900, 400, 0.4 * v, 0.9); A.tone(t, 'sine', 170, 80, 0.09, 0.4 * v); }
    else if (kind === 'whip') { A.noiseHit(t, 0.3, 'bandpass', 500, 2600, 0.42 * v, 1.4); A.tone(t + 0.05, 'sine', 220, 720, 0.18, 0.16 * v); }
    else if (kind === 'skin') { for (let i = 0; i < 7; i++) A.tone(t + i * 0.045, 'sine', 300 + i * 38, 260 + i * 30, 0.05, 0.05 * v); }
    else if (kind === 'pop') { A.tone(t, 'sine', 320, 640, 0.07, 0.3 * v); }
  }
  // out through the funnel
  puff(n = 7, fast = 1.6) {
    const B = this.game.particles && this.game.particles.bubbles; if (!B) return; this.funnel.updateMatrixWorld(); _a.set(0, 0.25, 0).applyMatrix4(this.funnel.matrixWorld); _b.set(0, 1.25, 0).applyMatrix4(this.funnel.matrixWorld).sub(_a);
    for (let i = 0; i < n; i++) B.spawn(_a.x, _a.y, _a.z, _b.x * fast * (0.6 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.5, _b.y * fast + 0.4 + Math.random() * 0.6, _b.z * fast + (Math.random() - 0.5) * 0.5, 1.4 + Math.random(), 0.05 + Math.random() * 0.07);
  }
}
