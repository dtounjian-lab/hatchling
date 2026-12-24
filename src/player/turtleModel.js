// Procedural sea turtle: geometry, species shaders, rig and flipper poses.
// Shared by the player, the mate, the title turtle and the instanced crowd.
import * as THREE from 'three';
import { std, phys } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { speciesColors } from '../species.js';
import { lerp, smoothstep, TAU } from '../core/util.js';

// ---------------------------------------------------------------- assets
// Parts sculpted and baked in Blender (tools/blender/turtle_parts.py): each sits in the unit
// space the rig expects, with a tangent normal map and a mask map
//   shells   R seam between scutes, G per-scute shade, B ambient occlusion, A keel knobs (leatherback: ridge stripes)
//   skin     R seam between scales, G per-scale shade, B ambient occlusion, A beak (heads) or pale edge (flippers)
// Species color is applied here from those masks, so one set of maps serves every palette and age.
const SHELL_IDS = ['loggerhead', 'green', 'leatherback', 'hawksbill', 'kemps'];
const SKIN_PARTS = ['body', 'head_normal', 'head_hooked', 'flipper_front', 'flipper_rear'];
const T = { geo: null, tex: {}, loading: {} };
// eye sockets of the sculpted heads, in head unit space: [center x, y, z, radius]
export const EYE = { normal: [0.3497, 0.3551, 0.3071, 0.3], hooked: [0.3278, 0.3799, 0.2453, 0.28] };

function blank(r, g, b, a) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.needsUpdate = true;
  return t;
}
// Each part has a slot: flat stand-in maps until the real ones arrive, then every material
// that uses the part is pointed at them (no recompiles: the samplers are already bound).
function slot(part) {
  if (!T.tex[part]) T.tex[part] = { nor: blank(128, 128, 255, 255), mskU: { value: blank(0, 128, 255, 0) }, mats: [] };
  return T.tex[part];
}
// Fetch a part's maps. Safe to call again; resolves when both are in.
export function loadTurtlePart(part) {
  if (T.loading[part]) return T.loading[part];
  const s = slot(part);
  const one = async (k) => {
    const url = `${import.meta.env.BASE_URL || '/'}assets/tex/turtle/${part}_${k}.webp`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('turtle map missing: ' + url);
    const t = new THREE.Texture(await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
    t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  };
  return (T.loading[part] = Promise.all([one('nor'), one('msk')]).then(([nor, msk]) => {
    s.nor = nor; s.mskU.value = msk;
    for (const m of s.mats) m.normalMap = nor;
  }).catch((e) => { console.warn(String(e)); }));
}
const shellPart = (id) => 'shell_' + (SHELL_IDS.includes(id) ? id : 'loggerhead');
const headPart = (type) => 'head_' + (type === 'hooked' ? 'hooked' : 'normal');
export function loadTurtleSpecies(sp) { return Promise.all([loadTurtlePart(shellPart(sp.id)), loadTurtlePart(headPart(sp.headType))]); }

// Mirror a +X side part to the -X side (a real mirrored copy: instanced crowds cannot flip winding per instance).
function mirrorX(g) {
  const m = g.clone();
  for (const k of ['position', 'normal']) { const a = m.attributes[k]; for (let i = 0; i < a.count; i++) a.setX(i, -a.getX(i)); a.needsUpdate = true; }
  const idx = m.index.array;
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = t; }
  m.index.needsUpdate = true;
  return m;
}

// Load the geometry and the maps needed for the first turtle on screen. Everything else streams in on demand.
export async function loadTurtle(firstSpecies) {
  const M = await Assets.meshes('turtle_parts');
  const get = (name) => {
    const g = M[name].geometry;
    g.deleteAttribute('tangent'); // derivative tangent frames survive mirroring
    if (!g.attributes.uv1) g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.computeBoundingSphere();
    return g;
  };
  const set = (lod) => {
    const n = (k) => get(k + lod);
    const o = { shells: {}, heads: { normal: n('head_normal'), hooked: n('head_hooked') }, body: n('body'), eye: n('eye'), ffR: n('flipper_front'), rfR: n('flipper_rear'), tail: n('tail') };
    for (const id of SHELL_IDS) o.shells[id] = n('shell_' + id);
    o.ffL = mirrorX(o.ffR); o.rfL = mirrorX(o.rfR);
    return o;
  };
  T.geo = { full: set(''), lod: set('_lod1') };
  for (const p of [...SHELL_IDS.map((i) => 'shell_' + i), ...SKIN_PARTS]) slot(p);
  await Promise.all([loadTurtlePart('body'), loadTurtlePart('flipper_front'), loadTurtlePart('flipper_rear'), loadTurtleSpecies(firstSpecies)]);
}
export function turtleGeos(lod = false) { return lod ? T.geo.lod : T.geo.full; }

