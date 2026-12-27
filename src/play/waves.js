// The waves, for whoever swims among them: each one is a choice. Over it: only swim. Under it: C just before the crest, and she shoots out
// behind it. Sideways to a big one: tumbled. And with her nose to the beach and W held she is on it, and rides it home over the sand.
// The sea is one formula of the shared clock, so two windows see the same crest and can ride it side by side. How the water carries her
// otherwise is in player/shore.js; the numbers are in tune/shore.js. Belongs to the part play/beachcomb.js
import * as THREE from 'three';
import { WAVE, surfaceHeight, surfPhase, surfWave, surfEnvelope } from '../world/water.js';
import { isBig } from '../world/shoreline.js';
import { rand, clamp, damp, lerp, smoothstep } from '../core/util.js';
import { TUNE } from '../tuning.js';
import { U } from '../core/shared.js';

const HERE = [1, 2, 3];
const FAR = -62, INNER = -7; // where there are waves to play with
const AROUND = 56; // (steps of the ring)
const UPRIGHT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
const ROW = ['Under the wave', 'Two in a row', 'Three in a row', 'Four in a row', 'Five in a row'];

export class Waves {
  constructor(game) {
    this.game = game;
    this.n = null; this.row = 0; this.pressed = null; this.wasDive = false; this.tumbledAt = -99; this.seen = 0; this.slip = 0; this.hissed = null; this.other = null; this.askT = 0;
  }
  // (behind the title: one thin circle of light, that lies on the water round her)
  load() {
    const g = new THREE.BufferGeometry(), k = [], idx = [];
    for (let i = 0; i <= AROUND; i++) for (let j = 0; j < 2; j++) { k.push(j * 2 - 1); if (i < AROUND && !j) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((AROUND + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(k), 1)); g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: { uWaterSide: U.uWaterSide, uA: { value: 0 }, uColor: { value: new THREE.Color(0xdff6ff) } },
      vertexShader: 'attribute float aK; varying float vK; void main(){ vK = aK; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uA, uWaterSide; uniform vec3 uColor; varying float vK; void main(){ if (uWaterSide < -0.5) discard; float e = vK * vK, c = exp(-e * 22.0) * 0.8 + pow(1.0 - e, 2.0) * 0.28; gl_FragColor = vec4(uColor, c * uA); }' });
    this.ring = new THREE.Mesh(g, this.mat); this.ring.frustumCulled = false; this.ring.position.set(0, -50, 0); this.ring.scale.setScalar(1e-5); this.ring.renderOrder = 7;
    // (drawn once, over the water: cut in two by it, and one half bent, it was no hoop any more. core/scenepass.js)
    this.ring.userData.layerDone = true; this.ring.userData.shadowDone = true; this.ring.layers.set(2); this.game.scene.add(this.ring);
  }
  // (its radius and how wide it is. One whole hoop, lying as the sea lies under her: bent over every rise of the water it came apart)
  // (through her own eyes a ring lying round her is only two faint lines at the edges: there it stands before her instead, see late)
  lay(x, z, r, w, t, dt) {
    this.face = this.game.rig.view === 'first'; if (this.face) { r = r * 0.55; w *= 0.4; }
    const p = this.ring.geometry.attributes.position, d = 1.1, h = (dx, dz) => surfaceHeight(x + dx, z + dz, t), y0 = (h(0, 0) * 2 + h(0, 0.4) + h(0, -0.4) + h(0.4, 0) + h(-0.4, 0)) / 6;
    this.slope = this.face ? 0 : damp(this.slope || 0, clamp((h(0, d) - h(0, -d)) / (2 * d), -0.3, 0.3), 9, dt);
    for (let i = 0; i <= AROUND; i++) { const a = (i / AROUND) * Math.PI * 2, X = Math.sin(a), Z = Math.cos(a); p.setXYZ(i * 2, X * (r - w), this.slope * Z * r + 0.03, Z * (r - w)); p.setXYZ(i * 2 + 1, X * (r + w), this.slope * Z * r + 0.03, Z * (r + w)); }
    p.needsUpdate = true; this.ring.position.set(x, y0, z); this.ring.quaternion.identity(); this.ring.scale.setScalar(1); this.late();
  }
  // (after the lens has moved)
  late() { if (!this.face || !this.ring || this.ring.scale.x < 0.5) return; const cam = this.game.camera; this.ring.quaternion.copy(cam.quaternion).multiply(UPRIGHT); this.ring.position.set(0, 0, -1.4).applyQuaternion(cam.quaternion).add(cam.position); }
  reset() { this.n = null; this.row = 0; this.pressed = null; this.slip = 0; this.off(false); this.hide(); }
  hide() { if (!this.ring) return; this.mat.uniforms.uA.value = 0; this.ring.scale.setScalar(1e-5); }

  update(dt) {
    const G = this.game, P = G.player, S = P.shore, C = G.chapter;
    const on = !!S && S.on && HERE.includes(G.chapterIndex) && P.size < 1 && P.control && P.alive && !P.grabbed && !P.entangled && !(C && C.revealing) && !(G.play && G.play.on);
    const { x, z } = P.pos, t = G.time, ride = S && S.wave;
    if (!on || (P.mode !== 'swim' && !ride) || z < FAR || z > INNER + 6) { if (ride) this.off(true); if (S) S.pull = 0; this.n = null; this.pressed = null; this.hide(); this.wasDive = !!(S && S.dive); return; }
    const T = TUNE.shore, env = surfEnvelope(z), u = surfPhase(x, z, t), n = surfWave(x, z, t).n, I = G.input;
    // (how fast she goes to meet it: seconds until the crest is over her)
    const vz = dt > 0 && this.z !== undefined ? clamp((z - this.z) / dt, -8, 8) : 0; this.z = z; this.vz = damp(this.vz || 0, vz, 8, dt);
    const into = u * WAVE.L / Math.max(2, WAVE.c - this.vz), sea = -Math.cos(P.yaw), sunk = (S.level.y - P.pos.y) / P.size;
    if (S.dive && !this.wasDive) { this.pressed = { n, into, t, late: !!this.over && this.over.n !== n && t - this.over.t < 0.8 }; if (into >= T.duck.to && into <= T.duck.from && sea > 0.3 && env > 0.22 && !ride) S.duckT = into + T.duck.after; if (this.pressed.late && sea > 0.3 && !G.stats.under) { this.tried = true; G.ui.toast('A moment too late', 'meh'); } }
    this.wasDive = !!S.dive;
    if (S.duckT > 0 && sunk < T.duck.deep + 0.35) P.ext.y -= T.duck.pull; // (a tap late in the ring is deep enough in time as well)

    // ---- a crest has gone over her
    if (this.n !== null && n !== this.n && Math.abs(n - this.n) === 1 && env > 0.22 && !ride && this.vz < WAVE.c) this.passed(this.n, env, sea, sunk, t);
    this.n = n;
    if (this.slip > 0) { const k = Math.min(dt, this.slip); this.slip -= k; const v = T.duck.push / T.duck.time; P.ext.x += Math.sin(P.yaw) * v; P.ext.z += Math.cos(P.yaw) * v; if (Math.random() < dt * 40) G.particles.bubbles.spawn(x + rand(-0.15, 0.15), P.pos.y + rand(-0.1, 0.1), z + 0.2, rand(-0.3, 0.3), rand(0.2, 0.6), rand(0.4, 1.4), rand(0.4, 0.9), rand(0.015, 0.035)); }

    // ---- the next one: it hisses, and the first few times a ring under her closes as it comes
    const out = sea > 0.3 && env > 0.22 && z < INNER && !ride, life = G.stats.waves || 0;
    if (out && into < 1.2 && into > 0.3 && this.hissed !== n) { this.hissed = n; this.hiss(isBig(n) ? 1 : 0.65); }
    const learn = life < T.duck.rings || (this.tried && !G.stats.under && life < T.duck.more), hit = this.pressed && this.pressed.n === n && S.duckT > 0; // (it has done its work once she is on her way down)
    const show = out && learn && !hit && into < T.duck.from + 0.25 && into > 0.02 ? smoothstep(T.duck.from + 0.25, T.duck.from, into) * smoothstep(0.75, 0.4, sunk) : 0;
    if (this.ring && (show > 0 || this.mat.uniforms.uA.value > 0.004)) {
      const A = this.mat.uniforms.uA, k = clamp(into / T.duck.from, 0, 1), good = into < T.duck.from && into > T.duck.to;
      A.value = damp(A.value, show * (good ? 0.85 : 0.35) * lerp(0.6, 1, U.uDay.value), 14, dt); this.lay(x, z, P.size * lerp(0.8, 3.2, k), P.size * lerp(0.09, 0.15, k), t, dt);
      if (show > 0.2 && !this.told) { this.told = true; G.ui.toast('Tap C as the ring closes, and slip under the wave', 'good'); }
    }

    // ---- on a wave
    if (ride) { S.pull = 0; this.riding(dt, S, P, I, env); return; }
    // (it takes her if she swims for the beach as it comes: no more than that)
    const R = T.ride, along = Math.cos(P.yaw);
    const home = along > R.aim && (P.pushing || I.forward) && !S.dive && sunk < 1.6 && env > 0.3 && z < INNER - 3;
    if (home && u < R.catch) this.on(S, P, n);
    // (the water before a wave runs toward it: it holds her a moment, hisses up behind her, and then it has her)
    S.pull = home && u < R.far && !S.wave ? R.draw : 0;
    if (home && u < R.far * 0.8 && this.hissed !== n) { this.hissed = n; this.hiss(isBig(n) ? 1 : 0.8); }
  }

  passed(n, env, sea, sunk, t) {
    const G = this.game, P = G.player, D = TUNE.shore.duck, p = this.pressed, st = G.stats;
    if (sea > 0.3) st.waves = (st.waves || 0) + 1;
    const deep = sunk > D.deep, timed = p && p.n === n && p.into >= D.to && p.into <= D.from; this.over = { n, t };
    // (she tried, and it was not the moment: until it has worked once she hears which way it was wrong)
    if (p && !timed && sea > 0.3 && !st.under && t - p.t < 2.6) { this.tried = true; if (p.n === n) G.ui.toast(p.into > D.from ? 'A moment too soon' : 'A moment too late', 'meh'); }
    if (deep && timed && sea > 0.3) {
      this.row++; this.slip = D.time; P.kickT = 0; P.breath = Math.min(1, P.breath + 0.1);
      st.under = Math.max(st.under || 0, this.row);
      const A = G.audio; A.note(Math.min(4, this.row), 0.26); if (this.row > 1) G.later(0.12, () => A.note(Math.min(4, this.row + 1), 0.22));
      if (A.ready) A.noiseHit(A.now, 0.9, 'lowpass', 1400, 160, 0.3 * env);
      G.ui.toast(ROW[Math.min(this.row, ROW.length) - 1] + (this.row > ROW.length ? ` · ${this.row}` : ''), 'good');
      G.particles.bubbles.burst(P.pos, 22, 1.4, 0.9, 0.03);
      if (this.row === 3) this.cheer();
      return;
    }
    // (held down long before it came, or gone deep: nothing won and nothing lost)
    if (deep) return;
    this.row = 0;
    // over it: water runs off, a breath of a sound. Sideways to a big one she goes head over heels
    if (isBig(n) && env > 0.45 && Math.abs(sea) < 0.62 && G.input.forward && t - this.tumbledAt > 8) this.tumble();
    else if (sea > 0.3 && env > 0.3) { G.audio.splash(0.14 + 0.16 * env); G.particles.splash.burst(P.pos, Math.round(10 * env), 1.1, 0.6, 0.03, null, 0.9); }
  }

  tumble() {
    const G = this.game, P = G.player, S = P.shore; this.tumbledAt = G.time;
    S.tumble(Math.sin(P.yaw) > 0 ? 1 : -1);
    G.audio.splash(0.5); G.rig.shake(0.015); G.particles.bubbles.burst(P.pos, 40, 1.8, 1.1, 0.035); G.particles.splash.burst(P.pos, 24, 1.8, 0.8, 0.04, null, 1.4);
    G.ui.toast('Tumbled', 'meh');
  }

  // three waves in a row: whoever swims with her is glad of it
  cheer() {
    const G = this.game, A = G.audio;
    G.later(0.35, () => A.chirp()); G.later(0.6, () => A.chirp());
    for (const a of G.crowd.agents) if (a.active && a.state === 'swim' && a.pos.distanceToSquared(G.player.pos) < 400) { a.data.v = Math.max(a.data.v || 0, 4.4); a.phase += Math.random(); }
  }

  hiss(v) { const A = this.game.audio; if (!A || !A.ready) return; const t = A.now; A.noiseHit(t, 1.25, 'highpass', 2600, 5200, 0.05 * v, 0.6); A.noiseHit(t + 0.35, 1.1, 'bandpass', 500, 900, 0.09 * v, 0.7); }

  // ---------------------------------------------------------------- riding one in
  on(S, P, n) {
    const G = this.game; S.wave = { n, z0: P.pos.z, x0: P.pos.x, t: 0, side: 0, foam: 0 };
    this.row = 0; G.audio.swell(); G.audio.splash(0.35); G.particles.splash.burst(P.pos, 18, 1.5, 0.7, 0.035, null, 1.3);
    if (!G.stats.ride && !this.toldRide) { this.toldRide = true; G.ui.toast('She is on it! A and D steer her along the wave', 'good'); }
    this.comb.say('ride', { n, x: +P.pos.x.toFixed(1) });
  }
  riding(dt, S, P, I, env) {
    const G = this.game, W = S.wave, X = G.particles; W.t += dt;
    if (I.back || S.dive || Math.cos(P.yaw) < 0.25) { this.off(true); return; }
    // spray at both shoulders and a wake behind, a rushing in the ears
    W.foam += dt * 46 * env;
    while (W.foam > 1) { W.foam--; const s = Math.random() < 0.5 ? -1 : 1, c = Math.cos(P.yaw), q = Math.sin(P.yaw), k = P.size * rand(0.35, 0.7) * s; X.splash.spawn(P.pos.x + c * k, P.pos.y + rand(0, 0.05), P.pos.z - q * k + rand(-0.1, 0.2), c * s * rand(0.3, 1.5) + q * 2, rand(0.7, 1.9), rand(2.4, 4.6), rand(0.3, 0.6), rand(0.015, 0.045)); }
    if ((W.rush = (W.rush ?? 0) - dt) <= 0 && G.audio.ready) { W.rush = 0.24; G.audio.noiseHit(G.audio.now, 0.5, 'bandpass', 640, 980, 0.085 * env, 0.6); }
    // (the two of them on one wave, close enough to look over at each other: the lens draws back until both are in the picture, shoreLens.js)
    const C = G.coop, Q = C && C.on ? C.partner : null, by = Q && !Q.away && this.other && this.other.n === W.n && Math.hypot(Q.pos.x - P.pos.x, Q.pos.z - P.pos.z) < TUNE.shore.ride.beside;
    W.beside = by ? Q.pos : null;
    if (by && !W.pair) { W.pair = true; G.ui.toast('Side by side', 'good'); [0, 2, 4].forEach((k, i) => G.later(i * 0.05, () => G.audio.note(k, 0.24))); }
    if (env < 0.1 || P.pos.z > INNER + 4) this.off(true);
  }
  // off it: on the sand she slides on (shore.js), out on the water it only lets go
  off(said) {
    const G = this.game, P = G.player, S = P.shore, W = S && S.wave; if (!W) return;
    S.wave = null; if (!said) return;
    const far = Math.hypot(P.pos.z - W.z0, P.pos.x - W.x0), n = Math.round(far / P.size); if (far < 4) return;
    const best = G.stats.ride || 0; G.stats.ride = Math.max(best, n);
    G.ui.toast(`Rode it in · ${n} lengths${best && n > best ? ' · her best yet' : ''}`, 'good');
    G.audio.note(2, 0.24); G.later(0.1, () => G.audio.note(4, 0.24));
  }
  hear(d) { this.other = { n: d.n, x: d.x, t: this.game.time }; }
}
