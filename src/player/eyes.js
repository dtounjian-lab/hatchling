// Through her own eyes (V), wherever she swims, crawls or flies out of the water. (The egg and the chamber under the sand have a way of their
// own: selfView.js.) The lens behind her goes on by itself all the while, unseen: so V glides from the one to the other at any moment, a film
// takes over from where the lens would have been, and nothing else in the game has to know. Last of all, once a frame, this puts the camera
// where her eyes are, and says what of her is drawn. Either the lens is in her head, and then there is no body in the way, only her own front
// flippers rowing in from both sides; or it is outside of her, and then all of her is there. In between she is clear as glass.
// What makes it bearable: the lens hangs on the middle of her, not on her head, so it knows nothing of the nod of every stroke; it never
// rolls; and it is on one side of the water or the other, never in it. Numbers: tune/eyes.js
import * as THREE from 'three';
import { Part } from '../core/part.js';
import { clamp, lerp, damp, smoothstep, wrapAngle, noise2, TAU } from '../core/util.js';
import { U } from '../core/shared.js';
import { drawnSurface } from '../world/water.js';
import { clearLine } from '../world/colliders.js';
import { bedY, groundHeight, beachY } from '../world/terrain.js';
import { TUNE } from '../tuning.js';

const HALF = Math.PI / 2, ease = (k) => k * k * k * (k * (k * 6 - 15) + 10);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _e2 = new THREE.Euler(0, 0, 0, 'YZX'), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const PARTS = ['headPivot', 'shell', 'flesh', 'tail', 'rfR', 'rfL', 'ffR', 'ffL'];

export class Eyes extends Part {
  static id = 'eyes';
  constructor(game) {
    super(game); const R = game.rig, P = game.player, M = P.model;
    this.lin = 0; this.k = 0; // how far the lens is into her head (0 behind her, 1 there), evenly and eased
    this.pos = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.off = new THREE.Vector3(); this.out = new THREE.Vector3(); this.slip = new THREE.Vector3(); this.slipQ = new THREE.Quaternion(); this.slipK = 0; this.held = { last: new THREE.Quaternion(), p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 60 }; this.from = false;
    this.skin = drawnSurface; this.bed = bedY; // (what the test asks: tools/eyes-test.mjs)
    this.fresh = true; this.byYaw = this.byPitch = 0; this.hid = [];
    this.told = M.group.userData.eyes = { k: 0, at: new THREE.Vector3() }; // (for what is wound round her, a net: how much she looks out of it, and from where on her)
    // her front flippers once more, for this window only: the ones the others see are beside her shell, behind her eyes
    const arm = (o) => { const m = new THREE.Mesh(o.geometry, o.material); m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = false; m.userData.layerDone = m.userData.shadowDone = m.receiveShadow = true; m.name = 'her own flipper'; const x = new THREE.Box3().setFromBufferAttribute(o.geometry.attributes.position); m.userData.tip = x.max.x > -x.min.x ? x.max.x : x.min.x; M.group.add(m); return m; };
    this.arms = [arm(M.ffR), arm(M.ffL)];
    const update = R.update.bind(R), snap = R.snap.bind(R), look = P.look.bind(P), photo = game.photo && game.photo.update.bind(game.photo);
    R.update = (dt, p, time) => this.frame(update, dt, p, time);
    R.snap = (p) => { const v = R.view; if (this.mine) R.view = 'third'; try { snap(p); } finally { R.view = v; } this.fresh = true; this.now = true; };
    P.look = (dx, dy) => { const y = P.aimYaw, p = P.aimPitch; look(dx, dy); this.byYaw += P.aimYaw - y; this.byPitch += P.aimPitch - p; };
    if (photo) game.photo.update = (dt) => { photo(dt); if (this.mine || this.k > 0) this.dress(P); };
  }

  // is it this one's to do? (R.inside, the walls some places have for the lens, is for the one behind her: her own eyes are where she is)
  get mine() { const G = this.game, R = G.rig; return R.view === 'first' && !R.noClip && !G.buried; }
  // and is the lens to be in her head, or with somebody else just now?
  get wanted() { const G = this.game, g = G.play; return this.mine && !G.rig.override && G.player.visible && !(g && g.on && g.cur && TUNE.eyes.behind.includes(g.cur.constructor.meta.id)); }

