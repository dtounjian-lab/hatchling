// The great manta: twice as wide as the one that laps the open water. It comes in out of the blue, circles low, and whoever tucks in
// under its wings is carried: faster than she can swim, over the reef and out past its edge, where it banks once, so that the two of
// them see each other against the light. Then it goes back to where it came from.
//
// Its whole way is worked out once, from the record of the room (magic.js) and from nothing else: thirty steps a second into a row of
// numbers, the same in both windows. The ride begins when the first one is under it (rec.r), or after a while by itself.
import * as THREE from 'three';
import { swimSolo, seabedY, beatHz, M as METER } from '../creatures/sealife.js';
import { clamp, damp, lerp, mulberry32, smoothstep, wrapAngle, TAU } from '../core/util.js';

const SIZE = 2, HZ = 30, STEP = 10, LONG = 126; // (LONG: seconds of it there can ever be)
const RING = 24, SLOW = 5.3, FAST = 12.2, FROM = 78; // how wide it circles, its paces, and how far away it comes from
const WAITS = 74, RIDE = 21.5, AWAY = 15; // it circles this long at most, carries them this long, and is gone after this
const SPAN = 8.2; // from its middle to the tip of a wing
const SLOT = new THREE.Vector3(3.3, -1.9, -1.9); // where they hang, under the hind edge of either wing
const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _l = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const up3 = new THREE.Vector3(0, 1, 0);

