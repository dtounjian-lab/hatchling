// What moves about on the tooth beds: the teeth themselves, the glint that gives one away, and the silt that stands over whoever digs.
// All of it is a handful of instanced draws, made once and filled anew every frame.
import * as THREE from 'three';
import { toothGeometry, toothMaterial, toothTint } from '../album/tooth.js';
import { U } from '../core/shared.js';
import { clamp, smoothstep, TAU } from '../core/util.js';
import { KINDS } from './teeth-rules.js';
import './teeth-kinds.js';

const _c = new THREE.Color(), _m = new THREE.Matrix4();

// ---------------------------------------------------------------- the teeth
// put() as many as are wanted this frame, in any order; what is not put is not drawn
export class ToothPool {
  constructor(scene, cap = 14) {
    this.mat = toothMaterial(); this.cap = cap;
    this.mesh = KINDS.map((k) => { const m = new THREE.InstancedMesh(toothGeometry(k.id), this.mat, cap); m.name = 'teeth:' + k.id; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.userData.shadowDone = true; m.userData.shadowCast = 1; m.setColorAt(0, _c.set(0xffffff)); m.count = 0; m.visible = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; });
  }
  begin() { for (const m of this.mesh) m.count = 0; }
  // blue: how far the red is taken out of its color for the water it is seen through (0: in the hand)
  put(k, matrix, tint, blue = 1, light = 1) {
    const m = this.mesh[k], i = m.count; if (i >= this.cap) return; m.count++; m.setMatrixAt(i, matrix); toothTint(tint, _c);
    _c.r *= (1 - 0.14 * blue) * light; _c.g *= (1 - 0.34 * blue) * light; _c.b *= (1 - 0.56 * blue) * light; m.setColorAt(i, _c);
  }
  end() { for (const m of this.mesh) { m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } } }
  hide() { for (const m of this.mesh) { m.count = 0; m.visible = false; } }
}

const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

