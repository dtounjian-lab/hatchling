// The world before the beach: the inside of her egg, and the nest chamber the clutch
// shares under half a meter of sand. Both are seen from inside (back faces), with
// their own small lighting model: almost no light, except what leaks through the
// leathery shell and, later, through the hole the hatchlings dig toward the sky.
import * as THREE from 'three';
import { U, GLSL_NOISE } from '../core/shared.js';
import { SAND } from './sand.js';
import { makeStar, starTexture, flapGeometry, GLSL_STAR, GLSL_FOLD, CUT } from './eggShell.js';
import { mulberry32 } from '../core/util.js';

const GLOW = new THREE.Color(1, 0.74, 0.46);

// the soft shell dimples and shivers when she pushes against it, and sinks in on itself once she is out (uDent)
const EGG_GIVE = /* glsl */ `
  uniform float uWob; uniform float uTime; uniform float uDent;
  float give(vec3 d){ float n = vnoise(d.xy * 3.0 + d.z * 2.0 + uTime * 6.0); return 1.0 + (n - 0.5) * 0.06 * uWob - uDent * 0.3 * smoothstep(-0.3, 0.9, d.y) * (0.5 + 0.8 * vnoise(d.xz * 2.6 + 3.0)); }
`;
const EGG_VERT = /* glsl */ `
  varying vec3 vN; varying vec3 vW; varying float vL; varying float vS; varying vec3 vF;
  ${GLSL_NOISE}
  ${EGG_GIVE}
  void main(){
    vN = normalize(position); vL = vS = 0.0; vF = vN;
    vec4 w = modelMatrix * vec4(position * give(vN), 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
// the five flaps: the same shell, each folding out about its foot (eggShell.js). The outer skin stands a little way off the inner one
const FLAP_VERT = /* glsl */ `
  varying vec3 vN; varying vec3 vW; varying float vL; varying float vS; varying vec3 vF;
  ${GLSL_NOISE}
  ${EGG_GIVE}
  ${GLSL_FOLD}
  void main(){
    vN = normalize(aDir); vL = flapLift() * smoothstep(0.0, 0.3, aFold.x); vS = aFold.z; vF = vN; // (at its foot it looks as the wall does that it hangs on)
    float g = give(normalize(aFoot)), k = mix(give(vN), g, smoothstep(0.0, 0.3, flapLift()));
    vec3 p = position * k * 0.997;
    foldOut(p, vF, aFoot * g * 0.997);
    p += vF * aFold.z * 0.026;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vW = w.xyz; vF = mat3(modelMatrix) * vF;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const EGG_FRAG = (flap) => /* glsl */ `
  precision highp float;
  uniform float uTime; uniform float uGlow; uniform vec3 uGlowCol; uniform float uPulse; uniform vec4 uMate;
  varying vec3 vN; varying vec3 vW; varying float vL; varying float vS; varying vec3 vF;
  ${GLSL_NOISE}
  ${GLSL_STAR}
  float v3(vec3 p){
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  void main(){
    vec3 n = normalize(vN);
    vec4 st = star(n);
    ${flap ? '' : 'if (st.z > 0.012) discard; // (here the flaps are)'}
    // parchment: threads that run two ways, blotches, grains of sand pressed against the outside (all of it turned out of line with the
    // axes and in three dimensions: laid on flat from the sides it made rows and squares where the wall faces her)
    vec3 k = vec3(dot(n, vec3(0.8, 0.36, 0.48)), dot(n, vec3(-0.6, 0.48, 0.64)), dot(n, vec3(0.0, 0.8, -0.6)));
    float fib = 0.36 * v3(vec3(k.x * 95.0 + k.y * 9.0, k.y * 13.0, k.z * 95.0)) + 0.36 * v3(vec3(k.x * 15.0, k.y * 88.0 + k.z * 11.0, k.z * 88.0 + k.x * 7.0)) + 0.3 * v3(k * 6.0);
    float gr = 0.72 * v3(k * 84.0) + 0.28 * v3(k * 190.0), grains = smoothstep(0.66, 0.76, gr) * smoothstep(0.42, 0.66, v3(k.yzx * 4.6 + vec3(3.0, 0.0, 0.0))) * 0.55;
    // the vessels of the membrane that fed her, branching over the inner wall
    float v1 = abs((vnoise(n.xy * 5.0 + 4.0) + vnoise(n.yz * 5.0 + 1.0) + vnoise(n.zx * 5.0 + 8.0)) / 3.0 - 0.5);
    float v2 = abs((vnoise(n.xy * 11.0) + vnoise(n.yz * 11.0 + 3.0) + vnoise(n.zx * 11.0 + 6.0)) / 3.0 - 0.5);
    float vein = (1.0 - smoothstep(0.0, 0.012, v1)) * 0.8 + (1.0 - smoothstep(0.0, 0.008, v2)) * 0.45;
    vein *= smoothstep(1.0, -0.4, n.y) * 0.9;
    vec3 shell = vec3(0.56, 0.45, 0.34) * (0.6 + 0.5 * fib);
    // light glows through the leathery shell as through a paper lantern: warmest and brightest overhead,
    // falling away to dark under her, with every fiber, grain and vessel drawn in shadow on it
    float up = smoothstep(-0.9, 1.0, n.y);
    vec3 thru = uGlowCol * uGlow * (0.035 + 0.95 * up * up * up) * (0.5 + 0.7 * fib) * (1.0 - grains * 0.85);
    thru *= 0.75 + 0.5 * vnoise(n.xz * 2.3 + 1.0);
    thru = mix(thru, thru * vec3(0.78, 0.2, 0.14), clamp(vein * 1.15, 0.0, 1.0));
    vec3 col = shell * 0.01 + thru * vec3(1.0, 0.8, 0.58);
    // her own body heat of light: a breath of warmth that pulses when she strains
    col += vec3(0.12, 0.05, 0.02) * (0.25 + uPulse) * (0.35 + 0.65 * smoothstep(1.0, -1.0, n.y)) * (0.6 + 0.4 * fib);
    // (the one in the egg beside hers is at it too: a glow through the wall on that side)
    col += uGlowCol * uGlow * uMate.w * pow(max(dot(n, uMate.xyz), 0.0), 7.0) * (0.35 + 0.6 * fib) * (1.0 - grains) * vec3(1.0, 0.72, 0.42);
    // the slit: torn lips a little darker than the shell, their raw edge pale, light in between, and threads of the leather across it still
    float near = 1.0 - smoothstep(0.24, 0.29, st.x), jag = (vnoise(n.xy * 60.0) + vnoise(n.yz * 60.0 + 3.0) - 1.0) * 0.005 + (vnoise(n.xy * 170.0) + vnoise(n.yz * 170.0 + 3.0) - 1.0) * 0.002;
    float q = st.x + jag - 0.0085 * st.w * (0.35 + 1.1 * vnoise(vec2(n.x * 23.0, n.y * 23.0 + n.z * 9.0)));
    float core = (1.0 - smoothstep(-0.0015, 0.0025, q)) * near * (1.0 - smoothstep(0.02, 0.12, vL)), lip = exp(-max(q, 0.0) * 110.0) * near, raw = exp(-pow((q - 0.009) / 0.0035, 2.0)) * near;
    float threads = 0.45 + 0.55 * smoothstep(0.35, 0.6, vnoise(vec2(n.x * 210.0 + n.y * 40.0, n.z * 210.0 + n.y * 60.0)));
    col *= 1.0 - 0.62 * lip * (1.0 - core);
    float raw1 = mix(raw * 0.16, max(raw, exp(-abs(q) * 60.0) * near) * 0.42, smoothstep(0.03, 0.3, vL));
    col += uGlowCol * uGlow * vec3(1.0, 0.86, 0.66) * 2.6 * (core * (1.1 + 2.4 * st.y) * threads + exp(-st.x * 34.0) * near * 0.12 + raw1 * (0.5 + fib));
    ${flap ? `
    // lifted, the flap stands in the light of the way out: it falls on the side that faces it, and through the leather
    vec3 V = normalize(cameraPosition - vW), F = normalize(vF); if (dot(F, V) < 0.0) F = -F;
    float lit = 0.45 + 0.75 * max(dot(F, V), 0.0) + 0.25 * max(F.y, 0.0);
    col = mix(col, col * lit + shell * uGlowCol * uGlow * (0.1 + 0.3 * max(F.y, 0.0)) * (1.0 - grains * 0.5), smoothstep(0.0, 0.35, vL));` : ''}
    // seen from outside, when it lies behind her: dry leather with sand on it, and what is left of the light in it
    if (${flap ? 'vS > 0.5' : 'gl_FrontFacing'}) col = shell * vec3(0.105, 0.082, 0.06) * (0.4 + 0.8 * max(n.y, 0.0)) * (1.0 - 0.5 * grains) + col * 0.5;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const CAVE_VERT = /* glsl */ `
  attribute float aRoof;
  varying vec3 vN; varying vec3 vW; varying float vRoof;
  void main(){
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz; vRoof = aRoof;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const CAVE_FRAG = /* glsl */ `
  precision highp float;
  uniform mediump sampler2DArray uSandCH; uniform mediump sampler2DArray uSandNA; uniform sampler2D uGrain;
  uniform float uHole; uniform vec3 uHolePos; uniform vec3 uSkyCol; uniform float uSkyK; uniform vec3 uWarm; uniform vec3 uFloor; uniform float uTall;
  varying vec3 vN; varying vec3 vW; varying float vRoof;
  ${GLSL_NOISE}
  // the scan, laid on from the side the wall faces most, twice at sizes that never line up: no repeat and no smear
  vec4 tri(mediump sampler2DArray t, vec3 p, vec3 w, float L){
    return texture(t, vec3(p.zy, L)) * w.x + texture(t, vec3(p.xz, L)) * w.y + texture(t, vec3(p.xy, L)) * w.z;
  }
  vec3 bump(vec3 p, vec3 w, float L){
    vec2 a = texture(uSandNA, vec3(p.zy, L)).rg * 2.0 - 1.0, b = texture(uSandNA, vec3(p.xz, L)).rg * 2.0 - 1.0, c = texture(uSandNA, vec3(p.xy, L)).rg * 2.0 - 1.0;
    return vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.xy, 0.0) * w.z;
  }
  vec4 grains(vec3 p, vec3 w){ return texture(uGrain, p.zy) * w.x + texture(uGrain, p.xz) * w.y + texture(uGrain, p.xy) * w.z; }
  float n3(vec3 p){
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float relief(vec3 p){ return n3(p * 17.0) * 0.62 + n3(p * 43.0 + 3.0) * 0.38; }
  void main(){
    vec3 N = normalize(vN);
    vec3 w = pow(abs(N), vec3(6.0)); w /= (w.x + w.y + w.z);
    vec3 q = vW - uFloor;
    float h = clamp(q.y / uTall, 0.0, 1.0);
    vec4 c1 = tri(uSandCH, q / 0.31, w, 0.0), c2 = tri(uSandCH, q.zyx / 0.83 + 0.37, w.zyx, 2.0);
    vec4 na = tri(uSandNA, q / 0.31, w, 0.0);
    float near = 1.0 - smoothstep(0.25, 1.3, length(cameraPosition - vW));
    vec4 g = grains(q / 0.085, w);
    // the damp clods she digs through: a little relief that the light rakes across
    float e = 0.004, r0 = relief(q);
    vec3 grad = vec3(relief(q + vec3(e, 0.0, 0.0)) - r0, relief(q + vec3(0.0, e, 0.0)) - r0, relief(q + vec3(0.0, 0.0, e)) - r0) / e;
    vec3 Nb = N - (grad - N * dot(grad, N)) * 0.03;
    Nb += bump(q / 0.31, w, 0.0) * 0.55 + bump(q.zyx / 0.83 + 0.37, w.zyx, 2.0).zyx * 0.35;
    vec2 gn = (g.xy - 0.5) * near * 1.1;
    vec3 T = normalize(cross(N, abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), B = cross(N, T);
    Nb = normalize(Nb + T * gn.x + B * gn.y);
    // damp and brown below, paler and drier toward the surface, with faint bands where the tides laid it down
    float layer = smoothstep(0.35, 0.65, vnoise(vec2(q.y * 11.0 + n3(q * 2.1) * 1.6, 1.7)));
    vec3 alb = mix(c1.rgb, c2.rgb, 0.4) * mix(vec3(0.6, 0.5, 0.4), vec3(1.04, 0.93, 0.78), smoothstep(0.3, 1.0, h));
    alb *= (0.9 + 0.14 * layer) * (0.8 + 0.4 * n3(q * 5.0)) * mix(1.0, 0.55 + 0.75 * g.z, 0.35 + 0.5 * near);
    float ao = na.b * (0.5 + 0.75 * r0);
    // light: the open sky is a small bright window overhead, so the wall is bright near it and falls into dark below
    vec3 toHole = uHolePos - vW;
    float d2 = dot(toHole, toHole);
    vec3 Lh = toHole / sqrt(max(d2, 1e-4));
    float win = uHole * uHole;
    float lit = max(dot(Nb, Lh) * 0.8 + 0.2, 0.0) * (0.25 + 0.75 * max(Lh.y, 0.0)) * win * 11.0 / (d2 * 3.0 + 0.2);
    float bounce = win * 1.5 * (0.35 + 0.65 * h);
    // before it opens, the thin roof only glows a little, as a hand does before a lamp
    float seep = vRoof * (0.1 + 0.55 * vRoof) * (0.5 + 0.8 * vnoise(q.xz * 11.0));
    vec3 warm = uWarm * (0.5 + 0.7 * max(dot(Nb, normalize(uFloor + vec3(0.0, uTall * 0.45, 0.0) - vW)), 0.0)) * (1.15 - 0.55 * h);
    float gl = step(0.93, g.w) * near * 0.8;
    vec3 col = alb * ao * (uSkyCol * uSkyK * (lit * (1.0 + gl) + bounce + seep) + warm);
    // (the lip and the throat of the hole stand in the open light, but they are sand, not lamps)
    col = col / (1.0 + max(max(col.r, col.g), col.b) * 0.55);
    gl_FragColor = vec4(col, 1.0);
  }
`;

// What she sees through the hole: the sky of her hour, straight up. It is drawn on a lid over the throat but by the way
// she looks, not by where the lid is, so it stands as far off as the sky does. (The real sky is graded for the open beach;
// from down here its zenith came out as brown murk.) With the lid on, the chamber is closed all round.
const LID_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime; uniform vec3 uSkySun; uniform float uRain; varying vec3 vW;
  ${GLSL_NOISE}
  // one star to a cell, a point at any size of window: most are faint, a few are bright and have a soft glow round them
  vec3 stars(vec2 q, float least, float px){
    vec2 c = floor(q), o = vec2(hash12(c + 1.7), hash12(c + 7.7)) * 0.8 + 0.1;
    float r = hash12(c + 3.3), h = max(r - least, 0.0) / (1.0 - least), l = length(q - c - o) / px;
    float b = (0.05 + 0.75 * h * h * h) * step(least, r) * (0.8 + 0.2 * sin(uTime * (1.5 + 4.0 * r) + r * 40.0));
    return mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.9, 0.78), hash12(c + 9.1) * hash12(c + 5.9)) * b * (smoothstep(1.25, 0.35, l) + 0.05 * h * exp(-l * 0.55));
  }
  void main(){
    vec3 d = normalize(vW - cameraPosition); d.y = max(d.y, 0.02);
    float up = clamp(d.y, 0.0, 1.0), day = smoothstep(-0.13, 0.12, uSkySun.y), low = smoothstep(-0.26, -0.05, uSkySun.y) * smoothstep(0.42, 0.1, uSkySun.y);
    float toSun = 0.5 + 0.5 * dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(uSkySun.x, 0.0, uSkySun.z) + 1e-4)) * (1.0 - up * up);
    // the same deep blue night she comes out into, a breath of moonlight low over the Gulf
    vec3 col = mix(vec3(0.0065, 0.0145, 0.045), vec3(0.0022, 0.0048, 0.0185), smoothstep(0.15, 0.95, up));
    col += vec3(0.006, 0.010, 0.019) * smoothstep(0.1, 0.9, -d.z) * (1.0 - up * 0.7);
    vec2 q = d.xz / (d.y + 0.35); float px = max(length(fwidth(q)), 1e-4), dark = (1.0 - day) * (1.0 - 0.7 * low) * (1.0 - uRain);
    // (a band of fainter ones across the middle of the sky)
    float band = exp(-pow((q.x * 0.75 + q.y * 0.66 - 0.12) / 0.3, 2.0)) * (0.45 + 0.8 * vnoise(q * 5.0 + 2.0));
    col += vec3(0.0042, 0.0050, 0.0085) * band * dark;
    col += (stars(q * 13.0, 0.62, px * 13.0) + stars(q * 34.0 + 5.0, 0.8 - 0.35 * band, px * 34.0) * 0.4) * dark * smoothstep(0.1, 0.4, up);
    // by day, and at the edges of it
    col = mix(col, mix(vec3(0.16, 0.3, 0.52), vec3(0.045, 0.13, 0.4), smoothstep(0.1, 0.9, up)), day);
    col = mix(col, mix(vec3(0.4, 0.16, 0.13), vec3(0.15, 0.075, 0.15), smoothstep(0.2, 0.95, up)) * (0.55 + 0.45 * smoothstep(-0.15, 0.06, uSkySun.y)), low * (0.5 + 0.4 * smoothstep(0.35, 0.9, toSun)));
    float haze = vnoise(q * 1.7 + 3.0) * 0.6 + vnoise(q * 4.1) * 0.4;
    col = mix(col, vec3(dot(col, vec3(0.3, 0.5, 0.2))) * vec3(0.9, 1.0, 1.15) + 0.004, 0.85 * uRain);
    col *= 0.86 + 0.28 * haze + 0.5 * uRain * (haze - 0.5);
    gl_FragColor = vec4(col, 1.0);
  }
