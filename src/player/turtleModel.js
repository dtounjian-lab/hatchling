// Procedural sea turtle: geometry, species shaders, rig and flipper poses.
// Shared by the player, the mate, the title turtle and the instanced crowd.
import * as THREE from 'three';
import { std, phys, U } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { speciesColors } from '../species.js';
import { lerp, smoothstep, TAU } from '../core/util.js';
import { NATURAL, artTexture, noArt, paints, code } from '../paint/shellArt.js';
import { NEST, GLSL_NEST } from '../world/eggs.js';

// ---------------------------------------------------------------- assets
// Parts sculpted and baked in Blender (tools/blender/turtle_parts.py): each sits in the unit
// space the rig expects, with a tangent normal map and a mask map
//   shells   R seam between scutes, G per-scute shade, B ambient occlusion, A keel knobs (leatherback: ridge stripes)
//   skin     R seam between scales, G per-scale shade, B ambient occlusion, A beak (heads) or pale edge (flippers)
// Species color is applied here from those masks, so one set of maps serves every palette and age.
const SHELL_IDS = ['loggerhead', 'green', 'leatherback', 'hawksbill', 'kemps'];
const SKIN_PARTS = ['body', 'head_normal', 'head_hooked', 'flipper_front', 'flipper_rear'];
const T = { geo: null, tex: {}, loading: {} };
// The maps are baked with green pointing up the image (the usual OpenGL sense). The tangent frame three.js builds
// from screen derivatives (the vertex tangents are dropped below) has it pointing down, along glTF's v, so the
// relief only reads the right way up with y flipped. Without this every groove is lit as a ridge along one axis.
const NSCALE = () => new THREE.Vector2(1, -1);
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
    totalEmissiveRadiance += uSunColor * edge * behind * (0.085 + 0.24 * uMoonK) * csT * max(dot(Nr, Lr) * 0.5 + 0.5, 0.0);
  }
`;
// Skylight on her curves. In poor light (before sunrise, under the moon) the sand around her is lit by
// the whole sky and she is nearly black against it: what still shows of a real hatchling then is the sheen of the
// sky along every surface that turns away from the eye. Uses the bumped normal, so scutes and keels catch it.
const SKY_RIM = /* glsl */ `
  {
    vec3 Vk = normalize(cameraPosition - vWPos), Nk = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    float skyRim = pow(1.0 - max(dot(Nk, Vk), 0.0), 3.0) * smoothstep(-0.3, 0.4, Nk.y);
    totalEmissiveRadiance += uRimColor * skyRim * 0.11 * (1.0 - 0.6 * gSandy) * gTurtleAO;
    // On the beach by day the sunlit sand throws warm light back up at her: it is what fills the shadow side of
    // a real hatchling, and without it her face is a black mass whenever the sun is behind her
    vec3 Nb = normalize(vWNrm);
    float beach = (1.0 - uWet) * step(-0.02, vWPos.y) * smoothstep(0.0, 0.22, normalize(uSunDir).y) * uDay;
    totalEmissiveRadiance += diffuseColor.rgb * uSunColor * vec3(0.95, 0.8, 0.6) * (0.3 + 0.7 * (0.5 - 0.5 * Nb.y)) * 0.24 * beach * csT;
    // Afloat in poor light, seen from over the water, she was lost in the dark of it: the wide sky over her lies on her back
    float afloat = uWet * smoothstep(-0.9, -0.25, vWPos.y) * (1.0 - smoothstep(0.35, 0.9, vWPos.y)) * (1.0 - smoothstep(0.3, 0.6, uDay));
    totalEmissiveRadiance += diffuseColor.rgb * uRimColor * (0.35 + 0.65 * max(Nk.y, 0.0)) * 0.3 * afloat * gTurtleAO;
  }
`;
// grains of sand stuck to her while she is dry (bias: how sandy this part gets)
const GLSL_SANDY = /* glsl */ `
  // (three rotated octaves: value noise alone shows its grid as blocky patches when it is this close to the lens)
  float sdn(vec2 p){ return vnoise(p) * 0.5 + vnoise(mat2(0.8, -0.6, 0.6, 0.8) * p * 2.03 + 3.1) * 0.3 + vnoise(mat2(0.6, 0.8, -0.8, 0.6) * p * 4.1 + 7.7) * 0.2; }
  // (noise in three dimensions: the same pattern projected from three sides and added up draws a plaid of
  // streaks wherever the surface lies flat to one of them, which is what read as a woven cloth on her flippers)
  float vn3(vec3 p){
    vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), u.x), u.y),
               mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), u.x), u.y), u.z);
  }
  const mat3 SR = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
  float sd3(vec3 p){ return vn3(p) * 0.5 + vn3(SR * p * 2.03 + 3.1) * 0.3 + vn3(SR * SR * p * 4.1 + 7.7) * 0.2; }
  float sandStuck(vec3 p, float bias, float wet){
    // dry sand clings as a veil of dust with grains in it, thicker here and thinner there. Never patches with
    // edges: hard-edged blotches read as camouflage paint
    float clump = sd3(p * 4.6 + 1.7), fine = sd3(p * 19.0 + 5.1);
    float grain = vn3(SR * p * 70.0) * 0.6 + vn3(p * 131.0 + 9.0) * 0.4;
    float m = smoothstep(0.25 - bias, 0.9 - bias * 0.6, clump * 0.7 + fine * 0.3);
    return (1.0 - wet) * m * (0.5 + 0.5 * smoothstep(0.38, 0.62, grain));
  }
