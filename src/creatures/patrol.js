// The nesting beach at night, whatever of it is made behind the title: the five lights over the places to nest, the bright strip on a wave, the nest
// she digs (world/nestKit.js), and the volunteer of the turtle patrol who walks the beach that night (her body: creatures/volunteer.js, what she does
// and when: Watch, below). A part of the game (core/parts.js)
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Part } from '../core/part.js';
import { groundHeight } from '../world/terrain.js';
import { WAVE, surfaceHeight, crestOffset } from '../world/water.js';
import { NestKit } from '../world/nestKit.js';
import { U } from '../core/shared.js';
import { Volunteer } from './volunteer.js';
import { Landmarks } from '../world/debris.js';
import { clamp, damp, mulberry32, smoothstep } from '../core/util.js';
import { TUNE } from '../tuning.js';
import { digsToo } from '../chapters/laying.js';

const _m = new THREE.Matrix4();

// One light over each place to nest: a low warm glow and sparks that rise out of it (the picture of world/beach.js, five times in one mesh)
class Lights {
  constructor(G) {
    const S = G.beach.shimmerMat, L = [];
    for (let i = 0; i < 3; i++) L.push(new THREE.PlaneGeometry(2.2, 9).translate(0, 4.5, 0).rotateY((i / 3) * Math.PI));
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(5).fill(1), 1);
    const g = mergeGeometries(L); g.setAttribute('aA', this.a);
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uTime: S.uniforms.uTime, uA: { value: 0 } },
      vertexShader: 'attribute float aA; varying float vA; varying vec2 vUv; void main(){ vUv = uv; vA = aA; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: S.fragmentShader.replace('uniform float uA;', 'uniform float uA; varying float vA;').replace(') * uA, 1.0)', ') * uA * vA, 1.0)') });
    this.mesh = new THREE.InstancedMesh(g, this.mat, 5); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.userData.shadowDone = true; G.scene.add(this.mesh);
  }
  set(sites) { sites.forEach((s, i) => this.mesh.setMatrixAt(i, _m.makeTranslation(s.x, groundHeight(s.x, s.z), s.z))); this.mesh.instanceMatrix.needsUpdate = true; this.a.array.fill(1); this.a.needsUpdate = true; }
  // (a place that is taken goes dim)
  dim(i, k) { this.a.array[i] = k; this.a.needsUpdate = true; }
  show(a) { this.mat.uniforms.uA.value = a; this.mesh.visible = a > 0.003; }
}