// ---------------------------------------------------------------- shaders
const UV_VERT_HEAD = /* glsl */ `
  #ifndef USE_UV1
    attribute vec2 uv1;
  #endif
  varying vec2 vTUv; varying vec2 vTUv1;
`;
const UV_VERT = 'vTUv = uv; vTUv1 = uv1;';
// Backlight: with the sun (or the moon) low behind her, light wraps the edge of her shell and skin, the fine
// roughness of scute and scale scattering it toward the lens. Without it she is a black cut-out against the sand.
const RIM_BACK = /* glsl */ `
  {
    vec3 Vr = normalize(cameraPosition - vWPos), Lr = normalize(uSunDir), Nr = normalize(vWNrm);
    float edge = pow(1.0 - max(dot(Nr, Vr), 0.0), 3.0);
    float behind = pow(max(dot(-Vr, Lr), 0.0), 2.0) * smoothstep(-0.05, 0.02, Lr.y);
    totalEmissiveRadiance += uSunColor * edge * behind * 0.085 * csT * max(dot(Nr, Lr) * 0.5 + 0.5, 0.0);
  }
`;
// grains of sand stuck to her while she is dry (x: how sandy this part gets)
const GLSL_SANDY = /* glsl */ `
  // (three rotated octaves: value noise alone shows its grid as blocky patches when it is this close to the lens)
  float sdn(vec2 p){ return vnoise(p) * 0.5 + vnoise(mat2(0.8, -0.6, 0.6, 0.8) * p * 2.03 + 3.1) * 0.3 + vnoise(mat2(0.6, 0.8, -0.8, 0.6) * p * 4.1 + 7.7) * 0.2; }
  float sandStuck(vec3 p, float bias, float wet){
    // dry sand clings as a soft dusting, heaviest in the seams, on the low flanks and on the flippers
    float clump = (sdn(p.xz * 5.0 + 1.7) + sdn(p.xy * 6.0 + 5.1) + sdn(p.zy * 7.0)) / 3.0;
    float grain = (sdn(p.xz * 44.0) + sdn(p.xy * 39.0 + 3.3) + sdn(p.zy * 47.0 + 7.7)) / 3.0;
    float m = smoothstep(0.46 - bias, 0.7 - bias * 0.6, clump);
    return (1.0 - wet) * m * (0.3 + 0.7 * smoothstep(0.42, 0.6, grain));
  }
`;