`;

// Shell color. The seam mask is a narrow groove inside a soft skirt (the rounded edge of each scute), and the two
// are told apart here: the groove takes shade, the skirt a hatchling's pale margin.
const SHELL_DIFFUSE = /* glsl */ `
  {
    vec4 mk = texture2D(uMsk, vTUv);
    float ring = vTUv1.x * 3.0; // 0 at the crown, 1 at the margin, above 1 underneath
    float pat = vPat.x, young = 1.0 - smoothstep(0.08, 0.55, vPat.y);
    bool leather = pat > 1.5 && pat < 2.5;
    float kPlate = pat < 0.5 ? 0.55 : pat < 1.5 ? 0.5 : pat < 2.5 ? 0.6 : pat < 3.5 ? 0.9 : 0.3;
    float core = smoothstep(0.38, 0.95, mk.r), skirt = smoothstep(0.03, 0.35, mk.r);
    // (a hatchling's scutes are nearly one dark tone: the pattern comes in with age. The sunburst of a green and
    // the tortoiseshell of a hawksbill are bold; a leatherback is dark all over, flecked with pale spots when grown)
    float gp = mix(mk.g, smoothstep(0.12, 0.88, mk.g), pat < 0.5 ? 0.4 : (pat > 2.5 && pat < 3.5) ? 0.65 : 0.0);
    vec3 col = leather ? mix(vColA, vColB, smoothstep(0.5, 0.8, mk.g) * 0.4 * (1.0 - young))
                       : mix(vColA, vColB, gp * kPlate * (1.0 - 0.45 * young));
    // grown: the groove holds shade and dirt, a little darker than the horn beside it (paler on a green or a
    // hawksbill). It is a groove, not an outline
    vec3 seamCol = (pat < 0.5 || (pat > 2.5 && pat < 3.5)) ? mix(col, vColB * 1.1, 0.6) : leather ? vColA * 0.8 : col * 0.5;
    // (and never the same strength all the way along: a seam fades and returns like any crack in horn)
    col = mix(col, seamCol, core * (leather ? 0.3 : 0.6) * (1.0 - young) * (0.4 + 0.9 * sdn(vObj.xz * 9.0 + 2.0)));
    // a hatchling: new horn is thin and pale at the edge of every scute, and paler still around the margin
    vec3 pale = mix(vColB, vColC, 0.4);
    if (!leather) {
      col = mix(col, vColB * 1.2, (skirt * 0.22 + core * 0.08) * young);
      col = mix(col, pale, smoothstep(0.86, 0.99, ring) * (1.0 - smoothstep(0.995, 1.08, ring)) * young * 0.35);
    }
    // leatherback hatchlings: pale stripes along the seven ridges
    // (on the hatchling they are thin white lines, as if drawn with chalk)
    if (leather) col = mix(col, vColB, mix(mk.a * 0.25, smoothstep(0.5, 0.95, mk.a) * 0.8, young));
    /*PAINT*/
    // years at sea: the color is uneven from scute to scute, a film of algae settles toward the seams
    // and the rear, and a few barnacles take hold (none of it on a hatchling)
    {
      float mature = 1.0 - young;
      float an = sdn(vObj.xz * 2.3 + 4.0), an2 = sdn(vObj.xz * 8.0 + vObj.y * 5.0 + 9.0);
      col *= mix(1.0, 0.7 + 0.52 * an, mature * 0.85 * (1.0 - 0.7 * gPaint));
      // (algae grows in patches where the shell is least scoured, not along the seams: that would outline every scute)
      float algae = smoothstep(0.5, 0.78, an2 * 0.55 + an * 0.3 + 0.05) * (leather ? 0.25 : 1.0);
      col = mix(col, vec3(0.17, 0.2, 0.11), mature * algae * 0.45 * (1.0 - 0.8 * gPaint));
      // (an old shell does not shine evenly: scuffed here, filmed with algae there)
      gRough = mature * (algae * 0.3 + (0.5 - an) * 0.3) * (1.0 - gPaint) + gRough0;
      float barn = smoothstep(0.8, 0.86, sdn(vObj.xz * 15.0 + 11.0)) * smoothstep(0.5, 0.72, sdn(vObj.xz * 1.6 + 2.0));
      col = mix(col, vec3(0.6, 0.58, 0.52), barn * mature * 0.75 * (leather ? 0.0 : 1.0) * (1.0 - 0.75 * gPaint));
    }
    // underneath: the marginals keep the tone of the back at their edge and pale toward the bridge and the
    // plastron (a hard pale line under the rim reads as a seam in the model)
    vec3 under = mix(vColC, vColC * 0.6, core * 0.5) * (1.0 - 0.3 * young);
    under = mix(under, vColC * 0.8, clamp((mk.g - 0.5) * 0.3, 0.0, 1.0));
    col = mix(col, under, smoothstep(1.03, 1.7, ring));
    // (the underside of the rim sits in its own shade)
    col *= 1.0 - 0.3 * smoothstep(1.0, 1.1, ring) * (1.0 - smoothstep(1.2, 1.6, ring));
    // dry on the beach: sand settles in the seams and on the low flanks
    // (her back stays mostly its own dark self: the sand gathers toward the margin and in the seams)
    float sandy = sandStuck(vObj, -0.12 + 0.07 * core + 0.2 * smoothstep(0.7, 1.0, ring), uWet);
    col = mix(col, vec3(0.52, 0.47, 0.38), sandy * 0.42);
    gSandy = sandy; gSeam = core;
    // (in a game for two each has a band of her own color around the margin: at any distance, which one is which)
    // (the horn shows through it, scute by scute: a stain in the shell, not a plastic skirt)
    gMark = uMark.a * smoothstep(0.87, 0.95, ring) * (1.0 - smoothstep(1.04, 1.2, ring)) * (1.0 - 0.85 * core) * (0.62 + 0.5 * sdn(vObj.xz * 7.0 + 3.0));
    col = mix(col, uMark.rgb * (0.45 + 1.6 * dot(col, vec3(0.3, 0.5, 0.2))), gMark * 0.8);
    gTurtleAO = mk.b;
    diffuseColor.rgb = col * mix(1.0, mk.b, 0.5);
  }
