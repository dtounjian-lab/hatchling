// The way home of the two crabs: a line of pale shells they laid out themselves so as not to get lost, what lies in wait on it,
// and the front door. It is an old teapot, half sunk in the sand, with a scallop for a door.
//
//   W.s(pos)           how far along the way somebody is (units from the start), W.len: all of it
//   W.at(s, v)         that place on the sand
//   the ray            comes round and passes low over the way, on the round's own clock, so both windows see the same one
//   the nurse shark    lies across it asleep until wake()
//   the current        `flow`: streaks across the way, and push(pos, v)
import * as THREE from 'three';
import { swimSolo, M } from '../creatures/sealife.js';
import { std } from '../core/shared.js';
import { addCollider } from '../world/colliders.js';
import { inSight } from '../world/sight.js';
import { part, weld, lathe, toyMaterial } from './treasures.js';
import { clamp, damp, lerp, mulberry32, smoothstep } from '../core/util.js';
import { CRABS as K } from './tune.js';

const TAU = Math.PI * 2, v3 = () => new THREE.Vector3(), _a = v3(), _b = v3(), UP = new THREE.Vector3(0, 1, 0);

// enamel that has been down here for years: cream, blue at the edges, chipped to rust, brown where it ran, green where the sand
// rubs it, pink crusts on its shoulders
const enamel = () => std({ color: 0xffffff, roughness: 0.5, vertexColors: true, envMapIntensity: 0.5 }, {
  key: 'crabsPot', caustics: 0.7, rim: 0.1, vertexHead: 'varying vec3 vP;', vertexTransform: 'vP = position;',
  fragHead: `varying vec3 vP; float eOld, eH; float tri3(vec3 q){ return (fbm2(q.xy) + fbm2(q.yz + 4.1) + fbm2(q.zx + 8.3)) / 3.0; }`,
  fragDiffuse: /* glsl */ `{
    float blue = diffuseColor.r; vec3 q = vP; float n = tri3(q * 2.3), m = tri3(q * 7.0 + 3.0), f = tri3(q * 21.0);
    vec3 c = mix(vec3(0.55, 0.49, 0.35), vec3(0.035, 0.09, 0.14), blue); c *= 0.78 + 0.5 * m;
    float run = vnoise(vec2(atan(q.z, q.x) * 9.0, q.y * 0.9)); c = mix(c, vec3(0.2, 0.13, 0.07), smoothstep(0.58, 0.9, run) * 0.45 * (1.0 - blue));
    vec2 vo = voronoi3(q * 2.6 + m * 0.7); float bad = vo.x + (f - 0.5) * 0.35, spot = smoothstep(0.52, 0.68, n); float chip = smoothstep(0.2, 0.15, bad) * spot, ring = smoothstep(0.34, 0.2, bad) * spot;
    c = mix(c, vec3(0.23, 0.09, 0.03), ring * 0.7); c = mix(c, vec3(0.035, 0.02, 0.014) * (0.7 + f), chip);
    float grown = smoothstep(0.25, 0.62, m + 0.55 - q.y * 0.5 + (n - 0.5) * 0.9) * 0.85, pink = smoothstep(0.56, 0.62, tri3(q * 3.1 + 11.0)) * smoothstep(0.7, 1.3, q.y);
    c = mix(c, vec3(0.1, 0.12, 0.05) * (0.5 + 1.2 * f), grown); c = mix(c, vec3(0.42, 0.21, 0.25) * (0.6 + 0.8 * f), pink * 0.85);
    eOld = max(max(grown, pink), ring); eH = f * (0.35 + 0.65 * max(grown, pink)) - chip * 0.6; diffuseColor.rgb = c;
  }`,
  fragRoughness: 'roughnessFactor = mix(0.32, 0.92, eOld);',
  fragNormal: '{ vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); float h = eH * 0.05; vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1); vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); normal = normalize(abs(det) * normal - g * smoothstep(26.0, 8.0, length(vViewPosition))); }',
});