function shellMaterial(id, instanced, wet) {
  const part = shellPart(id), tx = slot(part);
  const u = instanced
    ? { uMsk: tx.mskU, uGlow: { value: 0 }, uWet: wet }
    : {
      uMsk: tx.mskU, uColA: { value: new THREE.Color() }, uColB: { value: new THREE.Color() }, uColC: { value: new THREE.Color() },
      uPat: { value: new THREE.Vector2() }, uGlow: { value: 0 }, uWet: wet,
    };
  const vHead = instanced
    ? 'attribute vec3 aColA; attribute vec3 aColB; attribute vec3 aColC; attribute vec2 aPat;'
    : 'uniform vec3 uColA; uniform vec3 uColB; uniform vec3 uColC; uniform vec2 uPat;';
  const vAssign = instanced
    ? 'vColA = aColA; vColB = aColB; vColC = aColC; vPat = aPat;'
    : 'vColA = uColA; vColB = uColB; vColC = uColC; vPat = uPat;';
  // keratin scutes: matte and dusty when dry, glossy under a film of seawater
  return tx.mats[tx.mats.push(phys(
    { roughness: 0.7, metalness: 0.0, clearcoat: 0.35, clearcoatRoughness: 0.32, normalMap: tx.nor, specularIntensity: 0.45 },
    {
      key: 'shell2' + (instanced ? 'I' : 'S'),
      uniforms: u,
      rim: 0.05,
      caustics: 1.0,
      vertexHead: vHead + UV_VERT_HEAD + 'uniform sampler2D uMsk; varying vec3 vColA; varying vec3 vColB; varying vec3 vColC; varying vec2 vPat;',
      // a hatchling's scutes are keeled: small knobs down the spine and the flanks, worn smooth with age
      vertexTransform: vAssign + UV_VERT + `
        if (!(vPat.x > 1.5 && vPat.x < 2.5)) {
          float knob = texture2D(uMsk, uv).a * (1.0 - smoothstep(0.08, 0.55, vPat.y));
          transformed += normalize(objectNormal) * knob * 0.075;
        }`,
      fragHead: 'uniform sampler2D uMsk; uniform float uGlow; uniform float uWet; varying vec2 vTUv; varying vec2 vTUv1; varying vec3 vColA; varying vec3 vColB; varying vec3 vColC; varying vec2 vPat; float gTurtleAO = 1.0; float gSandy = 0.0;' + GLSL_SANDY,
      // (wet, the film of water gives the sheen: the scute itself stays fairly rough, or every groove draws a bright line)
      fragRoughness: 'roughnessFactor = mix(0.97, mix(0.6, 0.8, smoothstep(0.08, 0.55, vPat.y)), uWet); roughnessFactor = mix(roughnessFactor, 1.0, gSandy);',
      fragDiffuse: /* glsl */ `
        {
          vec4 mk = texture2D(uMsk, vTUv);
          float ring = vTUv1.x * 3.0; // 0 at the crown, 1 at the margin, above 1 underneath
          float pat = vPat.x, young = 1.0 - smoothstep(0.08, 0.55, vPat.y);
          bool leather = pat > 1.5 && pat < 2.5;
          float kPlate = pat < 0.5 ? 0.55 : pat < 1.5 ? 0.5 : pat < 2.5 ? 0.6 : pat < 3.5 ? 0.9 : 0.3;
          // (a hatchling's scutes are nearly one dark tone: the pattern and the pale seams come in with age)
          vec3 col = mix(vColA, vColB, mk.g * kPlate * (1.0 - 0.45 * young));
          vec3 seamCol = (pat < 0.5 || (pat > 2.5 && pat < 3.5)) ? vColB * 1.15 : leather ? vColA * 0.8 : vColA * 0.45;
          seamCol = mix(seamCol, vColA * 0.62, young * (leather ? 0.0 : 1.0));
          col = mix(col, seamCol, mk.r * (pat < 0.5 ? 0.5 : leather ? 0.3 : 0.8) * (1.0 - 0.35 * young));
          // hatchlings: a slightly paler trim around the margin
          col = mix(col, mix(vColB, vColC, 0.3), smoothstep(0.965, 1.0, ring) * young * 0.5);
          // leatherback hatchlings: pale stripes along the seven ridges
          if (leather) col = mix(col, vColB, mk.a * (0.25 + 0.6 * young));
          // years at sea: the color is uneven from scute to scute, a film of algae settles toward the seams
          // and the rear, and a few barnacles take hold (none of it on a hatchling)
          {
            float mature = 1.0 - young;
            float an = sdn(vObj.xz * 2.3 + 4.0), an2 = sdn(vObj.xz * 8.0 + vObj.y * 5.0 + 9.0);
            col *= mix(1.0, 0.66 + 0.6 * an, mature * 0.85);
            float algae = smoothstep(0.5, 0.78, an2 * 0.55 + an * 0.3 + mk.r * 0.35) * (leather ? 0.25 : 1.0);
            col = mix(col, vec3(0.17, 0.2, 0.11), mature * algae * 0.5);
            float barn = smoothstep(0.8, 0.86, sdn(vObj.xz * 15.0 + 11.0)) * smoothstep(0.5, 0.72, sdn(vObj.xz * 1.6 + 2.0));
            col = mix(col, vec3(0.6, 0.58, 0.52), barn * mature * 0.75 * (leather ? 0.0 : 1.0));
          }
          // the plastron
          vec3 under = mix(vColC, vColC * 0.55, mk.r * 0.55);
          under = mix(under, vColC * 0.8, clamp((mk.g - 0.5) * 0.3, 0.0, 1.0));
          col = mix(col, under, smoothstep(1.0, 1.04, ring));
          // dry on the beach: sand settles in the seams and on the low flanks
          // (her back stays mostly its own dark self: the sand gathers toward the margin and in the seams)
          float sandy = sandStuck(vObj, -0.1 + 0.2 * mk.r + 0.34 * smoothstep(0.55, 1.0, ring), uWet);
          col = mix(col, vec3(0.52, 0.47, 0.38), sandy * 0.5);
          gSandy = sandy;
          gTurtleAO = mk.b;
          diffuseColor.rgb = col * mix(1.0, mk.b, 0.7);
        }
      `,
      fragAO: 'reflectedLight.indirectDiffuse *= gTurtleAO; reflectedLight.indirectSpecular *= gTurtleAO * gTurtleAO; { float dryK = mix(0.4, 1.0, uWet); reflectedLight.directSpecular *= dryK; reflectedLight.indirectSpecular *= dryK; }',
      fragEmissive: `
        ${RIM_BACK}
        // (the warmth of the eggs she carries: a hint under the shell, scaled to the light she is in)
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.42) * uGlow * (0.05 + 0.9 * smoothstep(0.0, -0.3, vObj.y)) * (0.75 + 0.25 * sin(uTime * 1.6)) * (0.1 + 0.9 * uDay);
      `,
    }
  )) - 1];
}

