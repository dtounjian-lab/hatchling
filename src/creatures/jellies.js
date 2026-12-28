// Every jellyfish in the sea that only drifts by: moon jelly blooms in the open Gulf,
// sea nettles alone in mid water, comb jellies in the shallows, salp chains, a man o' war or two
// on the surface, and the slow glowing river that lights the trench on the way to the wreck.
// One glass material draws them all (the cannonballs among them are food: food.js draws those).
// Where each animal is at a given moment is a plain function of the game time, so nothing has to
// be stepped while it is out of sight, and two players see the same sea.
import * as THREE from 'three';
import { U, std } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { groundHeight, TRENCH, gloomAt } from '../world/terrain.js';
import { surfaceHeight, seaLow } from '../world/water.js';
import { mulberry32, clamp, lerp, smoothstep, TAU } from '../core/util.js';

const M = 2.1; // world units per meter for sea life

// ---------------------------------------------------------------- the glass material
// Kit weights (COLOR_0, read as data): r = trailing parts, g = bell pulse (0 apex, 1 margin),
// b = glow and rim mask, a = wall thickness. The atlas alpha is pigment only.
const VERT_HEAD = /* glsl */ `
attribute vec4 aW;
attribute vec4 aJ;   // per animal: beat offset, beats per second, seed, fade
attribute vec4 aFx;  // per animal: flash, glow, how flat she has pressed it, unused
uniform vec4 uJK;    // beat depth, trailing length and bell radius (kit meters), kind of motion
varying vec4 vJW; varying vec4 vJFx; varying vec2 vJs;
// one swimming stroke: a quick squeeze, a slower release, then a rest while she glides
float jBeat(float p){ return p < 0.22 ? smoothstep(0.0, 0.22, p) : 1.0 - smoothstep(0.22, 0.66, p); }
`;
// the bell wall steepens as it closes, so the rim light stays on the silhouette
const VERT_NORMAL = /* glsl */ `
if (uJK.w < 0.5) {
  float nc = jBeat(fract(fract(uTime * aJ.y + aJ.x) - aW.g * 0.09)) * uJK.x * aW.g;
  vec2 nr = position.xz / max(length(position.xz), 1e-4);
  objectNormal.xz += nr * nc * 0.7 * sign(objectNormal.y + 0.2);
  objectNormal = normalize(objectNormal);
}
`;
const VERT_BODY = /* glsl */ `
{
  float jph = fract(uTime * aJ.y + aJ.x);
  float jG = aW.g, jR = aW.r, jMode = uJK.w;
  float jRim = 0.0;
  if (jMode < 0.5) {
    // medusa: the squeeze starts high on the bell and reaches the margin a moment later, the margin
    // sweeps in and under while the top pushes up; arms and tentacles answer late, in a wave down their length
    float c = jBeat(fract(jph - jG * 0.09)) * uJK.x;
    jRim = jBeat(fract(jph - 0.09));
    transformed.xz *= 1.0 - c * (0.27 * jG * jG + 0.04 * jG);
    transformed.y += c * uJK.z * (0.14 * (1.0 - jG) - 0.26 * jG * jG);
    float cl = jBeat(fract(jph - 0.14 - jR * 0.4));
    float sw = uJK.y * jR * jR;
    transformed.x += sin(uTime * 0.9 + aJ.z * 37.0 - jR * 4.5) * sw * 0.5;
    transformed.z += cos(uTime * 0.74 + aJ.z * 21.0 - jR * 3.7) * sw * 0.5;
    transformed.xz *= 1.0 - cl * jR * 0.2 * uJK.x;
    transformed.y += (0.4 - cl) * sw * 0.6;
  } else if (jMode < 1.5) {
    // comb jelly: no pulse, the lobes only breathe
    transformed.xz *= 1.0 + jG * sin(uTime * 1.3 + aJ.z * 30.0) * 0.08;
  } else if (jMode < 2.5) {
    // salp chain: the chain snakes, each animal pumps in turn
    float sx = position.x;
    transformed.y += sin(uTime * 1.1 + aJ.z * 30.0 + sx * 14.0) * jR * uJK.y;
    transformed.z += cos(uTime * 0.9 + aJ.z * 17.0 + sx * 11.0) * jR * uJK.y * 1.3;
    transformed.yz *= 1.0 - jG * jBeat(fract(jph + sx * 3.0)) * 0.1;
  } else if (jMode < 3.5) {
    // man o' war: the float rides the surface (placed on the CPU), the tentacles trail downwind and writhe
    float sw = uJK.y * jR * jR;
    transformed.x += sin(uTime * 0.6 + aJ.z * 37.0 - jR * 5.0) * sw * 0.35 - sw * 0.5;
    transformed.z += cos(uTime * 0.47 + aJ.z * 21.0 - jR * 4.0) * sw * 0.35;
    transformed.y += sin(uTime * 0.8 + jR * 6.0 + aJ.z * 9.0) * sw * 0.12 + jR * jR * uJK.y * 0.18;
  } else {
    // loose things that only stir (torn film, rings)
    float sw = uJK.y * jR * jR;
    transformed.x += sin(uTime * 1.1 + aJ.z * 37.0 - jR * 3.0) * sw;
    transformed.z += cos(uTime * 0.9 + aJ.z * 21.0 - jR * 2.4) * sw;
  }
  // (she has just gone through it: pressed flat, and it springs back)
  transformed.y *= 1.0 - 0.45 * aFx.z; transformed.xz *= 1.0 + 0.3 * aFx.z;
  vJW = aW; vJFx = vec4(aFx.x, aFx.y, aJ.w, jRim); vJs = vec2(aJ.z, jph);
}
`;
const FRAG_HEAD = /* glsl */ `
varying vec4 vJW; varying vec4 vJFx; varying vec2 vJs;
uniform vec4 uJL;     // pigment opacity, rim opacity, wall opacity, rainbow comb rows
uniform vec4 uJS;     // sun scatter, glow strength, warmth of glowing pigment, specular kept
uniform vec3 uJTint;  // the color it glows
uniform vec3 uJPaint; // the color its milk scatters (white, but for the ones she can eat)
uniform vec4 uJThr;   // beads of light down what hangs from it, and how strong (the man o' war: seen from below its threads were nothing but a few hairs)
uniform float uJGlow; // how dark the water around the camera is: 0 by day, 1 deep in the trench
float jFres = 0.0;
vec3 jHue(float h){ return clamp(abs(fract(h + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
`;
const FRAG_EMISSIVE = /* glsl */ `
{
  vec3 jN = normalize(vWNrm), jV = normalize(cameraPosition - vWPos), jLd = normalize(uSunDir);
  jFres = pow(1.0 - abs(dot(jN, jV)), 2.4);
  float pig = diffuseColor.a, wall = vJW.a, rimM = vJW.b;
  // glass: clear seen face on, milky toward the edge where the eye looks along the wall
  float a = pig * uJL.x + jFres * (0.22 + 0.45 * wall) * uJL.y + wall * uJL.z;
  // sunlight scattering through the body, strongest when she looks up toward the sun
  float thru = pow(max(dot(jV, -jLd), 0.0), 4.0);
  vec3 absorb = exp(-vec3(0.09, 0.035, 0.03) * max(0.0, -vWPos.y));
  float sunK = smoothstep(-0.05, 0.1, jLd.y) * (0.12 + 0.88 * uDay) * csT * (1.0 - 0.9 * uJGlow);
  // (and from below she is lit from behind by the whole bright surface, not only the sun's own spot)
  float fromBelow = smoothstep(0.0, 0.7, -jV.y);
  vec3 sc = uSunColor * absorb * sunK * (0.42 + 0.55 * fromBelow + 1.2 * thru * (1.0 - 0.5 * wall)) * uJS.x;
  totalEmissiveRadiance += (diffuseColor.rgb * 0.6 + 0.4 * uJPaint) * sc * (0.5 + 0.5 * jFres + pig * 0.6);
  a += thru * sunK * 0.2 * uJS.x;
  float dark = vJFx.y * max(uJGlow, smoothstep(-70.0, -130.0, vWPos.y));
  if (uJL.w > 0.0) {
    // comb plates beat in waves down each row and split whatever light there is into colors
    float cy = vObj.y * 60.0;
    float wv = fract(cy * 0.5 - uTime * 1.5 + vJs.x * 9.0);
    float tick = smoothstep(0.0, 0.3, wv) * smoothstep(1.0, 0.45, wv);
    vec3 rb = jHue(cy * 0.21 - uTime * 0.5 + vJs.x * 5.0) * rimM * tick * uJL.w;
    totalEmissiveRadiance += rb * (0.5 * absorb.g * (0.15 + 0.85 * uDay) * (1.0 - 0.9 * uJGlow) + 1.5 * dark * uJS.y);
    a += rimM * tick * (0.25 + 0.5 * dark);
  }
  if (dark > 0.002) {
    // in the dark she is her own light: the whole bell faintly, the margin brightest, a flare on each beat
    vec3 tint = mix(uJTint, vec3(0.78, 1.0, 0.9), fract(vJs.x * 5.3) * 0.3);
    vec3 g = tint * (0.07 + 0.4 * jFres + rimM * (0.3 + 1.25 * vJFx.w));
    g += diffuseColor.rgb * mix(tint, vec3(1.0, 0.5, 0.3), uJS.z) * pig * 0.45;
    g *= dark * uJS.y * (1.0 + 1.7 * vJFx.x);
    totalEmissiveRadiance += g;
    a += dot(g, vec3(0.3, 0.5, 0.2)) * 0.45;
  }
  // a touch lights her up for a moment, even by day
  totalEmissiveRadiance += uJTint * vJFx.x * 0.3 * (0.3 + jFres);
  a += vJFx.x * 0.22 * (0.3 + jFres);
  if (uJThr.w > 0.0) { // (brighter the nearer she is)
    float hang = smoothstep(0.12, 0.4, vJW.r), bead = 0.4 + 0.6 * smoothstep(0.35, 0.9, 0.5 + 0.5 * sin(vObj.y * 95.0 + vJs.x * 9.0)), th = uJThr.w * hang * bead * (0.75 + 1.25 * vJFx.x);
    diffuseColor.rgb *= mix(vec3(1.0), uJThr.rgb * 0.7, hang);
    totalEmissiveRadiance = totalEmissiveRadiance * mix(vec3(1.0), uJThr.rgb, hang) + uJThr.rgb * th * (0.2 + 0.8 * uDay); a = max(a, min(1.0, th * 1.4));
  }
  diffuseColor.a = clamp(a, 0.0, 1.0) * vJFx.z;
}
`;
// soft all over: the rim gathers the light around it, and nothing glints
const FRAG_AO = /* glsl */ `
reflectedLight.indirectDiffuse *= 2.0 + 2.4 * jFres;
reflectedLight.directDiffuse *= 1.3 + 1.0 * jFres;
reflectedLight.directSpecular *= uJS.w; reflectedLight.indirectSpecular *= uJS.w;
`;

