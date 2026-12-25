// A night of falling stars: in twos and threes, for three minutes, all of them away from one point of the sky, as they really come (the
// Twins in December, Perseus in August). Then one that is slower and brighter than the rest, and does not go out: it comes down into
// the sea not far away, sinks, and lies on the sand glowing for a minute and a half. Whoever is there first may keep it.
//
// Every streak is worked out from the record of the room (magic.js) and the clock. Where the big one falls is said by the window that
// leads, a few seconds before, because it should be near them: rec.b (when), rec.sx, rec.sz (where), rec.k (who has it: seat + 1)
import * as THREE from 'three';
import { U, GLSL_NOISE } from '../core/shared.js';
import { SITE } from '../world/ephemeris.js';
import { seabedY } from '../creatures/sealife.js';
import { surfaceHeight } from '../world/water.js';
import { clamp, lerp, mulberry32, smoothstep, TAU } from '../core/util.js';

const LAST = 182, BIG = [96, 138]; // seconds: how long they fall, and between which the big one does (sooner if she is up to see it)
const FALL = 3.9, SINK = 5.2, LIES = 90, REACH = 3.2; // its way down the sky, through the water, how long it glows, how near she takes it
const N = 18, RAD = Math.PI / 180;
// where they come from: right ascension and declination in degrees. (On a night that has no shower of its own: from between the Bears)
const RADIANT = { '12': [112.5, 33], '08': [48, 58] };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();
const R = Math.random;

// a place among the stars, in the world of the game (x north, y up, z east)
function skyDir(ra, dec, ms, out) {
  const d = ms / 86400e3 - 10957.5, h = (280.46061837 + 360.98564736629 * d + SITE.lon - ra) * RAD, l = SITE.lat * RAD, e = dec * RAD;
  return out.set(Math.sin(e) * Math.cos(l) - Math.cos(e) * Math.cos(h) * Math.sin(l), Math.sin(e) * Math.sin(l) + Math.cos(e) * Math.cos(h) * Math.cos(l), -Math.cos(e) * Math.sin(h)).normalize();
}