// kind: 0 head, 1 flipper, 2 body and tail
function skinMaterial(part, kind, instanced, wet, extra = {}) {
  const tx = slot(part);
  const u = instanced
    ? { uMsk: tx.mskU, uWet: wet }
    : { uMsk: tx.mskU, uSkinA: { value: new THREE.Color() }, uSkinB: { value: new THREE.Color() }, uSkinPat: { value: new THREE.Vector2() }, uWet: wet, ...extra };
  const vHead = instanced ? 'attribute vec3 aSkinA; attribute vec3 aSkinB; attribute vec2 aSkinPat;' : 'uniform vec3 uSkinA; uniform vec3 uSkinB; uniform vec2 uSkinPat;';
  const vAssign = instanced ? 'vSkinA = aSkinA; vSkinB = aSkinB; vSkinPat = aSkinPat;' : 'vSkinA = uSkinA; vSkinB = uSkinB; vSkinPat = uSkinPat;';
  // a flipper is not a board: the blade trails its own stroke (the player's own flippers only)
  const bend = kind === 1 && !instanced;
  return tx.mats[tx.mats.push(std(
    { roughness: 0.7, metalness: 0.0, normalMap: tx.nor },
    {
      key: 'skin2_' + kind + (instanced ? 'I' : 'S'),
      uniforms: u,
      rim: 0.05,
      caustics: 0.8,
      // light scattering under the skin: thin flipper edges glow when backlit
      translucency: kind === 1 ? 0.5 : 0.22,
      vertexHead: vHead + UV_VERT_HEAD + (bend ? 'uniform float uBend;' : '') + 'varying vec3 vSkinA; varying vec3 vSkinB; varying vec2 vSkinPat;',
      vertexTransform: vAssign + UV_VERT + (bend ? `
        { float t = clamp(abs(position.x), 0.0, 1.0); float k = t * t; transformed.y += uBend * k * 0.34; transformed.z -= abs(uBend) * k * 0.05; }` : ''),
      fragHead: 'uniform sampler2D uMsk; uniform float uWet; varying vec2 vTUv; varying vec3 vSkinA; varying vec3 vSkinB; varying vec2 vSkinPat; float gTurtleAO = 1.0; float gSeam = 0.0; float gSandy = 0.0;' + GLSL_SANDY,
      // (a hatchling's wet skin is satin, not glass: at her size a mirror finish turns every scale edge into a bright wire)
      fragRoughness: 'roughnessFactor = min(mix(0.96, mix(0.6, 0.4, smoothstep(0.08, 0.55, vSkinPat.y)), uWet) + gSeam * 0.08 + gSandy * 0.2, 1.0);',
      fragDiffuse: /* glsl */ `
        {
          vec4 mk = texture2D(uMsk, vTUv);
          float mature = smoothstep(0.08, 0.55, vSkinPat.y), young = 1.0 - mature;
          vec3 A = vSkinA, B = vSkinB;
          // (hatchling scales are nearly one tone; the pale seams come in with age)
          // (on a grown turtle the seams are paler than the scales, but not a net drawn over her: each scale
          // has its own shade and the seams are only a little lighter)
          vec3 col = mix(A * mix(0.84 - 0.12 * mature, 1.16 + 0.1 * mature, mk.g), mix(A, B, 0.35 + 0.3 * mature), mk.r * (0.07 + 0.43 * mature));
          // leatherback: smooth dark skin flecked with pale spots
          if (vSkinPat.x > 0.5) col = mix(A, B * 0.85, smoothstep(0.8, 0.86, mk.g) * 0.55);
          float under = 1.0 - smoothstep(${kind === 0 ? '-0.62, -0.24' : '-0.4, 0.02'}, vObj.y);
          vec3 pale = mix(B * 0.96, mix(B, A, 0.45), mk.r * 0.4);
          col = mix(col, pale, under * 0.92);
          ${kind === 2 ? 'col = mix(col, pale, 0.45);' : ''}
          ${kind === 0 ? 'col = mix(col, mix(A, vec3(0.42, 0.36, 0.27), 0.14 + 0.31 * mature) * 1.1, mk.a * 0.85);' : ''}
          ${kind === 1 ? 'col = mix(col, mix(B, vec3(0.92), 0.4 * mature), mk.a * (0.15 + 0.1 * young));' : ''}
          // dry on the beach she is dusted with sand, most of all on the flippers that throw it
          float sandy = sandStuck(vObj * ${kind === 1 ? '2.2' : '1.0'}, ${kind === 1 ? '0.06' : kind === 0 ? '-0.08' : '0.1'} + 0.2 * mk.r, uWet);
          col = mix(col, vec3(0.52, 0.47, 0.38), sandy * 0.55);
          gSandy = sandy;
          gTurtleAO = mk.b; gSeam = mk.r;
          diffuseColor.rgb = col * mix(1.0, mk.b, 0.7);
        }
      `,
      fragAO: 'reflectedLight.indirectDiffuse *= gTurtleAO; reflectedLight.indirectSpecular *= gTurtleAO * gTurtleAO; { float dryK = mix(0.4, 1.0, uWet); reflectedLight.directSpecular *= dryK; reflectedLight.indirectSpecular *= dryK; }',
      fragEmissive: `
        ${RIM_BACK}
        {
          vec3 Ls = normalize(uSunDir), nS = normalize(vWNrm);
          float wrap = max(0.0, dot(nS, Ls) * 0.5 + 0.5) - max(0.0, dot(nS, Ls));
          totalEmissiveRadiance += diffuseColor.rgb * uSunColor * vec3(1.0, 0.72, 0.58) * wrap * 0.16 * smoothstep(-0.05, 0.1, Ls.y) * csT;
        }
      `,
    }
  )) - 1];
}

