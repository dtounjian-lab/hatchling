// What makes a ghost crab a character. The model's clips move its claws and mouth; this lays over them, in every frame:
// eight feet that are planted in the sand and step one after another (so it has weight, and never slides), a body that
// bobs, leans into its run and settles, eye stalks that follow somebody and blink, and the business of ending up on its back.
import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../core/util.js';

const LEGS = []; for (const s of ['L', 'R']) for (let k = 1; k <= 4; k++) LEGS.push([k, s]);
const _m = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

export class CrabRig {
  constructor(actor, ground) {
    this.root = actor.root; this.actor = actor; this.ground = ground;
    const get = (n) => actor.root.getObjectByName(n) || actor.root.getObjectByName(n.replace('.', ''));
    let skin = null; actor.root.traverse((o) => { if (o.isSkinnedMesh) skin = o; });
    this.body = get('body');
    this.eyes = [get('eye.L'), get('eye.R')].map((bone, i) => bone && { bone, rest: bone.quaternion.clone(), blink: 0, next: 1 + i * 0.7 + Math.random() * 2, x: 0, y: 0 });
    this.arms = [get('claw_arm.L'), get('claw_arm.R')];
    this.ok = !!(skin && this.body && this.eyes[0] && get('leg1_a.L'));
    if (!this.ok) return;
    // a clean standing pose to work from: the first frame of the idle clip
    actor.play('idle', { fade: 0 }); actor.mixer.setTime(0); this.root.updateMatrixWorld(true);
    // where each leg ends: the vertex of its last segment that is farthest out
    const kept = (skin.geometry.userData.tips ||= []); // (every crab is the same model: looked for once)
    const pos = skin.geometry.attributes.position, si = skin.geometry.attributes.skinIndex, sw = skin.geometry.attributes.skinWeight, bones = skin.skeleton.bones;
    this.legs = LEGS.map(([k, s], i) => {
      const j = ['a', 'b', 'c'].map((n) => get(`leg${k}_${n}.${s}`)), ci = bones.indexOf(j[2]), inv = skin.skeleton.boneInverses[ci];
      const o = _a.setFromMatrixPosition(_m.copy(inv).invert()).clone(); let far = 0; const tip = new THREE.Vector3();
      if (kept[i]) tip.copy(kept[i]);
      else for (let v = 0; v < pos.count; v++) { for (let q = 0; q < 4; q++) if (si.getComponent(v, q) === ci && sw.getComponent(v, q) > 0.6) { _b.fromBufferAttribute(pos, v).applyMatrix4(skin.bindMatrix); const d = _b.distanceToSquared(o); if (d > far) { far = d; tip.copy(_b); } } }
      if (!kept[i]) { tip.applyMatrix4(inv); kept[i] = tip.clone(); }
      const rest = j.map((b) => b.quaternion.clone());
      const foot = j[2].localToWorld(tip.clone()); this.root.worldToLocal(foot);
      return { j, tip, rest, home: foot, at: new THREE.Vector3(), from: new THREE.Vector3(), group: (k + (s === 'L' ? 0 : 1)) % 2, lag: (k - 1) * 0.045, up: 0, step: 0, side: s === 'L' ? 1 : -1, i };
    });
    this.restBody = this.body.quaternion.clone();
    this.ph = 0; this.y = 0; this.vy = 0; this.leanX = 0; this.leanZ = 0; this.flip = 0; this.placed = false;
    this.last = new THREE.Vector3(); this.vel = new THREE.Vector3();
  }

  // Bends one leg so its foot is at a world point: a few rounds of turning each joint toward the mark, last joint first.
  reach(L, world) {
    const P = L.j[0].parent; _t.copy(world); P.worldToLocal(_t);
    const [ja, jb, jc] = L.j;
    for (let n = 0; n < 3; n++) L.j[n].quaternion.copy(L.rest[n]);
    const pa = ja.position, qA = ja.quaternion, qB = jb.quaternion, qC = jc.quaternion;
    for (let it = 0; it < 5; it++) {
      for (let n = 2; n >= 0; n--) {
        // where the joints and the foot are now, in the body's own space
        const qAB = _q.copy(qA).multiply(qB);
        const pb = _a.copy(jb.position).applyQuaternion(qA).add(pa);
        const pc = _b.copy(jc.position).applyQuaternion(qAB).add(pb);
        const qABC = _q2.copy(qAB).multiply(qC);
        const end = _c.copy(L.tip).applyQuaternion(qABC).add(pc);
        const at = n === 2 ? pc : n === 1 ? pb : pa;
        const v1 = _v1.copy(end).sub(at).normalize(), v2 = _v2.copy(_t).sub(at).normalize();
        const turn = _q3.setFromUnitVectors(v1, v2);
        if (n < 2) turn.slerp(ID, 0.35); // (the knee and hip share the work, or one of them does it all and the leg folds)
        // turn is in body space: carry it into the joint's own frame
        const par = n === 2 ? qAB : n === 1 ? qA : ID;
        const inv = _q4.copy(par).invert();
        L.j[n].quaternion.premultiply(_q5.copy(inv).multiply(turn).multiply(par));
      }
    }
  }

