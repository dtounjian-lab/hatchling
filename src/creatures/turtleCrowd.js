// Instanced crowd of turtles: sibling hatchlings on the beach, the great school,
// and the final wave of hatchlings. One draw call per body part.
import * as THREE from 'three';
import { turtleGeos, makeTurtleMaterials, computeRig, flipperPose, newPose, loadTurtleSpecies, shellGloss, EYE } from '../player/turtleModel.js';
import { speciesColors } from '../species.js';

const _m = new THREE.Matrix4();
const _b = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
// on the sand a hatchling carries her head high
const HEAD_UP = { x: -0.2, y: 0, z: 0 };
const _hq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 0, 0, 'YZX')), _ev = new THREE.Vector3();
const _c = new THREE.Color();

const _at = new THREE.Vector3();
export class TurtleCrowd {
  constructor(scene, max) {
    this.max = max;
    const G = turtleGeos(true); // the crowd draws the lighter set of parts
    const mats = makeTurtleMaterials(true);
    this.mats = mats;
    const mk = (n) => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n);
    this.aColA = mk(3); this.aColB = mk(3); this.aColC = mk(3); this.aPat = mk(2);
    this.aSkinA = mk(3); this.aSkinB = mk(3); this.aSkinPat = mk(2);

    const shelled = (g) => {
      const c = g.clone();
      c.setAttribute('aColA', this.aColA); c.setAttribute('aColB', this.aColB);
      c.setAttribute('aColC', this.aColC); c.setAttribute('aPat', this.aPat);
      return c;
    };
    const skinned = (g) => {
      const c = g.clone();
      c.setAttribute('aSkinA', this.aSkinA); c.setAttribute('aSkinB', this.aSkinB); c.setAttribute('aSkinPat', this.aSkinPat);
      return c;
    };
    const im = (g, mat, n) => {
      const m = new THREE.InstancedMesh(g, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      for (let i = 0; i < n; i++) m.setMatrixAt(i, ZERO);
      scene.add(m);
      return m;
    };
    // one mesh per species shell and per head type: each agent writes its matrix into its own kind
    this.shells = {};
    for (const k of Object.keys(G.shells)) this.shells[k] = im(shelled(G.shells[k]), mats.shells[k], max);
    this.heads = {};
    for (const k of Object.keys(G.heads)) this.heads[k] = im(skinned(G.heads[k]), mats.heads[k], max);
    this.meshes = {
      ...Object.fromEntries(Object.entries(this.shells).map(([k, v]) => ['shell_' + k, v])),
      ...Object.fromEntries(Object.entries(this.heads).map(([k, v]) => ['head_' + k, v])),
      flesh: im(skinned(G.body), mats.body, max),
      ffR: im(skinned(G.ffR), mats.ff, max),
      ffL: im(skinned(G.ffL), mats.ff, max),
      rfR: im(skinned(G.rfR), mats.rf, max),
      rfL: im(skinned(G.rfL), mats.rf, max),
      tail: im(skinned(G.tail), mats.body, max),
      eye: im(G.eye, mats.eye, max * 2),
    };
    this.agents = [];
    for (let i = 0; i < max; i++) {
      this.agents.push({
        i, active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(),
        yaw: 0, pitch: 0, roll: 0, size: 0.35, m: 0, sp: null,
        phase: Math.random(), amp: 1, glide: 0, turn: 0, mode: 'land', state: '', t: 0, data: {},
      });
    }
    this.pose = newPose();
    this.visible = true;
    this.hiddenApplied = false;
  }