// ---------------------------------------------------------------- the glint
// A star that flashes now and then, as wet enamel does when the light swings over it
export class Glints {
  constructor(scene, n = 10) {
    const g = quad(); this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aAt', this.a); g.setAttribute('aHow', this.b); g.instanceCount = 0; this.g = g; this.cap = n;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uTime; attribute vec4 aAt; attribute vec2 aHow; varying vec2 vQ; varying float vK;
        void main(){ vQ = position.xy * 2.0; float t = uTime * 1.15 + aHow.x * 7.0;
          // two flashes and a rest, never in step with the next one
          float f = pow(max(0.0, sin(t * 2.6)), 9.0) * step(0.0, sin(t * 0.87)) + 0.5 * pow(max(0.0, sin(t * 1.7 + 1.0)), 16.0); vK = aAt.w * (0.5 + 1.2 * f);
          vec4 mv = viewMatrix * vec4(aAt.xyz, 1.0); float d = -mv.z, s = (0.7 + 0.85 * f) * aHow.y * (1.0 + d * 0.05); float a = 0.35 + 0.25 * sin(t), c = cos(a), n = sin(a);
          mv.xy += mat2(c, n, -n, c) * position.xy * s; mv.z += 0.3; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vQ; varying float vK;
        void main(){ vec2 q = abs(vQ); float r = length(vQ); if (r > 1.0) discard; float star = 0.02 / (q.x * q.y * 26.0 + 0.02 + 0.55 * r * r) + 0.5 * exp(-r * r * 16.0); float a = star * vK * (1.0 - r) * (1.0 - r); gl_FragColor = vec4(vec3(1.0, 0.95, 0.8) * a, a); }`,
    })); this.mesh.name = 'teeth:glint'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  put(x, y, z, k, seed, size = 1) { if (k < 0.01 || this.n >= this.cap) return; this.a.setXYZW(this.n, x, y, z, k); this.b.setXY(this.n, seed, size); this.n++; }
  end() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) { this.a.needsUpdate = true; this.b.needsUpdate = true; } }
  hide() { this.g.instanceCount = 0; this.mesh.visible = false; }
}

// ---------------------------------------------------------------- the silt
// It goes up like smoke, spreads, stands for a while, and can be seen from the other end of the beds
export class Silt {
  constructor(scene, n = 130) {
    this.n = n; this.p = Array.from({ length: n }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, s0: 1, s1: 2, a: 1, seed: 0 })); this.cur = 0; this.owed = [0, 0, 0];
    const g = quad(); this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aAt', this.a); g.setAttribute('aHow', this.b); g.instanceCount = 0; this.g = g;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uPuff: { value: this.puffs() }, uSunColor: U.uSunColor, uSunEnter: U.uSunEnter, uAmb: U.uFogUp }, fog: true, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 aAt; attribute vec3 aHow; varying vec2 vUv; varying vec3 vK; varying float vD;
        #include <fog_pars_vertex>
        void main(){ float a = aHow.y * 6.28 + aHow.z, c = cos(a), n = sin(a); vec2 q = mat2(c, n, -n, c) * position.xy; vUv = (position.xy + 0.5) * 0.5 + 0.5 * floor(vec2(mod(aHow.y * 97.0, 2.0), mod(aHow.y * 53.0, 2.0)));
          vec4 mvPosition = viewMatrix * vec4(aAt.xyz, 1.0); mvPosition.xy += q * aAt.w; float d = -mvPosition.z;
          // (never a curtain across the lens: what comes too near is let through)
          vK = vec3(aHow.x * smoothstep(1.1, 3.9, d), 0.5 + 0.5 * q.y, aHow.y); vD = max(0.0, -aAt.y); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D uPuff; uniform vec3 uSunColor; uniform float uSunEnter; uniform vec3 uAmb; varying vec2 vUv; varying vec3 vK; varying float vD;
        #include <fog_pars_fragment>
        void main(){ vec4 t = texture2D(uPuff, vUv); float a = t.a * vK.x; if (a < 0.004) discard;
          vec3 sun = uSunColor * uSunEnter * exp(-vec3(0.09, 0.035, 0.03) * vD); vec3 c = vec3(0.37, 0.30, 0.215) * (0.6 + 0.6 * t.r) * (sun * (0.2 + 0.3 * vK.y) + uAmb * 0.9 + 0.01);
          gl_FragColor = vec4(c, a);
          #include <fog_fragment>
          // (whoever digs gives it away to the whole bed: the haze takes only half of it)
          gl_FragColor.rgb = mix(gl_FragColor.rgb, c, 0.62);
        }`,
    })); this.mesh.name = 'teeth:silt'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.visible = false; scene.add(this.mesh);
  }
  // four soft puffs on one small sheet
  puffs() {
    const N = 128, d = new Uint8Array(N * N * 4), h = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }, vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const qx = Math.floor(x / 64), qy = Math.floor(y / 64), u = ((x % 64) + 0.5) / 32 - 1, v = ((y % 64) + 0.5) / 32 - 1, o = qx * 17 + qy * 31; let n = 0, a = 0.5; for (let k = 0, f = 2.1; k < 4; k++, f *= 2.1, a *= 0.5) n += a * vn(u * f + o + 40, v * f + o * 1.7 + 40);
      const r = Math.hypot(u, v) + (n - 0.47) * 0.9, al = clamp(1 - smoothstep(0.12, 0.86, r), 0, 1) * smoothstep(0, 0.12, 1 - Math.max(Math.abs(u), Math.abs(v))), i = (y * N + x) * 4; d[i] = d[i + 1] = d[i + 2] = Math.round(255 * clamp(n * 1.1, 0, 1)); d[i + 3] = Math.round(255 * al);
    }
    const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
  one(x, y, z, vx, vy, vz, life, s0, s1, a) { const q = this.p[this.cur]; this.cur = (this.cur + 1) % this.n; q.on = true; q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.age = 0; q.life = life; q.s0 = s0; q.s1 = s1; q.a = a; q.seed = Math.random(); }
  // whoever digs, seat s: a column that grows out of the hole
  smoke(s, x, y, z, dt) { this.owed[s] += dt * 10; while (this.owed[s] >= 1) { this.owed[s]--; const a = Math.random() * TAU, d = Math.random() * 0.5; this.one(x + Math.cos(a) * d, y + 0.15, z + Math.sin(a) * d, Math.cos(a) * 0.4, 1.9 + Math.random() * 2.3, Math.sin(a) * 0.4, 4.8 + Math.random() * 2, 0.7, 2.7 + Math.random() * 1.5, 0.82); } }
  // one cloud at once
  puff(x, y, z, n = 8, k = 1) { for (let i = 0; i < n; i++) { const a = (i / n) * TAU + Math.random(), v = (0.8 + Math.random() * 1.4) * k; this.one(x, y + 0.2, z, Math.cos(a) * v, 0.5 + Math.random() * 1.3 * k, Math.sin(a) * v, 1.7 + Math.random() * 1.3, 0.5 * k, 2.1 * k, 0.55); } }
  update(dt) {
    let n = 0; for (const q of this.p) {
      if (!q.on) continue; q.age += dt; if (q.age >= q.life) { q.on = false; continue; }
      const f = Math.exp(-0.75 * dt); q.vx *= f; q.vy = q.vy * f + 0.02 * dt; q.vz *= f; q.x += (q.vx + 0.14) * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      const u = q.age / q.life, s = q.s0 + (q.s1 - q.s0) * (1 - (1 - u) ** 2.2); this.a.setXYZW(n, q.x, Math.min(q.y, -0.6), q.z, s); this.b.setXYZ(n, q.a * smoothstep(0, 0.07, u) * (1 - smoothstep(0.4, 1, u)), q.seed, q.age * (q.seed - 0.5) * 0.5); n++;
    }
    this.g.instanceCount = n; this.mesh.visible = n > 0; if (n) { this.a.needsUpdate = true; this.b.needsUpdate = true; }
  }
  clear() { for (const q of this.p) q.on = false; this.owed.fill(0); this.g.instanceCount = 0; this.mesh.visible = false; }
}
