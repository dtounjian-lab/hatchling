// Procedural sea turtle: geometry, species shaders, rig and flipper poses.
// Shared by the player, the mate, the title turtle and the instanced crowd.
import * as THREE from 'three';
import { std, phys } from '../core/shared.js';
import { speciesColors } from '../species.js';
import { lerp, TAU } from '../core/util.js';

// ---------------------------------------------------------------- geometry
function shellGeo(variant = 'dome') {
  if (variant === 'ridged') {
    // leatherback: seven longitudinal ridges and a long tapered rear point
    const g = new THREE.SphereGeometry(1, 72, 40);
    g.rotateX(Math.PI / 2); // poles front and back so ridges follow longitude lines
    const p = g.attributes.position;
    const R = [0, 0.36, -0.36, 0.74, -0.74, 1.12, -1.12];
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (y > -0.05) {
        const th = Math.atan2(x, y);
        let b = 0;
        for (const r of R) b = Math.max(b, Math.exp(-Math.pow((th - r) / 0.075, 2)));
        const k = 1 + 0.11 * b * (1 - z * z * 0.7);
        x *= k; y *= k;
      }
      if (y < 0) y = -0.4 * Math.pow(-y, 1.25);
      if (z < 0) { x *= 1 - 0.42 * Math.pow(-z, 1.4); y *= 1 - 0.3 * z * z; z *= 1.14; }
      y *= 1 + 0.08 * Math.cos(z * 1.4);
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  }
  const g = new THREE.SphereGeometry(1, 72, 40);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const rim = Math.exp(-Math.pow(y / 0.12, 2));
    // a low, slightly flattened carapace over a flat plastron
    if (y > 0) y *= 0.9 + 0.1 * (1 - Math.abs(x));
    else y = -0.38 * Math.pow(-y, 1.35);
    const taper = variant === 'round' ? 0.08 : variant === 'serrated' ? 0.3 : 0.24;
    if (z < 0) x *= 1 - taper * Math.pow(-z, 1.6);
    // the marginal scutes flare out into a thin lip
    const l0 = Math.hypot(x, z) || 1;
    x += (x / l0) * 0.035 * rim; z += (z / l0) * 0.035 * rim;
    // scalloped rear margin (deep and saw-toothed on the hawksbill)
    const ang = Math.atan2(z, x);
    const n = variant === 'serrated' ? 13 : 22;
    const saw = (ang * n) / (Math.PI * 2) - Math.floor((ang * n) / (Math.PI * 2));
    const back = Math.min(1, Math.max(0, (-z + 0.1) / 0.6));
    const d = (variant === 'serrated' ? 0.07 * saw : 0.022 * Math.sin(saw * Math.PI)) * rim * back;
    const l = Math.hypot(x, z) || 1;
    x += (x / l) * d; z += (z / l) * d;
    if (variant === 'serrated') y *= 1.08;
    if (variant === 'round') x *= 1.03;
    y *= 1 + 0.08 * Math.cos(z * 1.4);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

// part ids for the skin shader: 0 head and neck, 1 front flipper, 2 rear flipper, 3 tail
function tagPart(g, part) {
  const n = g.attributes.position.count;
  g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
  if (!g.attributes.aFlip) g.setAttribute('aFlip', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}

// Head with a short neck that tucks into the shell. Unit space: +z forward,
// eyes at about (+-0.63, 0.4, 0.41), the beak tip at z ~ 1, the neck back to z ~ -1.9.
const EYE_DIR = new THREE.Vector3(0.63, 0.4, 0.41).normalize();
function headGeo(variant = 'normal') {
  const g = new THREE.SphereGeometry(1, 56, 40);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    v.set(Math.abs(x), y, z).normalize();
    // eye sockets: a soft hollow ringed by a raised lid
    const de = Math.acos(Math.min(1, v.dot(EYE_DIR)));
    const socket = -0.06 * Math.exp(-Math.pow(de / 0.17, 2)) + 0.045 * Math.exp(-Math.pow((de - 0.29) / 0.07, 2));
    x *= 1 + socket; y *= 1 + socket; z *= 1 + socket;
    // a flatter crown and a rounded jaw
    if (y > 0) y *= 0.88; else y *= 0.82;
    // the snout narrows to a blunt beak; the lower jaw tucks back under it
    if (z > 0) {
      const t = Math.pow(z, 1.3);
      x *= 1 - 0.36 * t;
      y *= y > 0 ? 1 - 0.2 * t : 1 - 0.34 * t;
      if (y < 0) z *= 1 - 0.08 * Math.min(1, -y * 3);
    }
    // a faint groove along the mouth line, curving down toward the cheeks (a gentle smile)
    if (z > -0.1) {
      const my = -0.13 - 0.2 * Math.max(0, 0.85 - z);
      const gr = Math.exp(-Math.pow((y - my) / 0.035, 2)) * Math.min(1, (z + 0.1) * 3);
      x *= 1 - 0.025 * gr; y -= 0.012 * gr;
    }
    // the neck: behind the head it narrows into a soft, folded tube
    if (z < -0.35) {
      const u = Math.min(1, (-z - 0.35) / 0.65);
      const k = 1 - 0.42 * u * u * (3 - 2 * u);
      const fold = 1 + 0.025 * Math.sin(z * 26) * u;
      x *= k * fold; y *= k * fold;
      z = -0.35 + (z + 0.35) * 2.5;
    }
    if (variant === 'hooked') {
      // hawksbill: narrow, pointed beak whose upper jaw hooks down
      const t = Math.max(0, z - 0.35);
      x *= 1 - t * 0.45;
      z *= 1 + Math.max(0, z) * 0.14;
      if (y > -0.35) y -= t * t * 0.85;
    }
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return tagPart(g, 0);
}

// Flippers: front ones are long, slender blades swept back like a wing; rear ones
// are short rounded paddles. aFlip = (0 root .. 1 tip, -1 trailing .. 1 leading edge).
function flipperGeo(width, thick, sweep, side, front) {
  const g = new THREE.SphereGeometry(1, 36, 14);
  const p = g.attributes.position;
  const fl = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = (x + 1) / 2;
    const prof = front
      ? (0.34 + 0.66 * Math.sin(Math.PI * Math.pow(t, 0.62))) * (1 - 0.72 * Math.pow(t, 2.4))
      : (0.5 + 0.5 * Math.sin(Math.PI * Math.pow(t, 0.8))) * (1 - 0.32 * Math.pow(t, 3));
    const w = width * prof + 0.015;
    const X = t * side;
    // a gentle backward sickle curve, and a cambered, thinning blade
    const Z = z * w - sweep * Math.pow(t, front ? 1.7 : 2) + (front ? 0.05 * Math.sin(Math.PI * t) : 0);
    const Y = y * thick * (1 - 0.62 * t) * (1 + (front ? 0.5 : 0.2) * Math.exp(-t * 9)) - 0.04 * t * t + 0.025 * Math.sin(Math.PI * t) * (1 - z * z);
    p.setXYZ(i, X, Y, Z);
    fl[i * 2] = t; fl[i * 2 + 1] = z;
  }
  if (side < 0) {
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = t; }
  }
  g.computeVertexNormals();
  g.setAttribute('aFlip', new THREE.BufferAttribute(fl, 2));
  return tagPart(g, front ? 1 : 2);
}

