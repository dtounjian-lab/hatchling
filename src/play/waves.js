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
const ROW = ['Under the wave', 'Two in a row', 'Three in a row', 'Four in a row', 'Five in a row'];

export class Waves {
  constructor(game) {
    this.game = game;
    this.n = null; this.row = 0; this.pressed = null; this.wasDive = false; this.tumbledAt = -99; this.seen = 0; this.slip = 0; this.hissed = null; this.other = null; this.askT = 0;
  }
  // (behind the title: one thin circle of light, that lies on the water round her wherever it rises and falls)
  load() {
    const g = new THREE.BufferGeometry(), k = [], idx = [];
    for (let i = 0; i <= AROUND; i++) for (let j = 0; j < 2; j++) { k.push(j * 2 - 1, 1); if (i < AROUND && !j) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((AROUND + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(k), 2).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uA: { value: 0 }, uColor: { value: new THREE.Color(0xdff6ff) } },
      vertexShader: 'attribute vec2 aK; varying vec2 vK; void main(){ vK = aK; vec4 mv = modelViewMatrix * vec4(position, 1.0); mv.xyz *= 1.0 - min(0.12, 0.12 / max(0.4, -mv.z)); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uA; uniform vec3 uColor; varying vec2 vK; void main(){ float e = vK.x * vK.x, c = exp(-e * 22.0) * 0.8 + pow(1.0 - e, 2.0) * 0.28; gl_FragColor = vec4(uColor, c * vK.y * uA); }' });
    this.ring = new THREE.Mesh(g, this.mat); this.ring.frustumCulled = false; this.ring.position.set(0, -50, 0); this.ring.scale.setScalar(1e-5); this.ring.renderOrder = 7;
    this.game.scene.add(this.ring);
  }
  // (its radius, how wide it is, and the water under every step of it)
  lay(x, z, r, w, t) {
    const p = this.ring.geometry.attributes.position, K = this.ring.geometry.attributes.aK, y0 = surfaceHeight(x, z, t), Y = (this.Y ||= new Float32Array(AROUND)), F = (this.F ||= new Float32Array(AROUND)), at = (A, i) => A[(i + AROUND) % AROUND];
    for (let i = 0; i < AROUND; i++) {
      const a = (i / AROUND) * Math.PI * 2, X = x + Math.sin(a) * r, Z = z + Math.cos(a) * r; Y[i] = surfaceHeight(X, Z, t) - y0;
      // (up the face of the wave it is stretched thin and gone: seen from behind it was a broken hoop there)
      F[i] = smoothstep(0.55, 0.2, Math.abs(surfaceHeight(X, Z + 0.12, t) - surfaceHeight(X, Z - 0.12, t)) / 0.24);
    }
    // (the big waves carry it, and not every ripple: it is a line of light and no wire)
    for (let i = 0; i <= AROUND; i++) {
      const a = (i / AROUND) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); let y = 0, f = 1; for (let k = -3; k <= 3; k++) { y += at(Y, i + k) * (4 - Math.abs(k)) / 16; f = Math.min(f, at(F, i + k)); }
      p.setXYZ(i * 2, s * (r - w), y + 0.035, c * (r - w)); p.setXYZ(i * 2 + 1, s * (r + w), y + 0.035, c * (r + w)); K.setY(i * 2, f); K.setY(i * 2 + 1, f);
    }
    p.needsUpdate = K.needsUpdate = true; this.ring.position.set(x, y0, z); this.ring.scale.setScalar(1);
  }
  reset() { this.n = null; this.row = 0; this.pressed = null; this.slip = 0; this.off(false); this.hide(); }
  hide() { if (!this.ring) return; this.mat.uniforms.uA.value = 0; this.ring.scale.setScalar(1e-5); }

  update(dt) {
    const G = this.game, P = G.player, S = P.shore, C = G.chapter;
    const on = !!S && S.on && HERE.includes(G.chapterIndex) && P.size < 1 && P.control && P.alive && !P.grabbed && !P.entangled && !(C && C.revealing) && !(G.play && G.play.on);
    const { x, z } = P.pos, t = G.time, ride = S && S.wave;
    if (!on || (P.mode !== 'swim' && !ride) || z < FAR || z > INNER + 6) { if (ride) this.off(true); this.n = null; this.pressed = null; this.hide(); this.wasDive = !!(S && S.dive); return; }
    const T = TUNE.shore, env = surfEnvelope(z), u = surfPhase(x, z, t), n = surfWave(x, z, t).n, I = G.input;
    // (how fast she goes to meet it: seconds until the crest is over her)
    const vz = dt > 0 && this.z !== undefined ? clamp((z - this.z) / dt, -8, 8) : 0; this.z = z; this.vz = damp(this.vz || 0, vz, 8, dt);
    const into = u * WAVE.L / Math.max(2, WAVE.c - this.vz), sea = -Math.cos(P.yaw), sunk = (S.level.y - P.pos.y) / P.size;
    if (S.dive && !this.wasDive) this.pressed = { n, into, t };
    this.wasDive = !!S.dive;

    // ---- a crest has gone over her
    if (this.n !== null && n !== this.n && Math.abs(n - this.n) === 1 && env > 0.22 && !ride && this.vz < WAVE.c) this.passed(this.n, env, sea, sunk, t);
    this.n = n;
    if (this.slip > 0) { const k = Math.min(dt, this.slip); this.slip -= k; const v = T.duck.push / T.duck.time; P.ext.x += Math.sin(P.yaw) * v; P.ext.z += Math.cos(P.yaw) * v; if (Math.random() < dt * 40) G.particles.bubbles.spawn(x + rand(-0.15, 0.15), P.pos.y + rand(-0.1, 0.1), z + 0.2, rand(-0.3, 0.3), rand(0.2, 0.6), rand(0.4, 1.4), rand(0.4, 0.9), rand(0.015, 0.035)); }

    // ---- the next one: it hisses, and the first few times a ring under her closes as it comes
    const out = sea > 0.3 && env > 0.22 && z < INNER && !ride, life = G.stats.waves || 0;
    if (out && into < 1.2 && into > 0.3 && this.hissed !== n) { this.hissed = n; this.hiss(isBig(n) ? 1 : 0.65); }
    const show = out && life < T.duck.rings && into < T.duck.from + 0.25 && into > 0.02 ? smoothstep(T.duck.from + 0.25, T.duck.from, into) : 0;
    if (this.ring && (show > 0 || this.mat.uniforms.uA.value > 0.004)) {
      const A = this.mat.uniforms.uA, k = clamp(into / T.duck.from, 0, 1), good = into < T.duck.from && into > T.duck.to;
      A.value = damp(A.value, show * (good ? 0.85 : 0.35) * lerp(0.6, 1, U.uDay.value), 14, dt); this.lay(x, z, P.size * lerp(0.8, 3.2, k), P.size * lerp(0.1, 0.2, k), t);
      if (show > 0.2 && !this.told) { this.told = true; G.ui.toast('Tap C as the ring closes, and slip under the wave', 'good'); }
    }

    // ---- on a wave
    if (ride) { this.riding(dt, S, P, I, env); return; }
    // (it takes her if she swims for the beach as it comes: no more than that)
    const R = T.ride, along = Math.cos(P.yaw);
    if (along > R.aim && (P.pushing || I.forward) && !S.dive && sunk < 1.6 && env > 0.3 && z < INNER - 3 && u < R.catch) this.on(S, P, n);
  }

  passed(n, env, sea, sunk, t) {
    const G = this.game, P = G.player, D = TUNE.shore.duck, p = this.pressed, st = G.stats;
    if (sea > 0.3) st.waves = (st.waves || 0) + 1;
    const deep = sunk > D.deep, timed = p && p.n === n && p.into >= D.to && p.into <= D.from;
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
    if (this.other && this.other.n === W.n && !W.pair && Math.abs(this.other.x - P.pos.x) < 8 && G.time - this.other.t < 6) { W.pair = true; G.ui.toast('Side by side', 'good'); [0, 2, 4].forEach((k, i) => G.later(i * 0.05, () => G.audio.note(k, 0.24))); }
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
