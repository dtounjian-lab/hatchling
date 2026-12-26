// The white whale: a Rice's whale with no color in her. There are perhaps fifty of her kind left, all of them in this Gulf, and nobody has
// ever seen a white one. Her call comes first, from her side, low and far off. Then she goes by, once, slowly, at the edge of what can be
// seen, turns a little to look, and is gone. She is never nearer than twenty five: whoever swims at her sees her draw off into the blue.
//
// Her line is said by the window that leads, when it is time (rec.r, x, z, a: where they were then and where they looked); the rest is
// the clock. Only how far she draws off is worked out in each window for itself, from where the two turtles are.
import * as THREE from 'three';
import { swimSolo, seabedY, beatHz, M as METER } from '../creatures/sealife.js';
import { clamp, damp, lerp, mulberry32, smoothstep, wrapAngle, TAU } from '../core/util.js';

const NEAR = 34.5, FROM = 82, PACE = 2.9, LOOK = 1.7; // how far off she passes, how far off she comes into being, her pace, and her pace while she looks
const NEVER = 25.2, SHY = 31.5; // nobody comes nearer; from here on she draws away
const CALLS = [0.4, 4.6, 8.4], COMES = 10.5;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

export class Whale {
  constructor(M) {
    this.M = M; const G = (this.game = M.game), s = swimSolo(G.fish.kit, 'rices_whale'), mat = s.mat, was = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    // the same skin with the color gone out of it: ivory, a little rose where it is thin, the old marks still to be guessed at
    mat.onBeforeCompile = (sh, r) => {
      was(sh, r); const at = 'if (vMark > 0.75) totalEmissiveRadiance += uEye;', d = '#include <roughnessmap_fragment>';
      sh.fragmentShader = sh.fragmentShader.replace(d, `{
        float g = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)), cl = fbm2(vec2(vObj.z * 1.3, atan(vObj.x, vObj.y) * 1.6)), fine = fbm2(vec2(vObj.z * 9.0, atan(vObj.x, vObj.y) * 7.0));
        vec3 w = mix(vec3(0.66, 0.685, 0.69), vec3(0.86, 0.85, 0.82), clamp(g * 2.2 + 0.55 * cl, 0.0, 1.0)); w = mix(w, vec3(0.80, 0.70, 0.66), 0.22 * smoothstep(0.55, 0.8, cl)); w *= 0.90 + 0.18 * fine;
        if (vMark < 0.75) diffuseColor.rgb = w; }\n${d}`).replace(at, `${at}\n totalEmissiveRadiance += diffuseColor.rgb * uSunColor * exp(-vec3(0.09, 0.035, 0.03) * max(0.0, -vWPos.y)) * (0.36 + 0.26 * normalize(vWNrm).y) * smoothstep(12.0, 34.0, distance(vWPos, cameraPosition)) * step(vMark, 0.75);`);
    };
    mat.customProgramCacheKey = () => `${key}_white`;
    this.mesh = s.mesh; this.sp = s.sp; this.swim = s.swim; this.mat = mat; s.look.set(0.6, 1, 0, 0); mat.userData.uniforms.uShine.value.y *= 0.26; // (the net of light from the waves only as a breath on her: she is to be white)
    s.mesh.scale.setScalar(METER * 1.08); s.mesh.rotation.order = 'YXZ'; s.mesh.visible = false; s.mesh.frustumCulled = false; s.mesh.name = 'white-whale'; G.scene.add(s.mesh);
    this.pos = new THREE.Vector3(); this.push = new THREE.Vector3(); this.pv = new THREE.Vector3(); this.last = new THREE.Vector3();
  }
  // there has to be water enough for her, all the way
  place(R) { const P = this.game.player; return this.room(P.pos.x, P.pos.z, R.a) !== null; }
  // the direction (near a) in which her line has twelve of depth under it, or null
  room(x, z, a) {
    for (let i = 0; i < 13; i++) {
      const b = a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.085; let ok = true;
      for (let u = -48; u <= 48 && ok; u += 12) { const px = x + Math.sin(b) * NEAR + Math.cos(b) * u, pz = z + Math.cos(b) * NEAR - Math.sin(b) * u; if (seabedY(px, pz) > -11.5 || Math.abs(px) > 200 || pz > -90 || Math.hypot(px + 14, pz + 584) < 60) ok = false; }
      if (ok) return b;
    }
    return null;
  }
  get long() { return (2 * Math.sqrt(FROM * FROM - NEAR * NEAR)) / PACE + 9; }
  over(T, R) { return R.r ? T > R.r / 1000 + this.long + 14 || (this.gone > 2.5 && this.far > 84) : T > 75; }
  start(R, T) {
    this.said = CALLS.filter((c) => c < T - 0.5).length; this.gone = 0; this.push.set(0, 0, 0); this.pv.set(0, 0, 0); this.yaw = null; this.k = 0; this.ph = 0; this.roll = 0; this.pitch = 0; this.bend = 0; this.v = PACE; this.key = 0; this.near = 1e9; this.far = 0; this.seenT = 0; this.xWas = 0;
    const r = mulberry32(R.s); this.dir = r() < 0.5 ? 1 : -1; this.lift = r(); this.off = (r() - 0.5) * 0.3;
  }
  stop() { this.mesh.visible = false; }