function tailGeo() {
  const g = new THREE.ConeGeometry(1, 1, 12, 3);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, -0.5);
  return tagPart(g, 3);
}

let GEO = null;
export function turtleGeos() {
  if (GEO) return GEO;
  GEO = {
    shells: { dome: shellGeo('dome'), ridged: shellGeo('ridged'), serrated: shellGeo('serrated'), round: shellGeo('round') },
    heads: { normal: headGeo('normal'), hooked: headGeo('hooked') },
    eye: new THREE.SphereGeometry(1, 28, 20),
    ffR: flipperGeo(0.25, 0.065, 0.42, 1, true),
    ffL: flipperGeo(0.25, 0.065, 0.42, -1, true),
    rfR: flipperGeo(0.5, 0.09, 0.1, 1, false),
    rfL: flipperGeo(0.5, 0.09, 0.1, -1, false),
    tail: tailGeo(),
  };
  GEO.shell = GEO.shells.dome;
  GEO.head = GEO.heads.normal;
  return GEO;
}

// ---------------------------------------------------------------- shaders
const SHELL_FN = /* glsl */ `
const vec2 SEEDS[13] = vec2[13](
  vec2(0.0, 0.64), vec2(0.0, 0.31), vec2(0.0, -0.01), vec2(0.0, -0.33), vec2(0.0, -0.64),
  vec2(0.49, 0.44), vec2(-0.49, 0.44), vec2(0.57, 0.11), vec2(-0.57, 0.11),
  vec2(0.55, -0.22), vec2(-0.55, -0.22), vec2(0.42, -0.52), vec2(-0.42, -0.52));
// hgt: relief for the bump (scute seams are grooves, growth rings ripple each plate)
// mat: maturity (hatchlings get a raised keel and a pale trim around the margin)
vec3 shellPattern(vec3 p, vec3 A, vec3 B, vec3 C, float pat, float mat, out float hgt){
  float young = 1.0 - smoothstep(0.08, 0.55, mat);
  if (p.y < -0.03) {
    vec2 q = p.xz;
    float seam = min(abs(q.x) * 1.4, abs(fract(q.y * 2.3) - 0.5) * 0.7);
    hgt = smoothstep(0.0, 0.05, seam);
    return mix(C * 0.72, C, smoothstep(0.0, 0.05, seam));
  }
  vec2 q = vec2(p.x, p.z);
  if (pat > 1.5 && pat < 2.5) {
    float ridge = 0.0;
    float th = atan(p.x, max(p.y, 0.001));
    for (int k = -3; k <= 3; k++) {
      ridge = max(ridge, 1.0 - smoothstep(0.02, 0.07, abs(th - float(k) * 0.37)));
    }
    float sp = step(0.8, vnoise(q * 30.0)) * (0.5 + 0.5 * vnoise(q * 70.0));
    vec3 col = mix(A, B, sp * 0.55);
    col = mix(col, A * 2.2 + 0.035, ridge * 0.55);
    // leatherback hatchlings: bright stripes along every ridge
    col = mix(col, B, ridge * young * 0.85);
    hgt = ridge * 0.8 + sp * 0.1;
    return col;
  }
  float f1 = 9.0, f2 = 9.0; vec2 s1 = vec2(0.0);
  for (int i = 0; i < 13; i++) {
    float d = length(q - SEEDS[i]);
    if (d < f1) { f2 = f1; f1 = d; s1 = SEEDS[i]; } else if (d < f2) { f2 = d; }
  }
  float seam = f2 - f1;
  float r = length(q * vec2(1.0, 0.96));
  if (r > 0.84) {
    float ang = atan(q.y, q.x);
    float seg = abs(fract(ang * 23.0 / 6.2831853) - 0.5);
    seam = min(abs(r - 0.84) * 2.5, seg * 0.22);
    s1 = normalize(q) * 0.93;
  }
  vec2 d = q - s1 + vec2(0.0, 0.07);
  float ang = atan(d.y, d.x);
  float n = vnoise(q * 9.0 + pat * 3.1);
  float streak = 0.5 + 0.5 * sin(ang * 7.0 + n * 4.0);
  float rings = 0.5 + 0.5 * sin(length(d) * 55.0);
  vec3 col;
  if (pat < 0.5) {
    col = mix(A, B, streak * 0.6 * smoothstep(0.0, 0.25, length(d)) + n * 0.15);
  } else if (pat < 1.5) {
    col = mix(A, B, 0.28 * streak + 0.3 * n);
  } else if (pat < 3.5) {
    float flame = smoothstep(0.3, 0.8, 0.5 + 0.5 * sin(ang * 5.0 + n * 6.0 + length(d) * 9.0));
    col = mix(B, A, flame);
    col = mix(col, vec3(0.05, 0.025, 0.01), smoothstep(0.62, 0.85, vnoise(q * 6.0 + 2.0)) * 0.75);
    // imbricate (overlapping) scutes: each plate is lit at its front lip and shadowed where it tucks under the next
    float lip = (q - s1).y;
    col *= 0.72 + 0.5 * smoothstep(-0.22, 0.14, lip);
  } else {
    col = mix(A, B, 0.22 * n + 0.12 * streak);
  }
  col *= 0.9 + 0.1 * rings;
  // each plate a slightly different shade
  col *= 0.92 + 0.16 * fract(sin(dot(s1, vec2(12.9898, 78.233))) * 43758.5453);
  // hatchlings: a pale rim around the margin
  col = mix(col, C * 0.92, smoothstep(0.07, 0.0, p.y) * young * 0.7);
  hgt = smoothstep(0.0, 0.06, seam) * (0.88 + 0.12 * rings) + n * 0.05;
  hgt += (1.0 - smoothstep(0.0, 0.08, abs(q.x))) * (1.0 - smoothstep(0.55, 0.8, abs(q.y))) * young * 0.7;
  if (pat > 2.5 && pat < 3.5) hgt += smoothstep(-0.22, 0.14, (q - s1).y) * 0.35;
  float seamLine = 1.0 - smoothstep(0.0, 0.03, seam);
  vec3 seamCol = (pat > 2.5 && pat < 3.5) ? B * 1.25 : (pat < 0.5 ? B * 1.15 : A * 0.5);
  col = mix(col, seamCol, seamLine * 0.8);
  return col;
}
`;

