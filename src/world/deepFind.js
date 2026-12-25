// What lies at the bottom, among the bones: one thing in each life, out of five. It shines a little so that it can be
// found, it is held up for a moment when she takes it, and it goes into the chest.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, mulberry32, noise2 } from '../core/util.js';
import { std } from '../core/shared.js';
import { deepMaterial, sheet, join, curve, quiet, GLSL_SOFT } from '../creatures/deepKit.js';

export const DEEP_FINDS = [
  { id: 'deep_pearl', name: 'Glowing pearl', says: 'Warm, as if someone had just let go of it' },
  { id: 'deep_beak', name: "Giant squid's beak", says: 'The only hard thing about it' },
  { id: 'deep_tooth', name: 'Tooth of a giant', says: 'A sperm whale lost it here, hunting squid' },
  { id: 'deep_float', name: 'Glass float', says: 'It should not have sunk' },
  { id: 'deep_window', name: 'Window of a diving helmet', says: 'Someone looked out through it once' },
];
const BY = Object.fromEntries(DEEP_FINDS.map((f) => [f.id, f]));
export const deepFind = (id) => BY[id];
export const findOf = (seed) => DEEP_FINDS[Math.floor(mulberry32((seed ^ 0x51ed) >>> 0)() * DEEP_FINDS.length)].id;

