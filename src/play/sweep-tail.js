// What hangs behind a turtle in the big sweep: the way she swam, the line, and what is tied to it.
//   Trail     the last forty units of her path, a point every fifth of a unit. Each window lays it down from the position it draws
//             her at, and the path is the same curve in both, so nothing about a tail has to be sent but what is on it
//   TailLine  the cord. Where a dash would cut it, it is drawn tight and shines; the first stretch behind her is dull and thick
//   Snarl     loops of line round somebody who hit the knot
import * as THREE from 'three';
import { clamp, damp } from '../core/util.js';
import { SWEEP as W } from './tune.js';

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const N = 230, STEP = 0.2;

export class Trail {
  constructor() { this.p = new Float32Array(N * 3); this.head = 0; this.last = new THREE.Vector3(); this.cur = new THREE.Vector3(); this.rest = 0; }
  // as if she had come here in a straight line
  reset(pos, yaw) {
    this.cur.copy(pos); this.last.copy(pos); this.head = 0; this.rest = 0;
    for (let i = 0; i < N; i++) { const d = i * STEP, k = ((N - i) % N) * 3; this.p[k] = pos.x - Math.sin(yaw) * d; this.p[k + 1] = pos.y; this.p[k + 2] = pos.z - Math.cos(yaw) * d; }
  }
  push(pos) {
    if (pos.distanceToSquared(this.cur) > 144) { this.reset(pos, Math.atan2(pos.x - this.cur.x, pos.z - this.cur.z)); return; }
    this.cur.copy(pos);
    for (let d = this.last.distanceTo(pos); d >= STEP; d -= STEP) { this.last.lerp(pos, STEP / d); this.head = (this.head + 1) % N; this.last.toArray(this.p, this.head * 3); }
    this.rest = this.last.distanceTo(pos);
  }
  // the place s units back along the path
  at(s, out) {
    if (s <= this.rest) return out.copy(this.cur).lerp(this.last, this.rest > 1e-5 ? s / this.rest : 0);
    const u = (s - this.rest) / STEP, i = Math.min(N - 2, Math.floor(u)), f = Math.min(1, u - i), a = ((this.head - i + N) % N) * 3, b = ((this.head - i - 1 + N) % N) * 3, p = this.p;
    return out.set(p[a] + (p[b] - p[a]) * f, p[a + 1] + (p[b + 1] - p[a + 1]) * f, p[a + 2] + (p[b + 2] - p[a + 2]) * f);
  }
}

// how far behind her piece i hangs, and how far below the path a point s back does
export const slot = (i) => W.first + i * W.gap;
export const sag = (s) => W.sag * (1 - Math.exp(-s * 0.32));