`;
// Skin color (the same split of the seam mask as on the shell)
const SAND_SCALE = { head_normal: 0.45, head_hooked: 0.45, flipper_front: 1.25, flipper_rear: 0.5, body: 1.0 }; // so the dust has one grain size all over her
const skinDiffuse = (kind, part) => /* glsl */ `
  {
    vec4 mk = texture2D(uMsk, vTUv);
    float mature = smoothstep(0.08, 0.55, vSkinPat.y), young = 1.0 - mature;
    vec3 A = vSkinA, B = vSkinB;
    float core = smoothstep(0.38, 0.95, mk.r), skirt = smoothstep(0.03, 0.35, mk.r);
    // every scale has its own shade. Grown, each has a paler margin, soft and uneven: a mosaic, not a net
    vec3 col = A * mix(0.8 - 0.08 * mature, 1.2 + 0.08 * mature, mk.g);
    col = mix(col, mix(A, B, 0.5), (skirt * 0.24 + core * 0.1) * mature * (0.6 + 0.8 * mk.g));
    col = mix(col, A * 0.75, core * 0.16 * young);
    // leatherback: smooth dark skin flecked with pale spots
    if (vSkinPat.x > 0.5) col = mix(A, B * 0.85, smoothstep(0.8, 0.86, mk.g) * 0.55);
    float under = 1.0 - smoothstep(${kind === 0 ? '-0.62, -0.24' : '-0.4, 0.02'}, vObj.y);
    vec3 pale = mix(B * 0.96, mix(B, A, 0.45), core * 0.4);
    // (a hatchling is dark underneath too, only a shade paler: a cream belly under a dark shell reads as a
    // bright line along her rim from behind)
    col = mix(col, pale, under * (0.92 - 0.3 * young));
    ${kind === 2 ? 'col = mix(col, pale, 0.45 - 0.2 * young);' : ''}
    ${kind === 0 ? `{
      // the beak is horn: warm, streaked down toward the cutting edge, darker on the ridge and along the bite
      float st = sdn(vec2(abs(vObj.x) * 9.0 + vObj.z * 5.0, vObj.y * 2.2)) , sp = sdn(vObj.zy * 14.0 + 7.0);
      vec3 horn = mix(A, vec3(0.44, 0.32, 0.17), 0.14 + 0.42 * mature) * (0.72 + 0.42 * st + 0.18 * sp);
      horn *= 1.0 - 0.32 * smoothstep(0.12, 0.42, vObj.y) - 0.20 * smoothstep(0.80, 1.0, vObj.z);
      col = mix(col, horn, mk.a * 0.88);
    }` : ''}
    ${kind === 0 ? `{
      // the lids are paler than the scales around them: a dark eye needs that ring to read as an eye
      vec4 ey = vec4(${EYE[part === 'head_hooked' ? 'hooked' : 'normal'].map((v) => v.toFixed(4)).join(', ')});
      float de = length(vec3(abs(vObj.x), vObj.y, vObj.z) - ey.xyz) / ey.w;
      col = mix(col, mix(A, B, 0.6), smoothstep(1.45, 1.08, de) * 0.24);
      col *= 0.5 + 0.5 * smoothstep(1.0, 1.10, de);
    }` : ''}
    // (a hatchling's flippers are edged with a pale band along the trailing edge: it is what shows of her in poor light)
    ${kind === 1 ? 'col = mix(col, mix(B, vec3(0.9), 0.08 + 0.3 * mature), mk.a * (0.2 + 0.3 * young));' : ''}
    // dry on the beach she is dusted with sand, most of all on the flippers that throw it
    float sandy = sandStuck(vObj * ${(SAND_SCALE[part] || 1).toFixed(2)}, ${kind === 1 ? '-0.03' : kind === 0 ? '-0.1' : '0.06'} + 0.06 * core, uWet);
    col = mix(col, vec3(0.52, 0.47, 0.38), sandy * 0.45);
    gSandy = sandy;
    gTurtleAO = mk.b; gSeam = core;
    diffuseColor.rgb = col * mix(1.0, mk.b, 0.5);
  }