`;

// ---------------------------------------------------------------- the shape of the chamber
// Heights above the floor and radii, in world units: a flask that narrows into a shaft, closed by a domed roof. The way
// out is a throat through that roof, up to the surface. It is ONE closed skin from the middle of the floor to the lip of
// the hole at the top: no part of it is ever cut away, the ring around the hole only draws back as the hole grows.
const PROFILE = [[0, 0], [0.015, 0.45], [0.09, 0.78], [0.3, 0.95], [0.62, 0.97], [0.95, 0.9], [1.2, 0.8], [1.45, 0.73], [1.68, 0.7]];
export const ROOF_Y = 1.74; const ROOF_R = 0.7, ROOF_RISE = 0.12; // the ceiling at the wall, and how much higher in the middle
export const NEST_TALL = 2.04; // floor to the surface of the beach
const LUMP = 0.055; // how far a clod may stand out of the wall
const SEG = 120, WALL = 54, DOME = 14, THROAT = 14;

const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const n3 = (x, y, z) => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), L = (a, b, t) => a + (b - a) * t;
  return L(L(L(h3(X, Y, Z), h3(X + 1, Y, Z), u), L(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v), L(L(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), L(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v), w);
};
const clod = (x, y, z) => (n3(x * 3.1 + 7, y * 3.1, z * 3.1) - 0.5) * 0.9 + (n3(x * 8.3, y * 8.3 + 3, z * 8.3) - 0.5) * 0.5 + (n3(x * 19, y * 19, z * 19 + 9) - 0.5) * 0.2;
// the smooth wall's radius at a height (Catmull-Rom would overshoot at the floor: eased straight runs do)
function wallR(y) {
  for (let i = 1; i < PROFILE.length; i++) { const a = PROFILE[i - 1], b = PROFILE[i]; if (y <= b[0]) { const t = Math.max(0, (y - a[0]) / (b[0] - a[0])); return a[1] + (b[1] - a[1]) * t; } }
  return PROFILE[PROFILE.length - 1][1];
}
const domeY = (r) => ROOF_Y + ROOF_RISE * (1 - Math.min(1, r / ROOF_R) ** 2);

// after how many taps each flap is loose, how far it stands off then by itself, and when it goes as she pushes
const LOOSE = [4, 4, 3, 5, 5], SAG = [0.05, 0.07, 0.11, 0.05, 0.06], LATE = [0.15, 0.08, 0, 0.3, 0.2];

export class NestInterior {
  constructor(scene, seed = 1) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    // ---- the inside of the egg (unit sphere, scaled on placement)
    const eg = new THREE.SphereGeometry(1, 64, 48);
    eg.scale(1, 1.06, 1);
    const star = makeStar(mulberry32(seed * 7 + 3));
    this.eggU = {
      uTime: U.uTime, uWob: { value: 0 }, uDent: { value: 0 }, uCrack: { value: 0 }, uLift: { value: [0, 0, 0, 0, 0] }, uStar: { value: starTexture(star) },
      uGlow: { value: 0.3 }, uGlowCol: { value: new THREE.Color(0.55, 0.7, 1.0) }, uPulse: { value: 0 }, uMate: { value: new THREE.Vector4(1, 0, 0, 0) },
    };
    this.eggMat = new THREE.ShaderMaterial({ uniforms: this.eggU, vertexShader: EGG_VERT, fragmentShader: EGG_FRAG(false), side: THREE.DoubleSide, fog: false });
    this.egg = new THREE.Mesh(eg, this.eggMat);
    this.egg.frustumCulled = false;
    this.egg.renderOrder = 1;
    this.group.add(this.egg);
    this.flaps = new THREE.Mesh(flapGeometry(star), new THREE.ShaderMaterial({ uniforms: this.eggU, vertexShader: FLAP_VERT, fragmentShader: EGG_FRAG(true), side: THREE.DoubleSide, fog: false }));
    this.flaps.frustumCulled = false; this.flaps.renderOrder = 1;
    this.egg.add(this.flaps);

    // ---- the chamber: rings of one skin, from the middle of the floor up the wall, in under the roof and up the throat
    const rows = WALL + DOME + THROAT, nV = (rows + 1) * SEG;
    this.grid = { rows, pos: new Float32Array(nV * 3), nor: new Float32Array(nV * 3), roof: new Float32Array(nV) };
    const idx = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < SEG; i++) { const a = j * SEG + i, b = j * SEG + ((i + 1) % SEG), c = a + SEG, d = b + SEG; idx.push(a, b, c, b, d, c); }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(this.grid.pos, 3).setUsage(THREE.DynamicDrawUsage));
    cg.setAttribute('normal', new THREE.BufferAttribute(this.grid.nor, 3).setUsage(THREE.DynamicDrawUsage));
    cg.setAttribute('aRoof', new THREE.BufferAttribute(this.grid.roof, 1).setUsage(THREE.DynamicDrawUsage));
    cg.setIndex(idx);
    // each direction around the hole lets go in its own time and in clods, so its edge is broken, never a circle
    this.ragged = Array.from({ length: SEG }, (_, i) => { const a = (i / SEG) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a); return (n3(x * 1.7 + 4, z * 1.7, seed) - 0.5) * 0.5 + (n3(x * 5 + 1, z * 5, seed + 3) - 0.5) * 0.34 + (n3(x * 13, z * 13 + 2, seed + 8) - 0.5) * 0.16; });
    this.holeR = -1;
    this.shape(0, 0);
    this.shape(0, WALL);
    this.caveU = {
      uSandCH: SAND.uSandCH, uSandNA: SAND.uSandNA, uGrain: SAND.uGrain, uFloor: { value: new THREE.Vector3() }, uTall: { value: NEST_TALL },
      uHole: { value: 0 }, uHolePos: { value: new THREE.Vector3() }, uSkyCol: { value: new THREE.Color(0.35, 0.5, 0.95) }, uSkyK: { value: 0.5 },
      uWarm: { value: new THREE.Color(0.2, 0.125, 0.07) },
    };
    this.caveMat = new THREE.ShaderMaterial({ uniforms: this.caveU, vertexShader: CAVE_VERT, fragmentShader: CAVE_FRAG, side: THREE.DoubleSide, fog: false });
    this.cave = new THREE.Mesh(cg, this.caveMat);
    this.cave.frustumCulled = false;
    this.group.add(this.cave);
    this.lid = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40).rotateX(Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uSkySun: U.uSkySun, uRain: U.uRain }, vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: LID_FRAG, side: THREE.DoubleSide, fog: false, depthWrite: false })); // (no depth of its own: to everything that reads depth it is as far as the sky)
    this.lid.renderOrder = -20;
    this.lid.position.y = NEST_TALL + 0.01;
    this.cave.add(this.lid);

    // the light that finds its way down the hole, for the hatchlings and eggs in the chamber
    // (both lamps stand in the scene for good and are only turned down when nobody is in the nest: every shader in the
    // game is built for a number of lamps, and one that comes or goes rebuilds them all, a freeze of most of a second)
    this.light = new THREE.PointLight(0x8fb0ff, 0, 6, 1.6);
    scene.add(this.light);
    // the faintest warmth, so shapes can be read in the dark
    this.fill = new THREE.PointLight(0xffc49a, 0, 4, 1.4);
    scene.add(this.fill);
    this.center = new THREE.Vector3();
  }

  // Lays the rings from row `from` on for a hole of radius h (0: still closed). The wall is laid once; the roof and the
  // throat whenever the hole has grown.
  shape(h, from) {
    const { rows, pos, nor, roof } = this.grid, to = from ? rows : WALL;
    const put = (j, i, x, y, z) => { const o = (j * SEG + i) * 3; pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; };
    for (let j = from; j <= to; j++) for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a), edge = Math.max(0, h * (1 + this.ragged[i]));
      let r, y;
      if (j <= WALL) { const t = j / WALL; y = ROOF_Y * Math.pow(t, 1.35); r = wallR(y); }
      else if (j <= WALL + DOME) { const t = (j - WALL) / DOME; r = ROOF_R + (edge - ROOF_R) * t; y = domeY(r); }
      else { const t = (j - WALL - DOME) / THROAT, y0 = domeY(edge); y = y0 + (NEST_TALL + 0.02 - y0) * t; r = edge * (1 + 0.32 * t * t); }
      // clods: full on the wall, none in the very middle of the floor or where the hole has not opened yet
      const k = LUMP * Math.min(1, r / 0.25) * (j > WALL + DOME ? 0.5 : 1), c = clod(cx * r, y, cz * r) * k;
      if (j < WALL && y < 0.12) put(j, i, cx * r, y + c * 0.6, cz * r);
      else if (j > WALL && j <= WALL + DOME) { const m = Math.min(1, (j - WALL) / 3); put(j, i, cx * (r - c * (1 - m)), y - c * m * 0.8, cz * (r - c * (1 - m))); }
      else put(j, i, cx * (r - c), y, cz * (r - c));
      roof[j * SEG + i] = j <= WALL ? Math.max(0, 1 - (ROOF_Y - y) / 0.5) * 0.35 : 0.35 + 0.65 * (1 - Math.min(1, r / ROOF_R));
    }
    // normals from the neighbors in the grid, pointing into the chamber
    for (let j = Math.max(0, from - 1); j <= to; j++) for (let i = 0; i < SEG; i++) {
      const o = (j * SEG + i) * 3, L = (j * SEG + ((i + SEG - 1) % SEG)) * 3, R = (j * SEG + ((i + 1) % SEG)) * 3, D = (Math.max(0, j - 1) * SEG + i) * 3, U2 = (Math.min(to, j + 1) * SEG + i) * 3;
      const ax = pos[R] - pos[L], ay = pos[R + 1] - pos[L + 1], az = pos[R + 2] - pos[L + 2], bx = pos[U2] - pos[D], by = pos[U2 + 1] - pos[D + 1], bz = pos[U2 + 2] - pos[D + 2];
      let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = Math.hypot(x, y, z);
      if (l < 1e-9) { x = 0; y = j < WALL ? 1 : -1; z = 0; } else { x /= l; y /= l; z /= l; }
      nor[o] = x; nor[o + 1] = y; nor[o + 2] = z;
    }
    if (this.cave) { const g = this.cave.geometry.attributes; g.position.needsUpdate = g.normal.needsUpdate = g.aRoof.needsUpdate = true; }
    if (from) this.holeR = h;
  }

  // floor: world point at the bottom center of the chamber. The surface of the beach is NEST_TALL above it
  place(floor) {
    this.floor = this.center.copy(floor).clone();
    this.center.y += 0.8;
    this.cave.position.copy(floor);
    this.roofY = floor.y + ROOF_Y + ROOF_RISE;
    this.caveU.uFloor.value.copy(floor);
    this.caveU.uHolePos.value.set(floor.x, floor.y + NEST_TALL + 0.06, floor.z);
    this.light.position.set(floor.x, floor.y + NEST_TALL, floor.z);
    this.light.distance = 5;
    this.fill.position.copy(this.center);
    this.fill.distance = 3.6;
  }

  // radius of the open space at a height above the floor
  wallAt(y) { return wallR(Math.max(0, Math.min(y, ROOF_Y))) - LUMP * 0.6; }

  // Keeps a point (the lens, or anything else) inside the open space of the chamber, `m` clear of the sand.
  keepIn(p, m = 0.06, low = 0.1) {
    const F = this.floor; if (!F) return p;
    const pad = m + LUMP * 0.75;
    let y = p.y - F.y, x = p.x - F.x, z = p.z - F.z, r = Math.hypot(x, z);
    y = Math.min(NEST_TALL - 0.07, Math.max(y, low + pad)); // (never up over the lip: from there the beach would have to be drawn)
    const open = Math.max(0, this.holeR * 0.62 - m);
    if (y > ROOF_Y - pad) {
      // under the roof, or up the throat if there is room for it
      if (open > 0.02 && y > ROOF_Y - pad + 0.02) { const mouth = Math.min(1, (y - (ROOF_Y - pad)) / 0.14), R = (ROOF_R - pad) + (open - (ROOF_R - pad)) * mouth; if (r > R) { x *= R / r; z *= R / r; r = R; } }
      else y = ROOF_Y - pad;
    }
    const R = Math.max(0.05, wallR(Math.min(y, ROOF_Y)) - pad);
    if (r > R) { x *= R / r; z *= R / r; }
    p.set(F.x + x, F.y + y, F.z + z);
    return p;
  }

  // which way the place she cuts at lies, in the world
  cutDir(out = new THREE.Vector3()) { const y = this.egg.rotation.y; return out.set(Math.sin(y) * Math.cos(CUT), Math.sin(CUT), Math.cos(y) * Math.cos(CUT)); }
  // how far the way out is open (0 to 1) and how many taps she has given it (0 to 6): each flap goes in its own time
  openEgg(taps, open) {
    const L = this.eggU.uLift.value, ease = (t) => t * t * (3 - 2 * t);
    for (let i = 0; i < 5; i++) { const cut = Math.max(0, Math.min(1, taps - LOOSE[i])), t = Math.max(0, Math.min(1, (open - LATE[i]) / 0.62)); L[i] = Math.max(cut * SAG[i], cut * ease(t)); }
  }
  placeEgg(pos, r, yaw = Math.PI) {
    this.egg.position.copy(pos);
    this.egg.scale.setScalar(r);
    this.egg.rotation.y = yaw; // the tear faces where she faces
  }
  show(egg, cave) { this.group.visible = egg || cave; this.egg.visible = egg; this.cave.visible = cave; this.fill.intensity = this.group.visible ? 0.12 : 0; if (!this.group.visible) this.light.intensity = 0; }

  // sky: color and strength of the light above the sand; hole: radius of the way out, in world units
  setLight(skyCol, skyK, hole) {
    this.caveU.uSkyCol.value.copy(skyCol);
    this.caveU.uSkyK.value = skyK;
    this.caveU.uHole.value = hole;
    if (Math.abs(hole - this.holeR) > 0.0008) this.shape(hole, WALL);
    this.light.color.copy(skyCol);
    this.light.intensity = skyK * hole * 5;
    this.eggU.uGlowCol.value.copy(skyCol).lerp(GLOW, 0.85);
  }
}