  frame(update, dt, P, time) {
    const G = this.game, R = G.rig, T = TUNE.eyes, cam = R.cam, mine = this.mine, was = this.last || (this.last = { p: new THREE.Vector3(), q: new THREE.Quaternion(), eyes: false });
    if (mine) { R.view = 'third'; try { update(dt, P, time); } finally { R.view = 'first'; } } else update(dt, P, time);
    if (!mine && (R.view === 'first' || this.lin <= 0)) { // (behind her, or in the egg)
      this.byYaw = this.byPitch = 0; this.lin = this.k = 0; this.fresh = true; this.now = this.held.turn = this.held.behind = false; U.uEyes.value = this.told.k = 0; this.page(false); if (this.on) this.leave();
      was.eyes = R.view === 'first'; if (was.eyes) { was.p.copy(cam.position).sub(P.pos); was.q.copy(cam.quaternion); } return;
    }
    this.on = true;
    const s = P.size * (P.displayScale || 1), want = this.wanted ? 1 : 0, first = this.fresh; this.look(dt, P, R, s, time, first);
    // (out of the egg: she is in her eyes already, and only the way of seeing changes hands)
    if (first && was.eyes && !this.now) { this.lin = want; this.slip.copy(was.p).add(P.pos).sub(this.pos); this.slipQ.copy(this.q).invert().premultiply(was.q); this.slipK = this.slip.length() < s * 3 ? 1 : 0; } was.eyes = false;
    if (this.now) { this.lin = want; this.now = false; this.slipK = 0; this.held.turn = false; }
    // out and in again. (Out for a film, and back from one, it takes its time. V is quick)
    if (R.override) this.film = true; else if (this.lin === want || this.viewed !== R.view) this.film = false;
    this.viewed = R.view;
    if (this.lin !== want) {
      const far = cam.position.distanceTo(this.pos);
      if (this.film && (want ? far > 14 : far > T.cut * s + 3 && (R.blend > 0.95 || far > 25))) { this.lin = want; this.held.turn = false; }
      else this.lin = clamp(this.lin + (want ? dt : -dt) / (!this.film ? T.glide : want ? T.back * (1 + far * 0.05) : T.out), 0, 1);
    }
    const k = (this.k = ease(this.lin));
    if (this.slipK > 0) { this.slipK = Math.max(0, this.slipK - dt / 0.35); const e = ease(this.slipK); this.pos.addScaledVector(this.slip, e); this.q.premultiply(_q.identity().slerp(this.slipQ, e)); }
    if (k > 0) {
      // (back from a film: from where that left the picture, not after the lens that hurries back behind her)
      const H = this.held; if (this.lin >= 1 || !want) this.from = false; else if (this.film && this.lin > 0 && !this.from && !was.k) this.from = true;
      if (this.from) { cam.position.copy(H.p); cam.quaternion.copy(H.q); cam.fov = H.fov; }
      _a.copy(cam.position); _q2.copy(cam.quaternion);
      const sa = _a.y - drawnSurface(_a.x, _a.z, time), sb = this.pos.y - drawnSurface(this.pos.x, this.pos.z, time);
      cam.position.lerpVectors(_a, this.pos, k); if (!R.shipK) cam.position.y += Math.sin(Math.PI * k) * T.arc * s;
      // (from one side of the water to the same side: not through the other one on the way)
      const y = drawnSurface(cam.position.x, cam.position.z, time), d = cam.position.y - y, gap = this.gap;
      if (sa * sb > 0 ? d * sb < gap * Math.abs(sb) : Math.abs(d) < gap) cam.position.y = y + (sb > 0 ? gap : -gap);
      cam.quaternion.slerpQuaternions(_q2, this.q, k);
      const near = clamp(s * lerp(0.03, 0.045, this.sea), 0.004, 0.05); cam.fov = lerp(cam.fov, this.fov, k); cam.near = lerp(cam.near, near, k); cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
    }
    // (the two may look opposite ways, and the shorter way round changes sides while she glides: never faster than an eye can follow)
    { const H = this.held; if (H.turn && (H.behind || (k > 0 && k < 1)) && dt > 0) { H.behind = H.last.angleTo(cam.quaternion) > 9 * dt; if (H.behind) { cam.quaternion.copy(H.last.rotateTowards(cam.quaternion, 9 * dt)); cam.updateMatrixWorld(); } } else H.behind = false; H.last.copy(cam.quaternion); H.turn = true; }
    if (k <= 0) { const H = this.held; H.p.copy(cam.position); H.q.copy(cam.quaternion); H.fov = cam.fov; } was.k = k;
    this.dress(P);
    if (R.view !== 'first' && this.lin <= 0) this.leave();
  }

