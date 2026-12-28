// A nest being dug, filled and closed: a real hole in the sand with a flask of damp sand under it, the eggs that lie in it, and the sand that runs
// back in over them. The beach itself is not cut: whatever lies below the rim is seen only through the mouth of the hole, and is given the depth
// of the mouth (nestDepth, world/eggs.js), so she and all that stands before it still hide it, on every tier. What she throws up round it, and the
// soft swelling that is left when it is closed, is the beach's own sand: it is pressed into the map of the tracks (world/sand.js), so it has the
// beach's grain, its light and no edge anywhere. Built behind the title by creatures/patrol.js, moved by chapters/laying.js
import * as THREE from 'three';
import { beachY } from './terrain.js';
import { SAND, GLSL_SAND } from './sand.js';
import { NEST, GLSL_NEST } from './eggs.js';
import { std } from '../core/shared.js';
import { clamp, lerp, mulberry32, smoothstep, TAU } from '../core/util.js';

export const MOUTH = 0.4, DEEP = 1.1, EGG = 0.07, MOST = 170;
// how wide the flask is, by how deep (both as shares: 0 the mouth, 1 the floor)
const SHAPE = [[0, 1], [0.08, 0.95], [0.2, 0.99], [0.4, 1.16], [0.62, 1.27], [0.8, 1.18], [0.92, 0.86], [1, 0]];
export function wide(s) {
  s = clamp(s, 0, 1); let i = 1; while (i < SHAPE.length - 1 && SHAPE[i][0] < s) i++;
  const [a, ra] = SHAPE[i - 1], [b, rb] = SHAPE[i], k = (s - a) / (b - a); return MOUTH * lerp(ra, rb, i === SHAPE.length - 1 ? 1 - Math.sqrt(Math.max(0, 1 - k * k)) : smoothstep(0, 1, k) * 0.5 + k * 0.5);
}
// Where each egg comes to rest: dropped one after the other into the middle, rolling off those before it and along the wall. The same in every
// window and every life. (x, z from the middle of the hole, y from its rim)
let heap = null;
export function places() {
  if (heap) return heap;
  heap = []; const rnd = mulberry32(118), r = EGG, D = r * 1.94;
  for (let i = 0; i < MOST; i++) {
    const a = rnd() * TAU, q = Math.sqrt(rnd()) * 0.17, e = { x: Math.cos(a) * q, y: -0.1, z: Math.sin(a) * q };
    for (let k = 0, low = 0, still = 0; k < 280 && still < 26; k++) {
      e.y -= still > 13 ? 0.002 : 0.02; // (at rest at last, so that no two lie in each other)
      for (let it = 0; it < 6; it++) {
        for (const o of heap) { const dx = e.x - o.x, dy = e.y - o.y, dz = e.z - o.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 < D * D) { const d = Math.sqrt(d2) || 1e-4, m = (D - d) / d; e.x += dx * m + (rnd() - 0.5) * 1e-3; e.y += dy * m; e.z += dz * m + (rnd() - 0.5) * 1e-3; } }
        if (e.y < -DEEP + r) e.y = -DEEP + r;
        const h = Math.hypot(e.x, e.z), w = Math.max(0.02, wide(-e.y / DEEP) - r * 0.9); if (h > w) { e.x *= w / h; e.z *= w / h; }
      }
      if (still < 14 && e.y < low - 0.002) { low = e.y; still = 0; } else still++;
    }
    heap.push(e);
  }
  return heap;
}
// heaps of no kind of order, -0.5 to 0.5 (sines lay across the sand in stripes)
const at2 = (i, j) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h) - 0.5; };
function lump(x, z) { const i = Math.floor(x), j = Math.floor(z), u = smoothstep(0, 1, x - i), v = smoothstep(0, 1, z - j); return lerp(lerp(at2(i, j), at2(i + 1, j), u), lerp(at2(i, j + 1), at2(i + 1, j + 1), u), v); }
// how high n of them stand in the hole (from the rim, below it)
export function heapTop(n) { let y = -DEEP; const H = places(); for (let i = 0; i < Math.min(n, MOST); i++) y = Math.max(y, H[i].y); return y + EGG; }

