// What it looks and sounds like to find something on the beach. The first second of it is one function, moment(), so that it can be drawn by
// another hand some day: it lifts out of the sand, turns once in the light close to the lens, and then does what its kind does. After that:
//   a shell    flies onto her back (world/shells.js wears it) with a wooden clop
//   a tooth    the sand darkens: the shadow of a shark lies under her and swims along with her, over a low drum
//   sea glass  the light through it paints a patch of color over the sand, and a thread of that color runs behind her
// Every mesh is made in load(), behind the title. For two: each of these is there twice, one for either turtle.
// What is drawn on the ground is drawn with the ground, before the water (userData.decal, as with the shadow of a gull): so it is still there
// under the thin sheet of a wave.
import * as THREE from 'three';
import { U } from '../core/shared.js';
import { beachY, groundHeight } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { clamp, damp, lerp, smoothstep, TAU } from '../core/util.js';
import { HELD } from '../world/beachfinds.js';
import { TUNE } from '../tuning.js';
import { grownUp } from '../world/shells.js';

const LIFT = 'vec4 mv = modelViewMatrix * vec4(position, 1.0); mv.xyz *= 1.0 - min(0.1, 0.07 / max(0.4, -mv.z)); gl_Position = projectionMatrix * mv;'; // (a hand nearer to the lens than it lies: no ripple of the sand cuts a hole in it)
const ground = (x, z) => Math.max(beachY(x, z), groundHeight(x, z));
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _a = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const HOLD = [0.26, 0.3]; // (where the shells are held, too: world/shells.js)
const HUE = { glass_sea: 0x4fe0b4, glass_amber: 0xffa53a, glass_cobalt: 0x4a86ff, glass_rose: 0xff6f9e };
export const hueOf = (id) => HUE[id] || 0xfff0c8;

// a cloth of w by l, lying on the ground wherever it is put: at (x, z), turned by yaw, its long side along the way she looks
function cloth(scene, w, l, nx, nz, uniforms, frag, blending = THREE.NormalBlending) {
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending, uniforms, vertexShader: `varying vec2 vP; void main(){ vP = uv; ${LIFT} }`, fragmentShader: frag });
  mat.userData.decal = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l, nx, nz).rotateX(-Math.PI / 2), mat), base = m.geometry.attributes.position.array.slice();
  m.renderOrder = 4; m.frustumCulled = false; m.visible = true; m.scale.setScalar(1e-5); m.position.y = -40;
  m.lay = (x, z, yaw, k) => {
    const p = m.geometry.attributes.position, c = Math.cos(yaw), s = Math.sin(yaw), y0 = ground(x, z);
    for (let i = 0; i < p.count; i++) { const a = base[i * 3] * k, b = -base[i * 3 + 2] * k, X = a * c + b * s, Z = -a * s + b * c; p.setXYZ(i, X, ground(x + X, z + Z) - y0 + 0.03, Z); }
    p.needsUpdate = true; m.scale.setScalar(1); m.position.set(x, y0, z);
  };
  m.away = () => { if (m.scale.x > 1e-4) { m.scale.setScalar(1e-5); m.position.y = -40; } };
  scene.add(m); return m;
}

const SHARK = /* glsl */ `uniform float uA, uT; varying vec2 vP;
  float tri(vec2 p, vec2 a, vec2 b, vec2 c){ // (how far outside a triangle)
    vec2 e0 = b - a, e1 = c - b, e2 = a - c; float w = sign(e0.x * e1.y - e0.y * e1.x);
    float d0 = (e0.x * (p.y - a.y) - e0.y * (p.x - a.x)) * -w / length(e0), d1 = (e1.x * (p.y - b.y) - e1.y * (p.x - b.x)) * -w / length(e1), d2 = (e2.x * (p.y - c.y) - e2.y * (p.x - c.x)) * -w / length(e2);
    return max(d0, max(d1, d2)); }
  void main(){
    float s = (1.0 - vP.y) * 1.1 - 0.05, x = (vP.x - 0.5) * 0.72;
    x -= 0.035 * sin(s * 5.2 - uT) * (0.15 + s * s * 1.5);
    float ax = abs(x), k = clamp(s, 0.0, 1.0), w = 0.23 * pow(k, 0.55) * pow(max(1.0 - k / 0.96, 0.0), 0.62) + 0.008;
    float d = max(ax - w, max(-s, s - 0.95));
    d = min(d, tri(vec2(ax, s), vec2(0.05, 0.27), vec2(0.05, 0.44), vec2(0.31, 0.53)));
    d = min(d, tri(vec2(ax, s), vec2(0.03, 0.62), vec2(0.03, 0.70), vec2(0.12, 0.74)));
    d = min(d, tri(vec2(ax, s), vec2(0.0, 0.89), vec2(0.0, 0.955), x > 0.0 ? vec2(0.19, 1.04) : vec2(0.1, 1.01)));
    float a = 1.0 - smoothstep(-0.02, 0.025, d);
    gl_FragColor = vec4(0.004, 0.007, 0.018, a * uA); }`;