export class Stars {
  constructor(M) {
    this.M = M; const G = (this.game = M.game), add = (o, name) => { o.name = name; o.visible = false; o.frustumCulled = false; o.userData.shadowDone = true; G.scene.add(o); return o; };
    const quad = (n, attrs) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]); for (const k of attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = n; return g; };
    // ---- the streaks: in front of the sky, the way the green flash is (skyfx.js). aA: the tail's end and how wide; aB: the head and how bright; aC: color, and what kind
    const g = quad(N, ['aA', 'aB', 'aC']); this.A = g.attributes.aA; this.B = g.attributes.aB; this.C = g.attributes.aC;
    this.streaks = add(new THREE.Mesh(g, new THREE.ShaderMaterial({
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
        }` })), 'falling-stars');
    this.streaks.renderOrder = 1004; this.streaks.userData.layerDone = true;
    // ---- its light in the water and over it: soft round lights, a pale beam up to the surface, the column of spray. aA: where, how wide; aB: color and how bright; aC: how high, kind
    const h = quad(5, ['aA', 'aB', 'aC']); this.hA = h.attributes.aA; this.hB = h.attributes.aB; this.hC = h.attributes.aC;
    this.halos = add(new THREE.Mesh(h, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uFogExt: U.uFogExt },
      vertexShader: /* glsl */ `
        attribute vec4 aA; attribute vec4 aB; attribute vec4 aC; varying vec2 vP; varying vec4 vC; varying float vK; uniform vec4 uFogExt;
        void main(){
          vP = position.xy; vC = aB; vK = aC.y; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (aB.w <= 0.001) return;
          vec3 to = cameraPosition - aA.xyz; float d = length(to); vec4 mv = viewMatrix * vec4(aA.xyz, 1.0);
          if (aC.y < 0.5) mv.xyz += vec3(position.xy * aA.w, 0.0); // (a round light faces the lens; a tall one stands)
          else { vec3 s = normalize(vec3(to.z, 0.0, -to.x)); mv = viewMatrix * vec4(aA.xyz + s * position.x * aA.w + vec3(0.0, (position.y * 0.5 + 0.5) * aC.x, 0.0), 1.0); }
          if (uFogExt.w > 0.5) vC.rgb *= exp(-uFogExt.rgb * d * vec3(0.30, 0.42, 0.62)); // (it stays gold for longer than such a light would)
          vC.w *= smoothstep(0.4, 4.0, d) * mix(0.35, 1.0, smoothstep(2.0, 13.0, d)); gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying vec4 vC; varying float vK; uniform float uTime; ${GLSL_NOISE}
        void main(){
          float e, y = vP.y * 0.5 + 0.5, x = vP.x;
          if (vK < 0.5) { float r = length(vP); if (r > 1.0) discard; e = 0.75 * exp(-r * r * 22.0) + 0.25 * pow(1.0 - r, 2.6); }
          else if (vK < 1.5) { e = exp(-x * x * mix(26.0, 5.0, y)) * pow(1.0 - y, 1.4) * smoothstep(0.0, 0.04, y) * smoothstep(1.0, 0.8, abs(x)) * (0.7 + 0.5 * vnoise(vec2(x * 5.0, uTime * 0.35 + y))); }
          else { float n = vnoise(vec2(x * 3.5, y * 5.0 - uTime * 2.6)) * 0.6 + vnoise(vec2(x * 9.0, y * 12.0 - uTime * 4.2)) * 0.5, w = mix(0.62, 0.30, pow(y, 0.6)) * (0.75 + 0.5 * n); e = smoothstep(w, w * 0.2, abs(x)) * (1.0 - smoothstep(0.55, 1.0, y + 0.3 * n)) * (0.4 + 0.9 * n) * (0.35 + 0.65 * exp(-y * 2.2)); }
          gl_FragColor = vec4(vC.rgb * e * vC.w, 1.0);
        }` })), 'star-light');
    this.halos.renderOrder = 11;
    // ---- the light it throws on the sand round it: a net that is laid over the bed once, where it has come to lie
    const pool = new THREE.PlaneGeometry(2, 2, 20, 20).rotateX(-Math.PI / 2); pool.attributes.position.setUsage(THREE.DynamicDrawUsage); this.flat = pool.attributes.position.array.slice();
    this.pool = add(new THREE.Mesh(pool, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { uFogExt: U.uFogExt, uTime: U.uTime, uE: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying float vD; void main(){ vUv = uv * 2.0 - 1.0; vD = distance(position, cameraPosition); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; varying float vD; uniform float uE, uTime; uniform vec4 uFogExt; ${GLSL_NOISE} void main(){ float r = length(vUv); if (r > 1.0) discard; float g = 0.72 + 0.5 * vnoise(vUv * 34.0), e = pow(1.0 - r, 2.6) * (0.5 + 0.5 / (0.35 + r * 5.0)) * g; vec3 c = mix(vec3(1.0, 0.62, 0.26), vec3(0.45, 0.62, 0.6), smoothstep(0.1, 0.8, r)) * e * uE; if (uFogExt.w > 0.5) c *= exp(-uFogExt.rgb * vD * vec3(0.35, 0.5, 0.8)); gl_FragColor = vec4(c, 1.0); }` })), 'star-pool');
    this.pool.renderOrder = 5;
    // ---- the stone: a dark crust, and the fire still in its cracks
    const s = new THREE.IcosahedronGeometry(1, 3), v = s.attributes.position; for (let i = 0; i < v.count; i++) { _a.fromBufferAttribute(v, i); const k = 1 + 0.2 * Math.sin(_a.x * 3.1 + 1) * Math.sin(_a.y * 2.7) + 0.13 * Math.sin(_a.z * 5.3 + _a.x * 4.1) + 0.07 * Math.sin(_a.y * 11 + _a.z * 7) * Math.sin(_a.x * 9 + 2); v.setXYZ(i, _a.x * k * 1.12, _a.y * k * 0.84, _a.z * k); } s.computeVertexNormals();
    this.rock = add(new THREE.Mesh(s, new THREE.ShaderMaterial({ fog: false, uniforms: { uE: { value: 1 }, uTime: U.uTime, uFogExt: U.uFogExt, uFogDn: U.uFogDn },
      vertexShader: 'varying vec3 vO; varying vec3 vN; varying vec3 vW; void main(){ vO = position; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vO; varying vec3 vN; varying vec3 vW; uniform float uE, uTime; uniform vec4 uFogExt; uniform vec3 uFogDn; ${GLSL_NOISE}
        void main(){ float n = 0.5 * vnoise(vO.xy * 2.7 + vO.z * 1.9 + 31.0) + 0.5 * vnoise(vO.yz * 3.1 - vO.x * 1.6 + 57.0) + 0.3 * (vnoise(vO.xz * 5.0 + vO.y * 3.0) - 0.5), where = smoothstep(0.28, 0.50, vnoise(vO.zx * 1.7 + vO.y * 0.8 + 23.7));
          float cr = smoothstep(0.040, 0.004, abs(n - 0.5)) * where + 0.45 * smoothstep(0.05, 0.0, abs(vnoise(vO.xy * 4.3 + vO.z * 3.1) - 0.5)) * where * where, pit = vnoise(vO.xy * 9.0 + vO.z * 7.0) * vnoise(vO.yz * 14.0 + vO.x * 6.0) * 1.7, br = 0.75 + 0.25 * sin(uTime * 1.7 + vO.x * 3.0); vec3 V = normalize(cameraPosition - vW); float rim = pow(1.0 - max(dot(vN, V), 0.0), 2.0);
          vec3 fire = mix(vec3(1.0, 0.22, 0.03), vec3(1.0, 0.70, 0.30), cr * uE), col = vec3(0.060, 0.050, 0.046) * (0.35 + 1.2 * pit) * (0.55 + 0.45 * vN.y) + fire * (cr * 2.6 + 0.10 * where + 0.16 * rim) * uE * br;
          float d = distance(vW, cameraPosition); if (uFogExt.w > 0.5) { vec3 t = exp(-uFogExt.rgb * d); col = col * t + uFogDn * (1.0 - t); } gl_FragColor = vec4(col, 1.0); }` })), 'fallen-star');
    // and while it comes down, the sea mirrors it as it does the sun and the moon: at night the sun's place in the water (water.js) is free
    this.fire = { dir: new THREE.Vector3(0, 1, 0), e: 0 }; const W = G.water, was = W.update, F = this.fire, V = W.uniforms; W.update = function (...a) { was.apply(this, a); if (F.e > 0.001) { V.uGlintDir0.value.copy(F.dir); V.uGlintCol0.value.setRGB(1, 0.46, 0.15).multiplyScalar(F.e * F.k); } }; F.k = 1.5;
    this.at = new THREE.Vector3(); this.head = new THREE.Vector3(); this.dir = new THREE.Vector3(); this.rad = new THREE.Vector3(); this.list = [];
  }
  get dust() { return this.M.acts.glow && this.M.acts.glow.glow; } // (the sparks of the glowing water, in another color)

  // ---------------------------------------------------------------- the sky of this night
  chart(rec) {
    const rnd = mulberry32(rec.s), ms = this.M.ms, mon = String(new Date(ms - 12 * 3600e3).getUTCMonth() + 1).padStart(2, '0'), r = this.rad; let ra = RADIANT[mon];
    if (ra) skyDir(ra[0], ra[1], ms, r); if (!ra || r.y < 0.25) r.set(Math.cos(1.1) * 0.62, 0.78, Math.sin(1.1) * 0.62).normalize();
    this.list.length = 0;
    const one = (t, m) => {
      // (most of them where she was looking when it began, and as low as her lens sees them; the rest anywhere)
      const here = rnd() < 0.74, az = here ? rec.a + (rnd() - 0.5) * 1.7 : rnd() * TAU, el = (here ? 8 + 21 * rnd() : 12 + 45 * rnd()) * RAD, mid = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)), c = mid.dot(r), way = mid.clone().multiplyScalar(c).sub(r).normalize(), far = Math.sqrt(1 - c * c), len = (7 + 15 * rnd() + 9 * m) * RAD * clamp(far * 1.25, 0.35, 1);
      this.list.push({ t, m, len, mid, way, dur: len / ((24 + 14 * rnd()) * RAD), hue: rnd() });
    };
    let t = 1.2, k = 0;
    while (t < LAST - 4) {
      const n = k < 1 ? 1 : rnd() < 0.45 ? 3 : 2; for (let i = 0; i < n; i++) { const q = rnd(); one(t + i * (0.35 + 1.5 * rnd()), k === 0 ? 0.55 : i === 0 && k % 2 === 1 ? 0.72 + 0.28 * q : q < 0.5 ? 0.12 + 0.3 * q : 0.3 + 0.4 * q); }
      k++; t += 5.5 + 6.5 * rnd();
    }
  }
  over(T, rec) { const end = rec.b ? rec.b / 1000 + FALL + (rec.k ? (rec.kt || 0) / 1000 - rec.b / 1000 - FALL + 6 : SINK + LIES + 6) : 0; return T > Math.max(LAST, end); }
  start(rec) { this.chart(rec); this.streaks.visible = true; this.fell = 0; this.landed = false; this.took = 0; this.upT = 0; this.flick = 0; this.v = rec.v; if (this.dust) { this.dust.k = 1; this.dust.dots.visible = true; this.dust.dotMat.uniforms.uK.value = 1; } }
  stop() { this.fire.e = 0; for (const o of [this.streaks, this.halos, this.pool, this.rock]) o.visible = false; if (this.dust && !this.dust.on) { this.dust.k = 0; this.dust.dots.visible = false; } }

  // one streak into the picture: from a to b, w wide, this bright
  line(i, a, b, w, e, r, g, bl, kind = 0) { this.A.setXYZW(i, a.x, a.y, a.z, w); this.B.setXYZW(i, b.x, b.y, b.z, e); this.C.setXYZW(i, r, g, bl, kind); }
  halo(i, p, w, r, g, b, e, high = 0, kind = 0) { this.hA.setXYZW(i, p.x, p.y, p.z, w); this.hB.setXYZW(i, r, g, b, e); this.hC.setXYZW(i, high, kind, 0, 0); }

  update(dt, T, rec) {
    const G = this.game, cam = G.camera, P = G.player, under = G.atmos.underwater, D = cam.far * 0.6; let n = 0; this.spot = null;
    if (!under) this.upT += dt;
    // where on its way across the sky is the point k of it (0 where it begins, 1 where it ends)
    const on = (s, k, out) => { const a = (k - 0.5) * s.len; return out.copy(s.mid).multiplyScalar(Math.cos(a)).addScaledVector(s.way, Math.sin(a)).multiplyScalar(D).add(cam.position); };
    for (const s of this.list) {
      const t = T - s.t, stay = s.m > 0.7 ? 1.1 + 1.9 * (s.m - 0.7) / 0.3 : 0; if (t < 0 || t > s.dur + 0.25 + stay || n > N - 5) continue;
      const k = t / s.dur, e = s.m * s.m * 7.5 + 0.7, w = D * lerp(0.0030, 0.0066, s.m), g = s.hue;
      if (k < 1.25) {
        const h = Math.min(1, k), f = smoothstep(0, 0.12, k) * (k < 1 ? 0.55 + 0.45 * Math.sin(Math.min(1, k * 1.12) * Math.PI * 0.72) : Math.max(0, 1 - (k - 1) * 4)) * (s.m > 0.7 && k > 0.78 && k < 0.92 ? 1.7 : 1);
        on(s, Math.max(0, h - 0.42 - 0.2 * s.m), _a); on(s, h, _b); this.line(n++, _a, _b, w, e * f, lerp(0.75, 1, g), lerp(0.95, 0.92, g), lerp(0.88, 0.70, g));
        // (under the surface nothing is seen of it but that the water grows light for a moment)
        if (under && s.m > 0.7 && this.flick < 3) { if (!s.seen) { s.seen = true; this.flick++; } G.atmos.grade.exp *= 1 + 0.5 * f * (0.7 + 0.3 * Math.sin(T * 40)); }
        if (!under && s.m > 0.7) this.spot = _b;
      }
      if (stay && k > 0.45) { on(s, 0.12, _a); on(s, Math.min(1, k), _b); const o = Math.max(0, 1 - (t - s.dur * 0.6) / stay); this.line(n++, _a, _b, w * (0.7 + 1.5 * (1 - o)), e * 0.028 * o * o * smoothstep(0.45, 0.8, k), 0.55, 1, 0.82, 1); }
    }
    // the one that does not go out
    if (!rec.b && this.M.leads && T > BIG[0] && (T > BIG[1] || (!under && (P.atSurface || P.mode === 'air')))) this.aim(T, rec);
    if (rec.b) n = this.big(dt, T - rec.b / 1000, T, rec, n);
    for (let i = n; i < N; i++) this.B.setW(i, 0);
    this.A.needsUpdate = this.B.needsUpdate = this.C.needsUpdate = true;
    const tall = G.renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360)); this.streaks.material.uniforms.uPx.value = 1 / tall;
    if (this.dust) { this.dust.dotMat.uniforms.uH.value = tall; this.dust.send(); }
    if (!this.M.told && this.upT > 25 && T > 150 && this.spot) this.M.met('stars');
  }

  // where: eighty to a hundred and fifty away, over water, about where she looks
  aim(T, rec) {
    const P = this.game.player;
    for (let i = 0; i < 30; i++) {
      const a = P.aimYaw + (R() - 0.5) * (0.7 + i * 0.12), d = 84 + 50 * R(), x = P.pos.x + Math.sin(a) * d, z = P.pos.z + Math.cos(a) * d;
      if (Math.abs(x) > 185 || z > -75 || z < -1000 || Math.hypot(x + 14, z + 584) < 70) continue; // (not on the freighter)
      this.M.tell({ b: Math.round(T * 1000 + 1200), sx: +x.toFixed(1), sz: +z.toFixed(1), sa: +(a + (R() < 0.5 ? 1 : -1) * (0.26 + 0.34 * R())).toFixed(2) }); return;
    }
  }
  big(dt, t, T, rec, n) {
    const G = this.game, cam = G.camera, A = G.audio, under = G.atmos.underwater, D = this.dust, L = _c.set(rec.sx, 0, rec.sz); if (t < 0) return n;
    if (D) D.dotMat.uniforms.uTint.value.set(...(under ? [3.0, 1.1, 0.42] : [6.5, 2.3, 1.1]));
    if (!this.fell) { this.fell = 1; if (A.ready) { A.noiseHit(A.now, FALL, 'bandpass', 900, 260, 0.05, 0.6); A.noiseHit(A.now + 0.6, FALL - 0.4, 'lowpass', 120, 60, 0.2, 0.7); } }
    if (t < FALL) {
      // down the sky: from far off behind the place, and slower at the end
      const k = t / FALL, way = this.dir.set(Math.sin(rec.sa) * 0.9, 0.43, Math.cos(rec.sa) * 0.9).normalize(), far = 900 * Math.pow(1 - k, 1.18), h = this.head.copy(L).addScaledVector(way, far); h.y += surfaceHeight(L.x, L.z, G.time);
      const dist = h.distanceTo(cam.position), w = Math.max(3.2, dist * 0.017) * lerp(0.7, 1.35, k), f = smoothstep(0, 0.1, k) * (0.82 + 0.18 * Math.sin(T * 47) * Math.sin(T * 31)), e = lerp(4, 11, smoothstep(0, 0.8, k)) * f; this.fire.dir.copy(h).sub(cam.position).normalize(); this.fire.e = under ? 0 : smoothstep(0.1, 0.9, k) * f;
      _a.copy(h).addScaledVector(way, lerp(60, 170, smoothstep(0, 0.4, k))); this.line(n++, _a, h, w, e, 1, lerp(0.86, 0.66, k), lerp(0.6, 0.28, k), 2);
      _a.copy(L).addScaledVector(way, Math.min(900, far + 420)); this.line(n++, _a, h, w * 1.1, e * 0.045, 1, 0.5, 0.24, 1);
      // it breaks up a little: two pieces go their own way and are gone
      for (let i = 0; i < 2; i++) { const s = (k - 0.5 - i * 0.14) / 0.24; if (s > 0 && s < 1) { _d.set(way.z * (i ? 1 : -1), 0.35, -way.x * (i ? 1 : -1)); _b.copy(h).addScaledVector(way, 60 * s).addScaledVector(_d, 34 * s * s); _a.copy(_b).addScaledVector(way, 46); this.line(n++, _a, _b, w * 0.42, e * 0.45 * (1 - s) * (1 - s), 1, 0.6, 0.25, 2); } }
      if (under) G.atmos.grade.exp *= 1 + 0.55 * k * f; else this.glitter(dt, h, e / 11);
      // (it sheds embers all the way)
      if (D && !under) for (let i = dt * 70 * f; i > R(); i--) { _b.copy(h).addScaledVector(way, 4 + 60 * R() * R()); const j = dist * 0.004; _b.x += (R() - 0.5) * j * 3; _b.y += (R() - 0.5) * j * 3; _b.z += (R() - 0.5) * j * 3; if (_b.y > 2) D.spark(_b, -way.x * 9, -way.y * 6, -way.z * 9, 0.4 + 1.1 * R(), dist * 0.0028 * (0.5 + R()), 0.35 + 0.6 * R(), 2); }
      return n;
    }
    // it is in the sea
    this.fire.e = !under && t - FALL < 2.6 ? 0.8 * Math.exp(-(t - FALL) * 2.2) : 0; this.fire.dir.copy(L).setY(9).sub(cam.position).normalize();
    const i = t - FALL, bed = seabedY(rec.sx, rec.sz) + 0.30, sy = surfaceHeight(L.x, L.z, G.time);
    if (this.fell < 2) {
      this.fell = 2; this.rock.visible = this.halos.visible = true;
      if (i < 1.5) this.splash(L, sy);
      if (A.ready && i < 1.5) { const d = 0.1 + cam.position.distanceTo(L) / 340, v = under ? 0.5 : 0.9; A.noiseHit(A.now + d, 2.8, 'lowpass', 160, 40, 0.5 * v, 0.7); A.noiseHit(A.now + d + 0.12, 2.4, 'bandpass', 1300, 380, 0.13 * v, 0.6); }
    }
    G.atmos.grade.exp *= 1 + 1.15 * Math.exp(-i * 5.5) * (under ? 0.7 : 1);
    if (!this.M.told && i > 0.35 && i < 2 && !under && this.seen(L, 220)) this.M.met('stars');
    const down = clamp(i / SINK, 0, 1), y = lerp(sy - 0.3, bed, down * (1.6 - 0.6 * down)); let e = 1 - 0.55 * smoothstep(SINK, SINK + LIES, i); e *= 1 - smoothstep(SINK + LIES, SINK + LIES + 5, i);
    this.at.set(L.x + Math.sin(i * 1.4) * 1.1 * (1 - down), y, L.z + Math.cos(i * 1.1) * 0.9 * (1 - down));
    // the first one there has it: its light goes with her for a moment
    const who = this.whose(rec); let grab = 0;
    if (!rec.k && down >= 1 && e > 0.02) this.take(T, rec);
    if (rec.k && who) { grab = smoothstep(0, 0.9, T - rec.kt / 1000); this.at.lerp(_d.copy(who.pos).setY(who.pos.y + 0.2), grab); e *= 1 - smoothstep(1.4, 5, T - rec.kt / 1000); } else if (rec.k) e *= 1 - smoothstep(0, 2, T - rec.kt / 1000);
    if (rec.k && !this.took && T - rec.kt / 1000 > 0.8) { this.took = 1; if (who === G.player) this.M.keepStar(rec); }
    const a = this.at, br = 0.92 + 0.08 * Math.sin(T * 1.7), rk = this.rock; rk.position.copy(a); rk.rotation.set(0.4 + i * (1 - down), 0.8 + i * 0.7 * (1 - down), 0.2); rk.scale.setScalar(0.56 * (1 - grab * 0.98)); rk.material.uniforms.uE.value = e; rk.visible = grab < 0.98 && e > 0.01;
    this.halo(0, a, 2.6, 1, 0.78, 0.45, 2.1 * e * br); this.halo(1, a, 13, 1, 0.56, 0.26, 0.42 * e * br); if (i < 2.4) this.halo(2, _d.set(L.x, sy + 5, L.z), 38, 1, 0.52, 0.20, under ? 0 : 0.5 * Math.exp(-i * 1.5)); else this.halo(2, a, 34, 0.42, 0.60, 0.62, 0.15 * e * br * (1 - grab) * smoothstep(2.4, 4, i));
    _d.set(a.x, a.y, a.z); this.halo(3, _d, 3.4, 0.62, 0.78, 0.72, 0.20 * e * br * down * (1 - grab), Math.max(0.5, -a.y - 0.15), 1);
    const up = i < 3.4 ? smoothstep(0, 0.45, i) : 0; _d.set(L.x, sy - 0.4, L.z); this.halo(4, _d, 9.5 + i * 1.8, 1, lerp(0.60, 0.80, smoothstep(0.4, 2.4, i)), lerp(0.24, 0.72, smoothstep(0.4, 2.4, i)), i < 3.4 && !under ? 0.95 * Math.exp(-i * 0.95) * up : 0, 31 * Math.min(1, i * 2.6) * (1 - 0.42 * smoothstep(0.9, 3.4, i)), 2);
    this.hA.needsUpdate = this.hB.needsUpdate = this.hC.needsUpdate = true;
    if (down >= 1 && !this.landed) { this.landed = true; this.lay(rec); }
    this.pool.visible = this.landed && !rec.k && e > 0.01; this.pool.material.uniforms.uE.value = 1.25 * e * br;
    // it hisses for a while: bubbles, and embers in the first of the water
    if (cam.position.distanceToSquared(a) < 90 * 90) {
      if (R() < dt * (down < 1 ? 60 : 9 * e)) G.particles.bubbles.spawn(a.x + (R() - 0.5) * 0.7, a.y + 0.3, a.z + (R() - 0.5) * 0.7, (R() - 0.5) * 0.3, 0.6, (R() - 0.5) * 0.3, 3 + 2 * R(), 0.05 + 0.05 * R(), null);
      if (D && down < 1 && R() < dt * 90) { _d.set(a.x + (R() - 0.5) * 0.8, a.y + 0.3 + R(), a.z + (R() - 0.5) * 0.8); if (_d.y < -0.1) D.spark(_d, (R() - 0.5) * 1.2, 0.6, (R() - 0.5) * 1.2, 0.8 + 2 * R(), 0.07, 0.4 + 0.5 * R()); }
    }
    if (!this.M.told && down >= 1 && this.seen(a, 15)) this.M.met('stars');
    return n;
  }
  seen(p, far) { const c = this.game.camera; if (c.position.distanceTo(p) > far) return false; _d.copy(p).project(c); return _d.z < 1 && Math.abs(_d.x) < 0.8 && Math.abs(_d.y) < 0.8; }
  whose(rec) { const G = this.game; if (!rec.k) return null; return !G.net.active || rec.k === (G.net.slot || 0) + 1 ? G.player : G.coop && G.coop.partner; }
  take(T, rec) {
    const G = this.game, P = G.player; if (P.mode !== 'swim' || !P.control || P.pos.distanceTo(this.at) > REACH) return;
    this.M.tell({ k: (G.net.active ? G.net.slot || 0 : 0) + 1, kt: Math.round(T * 1000) });
  }

  // the path it lays on the water while it comes down: glints about the place where the sea would mirror it
  glitter(dt, h, e) {
    const G = this.game, c = G.camera.position, D = this.dust; if (!D || c.y < 0.2) return;
    for (let k = Math.min(16, dt * 620 * e); k > R(); k--) {
      const y = c.y / (c.y + h.y * (0.25 + 1.5 * R())); _a.set(lerp(c.x, h.x, y), 0, lerp(c.z, h.z, y)); const d = Math.hypot(_a.x - c.x, _a.z - c.z); if (d > 420 || d < 2) continue;
      _a.x += (R() - 0.5) * (1 + d * 0.16); _a.z += (R() - 0.5) * (1 + d * 0.16); _a.y = surfaceHeight(_a.x, _a.z, G.time) + 0.16; D.spark(_a, 0, 0, 0, 0.1 + 0.22 * R(), 0.02 + 0.0085 * d, 0.35 + 0.6 * R());
    }
  }
  splash(L, sy) {
    const D = this.dust, S = this.game.particles.splash; if (!D) return;
    for (let i = 0; i < 620; i++) { const an = R() * TAU, r = R() * 1.6, up = i < 420 ? 7 + 17 * R() * R() + 5 * R() : 3 + 5 * R(), out = i < 420 ? 0.6 + 2.4 * R() : 5 + 8 * R(); _a.set(L.x + Math.cos(an) * r, sy + 0.2, L.z + Math.sin(an) * r); D.spark(_a, Math.cos(an) * out, up, Math.sin(an) * out, Math.min(3.6, up / 6.2 + 0.25), 0.22 + 0.34 * R(), 0.25 + 0.6 * R(), 13); }
    for (let i = 0; i < 60; i++) { const an = R() * TAU, up = 6 + 12 * R(); S.spawn(L.x + Math.cos(an), sy, L.z + Math.sin(an), Math.cos(an) * 3 * R(), up, Math.sin(an) * 3 * R(), up / 7, 0.5 + 0.5 * R(), null); }
  }
  lay(rec) { const p = this.pool.geometry.attributes.position, f = this.flat, W = 11; for (let i = 0; i < p.count; i++) { const x = rec.sx + f[i * 3] * W, z = rec.sz + f[i * 3 + 2] * W; p.setXYZ(i, x, seabedY(x, z) + 0.09, z); } p.needsUpdate = true; }
}
