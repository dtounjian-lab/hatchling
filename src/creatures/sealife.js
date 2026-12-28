// Sea life kit: the four model files (fish, large fish and rays, sharks, mammals) and the one
// swimming material every animal shares. The models are in meters, nose toward +Z, and their
// COLOR_0 is data, not color (tools/notes/sealife.md): R runs from snout (0) to tail tip (1),
// or from body (0) to wing tip (1) on rays; G marks the free edge of a fin; B marks eyes (1)
// and light organs (0.5). The vertex shader bends the body with those, per animal.
import * as THREE from 'three';
import { patchMaterial, U } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { groundHeight, seabedY } from '../world/terrain.js';

export const M = 2.1; // world units per meter of animal

const FILES = ['fish_small', 'fish_large', 'fish_reef', 'sharks', 'mammals'];

// How each animal is built and how it moves.
//   len: the length the shader bends over (m): nose to tail, or half the wingspan of a ray
//   bl: body length used for speeds (m), k: wave number along the body, sweep: tail swing as a share of len,
//   head: how much of that swing the head makes, pw: how far back the swing is concentrated,
//   fin, finHz: fin flutter; f0, f1: tail beats per second = f0 + f1 * speed in body lengths per second;
//   cruise: body lengths per second; turn: how fast it can come about; bend: how far the spine curves into a turn;
//   few: only two or three in sight at a time: on a small machine they all change shape together, one draw for the kind;
//   lod: how many of its lengths away the cheap shape takes over (big ones sooner: they are few, and seen from afar);
//   bank: roll into a turn; flash: mirror flank; caus: sun ripples on its back (0 for the deep and the dark)
const base = { mode: 0, k: 5.2, sweep: 0.08, head: 0.08, pw: 2, fin: 0.03, finHz: 3, tip: 0, f0: 1.2, f1: 1.5, fmax: 9, cruise: 1.6, turn: 3.2, bend: 0.1, bank: 0.06, flash: 0.3, caus: 0.9 };
const small = (mesh, len, o) => ({ ...base, file: 'fish_small', mesh, len, bl: len, ...o });
const large = (mesh, len, o) => ({ ...base, file: 'fish_large', mesh, len, bl: len, cast: true, lod: 12, turn: 1.6, bend: 0.16, bank: 0.1, f0: 0.5, f1: 1.4, ...o });
const ray = (mesh, half, o) => ({ ...base, file: 'fish_large', mesh, len: half, bl: half * 2, mode: 2, cast: true, lod: 15, fin: 0.02, finHz: 1.5, flash: 0, turn: 1.2, bank: 0.35, ...o });
// the bright ones of the reef: stiff bodies, most of the work done by the fins
const bright = (mesh, len, o) => ({ ...base, file: 'fish_reef', mesh, len, bl: len, sweep: 0.05, fin: 0.06, finHz: 2.6, cruise: 0.9, f0: 0.8, f1: 1.3, turn: 2.4, flash: 0.1, vivid: 0.45, few: true, ...o });
const shark = (mesh, len, o) => ({ ...base, file: 'sharks', mesh, len, bl: len, cast: true, k: 4.4, head: 0.17, sweep: 0.11, fin: 0, f0: 0.3, f1: 0.62, fmax: 2.2, cruise: 0.4, turn: 0.9, bend: 0.3, bank: 0.3, flash: 0, ...o });
const mammal = (mesh, len, o) => ({ ...base, file: 'mammals', mesh, len, bl: len, mode: 1, cast: true, k: 3.4, head: 0.05, pw: 2.4, fin: 0.012, finHz: 1.2, f0: 0.4, f1: 0.9, fmax: 3, cruise: 0.6, turn: 1.2, bend: 0.2, bank: 0.25, flash: 0, ...o });