  // how far along her line she is, s seconds after she set out: slower in the middle, where she looks
  along(s) { const half = Math.sqrt(FROM * FROM - NEAR * NEAR), t1 = (half - 9) / PACE, t2 = t1 + 18 / LOOK; return s < t1 ? -half + s * PACE : s < t2 ? -9 + (s - t1) * LOOK : 9 + (s - t2) * PACE; }

  update(dt, T, R) {
    const G = this.game, P = G.player, o = G.coop && G.coop.partner;
    // she calls, and is not to be seen
    while (this.said < CALLS.length && T > CALLS[this.said]) { this.call(R, this.said); this.said++; }
    if (!R.r) { if (this.M.leads && T > COMES - 1) this.setOut(T, R); if (!R.r) return; }
    if (this.key !== R.r) { this.key = R.r; this.yaw = null; }
    const s = T - R.r / 1000; if (s < 0) return;
    const b = R.a, d = this.dir, u = this.along(s) * d, bow = 0.0022 * u * u; // (her line bends a little round them)
    _a.set(R.x + Math.sin(b) * (NEAR + bow * 0.4) + Math.cos(b) * u, 0, R.z + Math.cos(b) * (NEAR + bow * 0.4) - Math.sin(b) * u).add(this.push);
    const bed = Math.max(seabedY(_a.x, _a.z), seabedY(_a.x + 8, _a.z), seabedY(_a.x - 8, _a.z)); _a.y = clamp((R.y || -8) + 1.2 * Math.sin(s * 0.1 + 2) + 2.2, bed + 4.6, -4.6);
    if (this.yaw === null) { this.pos.copy(_a); this.yaw = Math.atan2(Math.cos(b) * d, -Math.sin(b) * d); this.last.copy(_a); }
    // whoever comes at her: she draws off, as fast as she is come at, and after a while of it she has had enough
    let near = 1e9; this.pv.multiplyScalar(Math.exp(-dt * 0.9));
    for (const q of [P, o && o.visible && G.today.partnerIn ? o : null]) {
      if (!q) continue; _b.copy(this.pos).sub(q.pos); const h = Math.hypot(_b.x, _b.z), far = _b.length(); near = Math.min(near, far); if (far > SHY || h < 0.1) continue;
      _b.y = 0; _b.divideScalar(h); const at = Math.max(0, q.vel.x * _b.x + q.vel.z * _b.z), want = lerp(1.2, Math.max(at, 3) + 2.5, smoothstep(SHY, NEVER + 1.5, far)), has = this.pv.dot(_b); if (has < want) this.pv.addScaledVector(_b, (want - has) * Math.min(1, dt * 3.2));
    }
    if (this.pv.lengthSq() > 9) this.gone += dt * 0.8; if (this.gone > 2.5) { _b.copy(this.pos).sub(P.pos).setY(0).normalize(); this.pv.addScaledVector(_b, dt * 7); if (this.pv.length() > 15) this.pv.setLength(15); }
    this.push.addScaledVector(this.pv, dt); _a.addScaledVector(this.pv, dt);
    for (const q of [P, o && o.visible && G.today.partnerIn ? o : null]) if (q) { _b.copy(_a).sub(q.pos); const f = _b.length(); if (f < NEVER) { _b.y = 0; const l = Math.max(_b.length(), 0.1), need = Math.sqrt(Math.max(1, NEVER * NEVER - (_a.y - q.pos.y) ** 2)); _b.multiplyScalar(need / l - 1); _a.add(_b); this.push.add(_b); } }
    // her nose follows her way, her body bends into the turn, and in the middle of it she looks
    _c.copy(_a).sub(this.last).divideScalar(Math.max(dt, 1e-3)); this.last.copy(_a); this.pos.copy(_a); const v = Math.hypot(_c.x, _c.z), want = v > 0.4 ? Math.atan2(_c.x, _c.z) : this.yaw, turn = clamp(wrapAngle(want - this.yaw) * 1.3, -0.5, 0.5); this.yaw += turn * dt; this.v = damp(this.v, v, 1.4, dt);
    const looks = smoothstep(-15, -5, u * d) * smoothstep(17, 8, u * d) * (this.pv.lengthSq() < 4 ? 1 : 0.3), toward = Math.sign(Math.sin(wrapAngle(Math.atan2(P.pos.x - _a.x, P.pos.z - _a.z) - this.yaw))) || 1;
    this.roll = damp(this.roll, clamp(-turn * 0.7, -0.35, 0.35) - toward * 0.42 * looks, 0.7, dt); this.bend = damp(this.bend, clamp(turn * 1.1, -0.4, 0.4) + toward * 0.34 * looks, 0.8, dt); this.pitch = damp(this.pitch, clamp(_c.y / Math.max(1, v), -0.25, 0.25), 0.8, dt);
    this.ph += dt * TAU * beatHz(this.sp, this.v, 1.08); this.swim.set(this.ph, lerp(1, 0.45, looks), this.bend, 0.05 * Math.sin(s * 0.3));
    const m = this.mesh; m.position.copy(_a); m.rotation.set(-this.pitch, this.yaw, this.roll); m.visible = _a.distanceToSquared(G.camera.position) < 105 * 105;
    // the best second: she looks, and is looked at
    this.near = Math.min(this.near, near); this.far = near; _b.copy(_a).project(G.camera); const inside = G.camera.position.y < -0.5 && _b.z < 1 && Math.abs(_b.x) < 0.7 && Math.abs(_b.y) < 0.8 && near < 58; this.seenT += inside ? dt : 0;
    // (or she was near and in plain sight, and is about to slide out of the picture: that was it, then)
    const x = Math.abs(_b.x), last = near < 40 && this.seenT > 1.2 && x > 0.54 && x > this.xWas; this.xWas = x;
    if (!this.M.told && inside && (last || looks > 0.75 && this.seenT > 1.5 || (this.seenT > 5 && (this.gone > 1.2 || u * d > 12)))) this.M.met('whale');
  }
  // from here on her way is fixed: it leads past where they are now
  setOut(T, R) {
    const P = this.game.player, v = Math.hypot(P.vel.x, P.vel.z), a = this.room(P.pos.x + P.vel.x * 6, P.pos.z + P.vel.z * 6, (v > 2 ? Math.atan2(P.vel.x, P.vel.z) : P.aimYaw) + this.off); if (a === null) return;
    // (she sets out at the edge, and it takes her a while: they will have gone on by then)
    this.M.tell({ r: Math.round(T * 1000 + 900), x: +(P.pos.x + P.vel.x * 6).toFixed(1), z: +(P.pos.z + P.vel.z * 6).toFixed(1), y: +clamp(P.pos.y, -24, -6).toFixed(1), a: +wrapAngle(a).toFixed(3) });
  }