`;

// Her own design (src/paint/shellArt.js), laid over the horn: seen from straight above, x to her side, z toward her head.
// The grooves stay grooves and every scute keeps its shade, so it reads as paint on a shell and not as a sticker.
// uPaint: x how much of it, y pearl, z glow, w gold in the seams
const SHELL_PAINT = /* glsl */ `
    if (uPaint.x + uPaint.y + uPaint.z + uPaint.w > 0.001) {
      vec3 art = texture2D(uArt, vec2(vObj.x, -vObj.z) * 0.47 + 0.5).rgb;
      vec3 wash = mix(uPaintA, uPaintD, smoothstep(0.25, 1.1, ring + (art.b - 0.5) * 0.9));
      vec3 ac = mix(mix(wash, uPaintB, art.r), uPaintC, art.g);
      ac *= (0.7 + 0.6 * art.b) * mix(0.84, 1.14, mk.g);
      ac *= 1.0 - 0.62 * core - 0.12 * skirt;
      // (under water the lens is open wide for the dim sea: paint as light as on land would burn out there)
      ac *= mix(0.5, 1.0, smoothstep(-0.4, 0.1, vWPos.y));
      // (in a game for two the band of her player color keeps a strip of plain dark horn beside it, whatever she wears)
      float top = 1.0 - smoothstep(1.02, 1.34, ring), clear = 1.0 - uMark.a * smoothstep(0.74, 0.86, ring);
      gPaint = uPaint.x * top * clear;
      col = mix(col, ac, gPaint * 0.97);
      col *= 1.0 - 0.55 * uMark.a * uPaint.x * (1.0 - clear) * top;
      vec3 Vp = normalize(cameraPosition - vWPos); float turn = 1.0 - max(dot(normalize(vWNrm), Vp), 0.0);
      if (uPaint.y > 0.0) {
        // mother of pearl: thin layers, so the color hangs on the angle it is seen from
        vec3 irid = 0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + turn * 1.3 + sdn(vObj.xz * 1.7) * 0.8 + art.b * 0.12));
        irid = mix(vec3(dot(irid, vec3(0.33))), irid, 0.8);
        float lm = dot(col, vec3(0.3, 0.59, 0.11));
        gShine = irid * top * clear * uPaint.y;
        col = mix(col, irid * (0.05 + 1.1 * lm) + col * 0.4, 0.4 * uPaint.y * top * clear * (1.0 - 0.7 * core));
        gRough0 = -0.34 * uPaint.y * top;
      }
      if (uPaint.w > 0.0) {
        // (gold leaf in the cracks: the old way of mending a thing so that it is worth more)
        float leaf = smoothstep(0.3, 0.62, mk.r + (sdn(vObj.xz * 26.0) - 0.5) * 0.3) * top * clear * uPaint.w;
        vec3 gold = vec3(1.0, 0.62, 0.2) * (0.62 + 0.7 * pow(turn, 1.5) + 0.35 * sdn(vObj.xz * 40.0));
        col = mix(col, gold, leaf); gGold = leaf; gRough0 = mix(gRough0, -0.42, leaf);
      }
      if (uPaint.z > 0.0) gGlow = (uPaint.x > 0.5 ? mix(ac * (0.25 + 0.75 * max(art.r, art.g)), ac, 0.25) : vec3(0.16, 0.6, 0.5) * (0.15 + 0.85 * skirt)) * top * clear * uPaint.z;
    }