const GLOW = { value: 0 }; // shared by every glass material

// A glass material over a kit atlas. opts: mode (0 medusa, 1 comb, 2 salp, 3 man o' war, 4 loose film),
// dye: what its own colors are multiplied by. pulse, trail, bell (kit meters), tint, look [pigment, rim, wall, rainbow], light [scatter, glow, warmth, specular].
export function glassMaterial(src, o = {}) {
  const look = o.look || [0.6, 1.0, 0.04, 0], light = o.light || [1.0, 1.0, 1.0, 0.15];
  const mat = std({
    map: src.map, normalMap: src.normalMap || null, color: new THREE.Color().setRGB(...(o.dye || [1, 1, 1])), roughness: 0.85, metalness: 0,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  }, {
    key: 'jelly', caustics: 0.25,
    uniforms: {
      uJK: { value: new THREE.Vector4(o.pulse ?? 1, o.trail ?? 0.05, o.bell ?? 0.125, o.mode ?? 0) },
      uJL: { value: new THREE.Vector4(...look) },
      uJS: { value: new THREE.Vector4(...light) },
      uJTint: { value: new THREE.Color().setRGB(...(o.tint || [0.55, 0.92, 1.0])) },
      uJPaint: { value: new THREE.Color().setRGB(...(o.paint || [1, 1, 1])) },
      uJThr: { value: new THREE.Vector4(...(o.beads || [0, 0, 0, 0])) },
      uJGlow: GLOW,
    },
    vertexHead: VERT_HEAD, vertexNormal: VERT_NORMAL, vertexTransform: VERT_BODY,
    fragHead: FRAG_HEAD, fragEmissive: FRAG_EMISSIVE, fragAO: FRAG_AO,
    fragRoughness: 'roughnessFactor = max(roughnessFactor, 0.8);',
  });
  mat.vertexColors = false;
  return mat;
}