export const SPECIES = {
  sergeant_major: small('fish_sergeant_major', 0.15, { vivid: 0.55, sweep: 0.058, head: 0.04, pw: 2.25, fin: 0.072, finHz: 4.5, cruise: 2.0, bank: 0.14, flash: 0.35 }),
  yellowtail_snapper: small('fish_yellowtail_snapper', 0.4, { vivid: 0.72, sweep: 0.08, head: 0.04, pw: 2.25, fin: 0.04, finHz: 3.2, cruise: 1.55, f0: 1.05, turn: 3.5, bank: 0.16, flash: 0.58 }),
  french_grunt: small('fish_french_grunt', 0.2, { lod: 14, vivid: 0.78, sweep: 0.068, head: 0.04, pw: 2.2, fin: 0.055, finHz: 3.4, cruise: 1.5, bank: 0.14, flash: 0.38 }),
  blue_tang: small('fish_blue_tang', 0.25, { vivid: 0.74, sweep: 0.048, head: 0.03, pw: 2.4, fin: 0.092, finHz: 3.6, cruise: 2.0, bank: 0.14, flash: 0.22 }),
  stoplight_parrotfish: small('fish_stoplight_parrotfish', 0.4, { vivid: 0.45, sweep: 0.042, head: 0.03, pw: 2.4, fin: 0.11, finHz: 2.7, cruise: 1.15, turn: 2.4, bank: 0.12, flash: 0.18 }),
  queen_angelfish: small('fish_queen_angelfish', 0.35, { vivid: 0.52, sweep: 0.05, head: 0.03, pw: 2.35, fin: 0.06, finHz: 2.3, cruise: 0.95, f0: 0.8, turn: 2.4, bank: 0.14, flash: 0.20 }),
  spadefish: small('fish_spadefish', 0.4, { sweep: 0.065, head: 0.035, pw: 2.3, fin: 0.045, finHz: 2.6, cruise: 0.95, f0: 0.8, f1: 1.3, turn: 2.3, bank: 0.16, flash: 0.62 }),
  lookdown: small('fish_lookdown', 0.3, { vivid: 0.28, sweep: 0.055, head: 0.03, pw: 2.4, fin: 0.045, finHz: 3.0, cruise: 1.55, f0: 1.4, turn: 3.6, flash: 1.15, bank: 0.24 }),
  pinfish: small('fish_pinfish', 0.18, { vivid: 0.35, sweep: 0.072, head: 0.04, pw: 2.2, fin: 0.045, finHz: 3.6, cruise: 1.8, f0: 1.55, bank: 0.15, flash: 0.55 }),
  sardine: small('fish_scaled_sardine', 0.12, { vivid: 0.65, sweep: 0.055, k: 6.0, head: 0.04, pw: 2.3, cruise: 3.6, f0: 2.2, f1: 1.1, fmax: 8.5, turn: 5.2, flash: 1.1, bank: 0.22 }),
  lanternfish: small('fish_lanternfish', 0.08, { sweep: 0.07, head: 0.04, pw: 2.2, cruise: 2.2, f0: 2, f1: 1.2, flash: 0.18, caus: 0, glow: [0.45, 1.6, 2.1] }),

  hogfish: bright('fish_hogfish', 0.5, { sweep: 0.058, head: 0.035, pw: 2.3, fin: 0.065, cruise: 0.85, bank: 0.13, flash: 0.18, vivid: 0.52 }),
  blue_angelfish: bright('fish_blue_angelfish', 0.4, { head: 0.03, pw: 2.35, fin: 0.065, finHz: 2.2, cruise: 0.85, bank: 0.14, flash: 0.20, vivid: 0.50 }),
  rock_beauty: bright('fish_rock_beauty', 0.25, { head: 0.03, pw: 2.35, fin: 0.065, finHz: 2.8, cruise: 1.3, bank: 0.14, flash: 0.16, vivid: 0.50 }),
  queen_triggerfish: bright('fish_queen_triggerfish', 0.45, { sweep: 0.028, head: 0.02, pw: 2.6, fin: 0.12, finHz: 1.8, cruise: 0.8, bank: 0.12, flash: 0.16, vivid: 0.42 }),
  porkfish: bright('fish_porkfish', 0.28, { few: false, sweep: 0.068, head: 0.04, pw: 2.25, fin: 0.055, cruise: 1.35, bank: 0.14, flash: 0.35, vivid: 0.55 }),
  spotfin_butterflyfish: bright('fish_spotfin_butterflyfish', 0.18, { head: 0.03, pw: 2.35, fin: 0.065, finHz: 3.4, cruise: 1.6, bank: 0.14, flash: 0.22, vivid: 0.48 }),
  scrawled_cowfish: bright('fish_scrawled_cowfish', 0.4, { sweep: 0.03, head: 0, pw: 5, fin: 0.12, finHz: 3.6, cruise: 0.55, vivid: 0.40, turn: 3.4, bank: 0.08, flash: 0.14 }),
  spotted_eagle_ray: ray('ray_spotted_eagle', 0.95, { file: 'fish_reef', sweep: 0.46, k: 0.6, tip: 1.25, cruise: 0.7, f0: 0.3, f1: 0.55, turn: 0.8 }),

  barracuda: large('fish_barracuda', 1.2, { sweep: 0.052, k: 5.6, head: 0.025, pw: 2.6, fin: 0.028, finHz: 2.2, cruise: 0.6, turn: 2.4, bend: 0.20, bank: 0.14, flash: 0.78 }),
  tarpon: large('fish_tarpon', 1.8, { lod: 7, sweep: 0.10, k: 4.7, head: 0.04, pw: 2.25, fin: 0.032, finHz: 1.8, cruise: 0.65, f0: 0.48, turn: 1.25, bend: 0.18, bank: 0.18, flash: 1.1 }),
  snook: large('fish_snook', 0.9, { sweep: 0.082, k: 5.4, head: 0.035, pw: 2.35, fin: 0.038, finHz: 2.4, cruise: 0.95, f0: 0.72, f1: 1.35, turn: 2.6, bend: 0.22, bank: 0.18, flash: 0.82 }),
  goliath_grouper: large('fish_goliath_grouper', 2.0, { sweep: 0.058, k: 4, head: 0.04, pw: 2.1, fin: 0.042, finHz: 1.15, cruise: 0.14, f0: 0.26, turn: 0.6, flash: 0.06, gape: 0.075 }),
  mahi: large('fish_mahi', 1.2, { sweep: 0.068, k: 4.4, head: 0.035, pw: 2.2, fin: 0.032, finHz: 2.8, cruise: 1.75, f0: 1.0, f1: 1.2, turn: 2.5, bank: 0.18, flash: 0.68, vivid: 0.35 }),
  green_moray: large('eel_green_moray', 1.6, { sweep: 0.05, k: 9.5, head: 0.3, pw: 1, cruise: 0.3, f0: 0.35, flash: 0, jaw: 0.02, cast: false }),
  southern_stingray: ray('ray_southern_stingray', 0.6, { sweep: 0.075, k: 7.0, cruise: 1.2, f0: 0.9, f1: 0.8 }),
  cownose: ray('ray_cownose', 0.45, { sweep: 0.5, k: 0.8, tip: 1.2, cruise: 1.4, f0: 0.55, f1: 0.5 }),
  manta: ray('ray_manta', 2.0, { sweep: 0.42, k: 0.25, tip: 1.3, cruise: 0.28, f0: 0.16, f1: 0.5, turn: 0.4 }),

  blacktip: shark('shark_blacktip', 1.6, { sweep: 0.085, f0: 0.4, f1: 0.75 }),
  bull: shark('shark_bull', 2.6, { sweep: 0.105 }),
  tiger: shark('shark_tiger', 3.6, { sweep: 0.125 }),
  nurse: shark('shark_nurse', 2.4, { sweep: 0.12, k: 6 }),
  sixgill: shark('shark_sixgill', 3.5, { sweep: 0.12, caus: 0, eye: [0.03, 0.3, 0.12] }),
  whale_shark: shark('shark_whale', 9.0, { sweep: 0.1, head: 0.08, cruise: 0.1, f0: 0.12, f1: 0.9, turn: 0.25 }),

  dolphin: mammal('dolphin_bottlenose', 2.6, { sweep: 0.085, k: 3.6, pw: 2.6, f0: 0.5, f1: 1.0, cruise: 1.3, turn: 2.2 }),
  manatee: mammal('manatee', 3.0, { sweep: 0.075, k: 3.0, pw: 2.2, f0: 0.18, f1: 1.2, cruise: 0.12, turn: 0.5 }),
  rices_whale: mammal('whale_rices', 12, { sweep: 0.05, k: 3.2, f0: 0.08, f1: 0.9, cruise: 0.1, turn: 0.12 }),
};
for (const [id, sp] of Object.entries(SPECIES)) sp.id = id;

