// Standalone Casey Key beach test harness for Package 2: FourWheeler.
import * as THREE from 'three';
import { FourWheeler } from '../../src/world/fourwheeler.js';
import { beachY } from '../../src/world/terrain.js';
import { loadSand } from '../../src/world/sand.js';
import { U, std, GLSL_SWASH, GLSL_NOISE } from '../../src/core/shared.js';
import { clamp, lerp, smoothstep, mulberry32 } from '../../src/core/util.js';

const params = new URLSearchParams(window.location.search);
let currentLight = (params.get('light') || 'day').toLowerCase();
if (!['day', 'sunset', 'moonlight'].includes(currentLight)) currentLight = 'day';
let currentTier = (params.get('tier') || 'high').toLowerCase() === 'low' ? 'low' : 'high';
let currentScale = Number(params.get('scale')) > 0 ? Number(params.get('scale')) : 6.8;
let passengerOn = params.has('passenger') ? params.get('passenger') === '1' || params.get('passenger') === 'true' : false;
let camMode = params.get('cam') || 'front';
let paused = params.get('paused') === '1';

const errors = [];
window.addEventListener('error', (e) => errors.push(String(e.message || e)));
window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason || e)));

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xbfd6e6, 0.0022);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.25, 900);

// Scene lighting (allowed ONLY in demo harness, never inside src/world/fourwheeler.js!)
const hemiLight = new THREE.HemisphereLight(0xdbeeff, 0xb8a586, 0.85);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.6);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.near = 2;
keyLight.shadow.camera.far = 160;
const shSpan = 34;
keyLight.shadow.camera.left = -shSpan;
keyLight.shadow.camera.right = shSpan;
keyLight.shadow.camera.top = shSpan;
keyLight.shadow.camera.bottom = -shSpan;
keyLight.shadow.bias = -0.0006;
scene.add(keyLight);
scene.add(keyLight.target);