function shellMaterial(instanced, wet) {
  const u = instanced
    ? { uGlow: { value: 0 }, uWet: wet }
    : {
      uColA: { value: new THREE.Color() }, uColB: { value: new THREE.Color() }, uColC: { value: new THREE.Color() },
      uPat: { value: new THREE.Vector2() }, uGlow: { value: 0 }, uWet: wet,
    };
  const vHead = instanced
    ? 'attribute vec3 aColA; attribute vec3 aColB; attribute vec3 aColC; attribute vec2 aPat;'
    : 'uniform vec3 uColA; uniform vec3 uColB; uniform vec3 uColC; uniform vec2 uPat;';
  const vAssign = instanced
    ? 'vColA = aColA; vColB = aColB; vColC = aColC; vPat = aPat;'
    : 'vColA = uColA; vColB = uColB; vColC = uColC; vPat = uPat;';
  // a wet shell: keratin plates under a glossy clear coat of seawater
  return phys(
    { roughness: 0.6, metalness: 0.0, clearcoat: 0.4, clearcoatRoughness: 0.16 },
    {
      key: 'shell' + (instanced ? 'I' : 'S'),
      uniforms: u,
      rim: 0.28,
      caustics: 1.0,
      vertexHead: vHead + 'varying vec3 vColA; varying vec3 vColB; varying vec3 vColC; varying vec2 vPat;',
      vertexTransform: vAssign,
      fragHead: 'uniform float uGlow; uniform float uWet; varying vec3 vColA; varying vec3 vColB; varying vec3 vColC; varying vec2 vPat;' + SHELL_FN,
      // wet keratin is glossy, dry is matte
      fragRoughness: 'roughnessFactor = mix(0.72, 0.42, uWet);',
      fragDiffuse: `
        float shellH = 0.0;
        vec3 sc = shellPattern(vObj, vColA, vColB, vColC, vPat.x, vPat.y, shellH);
        sc *= mix(0.88, 1.0, vPat.y);
        // dry on the sand: a dusting of grains, heaviest low on the shell
        float dust = (1.0 - uWet) * smoothstep(0.25, -0.2, vObj.y) * smoothstep(0.45, 0.8, vnoise(vObj.xz * 38.0 + vObj.y * 21.0) * 0.7 + vnoise(vObj.xz * 9.0) * 0.5);
        sc = mix(sc, vec3(0.78, 0.71, 0.56), dust * 0.4);
        diffuseColor.rgb = sc;
      `,
      fragNormal: `
        {
          // bump from the relief: screen-space derivatives (Mikkelsen), relief sized in shell units
          vec3 sp = -vViewPosition;
          vec3 dpx = dFdx(sp), dpy = dFdy(sp);
          float objPerView = length(dFdx(vObj)) / max(length(dpx), 1e-6);
          float dhx = dFdx(shellH) * 0.009 / max(objPerView, 1e-4), dhy = dFdy(shellH) * 0.009 / max(objPerView, 1e-4);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
          normal = normalize(abs(det) * normal - grad);
        }
      `,
      fragEmissive: `
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.42) * uGlow * (0.05 + 0.9 * smoothstep(0.0, -0.3, vObj.y)) * (0.75 + 0.25 * sin(uTime * 1.6));
      `,
    }
  );
}