// Short names, mesh names and a few everyday names all find the same animal.
const ALIAS = { glass_minnows: 'sardine', minnows: 'sardine', scaled_sardine: 'sardine', grunt: 'french_grunt', grunts: 'french_grunt', snapper: 'yellowtail_snapper', tang: 'blue_tang', parrotfish: 'stoplight_parrotfish', angelfish: 'queen_angelfish', grouper: 'goliath_grouper', moray: 'green_moray', stingray: 'southern_stingray', nurse_shark: 'nurse' };
export function speciesOf(kind) {
  if (SPECIES[kind]) return SPECIES[kind];
  if (ALIAS[kind]) return SPECIES[ALIAS[kind]];
  const k = String(kind).replace(/^(fish|ray|eel|shark)_/, '');
  if (SPECIES[k]) return SPECIES[k];
  if (ALIAS[k]) return SPECIES[ALIAS[k]];
  for (const sp of Object.values(SPECIES)) if (sp.mesh === kind) return sp;
  return null;
}

let kitP = null;
// The kit: { geo: { meshName: BufferGeometry }, mat: { file: the GLB's own material }, low }
export function loadSeaKit(tier) {
  if (!kitP) {
    kitP = (async () => {
      const kit = { geo: {}, mat: {}, low: !!tier && tier.id === 'low', plain: !!tier && tier.id !== 'high' };
      await Promise.all(FILES.map(async (f) => {
        const ms = await Assets.meshes(f);
        for (const [name, m] of Object.entries(ms)) {
          kit.geo[name] = m.geometry;
          kit.mat[f] = m.material;
        }
        const mm = kit.mat[f];
        if (mm && mm.map) mm.map.anisotropy = 4;
      }));
      return kit;
    })();
  }
  return kitP;
}

// A fresh geometry that shares the model's buffers. COLOR_0 goes in as `aData`, so no material ever tints with it.
export function swimGeometry(kit, sp, far = false) {
  const src = kit.geo[far ? sp.mesh + '_far' : sp.mesh];
  const g = new THREE.BufferGeometry();
  g.setIndex(src.index);
  for (const [name, attr] of Object.entries(src.attributes)) g.setAttribute(name === 'color' ? 'aData' : name, attr);
  if (!src.boundingSphere) src.computeBoundingSphere();
  // (the swing of the tail and the wings reaches past the resting shape)
  g.boundingSphere = new THREE.Sphere(src.boundingSphere.center.clone(), src.boundingSphere.radius * 1.3);
  return g;
}

// ---------------------------------------------------------------- the swimming shader
// aSwim: tail-beat phase, stroke strength, turn bend, back arch (rays: wings held up)
// aLook: a random number per animal, how much sun reaches it, light-organ glow, spare
const VERT_POSE = /* glsl */ `
attribute vec4 aData;
#ifdef SWIM_INST
  attribute vec4 aSwim; attribute vec4 aLook;
#else
  uniform vec4 uSwim; uniform vec4 uLook;
  #define aSwim uSwim
  #define aLook uLook
#endif
uniform vec4 uBody;  // length (m), wave number, tail swing, fin flutter
uniform vec4 uBody2; // fin flutter rate, head share, envelope power, wing tip lag (rays) or jaw gape
// Where this vertex goes when the animal swims (in meters), and the normal that goes with it.
void swimPose(vec3 p, inout vec3 n, out vec3 off) {
  float L = uBody.x, r = aData.r;
  off = vec3(0.0);
  #ifdef SWIM_FISH
    float fCalm = mix(1.22, 0.58, clamp(aSwim.y, 0.0, 1.3));
    float flutPh = uTime * uBody2.x - r * 10.5 - aData.g * 2.4 + aLook.x * 6.283;
    float flut = aData.g * uBody.w * fCalm * sin(flutPh);
    float dflut = aData.g * uBody.w * fCalm * cos(flutPh) * 2.4;
  #else
    float flut = aData.g * uBody.w * sin(uTime * uBody2.x + p.z / L * 9.0 + aLook.x * 6.283);
  #endif
  #if SWIM_MODE == 2
    // a ray: the wings rise and fall from the body out, the tips a little late; a stingray ripples its rim front to back
    float w = r * r;
    float ph = aSwim.x + p.z * uBody.y - uBody2.w * r;
    float a = uBody.z * aSwim.y;
    float s = sin(ph), c = cos(ph);
    float lift = s * a + aSwim.w;
    off.y = (lift * w + flut) * L;
    // (a wing swinging up also draws in toward the body)
    off.x = -p.x * 0.5 * lift * lift * w;
    float sx = sign(p.x) * (-c * uBody2.w * a * w + lift * 2.0 * r);
    float sz = c * uBody.y * a * w * L;
    n = normalize(vec3(n.x - sx * n.y, n.y, n.z - sz * n.y));
  #else
    float head = uBody2.y, pw = uBody2.z;
    #ifdef SWIM_FISH
      // stiffer skull & gill operculum with subtle yaw recoil, progressive carangiform whip into caudal peduncle & fin
      float trunk = smoothstep(0.16, 0.34, r);
      float env = head * (1.0 - 0.65 * trunk) + (1.0 - head) * trunk * pow(r, pw);
      float denv = (1.0 - head) * trunk * pw * pow(max(r, 1e-3), pw - 1.0);
      float kEff = uBody.y * (0.82 + 0.36 * r);
      float ph = aSwim.x - kEff * r;
      float a = uBody.z * aSwim.y;
      float s = sin(ph), c = cos(ph);
      float wave = s * env * a;
      float dwave = a * (c * kEff * env - s * denv);
    #else
      float env = head + (1.0 - head) * pow(r, pw);
      float denv = (1.0 - head) * pw * pow(max(r, 1e-3), pw - 1.0);
      float ph = aSwim.x - uBody.y * r;
      float a = uBody.z * aSwim.y;
      float s = sin(ph), c = cos(ph);
      float wave = s * env * a;
      float dwave = a * (c * uBody.y * env - s * denv);
    #endif
    // the spine curves into a turn: head and tail both lean to the inside
    float q = r - 0.32;
    float turn = aSwim.z * q * q, dturn = -2.0 * aSwim.z * q;
    // an arched back (a shark about to charge), or the curve of a dive
    float qa = r - 0.45;
    float arch = -aSwim.w * (qa * qa - 0.07), darch = 2.0 * aSwim.w * qa;
    #if SWIM_MODE == 0
      off.x = (wave + turn + flut) * L; off.y = arch * L;
      #ifdef SWIM_FISH
        n = normalize(vec3(n.x + dflut * 0.35, n.y, n.z - (dwave + dturn) * n.x - darch * n.y));
      #else
        n = normalize(vec3(n.x, n.y, n.z - (dwave + dturn) * n.x - darch * n.y));
      #endif
    #else
      off.y = (wave + arch) * L; off.x = (turn + flut) * L;
      n = normalize(vec3(n.x, n.y, n.z - (dwave + darch) * n.y - dturn * n.x));
    #endif
    #ifdef SWIM_GAPE
      // a mouth that opens as wide as it is told (the light organ's channel, which such a fish has no use for)
      float gp = smoothstep(0.115, 0.02, r) * smoothstep(0.012, -0.03, p.y / L + 0.012);
      off.y -= gp * uBody2.w * L * aLook.z; off.z -= gp * uBody2.w * L * aLook.z * 0.3;
    #endif
    #ifdef SWIM_JAW
      // the lower jaw works slowly, the way a moray pumps water over its gills
      float jaw = smoothstep(0.1, 0.0, r) * smoothstep(0.004, -0.02, p.y);
      off.y -= jaw * uBody2.w * L * (0.5 + 0.5 * sin(uTime * 1.9 + aLook.x * 6.283));
    #endif
  #endif
}
`;