  // Where her eyes are and which way they look: into this.pos, this.q, this.fov
  look(dt, P, R, s, time, first) {
    const T = TUNE.eyes, M = P.model, rig = M.rig, Z = R.shore, land = P.mode === 'land' || (P.mode === 'locked' && P.lockAnim !== 'swim'), share = Z.on ? Z.share : land ? 0 : 1;
    this.fresh = false; this.sea = first ? share : this.sea + clamp(share - this.sea, -dt / 0.5, dt / 0.5); const sea = this.sea, go = (a, b, l) => (first ? b : damp(a, b, l, dt));
    // the hand moves her view at once. What the keys do, and the leash, and whatever else turns her, it follows
    if (first) { this.yaw = P.aimYaw; this.pitch = P.aimPitch; } else {
      const l = 1 - Math.exp(-lerp(25, T.keys, sea) * dt), y = wrapAngle(P.aimYaw - this.yaw - this.byYaw), p = P.aimPitch - this.pitch - this.byPitch;
      // (never far behind. But if somebody has turned her head from one frame to the next, the view goes there and does not leap)
      const m = Math.max(Math.abs(y), Math.abs(p)), k = (this.trail = m > (this.trail || T.lag) + 0.1 ? m : Math.max(T.lag, (this.trail || 0) - 2 * dt));
      this.yaw = P.aimYaw - clamp(y * (1 - l), -k, k); this.pitch = P.aimPitch - clamp(p * (1 - l), -k, k);
    }
    this.byYaw = this.byPitch = 0;
    this.nose = go(this.nose, clamp(wrapAngle(P.pitch), -1.2, 1.2), 10); this.air = go(this.air, P.mode === 'air' ? 1 : 0, P.mode === 'air' ? 6 : 4);
    const yaw = this.yaw, pitch = (this.up = this.pitch + this.air * T.tip * (this.nose - this.pitch)), cp = Math.cos(pitch);
    this.q.setFromEuler(_e.set(pitch, yaw + Math.PI, 0));
    // the middle of her head: on the sand where it really is, swaying with every step. In the water where it would be if she lay still
    _a.copy(P.headPos).sub(P.pos); _b.set(0, rig.head.p[1], rig.head.p[2]).multiplyScalar(s).applyEuler(_e.set(-this.nose, P.yaw, 0)); _a.lerp(_b, sea);
    const down = (this.down = smoothstep(-0.35, -1.05, pitch - this.nose * sea));
    _a.x += Math.sin(yaw) * cp * T.at[1] * s - Math.sin(P.yaw) * T.chin[0] * s * down; _a.z += Math.cos(yaw) * cp * T.at[1] * s - Math.cos(P.yaw) * T.chin[0] * s * down; _a.y += (Math.sin(pitch) * T.at[1] + T.at[0] + T.chin[1] * down) * s;
    if (first) this.off.copy(_a); else this.off.lerp(_a, 1 - Math.exp(-16 * dt));
    const p = this.pos.copy(P.pos).add(this.off);
    if (!land && P.mode !== 'air') this.clear(dt, P, R, p, s, first); else { this.room = 1; this.out.set(0, 0, 0); }
    this.water(dt, P, p, s, time, first, land);
    // (what shakes the lens behind her is felt in here too, less of it in the water)
    const k = R.shakeAmt * lerp(1, T.shake, sea), t = R.shakeT * 25; if (k > 1e-4) { p.x += noise2(t, 1.3) * k; p.y += noise2(t, 7.1) * k; p.z += noise2(t, 13.7) * k; }
    this.fov = go(this.fov, T.fov + sea * ((P.dashT > 0 ? T.dash : 0) + T.speed * clamp(P.vel.length() / P.maxSpeed, 0, 1.2) + (R.wide || 0) * 0.4 + (P.inCurrent ? 3 : 0)), 4);
  }

