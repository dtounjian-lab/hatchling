// GPU FFT ocean detail (Tessendorf). A JONSWAP wind-sea spectrum is evolved on the
// GPU and inverse transformed with a Stockham FFT into up to three tiling cascades.
// Each cascade becomes a mipmapped texture of surface slopes, slope variance (so
// distant water gets rougher instead of sparkling) and foam born where the choppy
// surface folds (Jacobian < bias), which then lingers and fades.
// It is visual only: gameplay keeps reading surfaceHeight(), and these waves shade
// the surface without moving vertices, so the two can never drift apart.
import * as THREE from 'three';

const G = 9.81;
// L1 / L2 = 4, so cascades 1 and 2 tile together (the caustics use their sum)
export const CASCADE_L = [53.7, 11.3, 2.825];
const LOOP = 200; // seconds; frequencies are quantized so the sea repeats exactly
const W0 = (Math.PI * 2) / LOOP;
export const WIND = { speed: 6.5, fetch: 32000, dir: new THREE.Vector2(0.18, 1).normalize() };
// The FFT here sums with e^(-ikx); this flips which way each spectrum term travels.
// Verified with a single-mode readback (see bench.oceanSelfTest).
export const TRAVEL_SIGN = 1;

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function lgamma(x) {
  // Lanczos approximation
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

// JONSWAP frequency spectrum with Mitsuyasu/Hasselmann directional spreading,
// converted to a wavenumber spectrum (variance per (rad/m)^2).
function makeSpectrum(U10, F) {
  const alpha = 0.076 * Math.pow((U10 * U10) / (F * G), 0.22);
  const wp = 22 * Math.pow((G * G) / (U10 * F), 1 / 3);
  const sp = 11.5 * Math.pow((wp * U10) / G, -2.5);
  return (k, theta) => {
    if (k < 1e-6) return 0;
    const w = Math.sqrt(G * k);
    const sigma = w <= wp ? 0.07 : 0.09;
    const r = Math.exp(-((w - wp) ** 2) / (2 * sigma * sigma * wp * wp));
    const S = ((alpha * G * G) / w ** 5) * Math.exp(-1.25 * (wp / w) ** 4) * Math.pow(3.3, r);
    const s = Math.max(0.5, w <= wp ? sp * Math.pow(w / wp, 5) : sp * Math.pow(w / wp, -2.5));
    const norm = Math.exp((2 * s - 1) * Math.LN2 + 2 * lgamma(s + 1) - lgamma(2 * s + 1)) / Math.PI;
    const D = norm * Math.pow(Math.abs(Math.cos(theta / 2)), 2 * s);
    // capillary damping keeps the finest cascade from aliasing
    return ((S * D * G) / (2 * w) / k) * Math.exp(-((k / 140) ** 2));
  };
}

// Initial spectrum for one cascade: RG = h0(k), BA = conj(h0(-k)). Only wavenumbers
// in [kLo, kHi) are kept so cascades never double count a wave.
function buildH0(N, L, kLo, kHi, spec, seed) {
  const rand = mulberry32(seed);
  const amp = new Float32Array(N * N * 2);
  const dk = (Math.PI * 2) / L;
  const wdir = Math.atan2(WIND.dir.y, WIND.dir.x);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const n = i < N / 2 ? i : i - N, m = j < N / 2 ? j : j - N;
      const kx = n * dk, kz = m * dk, k = Math.hypot(kx, kz);
      let a = 0;
      if (k >= kLo && k < kHi && i !== N / 2 && j !== N / 2) {
        // direction this term travels in, relative to the wind
        const th = Math.atan2(TRAVEL_SIGN * kz, TRAVEL_SIGN * kx) - wdir;
        a = Math.sqrt((spec(k, th) * dk * dk) / 2);
      }
      // Box-Muller gaussian pair
      const u1 = Math.max(1e-9, rand()), u2 = rand();
      const r = Math.sqrt(-2 * Math.log(u1));
      const o = (j * N + i) * 2;
      amp[o] = a * r * Math.cos(Math.PI * 2 * u2) / Math.SQRT2;
      amp[o + 1] = a * r * Math.sin(Math.PI * 2 * u2) / Math.SQRT2;
    }
  }
  const data = new Float32Array(N * N * 4);
  let var_h = 0, mss = 0;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const o = (j * N + i) * 2, d = (j * N + i) * 4;
      const ni = (N - i) % N, nj = (N - j) % N, no = (nj * N + ni) * 2;
      data[d] = amp[o]; data[d + 1] = amp[o + 1];
      data[d + 2] = amp[no]; data[d + 3] = -amp[no + 1];
      const n = i < N / 2 ? i : i - N, m = j < N / 2 ? j : j - N;
      const k2 = (n * n + m * m) * dk * dk;
      const p = amp[o] ** 2 + amp[o + 1] ** 2;
      var_h += 2 * p; mss += 2 * p * k2;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return { tex, rmsH: Math.sqrt(var_h), mss };
}

