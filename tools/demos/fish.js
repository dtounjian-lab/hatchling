// Standalone Florida Gulf underwater fish showcase & verification harness (port 5181).
// Showcases Common Snook (close hero patrol + C-start evasion), silver schooling fish (lookdowns, yellowtail snappers,
// sardines, spadefish, tarpon), and vivid reef life (queen & blue angelfish, stoplight parrotfish, french grunts,
// blue tang, hogfish, porkfish, queen triggerfish, spotfin butterflyfish, barracuda) interacting with a swimming sea turtle.
import * as THREE from 'three';
import { U, std, patchMaterial, causticNet } from '../../src/core/shared.js';
import { Assets } from '../../src/core/assets.js';
import { clamp, lerp, smoothstep, TAU } from '../../src/core/util.js';
import { FishSchools } from '../../src/creatures/fish.js';
import { M } from '../../src/creatures/sealife.js';

const params = new URLSearchParams(location.search);
let currentTier = (params.get('tier') || 'high').toLowerCase() === 'low' ? 'low' : 'high';
let currentLight = ['day', 'sunset', 'moonlight'].includes((params.get('light') || '').toLowerCase())
  ? params.get('light').toLowerCase()
  : 'day';
let currentScale = Math.abs(Number(params.get('scale')) - 6.8) < 0.5 ? 6.8 : 2.1;
let currentView = params.get('view') || 'panorama';
let turtleMode = params.get('turtle') || 'auto';

const runtimeErrors = [];
window.addEventListener('error', (e) => runtimeErrors.push(String(e.message || e)));
window.addEventListener('unhandledrejection', (e) => runtimeErrors.push(String(e.reason || e)));

const canvas = document.getElementById('c');
const hudEl = document.getElementById('hud');

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.shadowMap.enabled = false;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x13627a, 0.022);

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.12, 320);

// Scene lighting lives strictly in the demo harness (never inside src/ modules).
const hemiLight = new THREE.HemisphereLight(0x9be8ff, 0x263d34, 1.05);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff4dc, 2.35);
sunLight.position.set(14, 32, 10);
scene.add(sunLight);

const bounceLight = new THREE.DirectionalLight(0x4cb8d4, 0.55);
bounceLight.position.set(-10, -14, 12);
scene.add(bounceLight);

// Initialize global water uniforms so caustics, Snell's window flash, and water-column fog render authentically.
U.uCamUnder.value = 1;
U.uCaustic.value = 1;
U.uCausticTex.value = causticNet(256);
U.uCausticDir.value.set(0.18, -0.96, 0.21).normalize();

const LIGHT_PRESETS = {
  day: {
    exposure: 1.05,
    uDay: 1.0,
    uMoonK: 0.0,
    uWarm: 0.05,
    uSunEnter: 0.96,
    uCaustic: 1.0,
    sunDir: new THREE.Vector3(0.24, 0.88, 0.38).normalize(),
    sunCol: new THREE.Color(0.95, 0.99, 1.0),
    rimCol: new THREE.Color(0.26, 0.62, 0.78),
    bgCol: new THREE.Color(0x0d5c75),
    fogCol: new THREE.Color(0x106882),
    fogUp: new THREE.Color(0x3cb6cf),
    fogDn: new THREE.Color(0x052838),
    fogSunCol: new THREE.Color(0x9af2ff),
    fogSunW: 0.75,
    extBase: new THREE.Vector3(0.036, 0.017, 0.014),
    hemiSky: 0x99f0ff,
    hemiGnd: 0x354a3e,
    hemiInt: 1.15,
    dirCol: 0xfff8ea,
    dirInt: 2.35,
    bounceCol: 0x45b8cf,
    bounceInt: 0.62,
  },
  sunset: {
    exposure: 1.08,
    uDay: 0.46,
    uMoonK: 0.08,
    uWarm: 0.92,
    uSunEnter: 0.68,
    uCaustic: 0.72,
    sunDir: new THREE.Vector3(-0.56, 0.34, 0.75).normalize(),
    sunCol: new THREE.Color(1.0, 0.66, 0.36),
    rimCol: new THREE.Color(0.54, 0.44, 0.48),
    bgCol: new THREE.Color(0x14384c),
    fogCol: new THREE.Color(0x1a4458),
    fogUp: new THREE.Color(0x6e6a63),
    fogDn: new THREE.Color(0x061926),
    fogSunCol: new THREE.Color(0xff9c54),
    fogSunW: 0.92,
    extBase: new THREE.Vector3(0.038, 0.022, 0.021),
    hemiSky: 0xffb37a,
    hemiGnd: 0x192a34,
    hemiInt: 0.92,
    dirCol: 0xffa860,
    dirInt: 1.95,
    bounceCol: 0x346f88,
    bounceInt: 0.48,
  },
  moonlight: {
    exposure: 1.12,
    uDay: 0.0,
    uMoonK: 0.92,
    uWarm: 0.0,
    uSunEnter: 0.52,
    uCaustic: 0.24,
    sunDir: new THREE.Vector3(0.18, 0.82, 0.54).normalize(),
    sunCol: new THREE.Color(0.46, 0.64, 0.90),
    rimCol: new THREE.Color(0.16, 0.30, 0.48),
    bgCol: new THREE.Color(0x041524),
    fogCol: new THREE.Color(0x061c2e),
    fogUp: new THREE.Color(0x113856),
    fogDn: new THREE.Color(0x020a13),
    fogSunCol: new THREE.Color(0x4f84b8),
    fogSunW: 0.55,
    extBase: new THREE.Vector3(0.034, 0.022, 0.017),
    hemiSky: 0x4f7ca8,
    hemiGnd: 0x09131d,
    hemiInt: 0.72,
    dirCol: 0x8cb8e8,
    dirInt: 1.25,
    bounceCol: 0x193b58,
    bounceInt: 0.35,
  },
};

// Stage geometry group (rebuilt/rescaled cleanly when scale toggles between 2.1 and 6.8).
const stageGroup = new THREE.Group();
scene.add(stageGroup);

// Sea turtle swimmer proxy + deterministic collider state
const turtleState = {
  pos: new THREE.Vector3(0, -4.0, -55),
  prev: new THREE.Vector3(0, -4.0, -55),
  yaw: 0,
  pitch: 0,
  roll: 0,
  speed: 0,
  size: 0.92,
  visible: true,
};
const threats = [{ pos: turtleState.pos, r: 5.26, size: turtleState.size, yaw: 0, turtle: true }];

