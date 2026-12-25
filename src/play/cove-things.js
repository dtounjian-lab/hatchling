// What lies in the cove, drawn: every find is one shape shared by all of its kind, so forty things are a dozen draw calls.
// Under each of them a soft shadow, and beside a piece of sea glass the colour the light takes on its way through it.
import * as THREE from 'three';
import { U } from '../core/shared.js';
import { COVE as C } from './tune.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const flat = (n) => { const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aTint', a); return g; };
const mesh = (group, name, g, mat, cap, order) => { const m = new THREE.InstancedMesh(g, mat, cap); m.count = 0; m.visible = false; m.name = 'cove:' + name; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.userData.shadowDone = true; m.userData.shadowCast = 0; m.renderOrder = order; group.add(m); return m; };
const VERT = 'attribute vec4 aTint; varying vec4 vC; varying vec2 vQ; varying vec3 vW; void main(){ vC = aTint; vQ = position.xz * 2.0; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';

export class CoveThings {
  constructor(game, group, place) {
    this.game = game; this.place = place; this.K = {}; this.cap = C.most + C.pebbles + 6;
    const T = game.treasures;
    for (const t of T.list) {
      const parts = [];
      for (const o of T.make(t.id).children) {
        const m = mesh(group, 'find.' + t.id, o.geometry, o.material, this.cap, 0);
        m.receiveShadow = true; m.userData.shadowCast = 2; m.frustumCulled = false; parts.push(m);
      }
      const b = new THREE.Box3(); for (const o of parts) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox); }
      this.K[t.id] = { parts, n: 0, was: -1, glass: t.color ? _c.set(t.color).toArray() : null, wide: Math.max(b.max.x - b.min.x, b.max.z - b.min.z), high: b.max.y };
    }
    // the shadow under a thing, and the ring that says where the next one will lie (w above 1: a ring)
    this.shade = mesh(group, 'shade', flat(this.cap + 8), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -5, vertexShader: VERT,
      fragmentShader: `varying vec4 vC; varying vec2 vQ; varying vec3 vW; void main(){ float d = length(vQ), a;
        if (vC.w > 1.0) { float w = 0.03 + fwidth(d); a = (1.0 - smoothstep(0.0, w, abs(d - 0.86))) * (vC.w - 1.0) + 0.16 * (1.0 - smoothstep(0.2, 0.9, d)) * (vC.w - 1.0); }
        else { float k = max(0.0, 1.0 - d); a = k * sqrt(k) * vC.w; }
        a *= 1.0 - smoothstep(30.0, 46.0, distance(vW, cameraPosition)); if (a < 0.004) discard; gl_FragColor = vec4(vC.rgb, a); }`,
    }), this.cap + 8, 2);
    // light through glass: longer away from the sun, brightest where it is gathered, and never still, because the water above is not
    this.beam = mesh(group, 'glow', flat(this.cap), new THREE.ShaderMaterial({
      // (it stains what lies under it, as a church window does: on sand this bright a light laid on top would only make white)
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -6, uniforms: { uTime: U.uTime, uDay: U.uDay, uK: { value: C.glow } }, vertexShader: VERT,
      fragmentShader: `uniform float uTime, uDay, uK; varying vec4 vC; varying vec2 vQ; varying vec3 vW; void main(){
        vec2 q = vQ; float d = length(q), k = max(0.0, 1.0 - d);
        float a1 = sin(vW.x * 5.1 + uTime * 1.1 + sin(vW.z * 4.3 - uTime * 0.7) * 1.6), a2 = sin(vW.z * 5.7 - uTime * 0.9 + sin(vW.x * 3.9 + uTime * 0.8) * 1.6);
        float net = 1.0 - abs(a1 + a2) * 0.5; net = net * net * net;
        vec2 h = q - vec2(0.0, -0.34); float hot = max(0.0, 1.0 - length(h) * 2.2);
        float a = (k * k * (0.5 + 0.8 * net) + hot * hot * 0.55) * vC.w * uK * (0.12 + 0.88 * uDay);
        a *= 1.0 - smoothstep(26.0, 52.0, distance(vW, cameraPosition));
        vec3 col = mix(vC.rgb / max(max(vC.r, vC.g), max(vC.b, 0.05)), vec3(1.0), 0.2);
        gl_FragColor = vec4(mix(vec3(1.0), col, clamp(a, 0.0, 0.92)) * (1.0 + 0.55 * a * (0.35 + net)), 1.0); }`,
    }), this.cap, 3);
    this.shade.frustumCulled = this.beam.frustumCulled = false;
    this.shade.material.userData.decal = this.beam.material.userData.decal = true; // (they belong to the sand: drawn with it, under the water)
    this.n1 = this.n2 = 0;
  }
  // everything there is in this frame, from the top (only what has changed is sent on)
  begin() { for (const k in this.K) this.K[k].n = 0; this.n1 = this.n2 = 0; this.ch1 = this.ch2 = false; }
  write(m, i) { const a = m.instanceMatrix.array, e = _m.elements, o = i * 16; let ch = false; for (let k = 0; k < 16; k++) if (Math.abs(a[o + k] - e[k]) > 1e-5) { a[o + k] = e[k]; ch = true; } return ch; }
  tint(m, i, r, g, b, w) { const a = m.geometry.attributes.aTint, q = a.array, o = i * 4; if (Math.abs(q[o] - r) + Math.abs(q[o + 1] - g) + Math.abs(q[o + 2] - b) + Math.abs(q[o + 3] - w) < 1e-3) return false; q[o] = r; q[o + 1] = g; q[o + 2] = b; q[o + 3] = w; return true; }
  // a find at a point (y: where its foot is), turned and tipped, so big. floor: the sand under it. The colour it throws is made here too
  add(id, x, y, z, yaw, s = 1, tipX = 0, tipZ = 0, floor = y, light = 1) {
    const K = this.K[id]; if (!K || K.n >= this.cap) return;
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(tipX, yaw, tipZ, 'YXZ')), _s.setScalar(s));
    let ch = false; for (const m of K.parts) ch = this.write(m, K.n) || ch; if (ch) K.ch = true; K.n++;
    const up = Math.max(0, y - floor), near = 1 / (1 + up * 1.6);
    this.spot(x, floor, z, K.wide * s * (1.25 + up * 0.5), 0.01, 0.03, 0.05, 0.5 * near);
    if (K.glass && light > 0) this.shine(x, floor, z, K.glass, s, up + K.high * s * 0.5, light);
  }
  spot(x, y, z, size, r, g, b, a) {
    if (this.n1 >= this.cap + 8) return;
    _m.compose(_p.set(x, y + 0.025, z), _q.identity(), _s.set(size, 1, size)); const w = this.write(this.shade, this.n1), t = this.tint(this.shade, this.n1, r, g, b, a); this.ch1 ||= w || t; this.n1++;
  }
  shine(x, y, z, col, s, high, k) {
    if (this.n2 >= this.cap) return;
    const d = U.uCausticDir.value, f = Math.min(1.1, 1 / Math.max(0.25, -d.y)), lx = d.x * f * high, lz = d.z * f * high, yaw = Math.atan2(-d.x, -d.z), wide = s * (2.3 + high * 0.6);
    _m.compose(_p.set(x + lx + d.x * wide * 0.32, y + 0.035, z + lz + d.z * wide * 0.32), _q.setFromEuler(_e.set(0, yaw, 0)), _s.set(wide, 1, wide * 1.35));
    const w = this.write(this.beam, this.n2), t = this.tint(this.beam, this.n2, col[0], col[1], col[2], k); this.ch2 ||= w || t; this.n2++;
  }
  end() {
    for (const id in this.K) { const K = this.K[id]; if (K.n !== K.was || K.ch) for (const m of K.parts) { m.count = K.n; m.visible = K.n > 0; m.instanceMatrix.needsUpdate = true; } K.was = K.n; K.ch = false; }
    for (const [m, n, ch] of [[this.shade, this.n1, this.ch1], [this.beam, this.n2, this.ch2]]) { if (ch) { m.instanceMatrix.needsUpdate = true; m.geometry.attributes.aTint.needsUpdate = true; } if (m.count !== n) { m.count = n; m.visible = n > 0; } }
  }
  high(id) { return this.K[id] ? this.K[id].high : 0.6; }
}