  // Never inside coral, rock, the ship or the sea bed: her body is kept out of them, and the lens comes back along her neck toward it. (in at once, out slowly)
  clear(dt, P, R, p, s, first) {
    const T = TUNE.eyes, r = T.room[0] + T.room[1] * s, L = p.distanceTo(P.pos); let f = L > 1e-3 ? clamp(clearLine(P.pos, p, r), 0, 1) : 1;
    if (R.solid && L > 1e-3) { R.solid(P.pos, p, _c); f = Math.min(f, _c.distanceTo(P.pos) / L); }
    if (R.face && p.y < -98 && p.z < -1030) { const z = R.face(p.x, p.y), over = z < 1e8 ? p.z - (z - 0.3 - s * 0.1) : 0; if (over > 0 && over < 15 && p.z > P.pos.z) f = Math.min(f, 1 - over / (p.z - P.pos.z)); }
    f = clamp(f, 0, 1); this.room = first ? f : damp(this.room ?? 1, f, f < (this.room ?? 1) ? 24 : 4, dt);
    if (this.room < 0.999) p.lerpVectors(P.pos, p, this.room);
    // (and what is no ball but a real body, a slab or a sponge, pushes it out: this.out, in quickly and gone again softly)
    const field = this.game.solids, o = this.out; if (field && field.free) { _c.copy(p); field.free(_c, r * 0.8, 4); _c.sub(p); } else _c.set(0, 0, 0);
    if (first) o.copy(_c); else o.lerp(_c, 1 - Math.exp(-(_c.lengthSq() > o.lengthSq() ? 26 : 5) * dt)); p.add(o);
    p.y = Math.max(p.y, (p.z > -8 ? Math.max(beachY(p.x, p.z), bedY(p.x, p.z)) : bedY(p.x, p.z)) + r);
  }