  setSpecies(a, sp, m) {
    a.sp = sp; a.m = m;
    loadTurtleSpecies(sp);
    const i = a.i, c = speciesColors(sp, m, this._cols || (this._cols = {}));
    this.aColA.setXYZ(i, c.shellA.r, c.shellA.g, c.shellA.b);
    this.aColB.setXYZ(i, c.shellB.r, c.shellB.g, c.shellB.b);
    this.aColC.setXYZ(i, c.plastron.r, c.plastron.g, c.plastron.b);
    this.aPat.setXY(i, sp.pattern, m);
    this.aSkinA.setXYZ(i, c.skinA.r, c.skinA.g, c.skinA.b);
    this.aSkinB.setXYZ(i, c.skinB.r, c.skinB.g, c.skinB.b);
    this.aSkinPat.setXY(i, sp.skinPattern, m);
    for (const at of [this.aColA, this.aColB, this.aColC, this.aPat, this.aSkinA, this.aSkinB, this.aSkinPat]) at.needsUpdate = true;
    a.rig = computeRig(m, sp.shape);
  }

  spawn(sp, m, pos) {
    const a = this.agents.find((x) => !x.active);
    if (!a) return null;
    a.active = true;
    a.pos.copy(pos);
    a.vel.set(0, 0, 0);
    a.state = ''; a.t = 0; a.data = {};
    a.roll = 0; a.pitch = 0; a.turn = 0; a.glide = 0; a.amp = 1;
    this.setSpecies(a, sp, m);
    return a;
  }

  clear() { for (const a of this.agents) a.active = false; }
  get activeCount() { let n = 0; for (const a of this.agents) if (a.active) n++; return n; }

  // dry siblings on the sand have no gloss; out of the sea they shine
  setWet(v) {
    if (Math.abs(v - (this._wet ?? -1)) < 0.01) return;
    this._wet = v;
    shellGloss(this.mats, v, 0);
  }

  setPart(mesh, idx, body, p, rot, s) {
    _p.set(p[0], p[1], p[2]);
    if (rot) _q.setFromEuler(_e.set(rot.x, rot.y, rot.z, 'YZX')); else _q.identity();
    if (typeof s === 'number') _s.setScalar(s); else _s.set(s[0], s[1], s[2]);
    _m.compose(_p, _q, _s);
    _m.premultiply(body);
    mesh.setMatrixAt(idx, _m);
  }

  // Nobody swims or crawls between the lens and the one it follows: whoever would is drawn a little to one side. Only
  // the drawing moves (where a sibling really is, for the gulls and for a partner's window, does not change).
  clearLens(cam, who, dt) {
    const ax = cam.x, az = cam.z, bx = who.pos.x - ax, bz = who.pos.z - az, L = Math.hypot(bx, bz) || 1, fx = bx / L, fz = bz / L;
    for (const a of this.agents) {
      if (!a.active) { a.shift = 0; a.sideOf = 0; continue; }
      const dx = a.pos.x - ax, dz = a.pos.z - az, along = dx * fx + dz * fz, side = dx * fz - dz * fx;
      const R = a.size * 0.95 + 0.12, y = cam.y + (who.pos.y - cam.y) * Math.min(1, Math.max(0, along / L));
      let want = 0;
      if (along > -R && along < L - who.size * 0.1 && Math.abs(a.pos.y - y) < a.size * 1.1 + 0.15) {
        if (!a.sideOf) a.sideOf = side >= 0 ? 1 : -1;
        want = Math.max(0, R - a.sideOf * side) * a.sideOf;
      } else if (Math.abs(a.shift || 0) < 0.02) a.sideOf = 0;
      a.shift = (a.shift || 0) + (want - (a.shift || 0)) * (1 - Math.exp(-7 * dt));
      a.sx = fz * a.shift; a.sz = -fx * a.shift;
    }
  }