const HEAD = /* glsl */ `
  #define SAND_TEX(t, uvw, dx, dy) textureGrad(t, uvw, dx, dy)
  ${GLSL_SAND}
  ${GLSL_NEST}
  uniform sampler2D uGrain; uniform float uGrainS; uniform vec2 uFill;
  varying float vK; vec2 gN2 = vec2(0.0); float gA2 = 1.0, gLit = 1.0;`;
// (vK 1: the wall and the floor of the hole, 2: the sand that comes back in. uFill: how far it has come, and whether any is running just now)
const DIFFUSE = /* glsl */ `{
  // (the mouth closes over it before it is quite done: what stands a little over the rim beside it was a pale splinter on the beach, as long as she rested there)
  if (vK > 1.5 && vWPos.y > uNest.y && distance(vWPos.xz, uNest.xz) > uNest.w) discard;
  nestDepth(vWPos);
  vec2 rel = vWPos.xz - uNest.xz, sp = vWPos.xz; float dp = max(0.0, uNest.y - vWPos.y), ang = atan(rel.y, rel.x);
  bool wall = vK < 1.5; if (wall) sp = uNest.xz + vec2(ang * 0.45, vWPos.y * 1.2);
  SandS sd = sandEval(sp, 1.0, dFdx(sp), dFdy(sp));
  // (the wall is wrapped round, the floor is laid flat: wrapped, its grain ran together in the middle like the rays of a paper cup)
  if (wall) { vec2 fp = vWPos.xz, fx = dFdx(fp), fy = dFdy(fp); float fl = smoothstep(0.3, 0.7, abs(normalize((vec4(vNormal, 0.0) * viewMatrix).xyz).y)); if (fl > 0.0) { SandS fs = sandEval(fp, 1.0, fx, fy); sd.col = mix(sd.col, fs.col, fl); sd.ao = mix(sd.ao, fs.ao, fl); sp = mix(sp, fp, step(0.5, fl)); } }
  vec3 c = sd.col * (0.93 + 0.14 * fbm2(sp * 0.08)); gN2 = sd.n; gA2 = sd.ao;
  // dry sand running down: over the wall in thin streams, and on toward the middle over what lies there already
  float run = 0.0;
  if (uFill.y > 0.001) {
float ua = abs(ang) + 0.25 * sin(ang), rr = length(rel), along = wall ? dp * 2.2 : rr * -3.0, st = vnoise(vec2(ua * 9.0 + 1.5 * vnoise(sp * 6.0), along * 1.6 - uTime * 1.8)), gr = wall ? vnoise(vec2(ua * 40.0, along * 13.0 - uTime * 7.0)) : vnoise(sp * 34.0 + rel / max(rr, 0.02) * uTime * 2.0);
    // (in thin streams only near the wall. Drawn on to the middle they met there like the spokes of a wheel)
    run = smoothstep(0.42, 0.78, st * 0.75 + gr * 0.35) * uFill.y * (0.35 + 0.65 * smoothstep(0.3, 0.7, vnoise(vec2(ua * 2.3, uTime * 0.6)))) * (wall ? smoothstep(0.95, 0.2, dp) : smoothstep(0.2, 0.4, rr) * 0.6);
    if (!wall) run = max(run, uFill.y * 0.5 * smoothstep(0.5, 0.8, vnoise(sp * 11.0 - normalize(rel + 1e-4) * uTime * 0.5) * 0.7 + vnoise(sp * 37.0) * 0.3));
  }
  // (what comes from below is damp and darker. What falls back is a mixture, and at the top it is the dry sand of the beach)
  // (and the uppermost hand of the wall is the beach itself, dry and crumbling: damp up to the very edge it was a cut through clay)
  float wet = wall ? (1.0 - 0.75 * run) * smoothstep(0.02, 0.17, dp + 0.11 * (vnoise(sp * 15.0) - 0.5)) : (0.35 + 0.5 * smoothstep(0.3, 0.7, vnoise(sp * 7.0 + 2.0) * 0.7 + vnoise(sp * 19.0) * 0.3)) * (1.0 - 0.8 * run) * mix(1.0, 0.25, smoothstep(0.55, 1.0, uFill.x));
  c *= mix(vec3(1.0), vec3(0.62, 0.57, 0.50), wet);
  gN2 *= 0.3; // (what has just fallen has no ripples of the wind yet, and the wall has none either)
  if (wall) {
    // she scoops it out a flipper full at a time: hollows and crumbs, and no wall as smooth as a cup
    vec3 q = vWPos - uNest.xyz; vec2 on = normalize(rel + 1e-5); on *= on; float e = 0.012;
    #define LUMPS(p) (vnoise((p) * 8.0) * 0.05 + vnoise((p) * 21.0 + 3.0) * 0.022 + vnoise((p) * 47.0 + 9.0) * 0.008)
    // (from the side it faces: x and y, or z and y)
    vec2 a = q.xy + 5.0, b = q.zy + 9.0; float ha = LUMPS(a), hb = LUMPS(b), across = mix((LUMPS(a + vec2(e, 0.0)) - ha) * sign(-rel.y), (LUMPS(b + vec2(e, 0.0)) - hb) * sign(rel.x), on.x), up = mix(LUMPS(a + vec2(0.0, e)) - ha, LUMPS(b + vec2(0.0, e)) - hb, on.x);
    gN2 += vec2(across, up) / e; float h = mix(ha, hb, on.x) / 0.08; c *= 0.8 + 0.4 * h; gA2 *= 0.75 + 0.5 * h;
  }
  // (the light comes in through the mouth, so only as deep as it slants. On Low nothing else says so: one half of the wall was lit down to the floor, with an edge like a fold)
  { vec3 L = normalize(uSunDir); float w = max(uNest.w, 0.396); gLit = 1.0 - 0.9 * smoothstep(w * 1.02, w * 1.3, distance(vWPos.xz + L.xz * dp / max(L.y, 0.06), uNest.xz) + 0.07 * (vnoise(sp * 9.0) - 0.5)); }
  // single grains, as on the beach round it
  { float gk = smoothstep(3.2, 0.5, length(cameraPosition - vWPos) / uSandK); vec4 g = texture(uGrain, sp / uGrainS), g3 = texture(uGrain, (SAND_R * sp.yx) / (uGrainS * 2.6) + 0.57); c *= mix(1.0, (0.5 + 0.7 * g.b) * (0.8 + 0.3 * g3.b), gk); gN2 += ((g.rg * 2.0 - 1.0) * 0.5 + (g3.rg * 2.0 - 1.0).yx * 0.3) * gk; gA2 *= mix(1.0, 0.72 + 0.34 * g.b, gk); }
  gA2 *= mix(1.0, wall ? 0.42 : 0.45, smoothstep(0.0, wall ? 0.9 : 0.7, dp)); c *= mix(1.0, 0.72, smoothstep(0.0, 0.7, dp)) * mix(1.0, 0.45 + 0.55 * gMouth, smoothstep(0.06, 0.3, dp));
  diffuseColor.rgb = c;
}`;