  // far away and very low: a long note that falls, and an answer to it from the deep. It comes from her side
  call(R, i) {
    const A = this.game.audio; if (!A.ready) return; const x = A.ctx, t = A.now, P = this.game.player, side = clamp(-Math.sin(wrapAngle(R.a + this.off + (-this.dir * 0.6) - P.aimYaw)), -1, 1);
    const g = x.createGain(), f = x.createBiquadFilter(), p = x.createStereoPanner ? x.createStereoPanner() : null; f.type = 'lowpass'; f.frequency.value = 300; if (p) p.pan.value = side * 0.8;
    g.connect(f); let end = f; if (p) { f.connect(p); end = p; } end.connect(A.revSend); end.connect(A.sfxBus);
    const long = 3.4, v = 0.095 + 0.03 * i; g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.9); g.gain.setValueAtTime(v, t + 1.8); g.gain.linearRampToValueAtTime(0, t + long);
    for (const [h, k] of [[1, 1], [2, 0.5], [3, 0.2]]) { const q = x.createOscillator(), w = x.createGain(); q.type = 'sine'; w.gain.value = k; q.frequency.setValueAtTime((i === 1 ? 92 : 104) * h, t); q.frequency.linearRampToValueAtTime((i === 1 ? 104 : 118) * h, t + 0.8); q.frequency.exponentialRampToValueAtTime((i === 2 ? 58 : 70) * h, t + long); q.connect(w).connect(g); q.start(t); q.stop(t + long + 0.1); }
  }
}
