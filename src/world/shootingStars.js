// Now and then a star falls, on any clear night, over the beach and over the sea. Not the big night of falling stars (today/magic-stars.js):
// one at a time, a quiet one every quarter to half minute, and once in a while a bright one that leaves its trace standing for a second.
// When and where is worked out from the clock the two windows share, so both see the same star. game.parts.falls.wish() lets one fall now
// (when the last egg has dropped).
import * as THREE from 'three';
import { Part } from '../core/part.js';
import { TUNE } from '../tuning.js';
import { GLSL_NOISE } from '../core/shared.js';
import { clamp, lerp, smoothstep, TAU } from '../core/util.js';

// ---- a streak in front of the sky. aA: the tail's end and how wide; aB: the head and how bright; aC: color, and what kind (1: the trace that stays, 2: the one that comes down)
export function streakMesh(n) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
  for (const k of ['aA', 'aB', 'aC']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = n;
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide, uniforms: { uPx: { value: 0.002 } },
    vertexShader: /* glsl */ `
      attribute vec4 aA; attribute vec4 aB; attribute vec4 aC; uniform float uPx; varying vec3 vP; varying vec4 vC; varying float vE; varying float vPx;
      void main(){
        vC = aC; vE = aB.w; vP = vec3(0.0); vPx = 1.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (aB.w <= 0.0) return;
        vec3 d = aB.xyz - aA.xyz; float L = max(length(d), 1e-3); d /= L; vec3 at = mix(aA.xyz, aB.xyz, position.x * 0.5 + 0.5), s = normalize(cross(d, cameraPosition - at));
        float w = aA.w; vPx = w / (distance(at, cameraPosition) * uPx); at += d * position.x * w + s * position.y * w; vP = vec3((position.x * 0.5 + 0.5) * (L + 2.0 * w) / w - 1.0, position.y, L / w);
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP; varying vec4 vC; varying float vE; varying float vPx; ${GLSL_NOISE}
      void main(){
        float u = clamp(vP.x / vP.z, 0.0, 1.0), y = vP.y, over = max(vP.x - vP.z, 0.0) + max(-vP.x, 0.0), e; vec3 c = vC.rgb;
        if (vC.w > 0.5 && vC.w < 1.5) { // what stays behind in the air for a second: thin, a little ragged, brightest in the middle
          float K = min(14.0, vPx * vPx * 0.35), r = 0.35 + 0.9 * vnoise(vec2(vP.x * 0.16, 3.0)); y += 0.5 * (vnoise(vec2(vP.x * 0.07, 9.0)) - 0.5); e = exp(-y * y * K) * sqrt(K / 14.0) * smoothstep(0.0, 0.3, u) * smoothstep(1.0, 0.72, u) * r;
        } else {
          // (never thinner than a pixel can show: it would break into dashes)
          float k = pow(u, 2.4), K0 = mix(420.0, 60.0, k), K = min(K0, vPx * vPx * 0.35), core = exp(-y * y * K) * sqrt(K / K0), q = length(vec2(vP.x - vP.z, y));
          if (vC.w > 1.5) c = mix(vec3(1.0, 0.20, 0.04), c, smoothstep(0.05, 0.95, u));
          e = k * core * exp(-over * over * 30.0) + 0.9 * exp(-q * q * 34.0) + 0.06 * exp(-q * 3.6) * smoothstep(1.0, 0.55, q);
          c = mix(c, vec3(1.0), 0.55 * exp(-q * q * 40.0));
        }
        gl_FragColor = vec4(c * e * vE, 1.0);
      }` }));
}

