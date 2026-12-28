// The reef kit: loads the modeled seabed life (reef_plants.glb, reef_animals.glb), the scanned
// rocks and corals and the limestone texture sets, and builds the materials they share.
// Everything here is drawn as instances that stream in around the camera (see Stream below),
// so the whole reef costs a few dozen draw calls however much of it there is.
//
// Vertex data the kit carries (tools/notes/reefkit.md): COLOR_0 is weights, not color. Each
// geometry is prepared once here: the weights move to `aW` (x sway reach in meters, y retract
// strength, z glow, w wall thickness) and `aRoot` (where a retracting tip pulls back to).
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std, U } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { FANS, makeFans } from './reef-fans.js';
import { simplifierReady } from '../core/simplify.js';

export const M = 2.1; // world units per real meter for sea life (the adult turtle is about 2 units long)

// Shared by every reef material.
export const REEF_U = {
  // the turtles close enough to startle a worm: xyz = where, w = how near counts (0 = nobody)
  uTurtle: { value: [new THREE.Vector4(0, 1e4, 0, 0), new THREE.Vector4(0, 1e4, 0, 0)] },
  // the surge: xy = its direction on the seabed (the current runs along the coast, x), z = period in seconds, w = strength
  uSurge: { value: new THREE.Vector4(0.97, 0.24, 7.0, 1.0) },
  // the hollow that glows when the light goes: x, z, how wide, how strongly (0 by day)
  uGlow: { value: new THREE.Vector4(0, 1e4, 15, 0) },
  // how much of the color that the water swallowed is given back to what is near her (see REEF_TRUE)
  uTrue: { value: 1 },
  uEyes: U.uEyes,
  // the two landmarks she steers by, the arch and the pinnacle in the open Gulf (x, z, how far around it): what lives on them
  // keeps its color from much further off (set in reef-places.js)
  uAfar: { value: [new THREE.Vector3(0, 1e5, 1), new THREE.Vector3(0, 1e5, 1)] },
};

// ---------------------------------------------------------------- shader pieces
// aInst: rgb = this instance's tint (r carries +2 on rock that takes the dark offshore stone),
// w = how far away it is still drawn, plus 1000 for the near twin of a pair of detail levels
// (cut off hard at that distance) or 2000 for the far twin (hidden nearer than uLodD).
const VERT_HEAD = /* glsl */ `
attribute vec4 aInst;
uniform vec4 uTurtle[2]; uniform vec4 uSurge; uniform float uLodD;
varying vec3 vTint; varying float vLayer; varying float vCut; varying float vSat;
#ifdef REEF_CARD
attribute float aTile;
uniform vec2 uGrid; uniform float uLodF;
varying float vCls; varying float vPic;
#endif
// how much of its pigment a thing keeps (0 the usual, 1 and 2 duller, 3 brighter, 4 all of it): the reds and blues of the
// kit are the ones water takes first
float reefSat(float code){ return code < 0.5 ? 1.0 : code < 1.5 ? 0.62 : code < 2.5 ? 0.36 : code < 3.5 ? 1.35 : 1.95; }
#ifdef REEF_KIT
attribute vec4 aW; attribute vec3 aRoot; attribute float aH;
varying vec3 vKit;
#endif
#ifdef REEF_ROCK
attribute vec2 aRk;
varying vec2 vRk;
#endif
`;

const VERT_BODY = /* glsl */ `
  vec3 iPos = instanceMatrix[3].xyz;
  float iH = hash12(iPos.xz * 1.37 + 3.1);
  {
    float dCam = distance(iPos, cameraPosition);
    float mode = floor(aInst.w / 1000.0), fd = aInst.w - mode * 1000.0;
    float lodD = uLodD;
    vSat = 1.0;
    vLayer = step(1.5, aInst.r);
    vTint = vec3(aInst.r - 2.0 * vLayer, aInst.gb);
    #ifdef REEF_KIT
    { float sc = floor(aInst.g / 4.0); vTint.rg = vec2(aInst.r, aInst.g - 4.0 * sc); vLayer = 0.0; vSat = reefSat(sc); }
    #endif
    #ifdef REEF_ROCK
    // (rock: how much lives on it, 0 to 4 quarters)
    { float pc = floor(aInst.g / 4.0); vTint.g = aInst.g - 4.0 * pc; vSat = pc * 0.25; }
    #endif
    #ifdef REEF_CARD
    // a far stand-in: r, g and b also carry where it takes over and how dull it is, how much it sways, which picture it shows
    float rc = floor(aInst.r / 4.0), swc = floor(aInst.g / 4.0), sid = floor(aInst.b / 4.0);
    vTint = vec3(aInst.r - 4.0 * rc, aInst.g - 4.0 * swc, aInst.b - 4.0 * sid);
    vLayer = 0.0;
    vSat = reefSat(floor(rc / 2.0));
    if (mod(rc, 2.0) > 0.5) lodD *= 0.5;
    vCls = step(10.5, sid) + step(19.5, sid);
    vPic = 2.0;
    if (vCls < 0.5) {
      if (sid > 8.5) lodD = uLodF;
      else {
        // a plume or a whip: three pictures standing crosswise look like what they are. Of the front and the side only the one
        // that is nearer to the view is there, turned the rest of the way to the lens, and one dissolves into the other
        // (vPic: 0 to 1 how much of this one, 2 all of it)
        mat3 im = mat3(instanceMatrix); float lx = length(im[0]), lz = length(im[2]);
        vec3 tc = cameraPosition - iPos; float el = abs(tc.y) / max(length(tc), 0.01); tc.y = 0.0; tc = normalize(tc + vec3(1e-4, 0.0, 0.0));
        float a = dot(tc, im[0]) / lx, b = dot(tc, im[2]) / lz, f = smoothstep(-0.1, 0.1, abs(b) - abs(a));
        if (aTile > 3.5) vPic = 2.4; // (a barrel: it is round already)
        else if (aTile < 1.5) {
          bool front = aTile < 0.5;
          vec3 ax = vec3(tc.z, 0.0, -tc.x); if ((front ? dot(ax, im[0]) : dot(ax, im[2])) < 0.0) ax = -ax;
          float off = front ? position.x * lx : position.z * lz;
          transformed.xz = vec2(dot(ax, im[0]) / (lx * lx), dot(ax, im[2]) / (lz * lz)) * off;
          vPic = front ? f : 2.0 + (1.0 - f) + 1.0;
        } else vPic = smoothstep(0.45, 0.75, el);
      }
    }
    #endif
    // far things shrink into the rock before their cell stops being drawn, so nothing pops
    float keep = 1.0 - smoothstep(fd * 0.8, fd, dCam);
    vCut = -1.0;
    // a pair of detail levels trade places through a dissolve two units deep, at the end of the three they share.
    // (the far one says so by a 4 on top: it has to take exactly the pixels that the near one leaves, or both have the same holes)
    if (mode > 0.5 && mode < 1.5) { keep = step(dCam, fd); vCut = (dCam - (fd - 2.0)) / 2.0; }
    else if (mode > 1.5) { keep *= step(lodD + 1.0, dCam); vCut = 4.0 + max(-1.0, 1.0 - (dCam - lodD - 1.0) / 2.0); }
    #ifdef REEF_PAVE
      keep = 1.0; // (a skin on the seabed is one instance at the origin: it has no distance of its own)
    #endif
    #ifdef REEF_CARD
    if (swc > 0.5) {
      mat3 im = mat3(instanceMatrix);
      vec3 dW = vec3(uSurge.x, 0.0, uSurge.y);
      vec3 od = vec3(dot(dW, im[0]) / dot(im[0], im[0]), dot(dW, im[1]) / dot(im[1], im[1]), dot(dW, im[2]) / dot(im[2], im[2]));
      float ph = uTime * (6.2832 / uSurge.z) - iPos.x * 0.02 - iPos.z * 0.012 + iH * 0.9;
      float sg = sin(ph) + 0.28 * sin(2.0 * ph + 1.1);
      float fr = swc < 1.5 ? 0.07 : swc < 2.5 ? 0.2 : 0.42;
      transformed += od * (length(im[1]) * fr * position.y * position.y * uSurge.w * sg * 0.85);
    }
    #endif
    #ifdef REEF_ROCK
      vRk = aRk;
    #endif
    #ifdef REEF_KIT
      // (z: how near the lens may come before this thing dissolves around it, by its size: a whip from a few
      // body lengths, a worm only at a hand's width, or it could never be looked at closely)
      vKit = vec3(aW.z, aW.w, min(2.4, 1.6 * aH * length(instanceMatrix[1].xyz)));
      #ifdef REEF_RETRACT
      if (aW.y > 0.001) {
        // a worm or a polyp pulls in when a turtle comes close (each one a little sooner or later than its neighbor)
        float rk = 0.0;
        for (int i = 0; i < 2; i++) {
          float rr = uTurtle[i].w * (0.7 + 0.6 * iH);
          if (rr > 0.0) rk = max(rk, 1.0 - smoothstep(rr * 0.8, rr, distance(iPos, uTurtle[i].xyz)));
        }
        transformed = mix(transformed, aRoot, clamp(rk * aW.y, 0.0, 1.0));
      }
      #endif
      #ifdef REEF_ANIMAL
      {
        // antennae, spines and eye stalks stir; a mantle breathes
        float t = uTime * 0.9 + iH * 40.0;
        vec3 q = position * 21.0;
        if (aW.x > 0.00001) transformed += vec3(sin(t + q.z + q.y), 0.45 * sin(t * 1.3 + q.x * 1.3), cos(t * 0.8 + q.x - q.y)) * aW.x;
        if (aW.z > 0.00001) transformed += normal * aW.z * sin(uTime * 1.5 + iH * 20.0 + position.z * 9.0);
      }
      #else
      if (aW.x > 0.00001) {
        // the surge: the whole reef leans one way and back together, tips most, each stem a beat off its neighbor
        mat3 im = mat3(instanceMatrix);
        vec3 od = normalize(vec3(uSurge.x, 0.0, uSurge.y) * im);
        vec3 oc = normalize(vec3(-uSurge.y, 0.0, uSurge.x) * im);
        float ph = uTime * (6.2832 / uSurge.z) - iPos.x * 0.02 - iPos.z * 0.012 + iH * 0.9;
        float sg = sin(ph) + 0.28 * sin(2.0 * ph + 1.1);
        float fl = sin(uTime * 2.1 + iH * 31.0 + position.y * 7.0 + position.x * 5.0);
        float b = aW.x * uSurge.w * (sg * 0.85 + fl * 0.14);
        transformed += od * b + oc * (aW.x * uSurge.w * 0.12 * sin(uTime * 1.3 + iH * 17.0 + position.y * 4.0));
        // (a stem that leans keeps its length)
        transformed.y -= 0.45 * b * b / max(position.y, 0.05);
      }
      #endif
    #endif
    transformed *= keep;
  }
`;