let turtleRig = null;
let envAssets = null;
let simTime = 0;
let manualOrbit = null;

function unitRatio() {
  return currentScale / M;
}

function stageOriginZ() {
  return -55;
}

function floorDepth() {
  return currentScale > 4 ? -13.8 : -6.2;
}

// Smooth sandbar trough + raised limestone reef outcrop on the right side of the stage
function demoSandY(x, z) {
  const u = unitRatio();
  const z0 = stageOriginZ();
  const lx = x / u, lz = (z - z0) / u;
  const trough = -0.35 * Math.exp(-((lx + 1.8) ** 2) / 9.0 - ((lz - 2.2) ** 2) / 14.0);
  const ripple = 0.06 * Math.sin(lx * 1.9 + lz * 0.8) + 0.04 * Math.cos(lz * 2.6 - lx * 0.6);
  const slope = clamp((lz + 6) * 0.04, -0.45, 0.55);
  return floorDepth() + (trough + ripple + slope) * Math.min(u, 1.85);
}

function demoRockY(x, z) {
  const u = unitRatio();
  const z0 = stageOriginZ();
  const lx = x / u, lz = (z - z0) / u;
  // Main right-hand reef ledge & coral head + background arch Mound
  const d1 = ((lx - 3.35) / 2.65) ** 2 + ((lz - 1.55) / 3.1) ** 2;
  const d2 = ((lx + 4.4) / 2.3) ** 2 + ((lz - 0.5) / 2.5) ** 2;
  const d3 = ((lx - 0.5) / 4.2) ** 2 + ((lz + 5.6) / 2.4) ** 2;
  let h = 0;
  if (d1 < 1.0) h = Math.max(h, (1 - d1) ** 0.75 * 1.55);
  if (d2 < 1.0) h = Math.max(h, (1 - d2) ** 0.85 * 1.05);
  if (d3 < 1.0) h = Math.max(h, (1 - d3) ** 0.8 * 1.35);
  return h > 0.02 ? demoSandY(x, z) + h * Math.min(u, 1.95) : -1e9;
}

const demoReef = {
  ready: true,
  surface: demoSandY,
  rockY: demoRockY,
};

const demoGame = {
  camera,
  players: [turtleState],
  reef: demoReef,
  skipPopulate: true,
  worldScale: currentScale,
};

const fish = new FishSchools(scene);

function buildTurtleRig() {
  const root = new THREE.Group();
  const shellMat = std({
    color: 0x5d452c,
    roughness: 0.36,
    metalness: 0.04,
  }, { key: 'demo_turtle_shell', caustics: 0.95, rim: 0.22 });
  const scuteMat = std({
    color: 0x3f2d1b,
    roughness: 0.32,
    metalness: 0.06,
  }, { key: 'demo_turtle_scute', caustics: 0.85, rim: 0.18 });
  const skinMat = std({
    color: 0x7b6a4a,
    roughness: 0.48,
    metalness: 0.02,
  }, { key: 'demo_turtle_skin', caustics: 0.75, rim: 0.18 });
  const bellyMat = std({
    color: 0xd6c39a,
    roughness: 0.58,
    metalness: 0.0,
  }, { key: 'demo_turtle_belly', caustics: 0.35, rim: 0.12 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x090b0d, roughness: 0.08, metalness: 0.1 });

  // Domed carapace (real-world ~0.92m loggerhead/green turtle proportions, +Z forward)
  const shellGeo = new THREE.SphereGeometry(0.46, 28, 20);
  shellGeo.scale(0.84, 0.38, 1.08);
  const carapace = new THREE.Mesh(shellGeo, shellMat);
  carapace.position.set(0, 0.04, -0.02);
  root.add(carapace);

  // Vertebral & costal scute plates along dorsal carapace
  for (let i = 0; i < 5; i++) {
    const t = (i - 2) * 0.18;
    const scGeo = new THREE.CylinderGeometry(0.11 - Math.abs(i - 2) * 0.015, 0.13 - Math.abs(i - 2) * 0.015, 0.03, 6);
    const sc = new THREE.Mesh(scGeo, scuteMat);
    sc.position.set(0, 0.205 - Math.abs(i - 2) * 0.018, t);
    sc.rotation.x = (i - 2) * -0.11;
    root.add(sc);
  }

  const bellyGeo = new THREE.SphereGeometry(0.42, 22, 14);
  bellyGeo.scale(0.78, 0.22, 1.0);
  const plastron = new THREE.Mesh(bellyGeo, bellyMat);
  plastron.position.set(0, -0.03, -0.02);
  root.add(plastron);

  // Head & neck (+Z forward)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.05, 0.50);
  const headGeo = new THREE.SphereGeometry(0.125, 18, 14);
  headGeo.scale(0.82, 0.78, 1.28);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.position.set(0, 0, 0.08);
  headGroup.add(headMesh);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), eyeMat);
    eye.position.set(s * 0.082, 0.032, 0.135);
    headGroup.add(eye);
  }
  root.add(headGroup);

  // Four articulated flippers
  const flippers = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.32, 0.0, 0.26);
    const bladeGeo = new THREE.SphereGeometry(0.28, 18, 12);
    bladeGeo.scale(1.15, 0.11, 0.36);
    const blade = new THREE.Mesh(bladeGeo, skinMat);
    blade.position.set(s * 0.24, 0, 0.03);
    blade.rotation.y = s * -0.22;
    pivot.add(blade);
    root.add(pivot);
    flippers.push({ pivot, side: s, hind: false });
  }
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.22, -0.03, -0.44);
    const bladeGeo = new THREE.SphereGeometry(0.16, 14, 10);
    bladeGeo.scale(0.75, 0.12, 0.95);
    const blade = new THREE.Mesh(bladeGeo, skinMat);
    blade.position.set(s * 0.08, 0, -0.10);
    blade.rotation.y = s * 0.28;
    pivot.add(blade);
    root.add(pivot);
    flippers.push({ pivot, side: s, hind: true });
  }

  return { root, flippers, headGroup };
}

async function loadEnvAssets() {
  if (envAssets) return envAssets;
  const loaded = { rocks: [], corals: [] };
  const names = [
    ['rock_a', 'rocks'],
    ['rock_b', 'rocks'],
    ['coral_brain', 'corals'],
    ['coral_staghorn', 'corals'],
    ['coral_elkhorn', 'corals'],
  ];
  await Promise.all(names.map(async ([name, bucket]) => {
    try {
      const g = await Assets.model(name);
      loaded[bucket].push({ name, scene: g.scene });
    } catch {
      // Optional prop; procedural limestone outcrops always back it up
    }
  }));
  envAssets = loaded;
  return envAssets;
}