// Eyes: deep, dark and wet. They mirror the sky, which is what makes her look alive.
function eyeMaterial(instanced) {
  return phys(
    { color: 0x0a0705, roughness: 0.1, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.6 },
    { key: 'eye2' + (instanced ? 'I' : 'S'), caustics: 0.2 }
  );
}

export const TURTLE_WET = { value: 1 }; // shared by the crowd (the player has its own)

export function makeTurtleMaterials(instanced) {
  const wet = instanced ? TURTLE_WET : { value: 1 };
  const shells = {};
  for (const id of SHELL_IDS) shells[id] = shellMaterial(id, instanced, wet);
  const bend = () => ({ uBend: { value: 0 } });
  return {
    shells,
    heads: { normal: skinMaterial('head_normal', 0, instanced, wet), hooked: skinMaterial('head_hooked', 0, instanced, wet) },
    body: skinMaterial('body', 2, instanced, wet),
    ff: instanced ? skinMaterial('flipper_front', 1, true, wet) : null,
    rf: instanced ? skinMaterial('flipper_rear', 1, true, wet) : null,
    ffR: instanced ? null : skinMaterial('flipper_front', 1, false, wet, bend()),
    ffL: instanced ? null : skinMaterial('flipper_front', 1, false, wet, bend()),
    rfR: instanced ? null : skinMaterial('flipper_rear', 1, false, wet, bend()),
    rfL: instanced ? null : skinMaterial('flipper_rear', 1, false, wet, bend()),
    eye: eyeMaterial(instanced),
    wet,
    // every skin material (they share the species colors)
    get skins() { return [this.heads.normal, this.heads.hooked, this.body, this.ff, this.rf, this.ffR, this.ffL, this.rfR, this.rfL].filter(Boolean); },
  };
}