// light that has come through a piece of glass: a bright rim, and lines running together in the middle
const LIGHT = /* glsl */ `uniform float uA, uT; uniform vec3 uColor; varying vec2 vP;
  void main(){
    vec2 p = (vP - 0.5) * 2.0; float r = length(p), a = atan(p.y, p.x);
    float edge = 0.86 + 0.06 * sin(a * 3.0 + 0.7) + 0.05 * sin(a * 5.0 - uT * 0.6);
    float in_ = smoothstep(edge, edge - 0.34, r), rim = exp(-pow((r - edge + 0.2) * 7.0, 2.0));
    vec2 q = p * 3.2; float c = 0.0;
    for (int i = 0; i < 3; i++) { float t = uT * 0.7 + float(i) * 2.1; q += 0.55 * vec2(sin(q.y * 1.7 + t), cos(q.x * 1.6 - t)); c += 1.0 / (1.0 + 26.0 * abs(sin(q.x + q.y * 0.6))); }
    float v = in_ * (0.07 + 0.62 * c * c) + rim * 0.26;
    gl_FragColor = vec4(uColor * (0.8 + 0.7 * c), clamp(v, 0.0, 1.0) * uA); }`;

// a thread of color on the sand behind her
class Thread {
  constructor(scene) {
    this.N = 72; this.at = []; this.on = 0;
    const g = new THREE.BufferGeometry(), idx = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.N * 6), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(this.N * 4), 2).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < this.N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uColor: { value: new THREE.Color() }, uA: { value: 1 } }, vertexShader: `attribute vec2 aK; varying vec2 vK; void main(){ vK = aK; ${LIFT} }`,
      fragmentShader: 'uniform vec3 uColor; uniform float uA; varying vec2 vK; void main(){ float e = 1.0 - vK.y * vK.y; float core = exp(-vK.y * vK.y * 14.0); gl_FragColor = vec4(uColor * (0.8 + 1.1 * core), (0.35 * e + 0.6 * core) * vK.x * uA); }' });
    this.mat.userData.decal = true;
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; scene.add(this.mesh);
  }
  update(dt, P, on, wide) {
    const L = this.at, pos = this.mesh.geometry.attributes.position, k = this.mesh.geometry.attributes.aK;
    if (!on && !L.length) return;
    for (const p of L) p.t += dt; while (L.length && (L[L.length - 1].t > 1.5 || L.length > this.N)) L.pop();
    const h = L[0], x = P.pos.x - Math.sin(P.yaw) * P.size * 0.3, z = P.pos.z - Math.cos(P.yaw) * P.size * 0.3;
    if (h && Math.hypot(x - h.x, z - h.z) > 1.5) L.length = 0; // (put somewhere else: no line across the beach)
    if (on && (!L.length || Math.hypot(x - L[0].x, z - L[0].z) > 0.07)) L.unshift({ x, z, y: Math.max(ground(x, z), P.mode === 'swim' ? surfaceHeight(x, z, P.game.time) : -9) + 0.02, t: 0 });
    for (let i = 0; i < this.N; i++) {
      const p = L[Math.min(i, L.length - 1)], a = L[Math.max(0, Math.min(i, L.length - 1) - 1)], b = L[Math.min(L.length - 1, i + 1)];
      if (!p || i >= L.length) { const q = L[L.length - 1] || { x: 0, y: -40, z: 0 }; pos.setXYZ(i * 2, q.x, q.y, q.z); pos.setXYZ(i * 2 + 1, q.x, q.y, q.z); k.setXY(i * 2, 0, 0); k.setXY(i * 2 + 1, 0, 0); continue; }
      let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const f = 1 - p.t / 1.5, w = wide * (0.35 + 0.65 * f) * smoothstep(0, 3, i + 0.6);
      pos.setXYZ(i * 2, p.x - dz * w, p.y, p.z + dx * w); pos.setXYZ(i * 2 + 1, p.x + dz * w, p.y, p.z - dx * w); k.setXY(i * 2, f, -1); k.setXY(i * 2 + 1, f, 1);
    }
    pos.needsUpdate = k.needsUpdate = true;
  }
  clear() { for (const p of this.at) p.t = 9; }
}