`;

function shellMaterial(id, instanced, wet) {
  const part = shellPart(id), tx = slot(part);
  const u = instanced
    ? { uMsk: tx.mskU, uGlow: { value: 0 }, uMark: { value: new THREE.Vector4(0, 0, 0, 0) }, uWet: wet }
    : {
      uMsk: tx.mskU, uColA: { value: new THREE.Color() }, uColB: { value: new THREE.Color() }, uColC: { value: new THREE.Color() },
      uPat: { value: new THREE.Vector2() }, uGlow: { value: 0 }, uMark: { value: new THREE.Vector4(0, 0, 0, 0) }, uWet: wet,
      uArt: { value: noArt() }, uPaint: { value: new THREE.Vector4(0, 0, 0, 0) }, uPaintA: { value: new THREE.Color() }, uPaintB: { value: new THREE.Color() }, uPaintC: { value: new THREE.Color() }, uPaintD: { value: new THREE.Color() },
    };
  const vHead = instanced
    ? 'attribute vec3 aColA; attribute vec3 aColB; attribute vec3 aColC; attribute vec2 aPat;'
    : 'uniform vec3 uColA; uniform vec3 uColB; uniform vec3 uColC; uniform vec2 uPat;';
  const vAssign = instanced
    ? 'vColA = aColA; vColB = aColB; vColC = aColC; vPat = aPat;'
    : 'vColA = uColA; vColB = uColB; vColC = uColC; vPat = uPat;';
  // keratin scutes: matte and dusty when dry, glossy under a film of seawater
  const m = phys(
    { roughness: 0.7, metalness: 0.0, clearcoat: 0.35, clearcoatRoughness: 0.32, normalMap: tx.nor, normalScale: NSCALE(), specularIntensity: 0.45 },
    {
      key: 'shell2' + (instanced ? 'I' : 'S'),
      uniforms: u,
      rim: 0.05,
      caustics: 1.0,
      vertexHead: vHead + UV_VERT_HEAD + 'uniform sampler2D uMsk; varying vec3 vColA; varying vec3 vColB; varying vec3 vColC; varying vec2 vPat; varying float vKnob;',
      // a hatchling's scutes are keeled: small knobs down the spine and the flanks, worn smooth with age
      vertexTransform: vAssign + UV_VERT + `
        vKnob = 0.0;
        if (!(vPat.x > 1.5 && vPat.x < 2.5)) {
          float knobK = (1.0 - smoothstep(0.08, 0.55, vPat.y)) * 0.04;
          transformed += normalize(objectNormal) * texture2D(uMsk, uv).a * knobK;
          // (how long that push is in view space: the fragment shader shades the knobs with it)
          vec4 kn = vec4(normalize(objectNormal), 0.0);
          #ifdef USE_INSTANCING
            kn = instanceMatrix * kn;
          #endif
          vKnob = knobK * length((modelViewMatrix * kn).xyz);
        }`,
      // the knobs are pushed out of the mesh, so the light has to be told about their slopes too
      fragNormal: /* glsl */ `
        if (vKnob > 1e-6) {
          float kh0 = texture2D(uMsk, vTUv).a;
          vec2 kdx = dFdx(vTUv), kdy = dFdy(vTUv);
          float khx = (texture2D(uMsk, vTUv + kdx).a - kh0) * vKnob, khy = (texture2D(uMsk, vTUv + kdy).a - kh0) * vKnob;
          vec3 ksx = dFdx(-vViewPosition), ksy = dFdy(-vViewPosition);
          vec3 kr1 = cross(ksy, normal), kr2 = cross(normal, ksx);
          float kdet = dot(ksx, kr1);
          normal = normalize(abs(kdet) * normal - sign(kdet) * (khx * kr1 + khy * kr2));
        }`,
      fragHead: `uniform sampler2D uMsk; uniform float uGlow; uniform vec4 uMark; uniform float uWet; float gMark = 0.0; float gPaint = 0.0; float gRough0 = 0.0; float gGold = 0.0; vec3 gGlow = vec3(0.0); vec3 gShine = vec3(0.0); ${instanced ? '' : 'uniform sampler2D uArt; uniform vec4 uPaint; uniform vec3 uPaintA; uniform vec3 uPaintB; uniform vec3 uPaintC; uniform vec3 uPaintD;'} varying vec2 vTUv; varying vec2 vTUv1; varying vec3 vColA; varying vec3 vColB; varying vec3 vColC; varying vec2 vPat; varying float vKnob; float gTurtleAO = 1.0; float gSandy = 0.0; float gSeam = 0.0; float gRough = 0.0;` + GLSL_SANDY,
      // (wet, the film of water gives the sheen: the scute itself stays fairly rough, or every groove draws a bright line)
      // (dry horn is not chalk: new scutes have a waxy sheen, old ones a dull one, and that soft light off the
      // sky is what gives her back its form before sunrise. The grooves and the sand stay matte)
      // (under water there is no film of water to shine: only in air does a wet shell gleam)
      fragRoughness: 'roughnessFactor = mix(mix(0.7, 0.82, smoothstep(0.08, 0.55, vPat.y)), mix(0.5, 0.64, smoothstep(0.08, 0.55, vPat.y)), uWet * smoothstep(-0.3, 0.0, vWPos.y)) + gSeam * 0.15 + gRough; roughnessFactor = mix(clamp(roughnessFactor, 0.3, 1.0), 1.0, gSandy);',
      fragDiffuse: SHELL_DIFFUSE.replace('/*PAINT*/', instanced ? '' : SHELL_PAINT),
      // (the baked occlusion shades the sky's light, not all of it away; dry, sandy or under water she reflects less)
      fragAO: /* glsl */ `
        reflectedLight.indirectDiffuse *= mix(1.0, gTurtleAO, 0.6); reflectedLight.indirectSpecular *= gTurtleAO * gTurtleAO;
        { float dryK = mix(0.8, 1.0, uWet) * (1.0 - gSandy) * mix(0.35, 1.0, smoothstep(-0.3, 0.0, vWPos.y)); reflectedLight.directSpecular *= dryK * mix(0.5, 1.0, uWet); reflectedLight.indirectSpecular *= dryK; }
        #ifdef USE_CLEARCOAT
          material.clearcoat *= smoothstep(-0.3, 0.0, vWPos.y);
        #endif`,
      fragEmissive: `
        ${RIM_BACK}
        ${SKY_RIM}
        // (the warmth of the eggs she carries: a hint under the shell, scaled to the light she is in)
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.42) * uGlow * (0.05 + 0.9 * smoothstep(0.0, -0.3, vObj.y)) * (0.75 + 0.25 * sin(uTime * 1.6)) * (0.1 + 0.9 * uDay);
        totalEmissiveRadiance += uMark.rgb * gMark * 0.16 * (0.15 + 0.85 * uDay);
        ${instanced ? '' : `
        // (all three finishes are scaled to the light she is in: bright paint at noon, an ember at night)
        totalEmissiveRadiance += gGlow * (0.4 + 0.08 * sin(uTime * 1.1 + vObj.z * 2.0)) * (0.1 + 0.42 * uDay);
        totalEmissiveRadiance += uRimColor * (gShine * 0.09 + vec3(1.0, 0.66, 0.26) * gGold * 0.22) * smoothstep(-0.4, 0.7, normalize(vWNrm).y);`}
      `,
    }
  );
  if (!instanced) {
    // (pink and violet paint is meant, and the pink band of the second player: the picture's correction of rosy skies would turn it orange. A low alpha says so, see exposure.js)
    const patch = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => { patch(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = 1.0 - 0.78 * max(min(1.0, gMark), max(gPaint, dot(gShine, vec3(0.33)))) * (1.0 - gSandy);'); };
  }
  tx.mats.push(m);
  return m;
}

// kind: 0 head, 1 flipper, 2 body and tail
function skinMaterial(part, kind, instanced, wet, extra = {}) {
  // a flipper is not a board: the blade trails its own stroke (the player's own flippers only)
  const bend = kind === 1 && !instanced;
  const tx = slot(part);
  const u = instanced
    ? { uMsk: tx.mskU, uWet: wet }
    : { uMsk: tx.mskU, uSkinA: { value: new THREE.Color() }, uSkinB: { value: new THREE.Color() }, uSkinPat: { value: new THREE.Vector2() }, uWet: wet, ...(bend ? { uEyes: U.uEyes, uUnderColor: U.uUnderColor, uNest: NEST } : {}), ...extra };
  const vHead = instanced ? 'attribute vec3 aSkinA; attribute vec3 aSkinB; attribute vec2 aSkinPat;' : 'uniform vec3 uSkinA; uniform vec3 uSkinB; uniform vec2 uSkinPat;';
  const vAssign = instanced ? 'vSkinA = aSkinA; vSkinB = aSkinB; vSkinPat = aSkinPat;' : 'vSkinA = uSkinA; vSkinB = uSkinB; vSkinPat = uSkinPat;';
  return tx.mats[tx.mats.push(std(
    { roughness: 0.7, metalness: 0.0, normalMap: tx.nor, normalScale: NSCALE() },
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
      // (her hind flippers reach down into the nest she digs: what of them is below the sand is seen through the mouth of the hole, world/eggs.js)
      fragHead: (bend ? 'uniform float uEyes; uniform vec3 uUnderColor; ' + GLSL_NEST : '') + 'uniform sampler2D uMsk; uniform float uWet; varying vec2 vTUv; varying vec3 vSkinA; varying vec3 vSkinB; varying vec2 vSkinPat; float gTurtleAO = 1.0; float gSeam = 0.0; float gSandy = 0.0;' + GLSL_SANDY,
      // (a hatchling's wet skin is satin, not glass: at her size a mirror finish turns every scale edge into a bright wire)
      fragRoughness: 'roughnessFactor = min(mix(mix(0.68, 0.78, smoothstep(0.08, 0.55, vSkinPat.y)), mix(0.56, 0.46, smoothstep(0.08, 0.55, vSkinPat.y)), uWet * smoothstep(-0.3, 0.0, vWPos.y)) + gSeam * 0.1 + gSandy * 0.3, 1.0);',
      fragDiffuse: (bend ? 'nestAt(vWPos, false);' : '') + skinDiffuse(kind, part),
      fragAO: 'reflectedLight.indirectDiffuse *= mix(1.0, gTurtleAO, 0.6); reflectedLight.indirectSpecular *= gTurtleAO * gTurtleAO; { float dryK = mix(0.8, 1.0, uWet) * (1.0 - gSandy) * mix(0.35, 1.0, smoothstep(-0.3, 0.0, vWPos.y)); reflectedLight.directSpecular *= dryK; reflectedLight.indirectSpecular *= dryK; }',
      fragEmissive: `
        ${RIM_BACK}
        ${SKY_RIM}
        {
          vec3 Ls = normalize(uSunDir), nS = normalize(vWNrm);
          float wrap = max(0.0, dot(nS, Ls) * 0.5 + 0.5) - max(0.0, dot(nS, Ls));
          totalEmissiveRadiance += diffuseColor.rgb * uSunColor * vec3(1.0, 0.72, 0.58) * wrap * 0.16 * smoothstep(-0.05, 0.1, Ls.y) * csT;
        }
        ${bend ? `// before her own eyes at first light her dark flippers over the pale sand were two black holes in the picture: the glow of the water round
        // her, and of the sand below, lies on them there (on a leatherback too, who is nearly black)
        totalEmissiveRadiance += uEyes * uFogExt.w * (1.0 - smoothstep(0.35, 0.75, uDay)) * mix(uUnderColor, vec3(uUnderColor.b), 0.65) * max(diffuseColor.rgb, vec3(0.036, 0.04, 0.046)) * (0.55 + 0.5 * dot(normal, viewMatrix[1].xyz)) * 12.0;` : ''}
      `,
    }
  )) - 1];
}