// Sky backdrop dome
const skyGeo = new THREE.SphereGeometry(460, 32, 18);
const skyUniforms = {
  uTopCol: { value: new THREE.Color(0x3a7bd5) },
  uHorCol: { value: new THREE.Color(0xd7e9f7) },
  uGlowCol: { value: new THREE.Color(0xffe6b8) },
  uSunDir: U.uSunDir,
};
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: skyUniforms,
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uTopCol;
    uniform vec3 uHorCol;
    uniform vec3 uGlowCol;
    uniform vec3 uSunDir;
    varying vec3 vDir;
    void main() {
      float h = clamp(vDir.y, 0.0, 1.0);
      vec3 col = mix(uHorCol, uTopCol, pow(h, 0.55));
      float s = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
      col += uGlowCol * (pow(s, 8.0) * 0.28 + pow(s, 90.0) * 0.65);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
const skyDome = new THREE.Mesh(skyGeo, skyMat);
scene.add(skyDome);

// Persistent pressed V-lug tire track preview DataTexture covering beach strip
// x in [-160, +160], z in [-4, +60]
const RUT_X0 = -160, RUT_W = 320;
const RUT_Z0 = -4, RUT_H = 64;
const RUT_NX = 2048, RUT_NZ = 512;
const rutBytes = new Uint8Array(RUT_NX * RUT_NZ * 2); // R = pressed depth, G = raised sand lip
const rutTex = new THREE.DataTexture(rutBytes, RUT_NX, RUT_NZ, THREE.RGFormat, THREE.UnsignedByteType);
rutTex.wrapS = rutTex.wrapT = THREE.ClampToEdgeWrapping;
rutTex.minFilter = THREE.LinearFilter;
rutTex.magFilter = THREE.LinearFilter;
rutTex.needsUpdate = true;

function clearRuts() {
  rutBytes.fill(0);
  rutTex.needsUpdate = true;
}

function stampWheelRut(wx, wz, width, yaw, dist) {
  const uCenter = ((wx - RUT_X0) / RUT_W) * RUT_NX;
  const vCenter = ((wz - RUT_Z0) / RUT_H) * RUT_NZ;
  const radX = Math.ceil(((width * 0.95) / RUT_W) * RUT_NX) + 2;
  const radZ = Math.ceil(((width * 0.95) / RUT_H) * RUT_NZ) + 2;
  const i0 = Math.max(0, Math.floor(uCenter - radX));
  const i1 = Math.min(RUT_NX - 1, Math.ceil(uCenter + radX));
  const j0 = Math.max(0, Math.floor(vCenter - radZ));
  const j1 = Math.min(RUT_NZ - 1, Math.ceil(vCenter + radZ));
  if (i0 > i1 || j0 > j1) return false;

  const dx = Math.sin(yaw), dz = Math.cos(yaw);
  const lx = dz, lz = -dx;
  const halfW = Math.max(width * 0.5, 0.08);
  const lugPitch = Math.max(width * 0.58, 0.12);

  for (let j = j0; j <= j1; j++) {
    const pz = RUT_Z0 + ((j + 0.5) / RUT_NZ) * RUT_H;
    for (let i = i0; i <= i1; i++) {
      const px = RUT_X0 + ((i + 0.5) / RUT_NX) * RUT_W;
      const rx = px - wx;
      const rz = pz - wz;
      const across = (rx * lx + rz * lz) / halfW;
      const along = (rx * dx + rz * dz) / halfW;
      const aa = Math.abs(across);
      if (aa > 1.55 || Math.abs(along) > 1.15) continue;

      const longMask = 1 - smoothstep(0.45, 1.15, Math.abs(along));
      // V-chevron lug pattern pressed into damp sand
      const chev = 0.65 + 0.35 * Math.cos(((dist + (rx * dx + rz * dz) - aa * halfW * 0.48) / lugPitch) * Math.PI * 2);
      const groove = (1 - smoothstep(0.68, 1.02, aa)) * longMask * chev;
      const lip = smoothstep(0.75, 1.08, aa) * (1 - smoothstep(1.12, 1.55, aa)) * longMask;

      const idx = (j * RUT_NX + i) * 2;
      const dByte = Math.min(255, Math.round(groove * 240));
      const lByte = Math.min(255, Math.round(lip * 195));
      if (dByte > rutBytes[idx]) rutBytes[idx] = dByte;
      if (lByte > rutBytes[idx + 1]) rutBytes[idx + 1] = lByte;
    }
  }
  return true;
}

// Casey Key beach mesh built directly from beachY(x, z)
let beachMesh = null;
function rebuildBeachGeometry() {
  const x0 = -165, x1 = 165, z0 = -18, z1 = 74;
  const nx = 220, nz = 110;
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx;
    const z = pos.getZ(i) + cz;
    pos.setXYZ(i, x, beachY(x, z), z);
  }
  g.computeVertexNormals();
  return g;
}