export class FindShow {
  constructor(game) { this.game = game; this.held = null; this.queue = []; this.rest = 0; this.who = []; }

  load() {
    const S = this.game.scene;
    for (let i = 0; i < 2; i++) {
      const w = { shark: 0, sharkA: 0, swim: 0, yaw: 0, light: 9, glide: 0 };
      w.shadow = cloth(S, 0.72, 1.1, 10, 20, { uA: { value: 0 }, uT: { value: 0 } }, SHARK);
      w.patch = cloth(S, 1, 1, 12, 12, { uA: { value: 0 }, uT: { value: 0 }, uColor: { value: new THREE.Color() } }, LIGHT);
      w.thread = new Thread(S); this.who.push(w);
    }
    // the light it is held up in
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 }, uT: U.uTime, uColor: { value: new THREE.Color() } },
      vertexShader: 'varying vec2 vP; void main(){ vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uA, uT; uniform vec3 uColor; varying vec2 vP; void main(){ float r = length(vP), a = atan(vP.y, vP.x); float ray = 0.5 + 0.5 * sin(a * 9.0 + uT * 0.9) * sin(a * 5.0 - uT * 0.55); float v = exp(-r * r * 5.5) * 0.5 + exp(-r * 3.4) * ray * 0.5; gl_FragColor = vec4(uColor * v * smoothstep(1.0, 0.7, r) * uA, 0.0); }' }));
    this.halo.frustumCulled = false; this.halo.renderOrder = 8; this.halo.scale.setScalar(1e-5); S.add(this.halo);
  }

  // ---------------------------------------------------------------- the first second of a find
  // f: { kind: 'shell' | 'tooth' | 'glass', id, name, rare, pos, quat, len: how it lies there, unit: how much of itself is one length, put(matrix): draws it, end(): it is gone, then(): what it does now }
  // One thing is held up at a time, whoever has it in hand (the shells have a hand of their own: world/shells.js), and what it does has a moment
  // to itself before the next one is shown. Until then that one goes along over her back
  moment(f) {
    const S = this.game.seashells;
    if (this.busy || (S && S.showing)) {
      if (this.queue.some((q) => q.kind === f.kind)) { this.sound(f.kind, f.id, f.rare); f.end(); return; } // (a third of its kind says nothing new)
      this.queue.push({ ...f, pos: f.pos.clone(), quat: (f.quat || _q.identity()).clone(), w: 0 }); return;
    }
    this.held = { ...f, t: 0, from: f.pos.clone(), q: (f.quat || _q.identity()).clone() };
    this.sound(f.kind, f.id, f.rare);
    if (S && S.tell && f.name) S.tell(f.name, f.rare, 1.25);
    this.game.particles.glow.burst(f.pos, f.rare ? 26 : 14, 1.3, 0.8, 0.045, _c.set(f.kind === 'glass' ? hueOf(f.id) : 0xffe6b0), 0.8);
  }
  get busy() { return !!this.held || this.rest > 0; }
  wait(f, i, dt) {
    const P = this.game.player; f.w += dt; _p.copy(P.pos).y += P.size * (1.75 + 0.4 * i) + Math.sin(f.w * 4) * 0.01;
    f.pos.lerp(_p, 1 - Math.exp(-6 * dt)); f.quat.premultiply(_q.setFromAxisAngle(UP, dt * 2.2)); f.put(_m.compose(f.pos, f.quat, _s.setScalar(f.len)));
  }
  // (after the lens has moved)
  carry(dt) {
    const h = this.held, G = this.game; this.rest = Math.max(0, this.rest - dt); this.queue.forEach((f, i) => this.wait(f, i, dt));
    if (!h) { if (this.halo.scale.x > 1e-4) this.halo.scale.setScalar(1e-5); if (this.queue.length && !this.busy && !(G.seashells && G.seashells.showing)) this.moment(this.queue.shift()); return; }
    const cam = G.camera, P = G.player, F = TUNE.shore.finds; h.t += dt * (this.queue.length ? 1.5 : 1);
    const tan = Math.tan((cam.fov * Math.PI) / 360), D = clamp(cam.position.distanceTo(P.pos) * 0.5, 0.35, 3), big = 2 * tan * D * (P.mode === 'land' ? grownUp(P) : 1);
    _a.set(HOLD[0] * tan * cam.aspect * D, HOLD[1] * tan * D, -D).applyQuaternion(cam.quaternion).add(cam.position);
    const up = F.lift, end = up + (h.rare ? F.stay * 1.5 : F.stay), off = 0.3, u = smoothstep(0, up, h.t), v = clamp((h.t - end) / off, 0, 1), size = big * (h.rare ? 0.3 : 0.24);
    _p.lerpVectors(h.from, _a, u); _p.y += Math.sin(u * Math.PI) * 0.06 * D;
    if (v > 0) { _s.copy(P.pos).setY(P.pos.y + P.size * 0.1); _p.lerp(_s, v * v); _p.y += Math.sin(v * Math.PI) * 0.05 * D; } // (and back down to her)
    const w = clamp(h.t / (end + 0.1), 0, 1), turn = (1 - (1 - w) ** 1.7) * TAU;
    _q.copy(cam.quaternion).multiply(_q2.setFromEuler(_e.set(h.kind === 'tooth' ? 1.15 : 0.9, 0, 0.12))).multiply(_q2.setFromAxisAngle(UP, turn)); _q2.copy(h.q).slerp(_q, u);
    h.put(_m.compose(_p, _q2, _s.setScalar(lerp(h.len, size * (h.unit || 1), u) * (1 - 0.72 * v))));
    this.halo.position.copy(_p).addScaledVector(cam.getWorldDirection(_s), size * 0.7); this.halo.quaternion.copy(cam.quaternion); this.halo.rotateZ(h.t * 0.25);
    this.halo.scale.setScalar(Math.max(1e-5, size * 4.2 * u * (1 - v))); const M = this.halo.material.uniforms; M.uA.value = u * (1 - v) * lerp(0.55, 0.9, U.uDay.value); M.uColor.value.set(h.kind === 'glass' ? hueOf(h.id) : h.kind === 'tooth' ? 0x9fc4ff : 0xffe2a0);
    HELD.value.set(_p.x, _p.y, _p.z, u * (1 - v) * lerp(1, 0.25, U.uDay.value)); // (a light of its own, for as long as it is held up)
    if (h.t >= end + off) { HELD.value.w = 0; h.end(); this.held = null; this.rest = F.gap; if (h.then) h.then(); }
  }

  // ---------------------------------------------------------------- what it does afterwards. who: 0 her own turtle, 1 her partner's
  shark(who, sec) { const w = this.who[who]; if (!w) return; w.shark = sec; const P = this.turtle(who); if (P) w.yaw = P.yaw; this.drum(who ? 0.45 : 1); }
  glide(who, sec, id) { const w = this.who[who]; if (!w) return; w.glide = sec; w.hue = hueOf(id); w.light = 0; const P = this.turtle(who); if (P) { w.lx = P.pos.x + Math.sin(P.yaw) * P.size * 1.6; w.lz = P.pos.z + Math.cos(P.yaw) * P.size * 1.6; w.lyaw = P.yaw; } }
  turtle(who) { return who ? this.game.players.find((q) => q.remote) : this.game.player; }
  stop() { for (const w of this.who) { w.shark = w.glide = w.sharkA = 0; w.light = 9; w.shadow.away(); w.patch.away(); w.thread.clear(); } this.rest = 0; for (const f of this.queue) f.end(); this.queue.length = 0; if (this.held) { HELD.value.w = 0; this.held.end(); this.held = null; } if (this.halo) this.halo.scale.setScalar(1e-5); }

  late(dt) {
    this.carry(dt);
    const day = U.uDay.value, F = TUNE.shore.finds;
    for (let i = 0; i < this.who.length; i++) {
      const w = this.who[i], P = this.turtle(i); if (!P || !P.visible) { w.shadow.away(); w.patch.away(); continue; }
      // the shadow of a shark: it lies under her, comes round a little later than she does, and its tail goes to and fro as she gets along
      w.shark = Math.max(0, w.shark - dt); w.sharkA = damp(w.sharkA, w.shark > 0 ? 1 : 0, w.shark > 0 ? 3.2 : 2.2, dt);
      if (w.sharkA > 0.01) {
        const sp = Math.hypot(P.vel.x, P.vel.z), L = P.size * F.sharkLong, blink = w.shark < 2.2 && w.shark > 0 ? 0.72 + 0.28 * Math.cos(w.shark * 9) : 1; // (near its end it flickers)
        w.swim += dt * (2 + sp * 1.6); let d = P.yaw - w.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); w.yaw += d * (1 - Math.exp(-3.4 * dt));
        w.shadow.lay(P.pos.x, P.pos.z, w.yaw, L * (0.55 + 0.45 * w.sharkA)); const M = w.shadow.material.uniforms; M.uT.value = w.swim; M.uA.value = w.sharkA * blink * lerp(0.7, 0.56, day);
      } else w.shadow.away();
      // the light through a piece of glass, thrown on the sand before her
      w.light += dt;
      if (w.light < 3.2) { const k = smoothstep(0, 0.5, w.light), M = w.patch.material.uniforms; w.patch.lay(w.lx, w.lz, w.lyaw, P.size * lerp(1.2, 5.2, k)); M.uT.value = w.light + 3; M.uA.value = k * (1 - smoothstep(1.6, 3.2, w.light)) * 0.8; M.uColor.value.set(w.hue).multiplyScalar(lerp(0.32, 1.05, day)); } else w.patch.away();
      w.glide = Math.max(0, w.glide - dt);
      if (w.hue) { w.thread.mat.uniforms.uColor.value.set(w.hue).multiplyScalar(lerp(0.34, 1.1, day)); w.thread.update(dt, P, w.glide > 0 && Math.hypot(P.vel.x, P.vel.z) > 0.25, P.size * 0.17); }
    }
  }

  // ---------------------------------------------------------------- what one hears
  sound(kind, id, rare) {
    const A = this.game.audio; if (!A || !A.ready) return; const t = A.now;
    if (kind === 'glass') { // a note of its own, as if somebody ran a wet finger round a rim
      const f = { glass_sea: 1174.7, glass_amber: 880, glass_cobalt: 987.8, glass_rose: 1480 }[id] || 1174.7;
      A.tone(t, 'sine', f, f, 1.7, 0.1); A.tone(t + 0.004, 'sine', f * 2.76, f * 2.758, 0.8, 0.035); A.tone(t + 0.008, 'sine', f * 5.4, f * 5.39, 0.35, 0.018); A.pluck(t + 0.16, f * 1.5, 0.07); if (rare) A.pluck(t + 0.32, f * 2, 0.06);
    } else if (kind === 'tooth') { A.noiseHit(t, 0.06, 'bandpass', 3600, 2200, 0.07, 2); A.tone(t, 'triangle', 392, 390, 0.3, 0.08); [57, 60, 64].concat(rare ? [69, 72] : []).forEach((n, i) => A.pluck(t + 0.08 + i * 0.09, 440 * 2 ** ((n - 69) / 12), 0.09)); }
  }
  // two low notes that come closer together
  drum(v = 1) {
    const A = this.game.audio; if (!A || !A.ready) return; const t = A.now;
    A.tone(t, 'sine', 60, 34, 1.1, 0.5 * v); A.noiseHit(t, 0.5, 'lowpass', 260, 60, 0.35 * v);
    [0.1, 0.52, 0.9, 1.2, 1.44, 1.62].forEach((d, i) => { const f = i % 2 ? 116.5 : 110; A.tone(t + d, 'triangle', f, f * 0.99, 0.2, 0.2 * v); A.tone(t + d, 'sine', f / 2, f / 2, 0.24, 0.34 * v); });
  }
  clop(v = 1) { const A = this.game.audio; if (!A || !A.ready) return; const t = A.now; A.tone(t, 'triangle', 640, 380, 0.09, 0.4 * v); A.tone(t + 0.012, 'sine', 300, 190, 0.12, 0.3 * v); A.noiseHit(t, 0.03, 'bandpass', 1900, 1200, 0.22 * v, 1.4); A.tone(t + 0.11, 'triangle', 520, 330, 0.06, 0.13 * v); }
  // the sea has set something down: small bells, from as far as it is
  chime(v) { const A = this.game.audio; if (!A || !A.ready || v < 0.02) return; [81, 85, 88].forEach((n, i) => A.pluck(A.now + i * 0.11, 440 * 2 ** ((n - 69) / 12), 0.1 * v)); }
}