  // Over the water or under it. She bobs through the skin of the sea with every swell, and her eyes must not: they go under when she means to
  // dive or is well below, and come up when she does. As long as the water lets go of her back now and then, she is at the surface. Up there it
  // floats: it knows the waves that are coming, and rises before they are there
  water(dt, P, p, s, time, first, land) {
    const T = TUNE.eyes, S = drawnSurface(p.x, p.z, time), h = p.y - S, more = (k) => Math.max(k[0] * s, k[1]);
    if (land || P.mode === 'air') { this.over = true; this.wait = this.since = 0; }
    else {
      const deep = drawnSurface(P.pos.x, P.pos.z, time) - P.pos.y, V = P.maxSpeed, touch = deep < more(T.rise), down = this.pitch < T.dive || P.vel.y < -0.2 * V; let over = this.over ?? true;
      if (first) { over = deep < more(T.sink) && !(down && h < 0); this.since = 0; this.wait = 0; } else {
        this.since = touch ? 0 : (this.since || 0) + dt;
        const go = over ? (down && deep > s * 0.2) || (deep > more(T.sink) && this.since > T.hold) || deep > more(T.sink) + T.wave : touch && !down; this.wait = go ? this.wait + dt : over ? 0 : Math.max(0, this.wait - dt * 0.12);
        // (a leap out of the water, a plunge into it: there is nothing to think about)
        if (over ? P.vel.y < -0.3 * V && h < 0 : P.vel.y > 0.36 * V && h > 0) over = !over; else if (this.wait > (over ? 0.12 : 0.35)) over = !over;
      }
      if (over !== this.over) { this.over = over; this.wait = this.since = 0; }
    }
    this.u = first ? (this.over ? 1 : 0) : clamp((this.u ?? 1) + (this.over ? dt : -dt) / (this.way || 0.24), 0, 1);
    const g = Math.max(groundHeight(p.x, p.z), p.z > -8 ? beachY(p.x, p.z) : -1e9), clear = T.over[0] + T.over[1] * s, was = first ? null : this.lift; let up = 0, v = -9;
    for (const q of T.soon) {
      const x = p.x + P.vel.x * q, z = p.z + P.vel.z * q, y = q ? drawnSurface(x, z, time + q) : S, need = y > groundHeight(x, z) + 0.002 ? Math.max(0, y + clear - p.y) : 0;
      if (P.mode === 'air' && q > 0) break; up = Math.max(up, need); if (was !== null) v = Math.max(v, (need - was) / (q * 0.8 + 0.05));
    }
    if (was === null || this.u <= 0) { this.lift = up; this.liftV = 0; }
    else { if (v < 0) v = Math.max(-1.6, (up - was) * 4); this.liftV = damp(this.liftV || 0, Math.min(v, 5), 16, dt); this.lift = Math.max(0, was + this.liftV * dt); }
    const above = p.y + this.lift, below = Math.min(p.y, S - T.under[0] - T.under[1] * s), wet = (this.wet = S > g + 0.03);
    this.way = clamp(0.2 + 0.3 * (above - below), 0.24, 0.6); // (the farther, the longer)
    p.y = wet ? lerp(below, above, smoothstep(0, 1, this.u)) : above;
    if (land) p.y = Math.max(p.y, g + 0.05);
    const gap = (this.gap = clamp(0.022 + 0.022 * s, 0.03, 0.05)); if (wet && Math.abs(p.y - S) < gap) p.y = S + (this.u > 0.5 ? gap : -gap);
  }

  // What of her is drawn, going by where the lens is just now
  dress(P) {
    const G = this.game, M = P.model, cam = G.camera, T = TUNE.eyes, s = P.size * (P.displayScale || 1); let k = this.k;
    if (G.photo && G.photo.on) k *= 1 - smoothstep(0.12, 0.5, cam.position.distanceTo(this.pos) / s); // (the camera in her hands: out of her head it sees her)
    U.uEyes.value = this.told.k = k; this.page(k > 0.5); M.group.updateMatrixWorld(); M.group.worldToLocal(this.told.at.copy(this.pos)); _a.copy(cam.position); M.group.worldToLocal(_a);
    // (her shell and her head, as one egg: 1 is its skin)
    const d = Math.hypot(_a.x / 0.5, (_a.y - 0.03) / 0.3, (_a.z - 0.08) / 0.78), there = k <= 0 ? 1 : smoothstep(1.05, 1.9, d) * smoothstep(1, 0.85, k), body = there > 0.012;
    this.there = there; const own = !body, sea = this.sea ?? 1;
    for (const n of PARTS) M[n].visible = body; if (P.species.id === 'leatherback') M.flesh.visible = false;
    // (whatever rides on her goes with her)
    for (const o of M.body.children) if (!PARTS.some((n) => M[n] === o)) { if (own) { if (o.visible) { o.visible = false; if (!this.hid.includes(o)) this.hid.push(o); } } else if (this.hid.includes(o)) o.visible = true; }
    if (!own) this.hid.length = 0;
    const seen = body ? there : 1; P.seen = seen; M.setSeen(seen);
    // Looking down at herself: the rim of her shell under her chin. (She may look farther round than any neck goes: not at that)
    const ahead = Math.abs(wrapAngle(P.yaw - this.yaw)) < 0.9;
    if (own) M.shell.visible = ahead && this.up - this.nose * sea < -0.5;
    const real = own && sea < 0.01, posed = own && !real && k > 0.5; if (real) M.ffR.visible = M.ffL.visible = ahead;
    this.arms[0].visible = this.arms[1].visible = posed; if (posed) this.row(P, M, s, sea, k);
  }

