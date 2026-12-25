// The golden kelp of keep-away: a strand about two and a half long that trails, flutters and whips. It is a chain of points that
// remember where they were (each frame they carry on as they were going, the water slows them, and their neighbours pull them
// back to the right distance), with three thin blades and a few gas floats drawn along it.
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { clamp } from '../core/util.js';

const N = 21, LEN = 2.9, SEG = LEN / (N - 1), H = 1 / 120;
// the blades: the point of the chain each grows from, how many points long, half its greatest width, how far it stands off, to which side
const BLADES = [[0, N, 0.25, 0, 1], [2, 12, 0.18, 0.32, 1], [5, 13, 0.17, 0.3, -1]];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _t = new THREE.Vector3(), _n = new THREE.Vector3(), _s = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4();

// a blade of kelp: a pale rib down the middle, veins running out to a ruffled edge
function bladeMap() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const x = c.getContext('2d'), im = x.createImageData(64, 256);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 64; i++) {
    const u = (i + 0.5) / 64 * 2 - 1, v = j / 256, e = 0.9 + 0.09 * Math.sin(v * 95 + (u > 0 ? 1.7 : 0)) * Math.sin(v * 31), o = (j * 64 + i) * 4;
    const rib = Math.exp(-((u / 0.09) ** 2)), vein = 0.5 + 0.5 * Math.sin((v * 34 + Math.abs(u) * 2.6) * 6.283), k = 0.74 + 0.16 * vein + 0.34 * rib + 0.1 * Math.sin(v * 11);
    im.data[o] = 255 * clamp(k * 1.05, 0, 1); im.data[o + 1] = 255 * clamp(k * 0.86, 0, 1); im.data[o + 2] = 255 * clamp(k * 0.32 + rib * 0.12, 0, 1);
    im.data[o + 3] = Math.abs(u) < e ? 255 : 0;
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class GoldenKelp {
  constructor(scene) {
    this.p = new Float32Array(N * 3); this.q = new Float32Array(N * 3); // where each point is, and was
    this.head = new THREE.Vector3(); this.was = new THREE.Vector3();
    this.acc = 0; this.t = 0; this.fresh = true; this.glow = 1; this.crownK = 0;
    this.tail = null; // the other end is held too (a tug)
    this.body = null; // whoever it streams over: { pos, fwd, up, rad: Vector3 (half width, half height, half length) }
    // the blades, one mesh
    let vn = 0; for (const b of BLADES) vn += b[1] * 3;
    const g = new THREE.BufferGeometry(), uv = new Float32Array(vn * 2), idx = [];
    this.pos = new Float32Array(vn * 3); this.nrm = new Float32Array(vn * 3);
    let o = 0;
    for (const [, n] of BLADES) {
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 3; k++) { uv[(o + i * 3 + k) * 2] = k / 2; uv[(o + i * 3 + k) * 2 + 1] = i / (n - 1); }
        if (i < n - 1) for (let k = 0; k < 2; k++) { const a = o + i * 3 + k; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
      }
      o += n * 3;
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    const map = bladeMap();
    this.mat = std({ map, alphaTest: 0.5, color: 0xffcc28, emissive: 0xffc400, emissiveMap: map, emissiveIntensity: 0.6, roughness: 0.42, metalness: 0, side: THREE.DoubleSide }, { key: 'keepawayKelp', caustics: 0.9, rim: 0.2, translucency: 0.8 });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    // the floats near its root
    this.bulbMat = std({ color: 0xffb430, emissive: 0xffb000, emissiveIntensity: 0.55, roughness: 0.25, metalness: 0 }, { key: 'keepawayFloat', caustics: 0.8, rim: 0.4 });
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 9), this.bulbMat, 6);
    this.bulbs.frustumCulled = false; this.bulbs.visible = false;
    // a soft light round it, never smaller on the screen than a coin: how it is found from across the pool
    const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.BufferAttribute((this.hp = new Float32Array(3)), 3).setUsage(THREE.DynamicDrawUsage));
    this.aim = 0; this.seek = 0; // (a circle that closes round it: a dash from here would reach it. And brighter, while nobody has it)
    this.hu = { uK: { value: 1 }, uAim: { value: 0 }, uSeek: { value: 0 } };
    this.halo = new THREE.Points(h, new THREE.ShaderMaterial({
      uniforms: this.hu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'uniform float uSeek; varying float vD; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_PointSize = clamp(1600.0 / max(1.0, vD), 64.0 + 34.0 * uSeek, 190.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform float uK, uAim, uSeek; varying float vD; void main(){
        vec2 q = gl_PointCoord - 0.5; float d = length(q) * 2.0, a = pow(max(0.0, 1.0 - d), 2.4) * uK * mix(0.16 + 0.16 * uSeek, 0.85, smoothstep(9.0, 36.0, vD));
        float r = mix(0.97, 0.74, uAim), w = 0.028 + fwidth(d), gap = smoothstep(0.2, 0.34, abs(sin(2.0 * atan(q.y, q.x))));
        float ring = smoothstep(w, 0.0, abs(d - r)) * gap * uAim;
        gl_FragColor = vec4(vec3(1.0, 0.66, 0.2) * a + vec3(1.0, 0.86, 0.5) * ring, a + ring * 0.6); }`,
    }));
    this.halo.frustumCulled = false; this.halo.visible = false; this.halo.renderOrder = 6;
    scene.add(this.mesh, this.bulbs, this.halo);
  }
  show(v) { this.mesh.visible = this.bulbs.visible = this.halo.visible = v; }
  // hang it out afresh from a point (no memory of where it was)
  reset(at, dir) {
    this.head.copy(at); this.was.copy(at); this.fresh = false; this.crownK = 0; this.tail = null; this.acc = 0;
    for (let i = 0; i < N; i++) { const j = i * 3; for (const A of [this.p, this.q]) { A[j] = at.x - dir.x * SEG * i; A[j + 1] = at.y - dir.y * SEG * i; A[j + 2] = at.z - dir.z * SEG * i; } }
  }
  node(i, out) { const j = i * 3; return out.set(this.p[j], this.p[j + 1], this.p[j + 2]); }
  // how near a point is to any part of it
  near(v) { let b = 1e9; for (let i = 0; i < N; i += 2) { const j = i * 3; b = Math.min(b, (this.p[j] - v.x) ** 2 + (this.p[j + 1] - v.y) ** 2 + (this.p[j + 2] - v.z) ** 2); } return Math.sqrt(b); }

  // crown: null, or { pos, up, fwd, r }: it lies round a head
  update(dt, crown = null) {
    if (this.fresh) this.reset(this.head, _a.set(0, 0.2, 1));
    this.t += dt;
    const jump = this.was.distanceToSquared(this.head) > 900;
    if (jump) this.reset(this.head, _a.set(0, 0.2, 1));
    this.acc = Math.min(this.acc + dt, 0.1);
    const steps = Math.floor(this.acc / H), v = this.was.distanceTo(this.head) / Math.max(dt, 1e-3);
    this.acc -= steps * H;
    if (crown) this.crownK = Math.min(1, this.crownK + dt * 0.9);
    for (let s = 1; s <= steps; s++) this.step(_d.lerpVectors(this.was, this.head, s / steps), Math.min(v, 18), crown);
    if (steps) this.was.copy(this.head);
    this.draw();
  }
  step(at, v, crown) {
    const p = this.p, q = this.q, t = this.t;
    // (in the water a strand keeps a good deal of its swing, but not for long)
    const keep = 1 - 2.3 * H, flap = (2.5 + v * 1.3) * H * H;
    for (let i = 1; i < N; i++) {
      const j = i * 3, u = i / (N - 1), w = Math.sin(t * (4 + v * 0.7) - i * 0.5) * flap * u * 8, w2 = Math.cos(t * 1.9 - i * 0.4) * flap * u * 4;
      const k = Math.min(N - 1, i + 1) * 3, h = (i - 1) * 3;
      // the flutter runs across the strand, and a little up and down
      const tx = p[k] - p[h], tz = p[k + 2] - p[h + 2], l = Math.hypot(tx, tz) || 1;
      const ax = (-tz / l) * w, az = (tx / l) * w;
      const x = p[j], y = p[j + 1], z = p[j + 2];
      p[j] += (x - q[j]) * keep + ax; p[j + 1] += (y - q[j + 1]) * keep + w2 - 0.35 * H * H; p[j + 2] += (z - q[j + 2]) * keep + az;
      q[j] = x; q[j + 1] = y; q[j + 2] = z;
    }
    if (crown && this.crownK > 0) {
      // round the head it goes, once and a quarter
      _t.crossVectors(crown.up, crown.fwd).normalize();
      const k = 1 - Math.exp(-(2 + 16 * this.crownK) * H);
      for (let i = 0; i < N; i++) {
        const j = i * 3, a = (i / (N - 1)) * 7.7 + 0.4, r = crown.r * (1 + 0.1 * Math.sin(i * 1.9)), up = 0.03 * i / N + 0.035 * Math.sin(i * 2.3);
        const cx = crown.pos.x + _t.x * Math.cos(a) * r + crown.fwd.x * Math.sin(a) * r + crown.up.x * up, cy = crown.pos.y + _t.y * Math.cos(a) * r + crown.fwd.y * Math.sin(a) * r + crown.up.y * up, cz = crown.pos.z + _t.z * Math.cos(a) * r + crown.fwd.z * Math.sin(a) * r + crown.up.z * up;
        p[j] += (cx - p[j]) * k; p[j + 1] += (cy - p[j + 1]) * k; p[j + 2] += (cz - p[j + 2]) * k;
      }
      return;
    }
    for (let it = 0; it < 7; it++) {
      p[0] = at.x; p[1] = at.y; p[2] = at.z;
      if (this.tail) { const j = (N - 1) * 3; p[j] = this.tail.x; p[j + 1] = this.tail.y; p[j + 2] = this.tail.z; }
      for (let i = 0; i < N - 1; i++) {
        const a = i * 3, b = a + 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5;
        const e = (d - SEG) / d, wa = i === 0 ? 0 : 0.5, wb = i === 0 ? 1 : 0.5;
        p[a] += dx * e * wa; p[a + 1] += dy * e * wa; p[a + 2] += dz * e * wa;
        p[b] -= dx * e * wb; p[b + 1] -= dy * e * wb; p[b + 2] -= dz * e * wb;
      }
    }
    // it slides over a shell, not through it
    const B = this.body;
    if (B) {
      _t.crossVectors(B.up, B.fwd);
      for (let i = 1; i < N; i++) {
        const j = i * 3, x = p[j] - B.pos.x, y = p[j + 1] - B.pos.y, z = p[j + 2] - B.pos.z;
        const a = (x * _t.x + y * _t.y + z * _t.z) / B.rad.x, b = (x * B.up.x + y * B.up.y + z * B.up.z) / B.rad.y, c = (x * B.fwd.x + y * B.fwd.y + z * B.fwd.z) / B.rad.z, m = a * a + b * b + c * c;
        if (m >= 1) continue;
        // (up and over the back, always the same way out)
        const lift = Math.sqrt(Math.max(0, 1 - a * a - c * c)) * B.rad.y - b * B.rad.y, k = Math.min(1, 0.3);
        p[j] += B.up.x * lift * k; p[j + 1] += B.up.y * lift * k; p[j + 2] += B.up.z * lift * k;
      }
    }
  }

  draw() {
    const { p, pos, nrm, t } = this;
    let o = 0;
    for (const [from, n, wide, off, side] of BLADES) {
      for (let i = 0; i < n; i++, o += 9) {
        const c = Math.min(N - 1, from + i), a = Math.max(0, c - 1) * 3, b = Math.min(N - 1, c + 1) * 3, j = c * 3, u = i / (n - 1);
        _t.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]).normalize();
        // its flat side turns slowly along its length, so it is seen from everywhere
        _s.set(-_t.z, 0, _t.x); if (_s.lengthSq() < 1e-3) _s.set(1, 0, 0); _s.normalize(); _n.crossVectors(_s, _t).normalize();
        const tw = 0.55 * Math.sin(u * 4.2 - t * 1.1 + from) + side * off * 1.8, cs = Math.cos(tw), sn = Math.sin(tw);
        _b.copy(_s).multiplyScalar(cs).addScaledVector(_n, sn); _n.multiplyScalar(cs).addScaledVector(_s, -sn);
        const w = wide * (1 - 0.5 * this.crownK) * Math.min(1, 0.18 + 3.2 * u) * Math.pow(Math.max(0, 1 - u * u * 0.94), 0.6), o1 = side * off * (1 - 0.85 * this.crownK) * Math.sin(Math.min(1, u * 1.3) * 1.75);
        const x = p[j] + _s.x * o1, y = p[j + 1] + off * 0.5 * u * (1 - this.crownK) + _s.y * o1, z = p[j + 2] + _s.z * o1;
        for (let k = 0; k < 3; k++) {
          const e = k - 1, ruf = e === 0 ? -0.18 * w : 0.24 * w * Math.sin(i * 1.55 + e * 1.3 + t * 2.2), q = o + k * 3;
          pos[q] = x + _b.x * w * e + _n.x * ruf; pos[q + 1] = y + _b.y * w * e + _n.y * ruf; pos[q + 2] = z + _b.z * w * e + _n.z * ruf;
          nrm[q] = _n.x + _b.x * e * 0.35; nrm[q + 1] = _n.y + _b.y * e * 0.35; nrm[q + 2] = _n.z + _b.z * e * 0.35;
        }
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.normal.needsUpdate = true;
    for (let i = 0; i < 6; i++) {
      const c = 1 + i, j = c * 3, a = i * 2.4, r = (0.085 - i * 0.006) * (1 - 0.35 * this.crownK);
      _m.makeScale(r, r * 1.15, r); _m.setPosition(p[j] + Math.cos(a) * 0.1, p[j + 1] + 0.07 + Math.sin(a * 1.7) * 0.04, p[j + 2] + Math.sin(a) * 0.1);
      this.bulbs.setMatrixAt(i, _m);
    }
    this.bulbs.instanceMatrix.needsUpdate = true;
    const m = 12; this.hp[0] = p[m]; this.hp[1] = p[m + 1]; this.hp[2] = p[m + 2];
    this.halo.geometry.attributes.position.needsUpdate = true;
    const g = this.glow * (0.92 + 0.08 * Math.sin(t * 3.1));
    this.mat.emissiveIntensity = 0.22 + 0.5 * g; this.bulbMat.emissiveIntensity = 0.2 + 0.5 * g; this.hu.uK.value = Math.max(0, 0.35 + 0.65 * g) * (1 - this.crownK); this.hu.uAim.value = this.aim * (1 - this.crownK); this.hu.uSeek.value = this.seek;
  }
}
