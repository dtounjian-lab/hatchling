// The standing nets on the way home: gill nets left out in the open sea, hanging from a rope on corks, held down by a rope with leads. Thin
// twine with a knot at every crossing, hung a little too full so that it falls in folds and sags between the corks; torn here and there, weed
// on the ropes. All of it rides the swell the water is drawn with, less and less of it the deeper it hangs.
// Where a net holds her and where she may pass is told by its numbers alone (chapters/journey.js, NETS), as it always was: a sheet
// at z, w wide and h deep. What is drawn never leaves it by more than two thirds of a meter
import * as THREE from 'three';
import { std, U } from '../core/shared.js';
import { GLSL_SWELL } from '../world/kelp.js';
import { lerp, mulberry32, smoothstep, TAU } from '../core/util.js';

const CORK = 2.5, FAR = 95; // (meters from cork to cork; from how far off a net is drawn at all: beyond that there is only water to see)
// where a point of the net hangs: a along it, b down it, both in meters
function hang(N, a, b, out) {
  const k = ((a / CORK) % 1) * 2 - 1, top = Math.exp(-b * 0.55), low = Math.exp((b - N.h) * 0.8), in_ = smoothstep(0, 1.2, b), l = 2 * ((a / CORK + 0.5) % 1) - 1;
  return out.set(a - N.w / 2 + 0.13 * Math.sin(a * 1.9 + b * 0.7) * in_ * (1 - low), -0.1 - b * (1 - 0.1 / N.h) - 0.13 * (1 - k * k) * top - 0.07 * (1 - l * l) * low, (0.17 * Math.sin(a * 1.13 + 0.9 * Math.sin(b * 0.42)) + 0.07 * Math.sin(a * 2.9 - b * 0.5) + 0.2 * Math.sin((b / N.h) * Math.PI) * Math.sin(a * 0.23 + N.z)) * in_);
}
const MOVE = /* glsl */ `
  vec3 netMove(vec3 p, vec3 w){ vec3 d = sargSwell(w.xz, uTime) * exp(0.2 * min(w.y, 0.0)); d.z += (0.13 * sin(uTime * 0.55 + p.x * 0.17 - p.y * 0.22) + 0.05 * sin(uTime * 0.93 - p.x * 0.41 + p.y * 0.3)) * smoothstep(0.0, -3.0, w.y); return d; }`;

