// Sand: scanned PBR layers (fine dry sand, shell hash, damp sand, ripples) blended by
// where the tides leave them, with a rotated second lobe to break the repeat, a
// tiling meso relief (hummocks and pocks), a grain layer for the closest centimeters,
// and a persistent deformation map that flippers, feet and tires press into. The same
// GLSL evaluates in the vertex stage (true displacement on the near-field patch) and
// the fragment stage (shading), so relief, shadows and silhouettes agree.
import * as THREE from 'three';
import { Assets } from '../core/assets.js';
import { mulberry32, clamp } from '../core/util.js';

export const SAND_LAYERS = ['sand_fine', 'sand_shelly', 'sand_wet', 'sand_ripple'];
export const TRACK_RECT = { x0: -52, z0: -8, w: 104, h: 104 };

// Shared uniforms (one object, referenced by every sand material).
export const SAND = {
  uSandCH: { value: null }, uSandNA: { value: null },
  uSandS: { value: 1.5 }, // world meters per tile of the fine scan (others are multiples)
  uSandK: { value: 1 }, // relief scale: 1 for a hatchling's beach, larger when she is grown
  uSandAmp: { value: new THREE.Vector4(0.014, 0.05, 0.012, 0.03) }, // displacement per layer (m at K = 1)
  uMeso: { value: null }, uMesoS: { value: new THREE.Vector2(7, 0.085) }, // period (m), amplitude (m)
  uSandEven: { value: new THREE.Vector3(1.38, 1.42, 1.49) }, // the mean colour of the dry sand's picture over the mean of the shell hash's
  uGrain: { value: null }, uGrainS: { value: 0.12 },
  uTrack: { value: null }, // what is pressed in while she plays
  uTrackS: { value: null }, // what yesterday left (tires, feet, holes): drawn once, with mipmaps, so it lies still in the distance
  uTrackRect: { value: new THREE.Vector4(TRACK_RECT.x0, TRACK_RECT.z0, 1 / TRACK_RECT.w, 1 / TRACK_RECT.h) },
  uTrackAmp: { value: new THREE.Vector3(0.24, 0.07, TRACK_RECT.w / 4096) }, // depth (m), lip (m), texel (m)
};

// ---------------------------------------------------------------- CPU side
let mesoData = null; // Float32Array N*N, values 0..1
const MESO_N = 256;

function tileNoise(n, cells, rnd) {
  // tileable value noise on an n x n grid with `cells` lattice cells per side
  const g = new Float32Array(cells * cells);
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = (x / n) * cells, fy = (y / n) * cells;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    let tx = fx - x0, ty = fy - y0;
    tx = tx * tx * tx * (tx * (tx * 6 - 15) + 10); ty = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
    const x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
    const a = g[y0 * cells + x0], b = g[y0 * cells + x1], c = g[y1 * cells + x0], d = g[y1 * cells + x1];
    out[y * n + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  }
  return out;
}