function patchSceneMaterials(root, keyPrefix) {
  let idx = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const m = o.material.clone();
    patchMaterial(m, { key: `${keyPrefix}_${idx++}`, caustics: 0.95, rim: 0.12 });
    o.material = m;
  });
}

function rebuildStage() {
  while (stageGroup.children.length) {
    const c = stageGroup.children.pop();
    stageGroup.remove(c);
  }
  const u = unitRatio();
  const z0 = stageOriginZ();

  // Rippled Florida sandbar & reef floor mesh receiving live water caustics
  const spanX = 95 * u, spanZ = 95 * u;
  const seg = currentTier === 'low' ? 44 : 76;
  const sandGeo = new THREE.PlaneGeometry(spanX, spanZ, seg, seg);
  sandGeo.rotateX(-Math.PI / 2);
  const pos = sandGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i), wz = pos.getZ(i) + z0;
    pos.setY(i, demoSandY(wx, wz));
  }
  sandGeo.computeVertexNormals();
  const sandMat = std({
    color: 0xcbb992,
    roughness: 0.88,
    metalness: 0.0,
  }, {
    key: 'demo_seabed_' + currentTier,
    caustics: 1.05,
    detail: currentTier === 'high' ? { scale: 2.2 / u, strength: 0.22, far: 26 * u } : null,
  });
  const sandMesh = new THREE.Mesh(sandGeo, sandMat);
  sandMesh.position.set(0, 0, z0);
  stageGroup.add(sandMesh);

  // Sculpted limestone reef ledges matching demoRockY(x, z)
  const rockMat = std({
    color: 0x766e5c,
    roughness: 0.86,
    metalness: 0.02,
  }, {
    key: 'demo_ledge_' + currentTier,
    caustics: 0.95,
    detail: currentTier === 'high' ? { scale: 1.6 / u, strength: 0.3, far: 28 * u } : null,
  });
  const rockPlacements = [
    [3.35 * u, 1.55 * u, 2.35 * u, 1.45 * Math.min(u, 1.95), 2.75 * u, 0.3],
    [-4.4 * u, 0.5 * u, 1.95 * u, 0.98 * Math.min(u, 1.95), 2.15 * u, -0.5],
    [-0.5 * u, -5.6 * u, 3.6 * u, 1.25 * Math.min(u, 1.95), 2.0 * u, 0.15],
  ];
  for (const [ox, oz, sx, sy, sz, ry] of rockPlacements) {
    const g = new THREE.IcosahedronGeometry(1, currentTier === 'low' ? 1 : 2);
    const gp = g.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const vx = gp.getX(i), vy = gp.getY(i), vz = gp.getZ(i);
      const n = 1 + 0.16 * Math.sin(vx * 3.7 + vz * 2.3) + 0.1 * Math.cos(vy * 4.1 - vx * 2.1);
      gp.setXYZ(i, vx * sx * n, Math.max(-0.35, vy) * sy * n, vz * sz * n);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, rockMat);
    m.position.set(ox, demoSandY(ox, z0 + oz) + sy * 0.18, z0 + oz);
    m.rotation.y = ry;
    stageGroup.add(m);
  }

  // Place real scanned reef rock & coral GLBs on the ledges when loaded
  if (envAssets) {
    const sc = M * u;
    const coralSpots = [
      [0, 3.0 * u, 2.2 * u, 1.1 * sc, 0.4],
      [1, 3.8 * u, 0.9 * u, 1.25 * sc, 1.7],
      [2, 2.5 * u, 0.6 * u, 0.95 * sc, -0.8],
      [0, -4.1 * u, 0.9 * u, 0.95 * sc, 2.1],
      [1, -0.3 * u, -5.2 * u, 1.3 * sc, 0.9],
    ];
    for (const [ci, ox, oz, sVal, rotY] of coralSpots) {
      const list = envAssets.corals;
      if (!list.length) break;
      const item = list[ci % list.length];
      const clone = item.scene.clone(true);
      patchSceneMaterials(clone, `demo_coral_${ci}`);
      const wx = ox, wz = z0 + oz;
      const topY = Math.max(demoSandY(wx, wz), demoRockY(wx, wz));
      clone.position.set(wx, topY - 0.08 * Math.min(u, 1.8), wz);
      clone.rotation.y = rotY;
      clone.scale.setScalar(sVal);
      stageGroup.add(clone);
    }
  }

  // Overhead Snell's-window water surface plane at y = 0
  const surfGeo = new THREE.PlaneGeometry(140 * u, 140 * u, 1, 1);
  surfGeo.rotateX(Math.PI / 2);
  const surfMat = new THREE.MeshBasicMaterial({
    color: 0x7be6ff,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  surfMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uDay = U.uDay;
    sh.uniforms.uWarm = U.uWarm;
    sh.uniforms.uMoonK = U.uMoonK;
    sh.uniforms.uSunDir = U.uSunDir;
    sh.uniforms.uSunColor = U.uSunColor;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSWPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform float uDay; uniform float uWarm; uniform float uMoonK; uniform vec3 uSunDir; uniform vec3 uSunColor;
        varying vec3 vSWPos;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 Vd = normalize(vSWPos - cameraPosition);
        float snell = smoothstep(0.34, 0.78, Vd.y);
        float rip = 0.5 + 0.5 * sin(vSWPos.x * 0.85 + uTime * 1.4) * cos(vSWPos.z * 0.72 - uTime * 1.1);
        float sunGlow = pow(max(dot(Vd, normalize(vec3(uSunDir.x * 0.6, max(0.35, uSunDir.y), uSunDir.z * 0.6))), 0.0), 10.0);
        vec3 baseSky = mix(vec3(0.08, 0.22, 0.38) * (0.45 + 0.75 * uMoonK), mix(vec3(0.26, 0.78, 0.92), vec3(0.98, 0.58, 0.32), uWarm * 0.75), max(uDay, uWarm * 0.6));
        diffuseColor.rgb = baseSky * (0.45 + 0.75 * snell + 0.22 * rip) + uSunColor * sunGlow * 0.95;
        diffuseColor.a = clamp(0.10 + 0.28 * snell + 0.24 * sunGlow, 0.06, 0.58);`);
  };
  const surfMesh = new THREE.Mesh(surfGeo, surfMat);
  surfMesh.position.set(0, -0.02, z0);
  stageGroup.add(surfMesh);

  if (!turtleRig) turtleRig = buildTurtleRig();
  turtleRig.root.scale.setScalar(M * u * turtleState.size);
  stageGroup.add(turtleRig.root);
}

// Showcase schools handles for telemetry & verification
let showcase = { snookHero: null, snookPatrol: null, lookdowns: null, snappers: null, grunts: null };

function populateShowcase() {
  const u = unitRatio();
  const z0 = stageOriginZ();
  const low = currentTier === 'low';
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const top = (x, z) => Math.max(demoSandY(x, z), demoRockY(x, z));

  // 1. HERO COMMON SNOOK: foreground sandbar trough patrol (lurkers brain + patrol school)
  const sx = -2.05 * u, sz = z0 + 3.25 * u;
  showcase.snookHero = fish.addSchool({
    kind: 'snook',
    count: 4,
    center: V(sx, demoSandY(sx, sz) + 1.15 * Math.min(u, 1.7), sz),
    radius: 1.75 * u,
    behaviour: 'lurkers',
    scale: 1.22,
    face: Math.PI * 0.44,
    bottom: [0.65 * Math.min(u, 1.6), 1.65 * Math.min(u, 1.7)],
    seed: 101,
  });

  const spx = -3.6 * u, spz = z0 - 0.8 * u;
  showcase.snookPatrol = fish.addSchool({
    kind: 'snook',
    count: low ? 2 : 3,
    center: V(spx, demoSandY(spx, spz) + 1.45 * Math.min(u, 1.7), spz),
    radius: 2.1 * u,
    roam: 4.6,
    behaviour: 'patrol',
    scale: 1.15,
    face: Math.PI * 0.18,
    bottom: [0.85 * Math.min(u, 1.6), 2.1 * Math.min(u, 1.7)],
    seed: 102,
  });

  // 2. SILVER SCHOOLING FISH: Lookdowns, Yellowtail Snappers, Scaled Sardines, Spadefish, Tarpon
  const lx = 0.55 * u, lz = z0 + 0.9 * u;
  showcase.lookdowns = fish.addSchool({
    kind: 'lookdown',
    count: low ? 14 : 28,
    center: V(lx, demoSandY(lx, lz) + 2.25 * Math.min(u, 1.75), lz),
    radius: 2.5 * u,
    roam: 4.2,
    behaviour: 'circle',
    scale: 1.28,
    bottom: [1.3 * Math.min(u, 1.6), 3.4 * Math.min(u, 1.8)],
    seed: 203,
  });

  const yx = -0.35 * u, yz = z0 - 2.2 * u;
  showcase.snappers = fish.addSchool({
    kind: 'yellowtail_snapper',
    count: low ? 14 : 26,
    center: V(yx, demoSandY(yx, yz) + 2.8 * Math.min(u, 1.8), yz),
    radius: 3.1 * u,
    roam: 5.5,
    behaviour: 'school',
    scale: 1.18,
    bottom: [1.8 * Math.min(u, 1.6), 4.2 * Math.min(u, 1.85)],
    seed: 204,
  });

  // Swirling scaled sardine bait ball in upper mid-water catching sunbeams
  fish.addSchool({
    kind: 'sardine',
    count: low ? 55 : 130,
    center: V(-1.4 * u, floorDepth() * 0.42, z0 - 3.6 * u),
    radius: 2.1 * u,
    roam: 3.2,
    behaviour: 'ball',
    scale: 1.65,
    depth: [floorDepth() * 0.62, Math.min(-0.85, floorDepth() * 0.22)],
    seed: 205,
  });

  // Atlantic spadefish wheeling & Tarpon silver kings cruising in upper-back water
  fish.addSchool({
    kind: 'spadefish',
    count: low ? 8 : 16,
    center: V(2.4 * u, floorDepth() * 0.46, z0 - 4.5 * u),
    radius: 2.8 * u,
    roam: 3.5,
    behaviour: 'circle',
    scale: 1.12,
    depth: [floorDepth() * 0.68, Math.min(-1.0, floorDepth() * 0.26)],
    seed: 206,
  });

  fish.addSchool({
    kind: 'tarpon',
    count: low ? 2 : 3,
    center: V(-0.6 * u, floorDepth() * 0.40, z0 - 6.8 * u),
    radius: 3.6 * u,
    roam: 6.5,
    behaviour: 'patrol',
    face: Math.PI * 0.52,
    scale: 1.0,
    depth: [floorDepth() * 0.64, Math.min(-1.3, floorDepth() * 0.26)],
    seed: 207,
  });

  // Lone Great Barracuda watching from upper reef edge
  fish.addSchool({
    kind: 'barracuda',
    count: 1,
    center: V(-3.8 * u, floorDepth() * 0.44, z0 + 0.8 * u),
    radius: 1.0 * u,
    behaviour: 'watch',
    face: 0.65,
    scale: 1.08,
    depth: [floorDepth() * 0.62, Math.min(-1.1, floorDepth() * 0.28)],
    seed: 208,
  });

  // 3. VIVID REEF LEDGE LIFE: French Grunts, Porkfish, Queen & Blue Angelfish, Stoplight Parrotfish, Blue Tang, Hogfish, Triggerfish, Butterflyfish, Rock Beauty
  const gx = 2.45 * u, gz = z0 + 2.35 * u;
  showcase.grunts = fish.addSchool({
    kind: 'french_grunt',
    count: low ? 14 : 28,
    center: V(gx, top(gx, gz) + 0.75 * Math.min(u, 1.6), gz),
    radius: 1.65 * u,
    behaviour: 'ledge',
    face: -0.75,
    scale: 1.32,
    bottom: [0.32 * Math.min(u, 1.5), 1.35 * Math.min(u, 1.6)],
    seed: 301,
  });

  fish.addSchool({
    kind: 'porkfish',
    count: low ? 5 : 10,
    center: V(2.9 * u, top(2.9 * u, z0 + 0.4 * u) + 0.85 * Math.min(u, 1.6), z0 + 0.4 * u),
    radius: 1.45 * u,
    behaviour: 'ledge',
    face: -0.55,
    scale: 1.25,
    bottom: [0.4 * Math.min(u, 1.5), 1.5 * Math.min(u, 1.6)],
    seed: 302,
  });

  fish.addSchool({
    kind: 'queen_angelfish',
    count: 2,
    center: V(2.85 * u, top(2.85 * u, z0 + 1.8 * u) + 0.9 * Math.min(u, 1.6), z0 + 1.8 * u),
    radius: 1.1 * u,
    behaviour: 'browse',
    scale: 1.38,
    life: { shy: 2.5, curious: 0.45, range: 3.5 * u },
    seed: 303,
  });

  fish.addSchool({
    kind: 'stoplight_parrotfish',
    count: 2,
    center: V(3.55 * u, top(3.55 * u, z0 + 1.2 * u) + 0.85 * Math.min(u, 1.6), z0 + 1.2 * u),
    radius: 1.6 * u,
    roam: 3.2,
    behaviour: 'graze',
    scale: 1.25,
    bottom: [0.45 * Math.min(u, 1.5), 1.55 * Math.min(u, 1.65)],
    seed: 304,
  });

  fish.addSchool({
    kind: 'blue_tang',
    count: low ? 8 : 16,
    center: V(2.2 * u, top(2.2 * u, z0 - 0.8 * u) + 1.35 * Math.min(u, 1.65), z0 - 0.8 * u),
    radius: 2.0 * u,
    roam: 3.8,
    behaviour: 'band',
    scale: 1.32,
    bottom: [0.7 * Math.min(u, 1.5), 2.2 * Math.min(u, 1.7)],
    seed: 305,
  });

  fish.addSchool({
    kind: 'hogfish',
    count: 2,
    center: V(0.75 * u, demoSandY(0.75 * u, z0 + 3.4 * u) + 0.65 * Math.min(u, 1.5), z0 + 3.4 * u),
    radius: 1.1 * u,
    behaviour: 'browse',
    scale: 1.22,
    life: { shy: 2.3, curious: 0.6, sand: true, range: 3.2 * u },
    seed: 306,
  });

  fish.addSchool({
    kind: 'spotfin_butterflyfish',
    count: 2,
    center: V(3.1 * u, top(3.1 * u, z0 + 2.9 * u) + 0.85 * Math.min(u, 1.6), z0 + 2.9 * u),
    radius: 0.9 * u,
    behaviour: 'browse',
    scale: 1.55,
    life: { shy: 2.1, curious: 0.3, range: 2.8 * u },
    seed: 307,
  });

  if (!low) {
    fish.addSchool({
      kind: 'blue_angelfish',
      count: 2,
      center: V(-3.8 * u, top(-3.8 * u, z0 + 0.8 * u) + 0.9 * Math.min(u, 1.6), z0 + 0.8 * u),
      radius: 1.0 * u,
      behaviour: 'browse',
      scale: 1.32,
      life: { shy: 2.4, curious: 0.5, range: 3.0 * u },
      seed: 308,
    });
    fish.addSchool({
      kind: 'queen_triggerfish',
      count: 1,
      center: V(3.9 * u, top(3.9 * u, z0 - 0.6 * u) + 1.0 * Math.min(u, 1.6), z0 - 0.6 * u),
      radius: 1.0 * u,
      behaviour: 'browse',
      scale: 1.28,
      life: { shy: 2.6, curious: 0.35, range: 3.4 * u },
      seed: 309,
    });
    fish.addSchool({
      kind: 'rock_beauty',
      count: 1,
      center: V(2.15 * u, top(2.15 * u, z0 + 3.1 * u) + 0.75 * Math.min(u, 1.5), z0 + 3.1 * u),
      radius: 0.8 * u,
      behaviour: 'browse',
      scale: 1.48,
      life: { shy: 2.7, curious: 0.2, range: 2.4 * u },
      seed: 310,
    });
    fish.addSchool({
      kind: 'sergeant_major',
      count: 14,
      center: V(3.4 * u, top(3.4 * u, z0 + 1.6 * u) + 1.85 * Math.min(u, 1.7), z0 + 1.6 * u),
      radius: 1.9 * u,
      behaviour: 'hover',
      scale: 1.35,
      bottom: [1.1 * Math.min(u, 1.5), 2.5 * Math.min(u, 1.75)],
      seed: 311,
    });
  }
}

// Closed-form deterministic turtle trajectory so setTime(t) is exact and repeatable.
function evalTurtlePath(t, mode, out) {
  const u = unitRatio();
  const z0 = stageOriginZ();
  const yBase = demoSandY(0, z0 + 1.5 * u) + 2.05 * Math.min(u, 1.72);
  if (mode === 'calm') {
    // Parked gently far behind camera so all schools hold calm natural formations
    out.set(0, yBase + 1.0 * u, z0 + 22 * u);
    return out;
  }
  if (mode === 'bump_snook') {
    // Sweeps directly through the hero Common Snook patrol and circles clear so snook C-start dart & regroup!
    const w = 0.52;
    const ph = t * w;
    const x = (-2.05 + 3.6 * Math.cos(ph)) * u;
    const z = z0 + (3.25 + 1.9 * Math.sin(ph)) * u;
    const y = demoSandY(x, z) + (1.15 + 0.22 * Math.sin(ph * 2)) * Math.min(u, 1.68);
    out.set(x, y, z);
    return out;
  }
  if (mode === 'slow') {
    // Very slow 0.35 m/s approach into the Snook & Lookdown zone (verifies slow-turtle proximity evasion!)
    const w = 0.14;
    const ph = t * w + 0.9;
    const x = (-0.8 + 2.6 * Math.sin(ph)) * u;
    const z = z0 + (2.3 + 1.7 * Math.cos(ph)) * u;
    const y = demoSandY(x, z) + 1.35 * Math.min(u, 1.7);
    out.set(x, y, z);
    return out;
  }
  // Default 'auto': figure-8 reef tour visiting center Lookdowns/Snappers (at t ~ 2.9s) -> foreground Hero Snook -> Reef Ledge -> Regroup
  const w = 0.34;
  const ph = t * w - 0.55;
  const x = (0.45 + 2.95 * Math.sin(ph)) * u;
  const z = z0 + (0.65 + 2.55 * Math.sin(ph * 2 + 0.2)) * u;
  const y = yBase + (-0.45 * Math.sin(ph + 0.4) + 0.22 * Math.cos(ph * 2)) * Math.min(u, 1.65);
  out.set(x, Math.min(-0.85, y), z);
  return out;
}

const _tp0 = new THREE.Vector3(), _tp1 = new THREE.Vector3();
function updateTurtle(t, dt) {
  const u = unitRatio();
  evalTurtlePath(t, turtleMode, _tp1);
  evalTurtlePath(t - 0.033, turtleMode, _tp0);
  const vx = (_tp1.x - _tp0.x) / 0.033;
  const vy = (_tp1.y - _tp0.y) / 0.033;
  const vz = (_tp1.z - _tp0.z) / 0.033;
  const spd = Math.hypot(vx, vy, vz);

  turtleState.prev.copy(turtleState.pos);
  turtleState.pos.copy(_tp1);
  turtleState.speed = spd;
  if (spd > 1e-3) {
    turtleState.yaw = Math.atan2(vx, vz);
    turtleState.pitch = clamp(Math.asin(clamp(vy / spd, -0.7, 0.7)), -0.45, 0.45);
  }
  evalTurtlePath(t + 0.08, turtleMode, _tp0);
  const nextYaw = Math.atan2(_tp0.x - _tp1.x, _tp0.z - _tp1.z);
  let dyaw = nextYaw - turtleState.yaw;
  while (dyaw > Math.PI) dyaw -= TAU;
  while (dyaw < -Math.PI) dyaw += TAU;
  turtleState.roll = clamp(-dyaw * 1.8, -0.38, 0.38);

  threats[0].r = (2.5 + turtleState.size * 3) * u;
  threats[0].size = turtleState.size;
  threats[0].yaw = turtleState.yaw;

  if (turtleRig) {
    const r = turtleRig.root;
    r.position.copy(turtleState.pos);
    r.rotation.order = 'YXZ';
    r.rotation.set(-turtleState.pitch, turtleState.yaw, turtleState.roll);
    // Power-stroke sea turtle flipper cadence
    const strokePh = t * (turtleMode === 'slow' ? 1.5 : 2.55);
    const sSin = Math.sin(strokePh), sCos = Math.cos(strokePh);
    for (const fl of turtleRig.flippers) {
      if (!fl.hind) {
        fl.pivot.rotation.z = fl.side * (0.14 + 0.52 * sSin);
        fl.pivot.rotation.x = 0.22 * sCos;
        fl.pivot.rotation.y = fl.side * (-0.18 + 0.24 * sCos);
      } else {
        fl.pivot.rotation.z = fl.side * (-0.08 - 0.16 * sSin);
        fl.pivot.rotation.x = -0.14 * sSin;
      }
    }
    turtleRig.headGroup.rotation.x = 0.06 * Math.sin(strokePh + 0.8);
  }
}

const _camTarget = new THREE.Vector3();
function applyCameraView() {
  const u = unitRatio();
  const z0 = stageOriginZ();
  const yFl = demoSandY(0, z0 + 2.5 * u);
  if (manualOrbit) {
    const { target, dist, az, el } = manualOrbit;
    camera.position.set(
      target.x + Math.sin(az) * Math.cos(el) * dist,
      Math.min(-0.35, target.y + Math.sin(el) * dist),
      target.z + Math.cos(az) * Math.cos(el) * dist,
    );
    camera.lookAt(target);
    return;
  }
  if (currentView === 'snook') {
    // Tight documentary hero portrait of the Common Snook patrol group
    _camTarget.set(-1.95 * u, yFl + 1.18 * Math.min(u, 1.7), z0 + 3.15 * u);
    camera.position.set(-0.55 * u, yFl + 1.32 * Math.min(u, 1.7), z0 + 5.75 * u);
  } else if (currentView === 'schools') {
    // Mid-water angle emphasizing Lookdowns, Yellowtail Snappers, Sardine bait ball & Tarpon silver flashes
    _camTarget.set(0.1 * u, yFl + 2.45 * Math.min(u, 1.75), z0 - 1.2 * u);
    camera.position.set(-2.2 * u, yFl + 1.95 * Math.min(u, 1.75), z0 + 5.8 * u);
  } else if (currentView === 'reef') {
    // Close coral ledge view: Queen Angelfish, Stoplight Parrotfish, French Grunts, Hogfish & Blue Tangs
    _camTarget.set(2.75 * u, yFl + 1.35 * Math.min(u, 1.68), z0 + 1.65 * u);
    camera.position.set(0.15 * u, yFl + 1.55 * Math.min(u, 1.7), z0 + 5.95 * u);
  } else {
    // Default 'panorama': frames foreground Hero Snook on left, Turtle + Silver Lookdown/Snapper school center, Reef Ledge on right!
    _camTarget.set(0.22 * u, yFl + 1.65 * Math.min(u, 1.72), z0 + 0.95 * u);
    camera.position.set(-0.35 * u, yFl + 1.72 * Math.min(u, 1.72), z0 + 7.95 * u);
  }
  camera.lookAt(_camTarget);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
}

const pmremGen = new THREE.PMREMGenerator(renderer);
pmremGen.compileEquirectangularShader();
const envMaps = {};

function getUnderwaterEnv(mode) {
  if (envMaps[mode]) return envMaps[mode];
  const P = LIGHT_PRESETS[mode] || LIGHT_PRESETS.day;
  const w = 128, h = 64;
  const data = new Uint8Array(w * h * 4);
  const topC = P.sunCol.clone().lerp(P.fogUp, 0.25).multiplyScalar(mode === 'moonlight' ? 0.52 : mode === 'sunset' ? 0.88 : 1.05);
  const midC = P.fogUp.clone().lerp(P.bgCol, 0.45);
  const botC = new THREE.Color(mode === 'moonlight' ? 0x0b1622 : mode === 'sunset' ? 0x3b2c22 : 0x4b5848);
  const c = new THREE.Color();
  for (let y = 0; y < h; y++) {
    const v = 1 - (y + 0.5) / h; // 1 = zenith (Snell's window), 0 = nadir (seabed bounce)
    for (let x = 0; x < w; x++) {
      const uAng = ((x + 0.5) / w) * TAU;
      const el = (v - 0.5) * Math.PI;
      const dx = Math.cos(el) * Math.sin(uAng), dy = Math.sin(el), dz = Math.cos(el) * Math.cos(uAng);
      if (dy >= 0) {
        const snell = smoothstep(0.32, 0.86, dy);
        c.copy(midC).lerp(topC, snell);
        const sunDot = Math.max(0, dx * P.sunDir.x + dy * P.sunDir.y + dz * P.sunDir.z);
        const sunK = Math.pow(sunDot, 10) * (mode === 'moonlight' ? 0.45 : 0.95);
        c.r += P.sunCol.r * sunK; c.g += P.sunCol.g * sunK; c.b += P.sunCol.b * sunK;
      } else {
        c.copy(midC).lerp(botC, smoothstep(0.0, 0.75, -dy));
      }
      const idx = (y * w + x) * 4;
      data[idx] = clamp(Math.round(Math.pow(clamp(c.r, 0, 1), 1 / 2.2) * 255), 0, 255);
      data[idx + 1] = clamp(Math.round(Math.pow(clamp(c.g, 0, 1), 1 / 2.2) * 255), 0, 255);
      data[idx + 2] = clamp(Math.round(Math.pow(clamp(c.b, 0, 1), 1 / 2.2) * 255), 0, 255);
      data[idx + 3] = 255;
    }
  }
  const eq = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  eq.mapping = THREE.EquirectangularReflectionMapping;
  eq.colorSpace = THREE.SRGBColorSpace;
  eq.needsUpdate = true;
  envMaps[mode] = pmremGen.fromEquirectangular(eq).texture;
  eq.dispose();
  return envMaps[mode];
}

function applyLight(mode) {
  if (!LIGHT_PRESETS[mode]) mode = 'day';
  currentLight = mode;
  const P = LIGHT_PRESETS[mode];
  const u = unitRatio();

  renderer.toneMappingExposure = P.exposure;
  scene.background = P.bgCol;
  scene.environment = getUnderwaterEnv(mode);
  scene.environmentIntensity = mode === 'moonlight' ? 0.55 : mode === 'sunset' ? 0.78 : 0.85;
  scene.fog.color.copy(P.fogCol);
  scene.fog.density = 0.022 / u;

  U.uDay.value = P.uDay;
  U.uMoonK.value = P.uMoonK;
  U.uWarm.value = P.uWarm;
  U.uSunEnter.value = P.uSunEnter;
  U.uCaustic.value = P.uCaustic;
  U.uSunDir.value.copy(P.sunDir);
  U.uSkySun.value.copy(P.sunDir);
  U.uSunColor.value.copy(P.sunCol);
  U.uRimColor.value.copy(P.rimCol);
  U.uCausticDir.value.set(-P.sunDir.x * 0.55, -Math.max(0.45, P.sunDir.y), -P.sunDir.z * 0.55).normalize();

  // Water column extinction scaled inversely with world-units-per-meter so visibility in body lengths stays invariant
  U.uFogExt.value.set(P.extBase.x / u, P.extBase.y / u, P.extBase.z / u, 1.0);
  U.uFogUp.value.copy(P.fogUp);
  U.uFogDn.value.copy(P.fogDn);
  U.uFogSun.value.set(P.sunDir.x * 0.6, Math.max(0.35, P.sunDir.y), P.sunDir.z * 0.6, P.fogSunW);
  const fsl = Math.hypot(U.uFogSun.value.x, U.uFogSun.value.y, U.uFogSun.value.z) || 1;
  U.uFogSun.value.x /= fsl; U.uFogSun.value.y /= fsl; U.uFogSun.value.z /= fsl;
  U.uFogSunCol.value.copy(P.fogSunCol);

  hemiLight.color.setHex(P.hemiSky);
  hemiLight.groundColor.setHex(P.hemiGnd);
  hemiLight.intensity = P.hemiInt;

  sunLight.color.setHex(P.dirCol);
  sunLight.intensity = P.dirInt;
  sunLight.position.copy(P.sunDir).multiplyScalar(40 * u);

  bounceLight.color.setHex(P.bounceCol);
  bounceLight.intensity = P.bounceInt;

  syncButtons();
}

function applyTierUniforms() {
  U.uDetail.value = currentTier === 'low' ? 0 : 1;
  U.uCausticMode.value = currentTier === 'low' ? 2 : 0;
}

function schoolTelemetry(s) {
  if (!s || !s.f) return { minDist: 999, maxFear: 0, maxFlash: 0, spread: 0 };
  const f = s.f;
  let minD = 999, maxFear = 0, maxFlash = 0, spread = 0;
  for (let o = 0; o < f.length; o += 29) {
    const d = Math.hypot(f[o] - turtleState.pos.x, f[o + 1] - turtleState.pos.y, f[o + 2] - turtleState.pos.z);
    if (d < minD) minD = d;
    if (f[o + 17] > maxFear) maxFear = f[o + 17];
    if (f[o + 28] > maxFlash) maxFlash = f[o + 28];
    const cd = Math.hypot(f[o] - s.centroid.x, f[o + 2] - s.centroid.z);
    if (cd > spread) spread = cd;
  }
  return {
    minDist: +minD.toFixed(3),
    maxFear: +maxFear.toFixed(3),
    maxFlash: +maxFlash.toFixed(3),
    spread: +spread.toFixed(3),
    centroid: [+s.centroid.x.toFixed(3), +s.centroid.y.toFixed(3), +s.centroid.z.toFixed(3)],
  };
}

function renderFrame() {
  renderer.render(scene, camera);
  if (hudEl) {
    const info = renderer.info;
    const sn = schoolTelemetry(showcase.snookHero);
    hudEl.textContent =
      `tier: ${currentTier.toUpperCase()}  light: ${currentLight}  scale: ${currentScale} u/m  t: ${simTime.toFixed(1)}s\n` +
      `fish: ${fish.stats.fish} (drawn ${fish.stats.drawn})  calls: ${info.render.calls}  tris: ${info.render.triangles}\n` +
      `turtle: ${turtleMode} (${turtleState.speed.toFixed(2)} u/s)  snook dist: ${sn.minDist.toFixed(2)}  fear: ${sn.maxFear.toFixed(2)}  flash: ${sn.maxFlash.toFixed(2)}`;
  }
}

const CANON_DT = 1 / 30;

function advanceOneTick(h) {
  simTime = +(simTime + h).toFixed(7);
  U.uTime.value = simTime;
  updateTurtle(simTime, h);
  applyCameraView();
  fish.update(h, simTime, camera.position, threats);
}

function stepSim(dt = 1 / 60, n = 1) {
  const steps = Math.max(1, n | 0);
  const h = dt > 0 ? dt : 1 / 60;
  for (let i = 0; i < steps; i++) advanceOneTick(h);
  renderFrame();
}

function setSimTime(t) {
  const targetT = Math.max(0, Number(t) || 0);
  fish.resetState();
  simTime = 0;
  U.uTime.value = 0;
  updateTurtle(0, 0);
  applyCameraView();
  if (targetT <= 1e-6) {
    fish.syncBatches(camera.position);
    renderFrame();
    return;
  }
  const fullSteps = Math.floor(targetT / CANON_DT + 1e-7);
  for (let i = 0; i < fullSteps; i++) advanceOneTick(CANON_DT);
  const rem = +(targetT - simTime).toFixed(7);
  if (rem > 1e-5) advanceOneTick(rem);
  renderFrame();
}

async function rebuildAll() {
  demoGame.worldScale = currentScale;
  applyTierUniforms();
  applyLight(currentLight);
  rebuildStage();
  applyCameraView();
  await fish.load(currentTier, 2026, demoGame);
  fish.setScale(currentScale);
  populateShowcase();
  setSimTime(2.5);
  syncButtons();
}

function syncButtons() {
  document.querySelectorAll('button[data-light]').forEach((b) => b.classList.toggle('on', b.dataset.light === currentLight));
  document.querySelectorAll('button[data-tier]').forEach((b) => b.classList.toggle('on', b.dataset.tier === currentTier));
  document.querySelectorAll('button[data-scale]').forEach((b) => b.classList.toggle('on', Math.abs(Number(b.dataset.scale) - currentScale) < 0.2));
  document.querySelectorAll('button[data-view]').forEach((b) => b.classList.toggle('on', !manualOrbit && b.dataset.view === currentView));
  document.querySelectorAll('button[data-turtle]').forEach((b) => b.classList.toggle('on', b.dataset.turtle === turtleMode));
}

// Interactive UI & pointer orbit controls
document.querySelectorAll('button[data-light]').forEach((b) => {
  b.addEventListener('click', () => window.demo.setLight(b.dataset.light));
});
document.querySelectorAll('button[data-tier]').forEach((b) => {
  b.addEventListener('click', () => window.demo.setTier(b.dataset.tier));
});
document.querySelectorAll('button[data-scale]').forEach((b) => {
  b.addEventListener('click', () => window.demo.setScale(Number(b.dataset.scale)));
});
document.querySelectorAll('button[data-view]').forEach((b) => {
  b.addEventListener('click', () => window.demo.setView(b.dataset.view));
});
document.querySelectorAll('button[data-turtle]').forEach((b) => {
  b.addEventListener('click', () => window.demo.setTurtleMode(b.dataset.turtle));
});

window.addEventListener('keydown', (e) => {
  if (e.key === '1') window.demo.setLight('day');
  else if (e.key === '2') window.demo.setLight('sunset');
  else if (e.key === '3') window.demo.setLight('moonlight');
});

let dragging = false, lastX = 0, lastY = 0;
canvas.addEventListener('pointerdown', (e) => {
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  if (!manualOrbit) {
    const off = camera.position.clone().sub(_camTarget);
    const dist = Math.max(1.5, off.length());
    manualOrbit = {
      target: _camTarget.clone(),
      dist,
      az: Math.atan2(off.x, off.z),
      el: Math.asin(clamp(off.y / dist, -0.85, 0.85)),
    };
    syncButtons();
  }
});
window.addEventListener('pointermove', (e) => {
  if (!dragging || !manualOrbit) return;
  manualOrbit.az -= (e.clientX - lastX) * 0.006;
  manualOrbit.el = clamp(manualOrbit.el + (e.clientY - lastY) * 0.005, -0.65, 0.65);
  lastX = e.clientX; lastY = e.clientY;
});
window.addEventListener('pointerup', () => { dragging = false; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (!manualOrbit) {
    const off = camera.position.clone().sub(_camTarget);
    const dist = Math.max(1.5, off.length());
    manualOrbit = {
      target: _camTarget.clone(),
      dist,
      az: Math.atan2(off.x, off.z),
      el: Math.asin(clamp(off.y / dist, -0.85, 0.85)),
    };
  }
  manualOrbit.dist = clamp(manualOrbit.dist * (1 + e.deltaY * 0.001), 1.6 * unitRatio(), 28 * unitRatio());
}, { passive: false });

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderFrame();
});

let rafLast = 0, busy = true;
function animate(ts) {
  requestAnimationFrame(animate);
  if (busy) { rafLast = ts; return; }
  const dt = rafLast ? Math.min(0.05, (ts - rafLast) * 0.001) : 1 / 60;
  rafLast = ts;
  if (dt > 0.001) stepSim(dt, 1);
}

const readyPromise = (async () => {
  await loadEnvAssets();
  await rebuildAll();
  busy = false;
  requestAnimationFrame(animate);
})();

window.demo = {
  ready: readyPromise,
  setLight(mode) {
    applyLight(mode);
    renderFrame();
  },
  async setTier(tier) {
    const next = String(tier || 'high').toLowerCase() === 'low' ? 'low' : 'high';
    if (next === currentTier && fish.kit) { renderFrame(); return; }
    busy = true;
    currentTier = next;
    await rebuildAll();
    busy = false;
  },
  async setScale(sc) {
    const next = Math.abs(Number(sc) - 6.8) < 0.5 ? 6.8 : 2.1;
    if (Math.abs(next - currentScale) < 0.05) { renderFrame(); return; }
    busy = true;
    currentScale = next;
    manualOrbit = null;
    await rebuildAll();
    busy = false;
  },
  setView(view) {
    currentView = view || 'panorama';
    manualOrbit = null;
    applyCameraView();
    syncButtons();
    renderFrame();
  },
  setTurtleMode(mode) {
    turtleMode = mode || 'auto';
    updateTurtle(simTime, 1 / 60);
    syncButtons();
    renderFrame();
  },
  setTime(t) {
    busy = true;
    setSimTime(t);
  },
  step(dt = 1 / 60, n = 1) {
    busy = true;
    stepSim(dt, n);
  },
  stats() {
    const info = renderer.info;
    const snook = schoolTelemetry(showcase.snookHero);
    const lookdown = schoolTelemetry(showcase.lookdowns);
    const snapper = schoolTelemetry(showcase.snappers);
    const grunt = schoolTelemetry(showcase.grunts);
    let maxFearAll = 0;
    for (const s of fish.schools) {
      if (s.f) for (let o = 0; o < s.f.length; o += 29) if (s.f[o + 17] > maxFearAll) maxFearAll = s.f[o + 17];
    }
    return {
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      errors: runtimeErrors.slice(),
      state: {
        time: +simTime.toFixed(4),
        light: currentLight,
        tier: currentTier,
        scale: currentScale,
        view: currentView,
        turtleMode,
        fishCount: fish.stats.fish,
        drawn: fish.stats.drawn,
        awake: fish.stats.awake,
        turtlePos: [+turtleState.pos.x.toFixed(3), +turtleState.pos.y.toFixed(3), +turtleState.pos.z.toFixed(3)],
        turtleSpeed: +turtleState.speed.toFixed(3),
        snook,
        lookdown,
        snapper,
        grunt,
        maxFearAll: +maxFearAll.toFixed(3),
      },
    };
  },
};
