// Physically based sky: single scattering through a Rayleigh + Mie atmosphere with
// an ozone layer (Nishita, as in Bruneton's parameters), lit by the sun and, much
// more faintly, by the moon. The scattering is evaluated into the sky cube (only when
// the sky changes); the visible dome reads that cube and adds the sharp sun disc
// with limb darkening, the moon and twinkling stars at full resolution. The same
// model gives the sunlight its color on the CPU, so dawn and sunset light the world
// with the sky's own reds and golds.
import * as THREE from 'three';
import { U, GLSL_NOISE } from '../core/shared.js';

export const MOON_DIR = new THREE.Vector3(0.22, 0.36, -1).normalize();
// The Gulf lies west of Casey Key (-z), so the sun rises over the land (+z).
export const SUN_DIR = new THREE.Vector3(0.25, 1.0, 0.55).normalize();
// On the journey home the sun sets over the Gulf behind her.
export const SUNSET_DIR = new THREE.Vector3(-0.15, 0.22, -1).normalize();

// atmosphere (meters)
const RE = 6360e3, RA = 6420e3, HR = 8000, HM = 1200;
const BR = [5.802e-6, 13.558e-6, 33.1e-6], BM = 3.996e-6, BME = 4.4e-6, BO = [0.65e-6, 1.881e-6, 0.085e-6];
export const SUN_E = 25; // sky radiance scale for the sun
export const MOON_E = 1.3; // the moon, boosted to a believable night

// Transmittance of sunlight from direction dir down to the sea surface.
export function sunTransmittance(dir, out = new THREE.Color()) {
  const oy = RE + 2;
  const b = oy * dir.y, c = oy * oy - RA * RA;
  const t = -b + Math.sqrt(b * b - c);
  const N = 48, ds = t / N;
  let lR = 0, lM = 0, lO = 0;
  for (let i = 0; i < N; i++) {
    const s = (i + 0.5) * ds;
    const h = Math.hypot(dir.x * s, oy + dir.y * s, dir.z * s) - RE;
    if (h < 0) return out.setRGB(0, 0, 0);
    lR += Math.exp(-h / HR) * ds;
    lM += Math.exp(-h / HM) * ds;
    lO += Math.max(0, 1 - Math.abs(h - 25000) / 15000) * ds;
  }
  return out.setRGB(
    Math.exp(-(BR[0] * lR + BME * lM + BO[0] * lO)),
    Math.exp(-(BR[1] * lR + BME * lM + BO[1] * lO)),
    Math.exp(-(BR[2] * lR + BME * lM + BO[2] * lO)),
  );
}

const v3 = (a) => `vec3(${a.map((x) => x.toExponential(4)).join(', ')})`;
export const GLSL_ATMOS = /* glsl */ `
const float A_RE = ${RE.toFixed(1)}, A_RA = ${RA.toFixed(1)}, A_HR = ${HR.toFixed(1)}, A_HM = ${HM.toFixed(1)};
const vec3 A_BR = ${v3(BR)}; const float A_BM = ${BM.toExponential(4)}; const float A_BME = ${BME.toExponential(4)};
const vec3 A_BO = ${v3(BO)};
vec2 aSphere(vec3 ro, vec3 rd, float r){
  float b = dot(ro, rd), c = dot(ro, ro) - r * r, d = b * b - c;
  if (d < 0.0) return vec2(1e12, -1e12);
  d = sqrt(d);
  return vec2(-b - d, -b + d);
}
float aOzone(float h){ return max(0.0, 1.0 - abs(h - 25000.0) / 15000.0); }
// single scattered radiance toward the viewer from direction rd, for a light from L
vec3 aScatter(vec3 rd, vec3 L){
  vec3 ro = vec3(0.0, A_RE + 2.0, 0.0);
  float tmax = aSphere(ro, rd, A_RA).y;
  vec2 tg = aSphere(ro, rd, A_RE);
  if (tg.x > 0.0) tmax = min(tmax, tg.x);
  float ds = tmax / 16.0;
  float mu = dot(rd, L);
  float phR = 0.0596831 * (1.0 + mu * mu);
  float g = 0.78, g2 = g * g;
  float phM = 0.1193662 * ((1.0 - g2) * (1.0 + mu * mu)) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * g * mu, 1.5));
  vec3 sR = vec3(0.0), sM = vec3(0.0);
  float oR = 0.0, oM = 0.0, oO = 0.0;
  for (int i = 0; i < 16; i++) {
    vec3 p = ro + rd * (ds * (float(i) + 0.5));
    float h = length(p) - A_RE;
    float dR = exp(-h / A_HR) * ds, dM = exp(-h / A_HM) * ds;
    oR += dR; oM += dM; oO += aOzone(h) * ds;
    float tl = aSphere(p, L, A_RA).y;
    float dl = tl / 8.0;
    float lR = 0.0, lM = 0.0, lO = 0.0;
    bool lit = true;
    for (int j = 0; j < 8; j++) {
      vec3 q = p + L * (dl * (float(j) + 0.5));
      float hq = length(q) - A_RE;
      if (hq < 0.0) { lit = false; break; }
      lR += exp(-hq / A_HR) * dl; lM += exp(-hq / A_HM) * dl; lO += aOzone(hq) * dl;
    }
    if (!lit) continue;
    vec3 att = exp(-(A_BR * (oR + lR) + A_BME * (oM + lM) + A_BO * (oO + lO)));
    sR += dR * att; sM += dM * att;
  }
  return sR * A_BR * phR + sM * A_BM * phM;
}
`;