export class CrabWay {
  constructor(game) {
    this.game = game; const G = this.group = new THREE.Group(); G.name = 'crabs:way'; game.scene.add(G);
    const R = game.reef; this.floor = (x, z) => { const s = R.surface(x, z), r = R.rockY(x, z); return r > s ? r : s; };
    // ---- the way, one place for every unit
    const c = new THREE.CatmullRomCurve3(K.way.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'); this.len = c.getLength(); const n = Math.ceil(this.len);
    this.pts = c.getSpacedPoints(n); for (const p of this.pts) p.y = R.surface(p.x, p.z); this.step = this.len / n;
    this.door = v3().copy(this.pts[n]); this.tan(this.len - 2, _a); this.doorYaw = Math.atan2(-_a.x, -_a.z); // (it looks back along the way)
    this.shells(); this.house(); this.rocks(); this.stream(); this.beasts();
    this.t = 0; this.woke = -1; this.ajar = 0; this.open = 0; this.show(false);
  }
  near(p) { let b = 0, d = 1e9; for (let i = 0; i < this.pts.length; i++) { const q = this.pts[i], e = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (e < d) { d = e; b = i; } } this.off = Math.sqrt(d); return b; }
  s(p) { return this.near(p) * this.step; }
  at(s, v) { const f = clamp(s / this.step, 0, this.pts.length - 1.001), i = Math.floor(f); return v.lerpVectors(this.pts[i], this.pts[i + 1], f - i); }
  tan(s, v) { const i = clamp(Math.floor(s / this.step), 0, this.pts.length - 2); return v.subVectors(this.pts[i + 1], this.pts[i]).setY(0).normalize(); }

  // pale half shells, hollow side down, two by two: anybody who lays out such a line means to come back
  shells() {
    const r = mulberry32(19), L = []; const half = () => { const g = new THREE.SphereGeometry(1, 30, 6, 0, TAU, 0, Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), k = 1 + 0.07 * Math.cos(a * 15) * (1 - y * y), up = 0.44 + 0.03 * Math.cos(a * 15); p.setXYZ(i, x * k * (1 + 0.16 * z), y * up, z * k * 0.86); } g.computeVertexNormals(); return g; };
    for (let s = 1.5; s < this.len - 2.5; s += 1.75) {
      this.at(s, _a); this.tan(s, _b); const q = L.length % 2 ? 1 : -1, x = _a.x - _b.z * q * (0.55 + r() * 0.2), z = _a.z + _b.x * q * (0.55 + r() * 0.2), k = 0.27 + r() * 0.12, y = this.game.reef.surface(x, z);
      L.push(part(half(), (px, py, pz) => { const d = Math.hypot(px, pz), b = Math.sin(d * 21 + k * 40); return d > 0.86 ? '#f7ead6' : b > 0.45 ? '#c99c7c' : b > -0.2 ? '#e6cbb0' : '#f1dcc4'; }, { rough: 0.42, glow: 0.16, scale: [k, k, k], turn: [(r() - 0.5) * 0.4, r() * TAU, (r() - 0.5) * 0.4], at: [x, y + 0.03, z] }));
    }
    this.line = new THREE.Mesh(weld(L), toyMaterial()); this.line.name = 'crabs:shells'; this.line.receiveShadow = true; this.line.userData.shadowDone = true; this.group.add(this.line);
  }