export class Manta {
  constructor(M) {
    this.M = M; const G = (this.game = M.game), s = swimSolo(G.fish.kit, 'manta');
    this.mesh = s.mesh; this.sp = s.sp; this.swim = s.swim; this.look = s.look; s.look.set(0.5, 1, 0, 0); s.mat.userData.uniforms.uShine.value.y *= 0.55;
    // (the same skin with more of a difference between its back and its belly: against the light it is a shape, and the haze takes enough)
    const was = s.mat.onBeforeCompile, key = s.mat.customProgramCacheKey(), d = '#include <roughnessmap_fragment>'; s.mat.customProgramCacheKey = () => `${key}_great`;
    s.mat.onBeforeCompile = (sh, r) => { was(sh, r); sh.fragmentShader = sh.fragmentShader.replace(d, `{ float g = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)); if (vMark < 0.75) diffuseColor.rgb *= mix(0.34, 1.32, smoothstep(0.10, 0.42, g)); }\n${d}`); };
    s.mesh.scale.setScalar(METER * SIZE); s.mesh.rotation.order = 'YXZ'; s.mesh.visible = false; s.mesh.frustumCulled = false; s.mesh.name = 'great-manta'; G.scene.add(s.mesh);
    // (its tail is a short whip, not a rope: at this size the long one of the other manta trails right through the picture)
    const g = s.mesh.geometry, p = g.attributes.position.clone(), wide = new Float32Array(80); let lo = 1e9, hi = -1e9, most = 0; for (let i = 0; i < p.count; i++) { lo = Math.min(lo, p.getZ(i)); hi = Math.max(hi, p.getZ(i)); most = Math.max(most, Math.abs(p.getX(i))); }
    for (let i = 0; i < p.count; i++) { const k = Math.min(79, Math.floor(((p.getZ(i) - lo) / (hi - lo)) * 80)); wide[k] = Math.max(wide[k], Math.abs(p.getX(i))); } let k = 0; while (k < 60 && wide[k] < most * 0.05) k++;
    const root = lo + ((hi - lo) * k) / 80; for (let i = 0; i < p.count; i++) if (p.getZ(i) < root) p.setZ(i, root + (p.getZ(i) - root) * 0.42); g.setAttribute('position', p); this.root = [lo, hi, root, most];
    this.way = new Float32Array(HZ * LONG * STEP); this.n = 0;
    this.at = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, ph: 0, amp: 1, up: 0, v: 0, q: new THREE.Quaternion() };
    this.eye = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 76, lambda: 1.5, follow: 4.2 };
    this.hang = 0; this.side = 1; this.nearT = 0; this.offT = 0; this.awayT = 0; this.over_ = 0;
  }

  // ---------------------------------------------------------------- where
  // The middle of its circle: so that it comes by close over her once in every round, and where there is water enough for such an animal.
  // False: not here
  place(R) {
    const P = this.game.player;
    for (let k = 0; k < 7; k++) {
      const x = clamp(P.pos.x + Math.sin(R.a) * (RING - 4), -120, 120), z = Math.min(P.pos.z + Math.cos(R.a) * (RING - 4), -80) - k * 7; if (z < -900) break;
      if (Math.hypot(x + 14, z + 584) < 85) return false; // (the freighter lies there)
      const deep = this.bed(x, z); if (deep > -9.7) continue;
      R.x = +x.toFixed(1); R.z = +z.toFixed(1); R.y = +clamp(P.pos.y + 2.2, deep + 5.4, -4.2).toFixed(1); return true;
    }
    return false;
  }
  // the highest sand under the circle
  bed(x, z) { let h = seabedY(x, z); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; h = Math.max(h, seabedY(x + Math.sin(a) * RING, z + Math.cos(a) * RING)); } return h; }
  rideAt(R) { return R.r ? R.r / 1000 : WAITS; }
  over(T, R) { return T > this.rideAt(R) + RIDE + AWAY; }

  // The whole of its way. Its heading turns, its pace and its height change, and the rest follows from that
  chart(R) {
    const W = this.way, dt = 1 / HZ, rnd = mulberry32(R.s), side = rnd() < 0.5 ? -1 : 1, off = (rnd() - 0.5) * 0.7, ride = this.rideAt(R), n = Math.min(HZ * LONG, Math.ceil((ride + RIDE + AWAY + 0.5) * HZ));
    // it comes in along a line that touches the circle: from FROM away, a little to one side of where she looks
    const lead = Math.sqrt(FROM * FROM - RING * RING), from = R.a + off, a0 = Math.asin(RING / FROM);
    let yaw = from + Math.PI + side * a0, x = R.x + Math.sin(from) * FROM, z = R.z + Math.cos(from) * FROM, y = Math.max(R.y - 1, seabedY(x, z) + 5.5), v = 7.4, gone = 0, w = 0, roll = 0, pitch = 0, ph = rnd() * TAU, amp = 1, hold = 0, out = null, bankMost = 0.6, was = yaw;
    y = Math.min(y, -4.2);
    for (let i = 0; i < n; i++) {
      const T = i * dt, s = T - ride; let wantV, wantW, wantY, bank = 0, wantAmp;
      if (s < 0) {
        const round = gone > lead - 5; wantV = round ? SLOW : lerp(7.4, SLOW + 0.6, smoothstep(lead * 0.5, lead, gone)); wantW = round ? -side * (v / RING) : 0;
        if (round) { const dx = x - R.x, dz = z - R.z, r = Math.hypot(dx, dz); wantW += -side * clamp((r - RING) * 0.012, -0.09, 0.09); } // (and stays on it)
        wantY = R.y + 0.7 * Math.sin(T * 0.33 + 1); wantAmp = 0.55 + 0.45 * smoothstep(-0.35, 0.35, Math.sin(T * 0.52)); // (a few strokes, and a glide)
      } else {
        if (out === null) { // out to sea, past the freighter on one side or the other; and the turn it will make at the edge is taken off beforehand
          const far = R.z > -640 ? -260 : 200, tx = (x > -14 ? 1 : -1) * 95; out = Math.atan2(tx - x, far); was = wrapAngle(out + side * 0.75);
        }
        wantV = s < RIDE ? lerp(SLOW, FAST, smoothstep(2.6, 8.5, s)) : FAST - 1; wantAmp = s < 12.6 || s > 18.4 ? 1 : 0.12;
        const turning = s > 13 && s < 18.2; const goal = s < 13 ? was : out - side * 0.6;
        wantW = turning ? -side * 0.36 : clamp(wrapAngle(goal - yaw) * 0.7, -0.3, 0.3);
        const bed = seabedY(x, z), mid = clamp(bed * 0.5, -13, -5.2); wantY = s < 9 ? lerp(R.y, mid, smoothstep(1, 9, s)) : s < 19.5 ? mid : Math.max(-19, bed + 6);
        if (turning) { bankMost = Math.asin(clamp((-bed * 0.5 - 1.7) / SPAN, 0.3, 0.86)); bank = -Math.sign(wantW) * bankMost * smoothstep(13, 14.4, s) * smoothstep(18.2, 16.6, s); }
      }
      v += (wantV - v) * Math.min(1, dt * 0.9); w += (wantW - w) * Math.min(1, dt * 1.6); yaw += w * dt;
      // never into the sand: it looks two seconds ahead
      const bx = x + Math.sin(yaw) * v * 2, bz = z + Math.cos(yaw) * v * 2; wantY = Math.min(-3.9, Math.max(wantY, Math.max(seabedY(bx, bz), seabedY(x, z)) + (s > 9 && s < 19.5 ? 3 : 4.6)));
      const climb = clamp((wantY - y) * 0.45, -2.2, 2.2), wantP = Math.atan2(climb, v); pitch += (wantP - pitch) * Math.min(1, dt * 1.4); y += Math.sin(pitch) * v * dt;
      x += Math.sin(yaw) * Math.cos(pitch) * v * dt; z += Math.cos(yaw) * Math.cos(pitch) * v * dt; gone += v * dt;
      const wantR = bank || clamp(-w * v * 0.3, -0.5, 0.5); roll += (wantR - roll) * Math.min(1, dt * 2.1);
      amp += (wantAmp - amp) * Math.min(1, dt * 1.6); hold += ((1 - wantAmp) * 0.13 - hold) * Math.min(1, dt * 1.6); ph += TAU * beatHz(this.sp, v, SIZE) * dt;
      const o = i * STEP; W[o] = x; W[o + 1] = y; W[o + 2] = z; W[o + 3] = yaw; W[o + 4] = pitch; W[o + 5] = roll; W[o + 6] = ph; W[o + 7] = amp; W[o + 8] = hold; W[o + 9] = v;
    }
    this.n = n; this.key = `${R.v} ${R.r || 0}`;
  }
  pose(T) {
    const W = this.way, A = this.at, f = clamp(T * HZ, 0, this.n - 1.001), i = Math.floor(f), k = f - i, o = i * STEP, q = o + STEP, g = (j) => W[o + j] + (W[q + j] - W[o + j]) * k;
    A.pos.set(g(0), g(1), g(2)); A.vel.set(W[q] - W[o], W[q + 1] - W[o + 1], W[q + 2] - W[o + 2]).multiplyScalar(HZ); A.yaw = g(3); A.pitch = g(4); A.roll = g(5); A.ph = g(6); A.amp = g(7); A.up = g(8); A.v = g(9);
    A.q.setFromEuler(_e.set(-A.pitch, A.yaw, A.roll, 'YXZ')); return A;
  }

  // ---------------------------------------------------------------- while it is there
  start(R) { this.chart(R); this.hang = 0; this.nearT = this.offT = this.awayT = 0; this.closest = 0; this.mesh.visible = true; }
  stop() { this.mesh.visible = false; this.letGo(); }
  // a point in its own space (its middle, its nose along z)
  local(p, out) { return out.copy(p).sub(this.at.pos).applyQuaternion(_q.copy(this.at.q).invert()); }
  slot(side, out) { return out.set(SLOT.x * side, SLOT.y, SLOT.z).applyQuaternion(this.at.q).add(this.at.pos); }

  update(dt, T, R) {
    const G = this.game, P = G.player, A = this.at;
    if (this.key !== `${R.v} ${R.r || 0}`) this.chart(R);
    const yawWas = A.yaw; this.pose(T); const m = this.mesh;
    m.position.copy(A.pos); m.rotation.set(-A.pitch, A.yaw, A.roll); this.swim.set(A.ph, A.amp, 0, A.up);
    m.visible = A.pos.distanceToSquared(G.camera.position) < 130 * 130;
    const s = T - this.rideAt(R), riding = s > 0 && s < RIDE, L = this.local(P.pos, _l);
    this.awayT = Math.max(0, this.awayT - dt);
    // under it, or close behind a wing: a moment of that and she is in its lee
    const there = Math.abs(L.x) < 7 && L.y < 0.9 && L.y > -5.6 && L.z < 3.4 && L.z > -8.5 && P.mode === 'swim' && P.control;
    if (!this.hang) {
      // (the water it drags along helps whoever is after it)
      if (P.mode === 'swim' && T < this.rideAt(R) + 10 && s > -30 && Math.abs(L.x) < 9 && Math.abs(L.y) < 7 && L.z < 3 && L.z > -24 && this.awayT <= 0 && P.vel.dot(A.vel) > 0) P.ext.addScaledVector(A.vel, 0.55);
      this.nearT = there && this.awayT <= 0 && s < 14 && T > 3 && P.dashT <= 0 ? this.nearT + dt : 0;
      if (this.nearT > 0.22) this.takeHold(L, T, R);
    } else this.carry(dt, s, yawWas);
    // the best second: the bank against the light; for somebody who only watched, when it is nearest
    if (!this.M.told) { if (this.hang > 0.9 && s > 15.6) this.M.met('manta'); else if (!this.hang && T > 6 && this.inFront(30)) { this.closest += dt; if (this.closest > 3 && (R.r ? s > 6 : T > 46)) this.M.met('manta'); } if (!this.hang && s > 15.5 && this.inFront(40)) this.M.met('manta'); }
  }
  inFront(far) { const c = this.game.camera; if (c.position.y > -0.5 || this.at.pos.distanceTo(c.position) > far) return false; _p.copy(this.at.pos).project(c); return _p.z < 1 && Math.abs(_p.x) < 0.75 && Math.abs(_p.y) < 0.8; }

  takeHold(L, T, R) {
    const G = this.game, o = G.coop && G.coop.partner; this.side = L.x < 0 ? -1 : 1; this.hang = 0.001; this.offT = 0; this.sway = 0; this.along = false;
    if (o && o.visible) { const l = this.local(o.pos, _v); if (Math.sign(l.x) === this.side && Math.abs(l.x - SLOT.x * this.side) < 2.4 && Math.abs(l.y - SLOT.y) < 2 && l.z > -6 && l.z < 2) this.side = -this.side; }
    if (!R.r && T < WAITS - 1) this.M.tell({ r: Math.round(T * 1000 + 700) }); // (the first one under it: off they go)
    if (G.audio.ready) G.audio.noiseHit(G.audio.now, 2.6, 'lowpass', 380, 130, 0.3, 0.6);
  }
  carry(dt, s, yawWas) {
    const G = this.game, P = G.player, A = this.at, o = G.coop && G.coop.partner;
    this.hang = Math.min(1, this.hang + dt / 1.3); const k = smoothstep(0, 1, this.hang);
    // both on one side: the one who came second in the room goes to the other
    if (o && o.visible && G.net.slot) { const l = this.local(o.pos, _v); if (Math.abs(l.x - SLOT.x * this.side) < 1.5 && Math.abs(l.y - SLOT.y) < 1.6 && Math.abs(l.z - SLOT.z) < 3.5) this.side = -this.side; }
    // she lets go with a dash, by braking, or by turning away
    // (turning away counts only once she has looked along with it: whoever came at it from the side is not dropped for that)
    const dev = wrapAngle(P.aimYaw - A.yaw); if (Math.abs(dev) < 0.45 && Math.abs(P.aimPitch - A.pitch) < 0.55) this.along = true;
    this.offT = this.along && (Math.abs(dev) > 0.8 || Math.abs(P.aimPitch - A.pitch) > 0.95) ? this.offT + dt : 0;
    if (P.dashT > 0 || this.offT > 0.35 || (G.input.back && k > 0.5) || s > RIDE || P.mode !== 'swim' || !P.control) { this.letGo(true); return; }
    // her head goes where it goes, as long as she lets it; what she steers moves her a little in its lee
    P.aimYaw += wrapAngle(A.yaw - yawWas) * k + wrapAngle(A.yaw - P.aimYaw) * (1 - Math.exp(-(this.along ? 1.1 : 2.6) * dt)) * k; P.aimPitch = damp(P.aimPitch, A.pitch, this.along ? 1.1 : 2.6, dt);
    const t = this.game.time; this.slot(this.side, _p); _d.set(Math.cos(A.yaw), 0, -Math.sin(A.yaw)); _p.addScaledVector(_d, clamp(dev, -0.8, 0.8) * 1.1 + 0.12 * Math.sin(t * 1.3)); _p.y += clamp(P.aimPitch - A.pitch, -0.8, 0.8) * 1.2 + 0.1 * Math.sin(t * 0.9 + 1);
    _p.y = Math.min(_p.y, -0.9);
    _v.copy(_p).sub(P.pos).multiplyScalar(3.4); const most = 7 + 5 * k; if (_v.length() > most) _v.setLength(most); _v.add(A.vel);
    P.vel.lerp(_v, 1 - Math.exp(-dt * lerp(3, 16, k))); P.roll = lerp(P.roll, A.roll * 0.85, 0.12 * k); P.dashCD = Math.max(0, P.dashCD - dt);
    // the lens drops behind and below them both, and looks up at the light
    // (close behind her and a little to the outside, so that the wing is a roof over the picture and its tail goes by on the other side)
    const E = this.eye, cp = Math.cos(P.aimPitch), bk = smoothstep(0.25, 0.6, Math.abs(A.roll)), out = this.side; _d.set(Math.sin(P.aimYaw) * cp, Math.sin(P.aimPitch), Math.cos(P.aimYaw) * cp); _v.set(Math.cos(P.aimYaw), 0, -Math.sin(P.aimYaw));
    E.pos.copy(P.pos).addScaledVector(_d, -6.6 - 2.4 * bk).addScaledVector(_v, out * (2.8 + 0.8 * bk)); E.pos.y = clamp(E.pos.y - 1.7 - 0.6 * bk, seabedY(E.pos.x, E.pos.z) + 1.0, -1.2);
    E.look.copy(P.pos).addScaledVector(_d, 7).addScaledVector(_v, -out * 1.7); E.look.y += 2.0;
    if (!G.rig.override || G.rig.override === E) G.rig.override = E;
  }
  letGo(own = false) {
    if (!this.hang) return; this.hang = 0; this.nearT = 0; this.awayT = own ? 2.2 : 0; if (this.game.rig.override === this.eye) this.game.rig.override = null;
  }
}