// Eyes: deep, dark and wet. They mirror the sky, which is what makes her look alive.
function eyeMaterial(instanced) {
  return phys(
    { color: 0x0a0705, roughness: 0.18, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 2.6 },
    {
      key: 'eye4' + (instanced ? 'I' : 'S'),
      caustics: 0.2,
      // a dark brown iris around a black pupil, inside a matte dark rim where the lids meet the eye (without it the
      // whole opening is one black bead, far too big). The eyeball is a unit sphere in the head's frame, looking out
      // to her side and a little forward (the same on both sides, hence the abs)
      fragHead: 'float gLid = 0.0;',
      fragDiffuse: /* glsl */ `
        {
          vec3 pe = normalize(vec3(abs(vObj.x), vObj.y, vObj.z));
          float ce = dot(pe, normalize(vec3(0.89, 0.1, 0.44)));
          float iris = smoothstep(0.835, 0.875, ce) * (1.0 - smoothstep(0.952, 0.972, ce));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.060, 0.030, 0.012), iris); // (the surroundings light the eye 2.6 times as hard as the skin: dark numbers, warm brown)
          gLid = 1.0 - smoothstep(0.80, 0.85, ce);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.016, 0.012, 0.009), gLid);
          // the heavy upper lid: an arch that rests just above the pupil and droops a little toward the back
          // (without it she stares; as a straight line it makes her cross; as an arch she looks at you)
          float lf = dot(pe, vec3(-0.435, -0.049, 0.899)), lidY = dot(pe, normalize(vec3(-0.10, 0.995, -0.05)));
          float over = lidY - (0.335 + 0.10 * lf - 0.62 * lf * lf);
          float lid = smoothstep(-0.008, 0.012, over);
          float fold = 0.62 + 0.38 * smoothstep(0.0, 0.10, over);
          diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.6 * smoothstep(-0.16, 0.0, over)), vec3(0.062, 0.046, 0.030) * fold, lid);
          gLid = max(gLid, lid);
        }
      `,
      fragRoughness: 'roughnessFactor = mix(roughnessFactor, 0.62, gLid);',
      fragAO: /* glsl */ `
        #ifdef USE_CLEARCOAT
          material.clearcoat *= 1.0 - 0.95 * gLid;
        #endif
        // (skin, not glass: no sky in it, or the rim turns into a pale ring round the eye)
        reflectedLight.indirectSpecular *= 1.0 - 0.94 * gLid; reflectedLight.directSpecular *= 1.0 - 0.8 * gLid;
      `,
      // the catchlight: the sun or the moon mirrored in the wet surface, drawn wider than the true glint (which
      // is smaller than a pixel at any distance she is seen from), and the brightness of the sky above
      fragEmissive: /* glsl */ `
        {
          vec3 Ve = normalize(cameraPosition - vWPos), Ne = normalize(vWNrm), Le = normalize(uSunDir);
          vec3 Re = reflect(-Ve, Ne);
          float gl = pow(max(dot(Re, Le), 0.0), 70.0);
          totalEmissiveRadiance += uSunColor * gl * 0.5 * csT * smoothstep(-0.06, 0.04, Le.y) * (1.0 - gLid);
          totalEmissiveRadiance += uRimColor * pow(max(Re.y, 0.0), 1.5) * 0.12 * (1.0 - gLid);
        }
      `,
    }
  );
}