const VERT = /* glsl */ `void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const list = (C, f) => Array.from({ length: C }, (_, i) => f(i)).join('\n');
const CMUL = /* glsl */ `vec2 cmul(vec2 a, vec2 b){ return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }`;

// One Stockham FFT stage of radix R (mixed radix 8, 8, 2 for N = 128), horizontal or
// vertical, for every cascade at once. The first stage evaluates the time-evolved
// spectrum straight from h0, so the whole transform takes 6 passes instead of 15.
function fftFrag(C, N, R, first) {
  return /* glsl */ `
  ${list(C, (i) => `uniform sampler2D uIn${i};`)}
  uniform float uNs; uniform float uHoriz; uniform float uT; uniform float uChop; uniform vec3 uL;
  ${list(C, (i) => `layout(location = ${i}) out vec4 o${i};`)}
  ${CMUL}
  vec4 fetchIn(sampler2D t, ivec2 p, float L){
    ${first ? `
    // spectrum at time t: h = h0(k) e^(iwt) + conj(h0(-k)) e^(-iwt), packed as (Dx + i h, Dz)
    float N = ${N}.0;
    vec2 fc = vec2(p);
    vec2 nm = vec2(fc.x < N * 0.5 ? fc.x : fc.x - N, fc.y < N * 0.5 ? fc.y : fc.y - N);
    vec2 k = 6.28318530718 * nm / L;
    float kl = length(k);
    vec4 h0 = texelFetch(t, p, 0);
    float w = floor(sqrt(9.81 * kl) / ${W0.toFixed(8)}) * ${W0.toFixed(8)};
    float ph = w * uT;
    vec2 e = vec2(cos(ph), sin(ph));
    vec2 h = cmul(h0.xy, e) + cmul(h0.zw, vec2(e.x, -e.y));
    vec2 ih = vec2(-h.y, h.x);
    vec2 kn = kl > 1e-6 ? k / kl : vec2(0.0);
    // choppy horizontal displacement D = -i k/|k| h
    return vec4(-ih * kn.x * uChop + ih, -ih * kn.y * uChop);` : 'return texelFetch(t, p, 0);'}
  }
  void main(){
    vec2 fc = floor(gl_FragCoord.xy);
    float d = uHoriz > 0.5 ? fc.x : fc.y;
    float other = uHoriz > 0.5 ? fc.y : fc.x;
    float NsR = uNs * ${R}.0;
    float j = floor(d / NsR) * uNs + mod(d, uNs);
    float phi = -6.28318530718 * mod(d, NsR) / NsR;
    ${list(C, (i) => `vec4 a${i} = vec4(0.0);`)}
    for (int s = 0; s < ${R}; s++) {
      float idx = j + float(s) * ${N / R}.0;
      ivec2 p = uHoriz > 0.5 ? ivec2(int(idx), int(other)) : ivec2(int(other), int(idx));
      float ang = float(s) * phi;
      vec2 tw = vec2(cos(ang), sin(ang));
      vec4 v;
      ${list(C, (i) => `v = fetchIn(uIn${i}, p, uL[${i}]); a${i} += vec4(cmul(v.xy, tw), cmul(v.zw, tw));`)}
    }
    ${list(C, (i) => `o${i} = a${i};`)}
  }`;
}

// Slopes of the displaced (choppy) surface, slope variance, and persistent foam.
function surfaceFrag(C, N) {
  return /* glsl */ `
  ${list(C, (i) => `uniform sampler2D uD${i}; uniform sampler2D uF${i};`)}
  uniform vec3 uL; uniform float uDecay; uniform vec3 uFoamBias; uniform float uFoamGain;
  ${list(C, (i) => `layout(location = ${i}) out vec4 o${i};`)}
  vec4 build(sampler2D D, sampler2D F, float L, float bias){
    ivec2 c = ivec2(gl_FragCoord.xy);
    ivec2 m = ivec2(${N - 1});
    vec3 xp = texelFetch(D, (c + ivec2(1, 0)) & m, 0).rgb;
    vec3 xm = texelFetch(D, (c + ivec2(${N - 1}, 0)) & m, 0).rgb;
    vec3 zp = texelFetch(D, (c + ivec2(0, 1)) & m, 0).rgb;
    vec3 zm = texelFetch(D, (c + ivec2(0, ${N - 1})) & m, 0).rgb;
    float tx = L / ${N}.0;
    // displacement texture holds (Dx, h, Dz)
    vec3 ddx = (xp - xm) / (2.0 * tx);
    vec3 ddz = (zp - zm) / (2.0 * tx);
    vec3 Tx = vec3(1.0 + ddx.x, ddx.y, ddx.z);
    vec3 Tz = vec3(ddz.x, ddz.y, 1.0 + ddz.z);
    vec3 n = cross(Tz, Tx);
    vec2 s = vec2(-n.x, -n.z) / max(n.y, 0.05);
    float J = Tx.x * Tz.z - Tx.z * Tz.x;
    float prev = texelFetch(F, c, 0).a;
    float inj = clamp((bias - J) * uFoamGain, 0.0, 1.0);
    return vec4(s, dot(s, s), max(prev * uDecay, inj));
  }
  void main(){
    ${list(C, (i) => `o${i} = build(uD${i}, uF${i}, uL[${i}], uFoamBias[${i}]);`)}
  }`;
}

export class Ocean {
  constructor() {
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(this.geo);
    this.quad.frustumCulled = false;
    this.cam = new THREE.OrthographicCamera();
    this.C = 0;
    this.textures = [];
    this.L = new THREE.Vector3(...CASCADE_L);
    // choppiness 1.35: crests sharpen and the Jacobian dips below ~0.7 on the
    // steepest 1-2% of the sea, which is where whitecaps are born
    this.chop = 1.35;
    this.foamBias = new THREE.Vector3(0.645, 0.7, 0.69);
    this.stats = [];
  }

  // (Re)build for a tier: cascade count and FFT size.
  configure(cascades, N = 128) {
    if (cascades === this.C && N === this.N) return;
    this.dispose();
    this.C = cascades; this.N = N;
    const C = cascades;
    // cascade band limits: each keeps waves down to ~4 texels, the finest goes to Nyquist
    const kMin4 = (i) => (Math.PI * 2) / ((CASCADE_L[i] / N) * 4);
    const spec = makeSpectrum(WIND.speed, WIND.fetch);
    const order = C === 1 ? [1] : C === 2 ? [0, 1] : [0, 1, 2];
    this.Ls = order.map((i) => CASCADE_L[i]);
    this.L.set(this.Ls[0], this.Ls[1] ?? 1, this.Ls[2] ?? 1);
    this.h0 = order.map((ci, idx) => {
      const lo = idx === 0 ? 0 : kMin4(order[idx - 1]);
      const hi = idx === order.length - 1 ? Infinity : kMin4(ci);
      return buildH0(N, CASCADE_L[ci], lo, hi, spec, 1337 + ci * 7919);
    });
    this.stats = this.h0.map((h, i) => ({ L: this.Ls[i], rmsH: +h.rmsH.toFixed(4), rmsSlope: +Math.sqrt(h.mss).toFixed(4) }));
    const fopt = { count: C, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false };
    this.A = new THREE.WebGLRenderTarget(N, N, fopt);
    this.B = new THREE.WebGLRenderTarget(N, N, fopt);
    const nopt = {
      count: C, type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, generateMipmaps: true, anisotropy: 8,
    };
    this.S0 = new THREE.WebGLRenderTarget(N, N, nopt);
    this.S1 = new THREE.WebGLRenderTarget(N, N, nopt);
    const mk = (frag, uniforms) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
    // radix plan: 8, 8, 2 for N = 128; 8, 8 for N = 64
    this.radices = N === 128 ? [8, 8, 2] : N === 64 ? [8, 8] : Array(Math.log2(N)).fill(2);
    const fu = () => {
      const u = { uNs: { value: 1 }, uHoriz: { value: 1 }, uT: { value: 0 }, uChop: { value: this.chop }, uL: { value: this.L } };
      for (let i = 0; i < C; i++) u['uIn' + i] = { value: null };
      return u;
    };
    this.fftFirst = mk(fftFrag(C, N, this.radices[0], true), fu());
    this.fftMats = {};
    for (const r of new Set(this.radices)) this.fftMats[r] = mk(fftFrag(C, N, r, false), fu());
    const nu = { uL: { value: this.L }, uDecay: { value: 0.97 }, uFoamBias: { value: this.foamBias }, uFoamGain: { value: 5.0 } };
    for (let i = 0; i < C; i++) { nu['uD' + i] = { value: null }; nu['uF' + i] = { value: null }; }
    this.surfMat = mk(surfaceFrag(C, N), nu);
    this.cur = this.S0;
    this.textures = this.S0.textures;
    this.cleared = false;
  }

  draw(renderer, mat, target) {
    this.quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(this.quad, this.cam);
  }

  update(renderer, time, dt) {
    if (!this.C) return;
    const prevTarget = renderer.getRenderTarget();
    if (!this.cleared) {
      // foam history starts empty
      const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0);
      for (const t of [this.S0, this.S1]) { renderer.setRenderTarget(t); renderer.clear(true, false, false); }
      renderer.setClearColor(cc, ca);
      this.cleared = true;
    }
    let src = null, dst = this.A;
    let first = true;
    for (const horiz of [1, 0]) {
      let Ns = 1;
      for (const r of this.radices) {
        const mat = first ? this.fftFirst : this.fftMats[r];
        const u = mat.uniforms;
        u.uHoriz.value = horiz; u.uNs.value = Ns;
        if (first) { u.uT.value = time % LOOP; u.uChop.value = this.chop; }
        for (let i = 0; i < this.C; i++) u['uIn' + i].value = first ? this.h0[i].tex : src.textures[i];
        this.draw(renderer, mat, dst);
        src = dst; dst = dst === this.A ? this.B : this.A;
        Ns *= r;
        first = false;
      }
    }
    const prev = this.cur, next = this.cur === this.S0 ? this.S1 : this.S0;
    const nu = this.surfMat.uniforms;
    nu.uDecay.value = Math.exp(-dt / 1.5);
    for (let i = 0; i < this.C; i++) { nu['uD' + i].value = src.textures[i]; nu['uF' + i].value = prev.textures[i]; }
    this.draw(renderer, this.surfMat, next);
    this.cur = next;
    this.textures = next.textures;
    this.displacement = src;
    renderer.setRenderTarget(prevTarget);
  }

  dispose() {
    for (const k of ['A', 'B', 'S0', 'S1']) if (this[k]) { this[k].dispose(); this[k] = null; }
    for (const k of ['fftFirst', 'surfMat']) if (this[k]) { this[k].dispose(); this[k] = null; }
    if (this.fftMats) for (const m of Object.values(this.fftMats)) m.dispose();
    this.fftMats = null;
    if (this.h0) for (const h of this.h0) h.tex.dispose();
    this.h0 = null;
    this.C = 0;
  }
}
