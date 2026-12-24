// Things more than one of the games uses.
import * as THREE from 'three';
import { groundHeight } from '../world/terrain.js';

const time = { value: 0 };
export const tickKit = (t) => { time.value = t; };

// A low curtain of light standing on the seabed round a playing field. place() moves it; `k` (0..1) is how strongly it shows.
export class LightRing {
  constructor(scene, color = '#8ff0dc', high = 7) {
    const N = 160, g = new THREE.BufferGeometry(), idx = [], uv = new Float32Array((N + 1) * 4);
    this.N = N; this.high = high; this.at = new THREE.Vector3(); this.r = 1;
    this.arr = new Float32Array((N + 1) * 6);
    for (let i = 0; i <= N; i++) { uv.set([i / N, 0, i / N, 1], i * 4); if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    g.setAttribute('position', new THREE.BufferAttribute(this.arr, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.u = { uT: time, uC: { value: new THREE.Color(color) }, uK: { value: 1 }, uR: { value: 30 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; varying float vD; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform float uT, uK, uR; uniform vec3 uC; varying vec2 vUv; varying float vD;
        float h(float n){ return fract(sin(n) * 43758.5453); }
        float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h(i), h(i + 1.0), f); }
        void main(){
          float s = vUv.x * uR * 6.2832;
          float rays = 0.35 + 0.65 * pow(n1(s * 1.1 + uT * 0.35) * 0.6 + n1(s * 2.7 - uT * 0.5) * 0.4, 1.6);
          float a = pow(1.0 - vUv.y, 2.2) * rays + smoothstep(0.045, 0.0, vUv.y) * 0.75;
          a *= uK * 0.5 * smoothstep(95.0, 45.0, vD) * smoothstep(1.0, 5.0, vD);
          gl_FragColor = vec4(uC * a, a);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 3;
    scene.add(this.mesh);
  }
  place(x, z, r) {
    this.at.set(x, 0, z); this.r = r; this.u.uR.value = r;
    for (let i = 0; i <= this.N; i++) {
      const a = (i / this.N) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, y = groundHeight(px, pz) - 0.1;
      this.arr.set([px, y, pz, px, y + this.high, pz], i * 6);
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    return this;
  }
  show(k) { this.u.uK.value = k; this.mesh.visible = k > 0.002; }
  // Keep a swimmer inside: a soft push back, stronger the farther out she is. Returns how far out she is (0 inside).
  hold(P, dt, soft = 2) {
    const dx = P.pos.x - this.at.x, dz = P.pos.z - this.at.z, d = Math.hypot(dx, dz), over = d - (this.r - soft);
    if (over <= 0) return 0;
    const k = Math.min(1, over / soft) * 26 + Math.max(0, over - soft) * 14;
    P.vel.x -= (dx / d) * k * dt; P.vel.z -= (dz / d) * k * dt;
    return Math.max(0, over - soft);
  }
}

// Something on the lens: 'ink' (blots it out and slides down) or 'water' (a drenching: drops that run)
export class LensSplat {
  constructor() {
    this.box = document.createElement('div'); this.box.className = 'lens-splat';
    this.kinds = { ink: this.ink(), water: this.water() };
    for (const k in this.kinds) this.box.appendChild(this.kinds[k]);
    (document.getElementById('hud') || document.body).prepend(this.box);
  }
  cv() { const c = document.createElement('canvas'); c.width = 1024; c.height = 720; return c; }
  ink() {
    const c = this.cv(), x = c.getContext('2d'), R = Math.random;
    x.filter = 'blur(2.5px)';
    for (let b = 0; b < 15; b++) {
      const cx = 1024 * (0.08 + 0.84 * R()), cy = 720 * (0.04 + 0.78 * R()), r = 46 + R() * 120;
      x.fillStyle = `rgba(${10 + R() * 14 | 0},${8 + R() * 10 | 0},${22 + R() * 18 | 0},${0.86 + R() * 0.13})`;
      x.beginPath();
      for (let i = 0; i <= 40; i++) { const a = (i / 40) * 6.2832, k = r * (0.78 + 0.2 * Math.sin(a * 3 + b) + 0.14 * Math.sin(a * 7 + b * 2.3)); x.lineTo(cx + Math.cos(a) * k, cy + Math.sin(a) * k * 0.88); }
      x.fill();
      for (let i = 0; i < 7; i++) { const a = R() * 6.28, d = r * (1.05 + R() * 0.7), s = 3 + R() * 15; x.beginPath(); x.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, s, s * (0.7 + R() * 0.5), a, 0, 6.3); x.fill(); }
      const L = 60 + R() * 210, w = 5 + R() * 12, dx = cx + (R() - 0.5) * r; x.beginPath(); x.moveTo(dx - w, cy); x.quadraticCurveTo(dx - w * 0.4, cy + L * 0.7, dx - w * 0.8, cy + L); x.arc(dx, cy + L, w * 0.85, Math.PI, 0, true); x.quadraticCurveTo(dx + w * 0.4, cy + L * 0.7, dx + w, cy); x.fill();
    }
    return c;
  }
  water() {
    const c = this.cv(), x = c.getContext('2d'), R = Math.random;
    x.fillStyle = 'rgba(190,232,240,0.2)'; x.fillRect(0, 0, 1024, 720);
    for (let i = 0; i < 210; i++) {
      const cx = R() * 1024, cy = R() * 720, r = 4 + R() * R() * 42, g = x.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
      g.addColorStop(0, 'rgba(255,255,255,0.75)'); g.addColorStop(0.3, 'rgba(225,248,252,0.2)'); g.addColorStop(0.82, 'rgba(120,190,205,0.26)'); g.addColorStop(1, 'rgba(20,70,90,0.5)');
      x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, r * 0.88, r, 0, 0, 6.3); x.fill();
      if (r > 15) { x.fillStyle = 'rgba(220,245,250,0.17)'; x.fillRect(cx - r * 0.3, cy - 40 - R() * 90, r * 0.6, 40 + R() * 60); }
    }
    return c;
  }
  throw(kind, sec = 2) {
    const c = this.kinds[kind];
    if (!c) return;
    c.style.transition = 'none'; c.style.opacity = 1; c.style.transform = 'translateY(0) scale(1.04)'; void c.offsetWidth;
    c.style.transition = `opacity ${sec * 0.45}s ease-in ${sec * 0.55}s, transform ${sec}s cubic-bezier(0.5, 0, 0.9, 0.6)`; c.style.opacity = 0; c.style.transform = 'translateY(16%) scale(1.04)';
  }
  clear() { for (const k in this.kinds) { const c = this.kinds[k]; c.style.transition = 'none'; c.style.opacity = 0; } }
}