function buildMeso() {
  const n = MESO_N, rnd = mulberry32(4242);
  const o = [tileNoise(n, 3, rnd), tileNoise(n, 7, rnd), tileNoise(n, 16, rnd), tileNoise(n, 37, rnd)];
  const d = new Float32Array(n * n);
  let mn = 1e9, mx = -1e9;
  for (let i = 0; i < n * n; i++) {
    // soft hummocks, plus shallow pocks (old rain and wind scour) from the finer octaves
    const pock = Math.max(0, o[2][i] - 0.55) * 1.4 + Math.max(0, o[3][i] - 0.6) * 0.5;
    const v = o[0][i] * 0.55 + o[1][i] * 0.3 + o[2][i] * 0.1 - pock * 0.35;
    d[i] = v; mn = Math.min(mn, v); mx = Math.max(mx, v);
  }
  for (let i = 0; i < n * n; i++) d[i] = (d[i] - mn) / (mx - mn);
  mesoData = d;
  const half = new Uint16Array(n * n);
  for (let i = 0; i < n * n; i++) half[i] = THREE.DataUtils.toHalfFloat(d[i]);
  const t = new THREE.DataTexture(half, n, n, THREE.RedFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// Meso relief height (meters, signed) at a world point: matches the shader's bilinear fetch.
export function sandMeso(x, z) {
  if (!mesoData) return 0;
  const P = SAND.uMesoS.value;
  const n = MESO_N;
  let u = (x / P.x) * n - 0.5, v = (z / P.x) * n - 0.5;
  const x0 = Math.floor(u), y0 = Math.floor(v);
  const tx = u - x0, ty = v - y0;
  const w = (i) => ((i % n) + n) % n;
  const a = mesoData[w(y0) * n + w(x0)], b = mesoData[w(y0) * n + w(x0 + 1)];
  const c = mesoData[w(y0 + 1) * n + w(x0)], d = mesoData[w(y0 + 1) * n + w(x0 + 1)];
  const h = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  return (h - 0.5) * P.y * beachFade(z);
}
// the meso relief flattens where the swash smooths the sand
export const beachFade = (z) => clamp((z - 1.5) / 6, 0, 1);

// A tiling close-up grain layer: rg = grain normal, b = albedo variation, a = sparkle seed.
function buildGrain() {
  const n = 512, cell = 8, cells = n / cell, rnd = mulberry32(777);
  const pts = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const kind = rnd();
    pts.push({
      x: (i + 0.15 + rnd() * 0.7) * cell, y: (j + 0.15 + rnd() * 0.7) * cell,
      // mostly pale quartz, some tan shell, a few dark heavy-mineral grains
      alb: kind < 0.07 ? 0.16 + rnd() * 0.22 : kind < 0.34 ? 0.52 + rnd() * 0.2 : 0.78 + rnd() * 0.22,
      tx: (rnd() - 0.5) * 0.9, ty: (rnd() - 0.5) * 0.9, r: (0.42 + rnd() * 0.3) * cell, sp: rnd(),
    });
  }
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const ci = Math.floor(x / cell), cj = Math.floor(y / cell);
    let best = 1e9, bp = null, bdx = 0, bdy = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const p = pts[((cj + dj + cells) % cells) * cells + ((ci + di + cells) % cells)];
      let dx = x + 0.5 - p.x, dy = y + 0.5 - p.y;
      if (dx > n / 2) dx -= n; if (dx < -n / 2) dx += n;
      if (dy > n / 2) dy -= n; if (dy < -n / 2) dy += n;
      const d = Math.hypot(dx, dy) / p.r;
      if (d < best) { best = d; bp = p; bdx = dx / p.r; bdy = dy / p.r; }
    }
    const dome = Math.min(1, best);
    const nx = bdx * 0.75 * dome + bp.tx * (1 - dome), ny = bdy * 0.75 * dome + bp.ty * (1 - dome);
    const o = (y * n + x) * 4;
    data[o] = clamp(128 + nx * 110, 0, 255);
    data[o + 1] = clamp(128 + ny * 110, 0, 255);
    // (each grain is lit on its crown and sits in the shadow of its neighbors at the rim)
    data[o + 2] = clamp(bp.alb * (1 - 0.6 * dome * dome * dome) * 255, 0, 255);
    data[o + 3] = bp.sp * 255;
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export async function loadSand(tier) {
  const size = tier.sandRes || 2048;
  const set = await Assets.pbrArray(SAND_LAYERS, size, tier.aniso ?? 16);
  SAND.uSandCH.value = set.colH;
  SAND.uSandNA.value = set.norAR;
  SAND.uMeso.value = buildMeso();
  SAND.uGrain.value = buildGrain();
  return set;
}

// Scale everything to the turtle on the sand: k = 1 for a hatchling, about 2.6 for a nesting adult.
export function setSandScale(k) {
  SAND.uSandK.value = k;
  SAND.uSandS.value = 1.5 * (k > 1.5 ? 0.7 : 1);
  SAND.uMesoS.value.set(7 * (k > 1.5 ? 2.2 : 1), 0.085 * (k > 1.5 ? 2.0 : 1));
  SAND.uGrainS.value = 0.12 * (k > 1.5 ? 0.6 : 1);
}

// CPU twin of the shader's shell-line mask (0..1) and damp zone, for scattering debris on the same bands.
const sst = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function shellMask(x, z) {
  const wa = 2.2 * Math.sin(x * 0.071 + 1.3) + 1.1 * Math.sin(x * 0.173 + 4.1) + 0.5 * Math.sin(x * 0.41 + z * 0.13);
  const wb = 1.6 * Math.sin(x * 0.053 + 2.9) + 0.8 * Math.sin(x * 0.211 + 0.7);
  // (a tide line is never ruled: it scallops and frays at the scale of a few hand spans)
  const rg = 0.5 * Math.sin(x * 1.31 + Math.sin(z * 0.9) * 1.2) + 0.28 * Math.sin(x * 3.7 + 1.7) + 0.16 * Math.sin(x * 7.9 + z * 2.3);
  const l1 = sst(2.4, 0.3, Math.abs(z + wa - 12.5 + rg));
  const l2 = sst(1.5, 0.2, Math.abs(z + wb - 27 + rg * 0.8)) * 0.85;
  const l3 = sst(1.3, 0.2, Math.abs(z + wb * 0.6 - 5.5 + rg * 0.6)) * 0.7;
  const pt = sst(0.5, 0.85, Math.sin(x * 0.21 + Math.sin(z * 0.17) * 1.7) * Math.sin(z * 0.19 + 1.0 + Math.sin(x * 0.13) * 1.3));
  return Math.max(l1, l2, l3, pt) * (1 - sst(60, 80, z));
}
// 1 on the wrack line itself (the newest high-tide mark), where seaweed and the best shells lie
export function wrackMask(x, z) {
  const wa = 2.2 * Math.sin(x * 0.071 + 1.3) + 1.1 * Math.sin(x * 0.173 + 4.1) + 0.5 * Math.sin(x * 0.41 + z * 0.13);
  return sst(1.6, 0.2, Math.abs(z + wa - 12.5));
}
export function dampMask(x, z, y = 1) {
  const wa = 2.2 * Math.sin(x * 0.071 + 1.3) + 1.1 * Math.sin(x * 0.173 + 4.1) + 0.5 * Math.sin(x * 0.41 + z * 0.13);
  return Math.max(sst(9.5, 4.5, z + wa * 0.55), sst(0.5, 0.14, y) * sst(16, 11, z));
}

// ---------------------------------------------------------------- GLSL
// Compiles in both stages. Before including, define SAND_TEX(tex, uvw, dx, dy):
// textureGrad in the fragment stage, textureLod in the vertex stage.
export const GLSL_SAND = /* glsl */ `
uniform mediump sampler2DArray uSandCH; uniform mediump sampler2DArray uSandNA;
uniform float uSandS; uniform float uSandK; uniform vec4 uSandAmp; uniform vec3 uSandEven;
uniform sampler2D uMeso; uniform vec2 uMesoS;
uniform sampler2D uTrack; uniform sampler2D uTrackS; uniform vec4 uTrackRect; uniform vec3 uTrackAmp;
const mat2 SAND_R = mat2(0.7986, 0.6018, -0.6018, 0.7986);
// where each sand lies: x = shell hash, y = damp intertidal sand, z = rippled seabed
// (sums of sines, so the same bands can be evaluated on the CPU to scatter real shells along them)
vec3 sandMasks(vec2 p, float y){
  float wa = 2.2 * sin(p.x * 0.071 + 1.3) + 1.1 * sin(p.x * 0.173 + 4.1) + 0.5 * sin(p.x * 0.41 + p.y * 0.13);
  float wb = 1.6 * sin(p.x * 0.053 + 2.9) + 0.8 * sin(p.x * 0.211 + 0.7);
  float z = p.y + wa;
  // shells gather where tides stopped: the wrack line, an older storm line, the swash edge, stray patches
  // (a tide line is never ruled: it scallops and frays at the scale of a few hand spans)
  float rg = 0.5 * sin(p.x * 1.31 + sin(p.y * 0.9) * 1.2) + 0.28 * sin(p.x * 3.7 + 1.7) + 0.16 * sin(p.x * 7.9 + p.y * 2.3);
  float l1 = smoothstep(2.4, 0.3, abs(z - 12.5 + rg));
  float l2 = smoothstep(1.5, 0.2, abs(p.y + wb - 27.0 + rg * 0.8)) * 0.85;
  float l3 = smoothstep(1.3, 0.2, abs(p.y + wb * 0.6 - 5.5 + rg * 0.6)) * 0.7;
  float pt = smoothstep(0.5, 0.85, sin(p.x * 0.21 + sin(p.y * 0.17) * 1.7) * sin(p.y * 0.19 + 1.0 + sin(p.x * 0.13) * 1.3));
  float sh = max(max(l1, l2 * 0.8), max(l3, pt * 0.62)) * smoothstep(-1.5, 0.3, y) * (1.0 - smoothstep(60.0, 80.0, p.y));
  // damp where the tide reaches, and in any low ground the swash floods
  float damp = max(smoothstep(9.5, 4.5, p.y + wa * 0.55), smoothstep(0.5, 0.14, y) * smoothstep(16.0, 11.0, p.y));
  float rip = smoothstep(-0.25, -1.1, y);
  return vec3(sh, damp * (1.0 - rip), rip);
}
struct SandS { vec3 col; float h; vec2 n; float ao; float rough; float amp; };
void sandLobes(float L, float ls, vec2 p, vec2 gx, vec2 gy, float w, out vec4 c, out vec4 na){
  float s = 1.0 / (uSandS * ls);
  vec4 cA = SAND_TEX(uSandCH, vec3(p * s, L), gx * s, gy * s);
  vec4 nA = SAND_TEX(uSandNA, vec3(p * s, L), gx * s, gy * s);
  nA.xy = (nA.xy * 2.0 - 1.0) * vec2(1.0, -1.0);
  c = cA; na = nA;
  #ifdef SAND_HQ
  if (w > 0.02) {
    float s2 = s / 1.31;
    vec2 q = SAND_R * p * s2 + vec2(0.37, 0.61);
    vec4 cB = SAND_TEX(uSandCH, vec3(q, L), SAND_R * gx * s2, SAND_R * gy * s2);
    vec4 nB = SAND_TEX(uSandNA, vec3(q, L), SAND_R * gx * s2, SAND_R * gy * s2);
    nB.xy = ((nB.xy * 2.0 - 1.0) * vec2(1.0, -1.0)) * SAND_R;
    // the taller grain wins through the middle of the blend, so contrast survives
    float k = clamp((w - 0.5) * 2.6 + (cB.a - cA.a) * 1.1 + 0.5, 0.0, 1.0);
    c = mix(cA, cB, k); na = mix(nA, nB, k);
  }
  #endif
}
SandS sandEval(vec2 p, float y, vec2 gx, vec2 gy){
  vec3 m = sandMasks(p, y);
  float w = smoothstep(0.3, 0.7, vnoise(p * (0.83 / uSandS) + 5.0));
  vec4 c, n; sandLobes(0.0, 1.0, p, gx, gy, w, c, n);
  float amp = uSandAmp.x;
  if (m.x > 0.01) {
    vec4 c1, n1; sandLobes(1.0, 1.7, p, gx, gy, w, c1, n1);
    // (the scan of shell hash is much darker than the scan of the sand: seen from where a grown turtle stands, every patch was a hole of
    // asphalt with a cut-out edge. It keeps its own pattern, most of its tone comes from the sand it lies on, and it thins out at the rim)
    c1.rgb *= mix(vec3(1.0), uSandEven, 0.92);
    float b = clamp((m.x * 2.0 - 1.0) * 0.95 + (c1.a - c.a) * 1.3 + 0.42, 0.0, 1.0);
    c = mix(c, c1, b); n = mix(n, n1, b); amp = mix(amp, uSandAmp.y, b);
  }
  if (m.y > 0.01) {
    vec4 c2, n2; sandLobes(2.0, 1.3, p, gx, gy, w, c2, n2);
    float b = clamp((m.y * 2.0 - 1.0) * 1.3 + (c2.a - c.a) * 0.5 + 0.5, 0.0, 1.0);
    // damp sand keeps the shells lying on it
    b *= 1.0 - 0.55 * smoothstep(0.3, 0.8, m.x);
    c = mix(c, c2, b); n = mix(n, n2, b); amp = mix(amp, uSandAmp.z, b);
  }
  if (m.z > 0.01) {
    vec4 c3, n3; sandLobes(3.0, 1.5, p, gx, gy, w, c3, n3);
    c = mix(c, c3, m.z); n = mix(n, n3, m.z); amp = mix(amp, uSandAmp.w, m.z);
  }
  SandS s; s.col = c.rgb; s.h = c.a; s.n = n.xy; s.ao = n.b; s.rough = n.a; s.amp = amp * uSandK;
  return s;
}
// pressed-in tracks and pits: x = depth (m), y = raised lip (m)
// gx, gy: how much sand one pixel covers (in the vertex stage: one cell of the grid). far: 0 near, 1 where single strokes are too small to draw
vec2 sandTrack(vec2 p, vec2 gx, vec2 gy, float far){
  vec2 uv = (p - uTrackRect.xy) * uTrackRect.zw;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec2(0.0);
  vec2 t = max(textureLod(uTrack, uv, 0.0).rg * (1.0 - far), textureGrad(uTrackS, uv, gx * uTrackRect.zw, gy * uTrackRect.zw).rg);
  // the sea smooths them away below the swash line
  return t * uTrackAmp.xy * smoothstep(1.0, 4.5, p.y);
}
float sandMesoH(vec2 p){
  return (textureLod(uMeso, p / uMesoS.x, 0.0).r - 0.5) * uMesoS.y * clamp((p.y - 1.5) / 6.0, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------- deformation map
// One persistent texture over the whole beach: R = how deep the sand is pressed,
// G = how high it is pushed up. Stamps blend with MAX so crossing tracks never dig forever.
const STAMP_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vQ; varying vec4 vS;
  float h1(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float lumps(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), u.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), u.x), u.y); }
  void main(){
    vec2 q = vQ; float kind = vS.z;
    float d = 0.0, l = 0.0;
    float r = length(q);
    if (kind < 0.5) {
      // a soft pit with a faint rim: the drag of a plastron, a resting hollow
      d = smoothstep(1.0, 0.25, r);
      l = smoothstep(0.55, 0.82, r) * smoothstep(1.0, 0.85, r);
    } else if (kind < 1.5) {
      // a flipper stroke: a scooped comma, deepest at the back, sand heaped up behind it
      float e = length(q * vec2(1.0, 0.8) + vec2(0.0, 0.1));
      d = smoothstep(0.9, 0.3, e) * (0.65 + 0.35 * smoothstep(0.6, -0.6, q.y));
      l = exp(-dot(q - vec2(0.0, -0.78), q - vec2(0.0, -0.78)) * 14.0) * 1.0 + smoothstep(0.7, 0.95, e) * smoothstep(1.1, 0.95, e) * 0.35;
    } else if (kind < 2.5) {
      // a bare human footprint: heel, arch, ball and toes
      vec2 a = q * vec2(1.0, 1.0);
      float heel = length((a - vec2(0.0, -0.62)) * vec2(1.9, 1.5));
      float ball = length((a - vec2(-0.06, 0.32)) * vec2(1.45, 1.6));
      float arch = length((a - vec2(0.14, -0.12)) * vec2(2.6, 1.3));
      float f = min(min(heel, ball), arch + 0.6); // (the arch hardly touches the sand)
      d = smoothstep(1.0, 0.45, f);
      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        vec2 tp = vec2(-0.46 + fi * 0.21, 0.82 - abs(fi - 1.2) * 0.07 - fi * 0.035);
        d = max(d, smoothstep(0.16 - fi * 0.012, 0.03, length(a - tp)) * 0.8);
      }
      l = smoothstep(0.75, 1.05, f) * smoothstep(1.5, 1.05, f) * 0.5;
    } else if (kind < 3.5) {
      // a tire track: lugs in a chevron pattern along the strip
      // (with sloped flanks, as sand has them: cut like steps they fell between the points of the ground and broke up as she moved)
      float lf = fract(q.y * vS.w + abs(q.x) * 0.9), lug = smoothstep(0.36, 0.56, lf) * smoothstep(1.0, 0.8, lf);
      float band = smoothstep(1.0, 0.76, abs(q.x));
      d = band * (0.45 + 0.55 * lug);
      l = smoothstep(0.86, 0.96, abs(q.x)) * smoothstep(1.0, 0.96, abs(q.x)) * 0.6;
    } else if (kind > 4.5) {
      // sand that a turtle has moved, in lumps, and nowhere with an edge. m: how far out, in widths of the mouth of her nest (world/nestKit.js)
      float m = r * 3.0, a = atan(q.x, q.y), big = lumps(q * 8.0 + vS.w), fine = lumps(q * 21.0 + vS.w * 3.0), grit = lumps(q * 47.0 + vS.w);
      float run = 2.2 + 0.3 * sin(a * 3.0 + vS.w) + 0.16 * sin(a * 7.0 + 2.0) + 0.9 * (big - 0.5);
      if (kind < 5.5) {
        // what she has thrown up round the hole, most of it to her two sides: steep toward the hole, running out into crumbs
        float fall = max(0.0, 1.0 - max(0.0, m - 1.25) / max(0.3, run - 1.25));
        l = smoothstep(0.92, 1.3, m) * fall * sqrt(fall) * (0.6 + 0.4 * abs(sin(a))) * (1.0 - 0.9 * smoothstep(-0.1, 0.7, cos(a))) * (0.5 + 0.55 * big + 0.3 * fine); // (little of it where her hind flippers lie)
        l += smoothstep(0.66, 0.9, fine) * (0.5 + 0.5 * grit) * 0.3 * smoothstep(1.0, 1.4, m) * smoothstep(3.0, 1.9, m);
        d = smoothstep(0.42, 0.72, lumps(q * 5.0 + 9.0) * 0.7 + grit * 0.3) * smoothstep(0.95, 1.15, m) * smoothstep(2.9, 1.5, m);
      } else if (kind < 6.5) {
        // the nest when it is closed: level, with a low soft swelling over it
        float top = max(0.0, 1.0 - m * m / (run * run));
        l = top * top * (0.74 + 0.4 * big + 0.16 * (fine - 0.5)) + smoothstep(0.7, 0.92, fine) * 0.12 * top;
        d = smoothstep(0.5, 0.8, lumps(q * 6.0 + 3.0) * 0.7 + grit * 0.3) * top;
      } else {
        // where sand has come down over what was there: how much of it is gone (wipe)
        d = l = smoothstep(run + 0.55, run - 0.75, m);
      }
    } else {
      // a ghost crab burrow: a clean round hole with a fan of thrown sand on one side
      d = smoothstep(0.34, 0.2, r);
      l = exp(-dot(q - vec2(0.0, -0.55), q - vec2(0.0, -0.55)) * 6.0) * 0.9 + smoothstep(0.28, 0.4, r) * smoothstep(0.6, 0.4, r) * 0.35;
    }
    gl_FragColor = vec4(d * vS.x, l * vS.y, 0.0, 1.0);
  }
`;

export class TrackMap {
  constructor(renderer, size = 4096) {
    this.renderer = renderer;
    this.size = size;
    this.rt = new THREE.WebGLRenderTarget(size, size, {
      format: THREE.RGFormat, type: THREE.UnsignedByteType, depthBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
    });
    this.still = new THREE.WebGLRenderTarget(size, size, {
      format: THREE.RGFormat, type: THREE.UnsignedByteType, depthBuffer: false,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 8,
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
    });
    SAND.uTrack.value = this.rt.texture; SAND.uTrackS.value = this.still.texture;
    SAND.uTrackAmp.value.z = TRACK_RECT.w / size;
    this.max = 1024;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.aA = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); // x, z, yaw, kind
    this.aB = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); // half width, half length, depth, lip
    this.aC = new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1); // pattern frequency
    g.setAttribute('aA', this.aA); g.setAttribute('aB', this.aB); g.setAttribute('aC', this.aC);
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uRect: { value: new THREE.Vector4(TRACK_RECT.x0, TRACK_RECT.z0, 1 / TRACK_RECT.w, 1 / TRACK_RECT.h) } },
      vertexShader: /* glsl */ `
        attribute vec4 aA; attribute vec4 aB; attribute float aC;
        uniform vec4 uRect; varying vec2 vQ; varying vec4 vS;
        void main(){
          vQ = position.xy; vS = vec4(aB.z, aB.w, aA.w, aC);
          float c = cos(aA.z), s = sin(aA.z);
          // local +y of the stamp points along the heading (yaw measured from +z toward +x)
          vec2 l = position.xy * aB.xy;
          vec2 w = aA.xy + vec2(l.x * c + l.y * s, -l.x * s + l.y * c);
          vec2 uv = (w - uRect.xy) * uRect.zw;
          gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
        }`,
      fragmentShader: STAMP_FRAG,
      depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.MaxEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    });
    // (the same stamp the other way round: it takes away what is there, by the share it is told. The same shader, only laid on differently)
    this.gone = this.mat.clone(); this.gone.uniforms = this.mat.uniforms; this.gone.blendEquation = this.gone.blendEquationAlpha = THREE.AddEquation; this.gone.blendSrc = this.gone.blendSrcAlpha = THREE.ZeroFactor; this.gone.blendDst = THREE.OneMinusSrcColorFactor; this.gone.blendDstAlpha = THREE.OneFactor;
    this.wiped = [];
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.n = 0;
    this.statics = [];
    this.grid = new Map(); // spatial hash of the big static stamps, for gameplay heights
    this.needClear = true; this.needStill = true;
  }

  // depth and lip are 0..1 of uTrackAmp (0.24 m and 0.07 m)
  stamp(x, z, yaw, halfW, halfL, depth, lip = 0, kind = 0, freq = 1) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.aA.setXYZW(i, x, z, yaw, kind);
    this.aB.setXYZW(i, halfW, halfL, depth, lip);
    this.aC.setX(i, freq);
  }
  // Sand comes down over what is pressed in and pushed up there: this share of the depth and of the lip goes. It is done before the stamps of the
  // same frame. (old: in what yesterday left as well)
  wipe(x, z, yaw, r, depth, lip, old = false, freq = 1) { this.wiped.push([[x, z, yaw, r, r, depth, lip, 7, freq], old]); }
  addStatic(...a) { this.statics.push(a); this.needStill = true; this.feel(a); }
  // big pits also shape the ground for gameplay (see heightAt)
  feel([x, z, yaw, hw, hl, depth, lip, kind = 0, freq = 1]) {
    if (kind === 1 || depth * SAND.uTrackAmp.value.x < 0.02) return null;
    const r = Math.hypot(hw, hl) * 1.5;
    const p = { x, z, c: Math.cos(yaw), s: Math.sin(yaw), hw, hl, depth, lip, kind, freq, in: [] };
    const G = 4;
    for (let gx = Math.floor((x - r) / G); gx <= Math.floor((x + r) / G); gx++)
      for (let gz = Math.floor((z - r) / G); gz <= Math.floor((z + r) / G); gz++) {
        const k = gx * 4096 + gz;
        const cell = this.grid.get(k) || this.grid.set(k, []).get(k); cell.push(p); p.in.push(cell);
      }
    return p;
  }
  // a stamp made during play that is felt as well as seen (a tire's rut): the newest `keep` of them, then the ground forgets
  press(keep, ...a) {
    this.stamp(...a); const p = this.feel(a); if (!p) return; const F = (this.fresh ||= []); F.push(p);
    while (F.length > keep) this.forget(F.shift());
  }
  forget(p) { for (const c of p.in) { const i = c.indexOf(p); if (i >= 0) c.splice(i, 1); } }
  // Signed height change (m) from the static stamps at a world point: mirrors STAMP_FRAG.
  heightAt(x, z) {
    const cell = this.grid.get(Math.floor(x / 4) * 4096 + Math.floor(z / 4));
    if (!cell || z < 1) return 0;
    const A = SAND.uTrackAmp.value, ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    let d = 0, l = 0;
    for (const p of cell) {
      const dx = x - p.x, dz = z - p.z;
      const qx = (dx * p.c - dz * p.s) / p.hw, qy = (dx * p.s + dz * p.c) / p.hl;
      if (Math.abs(qx) > 1.5 || Math.abs(qy) > 1.5) continue;
      const r = Math.hypot(qx, qy);
      let dd = 0, ll = 0;
      if (p.kind < 0.5) { dd = ss(1, 0.25, r); ll = ss(0.55, 0.82, r) * ss(1, 0.85, r); }
      else if (p.kind < 2.5) {
        const heel = Math.hypot((qx) * 1.9, (qy + 0.62) * 1.5), ball = Math.hypot((qx + 0.06) * 1.45, (qy - 0.32) * 1.6), arch = Math.hypot((qx - 0.14) * 2.6, (qy + 0.12) * 1.3);
        const f = Math.min(heel, ball, arch + 0.6);
        dd = ss(1, 0.45, f); ll = ss(0.75, 1.05, f) * ss(1.5, 1.05, f) * 0.5;
      } else if (p.kind < 3.5) {
        const fr = (qy * p.freq + Math.abs(qx) * 0.9); const lf = fr - Math.floor(fr), lug = ss(0.36, 0.56, lf) * ss(1, 0.8, lf);
        dd = ss(1, 0.76, Math.abs(qx)) * (0.45 + 0.55 * lug) * (Math.abs(qy) <= 1 ? 1 : 0);
        ll = ss(0.86, 0.96, Math.abs(qx)) * ss(1, 0.96, Math.abs(qx)) * 0.6 * (Math.abs(qy) <= 1 ? 1 : 0);
      } else { dd = ss(0.34, 0.2, r); ll = Math.exp(-(qx * qx + (qy + 0.55) * (qy + 0.55)) * 6) * 0.9; }
      d = Math.max(d, dd * p.depth); l = Math.max(l, ll * p.lip);
    }
    const fade = ss(1.0, 4.5, z);
    return (l * A.y - d * A.x) * fade;
  }
  clear() { this.needClear = true; this.n = this.wiped.length = 0; for (const p of this.fresh || []) this.forget(p); this.fresh = []; }
  clearStatics() { this.fresh = []; this.statics.length = 0; this.grid.clear(); this.needStill = true; }

  flush() {
    if (!this.n && !this.needClear && !this.needStill && !this.wiped.length) return;
    const R = this.renderer;
    const prev = R.getRenderTarget(), ac = R.autoClear;
    R.autoClear = false; R.setClearColor(0x000000, 0);
    const run = (list) => { for (let k = 0; k < list.length; k += this.max) { this.n = 0; for (const s of list.slice(k, k + this.max)) this.stamp(...s); this.draw(); } };
    if (this.needStill) { // (what is waiting to be pressed in keeps its place in the line)
      this.needStill = false;
      const pend = this.queue();
      this.still.texture.generateMipmaps = false; R.setRenderTarget(this.still); R.clear(true, false, false); run(this.statics.slice(0, -1));
      // (the mipmaps are made with the last one)
      this.still.texture.generateMipmaps = true; run(this.statics.slice(-1)); this.n = 0;
      R.setRenderTarget(null); // (three makes them when the target is let go of)
      for (const s of pend) this.stamp(...s);
    }
    if (this.wiped.length) {
      const pend = this.queue(), W = this.wiped.splice(0), take = (list, rt) => { if (!list.length) return; R.setRenderTarget(rt); this.mesh.material = this.gone; for (const w of list) this.stamp(...w[0]); this.draw(); this.mesh.material = this.mat; };
      if (!this.needClear) take(W, this.rt); take(W.filter((w) => w[1]), this.still); R.setRenderTarget(null); for (const s of pend) this.stamp(...s);
    }
    R.setRenderTarget(this.rt);
    if (this.needClear) { this.needClear = false; R.clear(true, false, false); }
    this.draw();
    R.setRenderTarget(prev);
    R.autoClear = ac;
  }
  // what is waiting to be pressed in, taken out of the line
  queue() { const L = []; for (let i = 0; i < this.n; i++) L.push([this.aA.getX(i), this.aA.getY(i), this.aA.getZ(i), this.aB.getX(i), this.aB.getY(i), this.aB.getZ(i), this.aB.getW(i), this.aA.getW(i), this.aC.getX(i)]); this.n = 0; return L; }
  draw() {
    if (!this.n) return;
    this.geo.instanceCount = this.n;
    this.aA.needsUpdate = this.aB.needsUpdate = this.aC.needsUpdate = true;
    this.renderer.render(this.mesh, this.cam);
    this.n = 0;
  }
}
