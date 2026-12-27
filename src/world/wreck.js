// The shipwreck: a small coastal freighter of the early 1900s, a century on the sand at the shelf edge.
// The level artist's model (wreck.glb) and its data (wreck.json) are placed in the scour basin with a list to port.
// This module makes her solid (371 boxes in ship space), gives her air pockets with a level water surface,
// lights her from the vertex data (sky visibility, silt, growth), hangs the sun in shafts through her hatches,
// dresses her with reef life and answers the lead's questions (rooms, paths to air and to open water, treasure).
// Gameplay (treasure, hints, the door puzzle, fish) is built on top of these queries elsewhere.
//
// Ship space: +Z toward the bow, +Y up, +X to port, origin on the seabed under the midship break.
import * as THREE from 'three';
import { U, std, GLSL_NOISE } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { WRECK_SITE, groundHeight } from './terrain.js';
import { mulberry32, clamp, lerp, smoothstep } from '../core/util.js';

const M = 2.1; // world units per meter for the reef kit
const SITE = WRECK_SITE;
const BASE = (import.meta.env.BASE_URL || '/') + 'assets/';
const CELL = 2.5; // collision grid cell
const FAR = 260; // beyond this the whole ship is hidden and nothing updates
// the two hull halves in plan (x0, x1, z0, z1): loose wreckage outside them lies on the sand
const FOOT = [[-6, 6, -33.6, -2.5], [-8, 4, 3, 33.9]];
const KIND_I = { hatch: 1.0, side: 0.55, lattice: 0.26, pinhole: 0.4 };

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _l = new THREE.Vector3(), _l0 = new THREE.Vector3(), _l1 = new THREE.Vector3(), _dl = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function outsideDist(x, z) {
  let best = 1e9;
  for (const [x0, x1, z0, z1] of FOOT) best = Math.min(best, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)));
  return best;
}

