// A ghost net: abandoned fishing gear adrift in the Gulf. One sheet of diamond mesh between two old ropes, one of them on corks, made once
// in two shapes: hanging loose in folds, and drawn tight round a body with its end trailing behind. The shader goes from the one to the
// other, so what comes drifting is what closes round her; it jerks as she fights it, tears open along her back, and floats off with the hole.
//   pose(dt, { pos, size, on, tear })   every frame: on is the group of whoever is in it (or null), tear 0 to 1
//   tug()                               she pulls at it
//   adrift(dt, game)                    every frame once it has let go (before pose): off to one side and down, out of the lens's way
// The rest of the game knows mesh, and the uniforms uTime, uLit (light left down there) and uA.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, TAU } from '../core/util.js';
import { bedY } from '../world/terrain.js';
import { Part } from '../core/part.js';

const NU = 78, NV = 34, WAY = 1.14; // (the sheet goes round a little more than once)
// Drawn round a turtle a unit long: from her neck over the shell, together behind her, and a tail of it. [v, half width, up, down]
const FIT = [[0, 0.27, 0.17, 0.13], [0.12, 0.38, 0.235, 0.12], [0.36, 0.475, 0.275, 0.115], [0.56, 0.43, 0.24, 0.115], [0.7, 0.25, 0.155, 0.1], [0.78, 0.085, 0.07, 0.055], [0.88, 0.065, 0.05, 0.045], [1, 0.115, 0.02, 0.02]];
const fit = (v, k) => { let i = 1; while (i < FIT.length - 1 && FIT[i][0] < v) i++; const a = FIT[i - 1], b = FIT[i], t = clamp((v - a[0]) / (b[0] - a[0]), 0, 1); return lerp(a[k], b[k], t * t * (3 - 2 * t)); };

function loose(u, v, out) {
  const t = u * 2 - 1, fold = Math.sin(t * 11 + v * 2.2) * 0.1 * (0.4 + v) + Math.sin(t * 23 - v * 3.1) * 0.035;
  const drop = v * (1.05 + 0.35 * Math.cos(t * 3.4 + 0.6)), belly = Math.sin(v * Math.PI) * (0.35 + 0.2 * Math.sin(t * 4.1));
  return out.set(1.15 * Math.sin(t * 1.35) + 0.22 * Math.sin(t * 5.2 + v), 0.62 + 0.1 * Math.sin(t * 5.5) - drop, 0.62 * Math.sin(t * 3.1 + 0.5) + belly * 0.7 + fold);
}
function tight(u, v, out) {
  const a = (u - 0.5) * TAU * WAY, over = Math.abs(u - 0.5) * WAY > 0.5 ? 0.016 : 0, up = Math.cos(a), side = Math.sin(a);
  const pull = 1 + 0.035 * Math.sin(a * 9 + v * 13) + 0.02 * Math.sin(a * 17 - v * 21), back = Math.max(0, v - 0.7) / 0.3;
  // (where her front flippers come out it is dragged outward with them)
  const web = Math.exp(-((Math.abs(side) - 0.96) ** 2) / 0.012) * Math.exp(-((v - 0.2) ** 2) / 0.012) * 0.17;
  // (its end is no hoop: it has fallen in on itself, twisted over once, and sags)
  const end = smoothstep(0.82, 1, v);
  return out.set((side * fit(v, 1) * pull + Math.sign(side) * (web + over)) + end * 0.022 * Math.sin(a * 5 + 0.7), 0.05 + (up > 0 ? up * fit(v, 2) : up * fit(v, 3)) * pull + (up > 0 ? over : -over) - end * (0.05 + 0.07 * side * side - 0.04 * Math.sin(a * 2 + 0.5) - 0.016 * Math.sin(a * 5)), 0.6 - 1.52 * v - 0.62 * back * back + web * 0.35 + end * (0.07 * Math.sin(a + 0.9) + 0.05 * Math.sin(a * 3)));
}