export const TURTLE_WET = { value: 1 }; // shared by the crowd (the player has its own)

// How much a shell shines: v = 1 just out of the water, 0 dry; age 0 hatchling .. 1 old adult.
// (only a properly wet shell has a film of water on it, and an old shell, scuffed and filmed with algae,
// shines far less than a hatchling's)
export function shellGloss(mats, v, age = 0) {
  for (const id in mats.shells) {
    const m = mats.shells[id];
    m.clearcoat = Math.max(0.002, 0.26 * v * v * (1 - 0.8 * age)); /* (never quite nothing: at zero it is another shader, built the moment she dries) */ m.specularIntensity = (0.42 + 0.43 * v) * (1 - 0.5 * age);
  }
}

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
// Where the hind flippers grow out of the body, and how long they are from there: the root lies inside the shell in every pose of every stroke.
// (It lay just outside it, and clear water stood between a flipper and the body. Most of all on a leatherback, whose shell runs out to a point:
// hers begin nearer to the middle. low: a flat shell has its rim higher.) The far crowd (creatures/crowdFar.js) takes the same numbers
export const HIND = { low: 0.045, own: { x: 0.165, y: 0.02, z: -0.335, s: 0.236 }, leather: { x: 0.12, y: 0.024, z: -0.35, s: 0.262 } };
export function computeRig(m, shape) {
  const H = shape.flipper > 1.3 ? HIND.leather : HIND.own; // (only a leatherback has flippers that long)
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
    ff: { p: [0.31 * sw, -0.005, 0.25 * sl], s: 0.52 * fl, thick: lerp(1.15, 1.0, smoothstep(0.0, 0.5, m)) },
    rf: { p: [H.x * sw, H.y + HIND.low * (1 - (shape.shellH ?? 1)), H.z * sl], s: H.s * lerp(1.1, 1.0, m), thick: lerp(1.2, 1.0, smoothstep(0.0, 0.5, m)) },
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
      // (the recovering flipper skims the sand: lifted high it read as an oar waving in the air)
      out['f' + k].z = -0.2 + 0.17 * Math.max(0, Math.cos(p)) * amp;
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
    // a leatherback has no scales: her skin keeps only a trace of the relief the others have
    { const ns = sp.skinPattern > 0.5 ? 0.35 : 1; for (const m of this.mats.skins) m.normalScale.set(ns, -ns); }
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

  // her own design ({ p, a, b, f }, see src/paint/shellArt.js). Only numbers and one picture change: no shader is built
  setDesign(d) {
    d = d || NATURAL;
    if (this.design && code(this.design) === code(d)) return;
    this.design = { ...d };
    const on = d.p !== 'natural', c = paints(d), art = on ? artTexture(d.p) : noArt();
    for (const id in this.mats.shells) {
      const u = this.mats.shells[id].userData.uniforms;
      u.uArt.value = art; u.uPaint.value.set(on ? 1 : 0, d.f === 'pearl' ? 1 : 0, d.f === 'glow' ? 1 : 0, d.f === 'gold' ? 1 : 0);
      u.uPaintA.value.copy(c.A); u.uPaintB.value.copy(c.B); u.uPaintC.value.copy(c.C); u.uPaintD.value.copy(c.D);
    }
  }

  // How much of her is there: 1 all of her, 0 nothing. For a lens that comes too close, she turns clear as glass, all of her at once.
  // Only the way she is laid over the picture changes (drawn after the solid things, by a constant share), nothing in her shaders, so
  // none is built in the middle of play. She keeps her place in the depth and throws her shadow as before
  setSeen(k) {
    if (k === this.seen) return;
    const glass = k < 0.999, was = !!this.glass; this.seen = k;
    if (glass && !was) {
      const set = new Set(); this.group.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (!m.transparent) set.add(m); });
      this.glass = [...set];
      for (const m of this.glass) { m.transparent = m.forceSinglePass = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.ConstantAlphaFactor; m.blendDst = THREE.OneMinusConstantAlphaFactor; }
    }
    if (glass) for (const m of this.glass) m.blendAlpha = k;
    else if (was) { for (const m of this.glass) { m.transparent = false; m.blending = THREE.NormalBlending; } this.glass = null; }
  }

  setGlow(v) { for (const id in this.mats.shells) this.mats.shells[id].userData.uniforms.uGlow.value = v; }

  // a band of this color around the edge of her shell (null: none)
  setMark(c) {
    if (this.markOf === c) return;
    this.markOf = c;
    const k = new THREE.Color(c || '#000');
    for (const id in this.mats.shells) this.mats.shells[id].userData.uniforms.uMark.value.set(k.r, k.g, k.b, c ? 1 : 0);
  }

  // 1 = just out of the water (glossy), 0 = dry and sandy
  setWet(v) {
    this.mats.wet.value = v;
    shellGloss(this.mats, v, this.maturity || 0);
  }

  // a: { mode, phase, amp, glide, turn, headYaw, headPitch, sea }
  animate(dt, a) {
    const P = flipperPose(a.mode, a.phase, a.amp, a.glide ?? 0, a.turn ?? 0, this.species.gaitSync, this.pose);
    // (between crawling and swimming: a: { sea } says how much of each, 0 the one, 1 the other)
    const other = a.mode === 'land' ? a.sea : a.mode === 'swim' ? 1 - (a.sea ?? 1) : 0;
    if (other > 0.004) { const O = flipperPose(a.mode === 'land' ? 'swim' : 'land', a.phase, a.amp, a.glide ?? 0, a.turn ?? 0, this.species.gaitSync, (this.pose2 ||= newPose())); for (const k in P) P[k].lerp(O[k], other); }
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
    if (this.accessory) this.accessory.update(dt, a); // [album] her hitchhiker moves with her
  }

  // [album] A hitchhiker she carries: 'crab', 'remora', 'sprig', 'barnacles', or nothing (null). Only the hook lives
  // here. The riders are built by src/album/accessories.js, which sets TurtleModel.outfitter; without it nothing rides.
  setAccessory(id) {
    this.accessoryId = id || null;
    if (this.accessory) { this.accessory.dispose(); this.accessory = null; }
    if (this.accessoryId && TurtleModel.outfitter) this.accessory = TurtleModel.outfitter(this, this.accessoryId);
  }
  // [/album]
}