// Voronoi with a per-cell random value: (f1, f2, cell hash)
const GLSL_SCALES = /* glsl */ `
vec3 scales(vec3 p){
  vec3 i = floor(p), f = fract(p);
  float f1 = 8.0, f2 = 8.0, h = 0.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 r = g + hash33(i + g) * 0.85 - f;
    float d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; h = hash13(i + g + 7.1); } else if (d < f2) { f2 = d; }
  }
  return vec3(sqrt(f1), sqrt(f2), h);
}
`;

function skinMaterial(instanced, wet) {
  const u = instanced ? { uWet: wet } : { uSkinA: { value: new THREE.Color() }, uSkinB: { value: new THREE.Color() }, uSkinPat: { value: new THREE.Vector2() }, uWet: wet };
  const vHead = instanced ? 'attribute vec3 aSkinA; attribute vec3 aSkinB; attribute vec2 aSkinPat;' : 'uniform vec3 uSkinA; uniform vec3 uSkinB; uniform vec2 uSkinPat;';
  const vAssign = instanced ? 'vSkinA = aSkinA; vSkinB = aSkinB; vSkinPat = aSkinPat;' : 'vSkinA = uSkinA; vSkinB = uSkinB; vSkinPat = uSkinPat;';
  return std(
    { roughness: 0.62, metalness: 0.0 },
    {
      key: 'skin' + (instanced ? 'I' : 'S'),
      uniforms: u,
      rim: 0.22,
      caustics: 0.8,
      // light scattering under the skin: thin flipper edges glow when backlit
      translucency: 0.35,
      fragEmissive: `
        {
          vec3 Ls = normalize(uSunDir), nS = normalize(vWNrm);
          float wrap = max(0.0, dot(nS, Ls) * 0.5 + 0.5) - max(0.0, dot(nS, Ls));
          totalEmissiveRadiance += diffuseColor.rgb * uSunColor * vec3(1.0, 0.72, 0.58) * wrap * 0.18 * smoothstep(-0.05, 0.1, Ls.y);
        }
      `,
      vertexHead: vHead + 'attribute float aPart; attribute vec2 aFlip; varying vec3 vSkinA; varying vec3 vSkinB; varying vec2 vSkinPat; varying float vPart; varying vec2 vFlip;',
      vertexTransform: vAssign + 'vPart = aPart; vFlip = aFlip;',
      fragHead: 'uniform float uWet; varying vec3 vSkinA; varying vec3 vSkinB; varying vec2 vSkinPat; varying float vPart; varying vec2 vFlip; float skinSeam = 0.0;' + GLSL_SCALES,
      fragRoughness: 'roughnessFactor = mix(0.78, 0.4, uWet) + skinSeam * 0.1;',
      fragDiffuse: `
        {
          vec3 A = vSkinA, B = vSkinB;
          float mat = vSkinPat.y;
          float young = 1.0 - smoothstep(0.08, 0.55, mat);
          vec3 c = A;
          float under = smoothstep(0.02, -0.4, vObj.y);
          if (vPart < 0.5) {
            // head and neck
            bool neck = vObj.z < -0.5;
            // big plates on the crown and cheeks, small scales on the throat and neck
            float sc = neck ? 9.0 : mix(3.4, 6.5, smoothstep(0.1, -0.5, vObj.y));
            vec3 v = scales(vObj * sc);
            float seam = 1.0 - smoothstep(0.015, 0.05, v.y - v.x);
            vec3 plate = A * (0.86 + 0.28 * v.z) * (0.92 + 0.08 * smoothstep(0.0, 0.4, v.x));
            c = mix(plate, mix(A, B, 0.75), seam * mix(0.35, 0.9, mat));
            skinSeam = seam;
            if (neck) c *= 0.93 + 0.07 * sin(vObj.z * 26.0);
            c = mix(c, B * 0.96, under);
            // the beak: horn, a little lighter, with a darker cutting edge
            float beak = smoothstep(0.6, 0.74, vObj.z);
            c = mix(c, mix(A, vec3(0.42, 0.36, 0.27), 0.45) * 1.1, beak * 0.85);
            // the mouth line curves back and down: a gentle, permanent smile
            float my = -0.13 - 0.2 * max(0.0, 0.85 - vObj.z);
            float mouth = (1.0 - smoothstep(0.012, 0.03, abs(vObj.y - my))) * smoothstep(-0.12, 0.1, vObj.z);
            c = mix(c, A * 0.2, mouth * 0.85);
            // nostrils
            float nos = 1.0 - smoothstep(0.025, 0.045, length(vec3(abs(vObj.x) - 0.11, vObj.y - 0.1, vObj.z - 0.86)));
            c = mix(c, A * 0.15, nos);
          } else if (vPart < 2.5) {
            // flippers: larger plates along the leading edge, fine scales behind
            float lead = smoothstep(-0.1, 0.8, vFlip.y);
            vec3 v = scales(vObj * mix(16.0, 8.0, lead));
            float seam = 1.0 - smoothstep(0.015, 0.06, v.y - v.x);
            c = mix(A * (0.86 + 0.28 * v.z), mix(A, B, 0.7), seam * mix(0.3, 0.85, mat));
            skinSeam = seam;
            c = mix(c, B * 0.96, under);
            // a pale trailing edge, bright on hatchlings
            float edge = smoothstep(-0.55, -0.92, vFlip.y) + smoothstep(0.86, 0.99, vFlip.x) * 0.6;
            c = mix(c, mix(B, vec3(0.92), 0.4), clamp(edge, 0.0, 1.0) * (0.15 + 0.75 * young));
          } else {
            vec3 v = scales(vObj * 9.0);
            c = mix(A * (0.85 + 0.3 * v.z), mix(A, B, 0.6), (1.0 - smoothstep(0.03, 0.1, v.y - v.x)) * 0.5);
            c = mix(c, B * 0.9, under);
          }
          if (vSkinPat.x > 0.5) {
            // leatherback: smooth dark skin speckled with pale spots
            vec3 v = scales(vObj * 7.0);
            c = mix(A, B * 0.85, (1.0 - smoothstep(0.1, 0.2, v.x)) * step(0.62, v.z));
            c = mix(c, B * 0.9, under * 0.7);
            if (vPart > 0.5 && vPart < 2.5) c = mix(c, B, smoothstep(-0.6, -0.92, vFlip.y) * (0.2 + 0.7 * young));
          }
          // dry on the sand: a dusting of grains
          float dust = (1.0 - uWet) * smoothstep(0.62, 0.9, vnoise(vObj.xz * 41.0 + vObj.y * 17.0) * 0.6 + vnoise(vObj.xz * 8.0) * 0.5) * (0.3 + 0.7 * under);
          c = mix(c, vec3(0.78, 0.71, 0.56), dust * 0.4);
          diffuseColor.rgb = c;
        }
      `,
    }
  );
}