  // Her front flippers in the water. Where they really are she could not see them: so they start under the lower corners of the picture, and
  // reach, sweep and rest in time with the strokes the others see. On the way to the sand they become the real ones. With her eyes over the
  // water they lie flat on it: a hand's width from the lens the sea has no true picture of what is just under it, and cut them in two
  row(P, M, s, sea, k) {
    const T = TUNE.eyes, ph = P.stroke * TAU, u = 0.5 - 0.5 * Math.cos(ph), b = Math.sin(ph), held = P.entangled ? 1 : 0, a = Math.max(held * 0.7, smoothstep(0.3, 0.95, P.amp)), g = held ? 0 : clamp(P.glide * 1.15, 0, 1), far = 1 - smoothstep(0.5, 1, k);
    const v = (i) => lerp(lerp(lerp(T.wait[i], lerp(T.reach[i], T.sweep[i], u), a), T.glides[i], g), T.away[i], far), cam = this.game.camera.position, time = this.game.time,
      top = this.wet ? smoothstep(0, 1, this.u) * (1 - smoothstep(0.3 * s + 0.1, 0.8 * s + 0.3, cam.y - drawnSurface(cam.x, cam.z, time))) : 0, flat = (y) => lerp(y, Math.max(0.15 * y, 0), top),
      out = v(0) - 0.16 * b * a * (1 - g), lift = flat(v(1)) + 0.05 * Math.sin(this.game.time * 1.3) * (1 - a), turn = v(2) - 0.4 * b * a;
    const w = smoothstep(0, 1, sea) * (1 - smoothstep(0.35, 0.8, this.nose - this.up)), t = clamp(P.yawRate * 0.3, -0.35, 0.35);
    _q.setFromEuler(_e.set(-(this.up + clamp(this.nose - this.up, -0.35, 0.35)), this.yaw + clamp(wrapAngle(P.yaw - this.yaw), -0.45, 0.45), clamp(P.roll, -0.8, 0.8) * 0.35));
    M.body.updateMatrixWorld(true); _m2.copy(M.group.matrixWorld).invert();
    this.arms.forEach((m, i) => {
      const o = i ? M.ffL : M.ffR, x = i ? -1 : 1; if (m.geometry !== o.geometry) m.geometry = o.geometry; if (m.material !== o.material) m.material = o.material;
      _a.set(x * T.root[0], T.root[1], T.root[2]).multiplyScalar(s).applyQuaternion(_q).add(cam); const skin = 0.01 + 0.025 * s; _a.y += top * Math.max(0, drawnSurface(_a.x, _a.z, time) + skin - _a.y);
      _q2.setFromEuler(_e2.set(turn, x * (out + x * t - HALF), x * lift)).premultiply(_q); _s.copy(o.scale).multiplyScalar(s);
      let need = 0; if (top > 0) for (const f of [0.35, 0.7, 1]) { _c.set(m.userData.tip * f * _s.x, 0, 0).applyQuaternion(_q2).add(_a); need = Math.max(need, drawnSurface(_c.x, _c.z, time) + skin - _c.y); } _a.y += need * top;
      if (w < 0.999) { _b.setFromMatrixPosition(o.matrixWorld); _m.extractRotation(o.matrixWorld); _a.lerpVectors(_b, _a, w); _q2.slerpQuaternions(_q3.setFromRotationMatrix(_m), _q4.copy(_q2), w); }
      m.matrix.compose(_a, _q2, _s).premultiply(_m2); m.matrixWorldNeedsUpdate = true; m.updateMatrixWorld(true);
    });
  }

  // (what lies on the picture makes room for her flippers)
  page(on) { if (this.paged !== on) { this.paged = on; document.body.classList.toggle('her-eyes', on); } }

  // the lens is behind her again (or in the egg): everything as player.js has it
  leave() {
    this.on = false; this.film = false; this.arms[0].visible = this.arms[1].visible = false; for (const o of this.hid) o.visible = true; this.hid.length = 0;
  }
  rest() { this.fresh = true; }
}
const _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion();
