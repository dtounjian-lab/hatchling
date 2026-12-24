// The world before the beach: the inside of her egg, and the nest chamber the clutch
// shares under half a meter of sand. Both are seen from inside (back faces), with
// their own small lighting model: almost no light, except what leaks through the
// leathery shell and, later, through the hole the hatchlings dig toward the sky.
import * as THREE from 'three';
import { U, GLSL_NOISE } from '../core/shared.js';
import { SAND } from './sand.js';
import { mulberry32 } from '../core/util.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const EGG_VERT = /* glsl */ `
  uniform float uWob; uniform float uTime; uniform float uDent;
  varying vec3 vN; varying vec3 vW;
  ${GLSL_NOISE}
  void main(){
    vec3 p = position;
    vN = normalize(position);
    // the soft shell dimples and shivers when she pushes against it
    float n = vnoise(vN.xy * 3.0 + vN.z * 2.0 + uTime * 6.0);
    p *= 1.0 + (n - 0.5) * 0.06 * uWob - uDent * 0.12 * smoothstep(0.2, 1.0, vN.y) * (0.6 + 0.4 * n);
    vec4 w = modelMatrix * vec4(p, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// Distance (in unit-sphere units) outside the tear's edge; negative inside the gap.
const GLSL_TEAR = /* glsl */ `
  uniform float uCrack; uniform float uOpen;
  float tearEdge(vec3 n, out float along){
    float th = atan(n.y, n.z);
    const float thc = 0.62;
    float L = max(uCrack * 1.9, 1e-3);
    float t = (th - thc) / (L * 0.5);
    along = t;
    float jag = (vnoise(vec2(th * 5.0, 1.7)) - 0.5) * 0.16 + (vnoise(vec2(th * 17.0, 4.2)) - 0.5) * 0.05 + (vnoise(vec2(th * 49.0, 8.1)) - 0.5) * 0.02;
    float x = n.x - jag * smoothstep(0.0, 0.3, uCrack);
    float w = uOpen * 0.34 * pow(max(1.0 - t * t, 0.0), 0.65);
    float e = abs(x) - w;
    // past the ends of the tear
    float over = max(abs(t) - 1.0, 0.0) * L * 0.5;
    return length(vec2(max(e, 0.0), over)) + min(e, 0.0) * step(over, 0.0);
  }
`;

const EGG_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime; uniform float uGlow; uniform vec3 uGlowCol; uniform float uPulse;
  varying vec3 vN; varying vec3 vW;
  ${GLSL_NOISE}
  ${GLSL_TEAR}
  void main(){
    vec3 n = normalize(vN);
    float along;
    float e = tearEdge(n, along);
    if (e < 0.0 && uOpen > 0.01) discard;
    // parchment: fibrous, blotchy, grains of sand pressed against the outside
    float fib = (vnoise(n.xy * 34.0) + vnoise(n.yz * 34.0 + 7.0) + vnoise(n.zx * 34.0 + 13.0)) * 0.27 + (vnoise(n.xy * 9.0 + 2.0) + vnoise(n.yz * 9.0 + 5.0)) * 0.2;
    float gr = (vnoise(n.xy * 120.0 + 1.0) + vnoise(n.yz * 120.0 + 9.0) + vnoise(n.zx * 120.0 + 4.0)) / 3.0;
    float grains = smoothstep(0.6, 0.72, gr) * smoothstep(0.4, 0.75, (vnoise(n.xy * 6.0 + 3.0) + vnoise(n.zy * 6.0)) * 0.5) * 0.55;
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
    // the tear: first a hairline that glows, then thin torn edges lit from outside
    float hair = (exp(-e * 150.0) * 0.8 + exp(-e * 22.0) * 0.12) * smoothstep(0.0, 0.05, uCrack) * (0.7 + 0.3 * fib);
    float rim = (exp(-e * 30.0) * 0.9 + exp(-e * 7.0) * 0.2) * uOpen;
    col += uGlowCol * uGlow * (hair + rim) * vec3(1.0, 0.9, 0.75);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const CAVE_VERT = /* glsl */ `
  varying vec3 vN; varying vec3 vW; varying vec3 vO;
  void main(){
    vO = position;
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const CAVE_FRAG = /* glsl */ `
  precision highp float;
  uniform mediump sampler2DArray uSandCH; uniform mediump sampler2DArray uSandNA;
  uniform float uHole; uniform vec3 uHolePos; uniform vec3 uSkyCol; uniform float uSkyK; uniform vec3 uWarm; uniform float uTime; uniform float uScale;
  varying vec3 vN; varying vec3 vW; varying vec3 vO;
  ${GLSL_NOISE}
  vec4 tri(mediump sampler2DArray t, vec3 p, vec3 w, float L){
    return texture(t, vec3(p.zy, L)) * w.x + texture(t, vec3(p.xz, L)) * w.y + texture(t, vec3(p.xy, L)) * w.z;
  }
  void main(){
    vec3 o = normalize(vO);
    // the way out: a ragged hole in the roof that grows as the sand falls in
    float ang = acos(clamp(o.y, -1.0, 1.0));
    float rag = (vnoise(o.xz * 7.0 + 2.0) - 0.5) * 0.22 + (vnoise(o.xz * 19.0) - 0.5) * 0.08;
    float edge = ang - uHole * (0.78 + rag);
    if (edge < 0.0) discard;
    vec3 N = -normalize(vN); // seen from inside
    vec3 w = pow(abs(N), vec3(4.0)); w /= (w.x + w.y + w.z);
    vec3 p = vW / uScale;
    vec4 ch = tri(uSandCH, p, w, 2.0);
    vec4 na = tri(uSandNA, p, w, 2.0);
    // damp, dark sand, drier and paler toward the roof
    vec3 alb = ch.rgb * mix(vec3(0.8, 0.74, 0.66), vec3(1.25, 1.2, 1.1), smoothstep(-0.3, 0.9, o.y));
    alb *= 0.75 + 0.5 * vnoise(vW.xz * 3.0 + vW.y * 2.0);
    float ao = na.b * (0.55 + 0.45 * ch.a);
    vec3 toHole = uHolePos - vW;
    float d = length(toHole);
    vec3 Lh = toHole / max(d, 1e-3);
    float lit = max(dot(N, Lh) * 0.75 + 0.25, 0.0) / (1.0 + d * d * 1.6);
    // a breath of light seeps through the thin roof even before it breaks: the one bright place, straight up
    float roof = smoothstep(0.35, 1.0, o.y);
    vec3 seep = uSkyCol * uSkyK * (0.1 * roof + 1.3 * pow(roof, 6.0)) * (0.7 + 0.5 * vnoise(o.xz * 9.0));
    // (the warmth of the clutch is only enough to tell wall from dark; it fails toward the floor)
    vec3 warm = uWarm * (0.25 + 0.75 * smoothstep(-0.9, 0.5, o.y));
    // grains catch what light there is
    float gl = smoothstep(0.82, 0.95, vnoise(vW.xz * 140.0 + vW.y * 90.0)) * 0.6;
    vec3 col = alb * ao * (uSkyCol * uSkyK * lit * smoothstep(0.0, 0.25, uHole) * 3.0 * (1.0 + gl) + warm + seep);
    // the lip of the hole catches the sky
    col += alb * uSkyCol * uSkyK * exp(-edge * 9.0) * 0.5 * smoothstep(0.0, 0.1, uHole);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export class NestInterior {
  constructor(scene, seed = 1) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    const rnd = mulberry32(seed);

    // ---- the inside of the egg (unit sphere, scaled on placement)
    const eg = new THREE.SphereGeometry(1, 64, 48);
    eg.scale(1, 1.06, 1);
    this.eggU = {
      uTime: U.uTime, uWob: { value: 0 }, uDent: { value: 0 }, uCrack: { value: 0 }, uOpen: { value: 0 },
      uGlow: { value: 0.3 }, uGlowCol: { value: new THREE.Color(0.55, 0.7, 1.0) }, uPulse: { value: 0 },
    };
    this.eggMat = new THREE.ShaderMaterial({ uniforms: this.eggU, vertexShader: EGG_VERT, fragmentShader: EGG_FRAG, side: THREE.BackSide, fog: false });
    this.egg = new THREE.Mesh(eg, this.eggMat);
    this.egg.frustumCulled = false;
    this.egg.renderOrder = 1;
    this.group.add(this.egg);

    // ---- the chamber: a lumpy pocket in damp sand
    let cg = new THREE.IcosahedronGeometry(1, 6);
    cg.deleteAttribute('normal'); cg.deleteAttribute('uv');
    cg = mergeVertices(cg, 1e-4);
    const p = cg.attributes.position;
    const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.1 * Math.sin(x * 3.1 + ph[0]) * Math.cos(z * 2.7 + ph[1]) + 0.07 * Math.sin(y * 5.3 + x * 4.1 + ph[2]) + 0.04 * Math.sin(x * 9 + z * 11 + y * 7);
      // a flask: wider at the bottom, narrowing into a neck toward the surface
      const neck = y > 0 ? 1 - 0.38 * Math.pow(y, 1.6) : 1 + 0.06 * -y;
      p.setXYZ(i, x * k * neck * 1.15, (y > 0 ? y * 1.45 : y * 0.62) * k, z * k * neck * 1.15);
    }
    cg.computeVertexNormals();
    this.caveU = {
      uSandCH: SAND.uSandCH, uSandNA: SAND.uSandNA, uTime: U.uTime, uScale: { value: 0.9 },
      uHole: { value: 0 }, uHolePos: { value: new THREE.Vector3() }, uSkyCol: { value: new THREE.Color(0.35, 0.5, 0.95) }, uSkyK: { value: 0.5 },
      uWarm: { value: new THREE.Color(0.11, 0.075, 0.05) },
    };
    this.caveMat = new THREE.ShaderMaterial({ uniforms: this.caveU, vertexShader: CAVE_VERT, fragmentShader: CAVE_FRAG, side: THREE.BackSide, fog: false });
    this.cave = new THREE.Mesh(cg, this.caveMat);
    this.cave.frustumCulled = false;
    this.group.add(this.cave);

    // the light that finds its way down the hole, for the hatchlings and eggs in the chamber
    // (both lamps stand in the scene for good and are only turned down when nobody is in the nest: every shader in the
    // game is built for a number of lamps, and one that comes or goes rebuilds them all, a freeze of most of a second)
    this.light = new THREE.PointLight(0x8fb0ff, 0, 6, 1.6);
    scene.add(this.light);
    // the faintest warmth, so shapes can be read in the dark
    this.fill = new THREE.PointLight(0xffc49a, 0, 4, 1.4);
    scene.add(this.fill);
    this.center = new THREE.Vector3();
    this.radius = 1;
  }

  // floor: world point at the bottom center of the chamber; r: chamber radius; the roof neck rises about 1.45 r
  place(floor, r) {
    this.radius = r;
    this.center.set(floor.x, floor.y + r * 0.62, floor.z);
    this.cave.position.copy(this.center);
    this.cave.scale.setScalar(r);
    this.roofY = this.center.y + r * 1.45 * 0.97;
    this.caveU.uHolePos.value.set(floor.x, this.roofY, floor.z);
    this.light.position.set(floor.x, this.roofY - r * 0.15, floor.z);
    this.light.distance = r * 5;
    this.fill.position.copy(this.center);
    this.fill.distance = r * 4;
  }
  placeEgg(pos, r, yaw = Math.PI) {
    this.egg.position.copy(pos);
    this.egg.scale.setScalar(r);
    this.egg.rotation.y = yaw; // the tear faces where she faces
  }
  show(egg, cave) { this.group.visible = egg || cave; this.egg.visible = egg; this.cave.visible = cave; this.fill.intensity = this.group.visible ? 0.12 : 0; if (!this.group.visible) this.light.intensity = 0; }

  // sky: color and strength of the light above the sand; hole: 0..1
  setLight(skyCol, skyK, hole) {
    this.caveU.uSkyCol.value.copy(skyCol);
    this.caveU.uSkyK.value = skyK;
    this.caveU.uHole.value = hole;
    this.light.color.copy(skyCol);
    this.light.intensity = skyK * hole * 2.4 * this.radius;
    this.eggU.uGlowCol.value.copy(skyCol).lerp(new THREE.Color(1, 0.74, 0.46), 0.85);
  }
}