  // the bend: three blocks of the reef's own stone in the gap between two ledges, too high to cross without his saying so
  rocks() {
    const kit = this.game.reef && this.game.reef.kit; if (!kit || !kit.geo.rock_a) return; const F = (x, z) => this.game.reef.surface(x, z), by = {}, balls = [], UPQ = new THREE.Quaternion();
    const lean = new THREE.Quaternion(), ax = new THREE.Vector3(), add = (kind, mat, x, y, z, yaw, sx, sy, tint, tilt = 0) => (by[kind] ||= { mat, L: [] }).L.push([new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), UPQ.setFromAxisAngle(UP, yaw).premultiply(lean.setFromAxisAngle(ax.set(Math.cos(yaw * 3), 0, Math.sin(yaw * 3)), tilt)).clone(), new THREE.Vector3(sx, sy, sx)), tint]);
    for (const [kind, x, z, wide, high, yaw] of K.rocks) {
      const g = kit.size[kind], s = wide / Math.max(g.x, g.z), sy = high / g.y / 0.8, y = Math.min(F(x + wide * 0.3, z), F(x - wide * 0.3, z), F(x, z + wide * 0.3), F(x, z - wide * 0.3)) - high * 0.2; add(kind, kit.mat.rock, x, y, z, yaw, s, sy, [0.98, 0.94, 0.86], 0.16);
      const r = wide * 0.4, top = y + high * 1.2; balls.push(addCollider(x, top - high * 0.62, z, r, (high * 0.6) / r), addCollider(x, y + high * 0.3, z, r * 1.08, 0.8));
      // (one stone alone looks like an egg: what broke off it lies against it)
      for (const [a, k, w, h, d] of [[yaw + 1.3, 'rock_c', 0.66, 0.62, 0.36], [yaw + 3.5, 'rock_a', 0.5, 0.44, 0.42], [yaw + 5.0, 'rock_c', 0.38, 0.22, 0.52]]) { const px = x + Math.sin(a) * wide * d, pz = z + Math.cos(a) * wide * d; if (this.near(_a.set(px, 0, pz)) && this.off < 1.9 + wide * w * 0.4) continue; const q = kit.size[k], ww = (wide * w) / Math.max(q.x, q.z); add(k, kit.mat.rock, px, F(px, pz) - high * h * 0.25, pz, a * 1.7, ww, (high * h) / q.y / 0.75, [0.92, 0.9, 0.84], 0.12); }
      // (somebody lives at its foot)
      for (const [a, k, w, c] of [[yaw + 0.6, 'sea_fan_purple', 1.7, [0.42, 0.34, 0.44]], [yaw + 2.7, 'sponge_barrel', 1.0, [0.5, 0.36, 0.28]], [yaw + 4.6, 'sea_fan_purple', 1.25, [0.46, 0.36, 0.42]]]) { if (!kit.geo[k]) continue; const d = wide * 0.46, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; if (this.near(_a.set(px, 0, pz)) && this.off < 1.7) continue; add(k, kit.mat.soft, px, F(px, pz) - 0.12, pz, a, w * M, w * M, [c[0], c[1] + (k === 'sea_fan_purple' ? 8 : 0), c[2]]); }
    }
    // (as they are drawn, for her and for the lens: solids.js)
    if (this.game.solids) for (const k of ['rock_a', 'rock_c']) if (by[k]) this.game.solids.also(k, by[k].L.map(([m]) => m), k === 'rock_a' ? balls : []);
    for (const k in by) {
      const { mat, L } = by[k], g = new THREE.BufferGeometry(), src = kit.geo[k]; for (const a in src.attributes) g.setAttribute(a, src.attributes[a]); g.setIndex(src.index); const ai = new Float32Array(L.length * 4), m = new THREE.InstancedMesh(g, mat, L.length);
      L.forEach(([mx, t], i) => { m.setMatrixAt(i, mx); ai.set([t[0], t[1], t[2], 150], i * 4); }); g.setAttribute('aInst', new THREE.InstancedBufferAttribute(ai, 4)); m.name = 'crabs:' + k; m.frustumCulled = false; m.receiveShadow = true; m.userData.shadowDone = true; m.userData.shadowCast = 0; this.group.add(m);
    }
  }

  house() {
    const H = this.home = new THREE.Group(); H.position.copy(this.door); H.rotation.y = this.doorYaw; this.tan(this.len - 1, _a); H.position.addScaledVector(_a, 1.3); H.position.y = Math.max(this.floor(H.position.x, H.position.z), this.floor(H.position.x - _a.x * 2.2, H.position.z - _a.z * 2.2)) - 0.4; this.group.add(H);
    addCollider(H.position.x, H.position.y + 1.2, H.position.z, 1.6, 0.95);
    const r = mulberry32(5);
    const spout = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[1.5, 0.95, 0], [2.15, 1.15, 0], [2.45, 1.75, 0], [2.75, 2.35, 0], [3.0, 2.5, 0]].map((p) => new THREE.Vector3(...p))), 44, 0.24, 26, false), sp = spout.attributes.position; for (let i = 0; i < sp.count; i++) { const j = Math.floor(i / 27) / 44, k = lerp(1.45, 0.72, j); const c = spout.parameters.path.getPointAt(Math.min(1, j)); sp.setXYZ(i, c.x + (sp.getX(i) - c.x) * k, c.y + (sp.getY(i) - c.y) * k, c.z + (sp.getZ(i) - c.z) * k); } spout.computeVertexNormals();
    const ear = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-1.45, 2.05, 0], [-2.2, 2.3, 0], [-2.6, 1.7, 0], [-2.3, 1.05, 0], [-1.7, 0.85, 0]].map((p) => new THREE.Vector3(...p))), 40, 0.13, 14, false);
    // (many rings, so the rust and the crusts have somewhere to sit)
    const round = (pts, n, seg) => { const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal').getSpacedPoints(n); return lathe(c.map((p) => [Math.max(0, p.x), p.y]), seg); };
    const pot = round([[0, 0], [1.1, 0.02], [1.5, 0.35], [1.75, 0.9], [1.78, 1.3], [1.6, 1.85], [1.2, 2.25], [0.98, 2.38]], 44, 120), rim = round([[0.97, 2.36], [1.0, 2.44], [1.09, 2.5], [1.04, 2.56]], 6, 60);
    const lid = round([[1.02, 2.54], [0.95, 2.62], [0.7, 2.78], [0.34, 2.92], [0.12, 2.96]], 16, 80), knob = round([[0.12, 2.95], [0.1, 3.02], [0.21, 3.12], [0.2, 3.24], [0, 3.3]], 12, 30);
    const P0 = pot.parameters.points, wide = (y) => { for (let i = 1; i < P0.length; i++) if (P0[i].y >= y) return lerp(P0[i - 1].x, P0[i].x, clamp((y - P0[i - 1].y) / Math.max(1e-4, P0[i].y - P0[i - 1].y), 0, 1)); return 1; }, on = (x, y, out = 0) => Math.sqrt(Math.max(0.01, wide(y) ** 2 - x * x)) + out; // (how wide the pot is at a height, so what sits on it follows its belly)
    const DY = 0.74, dark = new THREE.RingGeometry(0.001, 0.72, 30, 7, -0.3, Math.PI + 0.6); { const p = dark.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + DY; p.setXYZ(i, p.getX(i), y, on(p.getX(i), y, 0.022)); } dark.computeVertexNormals(); }
    const L = [
      // the doorway: a ring of small cockles pressed into the pot, and dark behind it
      part(dark, '#0a0705', { rough: 1 })];
    for (let i = 0; i < 17; i++) { const a = -0.38 + (i / 16) * (Math.PI + 0.76), x = Math.cos(a) * 0.79, y = DY + Math.sin(a) * 0.79; L.push(part(new THREE.SphereGeometry(0.12, 9, 7), () => (i % 2 ? '#d8c8a8' : '#b98f76'), { rough: 0.5, at: [x, y, on(x, y, 0.02)], scale: [1, 1, 0.7] })); }
    for (let i = 0; i < 46; i++) { const a = r() * TAU, y = 0.5 + r() * r() * 1.5, rr = y < 0.9 ? 1.5 + (y - 0.35) * 0.45 : y < 1.3 ? 1.76 : 1.78 - (y - 1.3) * 0.36, s = 0.05 + r() * 0.07; if (Math.cos(a) > 0.55 && y < 2) continue; L.push(part(new THREE.CylinderGeometry(s * 0.45, s, s * 0.8, 7, 1).rotateX(Math.PI / 2), i % 3 ? '#cfc7b2' : '#a79f8c', { rough: 0.9, turn: [0, a, 0], at: [Math.sin(a) * rr, y, Math.cos(a) * rr] })); }
    // the window, with a light on: he is never sure he will find it again. A mat, two pebbles, a pot of weed
    L.push(part(new THREE.CircleGeometry(0.24, 20), '#ffc868', { glow: 1.6, turn: [-0.12, 0.72, 0], at: [1.17, 1.62, 1.24] })); L.push(part(new THREE.TorusGeometry(0.25, 0.05, 8, 22), '#d8c8a8', { rough: 0.5, turn: [-0.12, 0.72, 0], at: [1.17, 1.62, 1.24] }));
    for (const [w, h] of [[0.42, 0.03], [0.03, 0.42]]) L.push(part(new THREE.BoxGeometry(w, h, 0.03), '#d8c8a8', { rough: 0.5, turn: [-0.12, 0.72, 0], at: [1.18, 1.62, 1.26] }));
    L.push(part(new THREE.CylinderGeometry(0.62, 0.66, 0.05, 22), (x, y, z) => (Math.floor(Math.hypot(x, z) * 9) % 2 ? '#a98a56' : '#8d6f42'), { rough: 1, at: [0, 0.46, 2.55], scale: [1.25, 1, 0.8] }));
    for (const q of [-1, 1]) { L.push(part(lathe([[0, 0], [0.17, 0], [0.23, 0.3], [0.26, 0.31], [0.24, 0.35], [0.19, 0.33], [0, 0.3]], 16), '#b45a34', { rough: 0.8, at: [q * 1.15, 0.42, 2.1] })); for (let i = 0; i < 7; i++) { const a = r() * TAU, h = 0.35 + r() * 0.4; L.push(part(new THREE.ConeGeometry(0.035, h, 5).translate(0, h / 2, 0), i % 2 ? '#5c7d2f' : '#7c9a3c', { rough: 0.7, turn: [Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35], at: [q * 1.15, 0.72, 2.1] })); } }
    const E = weld([part(pot, '#000'), part(rim, '#fff'), part(lid, '#000'), part(knob, '#fff'), part(spout, '#000'), part(ear, '#fff')]); // (white: where the enamel is blue)
    for (const g of [weld(L), E]) { const m = new THREE.Mesh(g, g === E ? enamel() : toyMaterial()); m.rotation.set(0.02, 0, 0.035); m.castShadow = m.receiveShadow = true; m.name = 'crabs:pot'; H.add(m); }
    // the scallop: ribbed, hinged at its left
    const seg = 44, rows = 9, P = [], I = []; for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const a = -0.3 + (i / seg) * (Math.PI + 0.6), u = j / rows, rib = Math.cos((i / seg) * Math.PI * 22), rad = 0.74 * u * (1 + 0.03 * rib * u); P.push(Math.cos(a) * rad, Math.sin(a) * rad, 0.15 * Math.sqrt(1 - u * u * 0.98) + 0.022 * rib * u); if (j < rows && i < seg) { const o = j * (seg + 1) + i; I.push(o, o + seg + 1, o + 1, o + 1, o + seg + 1, o + seg + 2); } }
    const fan = new THREE.BufferGeometry(); fan.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fan.setIndex(I); fan.computeVertexNormals(); const back = fan.clone(); { const ix = back.index.array; for (let i = 0; i < ix.length; i += 3) { const q = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = q; } back.computeVertexNormals(); }
    const tint = (x, y) => { const d = Math.hypot(x, y) / 0.74; return Math.floor(d * 5) % 2 ? '#a8644a' : '#cf9f80'; };
    this.leaf = new THREE.Group(); this.leaf.position.set(-0.7, DY - 0.01, wide(DY) + 0.02); this.leaf.rotation.y = -0.1; H.add(this.leaf); const M2 = new THREE.Mesh(weld([part(fan, tint, { rough: 0.35 }), part(back, '#d9c4b2', { rough: 0.3 }), part(new THREE.SphereGeometry(0.06, 10, 8), '#c9a24a', { rough: 0.25, metal: 0.7, at: [0.48, 0.12, 0.2] })]), toyMaterial()); M2.position.set(0.72, -0.02, 0); M2.castShadow = M2.receiveShadow = true; this.leaf.add(M2);
  }
  // outside the door, in the world (z: how far out from it, x: to its left)
  step_(x, z, v) { v.set(x, 0, z).applyAxisAngle(UP, this.doorYaw).add(this.home.position); v.y = this.floor(v.x, v.z); return v; }

  // ---------------------------------------------------------------- the current across the way
  stream() {
    const F = K.flow, mid = (F.from + F.to) / 2; this.at(mid, (this.fc = v3())); this.tan(mid, _a); this.fd = new THREE.Vector3(-_a.z, 0, _a.x).multiplyScalar(F.side); this.ft = _a.clone(); this.fl = (F.to - F.from) / 2;
    const N = 54, S = 10, P = [], A = [], I = [], r = mulberry32(3); for (let k = 0; k < N; k++) { const along = (r() * 2 - 1) * this.fl, h = 0.35 + r() * 4.2, ph = r(), len = 1.8 + r() * 3; for (let j = 0; j <= S; j++) for (const q of [-1, 1]) { P.push(along, h, j / S); A.push(q, ph, len, r()); } for (let j = 0; j < S; j++) { const o = k * (S + 1) * 2 + j * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(I);
    this.su = { uT: { value: 0 }, uD: { value: this.fd }, uA: { value: this.ft }, uC: { value: this.fc }, uV: { value: F.push * 3.4 } };
    this.streaks = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.su, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `attribute vec4 aS; uniform float uT, uV; uniform vec3 uD, uA, uC; varying float vA, vQ;
        void main(){ float W = 26.0, u = fract(aS.y + uT * uV / W), x = (u - 0.5) * W - position.z * aS.z; vec3 p = uC + uA * position.x + uD * x; p.y += position.y + 0.28 * sin(x * 0.7 + aS.y * 40.0) + 0.1 * sin(x * 1.9 + aS.y * 17.0);
          vA = smoothstep(0.0, 0.18, u) * smoothstep(1.0, 0.8, u) * sin(position.z * 3.1416); vQ = aS.x; vec4 mv = viewMatrix * vec4(p, 1.0); vA *= smoothstep(48.0, 22.0, -mv.z) * smoothstep(1.2, 4.0, -mv.z); mv.y += aS.x * 0.028; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'varying float vA, vQ; void main(){ float a = vA * (1.0 - vQ * vQ) * 0.42; gl_FragColor = vec4(vec3(0.72, 0.95, 1.0) * a, a); }' }));
    this.streaks.frustumCulled = false; this.streaks.renderOrder = 4; this.streaks.name = 'crabs:current'; this.group.add(this.streaks);
  }
  // how strongly the water pushes here (0..1), and where to
  push(p) { _a.copy(p).sub(this.fc); const u = Math.abs(_a.dot(this.ft)) / this.fl, w = Math.abs(_a.dot(this.fd)); return smoothstep(1, 0.7, u) * smoothstep(13, 9, w); }

  // ---------------------------------------------------------------- the ray and the shark
  beasts() {
    const kit = this.game.fish && this.game.fish.kit; this.ray = this.shark = null; if (!kit) return;
    const solo = (id, size) => { const b = swimSolo(kit, id); b.mesh.scale.setScalar(M * size); b.mesh.rotation.order = 'YXZ'; b.look.set(0.4, 1, 0, 0); b.mesh.frustumCulled = false; b.mesh.name = `crabs:${id}`; this.group.add(b.mesh); return b; };
    this.ray = solo('manta', 0.78); this.shark = solo('nurse', 1.05); this.rp = v3(); this.sp = v3(); this.ph = 0; this.sph = 0;
    // (her circle crosses the way at right angles where it touches it)
    this.at(K.ray.s, _a); this.tan(K.ray.s, _b); this.rc = v3().copy(_a).addScaledVector(_b, K.ray.r); this.ra = Math.atan2(_a.x - this.rc.x, _a.z - this.rc.z);
    this.at(K.shark.s, _a); this.tan(K.shark.s, _b); this.bed = v3().set(_a.x - _b.z * K.shark.off, 0, _a.z + _b.x * K.shark.off); this.bedYaw = Math.atan2(_b.x, _b.z) + 1.15; { const sx = Math.sin(this.bedYaw) * 1.5, sz = Math.cos(this.bedYaw) * 1.5, a = this.floor(this.bed.x + sx, this.bed.z + sz), b = this.floor(this.bed.x - sx, this.bed.z - sz); this.bed.y = Math.max((a + b) / 2, this.floor(this.bed.x, this.bed.z)); this.bedTilt = Math.atan2(b - a, 3); } this.out = v3().set(-_b.z, 0, _b.x).multiplyScalar(-Math.sign(K.shark.off || 1));
  }
  // t: the round's clock (or the sea's own, when nobody plays)
  rayAt(t, v) { const a = this.ra + ((t - K.ray.first) / K.ray.every) * TAU; v.set(this.rc.x + Math.sin(a) * K.ray.r, 0, this.rc.z + Math.cos(a) * K.ray.r); this.rayYaw = a + Math.PI / 2; const low = Math.cos(((t - K.ray.first) / K.ray.every) * TAU); v.y = this.floor(v.x, v.z) + lerp(8.5, K.ray.low, smoothstep(0.1, 0.95, low)); return v; }
  wake() { if (this.woke >= 0) return false; this.woke = 0; return true; }
  reset() { this.woke = -1; this.ajar = this.open = 0; }
  // (the current runs only while they play: a stream that does not push would be a lie)
  // (four balls along the way hold all of it)
  inSight(game) {
    if (!this.balls) { const n = this.pts.length, q = 4; this.balls = Array.from({ length: q }, (_, i) => { const b = new THREE.Box3().setFromPoints(this.pts.slice(Math.floor((i * n) / q), Math.floor(((i + 1) * n) / q) + 1)); return b.getBoundingSphere(new THREE.Sphere()); }); }
    for (const b of this.balls) if (inSight(game, b, 14)) return true;
    return false;
  }
  show(on, play = false) { this.group.visible = on; this.streaks.visible = play; }

  update(dt, t, time) {
    if (!this.group.visible) return; this.su.uT.value = time % 1000;
    this.open = damp(this.open, this.ajar, 6, dt); this.leaf.rotation.y = -0.1 - this.open * 1.75;
    if (!this.ray) return;
    const R = this.ray, p = this.rayAt(t, this.rp); this.ph += dt * TAU * 0.3; R.mesh.position.copy(p); R.mesh.rotation.set(0, this.rayYaw, 0.32); R.swim.set(this.ph, 1, 0.12, 0.1);
    const S = this.shark, m = S.mesh; if (this.woke < 0) { m.position.copy(this.bed); m.position.y += K.shark.lie; m.rotation.set(this.bedTilt, this.bedYaw, 0.06); S.swim.set(this.sph, 0.03 + 0.02 * Math.sin(time * 1.3), 0.5, 0); m.visible = true; }
    else {
      // up in a cloud of sand, one look about, and away: she wanted to sleep, not to eat anybody
      const w = (this.woke += dt), u = smoothstep(0, 1.1, w), go = Math.max(0, w - 0.55); this.sph += dt * TAU * (w < 2 ? 1.5 : 0.9); const yaw1 = Math.atan2(this.out.x, this.out.z); let d = yaw1 - this.bedYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      m.position.copy(this.bed).addScaledVector(this.out, go * go * 1.2 < 6 ? go * go * 1.2 : 6 + (go - 2.236) * 5.4); m.position.y = Math.max(this.bed.y + K.shark.lie + u * 1.9 + go * 0.35, this.floor(m.position.x, m.position.z) + 1.2 * u + K.shark.lie); m.rotation.set(this.bedTilt * (1 - u) - 0.25 * u * smoothstep(3, 1, w), this.bedYaw + d * u, 0.1 * (1 - u) + 0.3 * Math.sin(w * 5) * smoothstep(1.4, 0.2, w)); S.swim.set(this.sph, 0.25 + 0.9 * u, d * 0.3 * (1 - u), 0); m.visible = w < 9;
    }
  }
}