// every shape about one across, its middle at 0. aC: color and how much it shines by itself; aS: rough, metal
const part = (nu, nv, at, col, rough = 0.5, metal = 0, closed = true) => sheet(nu, nv, at, { aC: [4, typeof col === 'function' ? col : () => col], aS: [2, () => [rough, metal]] }, closed);
const ball = (nu, nv, r, f = () => 1) => (u, v) => { const a = -u * 6.2832, t = Math.PI * v, k = r * f(u, v); return [Math.sin(t) * Math.cos(a) * k, -Math.cos(t) * k, Math.sin(t) * Math.sin(a) * k]; };
const ring = (R, r, sq = 1) => (u, v) => { const a = u * 6.2832, b = v * 6.2832; return [Math.cos(a) * (R + Math.cos(b) * r), Math.sin(a) * (R + Math.cos(b) * r), -Math.sin(b) * r * sq]; };
function shape(id) {
  const P = [];
  if (id === 'deep_pearl') {
    P.push(part(28, 20, ball(28, 20, 0.36, (u, v) => 1 + 0.035 * noise2(Math.cos(u * 6.2832) * 1.5 + 4, v * 3)), (u, v) => { const h = 0.5 + 0.5 * Math.sin(v * 7 + Math.cos(u * 6.2832) * 1.6); return [lerp(0.95, 0.8, h), lerp(0.82, 0.93, h), lerp(0.84, 0.96, h), 0.55]; }, 0.18));
    // it lies in one half of the shell it grew in
    for (const [k, c, y] of [[1, [0.62, 0.7, 0.72, 0.06], 0], [1.03, [0.2, 0.2, 0.2, 0], -0.02]]) P.push(part(30, 10, (u, v) => { const a = -u * 6.2832, r = 0.56 * v * k * (1 + 0.05 * Math.cos(a * 11) * v * v), hinge = 1 - 0.18 * Math.pow(Math.max(0, -Math.cos(a)), 6) * v; return [Math.cos(a) * r * hinge, -0.38 + y + 0.3 * v * v * v, Math.sin(a) * r * 1.12]; }, c, k === 1 ? 0.2 : 0.9));
  } else if (id === 'deep_beak') {
    // a parrot's beak: the upper half hooked over the lower, black as horn at the tips, clear as amber toward the wings
    for (const lo of [0, 1]) for (const inside of [0, 1]) P.push(part(20, 18, (u, v) => {
      const q = (inside ? 0.5 - u : u - 0.5) * 2, k = inside ? 0.9 : 1, w = (lo ? 0.27 : 0.29) * Math.pow(v, 0.66) * k, wing = smoothstep(0.5, 1, v);
      const edge = lo ? -0.1 + 0.02 * v + 0.2 * wing : -0.1 + 0.2 * Math.pow(v, 0.45) - 0.16 * wing, ridge = lo ? -0.12 - 0.4 * Math.pow(v, 0.72) + 0.1 * wing : -0.1 + 0.62 * Math.pow(Math.sin(Math.min(1, v * 1.25) * 1.5708), 0.62) - 0.16 * wing;
      return [Math.sin(q * 1.45) * w, edge + (ridge - edge) * k * Math.pow(Math.max(0, Math.cos(q * 1.5708)), 0.75), (lo ? 0.38 : 0.52) - (lo ? 0.8 : 1.02) * v - 0.12 * v * (1 - q * q)];
    }, (u, v) => { const t = smoothstep(0.3, 0.98, v); return [lerp(0.022, 0.34, t), lerp(0.014, 0.165, t), lerp(0.012, 0.055, t), inside ? 0.01 : 0.03]; }, inside ? 0.6 : 0.2, 0, false));
  } else if (id === 'deep_tooth') {
    // a sperm whale's: a long bent cone of ivory, worn at the tip, furrowed and brown toward the root, hollow at its foot
    const W = curve([[0, 0.015], [0.05, 0.065], [0.2, 0.125], [0.5, 0.19], [0.75, 0.215], [0.9, 0.2], [0.94, 0.17], [1, 0.07]]);
    P.push(part(30, 44, (u, v) => {
      const a = u * 6.2832, k = 1 - smoothstep(0.92, 0.94, v), fur = 1 - 0.05 * smoothstep(0.45, 0.8, v) * k * (0.5 + 0.5 * Math.sin(a * 9 + 2 * noise2(a, v * 3))) - 0.02 * noise2(Math.cos(a) * 3, v * 14), w = W(v) * fur;
      const s = Math.min(v, 0.94) / 0.94, y = -0.58 + 1.12 * s - (v > 0.94 ? (v - 0.94) * 4 : 0), bend = 0.34 * (1 - s) ** 2 - 0.09;
      return [bend + Math.cos(a) * w, y, Math.sin(a) * w * 0.84];
    }, (u, v) => {
      const a = u * 6.2832, n = 0.5 + 0.5 * noise2(Math.cos(a) * 2 + 5, v * 6), k = smoothstep(0.38, 0.86, v + 0.12 * n), line = smoothstep(0.62, 0.95, 0.5 + 0.5 * Math.sin(a * 9 + 2 * noise2(a, v * 3))) * smoothstep(0.35, 0.6, v) * 0.35, hollow = v > 0.945 ? 0.35 : 1;
      return [lerp(0.8, 0.5, k) * (1 - line) * hollow, lerp(0.73, 0.36, k) * (1 - line) * hollow, lerp(0.58, 0.2, k) * (1 - line) * hollow, 0.03];
    }, 0.3));
  } else if (id === 'deep_float') {
    P.push(part(30, 22, ball(30, 22, 0.43), (u, v) => [0.05, 0.3 + 0.08 * Math.sin(u * 20), 0.22, 0.12], 0.06), part(12, 8, (u, v) => { const [x, y, z] = ball(12, 8, 0.09)(u, v); return [x, y * 0.6 - 0.44, z]; }, [0.06, 0.34, 0.24, 0.1], 0.1));
    // the net it was tied in, or what is left of it
    const rope = [0.3, 0.24, 0.16, 0];
    for (let k = 0; k < 6; k++) { const a = (k / 6) * 3.1416, c = Math.cos(a), s = Math.sin(a); P.push(part(34, 5, (u, v) => { const [x, y, z] = ring(0.445, 0.013)(u, v), w = 0.05 * Math.sin(u * 6.2832 * 3 + k); return [x * c + z * s + w * s * 0.6, y, -x * s + z * c + w * c * 0.6]; }, rope, 0.95)); }
    for (const y of [-0.24, 0, 0.24]) { const R = Math.sqrt(0.445 ** 2 - y * y); P.push(part(34, 5, (u, v) => { const [x, z, q] = ring(R, 0.013)(u, v); return [x, y + q + 0.02 * Math.sin(u * 37), z]; }, rope, 0.95)); }
  } else {
    const brass = (u, v) => { const g = smoothstep(0.35, 0.8, noise2(u * 9 + 2, v * 7) * 0.5 + 0.5); return [lerp(0.62, 0.16, g), lerp(0.4, 0.36, g), lerp(0.13, 0.28, g), 0.02]; };
    P.push(part(40, 12, ring(0.42, 0.075, 0.9), brass, 0.34, 0.75), part(40, 8, ring(0.31, 0.035, 1.6), brass, 0.3, 0.8));
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) * 0.7854; P.push(part(8, 6, (u, v) => { const [x, y, z] = ball(8, 6, 0.045)(u, v); return [x + Math.cos(a) * 0.43, y + Math.sin(a) * 0.43, z + 0.07]; }, brass, 0.4, 0.7)); }
    for (const k of [-1, 0, 1]) P.push(part(6, 8, (u, v) => { const a = u * 6.2832, l = Math.sqrt(0.3 ** 2 - (k * 0.13) ** 2); return [k * 0.13 + Math.cos(a) * 0.014, (v - 0.5) * 2 * l, 0.045 + Math.sin(a) * 0.014]; }, brass, 0.4, 0.7));
    P.push(part(30, 6, (u, v) => { const a = u * 6.2832, r = 0.3 * v; return [Math.cos(a) * r, Math.sin(a) * r, 0.03 * (1 - v * v)]; }, (u, v) => [0.03, 0.16, 0.15, 0.22 * (1 - v) + 0.05], 0.05, 0)); 
  }
  const g = join(P); g.deleteAttribute('uv'); return g;
}
const SHADE = {
  vertexHead: 'attribute vec4 aC; attribute vec2 aS; varying vec4 vC; varying vec2 vS;', vertexTransform: 'vC = aC; vS = aS;', fragHead: 'varying vec4 vC; varying vec2 vS;',
  fragDiffuse: 'diffuseColor.rgb = vC.rgb;', fragRoughness: 'roughnessFactor = vS.x;',
};
// one of them as a thing to keep, standing on y = 0: for the chest and the cove (treasures.js)
let chest = null; const made = new Map();
export function findShape(id) {
  chest ||= std({ color: 0xffffff, roughness: 0.4, metalness: 0, side: THREE.DoubleSide }, { key: 'deepchest', ...SHADE, fragDiffuse: 'diffuseColor.rgb = vC.rgb * 0.82;', fragEmissive: 'totalEmissiveRadiance += vC.rgb * vC.a * 0.2;' });
  const g = shape(id); g.computeBoundingBox(); g.translate(0, -g.boundingBox.min.y, 0); g.computeBoundingSphere();
  return [g, chest];
}