const PTS = 90;
export class TailLine {
  constructor(scene, color) {
    const g = new THREE.BufferGeometry(), idx = [], side = new Float32Array(PTS * 2);
    this.pos = new Float32Array(PTS * 6); this.dir = new Float32Array(PTS * 6); this.info = new Float32Array(PTS * 4);
    for (let i = 0; i < PTS; i++) { side[i * 2] = -1; side[i * 2 + 1] = 1; if (i < PTS - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aDir', new THREE.BufferAttribute(this.dir, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aInfo', new THREE.BufferAttribute(this.info, 2).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aSide', new THREE.BufferAttribute(side, 1)); g.setIndex(idx);
    this.u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uC: { value: new THREE.Color(color) }, uT: { value: 0 }, uHot: { value: 0 }, uWarn: { value: 0 } }]);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, fog: true, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 aDir; attribute vec2 aInfo; attribute float aSide; varying vec2 vI; varying float vS;
        #include <fog_pars_vertex>
        void main(){
          vec4 mvPosition = viewMatrix * vec4(position, 1.0); vec3 d = normalize((viewMatrix * vec4(aDir, 0.0)).xyz + vec3(1e-5)), n = normalize(cross(d, normalize(mvPosition.xyz)));
          // (never thinner than about a pixel and a half: from across the field it still has to be a line)
          float w = mix(0.055, 0.034, aInfo.y) + 0.0011 * -mvPosition.z; mvPosition.xyz += n * w * aSide; vI = aInfo; vS = aSide;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform vec3 uC; uniform float uT, uHot, uWarn; varying vec2 vI; varying float vS;
        #include <fog_pars_fragment>
        void main(){
          float lay = 0.78 + 0.22 * sin(vI.x * 26.0 + vS * 1.6), round = 1.0 - 0.45 * vS * vS;
          vec3 cord = mix(vec3(0.50, 0.44, 0.33), vec3(0.86, 0.82, 0.68), vI.y) * lay * round;
          // tight: a light runs along it, in the colour of whose it is
          float run = pow(0.5 + 0.5 * sin(vI.x * 1.3 - uT * 7.0), 6.0), k = vI.y * uHot;
          vec3 hot = mix(uC, vec3(1.0, 0.98, 0.9), 0.35 + 0.5 * run) * (0.95 + 0.7 * run); hot = mix(hot, vec3(1.35, 0.42, 0.28) * (0.8 + 0.5 * sin(uT * 16.0)), uWarn);
          gl_FragColor = vec4(mix(cord, hot, k), 1.0);
          #include <fog_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.name = 'sweep:line'; scene.add(this.mesh);
    this.hot = 0; this.warn = 0; this.shake = 0;
  }
  // P: the turtle, at: where each piece hangs (n of them), hot: may it be cut now, warn: hers, and somebody could
  draw(dt, t, P, trail, at, n, hot, warn) {
    this.hot = damp(this.hot, hot ? 1 : 0, 9, dt); this.warn = damp(this.warn, warn ? 1 : 0, 9, dt); this.shake = Math.max(0, this.shake - dt * 1.8);
    this.u.uT.value = t; this.u.uHot.value = this.hot; this.u.uWarn.value = this.warn;
    this.mesh.visible = n > 0;
    if (!n) return;
    // from her shell to the last piece: along the path, and taut (straight) between two pieces where it is shining
    const end = slot(n - 1), size = P.size || 2, tight = this.hot;
    for (let i = 0; i < PTS; i++) {
      const s = size * 0.36 + (end - size * 0.36) * (i / (PTS - 1)), j = Math.max(-1, Math.min(n - 2, Math.floor((s - W.first) / W.gap)));
      trail.at(s, _v); _v.y -= sag(s);
      if (j < 0) _a.copy(trail.at(size * 0.36, _a)); else _a.copy(at[j]);
      const s0 = j < 0 ? size * 0.36 : slot(j), s1 = slot(j + 1); _b.copy(at[j + 1]); _c.copy(_a).lerp(_b, clamp((s - s0) / Math.max(0.01, s1 - s0), 0, 1));
      _v.lerp(_c, 0.35 + 0.65 * tight);
      if (this.shake > 0) _v.y += Math.sin(s * 5 - t * 40) * 0.12 * this.shake;
      const k = i * 6; for (let q = 0; q < 2; q++) { this.pos[k + q * 3] = _v.x; this.pos[k + q * 3 + 1] = _v.y; this.pos[k + q * 3 + 2] = _v.z; }
      // (y: the share of it that can be cut)
      const cut = clamp((s - slot(W.safe - 1) + 0.15) * 4, 0, 1); this.info[i * 4] = this.info[i * 4 + 2] = s; this.info[i * 4 + 1] = this.info[i * 4 + 3] = cut;
    }
    for (let i = 0; i < PTS; i++) { const a = Math.max(0, i - 1) * 6, b = Math.min(PTS - 1, i + 1) * 6, k = i * 6; for (let q = 0; q < 6; q++) this.dir[k + q] = this.pos[b + (q % 3)] - this.pos[a + (q % 3)]; }
    const g = this.mesh.geometry.attributes; g.position.needsUpdate = g.aDir.needsUpdate = g.aInfo.needsUpdate = true;
  }
  hide() { this.mesh.visible = false; this.hot = this.warn = this.shake = 0; }
}

export class Snarl {
  constructor(scene) {
    const loops = [], idx = [], S = 150, m = 4; const c = [];
    for (let i = 0; i <= S; i++) { const u = i / S, a = u * 6.2832 * 5; c.push(new THREE.Vector3(Math.cos(a) * (0.5 + 0.09 * Math.sin(u * 23)), Math.sin(a) * (0.34 + 0.06 * Math.sin(u * 17 + 1)), -0.62 + 1.2 * (0.5 + 0.5 * Math.sin(u * 8.4 - 1.2)))); }
    for (let i = 0; i <= S; i++) { const t = _v.copy(c[Math.min(S, i + 1)]).sub(c[Math.max(0, i - 1)]).normalize(), n = _a.set(0, 0, 1).cross(t).normalize(), b = _b.copy(t).cross(n); for (let j = 0; j < m; j++) { const q = (j / m) * 6.2832; loops.push(c[i].x + (n.x * Math.cos(q) + b.x * Math.sin(q)) * 0.017, c[i].y + (n.y * Math.cos(q) + b.y * Math.sin(q)) * 0.017, c[i].z + (n.z * Math.cos(q) + b.z * Math.sin(q)) * 0.017); if (i < S) { const k = i * m + j, l = i * m + ((j + 1) % m); idx.push(k, l, k + m, l, l + m, k + m); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(loops, 3)); g.setIndex(idx); g.computeVertexNormals();
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#d9cfae', roughness: 0.9 })); this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.name = 'sweep:snarl'; scene.add(this.mesh); this.k = 0;
  }
  draw(dt, P, on, t) {
    this.k = damp(this.k, on ? 1 : 0, on ? 14 : 7, dt); this.mesh.visible = !!P && this.k > 0.03; if (!this.mesh.visible) return;
    const s = (P.size || 2) * (0.75 + 0.25 * this.k) * 1.05;
    this.mesh.position.copy(P.pos); this.mesh.rotation.set(-(P.pitch || 0), P.yaw, 0.35 * Math.sin(t * 9) * this.k, 'YXZ'); this.mesh.scale.set(s, s, s * this.k);
  }
}