// Glass writes no depth, so the lens (depth of field) would take a jelly for the far water behind it and
// smear it away. This draws nothing but depth, after the glass, and only where the animal is solid enough to see.
function depthMaterial(src, K) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: true, colorWrite: false, side: THREE.DoubleSide,
    uniforms: {
      uTime: U.uTime, map: { value: src.map },
      uJK: { value: new THREE.Vector4(K.pulse, K.trail, K.bell, K.mode) }, uJL: { value: new THREE.Vector4(...K.look) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      ${VERT_HEAD}
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        vec3 transformed = position;
        ${VERT_BODY}
        vec4 wp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        vN = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
        vV = cameraPosition - wp.xyz;
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform vec4 uJL;
      varying vec4 vJW; varying vec4 vJFx; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
        float a = texture2D(map, vUv).a * uJL.x + fres * (0.22 + 0.45 * vJW.a) * uJL.y + vJW.a * uJL.z;
        if (a * vJFx.z < 0.1) discard;
        gl_FragColor = vec4(0.0);
      }`,
  });
}

// The kit geometry with its weights renamed (so three never takes them for a tint) and room for per animal data.
export function glassGeometry(src, cap) {
  const g = new THREE.BufferGeometry();
  g.setIndex(src.index);
  for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, src.attributes[k]);
  g.setAttribute('aW', src.attributes.color);
  g.setAttribute('aJ', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aFx', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage));
  return g;
}

// The threads of the man o' war are strips three millimeters wide: a pixel at arm's length, and gone beyond. Here they are made broader:
// whatever hangs down is pushed apart across its narrow side, k times as wide. Once, when the kit is loaded
function broaden(src, k) {
  const p = src.attributes.position, w = src.attributes.color, ix = src.index, n = p.count, P = new Float32Array(n * 3), to = new Int32Array(n).fill(-1), most = new Float32Array(n).fill(0.012);
  for (let i = 0; i < n; i++) { P[i * 3] = p.getX(i); P[i * 3 + 1] = p.getY(i); P[i * 3 + 2] = p.getZ(i); }
  const gap = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]), tie = (a, b) => { const d = gap(a, b); if (d > 1e-5 && d < most[a]) { most[a] = d; to[a] = b; } };
  for (let i = 0; i < ix.count; i += 3) for (let j = 0; j < 3; j++) { const a = ix.getX(i + j), b = ix.getX(i + ((j + 1) % 3)); tie(a, b); tie(b, a); }
  const Q = P.slice(); for (let i = 0; i < n; i++) if (to[i] >= 0 && w.getX(i) > 0.2) for (let j = 0; j < 3; j++) Q[i * 3 + j] += (P[i * 3 + j] - P[to[i] * 3 + j]) * 0.5 * (k - 1);
  const g = src.clone(); g.setAttribute('position', new THREE.BufferAttribute(Q, 3)); return g;
}

// ---------------------------------------------------------------- the kinds
// size: bell width in kit meters. rate: beats per second, small animal to large. bob: lift per beat (kit meters).
// hang: how far below its middle its threads sting (kit meters: four fifths of what is drawn, the last wisp does nothing). far: how far it is drawn. near: within this the full mesh replaces the cheap one.
const KINDS = {
  moon: { mesh: 'jelly_moon', lod: 'jelly_moon_small', mode: 0, pulse: 1, trail: 0.07, bell: 0.125, size: 0.25, rate: [0.95, 0.5], bob: 0.045, far: 150, near: 15, full: 32,
    tint: [0.5, 0.9, 1.0], look: [1.0, 1.3, 0.22, 0], light: [1.0, 0.75, 0.85, 0.12] },
  cannonball: { mesh: 'jelly_cannonball', mode: 0, pulse: 0.5, trail: 0.02, bell: 0.1, size: 0.2, rate: [1.5, 1.0], bob: 0.03, far: 110,
    tint: [0.85, 0.8, 0.62], look: [0.75, 0.8, 0.3, 0], light: [0.7, 0.7, 0.4, 0.2] },
  nettle: { mesh: 'jelly_sea_nettle', mode: 0, pulse: 0.9, trail: 0.3, bell: 0.085, size: 0.17, rate: [0.6, 0.36], bob: 0.05, far: 130,
    sting: true, hang: 0.85, tint: [1.0, 0.5, 0.14], look: [1.5, 1.1, 0.24, 0], light: [0.8, 1.0, 0.25, 0.12], dye: [1.0, 0.36, 0.12], paint: [1.0, 0.26, 0.05] }, // (orange from far off: it is told by its color)
  comb: { mesh: 'jelly_comb', mode: 1, pulse: 0, trail: 0, bell: 0.025, size: 0.06, rate: [0.4, 0.4], bob: 0, far: 46,
    tint: [0.45, 0.8, 1.0], look: [0.5, 1.1, 0.03, 1], light: [1.0, 0.8, 0.5, 0.2] },
  salp: { mesh: 'salp_chain', mode: 2, pulse: 0.5, trail: 0.02, bell: 0.02, size: 0.3, rate: [1.3, 1.0], bob: 0, far: 60,
    tint: [1.0, 0.62, 0.3], look: [0.8, 1.2, 0.05, 0], light: [1.0, 0.6, 0.6, 0.25] },
  manowar: { mesh: 'portuguese_man_o_war', mode: 3, pulse: 0, trail: 0.5, bell: 0.11, size: 0.22, rate: [0.3, 0.3], bob: 0, far: 140,
    sting: true, hang: 1.07, broad: 4, beads: [1.0, 0.13, 0.42, 1.1], tint: [1.0, 0.42, 0.72], look: [0.85, 0.9, 0.3, 0], light: [0.9, 0.5, 0.3, 0.3] },
};

export const JELLY_KINDS = KINDS; // (the food module draws its edible jellies with these)

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _ax = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const hash = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
// how far the body has travelled along its axis within one beat: up fast on the squeeze, sinking slowly after
const bobAt = (p) => smoothstep(0.04, 0.5, p) - p;
// the same stroke the shader draws (see jBeat)
const beatAt = (p) => (p < 0.22 ? smoothstep(0, 0.22, p) : 1 - smoothstep(0.22, 0.66, p));

// A path resampled into even stations, with the seabed measured across it, so animals that drift along it
// can stay off the floor and the walls without asking the terrain every frame.
function buildStream(pts, lead = 10, tail = 8) {
  const P = pts.map(([x, z]) => [x, z]);
  const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const d0 = dir(P[1], P[0]), d1 = dir(P[P.length - 2], P[P.length - 1]);
  P.unshift([P[0][0] + d0[0] * lead, P[0][1] + d0[1] * lead]);
  P.push([P[P.length - 1][0] + d1[0] * tail, P[P.length - 1][1] + d1[1] * tail]);
  const at = (i) => P[clamp(i, 0, P.length - 1)];
  const fine = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    for (let k = 0; k < 24; k++) {
      const t = k / 24, t2 = t * t, t3 = t2 * t;
      fine.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)));
    }
  }
  fine.push(P[P.length - 1]);
  const acc = [0];
  for (let i = 1; i < fine.length; i++) acc.push(acc[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const len = acc[acc.length - 1];
  const K = Math.max(8, Math.round(len / 1.5)), NU = 17, UMAX = 16;
  const S = { K, NU, UMAX, len, lead, tail, x: new Float32Array(K), z: new Float32Array(K), nx: new Float32Array(K), nz: new Float32Array(K), floor: new Float32Array(K * NU) };
  let j = 0;
  for (let k = 0; k < K; k++) {
    const s = (k / (K - 1)) * len;
    while (j < acc.length - 2 && acc[j + 1] < s) j++;
    const f = (s - acc[j]) / Math.max(1e-6, acc[j + 1] - acc[j]);
    S.x[k] = lerp(fine[j][0], fine[j + 1][0], f); S.z[k] = lerp(fine[j][1], fine[j + 1][1], f);
    const t = dir(fine[j], fine[j + 1]);
    S.nx[k] = -t[1]; S.nz[k] = t[0];
  }
  for (let k = 0; k < K; k++) for (let u = 0; u < NU; u++) {
    const o = (u / (NU - 1) * 2 - 1) * UMAX;
    S.floor[k * NU + u] = groundHeight(S.x[k] + S.nx[k] * o, S.z[k] + S.nz[k] * o);
  }
  return S;
}
const _st = { x: 0, z: 0, tx: 0, tz: 0, floor: 0, mid: 0 };
function streamAt(S, s, u) {
  const fk = clamp(s / S.len, 0, 1) * (S.K - 1), k = Math.min(S.K - 2, Math.floor(fk)), f = fk - k;
  const nx = lerp(S.nx[k], S.nx[k + 1], f), nz = lerp(S.nz[k], S.nz[k + 1], f);
  _st.x = lerp(S.x[k], S.x[k + 1], f) + nx * u; _st.z = lerp(S.z[k], S.z[k + 1], f) + nz * u;
  _st.tx = nz; _st.tz = -nx;
  const fu = clamp((u / S.UMAX * 0.5 + 0.5) * (S.NU - 1), 0, S.NU - 1.001), j = Math.floor(fu), g = fu - j;
  const a = k * S.NU + j, b = a + S.NU;
  _st.floor = lerp(lerp(S.floor[a], S.floor[a + 1], g), lerp(S.floor[b], S.floor[b + 1], g), f);
  const c = k * S.NU + (S.NU >> 1);
  _st.mid = lerp(S.floor[c], S.floor[c + S.NU], f);
  return _st;
}

// ---------------------------------------------------------------- one swarm (one kind of animal)
const SHALLOW = 1.7; // a jellyfish wants at least so much water, besides its own length

class Swarm {
  constructor(J, index, o) {
    const K = KINDS[o.kind];
    this.J = J; this.index = index; this.kind = o.kind; this.K = K;
    const n = this.n = Math.max(1, Math.min(1000, Math.round(o.count)));
    this.glow = o.glow ?? 0;
    this.stream = o.stream || null;
    this.surface = !!o.surface;
    this.far = o.far ?? K.far;
    this.still = !!o.still;
    const R = mulberry32((o.seed ?? 1) * 7919 + index * 104729 + 17);
    const sc = Array.isArray(o.scale) ? o.scale : [(o.scale ?? 1) * 0.75, (o.scale ?? 1) * 1.25];
    const dep = o.depth || [-12, -3];
    this.home = new Float32Array(n * 3); // a centre swarm: where each one lives. a stream: place along it, across it, height 0..1
    this.scale = new Float32Array(n); this.rate = new Float32Array(n); this.phase = new Float32Array(n); this.seed = new Float32Array(n);
    this.speed = new Float32Array(n);
    this.pos = new Float32Array(n * 3); this.off = new Float32Array(n * 3); this.flash = new Float32Array(n); this.squash = new Float32Array(n); this.fade = new Float32Array(n).fill(1);
    this.note = new Int8Array(n).fill(-1);
    this.d2 = new Float32Array(n); this.order = new Uint16Array(n);
    this.lean = new Float32Array(n * 3); // which way each one tilts (x, z) and how far
    this.center = new THREE.Vector3();
    if (o.along) this.string(o, R, dep);
    else if (this.stream) {
      const S = this.stream;
      _p.set((S.x[0] + S.x[S.K - 1]) / 2, (dep[0] + dep[1]) / 2, (S.z[0] + S.z[S.K - 1]) / 2);
      this.center.copy(_p);
      this.radius = S.len / 2 + S.UMAX + 6;
      this.top = o.top || [dep[1], dep[1]];
      for (let i = 0; i < n; i++) {
        // thick along the middle of the canyon, thinning toward the walls and the floor
        // (the first few are the dust: tiny ones high up and out toward the walls, for depth)
        const high = i < n * (o.dust ?? 0);
        const v = high ? lerp(0.5, 1.15, R()) : Math.pow(R(), 1.2) * 0.97 + 0.02;
        const half = lerp(4.2, 9.5, clamp(v, 0, 1)) * (high ? 1.3 : 1);
        const gz = (R() + R() + R() - 1.5) / 1.5; // roughly a bell curve, -1..1
        this.home[i * 3] = R() * S.len; this.home[i * 3 + 1] = gz * half; this.home[i * 3 + 2] = v;
        this.speed[i] = (o.speed ?? 0.34) * lerp(0.7, 1.3, R());
      }
    } else {
      const c = o.center || [0, -8, -200], rad = o.radius ?? 20;
      this.center.set(c[0], (dep[0] + dep[1]) / 2, c.length > 2 ? c[2] : c[1]);
      this.radius = rad + 8;
      for (let i = 0; i < n; i++) {
        // loose, a little denser toward the middle
        const a = R() * TAU, r = rad * Math.pow(R(), 0.9);
        const x = this.center.x + Math.cos(a) * r; let z = this.center.z + Math.sin(a) * r * (o.squash ?? 1);
        // (off the beach: far enough out that it still has water under it where it drifts nearest to the sand)
        if (z > -90 && !this.surface) { const need = SHALLOW + sc[1] * M * (K.bell + K.trail), by = (1.2 + sc[1] * M * 1.6) * 0.9; while (z > -90 && Math.max(groundHeight(x, z), groundHeight(x, z + by)) > -need) z -= 1.5; }
        const g = groundHeight(x, z);
        let y = lerp(dep[0], dep[1], R());
        y = Math.max(y, g + 1.2 + K.trail * M * 2.5);
        this.home[i * 3] = x; this.home[i * 3 + 1] = this.surface ? 0 : Math.min(y, -0.5); this.home[i * 3 + 2] = z;
        this.speed[i] = (o.speed ?? 1) * lerp(0.6, 1.4, R());
      }
    }
    for (let i = 0; i < n; i++) {
      const k = Math.pow(R(), 1.6); // mostly small ones, a few large
      this.scale[i] = M * (i < n * (o.dust ?? 0) ? lerp(0.3, 0.6, k) : lerp(sc[0], sc[1], k));
      this.rate[i] = lerp(K.rate[0], K.rate[1], k) * lerp(0.9, 1.1, R());
      this.phase[i] = R(); this.seed[i] = R();
    }
    // meshes: the cheap one for every animal, and the full one for the few nearest
    const mk = (name, cap, order, depth) => {
      const geo = glassGeometry(J.broad[name] || J.kit[name].geometry, cap);
      const mesh = new THREE.InstancedMesh(geo, depth ? J.depthMaterial(o.kind) : J.material(o.kind), cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.position.copy(this.center);
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), this.radius + 4);
      mesh.renderOrder = depth ? 6.9 : 6 + order * 0.01;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.userData.shadowDone = true;
      mesh.visible = false;
      J.group.add(mesh);
      return mesh;
    };
    const lod = K.lod && !J.low ? K.lod : null;
    this.fullCap = lod ? Math.min(n, Math.round(K.full * J.tierK)) : n;
    this.mesh = mk(J.low && K.lod ? K.lod : K.mesh, this.fullCap, 1);
    this.lodMesh = lod ? mk(lod, n, 0) : null;
    this.depthMesh = lod ? mk(lod, n, 0, true) : null; // (the cheap mesh is silhouette enough for the lens)
    this.fresh = false; // positions have been worked out at least once
  }

  // a garland strung along rivers in the sea (o.along: the lists of currents.js): small groups one behind the other, and a gap to the next one.
  // The water that carries her comes by all of them. They drift the same way, only slowly
  string(o, R, dep) {
    const L = (this.along = o.along), n = this.n, each = Math.round(n / L.length / o.groups), b = [1e9, 1e9, -1e9, -1e9];
    for (const C of L) for (const s of C.samples) { b[0] = Math.min(b[0], s.x); b[1] = Math.min(b[1], s.z); b[2] = Math.max(b[2], s.x); b[3] = Math.max(b[3], s.z); }
    this.center.set((b[0] + b[2]) / 2, -6, (b[1] + b[3]) / 2); this.radius = Math.hypot(b[2] - b[0], b[3] - b[1]) / 2 + 6;
    for (let i = 0; i < n; i++) {
      const c = i % L.length, k = Math.floor(i / L.length), g = Math.floor(k / each), j = k % each, a = j * 0.85 + g * 2.1; // (they wind about the middle of it, so that a chain has to be steered a little)
      this.home[i * 3] = ((g + 0.35) / o.groups) * L[c].len + j * o.gap; this.home[i * 3 + 1] = Math.sin(a) * 1.3 + (R() - 0.5) * 0.5; this.home[i * 3 + 2] = Math.cos(a) * 0.8 + (R() - 0.5) * 0.4; this.speed[i] = o.speed;
    }
  }

  // Where animal i is at time t (into _p), its lean (into _ax) and how visible it is (returned).
  place(i, t) {
    const h = this.home, K = this.K, sc = this.scale[i], sd = this.seed[i];
    let fade = 1, lean = 0.22, lx = 0, lz = 0;
    if (this.along) {
      const C = this.along[i % this.along.length], N = C.samples.length - 1, s = (h[i * 3] + this.speed[i] * t) % C.len, fk = (s / C.len) * N, k = Math.min(N - 1, Math.floor(fk)), f = fk - k, a = C.samples[k], b = C.samples[k + 1], g = C.tangents[k], l = Math.hypot(g.x, g.z) || 1, u = h[i * 3 + 1] + Math.sin(t * 0.13 + sd * 40) * 0.35;
      _p.set(lerp(a.x, b.x, f) + (g.z / l) * u, Math.min(-0.9, lerp(a.y, b.y, f) + h[i * 3 + 2] + Math.sin(t * 0.17 + sd * 61) * 0.3), lerp(a.z, b.z, f) - (g.x / l) * u);
      fade = smoothstep(0, 9, s) * smoothstep(C.len, C.len - 9, s); lx = g.x / l; lz = g.z / l; lean = 0.3 + 0.15 * Math.sin(t * 0.11 + sd * 23);
    } else if (this.stream) {
      const S = this.stream;
      const s = (h[i * 3] + this.speed[i] * t) % S.len;
      const u = h[i * 3 + 1] + Math.sin(t * 0.05 + sd * 40) * 1.2, v = h[i * 3 + 2];
      const st = streamAt(S, s, u);
      const tt = clamp((s - S.lead) / (S.len - S.lead - S.tail), 0, 1);
      const top = lerp(this.top[0], this.top[1], tt);
      const clear = 0.45 + sc * (0.12 + K.trail * 2.2);
      let y = lerp(st.floor + clear, top, v) + Math.sin(t * 0.07 + sd * 61) * 0.5;
      // one lane stays open along the canyon, low and winding, so she can always swim through
      const lu = 2.2 * Math.sin(s * 0.085 + 0.7), ly = st.mid + 2.7;
      const du = u - lu, dy = y - ly, rr = 1.9 + sc * 0.35, d = Math.hypot(du, dy);
      let px = st.x, pz = st.z;
      if (d < rr) { const k = (rr - d) / Math.max(d, 0.05); px += -st.tz * du * k; pz += st.tx * du * k; y += dy * k; }
      y = Math.max(y, st.floor + clear * 0.8);
      _p.set(px, y, pz);
      fade = smoothstep(0, 9, s) * smoothstep(S.len, S.len - 9, s);
      // they lean the way the current carries them
      lx = st.tx; lz = st.tz; lean = 0.32 + 0.2 * Math.sin(t * 0.11 + sd * 23);
    } else {
      const w = this.speed[i];
      // (a swarm marked still holds its place: for animals that have to be found where they were left)
      const ax = this.still ? 0.28 : (1.2 + sc * 1.6) * (0.5 + sd);
      _p.set(h[i * 3] + Math.sin(t * 0.043 * w + sd * 50) * ax, h[i * 3 + 1], h[i * 3 + 2] + Math.cos(t * 0.037 * w + sd * 31) * ax);
      if (this.surface) {
        _p.y = surfaceHeight(_p.x, _p.z, t);
        const e = 0.6;
        lx = (_p.y - surfaceHeight(_p.x + e, _p.z, t)) / e; lz = (_p.y - surfaceHeight(_p.x, _p.z + e, t)) / e;
        lean = Math.min(0.35, Math.hypot(lx, lz));
      } else {
        _p.y += Math.sin(t * 0.05 * w + sd * 77) * (this.still ? 0.3 : 0.6 + sc * 0.5);
        const a = sd * 40 + t * 0.021 * (sd > 0.5 ? 1 : -1);
        lx = Math.cos(a); lz = Math.sin(a);
        lean = (K.mode === 0 ? 0.3 : 0.7) * (0.55 + 0.45 * Math.sin(t * 0.09 + sd * 23)) * (0.4 + sd);
      }
    }
    const l = Math.hypot(lx, lz) || 1;
    _ax.set(lz / l, 0, -lx / l); // tilt axis: leaning toward (lx, lz)
    this._lean = lean;
    if (K.bob > 0) {
      const ph = (t * this.rate[i] + this.phase[i]) % 1;
      const b = bobAt(ph) * K.bob * sc * 2.2;
      const sl = Math.sin(lean);
      _p.x += (lx / l) * sl * b; _p.y += Math.cos(lean) * b; _p.z += (lz / l) * sl * b;
    }
    return fade;
  }

  update(dt, t, cam, player, dark) {
    const J = this.J, K = this.K, n = this.n;
    const dc = Math.max(0, cam.distanceTo(this.center) - this.radius);
    const show = dc < this.far;
    this.mesh.visible = show; if (this.lodMesh) this.lodMesh.visible = show;
    if (this.depthMesh) this.depthMesh.visible = show && dc < 60;
    this.active = show;
    if (!show && this.fresh) return;
    const touch = player && player.distanceTo(this.center) < this.radius + 4;
    const pos = this.pos, off = this.off, fl = this.flash;
    {
      const kOff = Math.exp(-dt * 0.3), kFl = Math.exp(-dt * 1.5), soft = K.sting ? 1 : 0.4; // (she goes through a clear one, she does not shove it off)
      for (let i = 0; i < n; i++) {
        this.fade[i] = this.place(i, t); if (_p.z > -38 && !this.surface) this.fade[i] *= smoothstep(-31, -37, _p.z); // (and over the bar before the beach there are none)
        const o = i * 3;
        this.lean[o] = _ax.x; this.lean[o + 1] = _ax.z; this.lean[o + 2] = this._lean;
        if (touch) {
          // she brushes past: they drift aside and flare
          const dx = _p.x + off[o] - player.x, dy = _p.y + off[o + 1] - player.y, dz = _p.z + off[o + 2] - player.z;
          const R = 1.5 + this.scale[i] * 0.45, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < R * R) {
            const d = Math.sqrt(d2) || 0.01, k = 1 - d / R, push = k * 2.4 * soft * dt / d;
            off[o] += dx * push; off[o + 1] += dy * push; off[o + 2] += dz * push;
            const m = Math.hypot(off[o], off[o + 1], off[o + 2]);
            if (m > 1.6) { off[o] *= 1.6 / m; off[o + 1] *= 1.6 / m; off[o + 2] *= 1.6 / m; }
            fl[i] = Math.max(fl[i], Math.min(1, k * 1.6));
          }
        }
        if (off[o] !== 0 || off[o + 1] !== 0 || off[o + 2] !== 0) {
          off[o] *= kOff; off[o + 1] *= kOff; off[o + 2] *= kOff;
          if (Math.abs(off[o]) + Math.abs(off[o + 1]) + Math.abs(off[o + 2]) < 1e-3) off[o] = off[o + 1] = off[o + 2] = 0;
        }
        if (fl[i] > 0) { fl[i] *= kFl; if (fl[i] < 0.004) fl[i] = 0; }
        if (this.squash[i] > 0) this.squash[i] = Math.max(0, this.squash[i] - dt / 0.7);
        pos[o] = _p.x + off[o]; pos[o + 1] = _p.y + off[o + 1]; pos[o + 2] = _p.z + off[o + 2];
        // (never higher than the lowest trough that can pass over it, less the height of its bell: one drifted up out of the sea off the beach and
        // hung in the air. It comes to that height softly, and keeps it while the waves go over)
        if (pos[o + 1] > -4 && !this.surface) { const top = seaLow(pos[o + 2]) - 0.12 - this.scale[i] * (K.bell + 0.02), over = pos[o + 1] - top + 0.5; if (over > 0) pos[o + 1] = top - 0.5 * Math.exp(-over / 0.5); }
      }
      this.fresh = true;
    }
    if (!show) return;
    // back to front, so glass over glass blends the right way round (and far ones are dropped)
    const far2 = this.far * this.far, d2 = this.d2, order = this.order;
    let v = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 3, dx = pos[o] - cam.x, dy = pos[o + 1] - cam.y, dz = pos[o + 2] - cam.z;
      d2[i] = dx * dx + dy * dy + dz * dz;
      if (d2[i] < far2 && this.fade[i] > 0.004) order[v++] = i;
    }
    const ord = v === n ? order : order.subarray(0, v);
    if (dc < 60) ord.sort((a, b) => d2[b] - d2[a]);
    const full = this.mesh, lod = this.lodMesh, dm = this.depthMesh && this.depthMesh.visible ? this.depthMesh : null;
    let nf = 0, nl = 0, nd = 0;
    const cx = this.center.x, cy = this.center.y, cz = this.center.z;
    const fadeIn = this.far * 0.8, fadeK = 1 / (this.far * 0.2);
    for (let k = 0; k < v; k++) {
      const i = ord[k], o = i * 3, sc = this.scale[i], sd = this.seed[i];
      const near = !lod || (d2[i] < (K.near * sc / M) * (K.near * sc / M) && v - k <= this.fullCap);
      if (!lod && nf >= this.fullCap) break;
      const mesh = near ? full : lod, slot = near ? nf++ : nl++;
      _q.setFromAxisAngle(_ax.set(this.lean[o], 0, this.lean[o + 1]), this.lean[o + 2]);
      _q2.setFromAxisAngle(UP, this.surface ? sd * TAU : sd * TAU + t * 0.05 * (sd - 0.5));
      _q.multiply(_q2);
      _p.set(pos[o] - cx, pos[o + 1] - cy, pos[o + 2] - cz);
      _m.compose(_p, _q, _s.setScalar(sc));
      _m.toArray(mesh.instanceMatrix.array, slot * 16);
      const aJ = mesh.geometry.attributes.aJ.array, aF = mesh.geometry.attributes.aFx.array, q = slot * 4;
      const d = Math.sqrt(d2[i]);
      aJ[q] = this.phase[i]; aJ[q + 1] = this.rate[i]; aJ[q + 2] = sd; aJ[q + 3] = this.fade[i] * clamp(1 - (d - fadeIn) * fadeK, 0, 1);
      const z = this.squash[i]; aF[q] = K.sting ? fl[i] * 3 : fl[i]; aF[q + 1] = this.glow; aF[q + 2] = z > 0 ? Math.sin((1 - z) * 9.4) * z * z : 0; aF[q + 3] = 0; // (a spring that dies away)
      if (dm && d < 70) {
        _m.toArray(dm.instanceMatrix.array, nd * 16);
        const dJ = dm.geometry.attributes.aJ.array, e = nd++ * 4;
        dJ[e] = aJ[q]; dJ[e + 1] = aJ[q + 1]; dJ[e + 2] = aJ[q + 2]; dJ[e + 3] = aJ[q + 3];
      }
      // a soft halo for the bloom to catch, only where it is dark enough to glow
      if (this.glow > 0 && d < 85) {
        const dk = this.glow * Math.max(dark, smoothstep(-70, -130, pos[o + 1]));
        if (dk > 0.02) {
          const ph = (t * this.rate[i] + this.phase[i] + 0.91) % 1;
          const beat = K.pulse > 0 ? beatAt(ph) : 0.3;
          J.halo(pos[o], pos[o + 1], pos[o + 2], sc * K.size * 2.1 + 0.25, K.tint, dk * aJ[q + 3] * (0.55 + 0.6 * beat + 2.2 * fl[i]));
        }
      }
    }
    full.count = nf;
    full.instanceMatrix.needsUpdate = true; full.geometry.attributes.aJ.needsUpdate = true; full.geometry.attributes.aFx.needsUpdate = true;
    if (lod) { lod.count = nl; lod.instanceMatrix.needsUpdate = true; lod.geometry.attributes.aJ.needsUpdate = true; lod.geometry.attributes.aFx.needsUpdate = true; }
    if (dm) { dm.count = nd; dm.instanceMatrix.needsUpdate = true; dm.geometry.attributes.aJ.needsUpdate = true; }
  }
}

// ---------------------------------------------------------------- all of them
const HALO_MAX = 360;

export class Jellies {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.swarms = [];
    this.pending = [];
    this.mats = {};
    this.kit = null;
    this.ready = false;
    this.low = false; this.tierK = 1;
    this.glow = 0; // how dark it is around the camera (follows gloomAt); the glass glows by this much
    this.glowOverride = null; // set a number to force it (the lead's lighting, or a test)
    this.uGlow = GLOW;
    this.time = 0;
    this._lights = [];
    this._near = { id: -1, pos: new THREE.Vector3(), kind: '', note: -1, dist: 0 };
    // halos: soft additive discs that face the camera
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.haloPos = new Float32Array(HALO_MAX * 4);
    this.haloCol = new Float32Array(HALO_MAX * 4);
    g.setAttribute('aPos', new THREE.InstancedBufferAttribute(this.haloPos, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.InstancedBufferAttribute(this.haloCol, 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    const fogExt = U.uFogExt || { value: new THREE.Vector4() };
    this.halos = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uFogExt: fogExt },
      vertexShader: /* glsl */ `
        attribute vec4 aPos; attribute vec4 aCol; uniform vec4 uFogExt;
        varying vec2 vQ; varying vec4 vC;
        void main(){
          vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
          mv.xy += position.xy * aPos.w * 2.0;
          vQ = position.xy * 2.0;
          // the water takes the glow with distance, as it takes everything
          float d = length(mv.xyz);
          vC = vec4(aCol.rgb * (uFogExt.w > 0.5 ? exp(-uFogExt.rgb * d) : vec3(exp(-d * 0.02))), aCol.a);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying vec4 vC;
        void main(){
          float r = length(vQ);
          if (r > 1.0) discard;
          gl_FragColor = vec4(vC.rgb, pow(1.0 - r, 2.4));
        }`,
    }));
    this.halos.frustumCulled = false;
    this.halos.renderOrder = 6.5;
    this.halos.visible = false;
    this.haloN = 0;
    scene.add(this.halos);
  }

  material(kind) {
    if (!this.mats[kind]) {
      const K = KINDS[kind];
      this.mats[kind] = glassMaterial(this.kit[K.mesh].material, K);
    }
    return this.mats[kind];
  }

  depthMaterial(kind) {
    const k = kind + ':depth';
    if (!this.mats[k]) this.mats[k] = depthMaterial(this.kit[KINDS[kind].mesh].material, KINDS[kind]);
    return this.mats[k];
  }

  // The default sea. tier: the quality tier (Medium draws about 60 percent, Low about 30). seed: the world seed.
  async load(tier, seed = 1) {
    this.kit = await Assets.meshes('reef_drifters');
    this.broad = {}; for (const K of Object.values(KINDS)) if (K.broad) this.broad[K.mesh] = broaden(this.kit[K.mesh].geometry, K.broad);
    const id = tier && tier.id;
    this.low = id === 'low';
    this.tierK = id === 'low' ? 0.3 : id === 'medium' ? 0.6 : 1;
    this.seed = seed;
    this.ready = true;
    for (const o of this.pending.splice(0)) this.addSwarm(o);
    const k = this.tierK, N = (n) => Math.max(1, Math.round(n * k));
    // the river of light in the trench: moon jellies of every size, a few sea nettles, comb jellies,
    // and a dust of tiny ones high up for depth
    const stream = buildStream(TRENCH.pts);
    const tr = { stream, glow: 1, depth: [-36, -21], top: [-21.4, -25.4], seed: seed + 11 };
    this.trench = [
      this.addSwarm({ ...tr, kind: 'moon', count: N(172), scale: [0.8, 2.3], dust: 0.23, speed: 0.34 }),
      this.addSwarm({ ...tr, kind: 'comb', count: N(37), scale: [1.6, 3.2], speed: 0.3, far: 70 }),
      this.addSwarm({ ...tr, kind: 'nettle', count: N(11), scale: [1.0, 1.7], speed: 0.3 }),
    ];
    // notes for the song: five steps, the biggest animals the lowest
    const all = [];
    // (not the ones that sting: no tune sends her into those)
    for (const s of this.trench) if (!s.K.sting) for (let i = 0; i < s.n; i++) all.push([s.scale[i] * s.K.size, s, i]);
    all.sort((a, b) => b[0] - a[0]);
    all.forEach(([, s, i], r) => { s.note[i] = Math.min(4, Math.floor((r / all.length) * 5)); });
    // moon jelly blooms in the open Gulf, loose and wide
    this.addSwarm({ kind: 'moon', count: N(150), center: [-62, -806], radius: 30, depth: [-17, -3], scale: [1.0, 2.2], seed: seed + 1 });
    this.addSwarm({ kind: 'moon', count: N(190), center: [84, -905], radius: 36, depth: [-22, -4], scale: [1.0, 2.2], seed: seed + 2 });
    this.addSwarm({ kind: 'moon', count: N(110), center: [-24, -1000], radius: 26, depth: [-15, -3], scale: [1.0, 2.0], seed: seed + 3 });
    // a few moon jellies near the surface over the reef. (No cannonballs here: those are the ones she can eat, and every one of them is in food.js)
    this.addSwarm({ kind: 'moon', count: N(12), center: [-48, -210], radius: 26, depth: [-5, -1.5], scale: [0.7, 1.1], seed: seed + 4 });
    this.addSwarm({ kind: 'moon', count: N(10), center: [66, -345], radius: 24, depth: [-6, -1.5], scale: [0.7, 1.1], seed: seed + 5 });
    // sea nettles, alone in mid water
    this.addSwarm({ kind: 'nettle', count: 3, center: [20, -300], radius: 70, depth: [-9, -4], scale: [0.9, 1.4], seed: seed + 6 });
    this.addSwarm({ kind: 'nettle', count: 3, center: [-70, -600], radius: 60, depth: [-14, -5], scale: [0.9, 1.5], seed: seed + 7 });
    this.addSwarm({ kind: 'nettle', count: 3, center: [30, -860], radius: 80, depth: [-40, -8], scale: [1.0, 1.6], seed: seed + 8 });
    // comb jellies in the shallows, on both sides of her first way out
    this.addSwarm({ kind: 'comb', count: N(34), center: [3, -44], radius: 21, depth: [-4, -0.8], scale: [1.0, 1.8], seed: seed + 9 });
    this.addSwarm({ kind: 'comb', count: N(30), center: [-60, -120], radius: 26, depth: [-7, -1], scale: [1.0, 1.8], seed: seed + 10 });
    // salp chains out in the blue
    this.addSwarm({ kind: 'salp', count: N(16), center: [10, -790], radius: 30, depth: [-16, -3], scale: [0.9, 1.5], seed: seed + 12 });
    this.addSwarm({ kind: 'salp', count: N(14), center: [-90, -940], radius: 30, depth: [-20, -3], scale: [0.9, 1.5], seed: seed + 13 });
    // a man o' war or two riding the surface over the Sargassum Line
    this.addSwarm({ kind: 'manowar', count: 1, center: [-34, -470], radius: 3, surface: true, scale: [1.3, 1.3], seed: seed + 14 });
    this.addSwarm({ kind: 'manowar', count: 1, center: [96, -610], radius: 3, surface: true, scale: [1.5, 1.5], seed: seed + 15 });
    // and in the dark of the escarpment, comb jellies and moon jellies carrying their own light
    this.addSwarm({ kind: 'comb', count: N(40), center: [-20, -1190], radius: 60, depth: [-150, -90], scale: [2.5, 5], glow: 0.8, far: 80, seed: seed + 16 });
    this.addSwarm({ kind: 'moon', count: N(46), center: [30, -1230], radius: 90, depth: [-160, -80], scale: [1.2, 3.2], glow: 0.55, seed: seed + 17 });
    // a handful of moon jellies where the grass begins, beside her way and not in it
    this.addSwarm({ kind: 'moon', count: Math.max(4, N(7)), center: [-8.5, -43], radius: 7.5, depth: [-2.6, -0.9], scale: [0.5, 0.9], seed: seed + 18 });
    return this;
  }

  // One swarm of one kind. center [x, z] with radius and depth [yMin, yMax], or stream (a path: see buildStream).
  // scale is times real size, a number or [smallest, largest]. glow 0..1: how much it lights up in the dark.
  addSwarm(o) {
    if (!this.ready) { this.pending.push(o); return null; }
    if (o.path && !o.stream) o = { ...o, stream: buildStream(o.path) };
    const s = new Swarm(this, this.swarms.length, o);
    this.swarms.push(s);
    return s;
  }

  halo(x, y, z, r, tint, k) {
    if (this.haloN >= HALO_MAX || this.low) return;
    const i = this.haloN++ * 4, P = this.haloPos, C = this.haloCol;
    P[i] = x; P[i + 1] = y; P[i + 2] = z; P[i + 3] = r;
    const g = 0.14 * k;
    C[i] = tint[0] * g; C[i + 1] = tint[1] * g; C[i + 2] = tint[2] * g; C[i + 3] = 0;
  }

  // dt and time in game seconds, the camera position, and the turtle's (or null when she is not in the water).
  update(dt, time, camPos, playerPos = null) {
    if (!this.ready) return;
    this.time = time;
    const target = this.glowOverride ?? (camPos.y < -18 ? gloomAt(camPos.x, camPos.y, camPos.z) : 0);
    this.glow += (clamp(target, 0, 1) - this.glow) * Math.min(1, dt * 1.6);
    if (this.glowOverride !== null) this.glow = this.glowOverride;
    GLOW.value = this.glow;
    this.haloN = 0;
    for (const s of this.swarms) s.update(dt, time, camPos, playerPos, this.glow);
    const n = this.haloN, g = this.halos.geometry;
    g.instanceCount = n;
    this.halos.visible = n > 0;
    if (n > 0) { g.attributes.aPos.needsUpdate = true; g.attributes.aCol.needsUpdate = true; }
  }

  // The n glowing animals nearest the camera, for the lead to hang lights on: [{ pos, color, power }].
  // power is 0 where it is not dark (and for unused slots). The same objects are reused every call.
  lights(camPos, n = 4) {
    const L = this._lights;
    while (L.length < n) L.push({ pos: new THREE.Vector3(), color: new THREE.Color(), power: 0, d2: 0 });
    for (let k = 0; k < n; k++) { L[k].power = 0; L[k].d2 = 1e12; }
    if (!this.ready) return L;
    const t = this.time;
    for (const s of this.swarms) {
      if (!s.glow || !s.active || !s.fresh) continue;
      const K = s.K, pos = s.pos;
      for (let i = 0; i < s.n; i++) {
        const o = i * 3, dx = pos[o] - camPos.x, dy = pos[o + 1] - camPos.y, dz = pos[o + 2] - camPos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= L[n - 1].d2 || d2 > 45 * 45) continue;
        const dk = s.glow * Math.max(this.glow, smoothstep(-70, -130, pos[o + 1])) * s.fade[i];
        if (dk < 0.02) continue;
        // keep the list sorted, nearest first
        let k = n - 1;
        const e = L[k];
        while (k > 0 && L[k - 1].d2 > d2) { L[k] = L[k - 1]; k--; }
        L[k] = e;
        const ph = (t * s.rate[i] + s.phase[i] + 0.91) % 1;
        const beat = K.pulse > 0 ? beatAt(ph) : 0.3;
        e.d2 = d2; e.pos.set(pos[o], pos[o + 1], pos[o + 2]); e.color.setRGB(K.tint[0], K.tint[1], K.tint[2]);
        e.power = dk * (0.7 + 0.5 * beat + 2 * s.flash[i]) * (s.scale[i] * K.size / 0.5);
      }
    }
    return L;
  }

  // The closest animal to pos within maxDist: { id, pos, kind, note, dist } (note 0..4 in the trench, low to high,
  // -1 elsewhere), or null. The object is reused.
  nearest(pos, maxDist = 6) {
    if (!this.ready) return null;
    let best = maxDist * maxDist, bs = null, bi = -1;
    for (const s of this.swarms) {
      if (!s.fresh || pos.distanceTo(s.center) > s.radius + maxDist) continue;
      const p = s.pos;
      for (let i = 0; i < s.n; i++) {
        if (s.fade[i] < 0.3) continue;
        const o = i * 3, dx = p[o] - pos.x, dy = p[o + 1] - pos.y, dz = p[o + 2] - pos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < best) { best = d2; bs = s; bi = i; }
      }
    }
    if (!bs) return null;
    const N = this._near;
    N.id = bs.index * 1024 + bi; N.pos.set(bs.pos[bi * 3], bs.pos[bi * 3 + 1], bs.pos[bi * 3 + 2]); N.kind = bs.kind; N.note = bs.note[bi]; N.dist = Math.sqrt(best);
    return N;
  }

  // the one of a kind that stands nearest to a place (what the other window met there: her numbers are not ours), or -1
  like(kind, pos, most) {
    let best = most * most, id = -1;
    for (const s of this.swarms) { if (s.kind !== kind || !s.fresh || pos.distanceTo(s.center) > s.radius + most) continue; for (let i = 0; i < s.n; i++) { const o = i * 3, d = (s.pos[o] - pos.x) ** 2 + (s.pos[o + 1] - pos.y) ** 2 + (s.pos[o + 2] - pos.z) ** 2; if (d < best) { best = d; id = s.index * 1024 + i; } } }
    return id;
  }

  // Make one animal flash and give under a touch. Returns what nearest() would say about it.
  touch(id) {
    const s = this.swarms[id >> 10], i = id & 1023;
    if (!s || i >= s.n) return null;
    s.flash[i] = 1; s.squash[i] = 1;
    const o = i * 3;
    const N = this._near;
    N.id = id; N.pos.set(s.pos[o], s.pos[o + 1], s.pos[o + 2]); N.kind = s.kind; N.note = s.note[i]; N.dist = 0;
    return N;
  }
}