const N = 4, RAD = Math.PI / 180;
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const hash = (i, k) => { let h = (Math.imul(i | 0, 374761393) + Math.imul(k | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class ShootingStars extends Part {
  static id = 'falls';
  constructor(game) { super(game); this.extra = null; this.old = null; }

  async load() {
    const m = streakMesh(N); m.name = 'a falling star'; m.visible = false; m.frustumCulled = false; m.renderOrder = 1004; m.userData.shadowDone = m.userData.layerDone = true;
    this.A = m.geometry.attributes.aA; this.B = m.geometry.attributes.aB; this.C = m.geometry.attributes.aC; this.game.scene.add(m); this.mesh = m;
  }
  rest() { if (this.mesh) this.mesh.visible = false; this.extra = null; }
  onChapter() { this.extra = null; }
  wish() { this.say('wish', { t: this.game.time + 0.4 }); }
  hear(k, d) { if (k === 'wish') { const t = d.t > this.game.time - 3 && d.t < this.game.time + 6 ? d.t : this.game.time + 0.4; this.extra = this.one(Math.floor(t * 7), t, 1); } }

  // number i of the night: when it falls, where, how far and how bright. Low over the sea as often as over the land, and never right overhead
  one(i, t, bright = 0) {
    const F = TUNE.falls, h = (k) => hash(i, k + 17), m = bright || (h(1) < F.rare ? 0.75 + 0.25 * h(2) : 0.2 + 0.36 * h(2)), sea = bright || h(3) < 0.6;
    const az = (sea ? Math.PI : 0) + (h(4) - 0.5) * (bright ? 0.7 : 2.0), el = (bright ? 24 : 15 + 30 * h(5)) * RAD, tilt = (h(6) < 0.5 ? -1 : 1) * lerp(0.35, 1.2, h(7)), len = (9 + 12 * h(8) + 8 * m) * RAD;
    const mid = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)), side = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), down = new THREE.Vector3().crossVectors(side, mid).normalize(); if (down.y > 0) down.negate();
    return { t, m, len, mid, way: side.multiplyScalar(Math.sin(tilt)).addScaledVector(down, Math.cos(tilt)).normalize(), dur: len / ((22 + 14 * h(9)) * RAD), hue: h(10) };
  }

  late() {
    const G = this.game, m = this.mesh, F = TUNE.falls; if (!m) return;
    const el = Math.asin(clamp(G.skyfx.sunW.y, -1, 1)) / RAD, K = smoothstep(F.sun[0], F.sun[1], el) * (1 - smoothstep(0.1, 0.5, G.skyfx.wet || 0));
    if (K <= 0 || G.atmos.underwater) { m.visible = false; return; }
    const T = G.time, i = Math.floor(T / F.every); let n = 0;
    if (!this.cur || this.cur.i !== i) { this.old = this.cur; this.cur = this.one(i, i * F.every + (0.1 + 0.75 * hash(i, 5)) * F.every); this.cur.i = i; }
    for (const s of [this.cur, this.old, this.extra]) if (s && n < N - 1) n = this.streak(s, T - s.t, K, n);
    m.visible = n > 0; if (!n) return;
    for (let k = n; k < N; k++) this.B.setW(k, 0);
    this.A.needsUpdate = this.B.needsUpdate = this.C.needsUpdate = true;
    m.material.uniforms.uPx.value = (2 * Math.tan((G.camera.fov * Math.PI) / 360)) / G.renderer.domElement.height;
  }

  streak(s, t, K, n) {
    const stay = s.m > 0.7 ? 1.3 : 0, k = t / s.dur; if (t < 0 || t > s.dur * 1.25 + stay) return n;
    const cam = this.game.camera, D = cam.far * 0.6, w = D * lerp(0.0024, 0.0054, s.m), e = (s.m * s.m * 6 + 0.7) * K, g = s.hue;
    const on = (q, out) => { const a = (q - 0.5) * s.len; return out.copy(s.mid).multiplyScalar(Math.cos(a)).addScaledVector(s.way, Math.sin(a)).multiplyScalar(D).add(cam.position); };
    if (k < 1.25) {
      const h = Math.min(1, k), f = smoothstep(0, 0.14, k) * (k < 1 ? 0.55 + 0.45 * Math.sin(Math.min(1, k * 1.12) * TAU * 0.36) : Math.max(0, 1 - (k - 1) * 4));
      on(Math.max(0, h - 0.4 - 0.2 * s.m), _a); on(h, _b); this.put(n++, _a, _b, w, e * f, lerp(0.75, 1, g), lerp(0.95, 0.92, g), lerp(0.88, 0.7, g), 0);
    }
    if (stay && k > 0.45) { const o = Math.max(0, 1 - (t - s.dur * 0.6) / stay); on(0.12, _a); on(Math.min(1, k), _b); this.put(n++, _a, _b, w * (0.7 + 1.5 * (1 - o)), e * 0.028 * o * o * smoothstep(0.45, 0.8, k), 0.55, 1, 0.82, 1); }
    return n;
  }
  put(i, a, b, w, e, r, g, bl, kind) { this.A.setXYZW(i, a.x, a.y, a.z, w); this.B.setXYZW(i, b.x, b.y, b.z, e); this.C.setXYZW(i, r, g, bl, kind); }
}