const VERT_HEAD = /* glsl */ `
${VERT_POSE}
flat varying float vMark; varying vec4 vLook;
#ifdef SWIM_FISH
  varying vec2 vFish;
#endif
vec3 swimOff;
`;

const FRAG_HEAD = /* glsl */ `
flat varying float vMark; varying vec4 vLook;
#ifdef SWIM_FISH
  varying vec2 vFish;
  uniform vec4 uBody;
#endif
uniform vec4 uShine; // mirror flash, sun ripples, flash tightness, how vivid
uniform vec3 uGlow; uniform vec3 uEye; uniform float uEyes;
`;

const FRAG_NORMAL = /* glsl */ `
  // eyes are wet: a clear, glossy dome
  if (vMark > 0.75) { roughnessFactor = 0.08; metalnessFactor = 0.0; }
  #if defined(SWIM_FISH) && !defined(SWIM_FISH_LOW)
    if (vMark < 0.25) {
      float finM = clamp(max(vFish.y * 1.2, smoothstep(0.84, 0.95, vFish.x)), 0.0, 1.0);
      float scMask = (1.0 - finM) * smoothstep(0.20, 0.28, vFish.x);
      float su = -vObj.z / max(uBody.x * 0.018, 1e-3);
      float sv = vObj.y / max(uBody.x * 0.014, 1e-3);
      float fw = max(fwidth(su), fwidth(sv));
      float nyq = 1.0 - smoothstep(0.13, 0.34, fw);
      float scFade = scMask * nyq * smoothstep(10.0 * uBody.x + 2.4, 2.2 * uBody.x + 0.5, length(cameraPosition - vWPos));
      if (scFade > 0.01) {
        // Nyquist-clamped imbricated diamond scale micro-facets for wet close-up glint with zero Moire dot aliasing
        float s1 = sin((su + sv * 0.65) * 6.2831853), s2 = sin((su - sv * 0.65) * 6.2831853);
        vec3 upRef = abs(normal.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        vec3 tA = normalize(cross(normal, upRef)), tB = cross(normal, tA);
        float gStr = (0.032 + 0.042 * metalnessFactor) * scFade;
        normal = normalize(normal + (tA * (s1 + s2) + tB * (s1 - s2) * 0.7) * gStr);
      }
    }
  #endif
`;