// The marks somebody small left in the sand, dragging something that is not theirs
export class CoveTracks {
  constructor(group) {
    this.cap = 44;
    this.m = mesh(group, 'tracks', flat(this.cap), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -5, vertexShader: VERT,
      // (a groove down the middle, and four small holes to each side of it)
      fragmentShader: `varying vec4 vC; varying vec2 vQ; varying vec3 vW; void main(){
        float end = 1.0 - smoothstep(0.75, 1.0, abs(vQ.y)), gr = (1.0 - smoothstep(0.05, 0.2, abs(vQ.x + 0.05 * sin(vQ.y * 5.0 + vC.x * 9.0)))) * end;
        vec2 h = vec2(abs(vQ.x) - 0.56 - 0.12 * sin(vQ.y * 7.0), fract(vQ.y * 2.0 + step(0.0, vQ.x) * 0.5) - 0.5); float dot4 = 1.0 - smoothstep(0.08, 0.2, length(h * vec2(1.0, 0.55)));
        float a = max(gr * 0.65, dot4 * end) * vC.w * (1.0 - smoothstep(16.0, 30.0, distance(vW, cameraPosition)));
        if (a < 0.004) discard; gl_FragColor = vec4(0.05, 0.05, 0.045, a); }`,
    }), this.cap, 2);
    this.m.material.userData.decal = true; this.m.frustumCulled = false;
  }
  hide() { this.m.count = 0; this.m.visible = false; }
  // along a line of points on the sand
  lay(pts, floor, clear = null) {
    let n = 0, seg = 0, left = 0.6; const at = this.m.geometry.attributes.aTint, step = 0.92;
    for (let i = 1; i < pts.length && n < this.cap; i++) {
      const a = pts[i - 1], b = pts[i], l = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z);
      for (; left < l && n < this.cap; left += step) {
        const u = left / l, w = Math.sin((seg + left) * 0.7) * 0.22, x = a.x + (b.x - a.x) * u + Math.cos(yaw) * w, z = a.z + (b.z - a.z) * u - Math.sin(yaw) * w; if (clear && !clear(x, z)) continue;
        this.m.setMatrixAt(n, _m.compose(_p.set(x, floor(x, z) + 0.03, z), _q.setFromEuler(_e.set(0, yaw + Math.cos((seg + left) * 0.7) * 0.15, 0)), _s.set(0.72, 1, 1))); at.setXYZW(n, (n * 0.37) % 1, 0, 0, 0.62); n++;
      }
      left -= l; seg += l;
    }
    this.m.count = n; this.m.visible = n > 0; this.m.instanceMatrix.needsUpdate = true; at.needsUpdate = true;
  }
}