// The best of a breaking wave, drawn on its face just ahead of the foam: a soft strip of light that lies on the water (chapters/surfIn.js)
const NX = 22, NZ = 4;
class Face {
  constructor(G) {
    const g = new THREE.PlaneGeometry(1, 1, NX, NZ); this.p = g.attributes.position; this.p.setUsage(THREE.DynamicDrawUsage);
    this.u = { uTime: U.uTime, uA: { value: 0 }, uWaterSide: U.uWaterSide };
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime, uA, uWaterSide; varying vec2 vUv;
        void main(){ if (uWaterSide < -0.5) discard; float x = vUv.x, y = vUv.y, e = smoothstep(0.0, 0.12, x) * smoothstep(1.0, 0.55, x) * smoothstep(0.0, 0.3, y) * smoothstep(1.0, 0.45, y);
          float l = 0.5 + 0.5 * sin(y * 15.0 + 2.2 * sin(x * 7.0 - uTime * 1.7) + uTime * 5.0), k = 0.5 + 0.5 * sin(x * 21.0 - uTime * 6.0 + y * 6.0);
          gl_FragColor = vec4(mix(vec3(0.10, 0.55, 0.62), vec3(0.55, 1.0, 0.92), l * k) * e * uA * (0.30 + 0.5 * l * l + 0.35 * k * l), 1.0); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 7; this.mesh.userData.shadowDone = true; this.mesh.userData.layerDone = true; this.mesh.layers.set(2); G.scene.add(this.mesh);
  }
  lay(c, cx, env, t, wide) {
    const A = this.u.uA; if (!c) { A.value = 0; this.mesh.visible = false; return; }
    A.value = damp(A.value, env, 4, 1 / 60); this.mesh.visible = true; const p = this.p;
    for (let j = 0, i = 0; j <= NZ; j++) for (let k = 0; k <= NX; k++, i++) { const x = cx + c.d * (0.2 + (k / NX) * wide * 1.25), z = c.n * WAVE.L + WAVE.c * t - crestOffset(x) + 0.2 + (1 - j / NZ) * 3.4; p.setXYZ(i, x, surfaceHeight(x, z, t) + 0.07, z); }
    p.needsUpdate = true;
  }
}

// What the volunteer does. She keeps the rules of the real night patrols: never nearer than nine meters, never before a turtle's eyes, a red lamp and no
// flash. She does it by programs, lists of { to } and { do }, made of a few numbers and a moment on the clock: whoever leads the room decides, the
// other window hears those numbers (chapters/nesting.js, 'vol') and has the same volunteer at the same place
const T = TUNE.patrol;
export class Watch {
  constructor(G) { this.game = G; this.v = new Volunteer(G.scene); this.steps = []; this.act = ''; }
  get pos() { return this.v.state.pos; }
  clear() { this.v.show(false); this.v.eye = null; this.steps = []; this.act = ''; this.chapter = null; this.marks = null; }
  // she comes along the beach from one end of it
  begin(C) { const G = this.game, d = (this.seed = ((C.sites[0].x * 731 + G.worldSeed) >>> 0) || 1) & 1 ? 1 : -1; this.clear(); this.seed = d; this.chapter = C; this.t = 0; this.think = 0; this.told = false; this.wait = true; }
  // (asked in the very moment one of them goes into a last wave of her own as well: so it is worked out on the spot)
  leads() { const G = this.game; return !(G.coop && G.coop.on) || !G.coop.world.follows; }
  // (a word that both windows act on)
  order(act, d = {}) { const t = this.game.time, p = this.pos; this.chapter.say('vol', { act, t0: +(t + 0.1).toFixed(2), x: +(d.x ?? p.x).toFixed(2), z: +(d.z ?? p.z).toFixed(2), ...d.n }); }