const beachMat = std(
  { color: 0xffffff, roughness: 0.9, metalness: 0.0 },
  {
    key: 'demo_casey_beach',
    caustics: 0,
    uniforms: {
      uRutTex: { value: rutTex },
      uRutRect: { value: new THREE.Vector4(RUT_X0, RUT_Z0, 1 / RUT_W, 1 / RUT_H) },
    },
    fragHead: /* glsl */ `
      ${GLSL_SWASH}
      uniform sampler2D uRutTex;
      uniform vec4 uRutRect;
      vec3 gDemoWet = vec3(0.0);
      vec2 gRutN = vec2(0.0);
      float gRutD = 0.0;
      vec3 demoSwashWet(vec2 p, float t) {
        vec3 sf = swashFront(p.x, t);
        if (p.y < sf.x) return vec3(1.0, sf.z > 0.5 ? 0.95 : 0.75, 0.0);
        float off = swCrestOff(p.x);
        float cyc = (5.2 * t - off + 2.0) / 30.0;
        float n = floor(cyc);
        float since = 1e3, line = 0.0;
        for (int k = 0; k < 4; k++) {
          float nk = n - float(k);
          float R = swashReach(p.x, nk);
          float u = (p.y + 1.0) / R;
          if (u < 1.0) {
            float sBack = 0.32 + 0.63 * (1.0 - u);
            float dt = t - ((nk + sBack) * 30.0 - 2.0 + off) / 5.2;
            if (dt >= 0.0) {
              since = min(since, dt);
              line = max(line, smoothstep(0.86, 0.985, u) * smoothstep(1.0, 0.985, u) * exp(-dt / 9.0));
            }
          }
        }
        return vec3(exp(-since / 15.0), exp(-since / 2.2), line);
      }
    `,
    fragDiffuse: /* glsl */ `
      vec2 sp = vWPos.xz;
      float g1 = fbm2(sp * 0.14);
      float g2 = vnoise(sp * 4.5);
      float fine = vnoise(sp * 34.0);
      // Warm Florida quartz & shell-hash sand palette
      vec3 drySand = mix(vec3(0.76, 0.71, 0.60), vec3(0.86, 0.82, 0.72), smoothstep(0.25, 0.78, g1));
      drySand *= 0.94 + 0.10 * g2 + 0.05 * (fine - 0.5);

      // Sample pressed V-lug tire ruts
      vec2 rUv = (sp - uRutRect.xy) * uRutRect.zw;
      if (rUv.x > 0.002 && rUv.x < 0.998 && rUv.y > 0.002 && rUv.y < 0.998) {
        vec2 du = vec2(1.0 / 2048.0, 1.0 / 512.0);
        vec2 r0 = texture2D(uRutTex, rUv).rg;
        float h0 = r0.g * 0.48 - r0.r;
        float hx = (texture2D(uRutTex, rUv + vec2(du.x, 0.0)).g * 0.48 - texture2D(uRutTex, rUv + vec2(du.x, 0.0)).r);
        float hz = (texture2D(uRutTex, rUv + vec2(0.0, du.y)).g * 0.48 - texture2D(uRutTex, rUv + vec2(0.0, du.y)).r);
        gRutN = vec2(hx - h0, hz - h0) * 4.4;
        gRutD = r0.r;
        // Pressed ruts turn up slightly darker damp sub-sand with crisp raised lips
        drySand *= 1.0 - 0.30 * r0.r + 0.07 * r0.g;
      }

      // Wet foreshore swash sheen + lacy stranded surf foam
      if (sp.y < 14.0) {
        gDemoWet = demoSwashWet(sp, uTime) * smoothstep(-10.0, -2.0, sp.y);
        float dampZone = smoothstep(13.5, 5.5, sp.y) * 0.45;
        gDemoWet.x = max(gDemoWet.x, dampZone);
        drySand = mix(drySand, drySand * vec3(0.58, 0.55, 0.50), gDemoWet.x);
        float foam = gDemoWet.z * smoothstep(0.32, 0.75, vnoise(sp * 9.0) * 0.6 + fine * 0.45);
        drySand = mix(drySand, vec3(0.92, 0.93, 0.91), foam * 0.72);
      }
      diffuseColor.rgb = drySand;
    `,
    fragRoughness: /* glsl */ `
      roughnessFactor = mix(0.90, 0.17, gDemoWet.x * 0.85);
      roughnessFactor = mix(roughnessFactor, 0.05, gDemoWet.y);
    `,
    fragNormal: /* glsl */ `
      if (length(gRutN) > 0.001) {
        vec3 nW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        nW = normalize(vec3(nW.x - gRutN.x, nW.y, nW.z - gRutN.y));
        normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
      }
    `,
  }
);

// Shallow Gulf water sheet along z < 5
const waterGeo = new THREE.PlaneGeometry(340, 120, 64, 24);
waterGeo.rotateX(-Math.PI / 2);
waterGeo.translate(0, -0.04, -56);
const waterMat = std(
  { color: 0x1d6874, roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.88 },
  {
    key: 'demo_gulf_water',
    caustics: 0,
    fragNormal: /* glsl */ `
      {
        vec3 nW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        float w1 = sin(vWPos.z * 1.4 + uTime * 2.1 + sin(vWPos.x * 0.15) * 2.0) * 0.08;
        float w2 = cos(vWPos.x * 0.9 - uTime * 1.5 + vWPos.z * 0.7) * 0.04;
        nW = normalize(vec3(nW.x + w2, nW.y, nW.z + w1));
        normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
      }
    `,
  }
);
const waterMesh = new THREE.Mesh(waterGeo, waterMat);
scene.add(waterMesh);