// patchMaterial's world normal skips the inverse scale, which matters on a ledge three times as long as it is deep
const VERT_NORMAL_FIX = /* glsl */ `
  #ifdef USE_INSTANCING
  { mat3 im = mat3(instanceMatrix); vec3 nn = objectNormal / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])); vWNrm = normalize(mat3(modelMatrix) * (im * nn)); }
  #endif
  // (while it hands over to its picture a blended thing lies in front of it, half a unit nearer in depth, and fades out over it:
  // a curved fan and a flat picture of it that cut through each other showed as two wedges)
  #if defined(REEF_KIT) && defined(REEF_BLEND)
  if (vCut > 0.0 && vCut < 1.0) { float vz = mvPosition.z + 0.6 * smoothstep(0.0, 0.3, vCut); if (vz < -1.0) gl_Position.z = (projectionMatrix[2][2] * vz + projectionMatrix[3][2]) * gl_Position.w / -vz; }
  #endif
  #ifdef REEF_CARD
  { float tl = floor(aInst.b / 4.0) * 3.0 + mod(aTile, 4.0); vMapUv = (vec2(mod(tl, uGrid.x), floor(tl / uGrid.x)) + 0.02 + uv * 0.96) / uGrid; }
  #endif
`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vTint; varying float vLayer; varying float vCut; varying float vSat;
uniform vec4 uGlow; uniform float uTrue; uniform float uEyes; uniform vec3 uAfar[2];
// living color that gives back its own light: every colony breathes a little, each in its own time
vec3 reefGlow(vec3 c, vec3 p){
  if (uGlow.w < 0.003) return vec3(0.0);
  float k = uGlow.w * (1.0 - smoothstep(uGlow.z * 0.75, uGlow.z * 1.2, distance(p.xz, uGlow.xy)));
  float m = max(max(c.r, c.g), max(c.b, 0.02));
  vec3 q = c / m;
  return q * q * smoothstep(0.06, 0.95, m) * k * (0.72 + 0.28 * sin(uTime * 0.7 + 6.0 * vnoise(p.xz * 0.45)));
}
#ifdef REEF_KIT
varying vec3 vKit;
uniform float uTexSize; uniform float uMute;
#endif
// a screen pattern with no visible structure, steady from frame to frame (only for what the lens itself brushes past: spread
// over a whole fan or along the edge of a meadow it is a cloud of dots, on Low most of all)
float reefIGN(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
// how much of a thing is there while two detail levels trade places (1 all of it, for what is blended: see blended below)
float gThere = 1.0;
// the lens passes through whatever it touches instead of being walled in by it, and one detail level hands over to the next:
// first the far one comes up softly round the near one, then the near one goes. Never by dots
// (own: how much of that is left in her own eyes. There the lens is meant to be this near, and is kept out of what is solid)
void reefLens(float reach, float own){
  float cdn = length(cameraPosition - vWPos); reach = mix(reach, min(reach, own), uEyes);
  if (cdn < reach && reefIGN(gl_FragCoord.xy) > (cdn - 0.25 * reach) / (0.75 * reach)) discard;
  bool far = vCut > 2.0; float t = far ? 5.0 - vCut : vCut;
  if (far ? t > 1.0 : t < 0.0) return;
  #ifdef REEF_BLEND
    gThere = clamp(far ? 5.0 * t - 1.5 : 3.5 - 5.0 * t, 0.0, 1.0); // (quickly: the two cut through each other while both are there)
  #else
    // what is not blended goes patch by patch, by a pattern that lies on the thing itself (of two rocks each takes what the other leaves)
    float at = 0.02 + 0.96 * clamp(0.7 * vnoise(vWPos.xz * 1.7 + vWPos.y * 1.3) + 0.3 * vObj.y, 0.0, 1.0);
    #ifdef REEF_ROCK
      if (far ? t < at : t >= at) discard;
    #else
      if (t > 0.5 + 0.5 * at) discard;
    #endif
  #endif
}
`;

// Water takes red first: at eight meters rose is violet and orange is mud, and a reef painted in seven colors comes out in
// two. A diver sees them again in the beam of a lamp, and the eye that has been down a while makes up the rest. So what
// is near her gets its reds back, less and less with distance, and the haze keeps what is far.
const REEF_TRUE = /* glsl */ `
  {
    float tD = distance(cameraPosition, vWPos), aF = max(0.7 - 0.7 * smoothstep(uAfar[0].z, uAfar[0].z + 5.0, distance(vWPos.xz, uAfar[0].xy)), 1.0 - smoothstep(uAfar[1].z, uAfar[1].z + 5.0, distance(vWPos.xz, uAfar[1].xy))), pale = max(diffuseColor.r, diffuseColor.g);
    #ifdef REEF_ROCK
      aF *= 0.4; // (the blots on bare rock hold back: from far off it is the big sponges and the fans that make the shape)
    #endif
    // (a cream one is bright enough by itself: it burned out close up)
    totalEmissiveRadiance += diffuseColor.rgb * (1.0 - 0.7 * smoothstep(0.55, 1.2, min(pale, diffuseColor.g + 0.35))) * vec3(0.52, 0.18, 0.15) * exp(min(tD, 16.0 + 24.0 * aF) * uFogExt.rgb * 0.75) * uTrue * (1.0 - smoothstep(9.0 + 31.0 * aF, 34.0 + 61.0 * aF, tD)) * (0.62 + 0.38 * normalize(vWNrm).y);
  }`;

// Cutouts (sea fan lattice, plume feathers, blades) thin out and sparkle under a plain alpha test once their holes shrink
// below a pixel. So they are blended: near, the edge of the picture is one pixel wide; far, the averaged alpha is how much of
// the water behind shows through, and a distant fan is an even veil.
const FRAG_CUTOUT = /* glsl */ `
  float kitA = diffuseColor.a;
  #ifdef USE_MAP
  {
    vec2 tx = vMapUv * uTexSize;
    float lod = 0.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx))) + 1e-8);
    kitA = mix(clamp((kitA - 0.5) / max(fwidth(kitA), 0.02) + 0.5, 0.0, 1.0), clamp((kitA - 0.14) / 0.72, 0.0, 1.0), smoothstep(0.7, 2.2, lod));
  }
  #endif
  if (vKit.y < 0.99) {
    // glassy walls (sea squirts): thicker and more visible where the wall turns edge on
    vec3 Vq = normalize(cameraPosition - vWPos);
    float fres = pow(1.0 - abs(dot(normalize(vWNrm), Vq)), 2.0);
    kitA = clamp((clamp(diffuseColor.a + fres * (0.22 + 0.45 * vKit.y) + 0.18, 0.0, 1.0) - 0.08) / 0.84, 0.0, 1.0);
  }
  kitA *= gThere;
  if (kitA < 0.1) discard;
  diffuseColor.a = kitA;