// ---------------------------------------------------------------- rig
// Local transforms for each part at maturity m (0 hatchling .. 1 adult).
export function computeRig(m, shape) {
  const hs = lerp(1.42, 1.0, m) * shape.head;
  const es = lerp(1.8, 1.0, m);
  const fl = lerp(1.1, 1.0, m) * shape.flipper;
  const sw = shape.shellW, sl = shape.shellL;
  const headR = 0.105 * hs;
  const eyeR = 0.03 * es * Math.sqrt(shape.head);
  const r = {
    // (a grown turtle is low and streamlined: a tall shell reads as a limpet from behind)
    shell: { p: [0, 0.04, 0], s: [0.4 * sw, lerp(0.21, 0.158, m) * (shape.shellH ?? 1), 0.5 * sl] },
    // the head sits a little out from the shell on a short neck (pivot at the neck's base)
    head: { p: [0, 0.03 + 0.03 * (hs - 1), 0.5 * sl + headR * 1.05], s: [headR * 0.95 * (shape.headW ?? 1), headR * 0.88, headR * (1.1 + shape.snout)] },
    neck: { p: [0, 0.02 + 0.02 * (hs - 1), 0.5 * sl - headR * 0.15] },
    eye: { p: [headR * 0.5 * (shape.headW ?? 1), headR * 0.3, headR * 0.46], r: eyeR },
    hi: { p: [headR * 0.5 * (shape.headW ?? 1) + eyeR * 0.42, headR * 0.3 + eyeR * 0.5, headR * 0.46 + eyeR * 0.68], r: eyeR * 0.17 },
    // (thick: a hatchling's flippers are soft, fleshy paddles, an adult's are thin blades)
    ff: { p: [0.31 * sw, -0.005, 0.25 * sl], s: 0.52 * fl, thick: lerp(2.1, 1.0, smoothstep(0.0, 0.5, m)) },
    rf: { p: [0.21 * sw, -0.015, -0.37 * sl], s: 0.2 * lerp(1.1, 1.0, m), thick: lerp(2.4, 1.0, smoothstep(0.0, 0.5, m)) },
    tail: { p: [0, -0.012, -0.44 * sl], s: [lerp(0.02, 0.035, m), lerp(0.016, 0.028, m), lerp(0.05, 0.11, m)] },
  };
  return r;
}

// Flipper pose: returns Euler angles (twist, sweep, elev) for right-side front and rear flippers.
// Left side mirrors sweep and elev.
export function flipperPose(mode, phase, amp, glide, turn, sync, out) {
  const ph = phase * TAU;
  if (mode === 'land') {
    const pr = ph, pl = sync ? ph : ph + Math.PI;
    for (const [k, p] of [['R', pr], ['L', pl]]) {
      out['f' + k].x = 0.5 + 0.2 * Math.cos(p) * amp;
      out['f' + k].y = 0.32 + 0.62 * Math.sin(p) * amp;
      out['f' + k].z = -0.2 + 0.34 * Math.max(0, Math.cos(p)) * amp;
      out['r' + k].x = 0.0;
      out['r' + k].y = 1.05 + 0.35 * Math.sin(p + Math.PI) * amp;
      out['r' + k].z = -0.12 + 0.12 * Math.max(0, Math.cos(p + Math.PI)) * amp;
    }
    return out;
  }
  if (mode === 'dig') {
    const s = Math.sin(ph);
    out.fR.set(0.2, 0.35, -0.2); out.fL.set(0.2, 0.35, -0.2);
    out.rR.set(0.0, 1.0 + 0.4 * s, 0.1 + 0.45 * Math.max(0, s));
    out.rL.set(0.0, 1.0 - 0.4 * s, 0.1 + 0.45 * Math.max(0, -s));
    return out;
  }
  // swim: synchronized "flight" stroke blended toward a swept-back glide pose
  const s = Math.sin(ph), c = Math.cos(ph);
  const strokeElev = 0.85 * c * amp + 0.05;
  const strokeSweep = 0.35 + 0.42 * (0.5 - 0.5 * c) * amp - 0.1 * amp;
  const strokeTwist = -0.55 * s * amp;
  const g = glide;
  const fe = lerp(strokeElev, -0.06, g);
  const fs = lerp(strokeSweep, 1.2, g);
  const ft = lerp(strokeTwist, 0.25, g);
  out.fR.set(ft, fs - turn * 0.25, fe);
  out.fL.set(ft, fs + turn * 0.25, fe);
  const re = 0.08 * Math.sin(ph + 1.2) * (1 - g * 0.6);
  out.rR.set(0.0, 1.2 + turn * 0.45, re + turn * 0.2);
  out.rL.set(0.0, 1.2 - turn * 0.45, re - turn * 0.2);
  return out;
}