// Upper-beach sea-oats grass tufts for spatial speed reference
const grassGeo = new THREE.ConeGeometry(0.08, 1.35, 4);
grassGeo.translate(0, 0.65, 0);
const grassMat = std({ color: 0x768052, roughness: 0.88 }, { key: 'demo_grass', caustics: 0 });
const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, 180);
{
  const grnd = mulberry32(2026);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), e = new THREE.Euler();
  for (let i = 0; i < 180; i++) {
    const gx = -150 + grnd() * 300;
    const gz = 34 + grnd() * 34;
    const sc = 0.8 + grnd() * 1.5;
    p.set(gx, beachY(gx, gz) - 0.05, gz);
    q.setFromEuler(e.set((grnd() - 0.5) * 0.25, grnd() * 6.28, (grnd() - 0.5) * 0.25));
    s.set(sc, sc * (0.8 + grnd() * 0.6), sc);
    m.compose(p, q, s);
    grassInst.setMatrixAt(i, m);
  }
  grassInst.instanceMatrix.needsUpdate = true;
}
scene.add(grassInst);

// Lighting presets updating both scene lights AND Hatchling shared uniforms U.*
function applyLightPreset(mode) {
  currentLight = ['day', 'sunset', 'moonlight'].includes(mode) ? mode : 'day';
  if (currentLight === 'day') {
    U.uDay.value = 1.0;
    U.uWarm.value = 0.0;
    U.uMoonK.value = 0.0;
    U.uSunDir.value.set(0.45, 0.72, -0.52).normalize();
    U.uSunColor.value.setRGB(1.0, 0.97, 0.91);
    U.uRimColor.value.setRGB(0.42, 0.58, 0.75);
    keyLight.color.setRGB(1.0, 0.97, 0.91);
    keyLight.intensity = 2.85;
    hemiLight.color.setHex(0xdaf0ff);
    hemiLight.groundColor.setHex(0xc4b08e);
    hemiLight.intensity = 0.98;
    scene.fog.color.setHex(0xcce2f2);
    scene.fog.density = 0.0018;
    skyUniforms.uTopCol.value.setHex(0x2f73c8);
    skyUniforms.uHorCol.value.setHex(0xd6eaf8);
    skyUniforms.uGlowCol.value.setHex(0xfff1d0);
    renderer.toneMappingExposure = 1.04;
  } else if (currentLight === 'sunset') {
    U.uDay.value = 0.34;
    U.uWarm.value = 0.92;
    U.uMoonK.value = 0.0;
    // Golden-hour Gulf sun low over the water, raking warmly across the ATV fenders & ruts
    U.uSunDir.value.set(0.56, 0.19, -0.80).normalize();
    U.uSunColor.value.setRGB(1.0, 0.62, 0.30);
    U.uRimColor.value.setRGB(0.92, 0.50, 0.28);
    keyLight.color.setRGB(1.0, 0.64, 0.34);
    keyLight.intensity = 2.45;
    hemiLight.color.setHex(0xb884a6);
    hemiLight.groundColor.setHex(0x9a7356);
    hemiLight.intensity = 0.94;
    scene.fog.color.setHex(0xd19272);
    scene.fog.density = 0.0022;
    skyUniforms.uTopCol.value.setHex(0x2c386e);
    skyUniforms.uHorCol.value.setHex(0xe48d5c);
    skyUniforms.uGlowCol.value.setHex(0xffa44a);
    renderer.toneMappingExposure = 1.10;
  } else {
    // Moonlight: cool silver moonlight + glowing warm halogen headlights & sand-sheen pool
    U.uDay.value = 0.0;
    U.uWarm.value = 0.0;
    U.uMoonK.value = 0.88;
    U.uSunDir.value.set(0.42, 0.56, -0.71).normalize();
    U.uSunColor.value.setRGB(0.58, 0.72, 0.96);
    U.uRimColor.value.setRGB(0.28, 0.42, 0.66);
    keyLight.color.setRGB(0.64, 0.78, 1.0);
    keyLight.intensity = 1.25;
    hemiLight.color.setHex(0x375282);
    hemiLight.groundColor.setHex(0x243042);
    hemiLight.intensity = 0.66;
    scene.fog.color.setHex(0x111f35);
    scene.fog.density = 0.0026;
    skyUniforms.uTopCol.value.setHex(0x070e1e);
    skyUniforms.uHorCol.value.setHex(0x1a2d4c);
    skyUniforms.uGlowCol.value.setHex(0x7596cf);
    renderer.toneMappingExposure = 1.18;
  }

  for (const b of document.querySelectorAll('[data-light]')) {
    b.classList.toggle('active', b.dataset.light === currentLight);
  }
}