  update(cam, who, dt = 1 / 60) {
    if (cam && who) this.clearLens(cam, who, dt);
    const M = this.meshes;
    if (!this.visible) {
      if (!this.hiddenApplied) {
        for (const k in M) M[k].visible = false;
        this.hiddenApplied = true;
      }
      return;
    }
    this.hiddenApplied = false;
    const P = this.pose;
    // (which shells and heads have anyone in them this frame: the rest are not drawn at all.
    // A clutch is one species, so on the beach three of the four shells and one of the two heads sit out.)
    const used = (this.used = this.used || {});
    for (const k in used) used[k] = false;
    for (const a of this.agents) {
      const i = a.i;
      if (a.active) { used['shell_' + (this.shells[a.sp.id] ? a.sp.id : 'loggerhead')] = true; used['head_' + (a.sp.headType === 'hooked' ? 'hooked' : 'normal')] = true; }
      for (const k in this.shells) this.shells[k].setMatrixAt(i, ZERO);
      for (const k in this.heads) this.heads[k].setMatrixAt(i, ZERO);
      if (!a.active) {
        for (const k of ['flesh', 'ffR', 'ffL', 'rfR', 'rfL', 'tail']) M[k].setMatrixAt(i, ZERO);
        M.eye.setMatrixAt(i * 2, ZERO); M.eye.setMatrixAt(i * 2 + 1, ZERO);
        continue;
      }
      const r = a.rig;
      _q.setFromEuler(_e.set(-a.pitch, a.yaw, a.roll, 'YXZ'));
      _b.compose(_at.set(a.pos.x + (a.shift ? a.sx : 0), a.pos.y, a.pos.z + (a.shift ? a.sz : 0)), _q, _s.setScalar(a.size));
      flipperPose(a.mode, a.phase, a.amp, a.glide, a.turn, a.sp.gaitSync, P);
      this.setPart(this.shells[this.shells[a.sp.id] ? a.sp.id : 'loggerhead'], i, _b, r.shell.p, null, r.shell.s);
      this.setPart(M.flesh, i, _b, r.shell.p, null, r.shell.s);
      const hp0 = r.head.p, land = a.mode === 'land' ? 1 : 0;
      this.setPart(this.heads[a.sp.headType === 'hooked' ? 'hooked' : 'normal'], i, _b, land ? [hp0[0], hp0[1] + 0.035, hp0[2] - 0.01] : hp0, land ? HEAD_UP : null, r.head.s);
      this.setPart(M.tail, i, _b, r.tail.p, null, r.tail.s);
      this.setPart(M.ffR, i, _b, r.ff.p, P.fR, [r.ff.s, r.ff.s * r.ff.thick, r.ff.s]);
      _e.set(P.fL.x, -P.fL.y, -P.fL.z);
      this.setPart(M.ffL, i, _b, [-r.ff.p[0], r.ff.p[1], r.ff.p[2]], _e.clone(), [r.ff.s, r.ff.s * r.ff.thick, r.ff.s]);
      this.setPart(M.rfR, i, _b, r.rf.p, P.rR, [r.rf.s, r.rf.s * r.rf.thick, r.rf.s]);
      _e.set(P.rL.x, -P.rL.y, -P.rL.z);
      this.setPart(M.rfL, i, _b, [-r.rf.p[0], r.rf.p[1], r.rf.p[2]], _e.clone(), [r.rf.s, r.rf.s * r.rf.thick, r.rf.s]);
      // eyeballs in the head's sockets: head offset and scale applied to the socket center and radius
      const hp = land ? [hp0[0], hp0[1] + 0.035, hp0[2] - 0.01] : hp0, hs = r.head.s, E = EYE[a.sp.headType === 'hooked' ? 'hooked' : 'normal'];
      const es = [hs[0] * E[3], hs[1] * E[3], hs[2] * E[3]];
      for (let side = 0; side < 2; side++) {
        _ev.set((side ? -1 : 1) * hs[0] * E[0], hs[1] * E[1], hs[2] * E[2]);
        if (land) _ev.applyQuaternion(_hq);
        this.setPart(M.eye, i * 2 + side, _b, [hp[0] + _ev.x, hp[1] + _ev.y, hp[2] + _ev.z], land ? HEAD_UP : null, es);
      }
      if (a.sp.id === 'leatherback') M.flesh.setMatrixAt(i, ZERO);
    }
    // only draw up to the highest active agent
    let hi = -1;
    for (const a of this.agents) if (a.active) hi = a.i;
    for (const k in M) {
      const n = k === 'eye' ? (hi + 1) * 2 : hi + 1;
      M[k].count = n;
      M[k].visible = n > 0 && !((k.startsWith('shell_') || k.startsWith('head_')) && !used[k]);
      M[k].instanceMatrix.needsUpdate = true;
    }
  }
}