  // c: the crab (pos, yaw, state, t), look: a world point its eyes follow, or null
  update(dt, c, look, time) {
    if (!this.ok || dt <= 0) return;
    const R = this.root, k = R.scale.x, s = c.state;
    if (!this.placed) { this.last.copy(c.pos); }
    this.vel.lerp(_a.copy(c.pos).sub(this.last).divideScalar(dt), Math.min(1, dt * 14)); this.vel.y = 0; this.last.copy(c.pos);
    if (this.vel.lengthSq() > 60) this.vel.set(0, 0, 0);
    const sp = this.vel.length(), size = 0.34;
    // ---- on its back: over in a hop, legs going, then a heave and it is up again
    const back = s === 'tumble' ? (c.t < 0.4 ? smoothstep(0, 0.4, c.t) : c.t < 1.7 ? 1 : 1 - smoothstep(1.7, 2.05, c.t)) : 0;
    this.flip = back;
    // ---- the body: a spring that is pushed down by every step and every landing
    const hop = s === 'tumble' ? (c.t < 0.4 ? Math.sin((c.t / 0.4) * Math.PI) * 0.34 : c.t > 1.7 && c.t < 2.05 ? Math.sin(((c.t - 1.7) / 0.35) * Math.PI) * 0.2 : 0)
      : s === 'threat' ? Math.max(0, Math.sin(c.t * 14.5)) * 0.045 * Math.min(1, c.t * 3) : s === 'huff' ? Math.max(0, Math.sin(c.t * 17)) * 0.035 : 0;
    this.vy += (-this.y * 260 - this.vy * 15) * dt; this.y += this.vy * dt; this.y = clamp(this.y, -0.05, 0.05);
    // leans into its run and rocks from side to side with its steps
    _a.copy(this.vel).applyAxisAngle(UP, -c.yaw);
    this.leanZ = damp(this.leanZ, clamp(-_a.x * 0.1, -0.24, 0.24), 9, dt); this.leanX = damp(this.leanX, clamp(_a.z * 0.07, -0.2, 0.2), 9, dt);
    const rock = Math.sin(this.ph * Math.PI * 2) * Math.min(1, sp * 0.5) * 0.07;
    const live = s !== 'hidden' && !(s === 'peek' && c.t < 0.7);
    R.position.copy(c.pos); R.position.y += (live ? this.y : 0) + hop + back * size * 0.62;
    R.rotation.set(live ? this.leanX : 0, c.yaw, (live ? this.leanZ + rock : 0) + back * Math.PI * (c.side || 1), 'YXZ');
    if (s === 'tumble' && c.t > 0.4 && c.t < 1.7) { R.rotation.z += Math.sin(c.t * 21) * 0.13; R.rotation.y += Math.sin(c.t * 9) * 0.25; }
    R.updateMatrixWorld(true);
    // ---- eyes: up on their stalks, after her, with a blink that folds them down into their slots now and then
    for (let i = 0; i < 2; i++) {
      const E = this.eyes[i]; let ex = 0, ez = 0;
      if (look) { _a.copy(look); R.worldToLocal(_a).multiplyScalar(k); const d = Math.max(0.2, Math.hypot(_a.x, _a.z)); ex = clamp(_a.z / d, -0.7, 1) * 0.5; ez = -clamp(_a.x / d, -1, 1) * 0.62; }
      else { ex = 0.1 + Math.sin(time * 0.9 + i * 2.1) * 0.25; ez = Math.sin(time * 0.6 + i * 1.3) * 0.4; }
      const quick = s === 'threat' || s === 'charge' ? 16 : 8;
      E.x = damp(E.x, ex, quick, dt); E.y = damp(E.y, ez, quick, dt);
      E.next -= dt; if (E.next < 0) { E.blink = 1; E.next = 1.6 + Math.random() * 3.2 + (s === 'hold' ? -1 : 0); }
      E.blink = Math.max(0, E.blink - dt * 5);
      const shut = Math.sin(E.blink * Math.PI), wob = s === 'tumble' ? Math.sin(time * 24 + i * 2) * 0.5 * back : 0;
      _e.set(E.x + shut * 1.15 + wob, 0, E.y + wob * 0.7); _q.setFromEuler(_e);
      if (live) turnIn(E.bone, R, _q);
    }
    if (!live) { this.placed = false; return; }
    // ---- claws: it waves them as it threatens, one and then the other, and shakes the big one when it has been made a fool of
    const wave = s === 'threat' ? 1 : s === 'huff' ? 1.3 : s === 'charge' ? 0.5 : s === 'tumble' ? 0.9 * back : 0;
    if (wave) for (let i = 0; i < 2; i++) if (this.arms[i]) {
      const w = s === 'huff' ? (i ? Math.sin(c.t * 22) * 0.55 + 0.7 : 0.15) : Math.sin(c.t * 11 + i * Math.PI) * 0.5 + 0.35;
      _q.setFromEuler(_e.set(-w * wave * 0.8, 0, (i ? -1 : 1) * 0.12 * wave)); turnIn(this.arms[i], R, _q);
    }
    // ---- feet
    if (back > 0.05) {
      // (nothing to stand on: they pedal)
      for (const L of this.legs) for (let n = 0; n < 3; n++) { const w = Math.sin(time * 19 + L.i * 1.9 + n) * [0.35, 0.45, 0.5][n]; L.j[n].quaternion.copy(L.rest[n]); _q.setFromAxisAngle(n ? _v1.set(1, 0, 0) : _v1.set(0, 0, 1), w); L.j[n].quaternion.multiply(_q); }
      this.placed = false; return;
    }
    const stride = 0.3, cad = clamp(sp / stride, 0, 7.5), was = this.ph;
    this.ph += dt * cad;
    if (Math.floor(this.ph * 2) !== Math.floor(was * 2)) this.vy -= Math.min(0.55, 0.12 + sp * 0.12);
    for (const L of this.legs) {
      _a.copy(L.home); R.localToWorld(_a); // where this foot would stand if the crab stood still here
      if (!this.placed) { L.at.copy(_a); L.step = 0; }
      const f = (((this.ph + L.group * 0.5 + L.lag) % 1) + 1) % 1, duty = 0.42;
      const lead = clamp(0.5 / Math.max(cad, 0.8), 0, 0.3);
      if (sp > 0.25 && f < duty) {
        if (!L.up) { L.up = 1; L.from.copy(L.at); }
        const u = f / duty; _b.copy(_a).addScaledVector(this.vel, lead); L.at.lerpVectors(L.from, _b, u * u * (3 - 2 * u)); L.rise = Math.sin(u * Math.PI) * 0.075;
      } else {
        if (L.up === 1) L.up = 0;
        // standing: a foot left too far behind is brought back under it with one quick step
        const off = Math.hypot(L.at.x - _a.x, L.at.z - _a.z);
        if (!L.up && off > (sp > 0.25 ? 0.3 : 0.075) && !this.legs.some((q) => q !== L && q.up === 2 && q.side === L.side)) { L.up = 2; L.step = 0; L.from.copy(L.at); }
        if (L.up === 2) { L.step += dt / 0.13; const u = Math.min(1, L.step); L.at.lerpVectors(L.from, _a, u); L.rise = Math.sin(u * Math.PI) * 0.06; if (u >= 1) L.up = 0; } else L.rise = 0;
      }
      L.at.y = this.ground(L.at.x, L.at.z) + (L.rise || 0) - 0.008;
      this.reach(L, L.at);
    }
    this.placed = true;
  }
}

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion(), _q5 = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qr = new THREE.Quaternion(), ID = new THREE.Quaternion();
// turns a bone by a rotation given in the crab's own axes (x to its left, y up, z ahead), on top of the pose it is in
function turnIn(bone, root, q) {
  bone.parent.getWorldQuaternion(_qp); root.getWorldQuaternion(_qr);
  const rel = _q3.copy(_qp).invert().multiply(_qr); // from the crab's axes into the parent bone's
  bone.quaternion.premultiply(_q4.copy(rel).multiply(q).multiply(_q5.copy(rel).invert()));
}