  hear(d) {
    const G = this.game; this.act = d.act; this.t0 = d.t0; this.marks = null; this.d = d; const at = { x: d.x, z: d.z };
    if (!this.v.on) this.v.place(at, Math.atan2(-d.x, 0.001));
    if (d.act === 'walk') { // along the beach, and a look at the sand now and then: is that a crawl, or only the wind
      const S = [], dir = d.x < 0 ? 1 : -1; for (let i = 0, x = d.x; i < 9 && Math.abs(x + dir * 15) < 66; i++) { x += dir * (13 + ((i * 7) % 5)); S.push({ to: [x, T.line + (i & 1 ? 1.6 : -1)] }, { do: 'stand', for: 2.4 + (i % 3) * 0.5, eye: [x + dir * 1.4, T.line - 1.5] }); }
      this.run(at, S);
    } else if (d.act === 'notice') this.run(at, [{ do: 'notice', for: 99, eye: 'her' }]);
    else if (d.act === 'back') this.run(at, [{ to: [d.tx, d.tz], speed: 2 }, { do: 'notice', for: 99, eye: 'her' }]);
    else if (d.act === 'settle') { // a wide bend round her to where she can see and is not seen, and then she writes, looks and takes a picture, in an order of this night's own
      const S = this.road(at, { x: d.tx, z: d.tz }), r = mulberry32((Math.abs(d.nx * 13) + 7) | 0); let last = ''; S.push({ do: 'look', for: 3, eye: 'nest' });
      for (let i = 0; i < 40; i++) { const w = r(), a = w < 0.42 ? 'write' : w < 0.74 ? 'look' : 'photo', q = a === last ? (a === 'write' ? 'look' : 'write') : a; last = q; S.push({ do: q, for: T[q], eye: 'nest' }); }
      this.run(at, S); this.nest = { x: d.nx, z: d.nz };
    } else if (d.act === 'mark') { // four stakes, a knock each, the tape from one to the next, and her hand on the sand over them
      this.nest = { x: d.nx, z: d.nz }; const c = (j, o = T.beside) => { const q = Landmarks.corner(d.nx, d.nz, (d.from + j) % 4, o, T.stakes); return [q.x, q.z]; }, side = d.x < d.nx ? -1 : 1, by = { x: d.nx + side * 9.5, z: d.nz + this.beside(d.nx, d.nz) }; // (round the turtle on her way down, never through her path)
      const S = [...this.road(at, by, 3.3), ...this.road(by, { x: c(0)[0], z: c(0)[1] }, 3.3)];
      for (let j = 0; j < 4; j++) S.push({ do: 'knock', for: 1.05, eye: 'nest', mark: j }, { to: c(j + 1), speed: 3.3, tape: j }); S.push({ do: 'tie', for: 0.9, eye: 'nest' }, { do: 'pat', for: 2.4, eye: 'nest', done: true }, { do: 'stand', for: 60, eye: [d.nx * 0.6, -30] });
      this.run(at, S); this.marks = S; this.from = d.from; const e = S.find((q) => q.done); this.tied = e.t; this.over = e.t + 2.4;
    } else if (d.act === 'wait') this.run(at, [{ do: 'stand', for: 600, eye: d.eye || 'nest' }]);
    if (d.act !== 'walk' && !this.told && this.game.state === 'play' && this.game.chapterIndex === 7) { this.told = true; G.ui.toast('A volunteer of the turtle patrol keeps her distance'); }
  }
  // from which side she comes to a nest: from the land, a little. (Not through the oats that stand to both sides of one of them)
  beside(x, z) { return this.chapter.sites.some((s) => s.id === 'oats' && Math.hypot(s.x - x, s.z - z) < 6) ? -3.4 : 1.5; }
  // round whatever stands in the way (a chair, a log)
  road(a, b, speed, deep = 0) {
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1; let hit = null, best = 1e9;
    for (const o of this.game.obstacles) { if (!o.h) continue; const s = ((o.x - a.x) * dx + (o.z - a.z) * dz) / L; if (s < 0.5 || s > L - 0.5) continue; const w = (o.x - a.x) * dz / L - (o.z - a.z) * dx / L, r = o.r + 0.75; if (Math.abs(w) < r && s < best) { best = s; hit = { o, w, r }; } }
    if (!hit || deep > 3) return [{ to: [b.x, b.z], speed }];
    const k = (hit.w > 0 ? -1 : 1) * (hit.r + 0.5), m = { x: hit.o.x + (dz / L) * k, z: hit.o.z - (dx / L) * k }; return [...this.road(a, m, speed, deep + 2), ...this.road(m, b, speed, deep + 1)];
  }
  run(at, steps) {
    let t = this.t0, { x, z } = at; const v = this.v; for (const s of steps) { s.t = t; s.x = x; s.z = z; if (s.to) { s.sp = s.speed || T.pace; const L = Math.hypot(s.to[0] - x, s.to[1] - z); s.d = L < 0.05 ? 0 : L / s.sp + 0.8; [x, z] = s.to; } else s.d = s.for; t += s.d; }
    this.steps = steps; this.i = -1; this.end = t; void v;
  }