const VERT = /* glsl */ `
  varying vec3 vDir;
  void main(){
    vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_Position.z = gl_Position.w * 0.99999;
  }
`;

export function createSky(scene) {
  const g = new THREE.SphereGeometry(1500, 48, 24);
  // what the sky cube renders: scattering only (mode 1 = the underwater light field for IBL)
  const cubeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: {
      uSunDir: U.uSkySun, uMoonDir: { value: MOON_DIR.clone() }, uSunE: { value: SUN_E }, uMoonE: { value: 0 },
      uMode: { value: 0 }, uUnderCol: { value: new THREE.Color() }, uUnderTop: { value: new THREE.Color() },
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir; uniform vec3 uMoonDir; uniform float uSunE; uniform float uMoonE;
      uniform float uMode; uniform vec3 uUnderCol; uniform vec3 uUnderTop;
      varying vec3 vDir;
      ${GLSL_ATMOS}
      void main(){
        vec3 d = normalize(vDir);
        if (uMode > 0.5) {
          // under the sea: bright Snell's window overhead, the water's color around, dark below
          float win = smoothstep(0.55, 0.95, d.y);
          vec3 c = mix(uUnderCol * 0.35, uUnderCol, smoothstep(-0.8, 0.1, d.y));
          gl_FragColor = vec4(mix(c, uUnderTop, win), 1.0);
          return;
        }
        vec3 dd = normalize(vec3(d.x, max(d.y, 0.002), d.z));
        vec3 col = vec3(0.0);
        if (uSunE > 0.0) col += aScatter(dd, uSunDir) * uSunE;
        if (uMoonE > 0.0) {
          // moonlight is seen with night vision: mostly colorless, shifted toward blue
          vec3 m = aScatter(dd, uMoonDir) * uMoonE;
          float lm = dot(m, vec3(0.2126, 0.7152, 0.0722));
          col += mix(vec3(lm), m, 0.3) * vec3(0.62, 0.8, 1.3);
        }
        col += vec3(0.0012, 0.002, 0.0045);
        // below the horizon the sea takes over
        col = mix(col, col * 0.3 + vec3(0.002, 0.005, 0.009), smoothstep(0.0, -0.12, d.y));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const cubeMesh = new THREE.Mesh(g, cubeMat);
  cubeMesh.frustumCulled = false;
  // only the sky cube camera sees it (render layer 3, see scenepass.js)
  cubeMesh.layers.set(3);
  cubeMesh.userData.layerDone = true;
  scene.add(cubeMesh);

  // the visible dome
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTime: U.uTime, uSkyCube: { value: null }, uSunDir: U.uSkySun, uMoonDir: { value: MOON_DIR.clone() },
      uSunCol: { value: new THREE.Color() }, uSunVis: { value: 1 }, uMoonVis: { value: 0 }, uStars: { value: 0 },
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform samplerCube uSkyCube; uniform vec3 uSunDir; uniform vec3 uMoonDir;
      uniform vec3 uSunCol; uniform float uSunVis; uniform float uMoonVis; uniform float uStars;
      varying vec3 vDir;
      ${GLSL_NOISE}
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = textureLod(uSkyCube, d, 0.0).rgb;
        // stars and a faint milky haze, gone as the sky brightens
        vec3 sp = d * 320.0;
        vec3 cell = floor(sp);
        vec3 fr = fract(sp) - 0.5;
        float r = hash13(cell);
        vec3 off = hash33(cell) - 0.5;
        float star = smoothstep(0.12, 0.0, length(fr - off * 0.6)) * step(0.985, r);
        float tw = 0.6 + 0.4 * sin(uTime * (2.0 + r * 6.0) + r * 40.0);
        col += vec3(0.85, 0.9, 1.0) * star * tw * 2.2 * uStars * smoothstep(0.02, 0.2, h);
        col += vec3(0.05, 0.06, 0.1) * fbm2(d.xz * 6.0 / (0.3 + max(h, 0.0))) * uStars * smoothstep(0.1, 0.6, h) * 0.6;
        // the moon
        float md = dot(d, normalize(uMoonDir));
        float disc = smoothstep(0.99955, 0.99975, md);
        float mare = 0.82 + 0.18 * vnoise(d.xy * 900.0);
        col += vec3(1.0, 0.96, 0.85) * disc * 5.0 * mare * uMoonVis;
        col += vec3(0.5, 0.6, 0.8) * pow(max(md, 0.0), 300.0) * 0.6 * uMoonVis;
        // the sun: a limb-darkened disc in the color of the light that reaches us
        float sd = dot(d, uSunDir);
        float rr = acos(clamp(sd, -1.0, 1.0)) / 0.0062;
        if (rr < 1.0) col += uSunCol * 16.0 * (1.0 - 0.55 * (1.0 - sqrt(1.0 - rr * rr))) * uSunVis;
        col += uSunCol * pow(max(sd, 0.0), 2400.0) * 3.0 * uSunVis;
        col *= smoothstep(-0.03, 0.0, h) * 0.85 + 0.15;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  scene.add(mesh);

  return {
    mesh, cubeMesh,
    uniforms: mat.uniforms, cubeUniforms: cubeMat.uniforms,
    update(camPos) { mesh.position.copy(camPos); cubeMesh.position.copy(camPos); },
  };
}