// Instantiate FourWheeler
const fourWheeler = new FourWheeler(scene, { scale: currentScale });
let demoClock = 0;

function startPatrolRun(atTime = 0) {
  demoClock = atTime;
  clearRuts();
  // Drive parallel to the wet foreshore swash line so wet sand, dry sand, and surf appear together
  const zLine = currentScale > 4 ? 14.5 : 11.5;
  fourWheeler.setScale(currentScale);
  fourWheeler.start({
    seed: 17,
    t0: -2.4,
    from: { x: -145, z: zLine + 1.0 },
    to: { x: 155, z: zLine - 0.5 },
    passenger: passengerOn,
    loop: true,
  });
  // Pre-schedule a demonstration avoidance swerve around t = 0.05s so step() / live view showcases steering, lean & spray!
  fourWheeler.swerve({ t: 0.05, side: -1, amount: 0.85 });

  // Deterministically pre-stamp the trailing tire tracks from t0 (-2.4) up to atTime
  let dirty = false;
  for (let ts = -2.35; ts <= atTime; ts += 0.045) {
    fourWheeler.update(0.045, ts, camera);
    if (fourWheeler.state.active) {
      const yaw = Math.atan2(fourWheeler.state.dir.x, fourWheeler.state.dir.z);
      const dist = (ts - (-2.4)) * fourWheeler.state.speed;
      for (let w = 0; w < 4; w++) {
        const wh = fourWheeler.state.wheels[w];
        if (wh.onGround && stampWheelRut(wh.x, wh.z, wh.width, yaw, dist)) dirty = true;
      }
    }
  }
  if (dirty) rutTex.needsUpdate = true;
  fourWheeler.update(0, demoClock, camera);
}

// Interactive mouse orbit adjustment around the tracking camera
let orbitAz = 0;
let orbitEl = 0;
let dragging = false, lastMX = 0, lastMY = 0;
canvas.addEventListener('pointerdown', (e) => { dragging = true; lastMX = e.clientX; lastMY = e.clientY; });
window.addEventListener('pointerup', () => { dragging = false; });
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  orbitAz -= (e.clientX - lastMX) * 0.006;
  orbitEl = clamp(orbitEl + (e.clientY - lastMY) * 0.005, -0.25, 0.55);
  lastMX = e.clientX;
  lastMY = e.clientY;
});

const _camTarget = new THREE.Vector3();
const _camOffset = new THREE.Vector3();
function updateCameraAndLights() {
  const S = fourWheeler.scale;
  const pos = fourWheeler.state.pos;
  const dir = fourWheeler.state.dir;
  const lx = dir.z, lz = -dir.x; // driver-left (+X)

  let fwdM = 2.65, sideM = -2.25, upM = 1.18, lookUpM = 0.72, lookFwdM = -0.15;
  if (camMode === 'rear') {
    fwdM = -3.15;
    sideM = -1.75;
    upM = 1.32;
    lookUpM = 0.76;
    lookFwdM = 0.65;
  } else if (camMode === 'side') {
    fwdM = 0.25;
    sideM = -3.25;
    upM = 1.02;
    lookUpM = 0.78;
    lookFwdM = 0.05;
  }

  // Apply interactive orbit rotation around ATV
  const ca = Math.cos(orbitAz), sa = Math.sin(orbitAz);
  const rFwd = fwdM * ca - sideM * sa;
  const rSide = fwdM * sa + sideM * ca;

  _camOffset.set(
    (dir.x * rFwd + lx * rSide) * S,
    (upM + orbitEl * 1.8) * S,
    (dir.z * rFwd + lz * rSide) * S
  );
  const camX = pos.x + _camOffset.x;
  const camZ = pos.z + _camOffset.z;
  const minCamY = beachY(camX, camZ) + 0.25 * S;
  camera.position.set(camX, Math.max(pos.y + _camOffset.y, minCamY), camZ);

  _camTarget.set(
    pos.x + dir.x * lookFwdM * S,
    pos.y + lookUpM * S,
    pos.z + dir.z * lookFwdM * S
  );
  camera.lookAt(_camTarget);

  skyDome.position.copy(camera.position);

  // Keep directional shadow frustum centered on the moving ATV
  keyLight.target.position.copy(pos);
  keyLight.position.copy(pos).addScaledVector(U.uSunDir.value, 65);
  keyLight.target.updateMatrixWorld();
}