function sheet(N) {
  const nu = Math.round(N.w / 0.5), nv = Math.round(N.h / 0.7), P = [], T = [], I = [], v = new THREE.Vector3();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = (i / nu) * N.w, b = (j / nv) * N.h; hang(N, a, b, v); P.push(v.x, v.y, v.z); T.push(a, b); if (i < nu && j < nv) { const q = j * (nu + 1) + i; I.push(q, q + nu + 1, q + 1, q + 1, q + nu + 1, q + nu + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aNet', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); g.computeBoundingSphere(); g.boundingSphere.radius += 1; return g;
}

// ropes, corks, leads and weed: one solid thing, its colors in its corners
function rigging(N, seed) {
  const R = mulberry32(seed), P = [], M = [], C = [], S = [], I = [], a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3(), o = new THREE.Vector3(), Y = new THREE.Vector3(0.1, 0.97, 0.2).normalize(), Z = new THREE.Vector3(0, 0, 1), c = new THREE.Color();
  const put = (p, q, col, k, sway = 0) => { P.push(p.x, p.y, p.z); M.push(q.x, q.y, q.z); C.push(col.r * k, col.g * k, col.b * k); S.push(sway); };
  const grid = (at, nu, nv) => { for (let j = 0; j < nu; j++) for (let i = 0; i < nv; i++) { const q = at + j * (nv + 1) + i; I.push(q, q + 1, q + nv + 1, q + 1, q + nv + 2, q + nv + 1); } };
  // (along: the place on the net at a share of its length)
  const rope = (along, long, r, col) => { const L = Math.round(long / 0.5), at = P.length / 3, on = (t, to) => { const [x, y] = along(Math.min(1, Math.max(0, t))); return hang(N, x, y, to); }; for (let i = 0; i <= L; i++) { const t = i / L; on(t, a); on(t + 0.05 / long, b); d.copy(b); on(t - 0.05 / long, b); d.sub(b).normalize(); n.crossVectors(d, Math.abs(d.y) > 0.8 ? Z : Y).normalize(); m.crossVectors(n, d); const k = 0.75 + 0.35 * R(); for (let j = 0; j <= 5; j++) { const e = (j / 5) * TAU; o.copy(n).multiplyScalar(Math.cos(e)).addScaledVector(m, Math.sin(e)); b.copy(a).addScaledVector(o, r); put(b, o, col, k); } } grid(at, L, 5); };
  // something turned, with the rope through it: r at each of its ends and between
  const turned = (s, v, lift, L, r, col, lean) => {
    hang(N, s, v, a); a.y += lift; const at = P.length / 3, cl = Math.cos(lean), sl = Math.sin(lean), way = (R() - 0.5) * 0.5, cw = Math.cos(way), sw = Math.sin(way), prof = [[-1, 0], [-0.98, 0.62], [-0.72, 0.94], [0, 1], [0.72, 0.94], [0.98, 0.62], [1, 0]];
    prof.forEach(([x, y], i) => { const k = 0.86 + 0.2 * R(), nx = i < 2 ? -1 : i > 4 ? 1 : x * 0.35; for (let j = 0; j <= 9; j++) { const e = (j / 9) * TAU, px = x * L, py = y * r * Math.cos(e), pz = y * r * Math.sin(e), qx = nx, qy = Math.cos(e) * (y ? 1 : 0), qz = Math.sin(e) * (y ? 1 : 0); const X = px * cl - py * sl, Yy = px * sl + py * cl, NX = qx * cl - qy * sl, NY = qx * sl + qy * cl; b.set(a.x + X * cw - pz * sw, a.y + Yy, a.z + X * sw + pz * cw); o.set(NX * cw - qz * sw, NY, NX * sw + qz * cw).normalize(); put(b, o, col, k * (0.8 + 0.2 * (py / r))); } }); grid(at, prof.length - 1, 9);
  };
  // a tuft: a few narrow ribbons, hanging from what they grow on and wafting
  const weed = (s, v, len, up) => {
    hang(N, s, v, a); const f = 3 + Math.floor(R() * 3); for (let q = 0; q < f; q++) { const e = R() * TAU, L = len * (0.5 + 0.7 * R()), w = 0.016 + 0.02 * R(), bend = (R() - 0.5) * 0.9, at = P.length / 3, x0 = (R() - 0.5) * 0.16; c.setRGB(0.2 + 0.12 * R(), 0.21 + 0.1 * R(), 0.07 + 0.05 * R());
      for (let i = 0; i <= 4; i++) { const t = i / 4, wd = w * (0.5 + 1.3 * t * (1.25 - t) * 1.6) * (i === 4 ? 0.2 : 1); for (let j = 0; j <= 1; j++) { const h = (j * 2 - 1) * wd; b.set(a.x + x0 + Math.cos(e) * h + bend * t * t * L * 0.5, a.y + (up ? t : -t) * L, a.z + Math.sin(e) * h + Math.sin(e * 2.3) * t * t * L * 0.35); o.set(-Math.sin(e), 0.35, Math.cos(e)).normalize(); put(b, o, c, 0.7 + 0.5 * t, t); } } grid(at, 4, 1); }
  };
  const old = c.setRGB(0.78, 0.7, 0.5).clone(), dark = c.setRGB(0.62, 0.6, 0.45).clone(); rope((t) => [t * N.w, 0], N.w, 0.04, old); rope((t) => [t * N.w, N.h], N.w, 0.036, dark); for (const s of [0, 1]) rope((t) => [s * N.w, t * N.h], N.h, 0.026, dark);
  for (let i = 0; i <= Math.floor(N.w / CORK); i++) {
    const s = Math.min(N.w - 0.02, i * CORK + 0.001), h = R(); c.copy(h < 0.24 ? c.setRGB(0.62, 0.58, 0.48) : c.setRGB(0.5 + 0.16 * R(), 0.23 + 0.09 * R(), 0.11)); turned(s, 0, 0.1, 0.26, 0.17, c.clone(), (R() - 0.5) * 0.36);
    if (i * CORK + CORK / 2 < N.w) turned(i * CORK + CORK / 2, N.h, -0.01, 0.13, 0.055, c.setRGB(0.15, 0.16, 0.17).clone(), 0);
  }
  for (let s = 1 + R() * 2; s < N.w; s += 0.8 + 3.4 * R()) weed(s, 0, 0.35 + 0.4 * R(), false);
  for (let s = 1 + R() * 2; s < N.w; s += 2 + 5 * R()) weed(s, N.h, 0.2 + 0.25 * R(), R() < 0.5);
  for (let q = 0; q < N.w * 0.22; q++) weed(R() * N.w, 0.6 + (N.h - 1.2) * R() ** 1.6, 0.14 + 0.22 * R(), false);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aSway', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I); g.computeBoundingSphere(); g.boundingSphere.radius += 1; return g;
}

const VERT = /* glsl */ `
  attribute vec2 aNet; uniform float uTime; varying vec2 vNet; varying vec3 vAt; varying float vY;
  ${GLSL_SWELL}${MOVE}
  #include <fog_pars_vertex>
  void main(){
    vec4 w = modelMatrix * vec4(position, 1.0); w.xyz += netMove(position, w.xyz); vNet = aNet; vY = w.y;
    vec4 mvPosition = viewMatrix * w; vAt = mvPosition.xyz; gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
// (a strand is whole or gone from knot to knot, as in the drifting net: ghostNet.js)
const FRAG = /* glsl */ `
  uniform float uLit, uSeed, uH; varying vec2 vNet; varying vec3 vAt; varying float vY;
  #include <fog_pars_fragment>
  float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
  const vec2 MESH = vec2(0.31, 0.42); // half as wide and half as high as one mesh of it (meters)
  float whole(vec2 m){ vec2 g = vec2(m.x + m.y, m.x - m.y) * MESH; float o = sin(g.x * 0.37 + uSeed + 1.6 * sin(g.y * 0.55 + uSeed)) * sin(g.x * 0.143 + g.y * 0.5 + 2.1 * uSeed) + 0.13 * h2(m * 2.0 + uSeed); return step(o, 0.87); }
  void main(){
    vec2 g = vNet / MESH, q = vec2(g.x + g.y, g.x - g.y) * 0.5, w = max(fwidth(q), vec2(1e-4)), o = fract(q) - 0.5, d = abs(o), id = floor(q);
    // what grows on it makes a strand thicker here and there
    float grow = smoothstep(0.5, 0.85, n2(vNet * vec2(0.55, 0.4) + uSeed * 7.0) * 0.7 + 0.3 * n2(vNet * 2.3)), th = 0.018 + 0.016 * grow * (0.4 + 0.6 * n2(vNet * 21.0)), low = uH - vNet.y;
    // (the last meshes at the ropes are knotted of heavier twine)
    th *= 1.0 + 0.9 * max(1.0 - smoothstep(0.15, 0.8, vNet.y), 1.0 - smoothstep(0.1, 0.6, low));
    // Never thinner than a pixel. As the pixel grows past the twine the twine keeps its width there and grows clear; and where a pixel is as
    // large as a mesh there is only a veil. So nothing in it flickers as she swims, and it is seen from far off all the same
    vec2 px = w * 0.75, wide = max(vec2(th), px), l = (1.0 - smoothstep(wide - px * 0.6, wide + px * 0.9, d)) * pow(min(vec2(1.0), th / wide), vec2(0.62));
    vec2 far = smoothstep(vec2(0.16), vec2(0.5), w); l = mix(l, vec2(0.28), far);
    vec2 on = vec2(whole(vec2(id.x + 0.5, floor(q.y - 0.5) + 1.0)), whole(vec2(floor(q.x - 0.5) + 1.0, id.y + 0.5))); l *= on;
    float r = length(d), kn = (1.0 - smoothstep(0.045, 0.045 + max(0.012, px.x * 1.5), r + 0.012 * sin(atan(o.y, o.x) * 3.0 + 6.0 * h2(id)))) * (1.0 - smoothstep(0.06, 0.2, max(w.x, w.y))) * max(on.x, on.y);
    // The two ropes are solid things (rigging, below). From so far off that they would be thinner than a pixel this draws them on, as two fine
    // even lines, wider than they are: they are what a turtle sees of a net first, and what tells her how deep it hangs
    float pw = max(fwidth(vNet.y), 1e-4), rw = max(0.1, 2.8 * pw), rope = (1.0 - smoothstep(rw - pw, rw + 0.4 * pw, min(vNet.y, low))) * pow(min(1.0, 0.1 / rw), 0.2) * smoothstep(0.012, 0.035, pw);
    float a = max(max(max(l.x, l.y), kn), rope); if (a < 0.02) discard;
    float near = 1.0 - smoothstep(0.012, 0.05, max(w.x, w.y)), first = step(l.y, l.x), across = clamp((first > 0.5 ? o.x : o.y) / th, -1.0, 1.0), along = first > 0.5 ? q.y : q.x;
    float form = mix((0.45 + 0.55 * sqrt(max(0.0, 1.0 - across * across))) * (0.72 + 0.28 * sin(along * 74.0 + across * 2.0)), 0.6 + 0.6 * sqrt(clamp(1.0 - r / 0.055, 0.0, 1.0)), kn);
    vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt))), up = normalize(viewMatrix[1].xyz); float lit = 0.72 + 0.28 * abs(dot(n, up)) + 0.25 * smoothstep(-6.0, 0.0, vY);
    vec3 col = mix(vec3(0.27, 0.32, 0.26), vec3(0.24, 0.24, 0.1), grow); col = mix(col, vec3(0.38, 0.4, 0.33), 0.45 * kn) * (0.82 + 0.36 * n2(q * 0.9 + 3.0)) * mix(1.0, form * 1.35, near);
    col = mix(col, vec3(0.62, 0.62, 0.49), rope); gl_FragColor = vec4(col * lit * uLit, a * mix(0.86, 0.96, near));
    #include <fog_fragment>
  }`;

export class Nets {
  constructor(scene, nets) {
    this.group = new THREE.Group(); scene.add(this.group); this.nets = [];
    const time = (this.time = { value: 0 }), solid = std({ color: 0xffffff, vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }, {
      key: 'netfloat_rig', caustics: 0.35, vertexHead: `attribute float aSway;\n${GLSL_SWELL}${MOVE}`,
      vertexTransform: /* glsl */ `{ vec3 w = (modelMatrix * vec4(position, 1.0)).xyz; transformed += netMove(position, w); transformed.xz += aSway * aSway * 0.11 * vec2(sin(uTime * 1.1 + position.x * 2.7 + position.y * 5.0), cos(uTime * 0.9 + position.x * 3.1 + position.y * 4.0)); }`,
    });
    this.lit = { value: 1 };
    nets.forEach((N, i) => {
      const mat = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: true, vertexShader: VERT, fragmentShader: FRAG, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uSeed: { value: i * 1.7 + 0.4 }, uH: { value: N.h } }]) });
      mat.uniforms.uTime = time; mat.uniforms.uLit = this.lit;
      const plane = new THREE.Mesh(sheet(N), mat); plane.renderOrder = 6; const rig = new THREE.Mesh(rigging(N, 77 + i * 13), solid);
      const one = new THREE.Group(); one.position.set(N.x, 0, N.z); one.add(plane, rig); this.group.add(one); this.nets.push({ ...N, plane, one });
    });
    this.setVisible(false);
  }
  setVisible(v) { this.group.visible = v; this.visible = v; }
  // says which net she is in, or null
  update(dt, time, player, cam = null) {
    this.time.value = time; if (!this.visible) return null; const p = player.pos;
    this.lit.value = lerp(0.3, 1, U.uDay.value);
    for (const N of this.nets) { const c = cam || p; N.one.visible = Math.hypot(Math.max(0, Math.abs(c.x - N.x) - N.w / 2), c.z - N.z) < FAR; }
    for (const N of this.nets) if (Math.abs(p.z - N.z) < player.size * 0.4 + 0.4 && Math.abs(p.x - N.x) < N.w / 2 && p.y > -N.h && p.y < 0.5) return N;
    return null;
  }
}