const FRAG_EMISSIVE = /* glsl */ `
  {
    vec3 nS = normalize(vWNrm);
    if (!gl_FrontFacing) nS = -nS;
    float sun = vLook.y;
    float depthS = max(0.0, -vWPos.y);
    #ifndef SWIM_FISH // (first on purpose: the old whale and the white one hang their own glow on the first of these lines)
      vec3 downS = uSunColor * exp(-vec3(0.09, 0.035, 0.03) * depthS) * csT * sun;
      // the water's light round the edges (a fin has two sides: seen from its back it is no edge)
      totalEmissiveRadiance += uRimColor * pow(1.0 - abs(dot(nS, normalize(cameraPosition - vWPos))), 4.0) * 0.22;
      if (uShine.y > 0.0) totalEmissiveRadiance += diffuseColor.rgb * uSunColor * causticsAt(vWPos, nS) * uShine.y * sun * csT;
      if (uShine.x > 0.0) {
        // a silver flank is a mirror: when the fish rolls, it throws the light from above at the eye
        vec3 Vs = normalize(cameraPosition - vWPos);
        vec3 Ls = normalize(vec3(uSunDir.x * 0.5, 1.0, uSunDir.z * 0.5));
        float fl = pow(max(dot(nS, normalize(Vs + Ls)), 0.0), uShine.z);
        totalEmissiveRadiance += downS * fl * uShine.x * (0.25 + 0.75 * metalnessFactor) * smoothstep(-0.05, 0.15, uSunDir.y) * mix(0.3, 1.0, uDay) * mix(0.18, 1.0, smoothstep(2.0, 12.0, distance(vWPos, cameraPosition)));
      }
      // (a reef fish carries its color through the haze: a little of the light it stands in comes back out of it)
      if (uShine.w > 0.0) totalEmissiveRadiance += diffuseColor.rgb * downS * uShine.w * 0.55 * mix(0.25, 1.0, uDay) * (0.14 + 0.86 * smoothstep(5.0, 26.0, distance(vWPos, cameraPosition))); // (by night they are pale shapes, not lamps)
      // the school turns, and for a moment every flank the turn passes stands square to the sun: silver goes white, color goes bright
      if (vLook.w > 0.0) totalEmissiveRadiance += (diffuseColor.rgb * 2.2 + vec3(0.5) * metalnessFactor * uShine.x) * mix(0.16, 1.0, smoothstep(3.0, 22.0, distance(vWPos, cameraPosition))) * downS * vLook.w * mix(0.25, 1.0, uDay) * (0.35 + 0.65 * abs(nS.y * 0.4 + 0.6)) * smoothstep(-0.05, 0.15, uSunDir.y);
      // light organs along the belly, and the eye shine of a deep-water shark
      if (vMark > 0.25 && vMark < 0.75) totalEmissiveRadiance += uGlow * vLook.z;
      if (vMark > 0.75) totalEmissiveRadiance += uEye;
    #else
      vec3 Vs = normalize(cameraPosition - vWPos);
      float camD = distance(vWPos, cameraPosition);
      float sunUp = smoothstep(-0.04, 0.14, uSunDir.y);
      float moonAmt = (1.0 - uDay) * (0.35 + 0.65 * uMoonK);
      vec3 skyCol = mix(vec3(0.24, 0.38, 0.58) * (0.45 + 0.85 * uMoonK), uSunColor, max(uDay, sunUp * 0.85));
      vec3 downS = skyCol * exp(-vec3(0.085, 0.034, 0.028) * depthS) * csT * sun;
      float fres = pow(1.0 - abs(dot(nS, Vs)), 3.6);
      // wet mucus grazing water-sheen along body and clear edge highlight
      totalEmissiveRadiance += (uRimColor * 0.25 + downS * 0.12 * (0.3 + 0.7 * metalnessFactor)) * fres;
      if (uShine.y > 0.0) totalEmissiveRadiance += diffuseColor.rgb * uSunColor * causticsAt(vWPos, nS) * uShine.y * sun * csT;
      // clear backlit & water-scattered fin membranes: sunlight, sunset or moonlight glowing delicately between fin rays
      float finMem = clamp(max(vFish.y * 1.18, smoothstep(0.84, 0.96, vFish.x) * 0.84), 0.0, 1.0);
      if (finMem > 0.02 && vMark < 0.25) {
        vec3 Lf = normalize(mix(vec3(0.12, 0.94, 0.22), uSunDir, sunUp));
        float thru = pow(max(dot(Vs, -Lf), 0.0), 2.1) * 0.82 + max(-dot(nS, Lf), 0.0) * 0.46 + max(Lf.y, 0.0) * 0.26;
        vec3 memGlow = mix(uRimColor * 0.26 + downS * 0.42, diffuseColor.rgb * downS * 0.95, 0.68);
        totalEmissiveRadiance += memGlow * finMem * thru * 0.74 * mix(0.32 + 0.36 * moonAmt, 1.0, max(uDay, sunUp));
      }
      vec3 Lw = normalize(mix(vec3(0.08, 1.0, 0.16), vec3(uSunDir.x * 0.58, max(0.45, uSunDir.y * 0.65 + 0.62), uSunDir.z * 0.58), sunUp));
      vec3 Hw = normalize(Vs + Lw);
      float nh = max(dot(nS, Hw), 0.0);
      float luma = dot(diffuseColor.rgb, vec3(0.30, 0.59, 0.11));
      float markKeep = smoothstep(0.05, 0.38, luma);
      if (uShine.x > 0.0 && vMark < 0.75) {
        // wet guanine silver flank mirror: catches downwelling Snell's-window sun, warm sunset, or cool silver moonlight as fish roll
        float flBroad = pow(nh, 6.0) * 0.26;
        float flSharp = pow(nh, 18.0) * 1.38;
        float lightGate = max(mix(0.26, 1.0, uDay) * sunUp, 0.24 * moonAmt);
        float distBalance = mix(0.58, 1.0, smoothstep(1.2, 10.0, camD));
        totalEmissiveRadiance += downS * (flBroad + flSharp) * uShine.x * (0.24 + 0.76 * metalnessFactor) * (0.25 + 0.75 * markKeep) * lightGate * distBalance;
      }
      if (uShine.w > 0.0) totalEmissiveRadiance += diffuseColor.rgb * downS * uShine.w * 0.54 * mix(0.22, 1.0, max(uDay, sunUp * 0.7)) * (0.18 + 0.82 * smoothstep(4.0, 24.0, camD));
      if (vLook.w > 0.0 && vMark < 0.75) {
        // turn-wave or C-start evasion flash: directional curved mercury band across rolled silver flank while keeping dark lines/bars crisp
        float waveGate = max(mix(0.32, 1.0, uDay) * max(sunUp, 0.35), 0.28 * moonAmt);
        float specBand = 0.14 + 1.55 * pow(nh, 3.2) + 0.42 * clamp(nS.y * 0.5 + 0.5, 0.0, 1.0) * fres;
        vec3 flashTint = diffuseColor.rgb * 1.45 + vec3(0.68, 0.74, 0.80) * metalnessFactor * uShine.x * markKeep;
        totalEmissiveRadiance += flashTint * specBand * 0.5 * mix(0.45, 1.0, smoothstep(1.4, 16.0, camD)) * downS * vLook.w * waveGate * (1.0 - 0.55 * finMem);
      }
      if (vMark > 0.25 && vMark < 0.75) totalEmissiveRadiance += uGlow * vLook.z;
      if (vMark > 0.75) totalEmissiveRadiance += uEye;
    #endif
  }
`;