const statsEl = document.getElementById('stats');
function updateHud() {
  const info = renderer.info;
  const st = fourWheeler.state;
  const wOn = st.wheels.filter((w) => w.onGround).length;
  statsEl.textContent =
    `tier: ${currentTier.toUpperCase()}  |  light: ${currentLight}  |  scale: ${fourWheeler.scale.toFixed(1)}\n` +
    `draws: ${info.render.calls}  |  tris: ${info.render.triangles}  |  t: ${demoClock.toFixed(2)}s\n` +
    `speed: ${st.speed.toFixed(1)} wu/s  |  wheels grounded: ${wOn}/4  |  passenger: ${fourWheeler.hasPassenger ? 'yes' : 'no'}`;
}

function stepFrame(dt) {
  demoClock += dt;
  U.uTime.value = 12.0 + demoClock;
  fourWheeler.update(dt, demoClock, camera);

  if (fourWheeler.state.active) {
    const yaw = Math.atan2(fourWheeler.state.dir.x, fourWheeler.state.dir.z);
    const dist = (demoClock - fourWheeler.t0) * fourWheeler.state.speed;
    let dirty = false;
    for (let w = 0; w < 4; w++) {
      const wh = fourWheeler.state.wheels[w];
      if (wh.onGround && stampWheelRut(wh.x, wh.z, wh.width, yaw, dist)) dirty = true;
    }
    if (dirty) rutTex.needsUpdate = true;
  }

  updateCameraAndLights();
  renderer.render(scene, camera);
  updateHud();
}

function syncButtons() {
  document.getElementById('btn-tier').textContent = `Tier: ${currentTier === 'low' ? 'Low' : 'High'}`;
  document.getElementById('btn-scale').textContent = `Scale: ${currentScale.toFixed(1)}`;
  document.getElementById('btn-passenger').textContent = `Passenger: ${passengerOn ? 'On' : 'Off'}`;
  document.getElementById('btn-passenger').classList.toggle('active', passengerOn);
  document.getElementById('btn-cam-front').classList.toggle('active', camMode === 'front');
  document.getElementById('btn-cam-rear').classList.toggle('active', camMode === 'rear');
  document.getElementById('btn-cam-side').classList.toggle('active', camMode === 'side');
}

// UI Controls & Keyboard shortcuts (1 / 2 / 3)
for (const b of document.querySelectorAll('[data-light]')) {
  b.addEventListener('click', () => window.demo.setLight(b.dataset.light));
}
document.getElementById('btn-tier').addEventListener('click', () => {
  window.demo.setTier(currentTier === 'high' ? 'low' : 'high');
});
document.getElementById('btn-scale').addEventListener('click', () => {
  currentScale = Math.abs(currentScale - 6.8) < 0.2 ? 2.1 : 6.8;
  startPatrolRun(0);
  syncButtons();
  stepFrame(0);
});
document.getElementById('btn-passenger').addEventListener('click', () => {
  passengerOn = !passengerOn;
  startPatrolRun(demoClock);
  syncButtons();
  stepFrame(0);
});
document.getElementById('btn-swerve').addEventListener('click', () => {
  const nextSide = fourWheeler.swerveSide > 0 ? -1 : 1;
  fourWheeler.swerve({ t: demoClock, side: nextSide, amount: 1.0 });
});
document.getElementById('btn-cam-front').addEventListener('click', () => { camMode = 'front'; orbitAz = 0; orbitEl = 0; syncButtons(); stepFrame(0); });
document.getElementById('btn-cam-rear').addEventListener('click', () => { camMode = 'rear'; orbitAz = 0; orbitEl = 0; syncButtons(); stepFrame(0); });
document.getElementById('btn-cam-side').addEventListener('click', () => { camMode = 'side'; orbitAz = 0; orbitEl = 0; syncButtons(); stepFrame(0); });