`;

// Soft edges without dots. Drawn with the world, after everything solid (a decal, for ScenePass and the water), and still
// writing depth: what stands behind a soft edge is the sand, a rock or the water, and those are all there by then.
// order: the skins on the sand, the far pictures, then the models that take over from them: the wide veils of the fans before the
// plumes and whips that stand in front of them, or a rim of bare water runs round every feather.
function blended(m, order) {
  m.transparent = true; m.forceSinglePass = true;
  Object.assign(m.userData, { decal: true, solid: true, order });
  return m;
}

function kitMaps(src, tier) {
  const p = { color: 0xffffff, metalness: 0, roughness: src.roughnessMap ? 1 : (src.roughness ?? 0.8) };
  for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap']) if (src[k]) { p[k] = src[k]; src[k].anisotropy = tier.aniso ?? 8; }
  if (src.normalScale) p.normalScale = src.normalScale.clone();
  return p;
}
const defs = (tier, extra) => Object.assign(tier.id === 'low' ? {} : { REEF_RETRACT: 1 }, extra);
// where a modeled thing hands over to its far stand-in (world units from the camera)
export const lodOf = (tier) => (tier.id === 'high' ? 13 : tier.id === 'medium' ? 11 : 9);
// (a grown sea fan is two hundred triangles and the biggest thing on the reef: it stays itself for longer)
export const fanLod = (tier) => (tier.id === 'high' ? 24 : tier.id === 'medium' ? 18 : 12);

// Sponges, whips, fans, plumes, worms, anemones and sea squirts: one material for the whole soft atlas.
export function softMaterial(src, tier, size = 2048) {
  const low = tier.id === 'low';
  return blended(std({ ...kitMaps(src, tier), side: THREE.DoubleSide }, {
    key: 'reef_soft', caustics: 0.75, rim: 0.0, translucency: low ? 0 : 0.28,
    defines: defs(tier, { REEF_KIT: 1, REEF_BLEND: 1 }),
    uniforms: { ...REEF_U, uLodD: { value: lodOf(tier) }, uTexSize: { value: size }, uMute: { value: 0.46 } },
    vertexHead: VERT_HEAD, vertexTransform: VERT_BODY, vertexBody: VERT_NORMAL_FIX,
    fragHead: FRAG_HEAD,
    fragDiffuse: /* glsl */ `
      reefLens(vKit.z, 0.2);
      ${FRAG_CUTOUT}
      {
        // what a diver sees is duller than a studio render, and every colony is its own shade
        float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
        diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, uMute * vSat) * vTint;
        // rooted: darker where it meets the rock
        diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(0.0, 0.07, vObj.y);
      }`,
    // the azure vase is the one thing down here that fluoresces, and only faintly
    // (only where its own blue was left to it: a rose or an orange vase glowed blue as well)
    fragEmissive: `${REEF_TRUE} totalEmissiveRadiance += vec3(0.015, 0.07, 0.12) * vKit.x * (0.4 + 0.6 * uDay) * smoothstep(1.4, 1.9, vSat) + reefGlow(diffuseColor.rgb, vWPos) * (0.35 + 0.65 * vKit.x);`,
  }), -2);
}

// The grown sea fans (reef-fans.js). Their picture holds the form of the branches, not a color: each is lit as the round rod it is,
// dark and deep in color at the stem, paler and dusted with polyps where it is thin, and no two colonies quite the same shade.
export function fanMaterial(map, tier, size) {
  const low = tier.id === 'low';
  return blended(std({ map, color: 0xffffff, metalness: 0, roughness: 0.82, side: THREE.DoubleSide }, {
    key: 'reef_fan', caustics: 0.7, rim: 0.0, translucency: low ? 0 : 0.34,
    defines: { REEF_KIT: 1, REEF_FAN: 1, REEF_BLEND: 1 },
    uniforms: { ...REEF_U, uLodD: { value: fanLod(tier) }, uTexSize: { value: size }, uMute: { value: 0.46 } },
    vertexHead: VERT_HEAD, vertexTransform: VERT_BODY, vertexBody: VERT_NORMAL_FIX,
    fragHead: `${FRAG_HEAD}\nvec3 fanN = vec3(0.0, 0.0, 1.0);`,
    fragDiffuse: /* glsl */ `
      reefLens(vKit.z, 0.2);
      vec4 fanT = diffuseColor;
      ${FRAG_CUTOUT}
      {
        float fD = distance(cameraPosition, vWPos), fNear = 1.0 - smoothstep(7.0, 20.0, fD);
        vec2 e = (fanT.gb * 2.0 - 1.0) * fNear;
        fanN = vec3(e, sqrt(max(0.0, 1.0 - dot(e, e))));
        float stout = fanT.r, up = clamp(vObj.y * 1.75, 0.0, 1.0);
        vec3 c = vTint; float l = dot(c, vec3(0.3, 0.55, 0.15));
        // the stem and the ribs: the same color, deep; out at the rim a breath of cream
        vec3 deep = c * c / max(max(c.r, c.g), max(c.b, 0.3)) * 0.5, pale = mix(c * 0.92, vec3(l) * vec3(1.12, 1.02, 0.94), 0.18);
        // a big fan is not one shade: clouds of warmer and cooler, and duller where it is old, at the foot
        float cl = vnoise(vObj.xy * 7.0 + vTint.xy * 13.0 + vObj.z * 3.0);
        c = mix(deep, pale, smoothstep(0.42, 0.03, stout) * (0.3 + 0.7 * up));
        c *= mix(vec3(0.84, 0.9, 1.06), vec3(1.1, 1.0, 0.9), cl);
        // polyps: a fine pale dust on the branches, seen from close by
        float po = vnoise(vMapUv * uTexSize * vec2(0.86, 0.43) + 3.1), pk = 1.0 - smoothstep(2.5, 8.0, fD);
        c = mix(c, mix(c, vec3(l), 0.35) * 1.5, smoothstep(0.56, 0.86, po) * 0.55 * pk);
        c *= 1.0 - 0.42 * smoothstep(0.55, 0.15, po) * pk;
        // round: the side turned away is in its own shade, and more light comes from above
        c *= mix(0.8, 0.24 + 0.72 * fanN.z + 0.2 * fanN.y, fNear);
        diffuseColor.rgb = c * (0.45 + 0.55 * smoothstep(0.0, 0.12, vObj.y));
      }`,
    fragNormal: /* glsl */ `
      {
        vec3 fN = normalize(vWNrm), fT = normalize(cross(vec3(0.0, 1.0, 0.001), fN)), fB = cross(fN, fT);
        float sd = dot(fN, cameraPosition - vWPos) < 0.0 ? -1.0 : 1.0;
        normal = normalize((viewMatrix * vec4(fT * fanN.x + fB * fanN.y + fN * (sd * max(fanN.z, 0.12)), 0.0)).xyz);
      }`,
    fragEmissive: `${REEF_TRUE} totalEmissiveRadiance += reefGlow(diffuseColor.rgb, vWPos) * 0.35;`,
  }), -2.6);
}

// Seagrass and algae: thin blades lit from both sides, glowing a little against the sun.
export function greensMaterial(src, tier) {
  const low = tier.id === 'low';
  return blended(std({ ...kitMaps(src, tier), side: THREE.DoubleSide }, {
    key: 'reef_greens', caustics: 0.8, translucency: low ? 0 : 0.5,
    defines: { REEF_KIT: 1, REEF_BLEND: 1 },
    uniforms: { ...REEF_U, uLodD: { value: lodOf(tier) }, uTexSize: { value: 1024 }, uMute: { value: 0.78 } },
    vertexHead: VERT_HEAD, vertexTransform: VERT_BODY, vertexBody: VERT_NORMAL_FIX,
    fragHead: FRAG_HEAD,
    fragDiffuse: /* glsl */ `
      reefLens(min(vKit.z, 1.6), 0.2);
      ${FRAG_CUTOUT}
      {
        float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
        diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, uMute) * vTint;
        // blades stand in each other's shade at the base
        diffuseColor.rgb *= 0.4 + 0.6 * smoothstep(0.0, 0.16, vObj.y);
      }`,
    // a flat blade lit as a blade flickers light and dark as it turns: lean its shading toward the sky
    fragNormal: /* glsl */ `
      {
        vec3 nWd = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        nWd = normalize(mix(nWd, vec3(0.0, 1.0, 0.0), 0.62));
        normal = normalize((viewMatrix * vec4(nWd, 0.0)).xyz);
      }`,
  }), -2.4);
}

// Bottom animals: crabs, conchs, urchins, lobsters and the rest of the animals atlas.
export function animalMaterial(src, tier) {
  return std({ ...kitMaps(src, tier) }, {
    key: 'reef_animals', caustics: 0.75,
    defines: defs(tier, { REEF_KIT: 1, REEF_ANIMAL: 1 }),
    uniforms: { ...REEF_U, uLodD: { value: lodOf(tier) }, uTexSize: { value: 2048 }, uMute: { value: 0.72 } },
    vertexHead: VERT_HEAD, vertexTransform: VERT_BODY, vertexBody: VERT_NORMAL_FIX,
    fragHead: FRAG_HEAD,
    fragDiffuse: /* glsl */ `
      reefLens(min(vKit.z, 1.2), 0.1);
      {
        float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
        diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, uMute) * vTint;
        diffuseColor.rgb *= 0.6 + 0.4 * smoothstep(0.0, 0.03, vObj.y);
      }`,
  });
}

// Stony corals: the scans are bleached skeletons, so the living color comes from the instance tint.
export function coralMaterial(src, tier) {
  const p = kitMaps(src, tier);
  return std(p, {
    key: 'reef_coral', caustics: 0.9,
    detail: { scale: 46, strength: 0.16, far: 9 },
    uniforms: { ...REEF_U, uLodD: { value: lodOf(tier) } },
    vertexHead: VERT_HEAD, vertexTransform: VERT_BODY, vertexBody: VERT_NORMAL_FIX,
    fragHead: FRAG_HEAD,
    fragDiffuse: /* glsl */ `
      reefLens(2.6, 0.05);
      {
        // tissue over the skeleton: the scan's grooves stay darker, the ridges take the color
        float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
        vec3 live = vTint * (0.35 + 0.95 * smoothstep(0.08, 0.75, l));
        float mott = vnoise(vWPos.xz * 2.3 + vWPos.y * 1.7);
        live *= 0.86 + 0.28 * mott;
        // dead patches and the rim where it meets the rock: grey turf
        float dead = smoothstep(0.74, 0.86, vnoise(vWPos.xz * 0.9 + 17.0 + vWPos.y));
        diffuseColor.rgb = mix(live, vec3(0.36, 0.37, 0.31) * (0.5 + 0.8 * l), dead * 0.6);
      }`,
    fragRoughness: 'roughnessFactor = max(roughnessFactor, 0.82);',
    fragEmissive: `${REEF_TRUE} totalEmissiveRadiance += reefGlow(diffuseColor.rgb, vWPos) * 0.75;`,
  });
}

// Limestone: the rock_reef and rock_coast scans projected from three sides, so a boulder scaled to a ledge
// keeps true-size pits, with what grows on hard bottom painted over it and sand banked against its foot.
// pave: the same rock as a skin on the seabed (hard bottom flush with the sand), breaking up into sand at its edge.
// how near a low rock is drawn in full (see slabFar in reef.js)
export const rockLod = (tier) => (tier.id === 'high' ? 20 : tier.id === 'medium' ? 14 : 10);
export function rockMaterial(pbr, tier, pave = false) {
  const m = std({ color: 0xffffff, roughness: 0.95, metalness: 0, ...(pave ? { polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -3, depthWrite: false } : {}) }, {
    key: pave ? 'reef_pave' : 'reef_rock', caustics: 1.0,
    defines: pave ? { REEF_ROCK: 1, REEF_PAVE: 1 } : { REEF_ROCK: 1 },
    uniforms: {
      ...REEF_U, uLodD: { value: rockLod(tier) },
      uRockCH: { value: pbr.colH }, uRockNA: { value: pbr.norAR },
      uRockS: { value: new THREE.Vector2(1 / (1.5 * M), 1 / (2.0 * M)) }, // one tile covers 1.5 m (reef) and 2 m (coast)
      uSandCol: { value: new THREE.Color(0.47, 0.43, 0.32) },
    },
    vertexHead: VERT_HEAD, vertexTransform: VERT_BODY, vertexBody: VERT_NORMAL_FIX,
    fragHead: /* glsl */ `
      ${FRAG_HEAD}
      varying vec2 vRk;
      uniform mediump sampler2DArray uRockCH; uniform mediump sampler2DArray uRockNA; uniform vec2 uRockS; uniform vec3 uSandCol;
      vec3 gRkN = vec3(0.0); float gRkR = 0.9; float gRkAO = 1.0; float gRkSand = 0.0; float gRkLive = 0.0;
      void rockTri(vec3 p, vec3 n, float layer, float sc, out vec4 ch, out vec4 na, out vec3 bump){
        vec3 w = pow(abs(n), vec3(5.0)); w /= (w.x + w.y + w.z + 1e-4);
        vec2 ux = p.zy * sc, uy = p.xz * sc, uz = p.xy * sc;
        vec4 cx = texture(uRockCH, vec3(ux, layer)), cy = texture(uRockCH, vec3(uy, layer)), cz = texture(uRockCH, vec3(uz, layer));
        vec4 nx = texture(uRockNA, vec3(ux, layer)), ny = texture(uRockNA, vec3(uy, layer)), nz = texture(uRockNA, vec3(uz, layer));
        ch = cx * w.x + cy * w.y + cz * w.z;
        na = nx * w.x + ny * w.y + nz * w.z;
        vec2 tx = (nx.xy * 2.0 - 1.0) * vec2(1.0, -1.0), ty = (ny.xy * 2.0 - 1.0) * vec2(1.0, -1.0), tz = (nz.xy * 2.0 - 1.0) * vec2(1.0, -1.0);
        bump = vec3(0.0, tx.y, tx.x) * w.x + vec3(ty.x, 0.0, ty.y) * w.y + vec3(tz.x, tz.y, 0.0) * w.z;
      }`,
    fragDiffuse: /* glsl */ `
      reefLens(1.1, 0.05);
      {
        vec3 nW = normalize(vWNrm);
        float sandK = vRk.y;
        #ifdef REEF_PAVE
        {
          // the skin ends in a ragged edge, and dissolves there into the real sand under it (painting sand
          // of its own would lay a flat patch over the ripples)
          float pn = vnoise(vWPos.xz * 0.9) * 0.5 + vnoise(vWPos.xz * 3.7 + 5.0) * 0.32 + vnoise(vWPos.xz * 13.0) * 0.18;
          float edge = pn * 0.85 + 0.1;
          diffuseColor.a = smoothstep(edge, edge + 0.3, vRk.y);
          if (diffuseColor.a < 0.01) discard;
          sandK = 0.55 * (1.0 - smoothstep(edge, edge + 0.35, vRk.y));
        }
        #endif
        vec4 ch, na; vec3 bump;
        rockTri(vWPos, nW, vLayer, vLayer > 0.5 ? uRockS.y : uRockS.x, ch, na, bump);
        gRkN = bump; gRkR = na.a; gRkAO = na.b;
        vec3 c = ch.rgb;
        // broad variation, so a long ledge is not one tile repeated
        float m1 = fbm2(vWPos.xz * 0.11 + vWPos.y * 0.07), m2 = vnoise(vWPos.xz * 0.9 + vWPos.y * 1.3);
        c *= 0.74 + 0.5 * m1;
        float up = smoothstep(0.1, 0.8, nW.y);
        float lit = smoothstep(-70.0, -22.0, vWPos.y); // less grows on rock the deeper it lies
        // what grows on hard bottom: algal turf on the lit tops, dusty pink coralline crust, dark sponge crust in the shade
        float turf = up * smoothstep(0.4, 0.68, fbm2(vWPos.xz * 0.55 + 3.1)) * lit;
        c = mix(c, c * vec3(0.5, 0.54, 0.34), turf * 0.8);
        float crust = smoothstep(0.58, 0.76, vnoise(vWPos.xz * 1.7 + vWPos.y * 2.1 + 9.0)) * (1.0 - turf) * lit;
        c = mix(c, vec3(0.44, 0.35, 0.39) * (0.65 + 0.6 * ch.a), crust * 0.5);
        if (vSat > 0.01) {
          // living rock: crusts of sponge and coralline algae in patches, each patch one color
          // (seen square on from the side that a face looks to: on the arch they were drawn out into stripes)
          vec3 an = abs(normalize(vWNrm)); vec2 q = an.y > 0.62 ? vWPos.xz : an.x > an.z ? vWPos.zy + 40.0 : vWPos.xy + 80.0;
          vec2 w = q * 0.85 + 1.5 * vec2(vnoise(q * 1.1 + 7.0), vnoise(q * 1.1 + 31.0)) + 0.35 * vnoise(q * 4.3), wc = floor(w), wf = abs(fract(w) - 0.5);
          float hue = hash12(wc + 3.7), size = hash12(wc * 1.7 + 9.1), rag = vnoise(q * 3.1 + 3.0) * 0.55 + vnoise(q * 9.0) * 0.45;
          vec3 live = hue < 0.27 ? vec3(0.66, 0.24, 0.05) : hue < 0.42 ? vec3(0.44, 0.05, 0.06) : hue < 0.66 ? vec3(0.6, 0.19, 0.27) : hue < 0.84 ? vec3(0.68, 0.47, 0.06) : vec3(0.36, 0.44, 0.07);
          // (ragged blots that thin out toward the edge of their patch, never a map of stripes)
          float cov = smoothstep(0.02, 0.2, 0.44 - max(wf.x, wf.y) + (rag - 0.5) * 0.5 - 0.2 * step(size, 0.4) - 0.14 * smoothstep(0.4, 0.95, nW.y));
          c = mix(c, live * (0.55 + 0.75 * ch.a) * (0.8 + 0.4 * m1), cov * vSat * lit * 0.88);
          gRkLive = cov * vSat;
        }
        float shade = smoothstep(0.15, -0.5, nW.y) * (1.0 - 0.7 * vSat);
        c = mix(c, c * vec3(0.5, 0.4, 0.38), shade * 0.65);
        // pits and solution holes stay dark
        c *= mix(0.5, 1.0, smoothstep(0.08, 0.5, ch.a));
        c *= vTint;
        // sand lies in the hollows and banks up against the foot
        float sand = sandK * smoothstep(0.2, 0.75, nW.y + (0.5 - ch.a) * 0.7 + (m2 - 0.5) * 0.6);
        // (grain and a hint of ripple, so sand lying on rock is not a flat wash)
        float grain = 0.9 + 0.2 * vnoise(vWPos.xz * 11.0) + 0.05 * sin(vWPos.z * 6.5 + vnoise(vWPos.xz * 0.6) * 7.0);
        c = mix(c, uSandCol * (0.88 + 0.24 * m2) * grain * mix(vec3(1.0), vTint, 0.5), sand);
        gRkSand = sand;
        diffuseColor.rgb = c * vRk.x;
      }`,
    fragRoughness: 'roughnessFactor = mix(0.82 + 0.18 * gRkR, 0.96, gRkSand);',
    fragEmissive: `{ vec3 e0 = totalEmissiveRadiance; ${REEF_TRUE} totalEmissiveRadiance = mix(e0, totalEmissiveRadiance, 0.12 + 0.88 * gRkLive); } totalEmissiveRadiance += reefGlow(diffuseColor.rgb, vWPos) * 0.35 * gRkLive;`,
    fragNormal: /* glsl */ `
      {
        vec3 nWd = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        nWd = normalize(nWd + gRkN * (0.9 - 0.7 * gRkSand));
        normal = normalize((viewMatrix * vec4(nWd, 0.0)).xyz);
      }`,
    fragAO: /* glsl */ `
      { float ao = mix(1.0, gRkAO, 0.75) * mix(0.55, 1.0, vRk.x); reflectedLight.indirectDiffuse *= ao; reflectedLight.directDiffuse *= mix(1.0, ao, 0.45); }`,
  });
  return pave ? blended(m, -5) : m;
}

// The understory of a seagrass meadow: short shoots, drift and shade, drawn as a skin on the sand so the
// meadow reads as a dark bed from above and from far away, where the tufts thin out.
export function carpetMaterial(mask, rect) {
  return blended(std({ color: 0xffffff, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -3, depthWrite: false }, {
    key: 'reef_carpet', caustics: 0.85,
    uniforms: { uMeadow: { value: mask }, uMeadowRect: { value: rect } },
    fragHead: 'uniform sampler2D uMeadow; uniform vec4 uMeadowRect;',
    fragDiffuse: /* glsl */ `
      {
        float mk = texture2D(uMeadow, (vWPos.xz - uMeadowRect.xy) / uMeadowRect.zw).r;
        float camD = length(cameraPosition - vWPos);
        float n = vnoise(vWPos.xz * 1.1) * 0.4 + vnoise(vWPos.xz * 6.1 + 4.0) * 0.35 + vnoise(vWPos.xz * 27.0) * 0.25;
        // up close the sand shows between the shoots; from a distance the bed closes over
        float cover = smoothstep(0.1, 0.6, mk) * mix(0.8, 1.15, smoothstep(3.0, 30.0, camD)) * (0.62 + 0.9 * n);
        diffuseColor.a = clamp((cover - 0.04) / 0.96, 0.0, 1.0);
        if (diffuseColor.a < 0.01) discard;
        // blades combed by the surge: streaks along the current
        float streak = vnoise(vec2(vWPos.x * 1.1 + vWPos.z * 0.3, vWPos.z * 9.0 - vWPos.x * 2.2));
        vec3 g = mix(vec3(0.085, 0.12, 0.05), vec3(0.19, 0.25, 0.1), streak);
        g = mix(g, vec3(0.24, 0.21, 0.12), smoothstep(0.62, 0.8, vnoise(vWPos.xz * 0.6 + 31.0)) * 0.5);
        diffuseColor.rgb = g * (0.8 + 0.4 * vnoise(vWPos.xz * 0.13));
      }`,
  }), -4);
}

// ---------------------------------------------------------------- geometry helpers
// Fewer triangles for distance, by snapping vertices to a grid. With keepUV the texture seams of a scan
// survive: each seam side keeps its own UV while both sides share one position, so no cracks open.
export function clusterLOD(geo, res, keepUV = true) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = keepUV ? geo.attributes.uv : null;
  const idx = geo.index ? geo.index.array : null;
  const n = pos.count, nt = (idx ? idx.length : n) / 3;
  geo.computeBoundingBox();
  const bb = geo.boundingBox, size = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z), cell = size / res;
  const R = res + 2;
  // texture islands: vertices joined through triangles
  const par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  if (uv && idx) for (let t = 0; t < nt; t++) { const a = find(idx[t * 3]), b = find(idx[t * 3 + 1]), c = find(idx[t * 3 + 2]); par[b] = a; par[find(c)] = a; }
  const cellOf = new Int32Array(n);
  const cells = new Map(); // cell id -> { x, y, z, n }
  for (let i = 0; i < n; i++) {
    const cx = Math.floor((pos.getX(i) - bb.min.x) / cell), cy = Math.floor((pos.getY(i) - bb.min.y) / cell), cz = Math.floor((pos.getZ(i) - bb.min.z) / cell);
    const id = (cx * R + cy) * R + cz;
    cellOf[i] = id;
    let c = cells.get(id);
    if (!c) cells.set(id, (c = { x: 0, y: 0, z: 0, n: 0 }));
    c.x += pos.getX(i); c.y += pos.getY(i); c.z += pos.getZ(i); c.n++;
  }
  for (const c of cells.values()) { c.x /= c.n; c.y /= c.n; c.z /= c.n; }
  const clusters = new Map(); // cell id + island -> output vertex
  const outP = [], outN = [], outU = [], best = [];
  const vOut = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const key = uv ? cellOf[i] + ':' + find(i) : cellOf[i];
    let k = clusters.get(key);
    const c = cells.get(cellOf[i]);
    if (k === undefined) {
      k = outP.length / 3;
      clusters.set(key, k);
      outP.push(c.x, c.y, c.z); outN.push(0, 0, 0); if (uv) outU.push(0, 0); best.push(1e9);
    }
    vOut[i] = k;
    outN[k * 3] += nor.getX(i); outN[k * 3 + 1] += nor.getY(i); outN[k * 3 + 2] += nor.getZ(i);
    if (uv) {
      const d = (pos.getX(i) - c.x) ** 2 + (pos.getY(i) - c.y) ** 2 + (pos.getZ(i) - c.z) ** 2;
      if (d < best[k]) { best[k] = d; outU[k * 2] = uv.getX(i); outU[k * 2 + 1] = uv.getY(i); }
    }
  }
  const outI = [];
  for (let t = 0; t < nt; t++) {
    const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
    if (cellOf[a] === cellOf[b] || cellOf[b] === cellOf[c] || cellOf[a] === cellOf[c]) continue;
    outI.push(vOut[a], vOut[b], vOut[c]);
  }
  for (let k = 0; k < outN.length; k += 3) { const l = Math.hypot(outN[k], outN[k + 1], outN[k + 2]) || 1; outN[k] /= l; outN[k + 1] /= l; outN[k + 2] /= l; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(outP, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(outN, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(outU, 2));
  g.setIndex(outI);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

// The top of a rock as a height grid (seen from straight above), so life can be rooted on it wherever
// an instance of that rock stands. h is -1e9 where the rock has no top.
export function bakeTop(geo, N = 48) {
  const pos = geo.attributes.position, idx = geo.index ? geo.index.array : null;
  geo.computeBoundingBox();
  const bb = geo.boundingBox, x0 = bb.min.x, z0 = bb.min.z, dx = (bb.max.x - x0) / (N - 1), dz = (bb.max.z - z0) / (N - 1);
  const h = new Float32Array(N * N).fill(-1e9);
  const nt = (idx ? idx.length : pos.count) / 3;
  for (let t = 0; t < nt; t++) {
    const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
    const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a), bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b), cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
    // only faces that look up
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (ny <= 0 || Math.abs(den) < 1e-12) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / dx)), i1 = Math.min(N - 1, Math.floor((Math.max(ax, bx, cx) - x0) / dx));
    const j0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / dz)), j1 = Math.min(N - 1, Math.floor((Math.max(az, bz, cz) - z0) / dz));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = x0 + i * dx, pz = z0 + j * dz;
      const wa = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / den, wb = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / den, wc = 1 - wa - wb;
      if (wa < -1e-4 || wb < -1e-4 || wc < -1e-4) continue;
      const y = wa * ay + wb * by + wc * cy;
      if (y > h[j * N + i]) h[j * N + i] = y;
    }
  }
  return { h, N, x0, z0, dx, dz, yMax: bb.max.y };
}
// Height of that top at a point in the rock's own space (nearest grid sample), or -1e9 off the rock.
export function topAt(top, ox, oz) {
  const i = Math.round((ox - top.x0) / top.dx), j = Math.round((oz - top.z0) / top.dz);
  if (i < 0 || j < 0 || i >= top.N || j >= top.N) return -1e9;
  return top.h[j * top.N + i];
}

// Move a kit mesh's COLOR_0 weights into the attributes the reef shaders read.
// spec: sway (meters at the tips), swayPow, retract (0..1), glow (0..1), breathe (animals: meters), rootMode
export function prepKit(mesh, spec = {}) {
  const g = mesh.geometry.clone();
  const col = g.attributes.color, pos = g.attributes.position, n = pos.count;
  const w = new Float32Array(n * 4), root = new Float32Array(n * 3);
  // where retracting tips go: the top of the part that does not retract (a worm's tube mouth, an anemone's disc)
  let rx = 0, ry = 0, rz = 0, rn = 0;
  if (spec.retract && col) {
    let top = -1e9;
    for (let i = 0; i < n; i++) if (col.getY(i) < 0.03 && pos.getY(i) > top) top = pos.getY(i);
    for (let i = 0; i < n; i++) if (col.getY(i) < 0.03 && pos.getY(i) > top - 0.012) { rx += pos.getX(i); ry += pos.getY(i); rz += pos.getZ(i); rn++; }
    if (rn) { rx /= rn; ry = ry / rn - 0.006; rz /= rn; }
  }
  // (nothing to pull back into: leave the mesh as it is rather than fold it to its origin)
  const pull = spec.retract && rn ? spec.retract : 0;
  for (let i = 0; i < n; i++) {
    const R = col ? col.getX(i) : 0, G = col ? col.getY(i) : 0, B = col ? col.getZ(i) : 0, A = col && col.itemSize > 3 ? col.getW(i) : 1;
    w[i * 4] = (spec.sway || 0) * Math.pow(R, spec.swayPow ?? 2);
    w[i * 4 + 1] = spec.clap ? (G > 0.02 ? 1 : 0) : pull * (spec.retractOnly ? (G > spec.retractOnly ? 1 : 0) : Math.pow(G, 0.6));
    w[i * 4 + 2] = spec.breathe ? spec.breathe * G : (spec.glow || 0) * B;
    w[i * 4 + 3] = spec.glass ? A : 1;
    if (spec.clap) { root[i * 3] = pos.getX(i); root[i * 3 + 1] = pos.getY(i) - spec.clap * G; root[i * 3 + 2] = pos.getZ(i); }
    else { root[i * 3] = rx + (pos.getX(i) - rx) * 0.12; root[i * 3 + 1] = ry; root[i * 3 + 2] = rz + (pos.getZ(i) - rz) * 0.12; }
  }
  g.deleteAttribute('color');
  if (g.attributes.tangent) g.deleteAttribute('tangent');
  g.setAttribute('aW', new THREE.BufferAttribute(w, 4));
  g.setAttribute('aRoot', new THREE.BufferAttribute(root, 3));
  g.computeBoundingBox();
  // its height in meters, the same on every vertex (the shader sizes the lens dissolve by it)
  g.setAttribute('aH', new THREE.BufferAttribute(new Float32Array(n).fill(Math.max(0.03, g.boundingBox.max.y)), 1));
  return g;
}

// The kit's sea fan is a lattice on a sheet with square shoulders, which reads as a net curtain. Cut the sheet
// (and the rib ends with it) back to the ragged half-round a real fan grows to.
function trimFan(g) {
  const p = g.attributes.position, ix = g.index.array, keep = [];
  g.computeBoundingBox();
  const bb = g.boundingBox, hx = Math.max(-bb.min.x, bb.max.x), top = bb.max.y, cy = top * 0.36;
  for (let t = 0; t < ix.length; t += 3) {
    const x = (p.getX(ix[t]) + p.getX(ix[t + 1]) + p.getX(ix[t + 2])) / 3, y = (p.getY(ix[t]) + p.getY(ix[t + 1]) + p.getY(ix[t + 2])) / 3;
    const a = Math.atan2(y - cy, x), lobes = 1 + 0.1 * Math.sin(a * 5 + 0.7) + 0.07 * Math.sin(a * 9 + 2.1) + 0.04 * Math.sin(a * 17);
    const q = Math.hypot(x / (hx * 1.02), (y - cy) / ((top - cy) * 1.04)) / lobes;
    if (q < 1 || y < cy * 0.5) keep.push(ix[t], ix[t + 1], ix[t + 2]);
  }
  g.setIndex(keep);
  return g;
}

// A scan (rock or coral) as a plain geometry in meters, resting on y = 0.
export async function scanGeometry(name) {
  const g = await Assets.model(name);
  let src = null;
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
  const geo = src.geometry.clone().applyMatrix4(src.matrixWorld);
  if (geo.attributes.tangent) geo.deleteAttribute('tangent');
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  geo.computeBoundingBox();
  return { geo, material: src.material };
}

// A small stone for the rubble at a ledge's foot: a lump with a flat base, a longest side of 1.
export function pebbleGeometry(seed = 1) {
  let g = new THREE.IcosahedronGeometry(0.5, 1);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position, k = seed * 3.7;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const w = 1 + 0.28 * Math.sin(x * 5.1 + k) * Math.cos(z * 4.3 - k) + 0.2 * Math.sin(y * 6.7 + k * 2) + 0.12 * Math.cos((x + z) * 9.0 + k);
    p.setXYZ(i, x * w * 0.74, Math.max(y * w * 0.58, -0.16) + 0.16, z * w);
  }
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

// Rock geometry carries aRk: x = occlusion baked into the shape, y = how much sand may lie on it.
export function rockAttr(geo, sink = 0.35) {
  const pos = geo.attributes.position, n = pos.count, a = new Float32Array(n * 2);
  geo.computeBoundingBox();
  const y0 = geo.boundingBox.min.y, H = geo.boundingBox.max.y - y0;
  const st = (e0, e1, v) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < n; i++) {
    const t = (pos.getY(i) - y0) / H;
    a[i * 2] = 0.5 + 0.5 * st(sink - 0.05, sink + 0.4, t);
    a[i * 2 + 1] = 1 - st(sink + 0.04, sink + 0.34, t);
  }
  geo.setAttribute('aRk', new THREE.BufferAttribute(a, 2));
  for (const k of ['uv', 'tangent', 'color']) if (geo.attributes[k]) geo.deleteAttribute(k);
  return geo;
}

// ---------------------------------------------------------------- streaming instances
// The seabed is cut into square cells. Each frame the grid works out which cells the camera can see
// and how far they are; each Stream then draws only its instances in those cells, nearest-needed first.
export class CellGrid {
  constructor(x0, z0, x1, z1, cell, heightAt) {
    this.x0 = x0; this.z0 = z0; this.cell = cell;
    this.nx = Math.ceil((x1 - x0) / cell); this.nz = Math.ceil((z1 - z0) / cell);
    const n = this.nx * this.nz;
    this.cy = new Float32Array(n);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) this.cy[j * this.nx + i] = heightAt(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell);
    this.dist = new Float32Array(n);
    this.vis = new Int32Array(n);
    this.nVis = 0;
    this.frustum = new THREE.Frustum();
    this.pm = new THREE.Matrix4();
    this.sphere = new THREE.Sphere();
    this.stamp = 0;
    this.eye = null;
  }
  idOf(x, z) {
    const i = Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.x0) / this.cell))), j = Math.min(this.nz - 1, Math.max(0, Math.floor((z - this.z0) / this.cell)));
    return j * this.nx + i;
  }
  // cells whose life does not lie on the seabed (a wall in open water): how high it hangs
  lift(x0, z0, x1, z1, y) { for (let z = z0; z <= z1 + this.cell; z += this.cell) for (let x = x0; x <= x1 + this.cell; x += this.cell) this.cy[this.idOf(Math.min(x, x1), Math.min(z, z1))] = y; }
  // camera may be null (then only distance counts)
  update(camPos, camera, range) {
    const c = this.cell, pad = c * 0.71 + 9;
    if (camera) { this.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.pm); }
    const i0 = Math.max(0, Math.floor((camPos.x - range - this.x0) / c)), i1 = Math.min(this.nx - 1, Math.floor((camPos.x + range - this.x0) / c));
    const j0 = Math.max(0, Math.floor((camPos.z - range - this.z0) / c)), j1 = Math.min(this.nz - 1, Math.floor((camPos.z + range - this.z0) / c));
    let n = 0;
    this.eye = camPos;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const id = j * this.nx + i;
      const xa = this.x0 + i * c, za = this.z0 + j * c;
      const dx = Math.max(0, xa - camPos.x, camPos.x - xa - c), dz = Math.max(0, za - camPos.z, camPos.z - za - c);
      const dy = Math.max(0, Math.abs(camPos.y - this.cy[id]) - 9);
      const d = Math.sqrt(dx * dx + dz * dz + dy * dy);
      if (d > range) continue;
      if (camera) {
        this.sphere.center.set(xa + c * 0.5, this.cy[id] + 2, za + c * 0.5); this.sphere.radius = pad;
        if (!this.frustum.intersectsSphere(this.sphere)) continue;
      }
      this.dist[id] = d;
      this.vis[n++] = id;
    }
    this.nVis = n;
    this.stamp++;
  }
}

const MODE = { fade: 0, hi: 1000, lo: 2000 };
export class Stream {
  // opts: range (never drawn beyond), pick (cull one by one), from (and never nearer than this), cast (0 never, 1 always, 2 High only), mode ('fade' | 'hi' | 'lo')
  constructor(name, geo, mat, opts = {}) {
    this.name = name;
    this.src = geo; this.mat = mat;
    this.range = opts.range ?? 90;
    this.cast = opts.cast ?? 0;
    this.mode = MODE[opts.mode || 'fade'];
    this.m = []; this.t = []; this.cx = [];
    this.count = 0;
    this.sig = -1; this.drawn = 0; this.asked = 0; this.fine = false; this.pick = !!opts.pick; this.from = opts.from || 0;
  }
  // m: Matrix4, tint: [r, g, b] linear, fade: world distance at which it is gone
  add(m, r, g, b, fade) {
    const e = m.elements;
    for (let i = 0; i < 16; i++) this.m.push(e[i]);
    this.t.push(r, g, b, Math.min(fade, 990));
    this.count++;
  }
  // grid: the coarse cells; near: fine cells for things only drawn close by (a coarse cell would drag in
  // hundreds of instances that the shader has already shrunk to nothing)
  build(group, grid, near) {
    const n = this.count;
    if (!n) return null;
    if (near && this.range <= 34) { grid = near; this.fine = true; }
    this.grid = grid;
    // order by cell, then by how far each is drawn (farthest first), so a cell's nearest-needed are a prefix
    const cell = new Int32Array(n), order = new Uint32Array(n);
    for (let i = 0; i < n; i++) { cell[i] = grid.idOf(this.m[i * 16 + 12], this.m[i * 16 + 14]); order[i] = i; }
    const t = this.t;
    order.sort((a, b) => cell[a] - cell[b] || t[b * 4 + 3] - t[a * 4 + 3]);
    this.mats = new Float32Array(n * 16); this.inst = new Float32Array(n * 4); this.fades = new Float32Array(n);
    this.cellRec = new Int32Array(grid.nx * grid.nz).fill(-1);
    this.cStart = []; this.cCount = [];
    let last = -1;
    for (let k = 0; k < n; k++) {
      const i = order[k];
      for (let q = 0; q < 16; q++) this.mats[k * 16 + q] = this.m[i * 16 + q];
      this.inst[k * 4] = t[i * 4]; this.inst[k * 4 + 1] = t[i * 4 + 1]; this.inst[k * 4 + 2] = t[i * 4 + 2];
      this.inst[k * 4 + 3] = t[i * 4 + 3] + this.mode;
      this.fades[k] = t[i * 4 + 3];
      if (cell[i] !== last) { last = cell[i]; this.cellRec[last] = this.cStart.length; this.cStart.push(k); this.cCount.push(0); }
      this.cCount[this.cCount.length - 1]++;
    }
    this.m = this.t = null;
    // (its own geometry object, so the per-instance attribute is not shared with another stream of the same shape)
    const g = new THREE.BufferGeometry();
    for (const k in this.src.attributes) g.setAttribute(k, this.src.attributes[k]);
    g.setIndex(this.src.index);
    this.aInst = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.aInst.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aInst', this.aInst);
    const mesh = (this.mesh = new THREE.InstancedMesh(g, this.mat, n));
    mesh.name = 'reef:' + this.name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = this.mat.userData.order || 0;
    mesh.matrixAutoUpdate = false;
    // the sun shadow pass asks these two flags (see sunshadow.js): 2 = cast on High only
    mesh.userData.shadowDone = true; mesh.userData.shadowCast = this.cast;
    mesh.receiveShadow = true; mesh.castShadow = this.cast === 1;
    this.tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    this.selC = new Int32Array(64); this.selN = new Int32Array(64);
    group.add(mesh);
    return mesh;
  }
  // how many of a cell's instances are still drawn at distance d
  countAt(rec, d) {
    const s = this.cStart[rec], n = this.cCount[rec], f = this.fades;
    if (f[s + n - 1] > d) return n;
    let lo = 0, hi = n;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (f[s + mid] > d) lo = mid + 1; else hi = mid; }
    return lo;
  }
  // clear: how far the water lets anything be seen
  update(range, clear = 1e9) {
    if (!this.mesh) return;
    const G = this.grid, R = Math.min(range, this.range);
    // Near things are the dear ones, and by whole cells half of them would be sent only for the shader to throw away:
    // these are picked one by one, again each time the lens has moved a unit. So are the big stones, whose cells
    // reach twice as far as anyone sees under water.
    const e = this.fine || this.pick ? G.eye : null, st = e ? 1 : 3, most = this.pick ? clear : 1e9, from = Math.max(0, this.from - 1) ** 2;
    let nv = 0, total = 0, sig = 7;
    for (let k = 0; k < G.nVis; k++) {
      const id = G.vis[k], rec = this.cellRec[id];
      if (rec < 0) continue;
      const d = G.dist[id];
      if (d > R) continue;
      // (a step of three units is fine: the shader has already shrunk whatever the step lets linger)
      const cnt = this.countAt(rec, Math.floor(d / st) * st);
      if (!cnt) continue;
      if (nv >= this.selC.length) { const a = new Int32Array(nv * 2), b = new Int32Array(nv * 2); a.set(this.selC); b.set(this.selN); this.selC = a; this.selN = b; }
      this.selC[nv] = rec; this.selN[nv++] = cnt;
      total += cnt;
      sig = (Math.imul(sig, 31) + rec * 131 + cnt) | 0;
    }
    if (e) sig = Math.imul(sig, 31) + Math.floor(e.x) * 73 + Math.floor(e.y) * 1009 + Math.floor(e.z) * 9176 + (this.pick ? Math.round(clear) * 77 : 0) | 0;
    if (sig === this.sig && total === this.asked) return;
    this.sig = sig; this.asked = total;
    const im = this.mesh.instanceMatrix, ai = this.aInst;
    let o = 0;
    for (let k = 0; k < nv; k++) {
      const s = this.cStart[this.selC[k]], c = this.selN[k];
      if (e) {
        for (let i = s; i < s + c; i++) {
          const a = i * 16, x = this.mats[a + 12] - e.x, y = this.mats[a + 13] - e.y, z = this.mats[a + 14] - e.z, f = Math.min(this.fades[i], most) + 2;
          const dd = x * x + y * y + z * z;
          if (dd > f * f || dd < from) continue;
          for (let q = 0; q < 16; q++) im.array[o * 16 + q] = this.mats[a + q];
          for (let q = 0; q < 4; q++) ai.array[o * 4 + q] = this.inst[i * 4 + q];
          o++;
        }
        continue;
      }
      im.array.set(this.mats.subarray(s * 16, (s + c) * 16), o * 16);
      ai.array.set(this.inst.subarray(s * 4, (s + c) * 4), o * 4);
      o += c;
    }
    this.drawn = total = o;
    this.mesh.count = total;
    this.mesh.visible = total > 0;
    if (total) {
      im.clearUpdateRanges(); im.addUpdateRange(0, total * 16); im.needsUpdate = true;
      ai.clearUpdateRanges(); ai.addUpdateRange(0, total * 4); ai.needsUpdate = true;
    }
  }
}

// ---------------------------------------------------------------- far stand-ins
// Beyond a few body lengths a sea whip is a few pixels of color. Everything soft, every coral and every
// grass tuft is drawn there as three flat pictures of itself (front, side, top), taken once at load.
// One draw call carries all of them, which is what lets a whole reef stay planted out to the fog.
export const CARD_COLS = 8;
const CARD_CLEAR = new THREE.Color(0.2, 0.19, 0.15);
export function cardGeometry() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0, 0, 0, 0.5, 0, 0, -0.5, 0, 1, -0.5, 0, 1, 0.5, -0.5, 0.8, 0.5, 0.5, 0.8, 0.5, 0.5, 0.8, -0.5, -0.5, 0.8, -0.5], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0.45, 0.9, 0, 0.45, 0.9, 0, 0.45, 0.9, 0, 0.45, 0.9, 0.9, 0.45, 0, 0.9, 0.45, 0, 0.9, 0.45, 0, 0.9, 0.45, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setAttribute('aTile', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2], 1));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11]);
  return g;
}
// The big round things, coral heads and barrel sponges, need more than flat pictures: three crossed ones were a drum with a hat, and the
// barrels on the pinnacle were boxes. The same pictures, laid over a small round body: some forty triangles more each.
// form: [radius, height] from the foot up, in the box the pictures frame; the last ring closes in the middle
export const HEAD_FORM = [[0.4, 0], [0.48, 0.2], [0.5, 0.42], [0.45, 0.66], [0.33, 0.86], [0.16, 0.97]], BARREL_FORM = [[0.27, 0], [0.39, 0.2], [0.49, 0.5], [0.465, 0.78], [0.36, 1], [0.27, 0.92], [0.17, 0.62]];
export function roundGeometry(form, N = 11) {
  const P = [], Nn = [], U = [], T = [], q = (j, i) => { const a = ((i + (j % 2) * 0.5) / N) * Math.PI * 2, w = 1 + 0.05 * Math.sin(a * 3 + j); return [Math.cos(a) * form[j][0] * w, form[j][1], Math.sin(a) * form[j][0] * w]; };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const tri = (p0, p1, p2) => {
    a.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); b.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]); n.crossVectors(a, b).normalize();
    const tile = Math.abs(n.y) > 0.74 ? 2 : Math.abs(n.z) > Math.abs(n.x) ? 0 : 1;
    for (const p of [p0, p1, p2]) {
      P.push(...p); T.push(tile + 4);
      const l = Math.hypot(p[0], p[2]) || 1, k = 0.45 + 0.9 * p[1]; Nn.push(p[0] / l, k, p[2] / l);
      // (a little inside the picture's own outline, so that there is something of it everywhere)
      const u = tile === 1 ? -p[2] : p[0]; U.push(0.5 + u * 0.84, tile === 2 ? 0.5 - p[2] * 0.84 : 0.03 + p[1] * 0.9);
    }
  };
  for (let j = 0; j < form.length - 1; j++) for (let i = 0; i < N; i++) {
    const p = q(j, i), r = q(j, i + 1);
    if (j % 2) { const u = q(j + 1, i + 1), v = q(j + 1, i + 2); tri(p, u, r); tri(r, u, v); } else { const u = q(j + 1, i), v = q(j + 1, i + 1); tri(p, u, r); tri(r, u, v); }
  }
  const L = form.length - 1, c = [0, form[L][1] + (form[L][1] > 0.9 ? 0.02 : -0.1), 0];
  for (let i = 0; i < N; i++) tri(q(L, i), c, q(L, i + 1));
  const g = new THREE.BufferGeometry(), f = (x, k) => new THREE.Float32BufferAttribute(x, k);
  g.setAttribute('position', f(P, 3)); g.setAttribute('normal', f(Nn, 3)); g.setAttribute('uv', f(U, 2)); g.setAttribute('aTile', f(T, 1));
  return g;
}
export const ROUND = { coral_brain: 'cardHead', coral_brain_b: 'cardHead', coral_maze: 'cardHead', coral_star: 'cardHead', sponge_barrel: 'cardBarrel' };
// (which round body, how wide and how high in the box of its picture)
export const LUMP = { sponge_tube_yellow: ['cardBarrel', 0.62, 0.9], sponge_vase_azure: ['cardBarrel', 0.85, 0.95], sponge_encrusting_orange: ['cardHead', 0.8, 1.5], sponge_rope_red: ['cardBarrel', 0.4, 1] };
// items: [{ geo, map, cut (has holes), double }] in sprite order. Returns the atlas and, per item, the box its
// pictures frame (full width, height and depth in meters), which is the size to draw its card at.
export function bakeCards(renderer, items, tile = 160) {
  const cols = CARD_COLS, rows = Math.ceil((items.length * 3) / cols);
  const rt = new THREE.WebGLRenderTarget(cols * tile, rows * tile, { type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  rt.texture.anisotropy = 4;
  rt.scissorTest = true;
  const scene = new THREE.Scene();
  // soft light from above, so each picture keeps a little of its form
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, Math.PI));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const mesh = new THREE.Mesh(items[0].geo, new THREE.MeshLambertMaterial());
  scene.add(mesh);
  const keep = { target: renderer.getRenderTarget(), auto: renderer.autoClear, color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
  renderer.autoClear = false;
  renderer.setClearColor(CARD_CLEAR, 0);
  rt.viewport.set(0, 0, cols * tile, rows * tile); rt.scissor.set(0, 0, cols * tile, rows * tile);
  renderer.setRenderTarget(rt);
  renderer.clear();
  const boxes = [], mats = [];
  items.forEach((it, i) => {
    // (holes become coverage in the picture's alpha rather than a hard test, so a lattice survives being this small)
    const mat = new THREE.MeshLambertMaterial({ map: it.map, side: it.double ? THREE.DoubleSide : THREE.FrontSide, transparent: !!it.cut, alphaTest: it.cut ? 0.02 : 0 });
    mats.push(mat);
    mesh.geometry = it.geo; mesh.material = mat;
    it.geo.computeBoundingBox();
    const bb = it.geo.boundingBox, hx = Math.max(-bb.min.x, bb.max.x) * 1.04, hz = Math.max(-bb.min.z, bb.max.z) * 1.04, y1 = bb.max.y * 1.02;
    boxes.push({ w: hx * 2, h: y1, d: hz * 2 });
    for (let v = 0; v < 3; v++) {
      const t = i * 3 + v, x = (t % cols) * tile, y = Math.floor(t / cols) * tile;
      if (v === 0) { cam.position.set(0, 0, 100); cam.up.set(0, 1, 0); cam.left = -hx; cam.right = hx; cam.bottom = 0; cam.top = y1; }
      else if (v === 1) { cam.position.set(100, 0, 0); cam.up.set(0, 1, 0); cam.left = -hz; cam.right = hz; cam.bottom = 0; cam.top = y1; }
      else { cam.position.set(0, 100, 0); cam.up.set(0, 0, -1); cam.left = -hx; cam.right = hx; cam.bottom = -hz; cam.top = hz; }
      cam.lookAt(0, 0, 0);
      cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      rt.viewport.set(x, y, tile, tile); rt.scissor.set(x, y, tile, tile);
      renderer.setRenderTarget(rt);
      renderer.render(scene, cam);
    }
  });
  renderer.setRenderTarget(keep.target);
  renderer.autoClear = keep.auto;
  renderer.setClearColor(keep.color, keep.alpha);
  for (const m of mats) m.dispose();
  return { texture: rt.texture, target: rt, boxes, cols, rows };
}
export function cardMaterial(atlas, tier) {
  return blended(std({ map: atlas.texture, color: 0xffffff, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }, {
    key: 'reef_card', caustics: 0.75,
    defines: { REEF_CARD: 1, REEF_BLEND: 1 },
    uniforms: { ...REEF_U, uLodD: { value: lodOf(tier) }, uLodF: { value: fanLod(tier) }, uGrid: { value: new THREE.Vector2(atlas.cols, atlas.rows) }, uClear: { value: CARD_CLEAR } },
    vertexHead: VERT_HEAD, vertexTransform: VERT_BODY, vertexBody: VERT_NORMAL_FIX,
    fragHead: `${FRAG_HEAD}\nvarying float vCls; varying float vPic; uniform vec3 uClear;`,
    fragDiffuse: /* glsl */ `
      reefLens(0.5, 0.2);
      {
        // (a picture on its way in or out: half way both are there, so the thing never thins)
        float a = diffuseColor.a, seen = clamp((a - 0.16) / 0.68, 0.0, 1.0) * gThere * clamp(vPic < 1.5 ? 2.0 * vPic : vPic > 2.5 ? 2.0 * (vPic - 3.0) : 1.0, 0.0, 1.0);
        // (a round one is a body: where its picture has a gap, it has a plain skin)
        float skin = abs(vPic - 2.4) < 0.05 ? 1.0 - smoothstep(0.45, 0.85, a) : 0.0; if (skin > 0.0) seen = max(seen, gThere);
        if (seen < 0.06) discard;
        // the picture was taken over a flat ground color: take that back out of its soft edges
        vec3 c = max((diffuseColor.rgb - (1.0 - a) * uClear) / max(a, 0.1), 0.0);
        c = mix(c, vec3(0.3 + 0.2 * vObj.y), skin);
        if (abs(vPic - 2.4) < 0.05) c *= 0.5 + 0.6 * abs(dot(normalize(vNormal), normalize(vViewPosition))); // (and darker where it turns away)
        float l = dot(c, vec3(0.3, 0.55, 0.15));
        // the same treatment the modeled thing gets: soft life, stony coral, greens
        if (vCls < 0.5) c = mix(vec3(l), c, 0.46 * vSat) * vTint;
        else if (vCls < 1.5) c = vTint * (0.35 + 0.95 * smoothstep(0.08, 0.75, l)) * (0.42 + 0.72 * smoothstep(0.0, 0.8, vObj.y)) * (1.0 - 1.1 * vObj.x * vObj.x - 1.1 * vObj.z * vObj.z); // (a head is round: dark at its foot and at its sides)
        else c = mix(vec3(l), c, 0.78) * vTint;
        diffuseColor = vec4(c, seen);
      }`,
    fragEmissive: `${REEF_TRUE} totalEmissiveRadiance += reefGlow(diffuseColor.rgb, vWPos) * 0.6;`,
    fragNormal: /* glsl */ `
      {
        vec3 nWd = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        nWd = normalize(mix(nWd, vec3(0.0, 1.0, 0.0), 0.6));
        normal = normalize((viewMatrix * vec4(nWd, 0.0)).xyz);
      }`,
  }), -3);
}

// ---------------------------------------------------------------- the kit
// How each soft thing and plant moves: sway reach at the tips in meters (at real size), how hard it retracts.
// card: how much its far stand-in sways (0 none, 1 stiff, 2 whippy, 3 grass)
const SOFT = {
  sea_fan_purple: { sway: 0.04, swayPow: 1.5, card: 1 },
  sea_whip_a: { sway: 0.12, card: 2 }, sea_whip_b: { sway: 0.05, card: 1 }, sea_plume: { sway: 0.13, card: 2 },
  sponge_barrel: { card: 0 }, sponge_tube_yellow: { sway: 0.004, swayPow: 1, card: 0 }, sponge_vase_azure: { glow: 1, card: 0 },
  sponge_rope_red: { sway: 0.02, card: 1 }, sponge_encrusting_orange: { card: 0 },
  tunicate_cluster: { sway: 0.002, swayPow: 1, glass: true },
  anemone_giant: { sway: 0.035, swayPow: 1.5, retract: 0.62 },
  christmas_tree_worms: { sway: 0.003, swayPow: 1, retract: 1 }, feather_duster_worm: { sway: 0.012, retract: 1 },
};
const GREENS = {
  seagrass_turtle_a: { sway: 0.15, swayPow: 1.6, card: 3 }, seagrass_turtle_b: { sway: 0.15, swayPow: 1.6, card: 3 }, seagrass_manatee: { sway: 0.17, swayPow: 1.6, card: 3 },
  algae_caulerpa: { sway: 0.025 }, algae_red: { sway: 0.02 }, algae_halimeda: { sway: 0.01 }, algae_sea_lettuce: { sway: 0.04, swayPow: 1 },
};
const ANIMALS = {
  crab_stone: { sway: 0.004 }, crab_spider_decorator: { sway: 0.008 }, crab_blue: { sway: 0.004 },
  conch_queen: { sway: 0.006, swayPow: 1 }, conch_fighting: { sway: 0.003, swayPow: 1 }, whelk_lightning: { sway: 0.004, swayPow: 1 },
  lobster_spiny: { sway: 0.03 }, sea_urchin_long_spined: { sway: 0.007, swayPow: 1 }, sea_star_cushion: {},
  sea_cucumber: { sway: 0.003, retract: 0.85, retractOnly: 0.9 }, scallop_bay: { sway: 0.002, clap: 0.022 },
  octopus_common: { sway: 0.006, breathe: 0.005 },
};
const ROCKS = ['rock_a', 'rock_c']; // (rock_b is a pebble at true size: the rubble is made here instead)
export const CORALS = ['coral_brain', 'coral_brain_b', 'coral_maze', 'coral_lettuce', 'coral_star', 'coral_pencil', 'coral_fire', 'coral_elkhorn', 'coral_staghorn'];
// the order of the far pictures: nine soft things and the two sea fans, nine corals, three grasses (the card shader tells them apart by this)
export const CARD_ORDER = [...Object.keys(SOFT).filter((k) => SOFT[k].card !== undefined), ...FANS, ...CORALS, ...Object.keys(GREENS).filter((k) => GREENS[k].card !== undefined)];

// Several prepared kit meshes as one, each moved to its own spot ([x, z, yaw, scale]), so a clump costs one draw.
function clump(parts) {
  const P = [], N = [], UV = [], W = [], RT = [], I = [];
  let base = 0;
  for (const [g, x, z, yaw, sc] of parts) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, w = g.attributes.aW, rt = g.attributes.aRoot, c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = 0; i < p.count; i++) {
      P.push((p.getX(i) * c + p.getZ(i) * s) * sc + x, p.getY(i) * sc, (-p.getX(i) * s + p.getZ(i) * c) * sc + z);
      N.push(n.getX(i) * c + n.getZ(i) * s, n.getY(i), -n.getX(i) * s + n.getZ(i) * c);
      UV.push(uv.getX(i), uv.getY(i));
      W.push(w.getX(i) * sc, w.getY(i), w.getZ(i), w.getW(i));
      RT.push((rt.getX(i) * c + rt.getZ(i) * s) * sc + x, rt.getY(i) * sc, (-rt.getX(i) * s + rt.getZ(i) * c) * sc + z);
    }
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i++) I.push(ix[i] + base);
    base += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  out.setAttribute('aW', new THREE.Float32BufferAttribute(W, 4));
  out.setAttribute('aRoot', new THREE.Float32BufferAttribute(RT, 3));
  out.setIndex(I);
  out.computeBoundingBox();
  out.setAttribute('aH', new THREE.BufferAttribute(new Float32Array(P.length / 3).fill(Math.max(0.03, out.boundingBox.max.y)), 1));
  return out;
}

// Loads everything and returns geometries (in meters) and materials, ready for Streams.
// renderer: needed to take the far pictures (without it there are none, and the reef thins with distance instead).
export async function loadReefKit(tier, renderer) {
  const low = tier.id === 'low';
  const [plants, animals, pbr, rocks, corals] = await Promise.all([
    Assets.meshes('reef_plants'), Assets.meshes('reef_animals'),
    Assets.pbrArray(['rock_reef', 'rock_coast'], low ? 512 : 1024, tier.aniso ?? 8),
    Promise.all(ROCKS.map(scanGeometry)), Promise.all(CORALS.map(scanGeometry)),
    simplifierReady, // (the shells between the reefs are made from the kit's own: reef-floor.js)
  ]);
  const kit = { geo: {}, mat: {}, top: {}, size: {}, card: {}, sway: {} };
  const softSrc = plants.sea_fan_purple.material, greenSrc = plants.seagrass_turtle_a.material, animalSrc = animals.lobster_spiny.material;
  kit.mat.soft = softMaterial(softSrc, tier);
  kit.mat.greens = greensMaterial(greenSrc, tier);
  kit.mat.animals = animalMaterial(animalSrc, tier);
  kit.mat.rock = rockMaterial(pbr, tier);
  kit.mat.pave = rockMaterial(pbr, tier, true);
  for (const [name, spec] of Object.entries(SOFT)) if (plants[name]) kit.geo[name] = prepKit(plants[name], spec);
  if (kit.geo.sea_fan_purple) trimFan(kit.geo.sea_fan_purple); // (the reef itself grows its own: reef-fans.js)
  const fans = makeFans(low ? 512 : 1024);
  fans.map.anisotropy = tier.aniso ?? 8;
  for (const k of FANS) { kit.geo[k] = fans.geo[k]; kit.mat[k] = kit.mat[FANS[0]] || fanMaterial(fans.map, tier, fans.size); }
  for (const [name, spec] of Object.entries(GREENS)) if (plants[name]) kit.geo[name] = prepKit(plants[name], spec);
  for (const [name, spec] of Object.entries(ANIMALS)) if (animals[name]) kit.geo[name] = prepKit(animals[name], spec);
  // algae grow mixed: two clumps instead of four separate plants
  const G = kit.geo;
  G.algae_rock = clump([[G.algae_red, 0, 0, 0, 1], [G.algae_halimeda, 0.13, 0.05, 1.1, 1.1]]);
  G.algae_sand = clump([[G.algae_caulerpa, 0, 0, 0, 1], [G.algae_caulerpa, 0.06, 0.2, 1.9, 0.8]]);
  // worms keep company: a feather duster colony, and a spray of christmas tree worms
  G.worms_duster = clump([[G.feather_duster_worm, 0, 0, 0, 1], [G.feather_duster_worm, 0.1, 0.04, 2.1, 0.8]]);
  G.worms_tree = clump([[G.christmas_tree_worms, 0, 0, 0, 1.2], [G.christmas_tree_worms, 0.07, 0.03, 1.7, 1]]);
  // scanned boulders: two detail levels, limestone projected over them (their own desert textures are not used)
  ROCKS.forEach((name, i) => {
    const g = rocks[i].geo;
    kit.geo[name] = rockAttr(clusterLOD(g, low ? 10 : 13, false));
    kit.top[name] = bakeTop(kit.geo[name], 40);
  });
  const coralMap = {};
  CORALS.forEach((name, i) => {
    kit.mat[name] = coralMaterial(corals[i].material, tier);
    coralMap[name] = corals[i].material.map;
    kit.geo[name] = clusterLOD(corals[i].geo, low ? 16 : 22, true);
  });
  kit.geo.rubble = rockAttr(pebbleGeometry(7), 0.25);
  for (const k in kit.geo) { if (!kit.geo[k].boundingBox) kit.geo[k].computeBoundingBox(); kit.size[k] = kit.geo[k].boundingBox.getSize(new THREE.Vector3()); }
  if (renderer) {
    const items = CARD_ORDER.map((name) => (FANS.includes(name) ? { geo: kit.geo[name], map: fans.flat, cut: true, double: true } : SOFT[name] ? { geo: kit.geo[name], map: softSrc.map, cut: true, double: true } : GREENS[name] ? { geo: kit.geo[name], map: greenSrc.map, cut: true, double: true } : { geo: kit.geo[name], map: coralMap[name] }));
    const atlas = bakeCards(renderer, items, low ? 96 : 160);
    fans.flat.dispose();
    kit.atlas = atlas;
    kit.mat.card = cardMaterial(atlas, tier);
    kit.geo.card = cardGeometry(); kit.geo.cardHead = roundGeometry(HEAD_FORM); kit.geo.cardBarrel = roundGeometry(BARREL_FORM);
    CARD_ORDER.forEach((name, i) => { kit.card[name] = { id: i, box: atlas.boxes[i], sway: FANS.includes(name) ? 2 : (SOFT[name] || GREENS[name] || {}).card || 0 }; });
  }
  return kit;
}
