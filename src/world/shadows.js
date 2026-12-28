// Soft contact shadows (blob decals) that ground turtles and eggs on the sand and seabed.
import * as THREE from 'three';
import { groundHeight, beachY } from './terrain.js';
import { smoothstep } from '../core/util.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _t = new THREE.Quaternion();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const FLAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

export class BlobShadows {
  constructor(scene, max = 96) {
    const g = new THREE.PlaneGeometry(1, 1);
    this.alpha = new Float32Array(max);
    g.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(this.alpha, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      vertexShader: 'attribute float aAlpha; varying vec2 vUv; varying float vA; void main(){ vUv = uv; vA = aAlpha; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vUv; varying float vA; void main(){ float d = length((vUv - 0.5) * 2.0); float a = pow(1.0 - smoothstep(0.0, 1.0, d), 1.6) * vA; gl_FragColor = vec4(0.0, 0.01, 0.02, a); }',
    });
    mat.userData.decal = true; // ground decal: renders with the world, under the water
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.max = max;
    this.n = 0;
    scene.add(this.mesh);
  }
  // (Low has no shadow map. A low light still throws a long soft shadow there: one more of these, drawn out away from the light.)
  // dir: toward the light, k: how dark, 0 for none
  begin(dir = null, k = 0) { this.n = 0; this.k = dir && dir.y > 0.02 ? k : 0; if (this.k) { this.yaw = Math.atan2(-dir.x, -dir.z); this.long = Math.min(2.4, Math.hypot(dir.x, dir.z) / dir.y * 0.42); } }
  cast(x, y, z, size, a) {
    if (!this.k || this.n >= this.max) return;
    const L = size * this.long, w = size * 0.95, off = L * 0.5 - size * 0.1, s = Math.sin(this.yaw), c = Math.cos(this.yaw), px = x + s * off, pz = z + c * off;
    // (it lies along the ground, up hill and down)
    // (a grown one's on the sand as it is drawn, with its hollows and swellings: on the smooth slope under them hers was in the sand for half its length)
    const Y = size > 1 ? beachY : groundHeight, g0 = Y(px - s * L * 0.5, pz - c * L * 0.5), g1 = Y(px + s * L * 0.5, pz + c * L * 0.5), h = Math.max(0, y - groundHeight(x, z)), fade = Math.max(0, 1 - h / (size * 2.5));
    if (fade <= 0.01) return;
    _q.setFromAxisAngle(_p.set(0, 1, 0), this.yaw).multiply(_t.setFromAxisAngle(_p.set(1, 0, 0), -Math.PI / 2 - Math.atan2(g1 - g0, L)));
    _m.compose(_p.set(px, (g0 + g1) * 0.5 + 0.02 + (size > 1 ? Math.max(0, beachY(px, pz) - (g0 + g1) * 0.5) : 0), pz), _q, _s.set(w, L + size, 1));
    this.mesh.setMatrixAt(this.n, _m); this.alpha[this.n] = a * this.k * fade; this.n++;
  }
  add(x, y, z, sx, sz, yaw, a) {
    if (this.n >= this.max) return;
    const gy = groundHeight(x, z);
    const h = Math.max(0, y - gy);
    let fade = Math.max(0, 1 - h / (sx * 2.5));
    if (gy < -40) fade *= 1 - smoothstep(-40, -65, gy) * smoothstep(0.35, 1.1, h / sx); // (so deep the light comes from everywhere: only who lies on the bottom has a shadow under her)
    if (fade <= 0.01) return;
    _q.setFromAxisAngle(_p.set(0, 1, 0), yaw).multiply(FLAT);
    let up = 0;
    if (gy < -3) {
      // (down on the hills of the sea bed it lies along the slope: level, half of it was inside the hill, and a gray wedge was left with a straight edge)
      const e = sz * (1 + h * 0.3) * 0.4, a0 = groundHeight(x - e, z), a1 = groundHeight(x + e, z), b0 = groundHeight(x, z - e), b1 = groundHeight(x, z + e);
      _q.premultiply(_t.setFromUnitVectors(UP, _p.set((a0 - a1) / (2 * e), 1, (b0 - b1) / (2 * e)).normalize())); up = Math.max(0, (a0 + a1 + b0 + b1) * 0.25 - gy); // (and in a hollow a little over it)
    } else if (sx > 1 && z > 1.5) {
      // (a grown turtle on the beach: along the sand under her, up the slope and across it, and just over its small swellings. Level on the smooth ground below
      // them it was buried, and with no dark under her she hung over the sand)
      const e = sz * 0.42, a0 = beachY(x - e, z), a1 = beachY(x + e, z), b0 = beachY(x, z - e), b1 = beachY(x, z + e), m = beachY(x, z), M = (a0 + a1 + b0 + b1 + 2 * m) / 6;
      _q.premultiply(_t.setFromUnitVectors(UP, _p.set((a0 - a1) / (2 * e), 1, (b0 - b1) / (2 * e)).normalize())); up = Math.max(m, M, (a0 + a1) / 2, (b0 + b1) / 2) - gy;
    }
    _m.compose(_p.set(x, gy + 0.015 + up, z), _q, _s.set(sx * (1 + h * 0.3), sz * (1 + h * 0.3), 1));
    this.mesh.setMatrixAt(this.n, _m);
    this.alpha[this.n] = a * fade;
    this.n++;
  }
  end() {
    for (let i = this.n; i < this.max; i++) this.mesh.setMatrixAt(i, ZERO);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.geometry.attributes.aAlpha.needsUpdate = true;
  }
}