let GEO = null;
function geometry() {
  if (GEO) return GEO;
  const P = [], W = [], T = [], I = [], A = [], B = [], a = new THREE.Vector3(), b = new THREE.Vector3(), an = new THREE.Vector3(), bn = new THREE.Vector3();
  const put = (x, y, u, v, kind) => { P.push(x.x, x.y, x.z); W.push(y.x, y.y, y.z); T.push(u, v, kind); A.push(an.x, an.y, an.z); B.push(bn.x, bn.y, bn.z); return P.length / 3 - 1; };
  const grid = (at, nu, nv) => { for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = at + j * (nu + 1) + i; I.push(q, q + 1, q + nu + 1, q + 1, q + nu + 2, q + nu + 1); } };
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) put(loose(i / NU, j / NV, a), tight(i / NU, j / NV, b), i / NU, j / NV, 0);
  grid(0, NU, NV);
  // the two ropes along its edges. (Round, six sides: the same ring of points about the line in both shapes)
  const c = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3(), Y = new THREE.Vector3(0.13, 0.98, 0.1).normalize();
  const ring = (f, u, v, k, r, out, to) => { f(clamp(u, 0, 1), v, c); f(clamp(u + 0.01, 0, 1), v, d); f(clamp(u - 0.01, 0, 1), v, m); d.sub(m).normalize(); n.crossVectors(d, Y).normalize(); m.crossVectors(n, d); to.copy(n).multiplyScalar(Math.cos(k)).addScaledVector(m, Math.sin(k)); return out.copy(c).addScaledVector(to, r); };
  for (const [v, r0, r1] of [[0, 0.0085, 0.0105], [1, 0.0065, 0.0075]]) { const at = P.length / 3; for (let j = 0; j <= 6; j++) for (let i = 0; i <= 120; i++) { const u = i / 120, k = (j / 6) * TAU; put(ring(loose, u, v, k, r0, a, an), ring(tight, u, v, k, r1, b, bn), u, j / 6, 1); } grid(at, 120, 6); }
  // old corks on the upper one
  for (let q = 0; q < 9; q++) {
    const u = 0.06 + q * 0.11, at = P.length / 3; loose(u, 0, c); const c0 = c.clone(); tight(u, 0, c); const c1 = c.clone();
    // (round all over, and a little longer than thick, as they are turned; no two sit alike on the rope)
    const lean = 0.35 * Math.sin(q * 2.7), cl = Math.cos(lean), sl = Math.sin(lean), L = 0.052 + 0.006 * Math.sin(q * 4.1), R = 0.031 + 0.004 * Math.sin(q * 3.3);
    for (let j = 0; j <= 10; j++) for (let i = 0; i <= 14; i++) {
      const e = (j / 10) * Math.PI, k = (i / 14) * TAU, ce = Math.sign(Math.cos(e)) * Math.abs(Math.cos(e)) ** 0.75, se = Math.sin(e) ** 0.6, x0 = ce * L, y0 = se * Math.cos(k) * R, z = se * Math.sin(k) * R;
      an.set(Math.sign(ce) * Math.abs(ce) ** 1.6 / L, se * Math.cos(k) / R, se * Math.sin(k) / R).normalize(); an.set(an.x * cl - an.y * sl, an.x * sl + an.y * cl, an.z); bn.copy(an);
      const x = x0 * cl - y0 * sl, y = x0 * sl + y0 * cl; put(a.set(c0.x + x, c0.y + y, c0.z + z), b.set(c1.x + x * 0.9, c1.y + y * 0.9 + 0.015, c1.z + z * 0.9 + 0.01), q + (i / 14) * 0.98, j / 10, 2);
    }
    grid(at, 14, 10);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aTight', new THREE.Float32BufferAttribute(W, 3)); g.setAttribute('aNet', new THREE.Float32BufferAttribute(T, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('aTightN', new THREE.Float32BufferAttribute(B, 3)); g.setIndex(I);
  return (GEO = g);
}