window.addEventListener('keydown', (e) => {
  if (e.key === '1') window.demo.setLight('day');
  else if (e.key === '2') window.demo.setLight('sunset');
  else if (e.key === '3') window.demo.setLight('moonlight');
  else if (e.key === 's' || e.key === 'S') {
    const nextSide = fourWheeler.swerveSide > 0 ? -1 : 1;
    fourWheeler.swerve({ t: demoClock, side: nextSide, amount: 1.0 });
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.render(scene, camera);
});

// Initialize sand meso relief & load fourwheeler.glb
const readyPromise = (async () => {
  try {
    await loadSand({ sandRes: 512, aniso: 4 });
  } catch {
    // Fallback if sand scan textures not needed: groundHeight still drives beachY
  }
  beachMesh = new THREE.Mesh(rebuildBeachGeometry(), beachMat);
  beachMesh.receiveShadow = true;
  scene.add(beachMesh);

  applyLightPreset(currentLight);
  await fourWheeler.load(currentTier);
  startPatrolRun(0);
  syncButtons();
  stepFrame(0);
})();

// Expose standard window.demo contract for capture_demo.mjs and verifier
window.demo = {
  ready: readyPromise,
  fourWheeler,
  setLight(mode) {
    applyLightPreset(mode);
    updateCameraAndLights();
    renderer.render(scene, camera);
    updateHud();
  },
  async setTier(tier) {
    currentTier = tier === 'low' ? 'low' : 'high';
    await fourWheeler.load(currentTier);
    fourWheeler.update(0, demoClock, camera);
    syncButtons();
    updateCameraAndLights();
    renderer.render(scene, camera);
    updateHud();
  },
  setScale(sc) {
    currentScale = Number(sc) || 6.8;
    startPatrolRun(demoClock);
    syncButtons();
    stepFrame(0);
  },
  setPassenger(on) {
    passengerOn = Boolean(on);
    startPatrolRun(demoClock);
    syncButtons();
    stepFrame(0);
  },
  setCam(mode) {
    camMode = mode;
    orbitAz = 0;
    orbitEl = 0;
    syncButtons();
    stepFrame(0);
  },
  setTime(t) {
    paused = true;
    startPatrolRun(Number(t) || 0);
    updateCameraAndLights();
    renderer.render(scene, camera);
    updateHud();
  },
  step(dt = 1 / 30, n = 1) {
    paused = true;
    for (let i = 0; i < n; i++) stepFrame(dt);
  },
  stats() {
    const info = renderer.info;
    return {
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      errors: errors.slice(),
      state: {
        active: fourWheeler.state.active,
        pos: fourWheeler.state.pos.toArray(),
        dir: fourWheeler.state.dir.toArray(),
        speed: fourWheeler.state.speed,
        hitRadius: fourWheeler.state.hitRadius,
        hasPassenger: fourWheeler.hasPassenger,
        scale: fourWheeler.scale,
        tier: fourWheeler.tier,
        wheels: fourWheeler.state.wheels.map((w) => ({ ...w })),
      },
    };
  },
};

// Live requestAnimationFrame loop when viewed interactively in a browser (pauses automatically when step/setTime is called)
let prevRaf = 0;
function animate(now) {
  requestAnimationFrame(animate);
  if (paused || !fourWheeler.loaded) {
    prevRaf = now;
    return;
  }
  const dt = prevRaf ? Math.min((now - prevRaf) * 0.001, 0.05) : 1 / 60;
  prevRaf = now;
  stepFrame(dt);
}
requestAnimationFrame(animate);