  // what the leader sees and says
  mind(dt) {
    const G = this.game, C = this.chapter, P = G.player, Q = G.coop && G.coop.partner, H = [{ p: P.pos, on: P.mode === 'land', s: C.stage }]; if (Q && Q.visible) H.push({ p: Q.pos, on: Q.pos.z > -2, s: C.mate || 'crawl' });
    this.t += dt; this.think -= dt; if (this.think > 0) return; this.think = 0.3;
    if (this.act) this.wait = false; // (she walks already, by the word of the other window that led until now: not from the end of the beach again)
    if (this.wait) { if (H.some((h) => h.on) || this.t > 40) { this.wait = false; this.order('walk', { x: this.seed * T.from, z: T.line }); } return; }
    const p = this.pos, near = H.filter((h) => h.on).map((h) => ({ h, d: Math.hypot(h.p.x - p.x, h.p.z - p.z) })).sort((a, b) => a.d - b.d)[0], nest = C.dug && C.dug[0];
    if (nest && this.act !== 'settle' && this.act !== 'mark') { // behind her, to the side she is already on
      // (and where nothing tall stands between the two of them)
      const s = p.x < nest.x ? -1 : 1, tall = G.obstacles.filter((o) => (o.h || 0) > 0.9); let best = null;
      for (const side of [s, -s]) for (const a of [0.62, 0.44, 0.8, 0.28, 0.98]) {
        const x = nest.x + side * T.far * Math.sin(a), z = nest.z - T.far * Math.cos(a), dx = nest.x - x, dz = nest.z - z; let bad = Math.abs(a - 0.62) + (side === s ? 0 : 0.7) + (Math.abs(x) > 62 ? 9 : 0);
        for (const o of tall) { const u = clamp(((o.x - x) * dx + (o.z - z) * dz) / (dx * dx + dz * dz), 0, 0.93); bad += 2 * clamp(o.r + 1.5 - Math.hypot(o.x - x - dx * u, o.z - z - dz * u), 0, 1); } if (!best || bad < best.bad) best = { x, z, side, bad };
      }
      let { x, z } = best; const { side } = best;
      for (let i = 0; i < 6 && G.obstacles.some((o) => o.h && Math.hypot(o.x - x, o.z - z) < o.r + 1.2); i++) x += side * 1.1;
      this.order('settle', { n: { tx: +x.toFixed(2), tz: +z.toFixed(2), nx: nest.x, nz: nest.z } });
    } else if (near && this.act === 'walk' && near.d < T.notice) this.order('notice');
    else if (near && (this.act === 'notice' || this.act === 'back') && near.d < T.near && !this.v.go) { const k = 7 / (near.d || 1), x = clamp(p.x + (p.x - near.h.p.x) * k, -64, 64); this.order('back', { n: { tx: +x.toFixed(2), tz: +clamp(p.z + (p.z - near.h.p.z) * k, 14, 66).toFixed(2) } }); }
  }
  // her nest is closed and she is on her way down to the sea: the volunteer comes and marks it. (If she never got near she comes from beside the picture)
  mark(x, z) {
    const p = this.pos, far = !this.v.on || Math.hypot(p.x - x, p.z - z) > 26, s = far ? (this.seed || 1) : p.x < x ? -1 : 1, at = far ? { x: x + s * 18, z: z + 1 } : { x: p.x, z: p.z }; let from = 0, best = 1e9;
    for (let j = 0; j < 4; j++) { const q = Landmarks.corner(x, z, j, T.beside, T.stakes), d = Math.hypot(q.x - x - s * 9.5, q.z - z - this.beside(x, z)); if (d < best) { best = d; from = j; } }
    if (far) this.v.show(false); this.order('mark', { x: at.x, z: at.z, n: { nx: +x.toFixed(2), nz: +z.toFixed(2), from } });
  }