const VERT = /* glsl */ `
  attribute vec3 aTight; attribute vec3 aTightN; attribute vec3 aNet; uniform float uTime, uWrap, uTug, uTear, uIn; uniform vec3 uLens; varying vec3 vNet; varying vec3 vAt; varying vec3 vNo;
  #include <fog_pars_vertex>
  void main(){
    vNet = aNet; float v = aNet.z > 0.5 ? (position.y > 0.2 ? 0.0 : 1.0) : aNet.y, u = aNet.z > 1.5 ? 0.06 + 0.11 * floor(aNet.x) : aNet.x;
    // loose, it breathes with the water
    vec3 a = position; a += vec3(sin(uTime * 0.7 + a.y * 2.6 + u * 5.0), 0.5 * sin(uTime * 0.9 + u * 9.0), cos(uTime * 0.6 + a.x * 2.1 + v * 2.0)) * (0.045 + 0.06 * v);
    // tight, it jerks when she pulls, gives where it has torn, and its end swings behind her
    vec3 b = aTight; float end = smoothstep(0.62, 1.7, -b.z); float jerk = uTug * sin(uTime * 34.0 + u * 41.0 + v * 9.0);
    b.xy = (b.xy - vec2(0.0, 0.05)) * (1.0 + 0.05 * jerk + uTear * (0.10 + 0.16 * (0.5 + 0.5 * sin(u * 19.0 + v * 4.0)))) + vec2(0.0, 0.05); b.z += 0.03 * jerk;
    b.x += sin(uTime * 2.1 + b.z * 3.0) * 0.16 * end; b.y += (sin(uTime * 1.7 + b.z * 2.2) * 0.1 + 0.08) * end;
    // she looks out of it herself: then it is drawn over her face, and she sees the meshes all round the edge of what she sees, with the hole of her neck in the middle
    if (uIn > 0.0) { float f = uIn * (1.0 - smoothstep(0.02, 0.5, v)); b.xy = mix(b.xy, uLens.xy + (b.xy - vec2(0.0, 0.05)) * vec2(1.25, 1.45), f); b.z = mix(b.z, uLens.z + 0.52 - 1.3 * v, f); }
    float k = clamp(uWrap * 1.7 - 0.7 * (0.55 * abs(u * 2.0 - 1.0) + 0.45 * v), 0.0, 1.0); k = k * k * (3.0 - 2.0 * k);
    vec4 mvPosition = modelViewMatrix * vec4(mix(a, b, k), 1.0); vAt = mvPosition.xyz; vNo = (modelViewMatrix * vec4(mix(normal, aTightN, k), 0.0)).xyz;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
// A strand is whole or gone, from knot to knot: what is cut by the knot leaves loose crosses hanging in the water. rip: how much of it is torn
// at p (in knots); a little chance in it, but less than one strand is long, so that what is left always hangs on the rest (tools/night-test.mjs)
const FRAG = /* glsl */ `
  uniform float uA, uLit, uTear, uNear, uIn, uSize; varying vec3 vNet; varying vec3 vAt; varying vec3 vNo;
  #include <fog_pars_fragment>
  float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
  // is the strand whole that has its middle here? Holes it has had for years, and the one she tears: along her back, larger with every pull
  float whole(vec2 m){
    vec2 g = vec2(m.x + m.y, m.x - m.y); float c = h2(m * 2.0 + 7.0);
    float old = sin(g.x * 0.43 + 1.4 * sin(g.y * 0.6)) * sin(g.x * 0.19 + g.y * 0.47 + 2.1) + 0.12 * c;
    float rip = length(vec2((g.x / 46.0 - 0.5) * 3.4, (g.y / 26.0 - 0.36) * 1.9)) + 0.09 * c;
    return step(old, 0.96) * step(uTear * 1.08, rip + 0.02);
  }
  void main(){
    vec3 n = vNet.z < 0.5 ? cross(dFdx(vAt), dFdy(vAt)) : vNo, up = normalize(viewMatrix[1].xyz), eye = normalize(-vAt); n = normalize(n); if (vNet.z < 0.5 && n.z < 0.0) n = -n;
    float a = 1.0, lit; vec3 col;
    if (vNet.z < 0.5) {
      vec2 g = vec2(vNet.x * 46.0, vNet.y * 26.0), q = vec2(g.x + g.y, g.x - g.y) * 0.5, w = max(fwidth(q), vec2(1e-4)), o = fract(q) - 0.5, d = abs(o), id = floor(q);
      // (never thinner than a pixel can show: far off it is a veil, not a rain of dashes)
      vec2 l = (1.0 - smoothstep(vec2(0.034), vec2(0.034) + max(w * 1.1, vec2(0.012)), d)) * mix(vec2(1.0), vec2(0.22), smoothstep(vec2(0.14), vec2(0.6), w));
      vec2 on = vec2(whole(vec2(id.x + 0.5, floor(q.y - 0.5) + 1.0)), whole(vec2(floor(q.x - 0.5) + 1.0, id.y + 0.5))); l *= on;
      float near = 1.0 - smoothstep(0.02, 0.06, max(w.x, w.y)), knot = (1.0 - smoothstep(0.066, 0.092, length(d) + 0.018 * sin(atan(o.y, o.x) * 3.0 + 6.0 * h2(id)))) * (1.0 - smoothstep(0.1, 0.35, max(w.x, w.y))) * max(on.x, on.y); a = max(max(l.x, l.y), knot);
      // twine, not paper: round, laid from two threads, darker in the lay and at its sides
      float first = step(l.y, l.x), across = clamp((first > 0.5 ? o.x : o.y) / 0.04, -1.0, 1.0), along = first > 0.5 ? q.y : q.x;
      float lay = 0.5 + 0.5 * sin(along * 62.0 + across * 2.2), body = sqrt(max(0.0, 1.0 - across * across)), kn = clamp(1.0 - length(d) / 0.1, 0.0, 1.0);
      float form = mix((0.42 + 0.58 * body) * (0.72 + 0.28 * lay), 0.55 + 0.6 * sqrt(kn), knot);
      float grow = 0.5 + 0.5 * sin(g.x * 0.7 + 2.0 * sin(g.y * 0.33)) * sin(g.y * 0.9 + g.x * 0.21);
      col = mix(vec3(0.20, 0.37, 0.33), vec3(0.31, 0.34, 0.20), smoothstep(0.35, 0.8, grow)); col = mix(col, vec3(0.44, 0.42, 0.33), 0.35 * knot + 0.3 * n2(q * 1.7 + 3.0));
      col *= mix(1.0, form * 1.25, near); lit = 0.42 + 0.58 * clamp(0.5 + 0.62 * dot(n, up), 0.0, 1.0);
    } else {
      // (a wrap of light round what is round, and its underside in the shade)
      lit = (0.30 + 0.70 * clamp(0.5 + 0.55 * dot(n, up), 0.0, 1.0)) * (0.72 + 0.28 * clamp(dot(n, eye), 0.0, 1.0));
      if (vNet.z < 1.5) { float t = 0.5 + 0.5 * sin((vNet.x * 150.0 + vNet.y * 3.0) * 6.2832); col = mix(vec3(0.47, 0.34, 0.23), vec3(0.30, 0.29, 0.20), smoothstep(0.3, 0.75, n2(vec2(vNet.x * 21.0, vNet.y * 2.0)))) * (0.5 + 0.6 * t); }
      else {
        vec2 c = vec2(fract(vNet.x) * 9.0, vNet.y * 5.0); float id = floor(vNet.x), grain = n2(c * vec2(2.3, 5.0) + id * 17.0) * 0.6 + n2(c * 11.0 + id) * 0.4, pit = smoothstep(0.6, 0.85, n2(c * 4.0 + id * 5.0));
        col = mix(vec3(0.38, 0.30, 0.21), vec3(0.55, 0.46, 0.34), grain) * (1.0 - 0.28 * pit); col = mix(col, vec3(0.22, 0.27, 0.16), smoothstep(0.45, 0.75, n2(c * 0.9 + id * 9.0)) * 0.7);
      }
    }
    // (once it has let go of her it does not hang in front of the lens)
    a *= uA * mix(1.0, smoothstep(1.1, 2.3, length(vAt)), uNear);
    // (nor do its ropes and corks hang before her own eyes, as thick as trees, or a strand that all but touches them)
    a *= mix(1.0, vNet.z > 0.5 ? 0.0 : smoothstep(0.1, 0.24, length(vAt) / uSize), uIn); if (a < 0.12) discard;
    gl_FragColor = vec4(col * lit * uLit * 1.5, a);
    #include <fog_fragment>
  }`;

const _q = new THREE.Quaternion(), _e = new THREE.Euler();
export class GhostNet {
  constructor(scene) {
    this.mat = new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, depthWrite: true, fog: true, vertexShader: VERT, fragmentShader: FRAG,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uA: { value: 1 }, uLit: { value: 1 }, uWrap: { value: 0 }, uTug: { value: 0 }, uTear: { value: 0 }, uNear: { value: 0 }, uIn: { value: 0 }, uSize: { value: 1 }, uLens: { value: new THREE.Vector3() } }]),
    });
    this.mesh = new THREE.Mesh(geometry(), this.mat); this.mesh.visible = false; this.mesh.renderOrder = 6; this.mesh.frustumCulled = false; this.wrap = 0; this.t = 0; this.way = null;
    scene.add(this.mesh);
  }
  clear() { this.wrap = 0; this.way = null; const U = this.mat.uniforms; U.uWrap.value = U.uTug.value = U.uTear.value = U.uNear.value = U.uIn.value = 0; U.uA.value = 1; }
  // it has let go (or missed): off to one side of the lens and down, heavy with what grows on it. She swims on and the lens follows her: whatever
  // stays on that line is in the picture's face a second later
  adrift(dt, G) {
    const m = this.mesh, c = G.camera; if (!this.way) { const e = c.matrixWorld.elements, s = (m.position.x - c.position.x) * e[0] + (m.position.z - c.position.z) * e[2] < 0 ? -1 : 1, l = Math.hypot(e[0], e[2]) || 1; this.way = new THREE.Vector3((e[0] / l) * s, 0, (e[2] / l) * s); }
    const v = 0.7 + 0.8 * m.scale.x, U = this.mat.uniforms; U.uNear.value = Math.min(1, U.uNear.value + dt * 3); m.position.addScaledVector(this.way, v * dt); m.position.y = Math.max(m.position.y - 0.45 * v * dt, Math.min(m.position.y, bedY(m.position.x, m.position.z) + 0.35 * m.scale.x));
  }
  tug() { this.mat.uniforms.uTug.value = 1; }
  // how much light is left where it hangs: it must not shine in the dark
  light(G, y) { this.mat.uniforms.uTime.value = G.time; this.mat.uniforms.uLit.value = clamp((0.35 + 0.65 * G.day) * Math.exp(Math.min(0, y) * 0.02) * (1 - 0.85 * (G.atmos.gloom || 0)) * 0.8, 0.1, 0.62); }
  pose(dt, { pos = null, size = 1, on = null, tear = 0 }) {
    const U = this.mat.uniforms, m = this.mesh; this.t += dt; U.uTug.value *= Math.exp(-3.4 * dt); U.uTear.value += (tear - U.uTear.value) * Math.min(1, dt * 7);
    this.wrap = clamp(this.wrap + (on ? dt / 0.75 : -dt / 5), 0, 1); U.uWrap.value = this.wrap;
    const e = on && on.userData && on.userData.eyes; U.uIn.value = e ? e.k : Math.max(0, U.uIn.value - dt / 1.2); if (e) U.uLens.value.copy(e.at); U.uSize.value = m.scale.x; // (it lets go of her: not back over her eyes on its way)
    if (on) { this.way = null; U.uNear.value = 0; const k = Math.max(1 - Math.exp(-9 * dt), smoothstep(0.5, 1, this.wrap)); m.position.lerp(on.position, k); m.quaternion.slerp(on.quaternion, k); m.scale.setScalar(lerp(m.scale.x, on.scale.z, k)); return; }
    if (pos) m.position.copy(pos); m.scale.setScalar(lerp(m.scale.x, size, 1 - Math.exp(-1.5 * dt)));
    m.quaternion.slerp(_q.setFromEuler(_e.set(Math.sin(this.t * 0.31) * 0.16, this.t * 0.11, Math.sin(this.t * 0.23) * 0.14)), 1 - Math.exp(-0.8 * dt));
  }
}

// Whoever is caught is seen to be caught: the partner in the other window, and she herself in one of the standing nets on the way home (a
// torn piece of it goes round her). Her own drifting net is the chapter's
export class Tangle extends Part {
  static id = 'tangle';
  async load() { this.nets = [0, 1].map(() => new GhostNet(this.game.scene)); }
  rest() { for (const n of this.nets || []) { n.mesh.visible = false; n.clear(); } }
  onChapter(i, soft) { if (!soft) this.rest(); }
  tug() { if (this.nets) this.nets[0].tug(); }
  late(dt) {
    if (!this.nets) return; const G = this.game, P = G.player, o = G.coop && G.coop.on && G.coop.partner;
    this.one(this.nets[0], P.entangled && !P.entangled.ghost && P.alive ? P : null, P, dt, P.entangled || !P.alive ? this.tear || 0 : 1);
    this.one(this.nets[1], o && o.entangled && o.alive && o.visible ? o : null, o, dt, o && o.entangled ? 0.12 : 1);
  }
  one(n, who, last, dt, tear) {
    const m = n.mesh, U = n.mat.uniforms, on = who && who.model && who.model.group;
    if (on && (!m.visible || n.way)) { n.clear(); m.visible = true; m.position.copy(on.position); m.quaternion.copy(on.quaternion); m.scale.setScalar(on.scale.z * 1.5); this.at = null; }
    if (!m.visible) return; if (on) U.uA.value = Math.min(1, U.uA.value + dt * 2); else { U.uA.value -= dt / 5; n.adrift(dt, this.game); if (U.uA.value <= 0) { m.visible = false; return; } }
    if (on && n === this.nets[1] && Math.sin(this.game.time * 5.1) > 0.97) n.tug();
    n.light(this.game, m.position.y); n.pose(dt, { on, size: m.scale.x * 1.02, tear });
  }
}