// ---------------------------------------------------------------- shaders
// Value noise in three dimensions, in world space, so nothing tiles and nothing swims. It is read from a small
// volume texture (four independent noises, one lattice cell per unit of p): the hull fills the screen, and
// hashing a dozen noises per pixel cost several milliseconds a frame.
const GLSL_WK = /* glsl */ `
uniform mediump sampler3D uWkNoise;
vec4 wkN(vec3 p){ return texture(uWkNoise, p * 0.015625); }
float wk3(vec3 p){ return wkN(p).r; }
float wkFbm(vec3 p){ return 0.55 * wkN(p).r + 0.3 * wkN(p * 2.13 + 7.1).g + 0.15 * wkN(p * 4.7 + 3.3).b; }
`;
let noiseTex = null;
function noiseVolume(seed) {
  if (noiseTex) return noiseTex;
  const N = 64, data = new Uint8Array(N * N * N * 4), rnd = mulberry32(seed ^ 0x3d7);
  for (let i = 0; i < data.length; i++) data[i] = (rnd() * 256) | 0;
  const t = (noiseTex = new THREE.Data3DTexture(data, N, N, N));
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

// How bright a point is inside the big beams of sun (hatches, side openings, pinholes): 0 outside, 1 on the axis
const GLSL_BEAMS = (nb) => /* glsl */ `
#define WK_NB ${nb}
uniform vec4 uBeamA[WK_NB]; uniform vec4 uBeamB[WK_NB];
float wkBeam(vec3 p, float wob, out vec3 dir){
  float best = 0.0; dir = vec3(0.0, -1.0, 0.0);
  for (int i = 0; i < WK_NB; i++) {
    vec3 q = p - uBeamA[i].xyz; float s = dot(q, uBeamB[i].xyz);
    if (s < -0.4 || s > uBeamB[i].w + 1.0) continue;
    float d = length(q - uBeamB[i].xyz * s);
    float r = uBeamA[i].w * (1.0 + 0.035 * s);
    float k = 1.0 - smoothstep(r * 0.72, r * 1.06, d + wob * r);
    if (k > best) { best = k; dir = uBeamB[i].xyz; }
  }
  return best;
}
`;

const WK_FRAG_HEAD = (nb) => /* glsl */ `
varying vec3 vWk;
uniform float uWkKind; uniform float uWkDim; uniform float uWkInside; uniform float uWkPool;
float wkPool = 0.0; vec3 wkPoolDir = vec3(0.0, -1.0, 0.0); float wkSilt = 0.0; float wkCrust = 0.0; float wkWorn = 0.0;
${GLSL_WK}
${GLSL_BEAMS(nb)}
`;

const WK_FRAG_DIFFUSE = /* glsl */ `
{
  vec3 nW = normalize(vWNrm);
  float up = smoothstep(0.1, 0.85, nW.y);
  vec3 c = diffuseColor.rgb;
  float lum = dot(c, vec3(0.3, 0.55, 0.15));
  float n1 = wkFbm(vWPos * 0.42);
  float n3 = wk3(vWPos * 7.0 + 3.0);
  #ifdef WK_FINE
    // (colonies have ragged, wandering outlines: the field they are cut from is bent first)
    vec3 wp = vWPos + (wkN(vWPos * 1.1 + 3.0).gba - 0.5) * 1.1;
    float n5 = wkN(vWPos * 15.0 + 5.0).g;
  #else
    vec3 wp = vWPos;
    float n5 = n3;
  #endif
  float n2 = wkFbm(wp * 1.9 + 11.0);
  float deep = smoothstep(-15.0, -36.0, vWPos.y);
  if (uWkKind < 0.5) {
    // rust under water is a dark red-brown, never orange
    c = mix(vec3(lum), c, 0.6) * vec3(0.72, 0.78, 0.74);
    // a film of bacteria and fine algae takes it toward olive and grey-green, more with depth and in patches
    vec3 film = vec3(lum) * mix(vec3(0.5, 0.62, 0.45), vec3(0.45, 0.6, 0.55), n2);
    c = mix(c, film, clamp(0.2 + 0.4 * deep + 0.6 * (n1 - 0.45), 0.0, 0.85));
  } else if (uWkKind < 1.5) {
    // waterlogged timber: grey-brown and dark
    c = mix(vec3(lum), c, 0.5) * vec3(0.6, 0.65, 0.58);
  } else {
    // brass: dull verdigris, bright only where something still rubs it
    wkWorn = smoothstep(0.7, 0.86, n3 * 0.45 + wk3(vWPos * 21.0) * 0.6) * (0.3 + 0.7 * (1.0 - up));
    vec3 verd = mix(vec3(0.15, 0.25, 0.19), vec3(0.23, 0.28, 0.15), n2);
    c = mix(verd * (0.7 + 0.5 * n3), vec3(0.6, 0.47, 0.22), wkWorn * 0.75);
  }
  // encrusting life follows the light: coralline pink, olive turf and ochre sponge crust, in colonies with
  // edges, each a hand or two across, and the plate's own pitting still showing through them
  float tex = 0.55 + 1.7 * lum;
  float n4 = wkN(wp * 3.6 + 17.0).b;
  float gb = vWk.b * (0.62 + 0.45 * up) * (uWkKind > 1.5 ? 0.35 : 1.0);
  // (whole stretches stay bare where the surge scours, others are overgrown)
  float cover = gb * (0.5 + 0.55 * n1);
  float field = n2 * 0.45 + n4 * 0.25 + n3 * 0.15 + n5 * 0.15;
  wkCrust = smoothstep(0.9 - cover, 1.02 - cover, field + 0.2) * smoothstep(0.05, 0.3, gb);
  float pick = wkN(wp * 1.7 + 40.0).a * 0.6 + n4 * 0.4;
  vec3 crustC = mix(vec3(0.36, 0.3, 0.31), vec3(0.2, 0.24, 0.16), smoothstep(0.36, 0.46, pick));
  crustC = mix(crustC, vec3(0.33, 0.31, 0.23), smoothstep(0.58, 0.66, pick));
  crustC = mix(crustC, vec3(0.45, 0.46, 0.42), smoothstep(0.74, 0.8, pick));
  // on the sides, where less silt lies and less turf grows, the pale calcareous crust shows
  crustC = mix(crustC * 1.25 + 0.04, crustC, up);
  // (barnacle and tube worm speckle)
  float speck = smoothstep(0.8, 0.9, wkN(vWPos * 26.0).g) * wkCrust;
  c = mix(c, crustC * tex * (0.5 + 0.55 * n5 + 0.4 * n3), wkCrust * 0.78);
  c = mix(c, vec3(0.55, 0.56, 0.51), speck * 0.45);
  // silt settles on everything that faces up, deepest in shelter, thin where the surge sweeps it
  float sv = vWk.g * (uWkKind > 1.5 ? 0.45 : 1.0);
  wkSilt = smoothstep(0.3, 0.72, sv * (0.5 + 0.35 * n1 + 0.3 * n4 + 0.3 * n3) + 0.1 * up * sv);
  c = mix(c, vec3(0.46, 0.45, 0.38) * (0.7 + 0.35 * n3 + 0.5 * lum), wkSilt * 0.85);
  diffuseColor.rgb = c;
  // where a beam of sun comes through a hatch or a tear and lands
  wkPool = wkBeam(vWPos, (n3 - 0.5) * 0.5 + (n2 - 0.5) * 0.3, wkPoolDir);
}
`;

const WK_FRAG_ROUGH = /* glsl */ `
  roughnessFactor = max(roughnessFactor, 0.8);
  roughnessFactor = mix(roughnessFactor, 0.97, max(wkSilt, wkCrust));
  roughnessFactor = mix(roughnessFactor, 0.42, wkWorn);
`;

// silt and crust bury the relief of the plate under them
const WK_FRAG_NORMAL = /* glsl */ `
  normal = normalize(mix(normal, nonPerturbedNormal, max(wkSilt * 0.75, wkCrust * 0.4)));
  metalnessFactor *= wkWorn;
`;

// There is no shadow map this deep, so the baked sky visibility does the work: rooms are dark, decks are bright.
const WK_FRAG_AO = /* glsl */ `
{
  float sk = vWk.r;
  float dirK = smoothstep(0.16, 0.66, sk);
  float ambK = mix(0.11, 1.0, sk * sk * (3.0 - 2.0 * sk)) * (0.6 + 0.4 * sk);
  reflectedLight.directDiffuse *= dirK; reflectedLight.directSpecular *= dirK;
  reflectedLight.indirectDiffuse *= ambK; reflectedLight.indirectSpecular *= ambK;
  #if NUM_POINT_LIGHTS > 0
  {
    // lamps are not the sky: whatever small light is carried into a room lights it (it was dimmed with the sun
    // above). It is also evened out, so a plate an arm's length from the lens does not burn white.
    IncidentLight wkL;
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
      getPointLightInfo(pointLights[i], geometryPosition, wkL);
      // (in the dark the eye opens up: a lamp counts for more where the sun does not reach)
      vec3 lamp = wkL.color * (1.0 + 1.3 * (1.0 - dirK));
      float e = max(max(lamp.r, lamp.g), lamp.b);
      vec3 soft = lamp / (1.0 + 0.9 * e);
      reflectedLight.directDiffuse += (soft - dirK * wkL.color) * BRDF_Lambert(material.diffuseContribution) * saturate(dot(normal, wkL.direction));
    }
  }
  #endif
  #if NUM_DIR_LIGHTS > 0
  if (wkPool > 0.002) {
    // the sun itself, where a shaft lands: rippled like the surface it came through
    vec3 Lb = normalize((viewMatrix * vec4(-wkPoolDir, 0.0)).xyz);
    float nl = max(dot(normal, Lb), 0.0);
    vec3 cau = causticsAt(vWPos, vec3(0.0, 1.0, 0.0));
    float rip = 0.75 + 0.5 * wk3(vec3(vWPos.xz * 1.3, uTime * 0.35)) + dot(cau, vec3(0.6));
    reflectedLight.directDiffuse += directionalLights[0].color * BRDF_Lambert(material.diffuseContribution) * (nl * wkPool * rip * uWkPool * uWkDim);
  }
  #endif
}
`;

const WK_FRAG_EMISSIVE = /* glsl */ `
  // caustics only where the sky can see the plate: none indoors
  totalEmissiveRadiance += diffuseColor.rgb * uSunColor * causticsAt(vWPos, normalize(vWNrm)) * (0.5 * csT * smoothstep(0.4, 0.85, vWk.r));
`;

// The haze the water adds between the eye and a surface is daylight scattered back. In the unlit rooms there is
// none to scatter, so that part of the fog is taken out again while the camera is indoors (the fading stays).
const WK_FOG = /* glsl */ `
#ifdef USE_FOG
{
  vec3 wkLitC = gl_FragColor.rgb;
  gl_FragColor.rgb = vec3(0.0);
  {
#include <fog_fragment>
  }
  vec3 wkHaze = gl_FragColor.rgb;
  gl_FragColor.rgb = wkLitC;
  {
#include <fog_fragment>
  }
  gl_FragColor.rgb -= wkHaze * (0.9 * uWkInside * (1.0 - smoothstep(0.35, 0.85, vWk.r)));
}
#endif
`;

function wreckMaterial(src, kind, shared, nb, aniso, fine) {
  const p = { color: 0xffffff, roughness: 1, metalness: kind === 2 ? 0.5 : 0 };
  if (src) {
    for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap']) if (src[k]) { p[k] = src[k]; src[k].anisotropy = aniso; }
    if (src.color) p.color = src.color.clone();
    if (src.normalScale) p.normalScale = src.normalScale.clone();
    if (src.alphaTest > 0) p.alphaTest = 0.5;
  }
  const mat = std(p, {
    key: 'wreck' + nb + (fine ? 'f' : ''), caustics: 0, defines: fine ? { WK_FINE: 1 } : {},
    uniforms: { uWkNoise: shared.uNoise, uWkKind: { value: kind }, uWkDim: shared.uDim, uWkInside: shared.uInside, uWkPool: shared.uPool, uBeamA: shared.uBeamA, uBeamB: shared.uBeamB },
    vertexHead: 'attribute vec3 color; varying vec3 vWk;',
    vertexTransform: 'vWk = color;',
    fragHead: WK_FRAG_HEAD(nb), fragDiffuse: WK_FRAG_DIFFUSE, fragRoughness: WK_FRAG_ROUGH, fragNormal: WK_FRAG_NORMAL,
    fragAO: WK_FRAG_AO, fragEmissive: WK_FRAG_EMISSIVE,
  });
  mat.vertexColors = false; // COLOR_0 is data: sky, silt, growth
  mat.name = src ? src.name : 'wreck';
  const patch = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => { patch(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', WK_FOG); };
  return mat;
}

// Reef life on the ship: sways from COLOR_0.R, lit by how much sky its anchor sees
function growthMaterial(src, key, opts = {}) {
  const p = { color: 0xffffff, roughness: src.roughness ?? 0.8, metalness: 0 };
  for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap']) if (src[k]) p[k] = src[k];
  if (opts.cutout) { p.alphaTest = 0.5; p.side = THREE.DoubleSide; }
  if (opts.glass) { p.transparent = true; p.opacity = 0.8; p.depthWrite = false; p.side = THREE.DoubleSide; }
  const mat = std(p, {
    key: 'wreckLife_' + key, caustics: 0, translucency: opts.glass ? 0 : 0.18,
    vertexHead: 'attribute vec3 color; attribute vec2 aLit; varying float vLit;',
    vertexTransform: /* glsl */ `
      vLit = aLit.x;
      {
        // a slow surge moves the free ends (R is 0 at the holdfast, 1 at the tips)
        float sw = color.r * color.r;
        float ph = uTime * 0.85 + instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.7 + aLit.y * 6.0;
        transformed += vec3(sin(ph) + 0.35 * sin(ph * 2.3 + 1.0), 0.0, 0.6 * cos(ph * 0.8)) * (${(opts.sway ?? 0.05).toFixed(3)} * sw);
      }`,
    fragHead: 'varying float vLit;',
    fragDiffuse: /* glsl */ `
      // colors as they are at this depth: the reds and oranges go first
      { float gl = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)); diffuseColor.rgb = mix(vec3(gl) * vec3(0.8, 0.95, 0.9), diffuseColor.rgb, 0.55) * 0.82; }`,
    fragRoughness: 'roughnessFactor = max(roughnessFactor, 0.6);',
    fragAO: /* glsl */ `
      {
        float dirK = smoothstep(0.2, 0.7, vLit), ambK = mix(0.06, 1.0, vLit * vLit * (3.0 - 2.0 * vLit));
        reflectedLight.directDiffuse *= dirK; reflectedLight.directSpecular *= dirK;
        reflectedLight.indirectDiffuse *= ambK; reflectedLight.indirectSpecular *= ambK;
      }`,
    fragEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * uSunColor * causticsAt(vWPos, normalize(vWNrm)) * (0.4 * csT * smoothstep(0.45, 0.85, vLit));',
  });
  mat.vertexColors = false;
  return mat;
}

// What to grow on each kind of anchor. [mesh, height or width in meters, material, sway, grows outward and up on walls]
const KIT = {
  sea_fan_purple: [0.51, 'cut', 0.03, true], sea_plume: [0.63, 'cut', 0.06, true], sea_whip_a: [0.56, 'soft', 0.07, true], sea_whip_b: [0.38, 'soft', 0.045, true],
  sponge_barrel: [0.82, 'soft', 0, false], sponge_tube_yellow: [0.38, 'soft', 0.01, false], sponge_vase_azure: [0.28, 'soft', 0, false],
  sponge_rope_red: [0.61, 'soft', 0.03, true], sponge_encrusting_orange: [0.42, 'soft', 0, false], anemone_giant: [0.3, 'soft', 0.035, false],
  tunicate_cluster: [0.1, 'glass', 0.004, false], algae_red: [0.25, 'green', 0.03, false], algae_sea_lettuce: [0.26, 'green', 0.035, false], algae_halimeda: [0.1, 'green', 0.01, false],
};
function pickGrowth(a, rnd) {
  const up = a.normal[1] > 0.7, lit = a.lit, sz = a.size;
  const r = rnd();
  switch (a.kind) {
    case 'fan': return lit > 0.5 && sz > 0.62 && r < 0.5 ? 'sea_fan_purple' : sz > 0.45 ? (r < 0.75 ? 'sea_plume' : 'sea_whip_a') : 'sea_whip_b';
    case 'whip': return lit < 0.35 ? 'sponge_rope_red' : sz > 0.7 ? (r < 0.6 ? 'sea_whip_a' : 'sea_plume') : 'sea_whip_b';
    case 'sponge':
      if (lit < 0.42) return sz < 0.3 ? 'tunicate_cluster' : r < 0.4 ? 'sponge_tube_yellow' : r < 0.7 ? 'sponge_vase_azure' : r < 0.85 ? 'sponge_rope_red' : 'sponge_encrusting_orange';
      return up && sz > 0.8 && r < 0.45 ? 'sponge_barrel' : r < 0.35 ? 'sponge_tube_yellow' : r < 0.6 ? 'sponge_vase_azure' : r < 0.8 ? 'sponge_rope_red' : 'sponge_encrusting_orange';
    case 'coral': return up && sz > 1.0 && r < 0.12 ? 'sponge_barrel' : r < 0.55 ? 'sponge_encrusting_orange' : r < 0.75 ? 'algae_halimeda' : r < 0.9 ? 'sponge_vase_azure' : 'sponge_tube_yellow';
    case 'algae': return lit < 0.45 ? 'sponge_encrusting_orange' : r < 0.45 ? 'algae_red' : r < 0.8 ? 'algae_sea_lettuce' : 'algae_halimeda';
    case 'anemone': return sz > 0.32 ? 'anemone_giant' : r < 0.5 ? 'tunicate_cluster' : 'algae_red';
  }
  return 'sponge_encrusting_orange';
}

// ---------------------------------------------------------------- the ship
export class Wreck {
  // opts: seed (the shared world seed)
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.seed = opts.seed ?? 20260828;
    this.sandMat = opts.sand || null; // the terrain's own material, for the sand banked against the hull
    this.depthTex = opts.depth || null; // depth of the opaque scene (ScenePass), so the shafts fade into what they touch
    this.root = new THREE.Group();
    this.root.name = 'wreck';
    this.root.visible = false;
    scene.add(this.root);
    this.matWorld = new THREE.Matrix4(); // ship space -> world
    this.matLocal = new THREE.Matrix4(); // world -> ship space
    this.rotWorld = new THREE.Matrix4();
    this.rotLocal = new THREE.Matrix4();
    this.ready = false;
    this.door = 0; // 0 closed .. 1 open
    this.darkness = 0; // 0..1: how dark the room around the camera is (0 in open water), smoothed
    this.indoor = 0; // 0..1: the camera is inside the ship, smoothed
    this.yOffset = 0;
    this.rooms = []; this.treasure = []; this.growthAnchors = []; this.air = []; this.exits = [];
    // uDim: 1 = the shafts, pools and pocket glow at full strength, 0 = out (the lead may fade them)
    this.uniforms = {
      uDim: { value: 1 }, uInside: { value: 0 }, uPool: { value: 1.7 },
      uBeamA: { value: [] }, uBeamB: { value: [] },
      uShaftColor: { value: new THREE.Color(0.5, 0.9, 0.85) }, uShaftI: { value: 0 }, uAmb: { value: new THREE.Color(0.1, 0.3, 0.3) },
      uFogK: { value: 0.03 }, uIndoor: { value: 0 }, uNoise: { value: noiseVolume(this.seed) },
    };
    this._cand = new Int16Array(512);
    this._stamp = null;
    this._stampN = 1;
    this._nrm = [];
    this.center = new THREE.Vector3(SITE.x, SITE.floor + 9, SITE.z);
  }

  // ---------------------------------------------------------------- load
  async load(tier) {
    const id = (this.tier = tier && tier.id ? tier.id : 'high');
    if (!(await Assets.exists('models/wreck.glb')) || !(await Assets.exists('models/wreck.json'))) return false;
    const [gltf, data, kit] = await Promise.all([
      Assets.model('wreck'),
      fetch(BASE + 'models/wreck.json').then((r) => r.json()),
      Assets.exists('models/reef_plants.glb').then((ok) => (ok ? Assets.meshes('reef_plants') : null)),
    ]);
    this.data = data;
    this.place(data);
    this.buildBank(data);
    this.buildSolids(data);
    this.buildRooms(data);
    this.buildNav(data);
    this.buildModel(gltf, data, tier);
    this.buildAir(data);
    this.buildShafts(data, id);
    this.buildMotes(data, id);
    this.buildHangers(data, id);
    if (kit) this.buildGrowth(data, kit, id);
    for (const l of this.scene.children) { if (l.isDirectionalLight) this.sunLight = l; if (l.isHemisphereLight) this.hemiLight = l; }
    this.root.traverse((o) => { o.matrixAutoUpdate = false; });
    this.root.updateMatrixWorld(true);
    this.ready = true;
    this.root.visible = true;
    return true;
  }

  // Where she lies. The list rolls the port side (+X) down, so the floors of the low side dip under the level of
  // the keel: the ship is lifted just enough that the sand of the basin stays under every floor inside her.
  place(data) {
    const R = this.root;
    R.rotation.set(0, SITE.yaw, -SITE.list, 'YXZ');
    R.position.set(SITE.x, SITE.floor, SITE.z);
    R.updateMatrix();
    let need = 0;
    for (const r of data.rooms) {
      if (r.min[1] > 0.6) continue;
      for (let x = r.min[0]; x <= r.max[0] + 1e-3; x += 0.7) for (let z = r.min[2]; z <= r.max[2] + 1e-3; z += 0.7) {
        _a.set(x, r.min[1], z).applyMatrix4(R.matrix);
        need = Math.max(need, groundHeight(_a.x, _a.z) - _a.y);
      }
    }
    this.yOffset = clamp(need + 0.1, 0, 1.8);
    R.position.y = SITE.floor + this.yOffset;
    R.updateMatrix();
    R.updateMatrixWorld(true);
    this.matWorld.copy(R.matrixWorld);
    this.matLocal.copy(R.matrixWorld).invert();
    this.rotWorld.extractRotation(this.matWorld);
    this.rotLocal.copy(this.rotWorld).invert();
    this.upLocal = new THREE.Vector3(0, 1, 0).applyMatrix4(this.rotLocal);
    this.tanList = Math.tan(SITE.list);
    this.bounds = { min: new THREE.Vector3().fromArray(data.bounds.min), max: new THREE.Vector3().fromArray(data.bounds.max) };
    this.center.set(-0.5, 8.5, 2.5).applyMatrix4(this.matWorld);
  }

  // World-vertical shift that lays a loose piece at ship-local (x, z) on the real sand. Zero inside the hull.
  settle(x, y, z) {
    const w = smoothstep(0.6, 2.2, outsideDist(x, z)) * (1 - smoothstep(4.5, 7, y));
    if (w <= 0) return 0;
    _d.set(x, 0, z).applyMatrix4(this.matWorld);
    return (Math.max(groundHeight(_d.x, _d.z), this.bankAt(x, z)) - 0.05 - _d.y) * w;
  }


  // ---------------------------------------------------------------- sand against the hull
  // Lifted so her floors clear the sand, the high (starboard) side of the hull would show daylight under its foot.
  // A century of surge has banked sand against that side instead: a drift that starts above the foot of the plating
  // and runs out into the seabed. It is drawn with the terrain's own material, and it is solid (see collide).
  buildBank(data) {
    // the hull in plan: for every half unit along the ship, how far the plating reaches to either side
    const DZ = 0.5, slabs = [];
    for (const half of [-1, 1]) {
      const boxes = data.solids.filter((s) => s.tag === 'hull' && s.min[1] <= -1.4 && Math.sign(s.min[2] + s.max[2]) === half);
      if (!boxes.length) continue;
      const foot = Math.min(...boxes.map((s) => s.min[1]));
      const z0 = Math.min(...boxes.map((s) => s.min[2])), z1 = Math.max(...boxes.map((s) => s.max[2]));
      for (let z = z0; z < z1; z += DZ) {
        let xl = 1e9, xr = -1e9;
        for (const s of boxes) if (s.max[2] > z && s.min[2] < z + DZ) { xl = Math.min(xl, s.min[0]); xr = Math.max(xr, s.max[0]); }
        if (xr > xl) slabs.push([xl, xr, z, Math.min(z1, z + DZ), foot, z0, z1]);
      }
    }
    const W = 3.6, STEP = 0.7, RISE = 0.7;
    const b = data.bounds, gx0 = b.min[0] - 3, gz0 = b.min[2] - 5;
    const nx = Math.ceil((b.max[0] + 3 - gx0) / STEP) + 1, nz = Math.ceil((b.max[2] + 3 - gz0) / STEP) + 1;
    const H = new Float32Array(nx * nz).fill(-1e9), G = new Float32Array(nx * nz);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = gx0 + i * STEP, z = gz0 + j * STEP;
      // distance to the hull (negative inside it) and the foot of the plating nearest this point
      let d = 1e9, sx = 0, sz = 0, foot = -1.5;
      for (const sl of slabs) {
        const cx = clamp(x, sl[0], sl[1]), cz = clamp(z, sl[2], sl[3]);
        let dd = Math.hypot(x - cx, z - cz);
        if (dd === 0) dd = -Math.min(x - sl[0], sl[1] - x, z - sl[5], sl[6] - z);
        if (dd < d) { d = dd; sx = cx; sz = cz; foot = sl[4]; }
      }
      _a.set(x, 0, z).applyMatrix4(this.matWorld);
      const g = (G[i * nz + j] = groundHeight(_a.x, _a.z));
      if (d < -0.7 || d > W + 0.4) continue;
      const top = _b.set(sx, foot + RISE, sz).applyMatrix4(this.matWorld).y + 0.18 * Math.sin(z * 0.9) * Math.sin(x * 0.7 + 1.0);
      if (top <= g + 0.05) continue;
      // steep against the plate, easing out into the seabed
      const e = clamp(d / (W * (0.85 + 0.25 * Math.sin(z * 0.37 + 2.0))), 0, 1);
      H[i * nz + j] = g - 0.3 + (top - g + 0.3) * Math.pow(1 - e, 1.7);
    }
    this.bank = { H, G, nx, nz, x0: gx0, z0: gz0, step: STEP };
    // the drift as a mesh: only the cells that carry sand above the seabed
    const pos = [], idx = [], id = new Int32Array(nx * nz).fill(-1);
    const vert = (i, j) => {
      const k = i * nz + j;
      if (id[k] < 0) {
        const x = gx0 + i * STEP, z = gz0 + j * STEP;
        _a.set(x, 0, z).applyMatrix4(this.matWorld);
        _a.y = H[k] > -1e8 ? H[k] : G[k] - 0.45;
        _a.applyMatrix4(this.matLocal);
        id[k] = pos.length / 3; pos.push(_a.x, _a.y, _a.z);
      }
      return id[k];
    };
    for (let i = 0; i < nx - 1; i++) for (let j = 0; j < nz - 1; j++) {
      const k = i * nz + j;
      if (!(H[k] > G[k] - 0.1 || H[k + 1] > G[k + 1] - 0.1 || H[k + nz] > G[k + nz] - 0.1 || H[k + nz + 1] > G[k + nz + 1] - 0.1)) continue;
      const a = vert(i, j), c = vert(i, j + 1), d = vert(i + 1, j), e = vert(i + 1, j + 1);
      idx.push(a, c, d, c, e, d);
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mat = this.sandMat || std({ color: 0x9a947c, roughness: 0.95 }, { key: 'wreckSand', caustics: 0.6 });
    const mesh = (this.bankMesh = new THREE.Mesh(g, mat));
    mesh.receiveShadow = true; mesh.castShadow = false; mesh.userData.shadowDone = true;
    this.root.add(mesh);
  }

  // World height of the banked sand at a ship-space point, or a very low number where there is none
  bankAt(x, z) {
    const B = this.bank;
    if (!B) return -1e9;
    const fi = (x - B.x0) / B.step, fj = (z - B.z0) / B.step;
    const i = Math.floor(fi), j = Math.floor(fj);
    if (i < 0 || j < 0 || i >= B.nx - 1 || j >= B.nz - 1) return -1e9;
    const u = fi - i, v = fj - j, k = i * B.nz + j, H = B.H, G = B.G;
    const h = (q) => (H[q] > -1e8 ? H[q] : G[q] - 0.45);
    if (!(H[k] > -1e8 || H[k + 1] > -1e8 || H[k + B.nz] > -1e8 || H[k + B.nz + 1] > -1e8)) return -1e9;
    return lerp(lerp(h(k), h(k + 1), v), lerp(h(k + B.nz), h(k + B.nz + 1), v), u);
  }

  // ---------------------------------------------------------------- collision data
  buildSolids(data) {
    const n = (this.nSolid = data.solids.length);
    const B = (this.boxes = new Float32Array((n + 1) * 6));
    const up = this.upLocal;
    data.solids.forEach((s, i) => {
      let dx = 0, dy = 0;
      if (s.tag === 'debris') {
        // loose wreckage out on the sand sits on the sand, wherever the list would have put it
        const k = this.settle((s.min[0] + s.max[0]) / 2, s.min[1], (s.min[2] + s.max[2]) / 2);
        dx = up.x * k; dy = up.y * k;
      }
      B.set([s.min[0] + dx, s.min[1] + dy, s.min[2], s.max[0] + dx, s.max[1] + dy, s.max[2]], i * 6);
    });
    this.doorData = data.doors[0];
    this.setDoor(this.door);
    const b = data.bounds;
    const g0 = (this.g0 = [b.min[0] - 1.5, b.min[1] - 4, b.min[2] - 1.5]);
    const gn = (this.gn = [0, 1, 2].map((k) => Math.ceil((b.max[k] + 1.5 - g0[k]) / CELL)));
    const cells = Array.from({ length: gn[0] * gn[1] * gn[2] }, () => []);
    for (let i = 0; i < n; i++) {
      const o = i * 6, lo = [0, 1, 2].map((k) => clamp(Math.floor((B[o + k] - g0[k]) / CELL), 0, gn[k] - 1)), hi = [0, 1, 2].map((k) => clamp(Math.floor((B[o + 3 + k] - g0[k]) / CELL), 0, gn[k] - 1));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) cells[(x * gn[1] + y) * gn[2] + z].push(i);
    }
    this.cellAt = new Int32Array(cells.length + 1);
    let tot = 0;
    cells.forEach((c, i) => { this.cellAt[i] = tot; tot += c.length; });
    this.cellAt[cells.length] = tot;
    this.cellList = new Int16Array(tot);
    cells.forEach((c, i) => this.cellList.set(c, this.cellAt[i]));
    this._stamp = new Int32Array(n + 1);
  }

  // The sealed door: 0 closed to 1 open. Closed it is a wall; past half way the swung leaf is.
  setDoor(k) {
    this.door = clamp(k, 0, 1);
    const D = this.doorData;
    if (!D) return;
    const box = this.door > 0.5 ? D.open : D.closed;
    this.boxes.set([box.min[0], box.min[1], box.min[2], box.max[0], box.max[1], box.max[2]], this.nSolid * 6);
    if (this.doorNode) { this.doorNode.rotation.y = this.door * D.openAngle; this.doorNode.updateMatrix(); this.doorNode.updateMatrixWorld(true); }
  }
  get doorOpen() { return this.door > 0.5; }

  // boxes whose cells the sphere touches (ship space); the door is always the last candidate
  _gather(p, r) {
    const g0 = this.g0, gn = this.gn, C = this._cand, St = this._stamp, id = ++this._stampN;
    const x0 = Math.max(0, Math.floor((p.x - r - g0[0]) / CELL)), x1 = Math.min(gn[0] - 1, Math.floor((p.x + r - g0[0]) / CELL));
    const y0 = Math.max(0, Math.floor((p.y - r - g0[1]) / CELL)), y1 = Math.min(gn[1] - 1, Math.floor((p.y + r - g0[1]) / CELL));
    const z0 = Math.max(0, Math.floor((p.z - r - g0[2]) / CELL)), z1 = Math.min(gn[2] - 1, Math.floor((p.z + r - g0[2]) / CELL));
    let n = 0;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const c = (x * gn[1] + y) * gn[2] + z;
      for (let k = this.cellAt[c], e = this.cellAt[c + 1]; k < e; k++) { const i = this.cellList[k]; if (St[i] !== id && n < 510) { St[i] = id; C[n++] = i; } }
    }
    C[n++] = this.nSolid;
    return n;
  }

  // Push a sphere (ship space) out of every box it touches. Returns true if it touched anything.
  _resolve(p, r) {
    const B = this.boxes, N = this._nrm;
    let touched = false;
    for (let it = 0; it < 8; it++) {
      const cnt = this._gather(p, r + 0.02);
      let any = false;
      for (let k = 0; k < cnt; k++) {
        const o = this._cand[k] * 6;
        const cx = clamp(p.x, B[o], B[o + 3]), cy = clamp(p.y, B[o + 1], B[o + 4]), cz = clamp(p.z, B[o + 2], B[o + 5]);
        let dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= r * r) continue;
        let push;
        if (d2 > 1e-10) { const d = Math.sqrt(d2); dx /= d; dy /= d; dz /= d; push = r - d; }
        else {
          // the center itself is inside the box: leave by the nearest face
          const f = [p.x - B[o], B[o + 3] - p.x, p.y - B[o + 1], B[o + 4] - p.y, p.z - B[o + 2], B[o + 5] - p.z];
          let m = 0; for (let j = 1; j < 6; j++) if (f[j] < f[m]) m = j;
          dx = m === 0 ? -1 : m === 1 ? 1 : 0; dy = m === 2 ? -1 : m === 3 ? 1 : 0; dz = m === 4 ? -1 : m === 5 ? 1 : 0;
          push = f[m] + r;
        }
        p.x += dx * (push + 1e-4); p.y += dy * (push + 1e-4); p.z += dz * (push + 1e-4);
        if (N.length < 24) N.push(dx, dy, dz);
        any = true;
      }
      if (!any) break;
      touched = true;
    }
    return touched;
  }

  // true if a sphere at p (ship space) touches no box
  _free(p, r) {
    const B = this.boxes, cnt = this._gather(p, r);
    for (let k = 0; k < cnt; k++) {
      const o = this._cand[k] * 6;
      const dx = p.x - clamp(p.x, B[o], B[o + 3]), dy = p.y - clamp(p.y, B[o + 1], B[o + 4]), dz = p.z - clamp(p.z, B[o + 2], B[o + 5]);
      if (dx * dx + dy * dy + dz * dz < r * r) return false;
    }
    return true;
  }

  // how far a place in the sea is from the nearest of her plates (minus: inside one), or from the sand banked against her. As far as r
  gap(x, y, z, r = 3) {
    const p = _l1.set(x, y, z).applyMatrix4(this.matLocal); if (!this._near(p, r)) return 1e9;
    const B = this.boxes, cnt = this._gather(p, r); let best = p.y < 6 ? y - this.bankAt(p.x, p.z) : 1e9;
    for (let k = 0; k < cnt; k++) {
      const o = this._cand[k] * 6, ax = Math.max(B[o] - p.x, p.x - B[o + 3]), ay = Math.max(B[o + 1] - p.y, p.y - B[o + 4]), az = Math.max(B[o + 2] - p.z, p.z - B[o + 5]), m = Math.max(ax, ay, az);
      best = Math.min(best, m < 0 ? m : Math.hypot(Math.max(ax, 0), Math.max(ay, 0), Math.max(az, 0)));
    }
    return best;
  }

  _near(p, pad) {
    const a = this.bounds.min, b = this.bounds.max;
    return p.x > a.x - pad && p.x < b.x + pad && p.y > a.y - pad - 3 && p.y < b.y + pad && p.z > a.z - pad && p.z < b.z + pad;
  }

  // Keep a sphere out of the plates. pos and vel are world space and are changed in place; prev (optional) is where
  // the sphere was before this step, so a fast swimmer is walked there in short steps and cannot skip through a plate.
  // Returns true if it touched the ship.
  collide(pos, radius, vel, prev) {
    if (!this.ready) return false;
    const r = Math.max(0.05, radius);
    const L = _l.copy(pos).applyMatrix4(this.matLocal);
    if (!this._near(L, r + 1)) return false;
    const N = this._nrm; N.length = 0;
    let touched = false, swept = false;
    const P0 = _l0;
    if (prev) {
      P0.copy(prev).applyMatrix4(this.matLocal);
      const dist = P0.distanceTo(L);
      // (a jump of many lengths is a teleport, not a swim)
      if (dist > 1e-5 && dist < 9) {
        swept = true;
        const n = Math.max(1, Math.ceil(dist / clamp(r * 0.5, 0.08, 0.6)));
        _dl.copy(L).sub(P0).multiplyScalar(1 / n);
        L.copy(P0);
        for (let s = 0; s < n; s++) {
          L.add(_dl);
          const n0 = N.length;
          if (this._resolve(L, r)) {
            touched = true;
            // the rest of the move slides along what she hit
            for (let k = n0; k < N.length; k += 3) { const dn = _dl.x * N[k] + _dl.y * N[k + 1] + _dl.z * N[k + 2]; if (dn < 0) { _dl.x -= N[k] * dn; _dl.y -= N[k + 1] * dn; _dl.z -= N[k + 2] * dn; } }
          }
        }
      }
    }
    if (!swept) touched = this._resolve(L, r);
    // the sand banked against the hull is ground too (only for a swimmer coming down onto it)
    if (L.y < 6) {
      const by = this.bankAt(L.x, L.z) + r * 0.35, wy = _a.copy(L).applyMatrix4(this.matWorld).y;
      if (wy < by && wy > by - 1.2) { L.addScaledVector(this.upLocal, by - wy); N.push(this.upLocal.x, this.upLocal.y, this.upLocal.z); touched = true; }
    }
    if (!touched) return false;
    // a squeeze that could not be solved: she stays where she was rather than end up inside a plate
    if (swept && !this._free(L, r - 0.02) && this._free(P0, r - 0.06)) { L.copy(P0); if (vel) vel.set(0, 0, 0); }
    pos.copy(L).applyMatrix4(this.matWorld);
    if (vel) {
      _c.copy(vel).applyMatrix4(this.rotLocal);
      for (let k = 0; k < N.length; k += 3) { const vn = _c.x * N[k] + _c.y * N[k + 1] + _c.z * N[k + 2]; if (vn < 0) { _c.x -= N[k] * vn; _c.y -= N[k + 1] * vn; _c.z -= N[k + 2] * vn; } }
      vel.copy(_c.applyMatrix4(this.rotWorld));
    }
    return true;
  }

  // First hit of the segment a -> b (ship space) with any box grown by pad: returns t in 0..1 (1 = clear).
  _segment(a, b, pad) {
    const B = this.boxes;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    let best = 1;
    for (let i = 0; i <= this.nSolid; i++) {
      const o = i * 6;
      let p = pad;
      // a start already inside the grown box (she is against that wall): the plate itself still stops the line
      if (a.x > B[o] - p && a.x < B[o + 3] + p && a.y > B[o + 1] - p && a.y < B[o + 4] + p && a.z > B[o + 2] - p && a.z < B[o + 5] + p) p = 0;
      let t0 = 0, t1 = best, ok = true;
      for (let k = 0; k < 3 && ok; k++) {
        const s = k === 0 ? a.x : k === 1 ? a.y : a.z, d = k === 0 ? dx : k === 1 ? dy : dz, lo = B[o + k] - p, hi = B[o + 3 + k] + p;
        if (Math.abs(d) < 1e-9) { if (s <= lo || s >= hi) ok = false; continue; }
        let ta = (lo - s) / d, tb = (hi - s) / d;
        if (ta > tb) { const t = ta; ta = tb; tb = t; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 >= t1) ok = false;
      }
      if (!ok) continue;
      const t = p === 0 && len > 1e-6 ? Math.max(0, t0 - pad / len) : t0;
      if (t < best) best = t;
    }
    return best;
  }

  // The farthest point from `from` toward `to` (world) that keeps `pad` clear of every plate: for the camera.
  clearCamera(from, to, out = new THREE.Vector3(), pad = 0.3) {
    out.copy(to);
    if (!this.ready) return out;
    _a.copy(from).applyMatrix4(this.matLocal); _b.copy(to).applyMatrix4(this.matLocal);
    if (!this._near(_a, 8) && !this._near(_b, 2)) return out;
    const t = this._segment(_a, _b, pad);
    if (t >= 1) return out;
    return out.lerpVectors(from, to, Math.max(0, t - 0.01));
  }

  // ---------------------------------------------------------------- rooms, treasure
  buildRooms(data) {
    this.rooms = data.rooms.map((r) => {
      const min = new THREE.Vector3().fromArray(r.min), max = new THREE.Vector3().fromArray(r.max);
      return { name: r.name, dark: r.dark, fish: r.fish, nearestAir: r.nearest_air, min, max, size: max.clone().sub(min), center: min.clone().add(max).multiplyScalar(0.5).applyMatrix4(this.matWorld) };
    });
    this.treasure = data.treasure.map((t) => {
      const local = new THREE.Vector3().fromArray(t.pos);
      if (t.room === 'outside') local.addScaledVector(this.upLocal, this.settle(local.x, local.y, local.z));
      const p = local.clone().applyMatrix4(this.matWorld);
      // (never under the sand)
      p.y = Math.max(p.y, groundHeight(p.x, p.z) + 0.25);
      return { id: t.name, pos: p, local, room: t.room, hint: t.hint };
    });
    // the sealed door, and open water at the break, level with the bridge, from where the door can be seen
    const D = data.doors[0];
    this.doorPos = new THREE.Vector3((D.closed.min[0] + D.closed.max[0]) / 2, (D.closed.min[1] + D.closed.max[1]) / 2, (D.closed.min[2] + D.closed.max[2]) / 2).applyMatrix4(this.matWorld);
    this.choirPos = new THREE.Vector3(-3.2, 12.2, 0.2).applyMatrix4(this.matWorld);
  }

  // the room record a world point is in, or null
  // (pad widens every room a little: for the camera, which rides close to the walls and sometimes in them)
  roomAt(pos, pad = 0) {
    if (!this.ready) return null;
    const L = _a.copy(pos).applyMatrix4(this.matLocal);
    if (!this._near(L, pad)) return null;
    for (const r of this.rooms) if (L.x >= r.min.x - pad && L.x <= r.max.x + pad && L.y >= r.min.y - pad && L.y <= r.max.y + pad && L.z >= r.min.z - pad && L.z <= r.max.z + pad) return r;
    return null;
  }
  inside(pos) { return !!this.roomAt(pos); }
  // ship space <-> world space, in place unless an out vector is given
  toWorld(v, out = v) { return out.copy(v).applyMatrix4(this.matWorld); }
  toLocal(v, out = v) { return out.copy(v).applyMatrix4(this.matLocal); }

  // ---------------------------------------------------------------- air pockets
  // Each pocket is a box under a ceiling in ship space, but trapped air has a level surface in the world. With the
  // list the air gathers on the high (starboard) side, so the surface is the level plane through the starboard foot
  // of the pocket box (raised to the head of any opening on that side, or the air would have left through it).
  // It meets the ceiling toward port where the box is wide.
  buildAir(data) {
    const t = this.tanList;
    const quads = [], uv = [];
    this.air = data.air.map((a) => {
      const room = data.rooms.find((r) => r.name === a.name) || data.rooms.find((r) => a.min[0] >= r.min[0] - 0.3 && a.max[0] <= r.max[0] + 0.3 && a.min[2] >= r.min[2] - 0.3 && a.max[2] <= r.max[2] + 0.3 && a.max[1] <= r.max[1] + 0.3 && a.min[1] >= r.min[1]);
      // height of the surface along the ship's own up axis at x = 0 (h = y - x tan(list) is constant on a level plane)
      let h = a.min[1] - a.min[0] * t;
      if (room) for (const o of data.openings) {
        if (Math.abs(o.normal[1]) > 0.5) continue;
        const px = o.pos[0], pz = o.pos[2];
        if (px < room.min[0] - 0.5 || px > room.max[0] + 0.5 || pz < room.min[2] - 0.5 || pz > room.max[2] + 0.5 || o.pos[1] < room.min[1] || o.pos[1] > room.max[1]) continue;
        const top = o.pos[1] + o.size[1] / 2, xs = Math.abs(o.normal[0]) > 0.5 ? px : px - o.size[0] / 2;
        if (top <= a.max[1] - 0.25) h = Math.max(h, top - xs * t);
      }
      const yAt = (x) => h + x * t;
      const x0 = a.min[0], x1 = Math.min(a.max[0], (a.max[1] - 0.04 - h) / t);
      const p = { name: a.name, min: new THREE.Vector3(x0, a.min[1], a.min[2]), max: new THREE.Vector3(x1, a.max[1], a.max[2]), h };
      p.center = new THREE.Vector3((x0 + x1) / 2, yAt((x0 + x1) / 2), (a.min[2] + a.max[2]) / 2).applyMatrix4(this.matWorld);
      p.surfaceY = p.center.y;
      p.hit = { name: a.name, surfaceY: p.surfaceY, pocket: p };
      // the sheet: a level quad in the world, a tilted one in ship space
      const nx = 6, nz = 6, base = quads.length / 3;
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
        const x = lerp(x0 + 0.03, x1 - 0.03, i / nx), z = lerp(a.min[2] + 0.03, a.max[2] - 0.03, j / nz);
        quads.push(x, yAt(x), z); uv.push(i / nx, j / nz);
      }
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const k = base + i * (nz + 1) + j; (p.idx || (p.idx = [])).push(k, k + 1, k + nz + 1, k + 1, k + nz + 2, k + nz + 1); }
      return p;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(quads, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(this.air.flatMap((p) => p.idx));
    g.computeBoundingSphere();
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: U.uTime, uAmb: this.uniforms.uAmb, uDim: this.uniforms.uDim },
      vertexShader: /* glsl */ `
        varying vec3 vW; varying vec2 vUv;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uAmb; uniform float uDim;
        varying vec3 vW; varying vec2 vUv;
        ${GLSL_NOISE}
        float hgt(vec2 p){ return vnoise(p * 1.7 + vec2(uTime * 0.21, uTime * 0.13)) + 0.5 * vnoise(p * 4.1 - vec2(uTime * 0.3, -uTime * 0.17)); }
        void main(){
          // the underside of a trapped surface: a slow ripple, a mirror at a slant, a window to the lit ceiling overhead
          vec2 p = vW.xz; float e = 0.07;
          float h0 = hgt(p), hx = hgt(p + vec2(e, 0.0)), hz = hgt(p + vec2(0.0, e));
          vec3 n = normalize(vec3((hx - h0) / e * 0.22, -1.0, (hz - h0) / e * 0.22));
          vec3 V = normalize(cameraPosition - vW);
          float below = step(V.y, 0.0);
          float cosT = abs(dot(V, n));
          float win = smoothstep(0.6, 0.76, cosT);
          vec3 R = reflect(-V, n);
          // the mirror shows the room below, with glints where the ripple tips toward the brighter side
          float glint = pow(clamp(0.5 + 0.5 * R.x * 2.0 + (h0 - 0.75) * 0.9, 0.0, 1.0), 3.0);
          vec3 mirror = uAmb * (0.22 + 1.5 * glint);
          vec3 through = uAmb * (1.25 + 0.8 * h0);
          vec3 col = mix(mirror, through, win) * (0.35 + 0.65 * uDim);
          float edge = smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.95, vUv.x) * smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.95, vUv.y);
          gl_FragColor = vec4(col, mix(0.55, 0.92, max(win, glint)) * mix(0.75, 1.0, below) * (0.6 + 0.4 * edge));
        }`,
    });
    const sheets = (this.sheets = new THREE.Mesh(g, mat));
    sheets.renderOrder = 6;
    this.root.add(sheets);
  }

  // The pocket a world point is in: { name, surfaceY } when it is under the pocket's surface (within 2.5) or in its air.
  airAt(pos) {
    if (!this.ready) return null;
    const L = _a.copy(pos).applyMatrix4(this.matLocal);
    if (!this._near(L, 0)) return null;
    for (const p of this.air) {
      if (L.x < p.min.x || L.x > p.max.x || L.z < p.min.z || L.z > p.max.z || L.y > p.max.y + 0.25) continue;
      if (pos.y < p.surfaceY - 2.5) continue;
      if (p.name === 'captains_cabin' && !this.doorOpen && L.x < 0.2) continue;
      return p.hit;
    }
    return null;
  }

  // The player's hook: keeps her under the pocket's surface the way the sea surface does, and reports whether she
  // is up at it (so she breathes). size is her body length.
  breathe(player, size) {
    const a = this.airAt(player.pos);
    if (!a) return false;
    const top = a.surfaceY - size * 0.3;
    if (player.pos.y > top) { player.pos.y = top; if (player.vel.y > 0) player.vel.y *= 0.3; }
    return player.pos.y > a.surfaceY - size * 0.95;
  }

  // ---------------------------------------------------------------- the way out and the way to air
  buildNav(data) {
    const N = data.nav.nodes;
    this.nodes = N.map((n) => ({ id: n.id, local: new THREE.Vector3().fromArray(n.pos), pos: new THREE.Vector3().fromArray(n.pos).applyMatrix4(this.matWorld), room: n.room, air: !!n.air, exit: !!n.exit, pocket: n.pocket || null, adj: [], gated: [] }));
    const link = (a, b, key) => { const d = this.nodes[a].local.distanceTo(this.nodes[b].local); this.nodes[a][key].push([b, d]); this.nodes[b][key].push([a, d]); };
    for (const [a, b] of data.nav.links) link(a, b, 'adj');
    for (const g of data.nav.gated) link(g.link[0], g.link[1], 'gated');
    this.exits = this.nodes.filter((n) => n.exit).map((n) => n.pos);
    this._dist = new Float64Array(N.length); this._from = new Int16Array(N.length); this._done = new Uint8Array(N.length);
  }

  // Shortest swim along the nav graph from a world point to the first node that passes `want`.
  _route(pos, want, each) {
    if (!this.ready) return null;
    const L = _a.copy(pos).applyMatrix4(this.matLocal);
    const nodes = this.nodes, n = nodes.length, dist = this._dist, from = this._from, done = this._done;
    dist.fill(Infinity); from.fill(-1); done.fill(0);
    // start from every node she can swim straight to (or, failing that, the nearest one)
    let seen = 0, nearest = -1, nd = Infinity;
    for (let i = 0; i < n; i++) {
      const d = nodes[i].local.distanceTo(L);
      if (d < nd) { nd = d; nearest = i; }
      if (d < 16 && this._segment(L, nodes[i].local, 0.25) >= 1) { dist[i] = d; seen++; }
    }
    if (!seen) dist[nearest] = nd;
    const open = this.doorOpen;
    for (;;) {
      let u = -1, best = Infinity;
      for (let i = 0; i < n; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
      if (u < 0) return null;
      done[u] = 1;
      if (each) each(u, best);
      if (want(nodes[u])) {
        const path = [];
        for (let k = u; k >= 0; k = from[k]) path.unshift(nodes[k].pos.clone());
        return { node: nodes[u], path, dist: best };
      }
      const relax = (list) => { for (const [v, w] of list) if (!done[v] && best + w < dist[v]) { dist[v] = best + w; from[v] = u; } };
      relax(nodes[u].adj);
      if (open) relax(nodes[u].gated);
    }
  }

  // { target, path, dist }: the swim from one world point to another through the ship (null if there is none)
  pathTo(from, to) {
    const T = _b.copy(to).applyMatrix4(this.matLocal).clone();
    if (this._segment(_a.copy(from).applyMatrix4(this.matLocal), T, 0.25) >= 1) return { target: to.clone(), path: [from.clone(), to.clone()], dist: from.distanceTo(to) };
    let best = null;
    // (the last leg is a straight swim from a node that sees the target)
    const sees = this.nodes.map((n) => { const d = n.local.distanceTo(T); return d < 14 && this._segment(n.local, T, 0.2) >= 1 ? d : Infinity; });
    if (!sees.some((d) => d < Infinity)) { let k = 0; this.nodes.forEach((n, i) => { if (n.local.distanceTo(T) < this.nodes[k].local.distanceTo(T)) k = i; }); sees[k] = this.nodes[k].local.distanceTo(T); }
    this._route(from, () => false, (i, d) => { if (sees[i] < Infinity && (!best || d + sees[i] < best.d)) best = { i, d: d + sees[i] }; });
    if (!best) return null;
    const path = [];
    for (let k = best.i; k >= 0; k = this._from[k]) path.unshift(this.nodes[k].pos.clone());
    path.push(to.clone());
    return { target: to.clone(), path, dist: best.d };
  }

  // { target, path, dist }: the nearest pocket of air she can reach (the sealed cabin only counts once its door is open)
  nearestAir(pos) {
    const r = this._route(pos, (n) => n.air);
    if (!r) return null;
    const p = this.air.find((a) => a.name === r.node.pocket);
    const target = r.node.pos.clone();
    if (p) { target.y = p.surfaceY - 0.35; r.path[r.path.length - 1] = target; r.dist += Math.max(0, target.y - r.node.pos.y); }
    return { target, path: r.path, dist: r.dist, pocket: r.node.pocket };
  }
  // { target, path, dist }: the nearest way out to open water
  nearestExit(pos) {
    const r = this._route(pos, (n) => n.exit);
    return r ? { target: r.node.pos.clone(), path: r.path, dist: r.dist } : null;
  }

  // ---------------------------------------------------------------- the model
  buildModel(gltf, data, tier) {
    // (hatches and side tears on every tier; on High the four widest pinholes too: each is a loop step per pixel)
    const nb = (this.nBeams = this.tier === 'high' ? 11 : 7);
    // the big beams, in world space: where the sun lands inside, and what the motes light up in
    const big = data.shafts.filter((s) => s.kind === 'hatch').concat(data.shafts.filter((s) => s.kind === 'side'), data.shafts.filter((s) => s.kind === 'pinhole').sort((a, b) => b.radius - a.radius)).slice(0, nb);
    this.uniforms.uBeamA.value = big.map((s) => { _a.fromArray(s.pos).applyMatrix4(this.matWorld); return new THREE.Vector4(_a.x, _a.y, _a.z, s.radius * (s.kind === 'pinhole' ? 1.0 : 1.12)); });
    this.uniforms.uBeamB.value = big.map((s) => { _a.fromArray(s.dir).applyMatrix4(this.rotWorld).normalize(); return new THREE.Vector4(_a.x, _a.y, _a.z, s.length); });
    this.beams = big;
    const aniso = (tier && tier.aniso) || 8;
    const mats = {};
    const matFor = (src) => {
      const kind = /cargo/.test(src.name) ? 1 : /brass/.test(src.name) ? 2 : 0;
      return mats[src.name] || (mats[src.name] = wreckMaterial(src, kind, this.uniforms, nb, aniso, this.tier !== 'low'));
    };
    const scene = gltf.scene;
    scene.updateMatrixWorld(true);
    const loose = [];
    scene.traverse((o) => {
      if (!o.isMesh) return;
      o.material = matFor(o.material);
      // (no shadow map reaches this deep with any strength: the baked sky visibility is the shadow)
      o.castShadow = false; o.receiveShadow = true; o.userData.shadowDone = true;
      if (/^wreck_(debris|brass|machinery|cargo)$/.test(o.name)) loose.push(o);
      if (o.name === 'wreck_hull') this.hullMesh = o;
      if (o.name === 'wreck_interior') this.innerMesh = o;
      o.renderOrder = 2;
    });
    // Loose wreckage out on the sand (the rolled boiler, the davit, the fallen mast, the anchor) was laid on a level
    // seabed. With the list that would float the starboard pieces and bury the port ones, so each vertex outside the
    // hull is moved straight up or down onto the real sand. Positions leave their quantized node space for this.
    for (const o of loose) {
      const src = o.geometry.attributes.position, n = src.count, out = new Float32Array(n * 3), up = this.upLocal;
      for (let i = 0; i < n; i++) {
        _b.fromBufferAttribute(src, i).applyMatrix4(o.matrixWorld);
        const k = this.settle(_b.x, _b.y, _b.z);
        if (k) _b.addScaledVector(up, k);
        out[i * 3] = _b.x; out[i * 3 + 1] = _b.y; out[i * 3 + 2] = _b.z;
      }
      const g = new THREE.BufferGeometry();
      g.setIndex(o.geometry.index);
      for (const k of ['normal', 'uv', 'color']) if (o.geometry.attributes[k]) g.setAttribute(k, o.geometry.attributes[k]);
      g.setAttribute('position', new THREE.BufferAttribute(out, 3));
      g.computeBoundingSphere(); g.computeBoundingBox();
      o.geometry = g;
      o.position.set(0, 0, 0); o.scale.set(1, 1, 1); o.quaternion.identity();
      o.updateMatrix();
    }
    this.steelMat = mats.wreck_machinery || Object.values(mats)[0];
    this.doorNode = scene.getObjectByName('door_sealed');
    this.model = scene;
    this.root.add(scene);
    this.setDoor(this.door);
  }

  // ---------------------------------------------------------------- light shafts
  // One instanced ribbon per beam, turned to face the camera about the beam's axis. Brightness across it follows the
  // chord through a round beam, so there is no edge to see; noise fixed in the beam's own space breaks it into
  // streaks that do not slide when the camera moves; seen end on it fades away (the lit pool on the floor and the
  // bright hatch overhead carry that view).
  buildShafts(data, id) {
    let list = data.shafts.map((s, i) => ({ ...s, i }));
    if (id === 'medium') list = list.filter((s) => s.kind !== 'lattice' || s.i % 2 === 0);
    if (id === 'low') list = list.filter((s) => s.kind === 'hatch' || s.kind === 'side');
    // the glow under each air pocket rides in the same draw call: a short, wide, soft column of bounced light
    const glow = this.air.map((p) => {
      const c = _a.copy(p.center).applyMatrix4(this.matLocal);
      return { pos: [c.x, c.y - 0.02, c.z], dir: this.upLocal.clone().negate().toArray(), radius: Math.min(p.max.x - p.min.x, p.max.z - p.min.z) * 0.46, length: 2.6, kind: 'air' };
    });
    const all = list.concat(glow), n = all.length;
    const base = new THREE.PlaneGeometry(2, 1, 1, 8);
    base.translate(0, 0.5, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index; g.setAttribute('position', base.attributes.position);
    const top = new Float32Array(n * 3), dir = new Float32Array(n * 4), par = new Float32Array(n * 4);
    const rnd = mulberry32(this.seed ^ 0x5a17);
    all.forEach((s, i) => {
      top.set(s.pos, i * 3);
      dir.set([s.dir[0], s.dir[1], s.dir[2], s.length], i * 4);
      par.set([s.radius, s.kind === 'air' ? 0.5 : KIND_I[s.kind] ?? 0.3, rnd(), s.kind === 'air' ? 1 : 0], i * 4);
    });
    g.setAttribute('aTop', new THREE.InstancedBufferAttribute(top, 3));
    g.setAttribute('aDir', new THREE.InstancedBufferAttribute(dir, 4));
    g.setAttribute('aPar', new THREE.InstancedBufferAttribute(par, 4));
    g.instanceCount = n;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(-0.5, 8, 2), 48);
    const Un = this.uniforms;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: U.uTime, uColor: Un.uShaftColor, uI: Un.uShaftI, uAmb: Un.uAmb, uDim: Un.uDim, uFogK: Un.uFogK, uIndoor: Un.uIndoor, uAxisZ: { value: new THREE.Vector3(0, 0, 1).applyMatrix4(this.rotWorld) }, uDepth: { value: this.depthTex }, uSoft: { value: this.depthTex ? 1 : 0 }, uWkIVP: U.uInvViewProj, uWkRes: U.uInvRes },
      vertexShader: /* glsl */ `
        attribute vec3 aTop; attribute vec4 aDir; attribute vec4 aPar;
        varying vec2 vUv; varying vec3 vW; varying vec3 vTop; varying vec3 vAxis; varying vec4 vPar; varying float vEnd; varying float vLen;
        void main(){
          vec3 axis = normalize(mat3(modelMatrix) * aDir.xyz);
          vec3 top = (modelMatrix * vec4(aTop, 1.0)).xyz;
          vec3 p0 = top + axis * (position.y * aDir.w);
          vec3 toCam = normalize(cameraPosition - p0);
          vec3 side = cross(axis, toCam);
          float sl = length(side);
          side /= max(sl, 1e-4);
          // a beam of sun spreads a little as it goes; the glow under a pocket spreads a lot
          float rad = aPar.x * (1.0 + position.y * mix(0.035 * aDir.w, 0.9, aPar.w)) * 1.25;
          vec3 wp = p0 + side * (position.x * rad);
          vUv = vec2(position.x, position.y); vW = wp; vTop = top; vAxis = axis; vPar = aPar; vEnd = sl; vLen = aDir.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uColor; uniform float uI; uniform vec3 uAmb; uniform float uDim; uniform float uFogK; uniform float uIndoor; uniform vec3 uAxisZ;
        uniform sampler2D uDepth; uniform float uSoft; uniform mat4 uWkIVP; uniform vec2 uWkRes;
        varying vec2 vUv; varying vec3 vW; varying vec3 vTop; varying vec3 vAxis; varying vec4 vPar; varying float vEnd; varying float vLen;
        ${GLSL_NOISE}
        void main(){
          float u = vUv.x, t = vUv.y;
          // how much lit water the eye looks through at this distance from the axis
          float chord = pow(max(1.0 - u * u, 0.0), 1.4);
          // the beam in its own space: a and b across it, s along it
          vec3 q = vW - vTop;
          vec3 e2 = normalize(cross(vAxis, uAxisZ));
          float a = dot(q, uAxisZ), b = dot(q, e2), s = dot(q, vAxis);
          float fr = 2.2 / max(vPar.x, 0.2);
          float n = vnoise(vec2(a, b) * fr + vec2(vPar.z * 31.0, s * 0.05 + uTime * 0.05));
          n = n * 0.65 + 0.35 * vnoise(vec2(a - b, a + b) * fr * 2.3 + vec2(uTime * 0.11, vPar.z * 9.0 - s * 0.08));
          // (a hatch throws a beam full of streaks; a tear in the side, or the glow under a pocket, a calmer one)
          float streak = mix(mix(0.25 + 1.3 * n * n, 0.6 + 0.6 * n, step(vPar.y, 0.7) * step(0.5, vPar.y)), 0.85 + 0.3 * n, vPar.w);
          // strongest under the opening, thinning with the water it crosses, gone before it lands
          float along = smoothstep(0.0, 0.5 / max(vLen, 0.5), t) * (1.0 - smoothstep(0.7, 1.0, t)) * exp(-t * mix(1.1, 2.2, vPar.w));
          float flick = 0.86 + 0.14 * sin(uTime * (0.5 + vPar.z) + vPar.z * 40.0);
          float cd = distance(cameraPosition, vW);
          float fade = smoothstep(0.06, 0.4, vEnd) * smoothstep(0.35, 2.2, cd) * exp(-cd * uFogK) * mix(mix(0.3, 1.0, smoothstep(26.0, 9.0, cd)) * (0.4 + 0.6 * uIndoor), smoothstep(20.0, 9.0, cd), vPar.w);
          vec3 col = mix(uColor * uI, uAmb * 1.6, vPar.w);
          if (uSoft > 0.5) {
            // no hard line where the beam meets a plate: it thins out over the last half unit in front of it
            vec2 suv = gl_FragCoord.xy * uWkRes;
            vec4 sw = uWkIVP * vec4(suv * 2.0 - 1.0, texture2D(uDepth, suv).r * 2.0 - 1.0, 1.0);
            fade *= smoothstep(0.0, 0.6, distance(cameraPosition, sw.xyz / sw.w) - cd);
          }
          float k = chord * streak * along * flick * fade * vPar.y * uDim;
          gl_FragColor = vec4(col * k, k);
        }`,
    });
    const mesh = (this.shafts = new THREE.Mesh(g, mat));
    mesh.renderOrder = 7;
    this.root.add(mesh);
  }

  // ---------------------------------------------------------------- silt motes and pocket bubbles
  // One cloud of points. Motes hang in the rooms and are all but invisible until they drift into a beam of sun;
  // a few bubbles rise under each air pocket, so a pocket can be found from across a dark room.
  buildMotes(data, id) {
    const rnd = mulberry32(this.seed ^ 0x77e2);
    const nMote = id === 'high' ? 1700 : id === 'medium' ? 900 : 0;
    const perPocket = id === 'low' ? 6 : 10;
    const n = nMote + this.air.length * perPocket;
    const pos = new Float32Array(n * 3), par = new Float32Array(n * 4);
    const beams = data.shafts.filter((s) => s.kind === 'hatch' || s.kind === 'side');
    const bw = beams.map((s) => s.radius * s.radius * s.length), bsum = bw.reduce((a, b) => a + b, 0);
    const rooms = data.rooms.filter((r) => !/tunnel/.test(r.name));
    const rw = rooms.map((r) => (r.max[0] - r.min[0]) * (r.max[1] - r.min[1]) * (r.max[2] - r.min[2])), rsum = rw.reduce((a, b) => a + b, 0);
    const pickW = (w, sum) => { let t = rnd() * sum; for (let i = 0; i < w.length; i++) { t -= w[i]; if (t <= 0) return i; } return w.length - 1; };
    let k = 0;
    for (let i = 0; i < nMote; i++, k++) {
      if (rnd() < 0.5) {
        // in and around a beam
        const s = beams[pickW(bw, bsum)], t = rnd() * s.length, a = rnd() * 6.283, rr = Math.sqrt(rnd()) * s.radius * 1.5;
        _a.fromArray(s.dir); _b.set(0, 0, 1); _c.crossVectors(_a, _b).normalize();
        _d.fromArray(s.pos).addScaledVector(_a, t).addScaledVector(_b, Math.cos(a) * rr).addScaledVector(_c, Math.sin(a) * rr);
      } else {
        const r = rooms[pickW(rw, rsum)];
        _d.set(lerp(r.min[0], r.max[0], rnd()), lerp(r.min[1], r.max[1], rnd()), lerp(r.min[2], r.max[2], rnd()));
      }
      pos.set([_d.x, _d.y, _d.z], k * 3);
      // (a few large flakes among much fine dust)
      par.set([rnd(), 0, 0.35 + 1.5 * Math.pow(rnd(), 3), rnd()], k * 4);
    }
    for (const p of this.air) for (let i = 0; i < perPocket; i++, k++) {
      const x = lerp(p.min.x + 0.4, p.max.x - 0.4, rnd()), z = lerp(p.min.z + 0.4, p.max.z - 0.4, rnd());
      // (stored at the surface: the shader lets each one climb the last stretch up to it, again and again)
      pos.set([x, p.h + x * this.tanList, z], k * 3);
      par.set([rnd(), 1, 0.7 + rnd() * 0.8, rnd()], k * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aPar', new THREE.BufferAttribute(par, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(-0.5, 8, 2), 48);
    const Un = this.uniforms;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: U.uTime, uColor: Un.uShaftColor, uI: Un.uShaftI, uAmb: Un.uAmb, uDim: Un.uDim, uFogK: Un.uFogK, uBeamA: { value: Un.uBeamA.value.slice(0, 7) }, uBeamB: { value: Un.uBeamB.value.slice(0, 7) }, uUp: { value: this.upLocal }, uPx: { value: 900 } },
      vertexShader: /* glsl */ `
        uniform float uTime; uniform vec3 uUp; uniform float uPx;
        attribute vec4 aPar; varying float vK; varying float vBubble; varying float vLit;
        ${GLSL_BEAMS(7)}
        void main(){
          vec3 p = position;
          float sd = aPar.x, ph = aPar.w * 6.283;
          float size;
          if (aPar.y > 0.5) {
            // a bubble: climbs the last two and a half units to the pocket's surface and is gone
            float c = fract(uTime * (0.16 + 0.1 * sd) + aPar.w);
            p -= uUp * (1.0 - c) * 2.5;
            p.x += sin(uTime * 3.1 + ph) * 0.05; p.z += cos(uTime * 2.6 + ph * 1.7) * 0.05;
            vK = smoothstep(0.0, 0.12, c) * (1.0 - smoothstep(0.93, 1.0, c)) * 0.9;
            size = 0.035 + 0.045 * sd;
            vLit = 1.0;
          } else {
            // a mote: hangs, wanders a hand's width, sinks too slowly to see
            p += vec3(sin(uTime * 0.11 + ph), sin(uTime * 0.07 + ph * 2.1) * 0.6, cos(uTime * 0.09 + ph * 1.3)) * 0.35;
            vK = 1.0;
            size = 0.012 + 0.02 * sd;
          }
          vec4 w = modelMatrix * vec4(p, 1.0);
          if (aPar.y < 0.5) { vec3 bd; vLit = 0.05 + wkBeam(w.xyz, 0.0, bd); }
          vec4 mv = viewMatrix * w;
          float d = -mv.z;
          gl_PointSize = clamp(size * aPar.z * uPx / max(d, 0.1), 1.0, 22.0);
          vK *= smoothstep(0.25, 1.2, d) * smoothstep(30.0, 12.0, d);
          vBubble = aPar.y;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uI; uniform vec3 uAmb; uniform float uDim;
        varying float vK; varying float vBubble; varying float vLit;
        void main(){
          vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;
          float a;
          vec3 col;
          if (vBubble > 0.5) {
            float ring = smoothstep(0.5, 0.42, d) * (0.25 + 0.75 * smoothstep(0.22, 0.46, d));
            float hl = smoothstep(0.15, 0.0, length(c - vec2(-0.13, -0.14)));
            a = (ring * 0.6 + hl) * vK; col = uAmb * 2.2 + 0.05;
          } else {
            a = smoothstep(0.5, 0.0, d) * vK * vLit; col = uColor * uI * 0.9 * uDim + uAmb * 0.15;
          }
          gl_FragColor = vec4(col * a, a);
        }`,
    });
    const pts = (this.motes = new THREE.Points(g, mat));
    pts.renderOrder = 8;
    this.root.add(pts);
  }

  // ---------------------------------------------------------------- what hangs from the deckheads
  // Rusticles in twos and threes, and a few dead cables, under the ceilings of the rooms. Small things of a known
  // size are what tell the eye how big a room is. They hang plumb in the world, not square to the listing ship.
  buildHangers(data, id) {
    const want = id === 'high' ? 120 : id === 'medium' ? 60 : 0;
    if (!want || !this.steelMat) return;
    const rnd = mulberry32(this.seed ^ 0x2c1b);
    const g = new THREE.ConeGeometry(1, 1, 5, 2, true);
    g.rotateX(Math.PI); g.translate(0, -0.5, 0); // root at y = 0, tip one unit below
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) { col[i] = 0.05; col[i + 2] = 0.12; } // COLOR_0 as the hull has it: indoors, no silt, a little growth
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const rooms = data.rooms.filter((r) => !/tunnel|hatch/.test(r.name));
    const area = rooms.map((r) => (r.max[0] - r.min[0]) * (r.max[2] - r.min[2])), sum = area.reduce((a, b) => a + b, 0);
    const im = new THREE.InstancedMesh(g, this.steelMat, want);
    const down = this.upLocal.clone().negate();
    _q.setFromUnitVectors(UP, this.upLocal);
    let n = 0;
    for (let tries = 0; tries < want * 12 && n < want; tries++) {
      let t = rnd() * sum, k = 0;
      while (k < rooms.length - 1 && (t -= area[k]) > 0) k++;
      const r = rooms[k];
      const x = lerp(r.min[0] + 0.5, r.max[0] - 0.5, rnd()), z = lerp(r.min[2] + 0.5, r.max[2] - 0.5, rnd());
      // the ceiling over this spot, if there is one (under an open hatch there is not)
      _a.set(x, r.max[1] - 1.3, z); _b.set(x, r.max[1] + 0.6, z);
      const hit = this._segment(_a, _b, 0);
      if (hit >= 1 || hit <= 0) continue;
      const top = _c.set(x, _a.y + hit * 1.9 - 0.01, z);
      const cable = rnd() < 0.12;
      for (let j = 0, m = cable ? 1 : 1 + Math.floor(rnd() * 3); j < m && n < want; j++) {
        _a.copy(top); _a.x += (rnd() - 0.5) * 0.35 * j; _a.z += (rnd() - 0.5) * 0.35 * j;
        let len = cable ? 1.4 + rnd() * 2.2 : 0.22 + 0.75 * rnd() * rnd();
        // (never through whatever stands under it)
        len *= Math.min(1, this._segment(_d.copy(_a).addScaledVector(down, 0.08), _b.copy(_a).addScaledVector(down, len + 0.3), 0) * 0.95);
        if (len < 0.15) continue;
        const w = cable ? 0.022 : 0.03 + 0.05 * rnd();
        _q2.setFromAxisAngle(UP, rnd() * 6.283);
        _m.compose(_a, _q2.premultiply(_q), _s.set(w, len, w * (0.7 + 0.6 * rnd())));
        im.setMatrixAt(n++, _m);
      }
    }
    im.count = n;
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = false; im.receiveShadow = true; im.userData.shadowDone = true;
    im.renderOrder = 2;
    this.root.add(im);
    this.hangers = im;
  }

  // ---------------------------------------------------------------- growth
  buildGrowth(data, kit, id) {
    const rnd = mulberry32(this.seed ^ 0x9e37);
    const keep = id === 'high' ? 1 : id === 'medium' ? 0.6 : 0.3;
    const budget = id === 'high' ? 215000 : id === 'medium' ? 125000 : 60000;
    const up = this.upLocal;
    const triOf = (name) => { const g = kit[name].geometry; return g.index ? g.index.count / 3 : g.attributes.position.count / 3; };
    // choose a species for every anchor, the best spots first
    let picks = [];
    for (const a of data.growth) {
      let name = pickGrowth(a, rnd);
      if (!kit[name] || (id === 'low' && KIT[name][1] === 'glass')) name = 'sponge_encrusting_orange';
      if (kit[name]) picks.push({ a, name, pri: rnd() * (0.4 + a.lit) * (0.5 + Math.min(a.size, 1)) });
    }
    picks.sort((p, q) => q.pri - p.pri);
    picks = picks.slice(0, Math.round(picks.length * keep));
    // the heavy meshes are rationed, and when the triangle budget runs out the least of the lit anchors
    // get a tuft of algae instead (the dim ones go bare)
    const CAP = { sea_fan_purple: [14, 'sea_plume'], sponge_barrel: [4, 'sponge_tube_yellow'], anemone_giant: [6, 'algae_red'], tunicate_cluster: [6, 'sponge_encrusting_orange'] };
    const used = {};
    for (const p of picks) { const c = CAP[p.name]; if (c && (used[p.name] = (used[p.name] || 0) + 1) > c[0] && kit[c[1]]) p.name = c[1]; }
    let tris = picks.reduce((t, p) => t + triOf(p.name), 0);
    for (let i = picks.length - 1, k = 0; i >= 0 && tris > budget; i--) {
      const p = picks[i], t = triOf(p.name);
      if (t < 400) continue;
      const alt = p.a.lit >= 0.35 ? (k++ % 3 === 2 ? 'algae_halimeda' : 'algae_red') : null;
      tris -= t;
      if (alt && kit[alt]) { p.name = alt; tris += triOf(alt); } else p.name = null;
    }
    this.growthTris = tris;
    const items = [];
    for (const p of picks) {
      if (!p.name) continue;
      const a = p.a, name = p.name;
      const [span, , , outward] = KIT[name];
      // an anchor's size is the room it has: a small one gets a young colony, never a squeezed giant
      const sc = clamp(a.size / (span * M), 0.45, 1.15) * M * (0.85 + rnd() * 0.3);
      const pos = new THREE.Vector3().fromArray(a.pos);
      const k = this.settle(pos.x, pos.y, pos.z);
      if (k) pos.addScaledVector(up, k);
      const nrm = new THREE.Vector3().fromArray(a.normal).normalize();
      // on a wall the tall ones grow out and then up toward the light
      const axis = outward && nrm.dot(up) < 0.7 ? nrm.clone().multiplyScalar(0.4).add(up).normalize() : nrm.clone();
      items.push({ a, name, pos, nrm, axis, sc, roll: rnd() * Math.PI * 2, hue: rnd(), ph: rnd() });
    }
    const mats = {};
    const matFor = (name, src) => {
      const [, kind, sway] = KIT[name];
      const key = kind + sway.toFixed(3);
      return mats[key] || (mats[key] = growthMaterial(src, key, { cutout: kind === 'cut' || kind === 'green', glass: kind === 'glass', sway }));
    };
    const byName = {};
    for (const it of items) (byName[it.name] || (byName[it.name] = [])).push(it);
    const col = new THREE.Color();
    this.growth = [];
    for (const [name, list] of Object.entries(byName)) {
      const src = kit[name];
      // (the kit's buffers are shared; only the per-instance light is ours)
      const g = new THREE.BufferGeometry();
      g.setIndex(src.geometry.index);
      for (const k of Object.keys(src.geometry.attributes)) g.setAttribute(k, src.geometry.attributes[k]);
      const lit = new Float32Array(list.length * 2);
      const im = new THREE.InstancedMesh(g, matFor(name, src.material), list.length);
      list.forEach((it, i) => {
        _q.setFromUnitVectors(UP, it.axis);
        _q2.setFromAxisAngle(UP, it.roll);
        _q.multiply(_q2);
        // (a little into the plate, so nothing shows a gap at its foot)
        _a.copy(it.pos).addScaledVector(it.nrm, -0.03);
        _m.compose(_a, _q, _s.setScalar(it.sc));
        im.setMatrixAt(i, _m);
        col.setHSL(0, 0, 0.78 + 0.3 * it.hue);
        im.setColorAt(i, col);
        lit[i * 2] = it.a.lit; lit[i * 2 + 1] = it.ph;
        this.growthAnchors.push({ pos: it.pos.clone().applyMatrix4(this.matWorld), normal: it.nrm.clone().applyMatrix4(this.rotWorld), kind: it.a.kind, size: it.a.size, lit: it.a.lit, mesh: name });
      });
      g.setAttribute('aLit', new THREE.InstancedBufferAttribute(lit, 2));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = false; im.receiveShadow = true; im.userData.shadowDone = true;
      this.root.add(im);
      this.growth.push(im);
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt, camPos) {
    if (!this.ready) return;
    const far = Math.hypot(camPos.x - SITE.x, camPos.z - SITE.z) > FAR;
    this.root.visible = !far;
    if (far) return;
    const Un = this.uniforms;
    // the shafts are made of the scene's own sunlight: they follow its color, its strength and the time of day
    const sun = this.sunLight, hemi = this.hemiLight;
    const low = smoothstep(0.1, 0.45, U.uSunDir.value.y);
    if (sun) { Un.uShaftColor.value.copy(sun.color); Un.uShaftI.value = sun.intensity * low * 2.4; }
    else { Un.uShaftColor.value.copy(U.uSunColor.value); Un.uShaftI.value = low * 1.6; }
    if (hemi) Un.uAmb.value.copy(hemi.color).multiplyScalar(hemi.intensity * 0.5);
    if (this.scene.fog && this.scene.fog.density) Un.uFogK.value = this.scene.fog.density * 2.2;
    // indoors the water has no daylight in it to scatter
    const room = this.roomAt(camPos) || this.roomAt(camPos, 0.7);
    this.indoor += ((room ? 1 : 0) - this.indoor) * Math.min(1, dt * 4);
    this.darkness += ((room ? room.dark : 0) - this.darkness) * Math.min(1, dt * 3);
    Un.uInside.value = clamp(this.indoor * 0.72 + this.darkness * 0.42, 0, 1);
    Un.uIndoor.value = this.indoor;
    // from outside the shell hides the rooms, from inside the rooms hide the shell: the one in front draws first,
    // so the plates behind it are rejected before they are shaded
    if (this.hullMesh && this.innerMesh) { const inn = this.indoor > 0.5; this.hullMesh.renderOrder = inn ? 1 : 0; this.innerMesh.renderOrder = inn ? 0 : 1; }
  }

  // ---------------------------------------------------------------- checks (debug only; see tools/notes/wreck-game.md)
  // Sweeps a sphere along every nav link and from seeded random points in the rooms, swims every room's way to air
  // and to open water with the collision on, and tries the sealed door. Returns the counts.
  selfTest(radius = 1.2, speed = 12, dt = 1 / 30, samples = 2000) {
    const V = (v) => v.clone().applyMatrix4(this.matWorld), Lc = (v) => v.clone().applyMatrix4(this.matLocal);
    const rnd = mulberry32(this.seed ^ 0x51f7), wasDoor = this.door;
    const out = { radius, speed, dt, links: 0, linkBlocked: 0, linkTouched: 0, random: 0, tooTight: 0, endInSolid: 0, tunneled: 0, leakedIntoSealed: 0, air: {}, airFail: [], exitFail: [], longestAir: 0, longestExit: 0 };
    const pos = new THREE.Vector3(), prev = new THREE.Vector3(), vel = new THREE.Vector3();
    const stepTo = (target, sp) => {
      vel.copy(target).sub(pos).normalize().multiplyScalar(sp);
      prev.copy(pos); pos.addScaledVector(vel, dt);
      // (the seabed, as the player has it)
      pos.y = Math.max(pos.y, groundHeight(pos.x, pos.z) + radius * 0.7);
      const hit = this.collide(pos, radius, vel, prev);
      const a = Lc(prev), b = Lc(pos);
      if (!this._free(b, radius - 0.05)) out.endInSolid++;
      if (this._segment(a, b, 0) < 1) out.tunneled++;
      return hit;
    };
    const swim = (path, sp, tol) => {
      for (const wp of path) for (let i = 0; i < 600; i++) { if (pos.distanceTo(wp) < (wp === path[path.length - 1] ? tol : 0.5)) break; stepTo(wp, sp); if (i === 599) return false; }
      return true;
    };
    for (const open of [0, 1]) {
      this.setDoor(open);
      for (const n of this.nodes) for (const [m] of open ? n.gated : n.adj) {
        if (m < n.id) continue;
        out.links++;
        pos.copy(n.pos);
        let touched = false, ok = false;
        for (let i = 0; i < 400 && !ok; i++) { if (stepTo(this.nodes[m].pos, speed)) touched = true; ok = pos.distanceTo(this.nodes[m].pos) < 0.45; }
        if (!ok) out.linkBlocked++;
        if (touched) out.linkTouched++;
      }
    }
    this.setDoor(0);
    const sealed = this.rooms.find((r) => r.name === 'captains_cabin');
    const inSealed = (p) => { const l = Lc(p); return l.x > sealed.min.x + 0.3 && l.x < sealed.max.x && l.y > sealed.min.y && l.y < sealed.max.y && l.z > sealed.min.z && l.z < sealed.max.z; };
    for (let i = 0; i < samples; i++) {
      const r = this.rooms[Math.floor(rnd() * this.rooms.length)];
      const l = new THREE.Vector3(lerp(r.min.x, r.max.x, rnd()), lerp(r.min.y, r.max.y, rnd()), lerp(r.min.z, r.max.z, rnd()));
      const dir = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
      pos.copy(V(l));
      this.collide(pos, radius, null);
      // (a crevice too tight for the sphere is not a place a swimmer can be: nothing to test there)
      if (!this._free(Lc(pos), radius - 0.05)) { out.tooTight++; continue; }
      out.random++;
      const from = inSealed(pos), far = pos.clone().addScaledVector(dir, 40);
      for (let k = 0; k < 45; k++) stepTo(far, speed);
      if (!from && inSealed(pos)) out.leakedIntoSealed++;
    }
    // the sealed cabin: pushed at from the chart room, door closed and then open
    const pushDoor = () => { pos.copy(V(new THREE.Vector3(-2.2, 11, -5.5))); const t = V(new THREE.Vector3(3, 11, -5.5)); for (let k = 0; k < 120; k++) stepTo(t, 6); return Lc(pos).x; };
    out.doorClosedX = +pushDoor().toFixed(2);
    this.setDoor(1); out.doorOpenX = +pushDoor().toFixed(2);
    // never stuck: every room's way to air and to open water, swum with the collision on
    for (const open of [0, 1]) {
      this.setDoor(open);
      for (const r of this.rooms) {
        if (r.name === 'captains_cabin' && !open) continue;
        const start = r.center.clone();
        this.collide(start, radius, null);
        const a = this.nearestAir(start), e = this.nearestExit(start);
        pos.copy(start);
        if (!a || !swim(a.path, 6, 1.3) || !this.airAt(pos)) out.airFail.push(r.name + (open ? ' (open)' : ''));
        else { out.longestAir = Math.max(out.longestAir, +a.dist.toFixed(1)); out.air[a.pocket] = (out.air[a.pocket] || 0) + 1; }
        pos.copy(start);
        if (!e || !swim(e.path, 6, 0.6)) out.exitFail.push(r.name + (open ? ' (open)' : ''));
        else out.longestExit = Math.max(out.longestExit, +e.dist.toFixed(1));
      }
    }
    this.setDoor(wasDoor);
    return out;
  }

  // Capture spots in ship space (bench.js): fills a spot's world position and heading from `wreck: { at, look }`.
  spot(S) {
    if (!this.ready || !S.wreck) return S;
    const at = _a.fromArray(S.wreck.at).applyMatrix4(this.matWorld), look = _b.fromArray(S.wreck.look).applyMatrix4(this.matWorld);
    S.pos = at.toArray();
    S.yaw = Math.atan2(look.x - at.x, look.z - at.z);
    S.pitch = Math.atan2(look.y - at.y, Math.hypot(look.x - at.x, look.z - at.z));
    return S;
  }
}