  update(dt) {
    const G = this.game, C = this.chapter; if (!C) return; if (G.chapter !== C) { this.clear(); return; }
    if ((C.stage === 'surf' || C.stage === 'crawl' || C.stage === 'dig' || C.stage === 'lay' || C.stage === 'cover' || C.stage === 'closed') && this.leads()) this.mind(dt);
    const v = this.v, t = G.time; if (!v.on) return;
    let i = this.i; while (i + 1 < this.steps.length && t >= this.steps[i + 1].t) i++;
    if (i !== this.i && i >= 0) { this.i = i; const s = this.steps[i]; if (s.to) { v.state.pos.set(s.x, 0, s.z); v.play('stand', s.t); v.eye = null; v.walkTo({ x: s.to[0], z: s.to[1] }, s.t, { speed: s.sp, stoop: s.stoop }); } else { v.go = null; if (!this.v.w || Math.hypot(v.state.pos.x - s.x, v.state.pos.z - s.z) > 0.02) v.state.pos.set(s.x, 0, s.z); v.play(s.do, s.t); this.snap = s.do === 'photo' ? s.t + 1.5 : 0; } }
    const s = this.steps[this.i]; if (s && !s.to) { const e = s.eye; let q = null; if (e === 'nest') q = this.nest; else if (e === 'her') { const Q = G.coop && G.coop.partner, P = G.player.pos; q = Q && Q.visible && Math.hypot(Q.pos.x - v.state.pos.x, Q.pos.z - v.state.pos.z) < Math.hypot(P.x - v.state.pos.x, P.z - v.state.pos.z) ? Q.pos : P; } else if (e) q = { x: e[0], z: e[1] }; if (q) v.lookAt(q); }
    // (the soft click of her camera. No flash, ever)
    if (this.snap && t > this.snap) { this.snap = 0; const A = G.audio, d = Math.hypot(G.camera.position.x - v.state.pos.x, G.camera.position.z - v.state.pos.z); if (A.ready && d < 40) { A.noiseHit(A.now, 0.02, 'highpass', 3200, 2600, 0.05 * (1 - d / 44), 0.7); A.noiseHit(A.now + 0.07, 0.03, 'highpass', 2400, 1800, 0.035 * (1 - d / 44), 0.7); } }
    // the lamp: bright on the way, down to a glimmer as soon as there is a turtle
    v.lampK = damp(v.lampK, this.act === 'walk' || this.act === 'guide' ? 1 : this.act === 'mark' ? 0.8 : 0.3, 1.6, dt);
    if (this.marks && G.landmarks) {
      let k = 0; for (const m of this.marks) { const q = clamp((t - m.t) / m.d, 0, 1); if (q <= 0) break; if (m.mark !== undefined) k = m.mark + 0.02 + 0.08 * smoothstep(0.55, 0.72, q); else if (m.tape !== undefined) k = m.tape + 0.1 + 0.9 * clamp((t - m.t - 0.2) / (m.d - 0.5), 0, 1) - 0.001; else if (m.do === 'tie') k = 4; }
      if (k !== this.shown) { this.shown = k; G.landmarks.stake(0, this.nest.x, this.nest.z, k / 4, this.from, T.stakes); }
      const n = this.marks.findIndex((m) => m.mark !== undefined && t > m.t + 0.66 && !m.hit); if (n >= 0) { this.marks[n].hit = true; const A = G.audio; if (A.ready) { A.noiseHit(A.now, 0.09, 'bandpass', 620, 380, 0.3, 1.4); A.noiseHit(A.now, 0.14, 'lowpass', 220, 90, 0.3, 0.8); } }
    }
    v.update(dt, t);
  }
}

export class Patrol extends Part {
  static id = 'patrol';
  constructor(game) {
    super(game);
    const css = document.createElement('style');
    css.textContent = `.nest-row { position: fixed; left: 50%; bottom: 24px; transform: translate(-50%, 10px); z-index: 12; width: max-content; text-align: center; font-family: var(--ui); color: #fbf6e6; opacity: 0; transition: opacity 0.6s, transform 0.6s; pointer-events: none; }
.nest-row.on { opacity: 1; transform: translate(-50%, 0); } .nest-row p { margin: 0 0 11px; font-family: var(--display); font-size: 20px; } .nest-row small { display: block; margin-top: 10px; font-size: 13px; } .nest-row p, .nest-row small { text-shadow: 0 1px 2px rgba(0,8,12,0.9), 0 0 10px rgba(0,8,12,0.65); }
.nest-row > div { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; width: 852px; } .nest-row section { box-sizing: border-box; width: 164px; padding: 9px 10px 10px; border-radius: 9px; background: rgba(244,230,189,0.72); color: #062019; font-size: 13px; line-height: 1.2; transition: background 0.3s, box-shadow 0.3s, transform 0.3s; }
.nest-row section.near { background: #f8ecc8; box-shadow: 0 0 0 2px #b3661c, 0 6px 20px rgba(0,0,0,0.4); transform: translateY(-4px); } .nest-row section.taken { opacity: 0.62; } .nest-row b { display: block; font-size: 13.5px; font-weight: 600; white-space: nowrap; }
.nest-row span { display: flex; justify-content: space-between; align-items: center; width: 104px; margin: 6px auto 0; } .nest-row section.taken span { justify-content: center; }
.nest-row i { display: flex; gap: 4px; } .nest-row u { width: 8px; height: 8px; border-radius: 50%; background: rgba(6,32,25,0.2); } .nest-row u.on { background: #a85c14; } .nest-row u.half { background: linear-gradient(90deg, #a85c14 50%, rgba(6,32,25,0.2) 50%); }
body:has(.nest-row.on) .soft-line:not(.low) { bottom: 188px; }
@media (max-width: 900px) { .nest-row > div { width: 508px; } body:has(.nest-row.on) .soft-line:not(.low) { bottom: 274px; } } @media (max-width: 540px) { .nest-row > div { width: 336px; } body:has(.nest-row.on) .soft-line:not(.low) { bottom: 360px; } }
body:has(#hud.hidden) :is(.nest-row, .nest-why, .surf-strength, .outro-count) { opacity: 0; }
.surf-strength { position: fixed; left: 50%; bottom: 34px; transform: translateX(-50%); z-index: 12; width: 210px; text-align: center; font-family: var(--ui); font-size: 13px; color: #fbf6e6; text-shadow: 0 1px 2px rgba(0,14,20,0.8), 0 0 9px rgba(0,14,20,0.55); opacity: 0; transition: opacity 0.6s; pointer-events: none; }
.surf-strength.on { opacity: 1; } .surf-strength i { display: block; height: 7px; margin-top: 7px; border-radius: 4px; background: rgba(3,18,25,0.5); box-shadow: 0 0 0 1px rgba(255,255,255,0.14); overflow: hidden; } .surf-strength b { display: block; height: 100%; border-radius: 4px; background: linear-gradient(90deg, #58c8c0, #c8fff0); transition: width 0.3s; }
.nest-why { position: fixed; left: 0; top: 0; z-index: 12; width: 248px; font-family: var(--ui); font-size: 15px; line-height: 1.3; color: #fbf6e6; text-shadow: 0 1px 2px rgba(0,8,12,0.9), 0 0 10px rgba(0,8,12,0.65); opacity: 0; transition: opacity 0.7s; pointer-events: none; }
.nest-why.on { opacity: 1; } .nest-why p { display: flex; justify-content: space-between; gap: 16px; margin: 0 0 7px; opacity: 0; transform: translateY(6px); transition: opacity 0.6s, transform 0.6s; } .nest-why p.on { opacity: 1; transform: none; }
.nest-why b { font-weight: 600; font-variant-numeric: tabular-nums; } .nest-why strong { display: block; margin-top: 11px; padding-top: 10px; border-top: 1px solid rgba(251,246,230,0.35); font-family: var(--display); font-size: 27px; font-weight: 500; text-align: right; font-variant-numeric: tabular-nums; }
.patrol-notes { position: fixed; left: 34px; bottom: 34px; z-index: 30; width: 268px; padding: 20px 22px 16px 26px; background: linear-gradient(#f4eedd, #ece3cc); color: #2c3a3b; font-family: var(--display); font-size: 17px; line-height: 1.34; border-radius: 3px; box-shadow: 0 16px 38px rgba(0,8,14,0.45); transform: translateY(18px) rotate(-1.4deg); opacity: 0; transition: opacity 0.8s, transform 0.8s; pointer-events: none; }
.patrol-notes::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 7px; background: #2f7f86; border-radius: 3px 3px 0 0; }
.patrol-notes.on { opacity: 1; transform: rotate(-1.4deg); } .patrol-notes > * { display: block; margin: 0 0 6px; font-style: normal; font-weight: 400; clip-path: inset(0 100% 0 0); transition: clip-path 1.1s linear; } .patrol-notes > .on { clip-path: inset(0 -4px 0 0); }
.patrol-notes b { font-size: 23px; font-weight: 500; color: #1f5f66; } .patrol-notes i { color: #57686a; } .patrol-notes small { margin: 12px 0 0; padding-top: 9px; border-top: 1px solid rgba(44,58,59,0.2); font-family: var(--ui); font-size: 12.5px; color: #5d6c6c; }
@media (max-width: 720px) { .patrol-notes { left: 14px; bottom: 14px; width: 220px; font-size: 15px; } }
.outro-count { position: fixed; left: 50%; bottom: 36px; transform: translateX(-50%); z-index: 12; text-align: center; font-family: var(--display); font-size: 25px; color: #fbf6e6; text-shadow: 0 1px 2px rgba(0,8,12,0.85), 0 0 16px rgba(0,8,12,0.55); opacity: 0; transition: opacity 1s; pointer-events: none; font-variant-numeric: tabular-nums; }
.outro-count.on { opacity: 1; } .outro-count b { display: block; font-weight: 500; opacity: 0; transition: opacity 0.8s; } .outro-count.sea b { opacity: 1; } .outro-count span { display: block; margin-top: 8px; font-size: 24px; line-height: 34px; white-space: nowrap; color: #ffe9b0; opacity: 0; transition: opacity 0.5s; } .outro-count.call span { opacity: 1; } .outro-count u { display: inline-block; margin-left: 12px; padding: 0 13px; border-radius: 8px; background: #f4e6bd; color: #062019; font-family: var(--ui); font-size: 16px; line-height: 30px; font-weight: 600; text-decoration: none; text-shadow: none; vertical-align: 2px; animation: outro-key 1.5s ease-in-out infinite; } @keyframes outro-key { 50% { transform: translateY(2px) scale(0.95); } }
body.laying .hud-prompt { bottom: 26px; } body.laying .hud-hold { bottom: 64px; width: 46px; height: 46px; } body.laying .tips { bottom: 26px; }
body.passing .surf-strength, body.passing .nest-why { opacity: 0; }`;
    document.head.append(css);
  }
  async load(tier) { const G = this.game; this.lights = new Lights(G); this.face = new Face(G); this.kit = new NestKit(G); this.watch = new Watch(G); await this.watch.v.load(tier); }
  update(dt) { if (this.watch) this.watch.update(dt); this.poses(dt); }
  // (what their hind flippers do at a nest goes on them last: after both of them have been put where they are)
  poses(dt) {
    const G = this.game, C = G.chapter; if (!C || !C.dug) return; if (C.laying) C.laying.pose(dt);
    const Q = G.coop && G.coop.partner, h = Q && Q.visible && Q.model && C.dug.find((q) => !q.mine && q.at); if (h && Q.digging) h.lay = [Q.pos.x, Q.pos.z];
    // (she lies there after it is closed as well, until she gets up and goes)
    const lies = h && !C.film && h.lay && Math.hypot(h.x - Q.pos.x, h.z - Q.pos.z) < Q.size * 1.2 && Math.hypot(h.lay[0] - Q.pos.x, h.lay[1] - Q.pos.z) < 0.25; if (h) h.w = damp(h.w || 0, lies ? 1 : 0, 3, dt);
    if (h && h.w > 0.004) { digsToo(Q.model, h.at, h.w, Q, G); this.hers = Q.model; } else if (this.hers) { const m = this.hers; this.hers = null; if (m.rig) m.rfR.scale.x = m.rfL.scale.x = m.rig.rf.s; m.body.position.x = 0; }
  }
  late() { const O = this.game.chapter && this.game.chapter.outro; if (O && O.on) O.warm(); }
  onChapter(i) { if (i !== 7 && this.watch) this.watch.clear(); }
  rest() { if (this.lights) { this.lights.show(0); this.face.lay(null); this.kit.clear(); if (this.watch) this.watch.clear(); } }
}