const HOLD = [0.0, 0.27]; // where on the screen it is held up
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3();
export class DeepFind {
  constructor(game, place) {
    this.game = game; this.place = place; this.id = null; this.phase = 'none'; this.t = 0; this.from = new THREE.Vector3();
    this.name = document.createElement('div'); this.name.className = 'shell-name rare'; this.name.style.left = '50%'; this.name.innerHTML = '<b></b><small></small>';
    (document.getElementById('hud') || document.body).appendChild(this.name);
  }
  load() {
    this.lit = { value: 0 }; this.shapes = Object.fromEntries(DEEP_FINDS.map((f) => { if (!made.has(f.id)) made.set(f.id, shape(f.id)); return [f.id, made.get(f.id)]; }));
    this.mat = deepMaterial({ color: 0xffffff, roughness: 0.4, side: THREE.DoubleSide }, { key: 'deepfind', rim: 0, ...SHADE, uniforms: { uLit: this.lit, uHeld: (this.held = { value: 0 }) }, fragHead: `${SHADE.fragHead} uniform float uLit; uniform float uHeld; ${GLSL_SOFT}`, fragDiffuse: 'diffuseColor.rgb = vC.rgb * mix(1.0, 0.25, uHeld);',
      fragEmissive: 'totalEmissiveRadiance += vC.rgb * (vC.a * (0.35 + 1.1 * uLit) + 0.1 * uLit) + vec3(0.06, 0.5, 0.55) * softEdge(vWNrm, vWPos, 2.0) * 0.3 * uLit * (0.7 + 0.3 * sin(uTime * 1.4)) * (1.0 - 0.7 * uHeld);\n// (held up: its own colors, as if by daylight)\n{ vec3 hN = normalize(vWNrm) * (gl_FrontFacing ? 1.0 : -1.0), hV = normalize(cameraPosition - vWPos), hL = normalize(hV + vec3(0.0, 0.9, 0.0) + 0.6 * normalize(cross(vec3(0.0, 1.0, 0.0), hV))); float hD = max(dot(hN, hL), 0.0), hS = pow(max(dot(hN, normalize(hL + hV)), 0.0), mix(90.0, 8.0, vS.x)); totalEmissiveRadiance += uHeld * (vC.rgb * (0.1 + 0.85 * hD) + vec3(1.0, 0.95, 0.85) * hS * mix(0.5, 0.03, vS.x)); }' });
    this.mesh = quiet(new THREE.Mesh(this.shapes.deep_pearl, this.mat)); this.mesh.name = 'the find'; this.mesh.frustumCulled = false;
    this.place.group.add(this.mesh);
  }
  // a new life: another thing (or nothing, if she has it already)
  lay(seed, had) {
    this.id = findOf(seed); this.mesh.geometry = this.shapes[this.id]; this.phase = had ? 'none' : 'lie'; this.held.value = 0; this.mesh.visible = !had; this.name.classList.remove('show');
    this.mesh.position.copy(this.place.find); this.mesh.scale.setScalar(this.id === 'deep_tooth' ? 1.25 : 1.05); this.mesh.rotation.set(0.25, seed % 6, 0.15);
  }
  // out: taken just now
  update(dt, time) {
    const G = this.game, P = G.player, m = this.mesh; if (this.phase === 'none') return false;
    const d = P.pos.distanceTo(m.position); this.place.held = this.phase === 'show' ? smoothstep(0, 0.5, this.t) : 0;
    if (this.phase === 'lie') {
      m.visible = this.place.low;
      this.lit.value = smoothstep(48, 10, d); m.position.y = this.place.find.y + Math.sin(time * 0.7) * 0.06; m.rotation.y += dt * 0.12;
      if (d > 1.1 + P.size * 0.75 || !P.alive || G.state !== 'play' || G.frozen) return false;
      this.phase = 'show'; this.t = 0; this.from.copy(m.position); this.len = m.scale.x; this.rot = m.quaternion.clone();
      const f = BY[this.id]; this.name.querySelector('b').textContent = f.name; this.name.querySelector('small').textContent = f.says; this.name.classList.add('show');
      return true;
    }
    // held up in front of the lens, turned once, and away
    const cam = G.camera, tan = Math.tan((cam.fov * Math.PI) / 360), D = clamp(cam.position.distanceTo(P.pos) * 0.5, 0.35, 3), big = 2 * tan * D;
    this.t += dt; const up = 0.7, stay = 3.4, off = 0.6, u = smoothstep(0, up, this.t), v = smoothstep(up + stay, up + stay + off, this.t);
    _v.set(HOLD[0] * tan * cam.aspect * D, (HOLD[1] - v * 1.6) * tan * D, -D).applyQuaternion(cam.quaternion).add(cam.position);
    m.position.lerpVectors(this.from, _v, u);
    const w = clamp(this.t / (up + stay), 0, 1), turn = (1 - Math.pow(1 - w, 1.7)) * Math.PI * 2;
    _q.copy(cam.quaternion).multiply(_q2.setFromEuler(_e.set(0.32, turn - 0.4, 0.06)));
    m.quaternion.copy(this.rot).slerp(_q, u); m.scale.setScalar(lerp(this.len, big * (this.id === 'deep_tooth' ? 0.24 : 0.29), u) * (1 - 0.8 * v)); this.lit.value = 0.3; this.held.value = u;
    if (v > 0) this.name.classList.remove('show');
    if (this.t > up + stay + off) { this.phase = 'none'; m.visible = false; this.place.held = 0; }
    return false;
  }
}