export function newPose() {
  return { fR: new THREE.Vector3(), fL: new THREE.Vector3(), rR: new THREE.Vector3(), rL: new THREE.Vector3() };
}

// ---------------------------------------------------------------- single model
export class TurtleModel {
  constructor(species) {
    const G = turtleGeos();
    this.mats = makeTurtleMaterials(false);
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);

    this.shell = new THREE.Mesh(G.shells.loggerhead, this.mats.shells.loggerhead);
    // the soft body between carapace and plastron (hides the flipper roots and the neck)
    this.flesh = new THREE.Mesh(G.body, this.mats.body);
    // the head turns from the base of the neck; headGroup holds the head and its eyes
    this.headPivot = new THREE.Group();
    this.headGroup = new THREE.Group();
    this.headPivot.add(this.headGroup);
    this.head = new THREE.Mesh(G.heads.normal, this.mats.heads.normal);
    this.headGroup.add(this.head);
    // the eyeballs sit in the head's own sockets (and so follow its proportions)
    this.eyeR = new THREE.Mesh(G.eye, this.mats.eye);
    this.eyeL = new THREE.Mesh(G.eye, this.mats.eye);
    this.head.add(this.eyeR, this.eyeL);
    this.ffR = new THREE.Mesh(G.ffR, this.mats.ffR);
    this.ffL = new THREE.Mesh(G.ffL, this.mats.ffL);
    this.rfR = new THREE.Mesh(G.rfR, this.mats.rfR);
    this.rfL = new THREE.Mesh(G.rfL, this.mats.rfL);
    this.tail = new THREE.Mesh(G.tail, this.mats.body);
    for (const f of [this.ffR, this.ffL, this.rfR, this.rfL]) f.rotation.order = 'YZX';
    this.body.add(this.shell, this.flesh, this.headPivot, this.ffR, this.ffL, this.rfR, this.rfL, this.tail);
    this.group.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });

    this.pose = newPose();
    this.prevPose = newPose();
    this.blinkT = 2 + Math.random() * 3;
    this.blink = 0;
    this.maturity = -1;
    this.setSpecies(species);
    this.setMaturity(0);
  }

  setSpecies(sp) {
    this.species = sp;
    const G = turtleGeos();
    const sid = SHELL_IDS.includes(sp.id) ? sp.id : 'loggerhead', hid = sp.headType === 'hooked' ? 'hooked' : 'normal';
    loadTurtleSpecies(sp);
    this.shell.geometry = G.shells[sid]; this.shell.material = this.mats.shells[sid];
    this.head.geometry = G.heads[hid]; this.head.material = this.mats.heads[hid];
    const E = (this.eyeSpec = EYE[hid]);
    this.eyeR.position.set(E[0], E[1], E[2]); this.eyeL.position.set(-E[0], E[1], E[2]);
    this.eyeR.scale.setScalar(E[3]); this.eyeL.scale.setScalar(E[3]);
    // the leatherback's shell is one closed skin: no separate soft body shows
    this.flesh.visible = sp.id !== 'leatherback';
    this.mats.shells[sid].userData.uniforms.uPat.value.x = sp.pattern;
    for (const m of this.mats.skins) m.userData.uniforms.uSkinPat.value.x = sp.skinPattern;
    const m = this.maturity;
    this.maturity = -1;
    this.setMaturity(m < 0 ? 0 : m);
  }

  setMaturity(m) {
    if (Math.abs(m - this.maturity) < 0.002) return;
    this.maturity = m;
    const su = this.shell.material.userData.uniforms;
    su.uPat.value.y = m;
    // hatchling colors blend into the adult palette as she grows
    const c = speciesColors(this.species, m, this.cols || (this.cols = {}));
    su.uColA.value.copy(c.shellA); su.uColB.value.copy(c.shellB); su.uColC.value.copy(c.plastron);
    for (const k of this.mats.skins) { const ku = k.userData.uniforms; ku.uSkinPat.value.y = m; ku.uSkinA.value.copy(c.skinA); ku.uSkinB.value.copy(c.skinB); }
    const r = computeRig(m, this.species.shape);
    this.rig = r;
    this.shell.position.fromArray(r.shell.p); this.shell.scale.fromArray(r.shell.s);
    this.flesh.position.fromArray(r.shell.p); this.flesh.scale.fromArray(r.shell.s);
    this.headPivot.position.fromArray(r.neck.p);
    this.headGroup.position.set(r.head.p[0] - r.neck.p[0], r.head.p[1] - r.neck.p[1], r.head.p[2] - r.neck.p[2]);
    this.head.scale.fromArray(r.head.s);
    this.ffR.position.set(r.ff.p[0], r.ff.p[1], r.ff.p[2]);
    this.ffL.position.set(-r.ff.p[0], r.ff.p[1], r.ff.p[2]);
    this.ffR.scale.set(r.ff.s, r.ff.s * r.ff.thick, r.ff.s); this.ffL.scale.copy(this.ffR.scale);
    this.rfR.position.set(r.rf.p[0], r.rf.p[1], r.rf.p[2]);
    this.rfL.position.set(-r.rf.p[0], r.rf.p[1], r.rf.p[2]);
    this.rfR.scale.set(r.rf.s, r.rf.s * r.rf.thick, r.rf.s); this.rfL.scale.copy(this.rfR.scale);
    this.tail.position.fromArray(r.tail.p); this.tail.scale.fromArray(r.tail.s);
  }

  setGlow(v) { for (const id in this.mats.shells) this.mats.shells[id].userData.uniforms.uGlow.value = v; }

  // 1 = just out of the water (glossy), 0 = dry and sandy
  setWet(v) {
    this.mats.wet.value = v;
    // (only a properly wet shell shines: a dry, sandy one has no gloss at all)
    // (and an old shell, scuffed and filmed with algae, shines far less than a hatchling's)
    const age = this.maturity || 0;
    for (const id in this.mats.shells) { const m = this.mats.shells[id]; m.clearcoat = 0.3 * v * v * (1 - 0.75 * age); m.specularIntensity = (0.1 + 0.26 * v) * (1 - 0.45 * age); }
  }

  // a: { mode, phase, amp, glide, turn, headYaw, headPitch }
  animate(dt, a) {
    const P = flipperPose(a.mode, a.phase, a.amp, a.glide ?? 0, a.turn ?? 0, this.species.gaitSync, this.pose);
    this.ffR.rotation.set(P.fR.x, P.fR.y, P.fR.z);
    this.ffL.rotation.set(P.fL.x, -P.fL.y, -P.fL.z);
    this.rfR.rotation.set(P.rR.x, P.rR.y, P.rR.z);
    this.rfL.rotation.set(P.rL.x, -P.rL.y, -P.rL.z);
    // the blades flex against the water (or the sand): their tips lag the stroke
    const Q = this.prevPose, k = dt > 1e-4 ? 1 / dt : 0, sm = Math.min(1, dt * 14);
    for (const [key, mat, s] of [['fR', this.mats.ffR, 0.05], ['fL', this.mats.ffL, 0.05], ['rR', this.mats.rfR, 0.03], ['rL', this.mats.rfL, 0.03]]) {
      const u = mat.userData.uniforms.uBend;
      const want = THREE.MathUtils.clamp(-(P[key].z - Q[key].z) * k * s, -0.55, 0.55);
      u.value += (want - u.value) * sm;
      Q[key].copy(P[key]);
    }
    this.headPivot.rotation.set(-(a.headPitch ?? 0), a.headYaw ?? 0, 0, 'YXZ');
    this.tail.rotation.y = Math.sin(a.phase * TAU) * 0.2 * a.amp;

    // blink: the lids close over the eye (the eyeball flattens into its socket)
    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blink = 1; this.blinkT = 2.5 + Math.random() * 4; }
    this.blink = Math.max(0, this.blink - dt * 7);
    const bl = 1 - Math.sin(this.blink * Math.PI) * 0.92;
    const er = this.eyeSpec[3];
    this.eyeR.scale.set(er, er * bl, er); this.eyeL.scale.set(er, er * bl, er);
  }
}