function bodyUniforms(sp) {
  return {
    uBody: { value: new THREE.Vector4(sp.len, sp.k, sp.sweep, sp.fin) },
    uBody2: { value: new THREE.Vector4(sp.finHz * 6.2832, sp.head, sp.pw, sp.mode === 2 ? sp.tip : sp.jaw || sp.gape || 0) },
  };
}

// The lit material for one species. Instanced animals carry aSwim and aLook per instance;
// a lone animal (a shark, the whale) has them as uniforms in material.userData.uniforms.
export function swimMaterial(kit, sp, { instanced = true } = {}) {
  const isFish = sp.mesh.startsWith('fish_') && sp.mode === 0;
  const src = kit.mat[sp.file];
  const mat = new THREE.MeshStandardMaterial({
    map: src.map, roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, aoMap: kit.low ? null : src.aoMap,
    normalMap: kit.low ? null : src.normalMap, roughness: 1, metalness: 1, side: THREE.DoubleSide,
  });
  if (src.normalScale) mat.normalScale.copy(src.normalScale);
  mat.vertexColors = false;
  const uniforms = {
    ...bodyUniforms(sp),
    uShine: { value: new THREE.Vector4(sp.flash, sp.caus, 9, sp.vivid || 0) },
    uGlow: { value: new THREE.Color(...(sp.glow || [0, 0, 0])) },
    uEye: { value: new THREE.Color(...(sp.eye || [0, 0, 0])) }, uEyes: U.uEyes,
  };
  if (!instanced) { uniforms.uSwim = { value: new THREE.Vector4(0, 1, 0, 0) }; uniforms.uLook = { value: new THREE.Vector4(0.5, 1, 1, 0) }; }
  const defines = { SWIM_MODE: sp.mode };
  if (instanced) defines.SWIM_INST = '';
  if (sp.jaw) defines.SWIM_JAW = '';
  if (sp.gape) defines.SWIM_GAPE = '';
  if (isFish) {
    defines.SWIM_FISH = '';
    if (kit.low) defines.SWIM_FISH_LOW = '';
  }
  // (keys that start with "fish" stay out of the sun shadow map: see sunshadow.js)
  const mist = instanced && sp.len < 3; // (a whale at the lens stays a whale)
  const mistD0 = isFish ? '0.24' : '0.8', mistD1 = isFish ? '0.72' : '2.6';
  const key = `${sp.cast ? 'sea' : 'fish'}_swim${sp.mode}${instanced ? 'i' : 'u'}${mist ? 'm' : ''}${sp.jaw ? 'j' : ''}${sp.gape ? 'g' : ''}${isFish ? 'f' : ''}${kit.low ? 'l' : ''}`;
  patchMaterial(mat, {
    key, caustics: 0, uniforms, defines,
    vertexHead: VERT_HEAD,
    vertexNormal: `swimPose(position, objectNormal, swimOff); vMark = aData.b; vLook = aLook;${isFish ? ' vFish = aData.rg;' : ''}`,
    vertexTransform: 'transformed += swimOff;',
    fragHead: FRAG_HEAD,
    // (each animal a shade of its own; and inside a wreck, as dark as the room it is in)
    // (vivid: the water takes the red and the yellow out of everything, and a reef fish seen through ten meters of it should still sing)
    fragDiffuse: `float nearL = distance(vWPos, cameraPosition);
      // (whatever swims at the lens itself comes apart like mist: a silver side a hand's breadth away was one white screen)
      // (and in her own eyes a ray that glides by two meters off stays a ray)
      ${mist ? `{ float mL = nearL${isFish ? '' : ' * (1.0 + 2.2 * uEyes)'}; if (mL < ${mistD1} && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > smoothstep(${mistD0}, ${mistD1}, mL)) discard; }` : ''}
      diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 1.0 + uShine.w * (0.35 + 0.65 * smoothstep(5.0, 26.0, distance(vWPos, cameraPosition)))), 0.0);
      ${isFish ? 'if (vMark < 0.25) { float fMemD = clamp(max(vFish.y * 1.15, smoothstep(0.85, 0.96, vFish.x) * 0.75), 0.0, 1.0); diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, uRimColor * 0.65 + diffuseColor.rgb * 0.55, 0.34), fMemD); }' : ''}
      // (a pale fish right at the lens, with no water in between, would burn out)
      diffuseColor.rgb *= (0.86 + 0.28 * vLook.x) * (0.2 + 0.8 * vLook.y) * mix(0.6, 1.0, smoothstep(1.0, 9.0, nearL));
      // (a mirror by night has only the night to show: they shone like lamps)
      diffuseColor.rgb *= mix(1.0 - ${isFish ? '0.55' : '0.62'} * min(1.0, uShine.x), 1.0, uDay);`,
    ...(isFish ? {
      fragRoughness: 'float finMemR = clamp(max(vFish.y * 1.15, smoothstep(0.84, 0.96, vFish.x) * 0.8), 0.0, 1.0); roughnessFactor = mix(roughnessFactor * 0.84, 0.16, finMemR * 0.72);',
    } : {}),
    fragNormal: FRAG_NORMAL,
    fragEmissive: FRAG_EMISSIVE,
  });
  if (sp.cast && !kit.low) {
    // the shadow has to swim too, or the tail would sweep out of its own shade
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    dm.defines = { ...defines };
    dm.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = U.uTime;
      for (const k of ['uBody', 'uBody2', 'uSwim', 'uLook']) if (uniforms[k]) sh.uniforms[k] = uniforms[k];
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime;\n${VERT_POSE}`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 sn = vec3(0.0, 1.0, 0.0); vec3 so; swimPose(position, sn, so); transformed += so; }');
    };
    dm.customProgramCacheKey = () => 'depth_' + key;
    mat.userData.depth = dm;
  }
  return mat;
}

// One draw call for every animal of a species: an InstancedMesh that grows when asked.
// A schooling fish has two shapes with one skin: the fine one for the few near the lens and a cheap one (`far`) for the
// rest of the school. begin(camera) says where the lens is; writeSwimmer() sorts each fish into the right one.
const NEAR_LENGTHS = 26; // body lengths from the lens at which a fish changes shape (about 35 pixels long there)
export class SwimBatch {
  constructor(scene, kit, sp, cap = 32, far = null) {
    this.scene = scene; this.kit = kit; this.sp = sp; this.isFar = !!far;
    this.mat = far || swimMaterial(kit, sp, { instanced: true });
    this.n = 0; this.cap = 0; this.mesh = null; this.far = null; this.eye = null; this.near = 0; this.whole = false; this.allFar = false; this.closest = 0;
    if (!far && kit.geo[sp.mesh + '_far']) this.far = new SwimBatch(scene, kit, sp, cap, this.mat);
    this.grow(cap);
  }
  grow(cap) {
    if (this.far) this.far.grow(cap);
    if (cap <= this.cap) return;
    cap = Math.ceil(cap * 1.25);
    const geo = swimGeometry(this.kit, this.sp, this.isFar);
    const swim = new Float32Array(cap * 4), look = new Float32Array(cap * 4);
    geo.setAttribute('aSwim', new THREE.InstancedBufferAttribute(swim, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 4).setUsage(THREE.DynamicDrawUsage));
    const mesh = new THREE.InstancedMesh(geo, this.mat, cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; // schools are culled one by one before they are written
    mesh.count = 0;
    if (this.mat.userData.depth) mesh.customDepthMaterial = this.mat.userData.depth;
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.dispose(); }
    this.scene.add(mesh);
    this.mesh = mesh; this.swim = swim; this.look = look; this.im = mesh.instanceMatrix.array; this.cap = cap;
  }
  begin(eye = null) {
    this.n = 0; this.eye = eye;
    if (this.far) { this.far.n = 0; this.near = this.sp.len * (this.sp.lod || NEAR_LENGTHS) * (this.kit.low ? 0.5 : 1); this.whole = this.kit.plain && !!this.sp.few; this.allFar = this.closest > 1; this.closest = 1e9; }
  }
  // send what was written this frame
  end() {
    if (this.far) this.far.end();
    const m = this.mesh, n = this.n;
    m.count = n;
    m.visible = n > 0;
    if (!n) return;
    const a = m.instanceMatrix, s = m.geometry.attributes.aSwim, l = m.geometry.attributes.aLook;
    a.clearUpdateRanges(); a.addUpdateRange(0, n * 16); a.needsUpdate = true;
    s.clearUpdateRanges(); s.addUpdateRange(0, n * 4); s.needsUpdate = true;
    l.clearUpdateRanges(); l.addUpdateRange(0, n * 4); l.needsUpdate = true;
  }
  dispose() { if (this.far) this.far.dispose(); this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.dispose(); this.mat.dispose(); }
}

// Write one animal into a batch: position, heading (unit vector), roll about the heading, scale in world units.
// up (optional) lays it on a slope instead of keeping its back to the sky.
export function writeSwimmer(b, px, py, pz, fx, fy, fz, roll, sc, phase, amp, bend, arch, seed, sun, glow, ux = 0, uy = 1, uz = 0, flash = 0) {
  if (b.far && b.eye) { const r = b.near * sc, ex = px - b.eye.x, ey = py - b.eye.y, ez = pz - b.eye.z; const q = (ex * ex + ey * ey + ez * ez) / (r * r); if (b.whole) { if (q < b.closest) b.closest = q; if (b.allFar) b = b.far; } else if (q > 1) b = b.far; }
  if (b.n >= b.cap) return;
  // left = up x forward, back = forward x left
  let lx = uy * fz - uz * fy, ly = uz * fx - ux * fz, lz = ux * fy - uy * fx;
  let ll = Math.sqrt(lx * lx + ly * ly + lz * lz);
  if (ll < 1e-5) { lx = 1; ly = 0; lz = 0; ll = 1; }
  lx /= ll; ly /= ll; lz /= ll;
  let bx = fy * lz - fz * ly, by = fz * lx - fx * lz, bz = fx * ly - fy * lx;
  if (roll !== 0) {
    const c = Math.cos(roll), s = Math.sin(roll);
    const nlx = lx * c + bx * s, nly = ly * c + by * s, nlz = lz * c + bz * s;
    bx = bx * c - lx * s; by = by * c - ly * s; bz = bz * c - lz * s;
    lx = nlx; ly = nly; lz = nlz;
  }
  const im = b.im, o = b.n * 16, q = b.n * 4;
  im[o] = lx * sc; im[o + 1] = ly * sc; im[o + 2] = lz * sc; im[o + 3] = 0;
  im[o + 4] = bx * sc; im[o + 5] = by * sc; im[o + 6] = bz * sc; im[o + 7] = 0;
  im[o + 8] = fx * sc; im[o + 9] = fy * sc; im[o + 10] = fz * sc; im[o + 11] = 0;
  im[o + 12] = px; im[o + 13] = py; im[o + 14] = pz; im[o + 15] = 1;
  const sw = b.swim, lk = b.look;
  sw[q] = phase; sw[q + 1] = amp; sw[q + 2] = bend; sw[q + 3] = arch;
  lk[q] = seed; lk[q + 1] = sun; lk[q + 2] = glow; lk[q + 3] = flash;
  b.n++;
}

// A single animal with its own material (a shark, the whale): set mesh.position / rotation as usual,
// and its stroke through `swim` (phase, strength, turn bend, arch) and `look` (random, sun, glow).
export function swimSolo(kit, kind) {
  const sp = speciesOf(kind);
  const mat = swimMaterial(kit, sp, { instanced: false });
  const mesh = new THREE.Mesh(swimGeometry(kit, sp), mat);
  if (mat.userData.depth) mesh.customDepthMaterial = mat.userData.depth;
  return { mesh, sp, mat, swim: mat.userData.uniforms.uSwim.value, look: mat.userData.uniforms.uLook.value };
}

// Tail beats per second for a speed in world units per second.
export function beatHz(sp, speed, scale = 1) {
  return Math.min(sp.fmax, sp.f0 + sp.f1 * speed / (sp.bl * M * scale));
}

export { seabedY }; // (terrain.js: the seabed as it is drawn)

// Capture spots (bench.js): put the turtle where she can see an animal, or bring the animal past her.
// what: 'school' | 'baitball' | 'grunts' | 'moray' | 'barracuda' | 'stingray' | 'nurse' | 'rays' | 'lanternfish'
//       | 'manatee' | 'tiger' | 'dolphins' | 'whale'
export function stageSpot(game, what) {
  const G = game, P = G.player, F = G.fish;
  const V = P.pos.constructor;
  // (the chapter's drifting ghost net would wrap itself around every picture)
  if (G.chapter && G.chapter.ghost) { G.chapter.ghost.state = 'done'; P.entangled = null; if (G.ghostNet) G.ghostNet.mesh.visible = false; }
  let pitch = P.aimPitch;
  // stand `dist` from a point, on the bearing she already has to it (plus `turn`), and look a little past it,
  // so the animal shows beside her and not behind her shell
  const face = (t, dist, up = 0.3, turn = 0, aside = 0.2) => {
    const a = Math.atan2(P.pos.x - t.x, P.pos.z - t.z) + turn;
    const p = new V(t.x + Math.sin(a) * dist, Math.min(-0.6, t.y + up), t.z + Math.cos(a) * dist);
    p.y = Math.max(p.y, groundHeight(p.x, p.z) + 0.5 + P.size * 0.4);
    P.placeAt(p, Math.atan2(t.x - p.x, t.z - p.z) - aside, 'swim');
    pitch = P.aimPitch = P.pitch = Math.atan2(t.y - p.y, Math.hypot(t.x - p.x, t.z - p.z));
    G.rig.snap(P);
  };
  const group = (kind, dist, up, turn = 0, aside) => {
    const s = F && F.nearest ? F.nearest(kind, P.pos) : null;
    if (!s) return;
    face(s.anchor, dist + 7, up); // wake it without crowding it
    G.step(3);
    face(s.centroid, dist, up, turn, aside);
  };
  const f = P.forward(new V()); f.y = 0; f.normalize();
  const side = new V(f.z, 0, -f.x);
  if (what === 'school') group('yellowtail_snapper', 5.5, -0.4);
  else if (what === 'baitball') group('sardine', 4.2, 0.2, 0, 0.3);
  else if (what === 'grunts') group('french_grunt', 4.2, 0.6, 0.5);
  else if (what === 'moray') group('green_moray', 3.0, 0.5, 0, 0.3);
  else if (what === 'barracuda') group('barracuda', 4.6, -0.2, 0, 0.3);
  else if (what === 'stingray') group('southern_stingray', 4.6, 1.6, 0, 0.3);
  else if (what === 'nurse') group('nurse', 6.5, 1.6);
  else if (what === 'rays') group('cownose', 10, -2.5);
  else if (what === 'lanternfish') group('lanternfish', 2.6, -0.2, 0, 0.3);
  else if (what === 'manatee') {
    const list = G.dolphins && G.dolphins.manatees ? G.dolphins.manatees.list : [];
    let best = null, bd = 1e18;
    for (const m of list) { const d = m.pos.distanceToSquared(P.pos); if (d < bd) { bd = d; best = m; } }
    if (best) {
      // catch it on its way up for air, clear of the grass
      face(best.pos, 9, 0.6);
      best.t = 0;
      G.step(4.2);
      face(best.pos, 5.5, 0.2, 0, 0.3);
    }
  } else if (what === 'tiger') {
    const sh = (G.sharks || []).filter((s) => s.type === 'tiger').sort((a, b) => a.pos.distanceToSquared(P.pos) - b.pos.distanceToSquared(P.pos))[0];
    if (sh) {
      // across her bows, left to right, close ahead
      sh.pos.copy(P.pos).addScaledVector(f, 7.5).addScaledVector(side, -7); sh.pos.y = P.pos.y + 0.6;
      sh.yaw = Math.atan2(side.x, side.z); sh.pitch = 0; sh.roll = 0; sh.state = 'patrol'; sh.stateT = 0;
      sh.target.copy(sh.pos).addScaledVector(side, 70);
      G.step(1.3);
    }
  } else if (what === 'dolphins' && G.dolphins) {
    const D = G.dolphins;
    D.center.copy(P.pos).addScaledVector(f, 15).addScaledVector(side, -20); D.center.y = -3;
    D.dir.copy(side); D.place(); D.active = true; D.visitT = 120; D.waveT = 0.7;
    pitch = 0.22;
    G.step(2.4);
  } else if (what === 'whale' && G.whale && G.whale.passBy) {
    const W = G.whale;
    W.passBy(P.pos, P.yaw, 13, 1);
    G.step(3);
    // turn to look along its flank: the head ahead of her, the flukes still behind
    const t = new V(W.pos.x + Math.sin(W.yaw) * 7, W.pos.y + 1, W.pos.z + Math.cos(W.yaw) * 7);
    P.placeAt(P.pos.clone(), Math.atan2(t.x - P.pos.x, t.z - P.pos.z), 'swim');
    pitch = P.aimPitch = P.pitch = Math.atan2(t.y - P.pos.y, Math.hypot(t.x - P.pos.x, t.z - P.pos.z));
    G.rig.snap(P);
  }
  for (let i = 0; i < 3; i++) { P.aimPitch = pitch; G.step(0.1); }
  P.aimPitch = pitch;
}