// Eyes: a dark pupil in a brown, finely streaked iris, under a wet tear film.
function eyeMaterial(instanced) {
  return phys(
    { color: 0x050403, roughness: 0.3, metalness: 0.0, clearcoat: 0.55, clearcoatRoughness: 0.04 },
    {
      key: 'eye' + (instanced ? 'I' : 'S'),
      caustics: 0.25,
      fragDiffuse: `
        {
          vec3 en = normalize(vObj);
          float d = dot(vec3(abs(en.x), en.y, en.z), normalize(vec3(0.8, 0.14, 0.58)));
          float iris = smoothstep(0.55, 0.6, d);
          float pupil = smoothstep(0.84, 0.87, d);
          float ang = atan(en.y, en.z);
          vec3 irisC = vec3(0.42, 0.27, 0.11) * (0.75 + 0.25 * sin(ang * 31.0)) * (0.7 + 0.5 * smoothstep(0.84, 0.62, d));
          vec3 c = mix(vec3(0.035, 0.03, 0.025), irisC, iris);
          diffuseColor.rgb = mix(c, vec3(0.004), pupil);
        }
      `,
    }
  );
}

export const TURTLE_WET = { value: 1 }; // shared by the crowd (the player has its own)

export function makeTurtleMaterials(instanced) {
  const wet = instanced ? TURTLE_WET : { value: 1 };
  return {
    shell: shellMaterial(instanced, wet),
    skin: skinMaterial(instanced, wet),
    eye: eyeMaterial(instanced),
    hi: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    wet,
  };
}