export class NestKit {
  constructor(game) {
    this.game = game; const S = game.scene; this.run = { value: new THREE.Vector2(0, 0) };
    // (seen from both sides, but the normals of the shapes are right whichever way a triangle is wound: faceDirection is taken back again)
    this.mat = std({ color: 0xffffff, roughness: 0.96 }, {
      key: 'nestsand', caustics: 0, uniforms: { ...SAND, uNest: NEST, uFill: this.run }, vertexHead: 'attribute float aK; varying float vK;', vertexTransform: 'vK = aK;', fragHead: HEAD, fragDiffuse: DIFFUSE,
      fragNormal: `normal *= faceDirection; if (vK > 1.5) { vec3 nWd = normalize((vec4(normal, 0.0) * viewMatrix).xyz); nWd = normalize(vec3(nWd.x + gN2.x * nWd.y, nWd.y, nWd.z + gN2.y * nWd.y)); normal = normalize((viewMatrix * vec4(nWd, 0.0)).xyz); }
        else { vec3 nWd = normalize((vec4(normal, 0.0) * viewMatrix).xyz), t = normalize(vec3(uNest.z - vWPos.z, 0.0, vWPos.x - uNest.x) + 1e-5); nWd = normalize(nWd - t * gN2.x - normalize(cross(nWd, t) + 1e-5) * sign(dot(cross(nWd, t), vec3(0.0, 1.0, 0.0)) + 1e-4) * gN2.y); normal = normalize((viewMatrix * vec4(nWd, 0.0)).xyz); }`,
      fragAO: 'reflectedLight.indirectDiffuse *= gA2; reflectedLight.directDiffuse *= mix(1.0, gA2, 0.6) * gLit; reflectedLight.directSpecular *= gLit; reflectedLight.indirectSpecular *= gA2;',
    });
    const kind = (g, k) => { g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); g.deleteAttribute('uv'); return g; };
    const add = (g) => { const m = new THREE.Mesh(g, this.mat); m.visible = false; m.frustumCulled = false; m.receiveShadow = true; m.userData.shadowDone = true; S.add(m); return m; };
    // the flask, seen from inside
    const L = []; for (let i = 0; i <= 22; i++) L.push(new THREE.Vector2(Math.max(1e-4, wide(i / 22)), -DEEP * (i / 22)));
    const flask = new THREE.LatheGeometry(L, 36), P = flask.attributes.position, N = flask.attributes.normal, rnd = mulberry32(5);
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), h = Math.hypot(x, z) || 1, nx = N.getX(i), nz = N.getZ(i); if (nx * x + nz * z > 0) N.setXYZ(i, -nx, Math.abs(N.getY(i)), -nz); const k = 1 + 0.035 * Math.sin(Math.atan2(z, x) * 5 + P.getY(i) * 9); P.setX(i, x * (h > 0.01 ? k : 1)); P.setZ(i, z * (h > 0.01 ? k : 1)); }
    this.mat.side = THREE.DoubleSide;
    this.flask = add(kind(flask, 1));
    // the sand that comes back in: round, as wide as the wall is where it lies, and moved as it rises (fillTo)
    const C = 44, E = 10, fp = new Float32Array((C + 1) * (E + 1) * 3), fi = []; this.fan = { C, E };
    for (let i = 0; i < C; i++) for (let j = 0; j < E; j++) { const p = i * (E + 1) + j; fi.push(p, p + 1, p + E + 1, p + 1, p + E + 2, p + E + 1); }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3).setUsage(THREE.DynamicDrawUsage)); fg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(fp.length), 3).setUsage(THREE.DynamicDrawUsage)); fg.setIndex(fi);
    this.fill = add(kind(fg, 2));
    // a tear, for the salt
    this.tear = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 vN; void main(){ vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vN; void main(){ vec3 n = normalize(vN); float r = 1.0 - max(n.z, 0.0), h = smoothstep(0.86, 0.97, dot(n, normalize(vec3(-0.4, 0.6, 0.7)))); gl_FragColor = vec4(vec3(0.55, 0.66, 0.78) * (0.10 + 0.55 * r * r) + vec3(0.9) * h, 1.0); }' }));
    this.tear.visible = false; this.tear.userData.shadowDone = true; S.add(this.tear);
    this.pos = new THREE.Vector3(); this.on = false; this.fall = []; this.dug = 0; this.cover = 0; this.n = 0; this.heap = null; this.its = null; this.at = new THREE.Vector3();
    places();
  }

  // the highest sand round a point: the rim lies on it
  ground(x, z) { let y = beachY(x, z); for (let i = 0; i < 10; i++) y = Math.max(y, beachY(x + Math.cos(i * 0.628) * MOUTH * (i & 1 ? 1 : 0.55), z + Math.sin(i * 0.628) * MOUTH * (i & 1 ? 1 : 0.55))); return y + 0.008; }

  place({ pos, yaw = 0 }) {
    this.clear(); this.on = true; this.pos.set(pos.x, this.ground(pos.x, pos.z), pos.z); this.yaw = yaw; this.heap = { x: pos.x, z: pos.z, yaw, swept: 0, high: 0, shut: 0, top: 0 };
    for (const m of [this.flask, this.fill]) { m.position.copy(this.pos); m.rotation.y = yaw; } this.setDig(0);
  }

  // ---- the beach's own sand round a nest h, a little of it at a time: what is thrown up comes down over the old prints there and lies round the hole
  pile(h, k) {
    const M = this.game.tracks && this.game.tracks.map; if (!M || h.shut) return; const w = lerp(0.6, 1, smoothstep(0, 0.45, k));
    for (const n = Math.floor(k * 8 + 0.01); h.swept < n; h.swept++) M.wipe(h.x, h.z, h.yaw, MOUTH * 2.7 * w, 0.32, 0.32, h.swept < 5, 4.2);
    if (k > h.high + 0.02 || (k >= 1 && h.high < 1)) { h.high = k; M.stamp(h.x, h.z, h.yaw, MOUTH * 3 * w, MOUTH * 3 * w, 0.075 * k, 0.12 + 0.88 * k, 5, 4.2); }
  }
  // ... and it goes back in again (c: 0 to 1), until there is only a soft swelling where the hole was
  level(h, c) {
    const M = this.game.tracks && this.game.tracks.map; if (!M) return;
    for (const n = Math.floor(smoothstep(0.3, 0.74, c) * 12 + 0.01); h.shut < n; h.shut++) M.wipe(h.x, h.z, h.yaw, MOUTH * 2.9, 0.3, 0.3, false, 4.2);
    const t = smoothstep(0.66, 1, c); if (t > h.top + 0.03 || (t >= 1 && h.top < 1)) { h.top = t; M.stamp(h.x, h.z, h.yaw, MOUTH * 2.7, MOUTH * 2.7, 0.06 * t, 0.62 * t, 6, 1.7); }
  }

  // (k: 0 smooth sand, 1 a finished nest)
  setDig(k) {
    this.dug = k; const w = lerp(0.45, 1, smoothstep(0, 0.45, k)), d = Math.max(0.02, k) , y = this.ground(this.pos.x, this.pos.z);
    // (her own hollow sinks a little while she digs: the rim goes down with it, and never jumps)
    this.pos.y += clamp(y - this.pos.y, -0.012, 0.012);
    const on = this.on && k > 0.01; NEST.value.set(this.pos.x, this.pos.y, this.pos.z, on ? MOUTH * w * 0.99 : 0);
    this.flask.visible = on; this.flask.position.copy(this.pos); this.flask.scale.set(w, d, w); if (on && this.heap) this.pile(this.heap, k);
  }

  // egg number i (0 the first) falls from there into its place
  layEgg(i, from, at = this.pos) {
    const e = this.game.eggs.list[i], p = places()[i]; if (!e || !p) return;
    e.on = e.deep = true; e.r = EGG * (0.95 + 0.09 * ((i * 0.618) % 1)); e.wob = 0; e.crack = 0; e.sq = 0; e.rot.set(((i * 0.37) % 1) - 0.5, i * 2.4, ((i * 0.71) % 1) - 0.5); e.pos.copy(from);
    this.fall.push({ e, t: 0, a: from.clone(), b: new THREE.Vector3(at.x + p.x, at.y + p.y, at.z + p.z) }); if (at === this.pos) this.n = Math.max(this.n, i + 1);
  }
  // so many of them, lying still
  setCount(n, at = this.pos) { this.fall.length = 0; places().forEach((p, i) => { const e = this.game.eggs.list[i]; if (!e) return; e.on = e.deep = i < n; if (!e.on) return; e.r = EGG * (0.95 + 0.09 * ((i * 0.618) % 1)); e.sq = 0; e.crack = 0; e.pos.set(at.x + p.x, at.y + p.y, at.z + p.z); }); if (at === this.pos) this.n = n; this.game.eggs.sync(this.game.time); }

  // The surface of the sand that has run in, c: 0 none of it, 1 level with the beach. It comes down over the rim, so it stands higher at the wall than
  // in the middle; it closes over the eggs from the outside in, and levels out as it rises
  fillTo(c, n) {
    const top = heapTop(n), a = smoothstep(0, 0.3, c), b = smoothstep(0.24, 1, c), a2 = smoothstep(0.05, 0.38, c), b2 = smoothstep(0.3, 1, c), P = this.fill.geometry.attributes.position, { C, E } = this.fan;
    const wall = lerp(lerp(top - 0.24, Math.min(-0.12, top + 0.13), a), -0.004, b), mid = lerp(lerp(top - 0.3, top + 0.025, a2), -0.012, b2), R = wide(-wall / DEEP) * 1.06, rough = 1 - 0.8 * smoothstep(0.7, 1, c);
    for (let i = 0; i <= C; i++) for (let j = 0; j <= E; j++) {
      const s = j / E, t = ((i % C) / C) * TAU, x = Math.cos(t) * s * R, z = Math.sin(t) * s * R;
      P.setXYZ(i * (E + 1) + j, x, lerp(mid, wall, s ** 1.7) + rough * (0.4 + 0.6 * s) * (0.07 * lump(x * 5.3 + 3, z * 5.3 + c * 2) + 0.03 * lump(x * 12.1 - c * 3, z * 12.1 + 7)), z);
    }
    P.needsUpdate = true; const g = this.fill.geometry; g.computeVertexNormals(); const N = g.attributes.normal; for (let i = 0; i < N.count; i++) if (N.getY(i) < 0) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
    // (the seam where it closes on itself)
    for (let j = 0; j <= E; j++) { const p = j, q = C * (E + 1) + j, x = N.getX(p) + N.getX(q), y = N.getY(p) + N.getY(q), z = N.getZ(p) + N.getZ(q), l = Math.hypot(x, y, z) || 1; N.setXYZ(p, x / l, y / l, z / l); N.setXYZ(q, x / l, y / l, z / l); }
    for (let i = 0, x = 0, y = 0, z = 0; i <= 2 * C + 1; i++) { const p = (i % (C + 1)) * (E + 1); if (i <= C) { x += N.getX(p); y += N.getY(p); z += N.getZ(p); } else { const l = Math.hypot(x, y, z) || 1; N.setXYZ(p, x / l, y / l, z / l); } }
  }
  // the sand comes back: up in the hole over the eggs, and then the beach closes over it. (at: which nest, the one of this window or the other one's)
  setCover(k, h = this.heap, n = this.n, at = this.pos) {
    if (h === this.heap) this.cover = k; if (!h) return; const on = k > 0.004 && k < 1; this.level(h, k);
    this.fill.visible = on; this.flask.visible = k < 1; this.run.value.set(clamp(k / 0.7, 0, 1), smoothstep(0, 0.06, k) * (1 - smoothstep(0.66, 0.9, k)));
    if (on) { this.fill.position.copy(at); this.fillTo(clamp(k / 0.7, 0, 1), n); }
    NEST.value.w = k >= 1 ? 0 : Math.max(0.001, lerp(MOUTH * 0.99, 0, smoothstep(0.68, 0.94, k)));
  }

  // closed at once, whatever stage it was at
  shutNow() { const h = this.heap; if (h && h.high < 1) { h.high = 1; h.swept = 8; } this.setDig(1); this.setCover(1); }

  // The other one's nest, as it looks from here: the sand she throws up, the hole, the eggs in it, the sand that runs back in, and the smooth place when it is
  // closed. q: how far she is with it (chapters/nesting.js, theirNest): k how deep, n how many eggs, c how much of it is covered, from: where they fall from
  other(x, z, q) {
    const G = this.game; if (!q || !(q.k > 0.02)) { this.its = null; if (this.lent) { this.lent = false; this.fall.length = 0; G.eggs.clear(); this.flask.visible = this.fill.visible = false; NEST.value.w = 0; } return; }
    const t = G.time; let h = this.its;
    if (!h || Math.hypot(h.x - x, h.z - z) > 0.05) { h = this.its = { x, z, yaw: 0, swept: 0, high: 0, shut: 0, top: 0, c: 0, n: 0, t, y: this.ground(x, z) }; this.lent = false; if (q.c >= 1) { h.c = 1; this.level(h, 1); } }
    const dt = clamp(t - h.t, 0, 0.1); h.t = t; if (h.c >= 1) return; this.pile(h, q.k); h.c = q.c;
    // (whoever is done watches over it from close by: the hole of her own nest is closed and gone, and lends itself to this one. It was a ring round flat sand)
    const lend = !this.on || this.cover >= 1, M = G.tracks && G.tracks.map, at = this.at.set(x, h.y, z);
    if (lend) {
      const w = lerp(0.45, 1, smoothstep(0, 0.45, q.k)); if (!this.lent) { this.lent = true; h.n = q.n; this.setCount(q.n, at); }
      this.flask.visible = true; this.fill.visible = false; for (const m of [this.flask, this.fill]) m.position.copy(at); this.flask.scale.set(w, Math.max(0.02, q.k), w); NEST.value.set(x, h.y, z, MOUTH * w * 0.99);
      if (h.c < 0.72) while (h.n < q.n) this.layEgg(h.n++, q.from, at); else if (h.n) { h.n = 0; this.fall.length = 0; G.eggs.clear(); }
      this.update(dt);
    }
    // (while her own is open there is only a hollow to see there, pressed into the sand)
    else if (M && !h.c && q.k > (h.pit || 0) + 0.04) { h.pit = q.k; M.stamp(x, z, 0, MOUTH * 1.05, MOUTH * 1.05, q.k, 0, 0); }
    if (h.c > 0) { if (lend) { this.setCover(h.c, h, q.n, at); if (h.c >= 1) this.lent = false; } else this.level(h, h.c); }
  }

  update(dt) {
    if (!this.fall.length && !this.soft) return; let soft = false;
    for (let i = this.fall.length - 1; i >= 0; i--) {
      const f = this.fall[i], e = f.e; f.t += dt; const T = 0.36, k = Math.min(1, f.t / T);
      if (f.t < T) { e.pos.lerpVectors(f.a, f.b, k); e.pos.y = lerp(f.a.y, f.b.y, k * k); soft = true; }
      else { e.pos.copy(f.b); const s = (f.t - T) / 0.42; e.sq = s < 1 ? 0.3 * Math.sin(Math.min(1, s * 1.15) * Math.PI) * (1 - s) : 0; if (s >= 1) this.fall.splice(i, 1); else soft = true; }
    }
    this.soft = soft; this.game.eggs.sync(this.game.time);
  }

  clear() { this.on = this.lent = false; this.fall.length = 0; this.soft = false; this.n = 0; this.dug = this.cover = 0; NEST.value.w = 0; this.run.value.set(0, 0); this.heap = this.its = null; for (const m of [this.flask, this.fill, this.tear]) m.visible = false; }
}