// ---------------------------------------------------------------- rig
// Local transforms for each part at maturity m (0 hatchling .. 1 adult).
export function computeRig(m, shape) {
  const hs = lerp(1.32, 1.0, m) * shape.head;
  const es = lerp(1.8, 1.0, m);
  const fl = lerp(1.1, 1.0, m) * shape.flipper;
  const sw = shape.shellW, sl = shape.shellL;
  const headR = 0.105 * hs;
  const eyeR = 0.03 * es * Math.sqrt(shape.head);
  const r = {
    shell: { p: [0, 0.04, 0], s: [0.4 * sw, lerp(0.25, 0.19, m) * (shape.shellH ?? 1), 0.5 * sl] },
    // the head sits a little out from the shell on a short neck (pivot at the neck's base)
    head: { p: [0, 0.03 + 0.03 * (hs - 1), 0.5 * sl + headR * 1.05], s: [headR * 0.95 * (shape.headW ?? 1), headR * 0.88, headR * (1.1 + shape.snout)] },
    neck: { p: [0, 0.02 + 0.02 * (hs - 1), 0.5 * sl - headR * 0.15] },
    eye: { p: [headR * 0.5 * (shape.headW ?? 1), headR * 0.3, headR * 0.46], r: eyeR },
    hi: { p: [headR * 0.5 * (shape.headW ?? 1) + eyeR * 0.42, headR * 0.3 + eyeR * 0.5, headR * 0.46 + eyeR * 0.68], r: eyeR * 0.17 },
    ff: { p: [0.31 * sw, -0.005, 0.25 * sl], s: 0.52 * fl },
    rf: { p: [0.21 * sw, -0.015, -0.37 * sl], s: 0.2 * lerp(1.1, 1.0, m) },
    tail: { p: [0, -0.01, -0.44 * sl], s: [0.035, 0.028, 0.11 * lerp(0.7, 1.0, m)] },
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
      out['f' + k].x = 0.25;
      out['f' + k].y = -0.05 + 0.6 * Math.sin(p) * amp;
      out['f' + k].z = -0.14 + 0.3 * Math.max(0, Math.cos(p)) * amp;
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

    this.shell = new THREE.Mesh(G.shell, this.mats.shell);
    // the head turns from the base of the neck; headGroup holds the head and its eyes
    this.headPivot = new THREE.Group();
    this.headGroup = new THREE.Group();
    this.headPivot.add(this.headGroup);
    this.head = new THREE.Mesh(G.head, this.mats.skin);
    this.headGroup.add(this.head);
    this.eyeR = new THREE.Mesh(G.eye, this.mats.eye);
    this.eyeL = new THREE.Mesh(G.eye, this.mats.eye);
    this.hiR = new THREE.Mesh(G.eye, this.mats.hi);
    this.hiL = new THREE.Mesh(G.eye, this.mats.hi);
    this.headGroup.add(this.eyeR, this.eyeL, this.hiR, this.hiL);
    this.ffR = new THREE.Mesh(G.ffR, this.mats.skin);
    this.ffL = new THREE.Mesh(G.ffL, this.mats.skin);
    this.rfR = new THREE.Mesh(G.rfR, this.mats.skin);
    this.rfL = new THREE.Mesh(G.rfL, this.mats.skin);
    this.tail = new THREE.Mesh(G.tail, this.mats.skin);
    for (const f of [this.ffR, this.ffL, this.rfR, this.rfL]) f.rotation.order = 'YZX';
    this.body.add(this.shell, this.headPivot, this.ffR, this.ffL, this.rfR, this.rfL, this.tail);
    this.group.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });

    this.pose = newPose();
    this.blinkT = 2 + Math.random() * 3;
    this.blink = 0;
    this.maturity = -1;
    this.setSpecies(species);
    this.setMaturity(0);
  }

  setSpecies(sp) {
    this.species = sp;
    const G = turtleGeos();
    this.shell.geometry = G.shells[sp.shellType || 'dome'];
    this.head.geometry = G.heads[sp.headType || 'normal'];
    this.mats.shell.userData.uniforms.uPat.value.x = sp.pattern;
    this.mats.skin.userData.uniforms.uSkinPat.value.x = sp.skinPattern;
    const m = this.maturity;
    this.maturity = -1;
    this.setMaturity(m < 0 ? 0 : m);
  }

  setMaturity(m) {
    if (Math.abs(m - this.maturity) < 0.002) return;
    this.maturity = m;
    const su = this.mats.shell.userData.uniforms, ku = this.mats.skin.userData.uniforms;
    su.uPat.value.y = m;
    ku.uSkinPat.value.y = m;
    // hatchling colors blend into the adult palette as she grows
    const c = speciesColors(this.species, m, this.cols || (this.cols = {}));
    su.uColA.value.copy(c.shellA); su.uColB.value.copy(c.shellB); su.uColC.value.copy(c.plastron);
    ku.uSkinA.value.copy(c.skinA); ku.uSkinB.value.copy(c.skinB);
    const r = computeRig(m, this.species.shape);
    this.rig = r;
    this.shell.position.fromArray(r.shell.p); this.shell.scale.fromArray(r.shell.s);
    this.headPivot.position.fromArray(r.neck.p);
    this.headGroup.position.set(r.head.p[0] - r.neck.p[0], r.head.p[1] - r.neck.p[1], r.head.p[2] - r.neck.p[2]);
    this.head.scale.fromArray(r.head.s);
    this.eyeR.position.set(r.eye.p[0], r.eye.p[1], r.eye.p[2]);
    this.eyeL.position.set(-r.eye.p[0], r.eye.p[1], r.eye.p[2]);
    this.hiR.position.set(r.hi.p[0], r.hi.p[1], r.hi.p[2]);
    this.hiL.position.set(-r.hi.p[0] + (r.hi.p[0] - r.eye.p[0]) * 2, r.hi.p[1], r.hi.p[2]);
    this.eyeR.scale.setScalar(r.eye.r); this.eyeL.scale.setScalar(r.eye.r);
    this.hiR.scale.setScalar(r.hi.r); this.hiL.scale.setScalar(r.hi.r);
    this.ffR.position.set(r.ff.p[0], r.ff.p[1], r.ff.p[2]);
    this.ffL.position.set(-r.ff.p[0], r.ff.p[1], r.ff.p[2]);
    this.ffR.scale.setScalar(r.ff.s); this.ffL.scale.setScalar(r.ff.s);
    this.rfR.position.set(r.rf.p[0], r.rf.p[1], r.rf.p[2]);
    this.rfL.position.set(-r.rf.p[0], r.rf.p[1], r.rf.p[2]);
    this.rfR.scale.setScalar(r.rf.s); this.rfL.scale.setScalar(r.rf.s);
    this.tail.position.fromArray(r.tail.p); this.tail.scale.fromArray(r.tail.s);
  }

  setGlow(v) { this.mats.shell.userData.uniforms.uGlow.value = v; }

  // 1 = just out of the water (glossy), 0 = dry and sandy
  setWet(v) {
    this.mats.wet.value = v;
    this.mats.shell.clearcoat = 0.05 + 0.35 * v;
  }

  // a: { mode, phase, amp, glide, turn, headYaw, headPitch }
  animate(dt, a) {
    const P = flipperPose(a.mode, a.phase, a.amp, a.glide ?? 0, a.turn ?? 0, this.species.gaitSync, this.pose);
    this.ffR.rotation.set(P.fR.x, P.fR.y, P.fR.z);
    this.ffL.rotation.set(P.fL.x, -P.fL.y, -P.fL.z);
    this.rfR.rotation.set(P.rR.x, P.rR.y, P.rR.z);
    this.rfL.rotation.set(P.rL.x, -P.rL.y, -P.rL.z);
    this.headPivot.rotation.set(-(a.headPitch ?? 0), a.headYaw ?? 0, 0, 'YXZ');
    this.tail.rotation.y = Math.sin(a.phase * TAU) * 0.2 * a.amp;

    // blink
    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blink = 1; this.blinkT = 2.5 + Math.random() * 4; }
    this.blink = Math.max(0, this.blink - dt * 7);
    const bl = 1 - Math.sin(this.blink * Math.PI) * 0.9;
    const er = this.rig.eye.r;
    this.eyeR.scale.set(er, er * bl, er); this.eyeL.scale.set(er, er * bl, er);
    this.hiR.visible = this.hiL.visible = bl > 0.5;
  }
}
