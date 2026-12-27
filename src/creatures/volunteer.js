import * as THREE from 'three';
import { std } from '../core/shared.js';
import { clamp, lerp, smoothstep, wrapAngle, mulberry32, TAU } from '../core/util.js';
import { beachY } from '../world/terrain.js';

// Pre-allocated scratch objects for zero per-frame heap allocations.
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vHeadW = new THREE.Vector3();
const _qTmp = new THREE.Quaternion();
const _eTmp = new THREE.Euler(0, 0, 0, 'YXZ');

const VALID_ACTIONS = new Set([
  'idle',
  'kneel',
  'inspect',
  'write',
  'photo',
  'smile',
  'wave',
  'stake',
]);

// Action durations (seconds) for busy state; looping/held poses mark busy=false after settling
const ACTION_BUSY_DUR = {
  idle: 0,
  kneel: 1.2,
  inspect: 3.5,
  write: 4.0,
  photo: 2.6,
  smile: 2.4,
  wave: 2.8,
  stake: 3.6,
};

function makeFaceTexture() {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Warm sunlit natural coastal skin base
  const skinGrad = ctx.createLinearGradient(0, 0, 0, h);
  skinGrad.addColorStop(0.0, '#f3ccb0');
  skinGrad.addColorStop(0.55, '#efc1a2');
  skinGrad.addColorStop(1.0, '#e3b292');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle sun-kissed cheek & nose bridge warmth (front of head maps around u = 0.5)
  const addBlush = (cx, cy, rx, ry, color) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(225, 150, 130, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
    ctx.restore();
  };
  addBlush(w * 0.41, h * 0.56, 38, 22, 'rgba(224, 132, 118, 0.34)');
  addBlush(w * 0.59, h * 0.56, 38, 22, 'rgba(224, 132, 118, 0.34)');
  addBlush(w * 0.50, h * 0.53, 18, 12, 'rgba(228, 152, 130, 0.22)');

  // Natural blonde-brown eyebrows
  ctx.strokeStyle = '#8f724d';
  ctx.lineWidth = 5.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.382, h * 0.425);
  ctx.quadraticCurveTo(w * 0.43, h * 0.402, w * 0.474, h * 0.422);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(w * 0.526, h * 0.422);
  ctx.quadraticCurveTo(w * 0.57, h * 0.402, w * 0.618, h * 0.425);
  ctx.stroke();

  // Natural eyes (sclera, soft blue-hazel iris, pupil, lash line, and bright corneal catchlight)
  const drawEye = (cx, cy) => {
    ctx.fillStyle = '#f6f3ee';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 19.5, 10.5, 0, 0, TAU);
    ctx.fill();

    const ig = ctx.createRadialGradient(cx, cy, 1.5, cx, cy, 9.6);
    ig.addColorStop(0.0, '#1e2c36');
    ig.addColorStop(0.36, '#5894aa');
    ig.addColorStop(0.80, '#44768c');
    ig.addColorStop(1.0, '#2c4c5c');
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.arc(cx, cy, 9.2, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#101518';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.8, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx + 2.8, cy - 2.6, 2.4, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = '#3b2b22';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(cx - 20, cy + 1);
    ctx.quadraticCurveTo(cx, cy - 13.5, cx + 20, cy + 1);
    ctx.stroke();
  };
  drawEye(w * 0.430, h * 0.478);
  drawEye(w * 0.570, h * 0.478);

  // Subtle nose nostrils
  ctx.fillStyle = 'rgba(135, 88, 70, 0.36)';
  ctx.beginPath();
  ctx.ellipse(w * 0.486, h * 0.588, 3.4, 1.8, -0.2, 0, TAU);
  ctx.ellipse(w * 0.514, h * 0.588, 3.4, 1.8, 0.2, 0, TAU);
  ctx.fill();

  // Natural warm-rose smiling lips
  ctx.fillStyle = '#d48278';
  ctx.beginPath();
  ctx.moveTo(w * 0.440, h * 0.664);
  ctx.quadraticCurveTo(w * 0.484, h * 0.650, w * 0.500, h * 0.658);
  ctx.quadraticCurveTo(w * 0.516, h * 0.650, w * 0.560, h * 0.664);
  ctx.quadraticCurveTo(w * 0.500, h * 0.708, w * 0.440, h * 0.664);
  ctx.fill();

  // Subtle warm smile highlight
  ctx.strokeStyle = 'rgba(255, 245, 238, 0.55)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(w * 0.464, h * 0.672);
  ctx.quadraticCurveTo(w * 0.500, h * 0.684, w * 0.536, h * 0.672);
  ctx.stroke();

  // Subtle warm blonde hairline framing top & back of scalp
  const hairGrad = ctx.createLinearGradient(0, 0, 0, h * 0.34);
  hairGrad.addColorStop(0.0, '#d8b46c');
  hairGrad.addColorStop(0.75, '#cfb06e');
  hairGrad.addColorStop(1.0, 'rgba(207, 176, 110, 0)');
  ctx.fillStyle = hairGrad;
  ctx.fillRect(0, 0, w, h * 0.32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHairTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#d7b56d';
  ctx.fillRect(0, 0, size, size);

  const rng = mulberry32(61423);
  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const tone = rng();
    // Sunlit golden blonde highlights + warm honey-blonde lowlights
    ctx.strokeStyle = tone > 0.65
      ? 'rgba(246, 224, 158, 0.55)'
      : tone > 0.25
        ? 'rgba(204, 166, 92, 0.45)'
        : 'rgba(156, 120, 62, 0.42)';
    ctx.lineWidth = 1.0 + rng() * 2.2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rng() - 0.5) * 14, size * 0.33, x + (rng() - 0.5) * 14, size * 0.66, x + (rng() - 0.5) * 8, size);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeShirtTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Coastal conservation sea-teal cotton jersey
  ctx.fillStyle = '#3d7c82';
  ctx.fillRect(0, 0, size, size);

  // Subtle cotton knit weave texture
  const rng = mulberry32(19847);
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let y = 0; y < size; y += 3) {
    ctx.fillRect(0, y, size, 1);
  }
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(rng() * size, rng() * size, 2, 2);
  }

  // Plain cream sea-turtle silhouette emblem on chest (zero text, logos, or brands)
  const cx = size * 0.50;
  const cy = size * 0.42;
  ctx.fillStyle = 'rgba(236, 232, 218, 0.85)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, 11, 14, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy - 17, 4.5, 0, TAU);
  ctx.fill();
  // Front flippers
  ctx.beginPath();
  ctx.ellipse(cx - 16, cy - 6, 9, 3.5, -0.5, 0, TAU);
  ctx.ellipse(cx + 16, cy - 6, 9, 3.5, 0.5, 0, TAU);
  ctx.fill();
  // Rear flippers
  ctx.beginPath();
  ctx.ellipse(cx - 10, cy + 12, 5.5, 2.5, 0.55, 0, TAU);
  ctx.ellipse(cx + 10, cy + 12, 5.5, 2.5, -0.55, 0, TAU);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFabricTexture(baseHex, seed) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  const rng = mulberry32(seed);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(rng() * size, rng() * size, 2, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildSculptedHeadGeometry(high) {
  // Smooth anatomical female head (~0.21 m tall, +Z forward) with sculpted jaw, cheekbones, nose, and eye sockets
  const segW = high ? 28 : 16;
  const segH = high ? 22 : 12;
  const geo = new THREE.SphereGeometry(0.102, segW, segH);
  // Rotate so UV u=0.5 faces +Z (default Three SphereGeometry has u=0.5 at +X)
  geo.rotateY(-Math.PI * 0.5);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Cranial oval proportions
    x *= 0.84;
    y *= 1.08;
    z *= 0.96;

    // Taper lower jaw & chin gracefully on front half (z > 0, y < 0)
    if (y < 0) {
      const lower = clamp(-y / 0.11, 0, 1);
      const jawTaper = 1.0 - lower * 0.34;
      x *= jawTaper;
      if (z > 0) {
        // Gentle chin prominence
        const chin = Math.exp(-Math.pow((x) / 0.032, 2) - Math.pow((y + 0.088) / 0.024, 2));
        z += chin * 0.014;
      }
    }

    // Subtle nose bridge and tip (+Z front center)
    if (z > 0.04) {
      const nose = Math.exp(-Math.pow(x / 0.015, 2) - Math.pow((y + 0.012) / 0.024, 2));
      z += nose * 0.018;
      // Soft cheek fullness
      const cheekL = Math.exp(-Math.pow((x + 0.044) / 0.026, 2) - Math.pow((y + 0.018) / 0.025, 2));
      const cheekR = Math.exp(-Math.pow((x - 0.044) / 0.026, 2) - Math.pow((y + 0.018) / 0.025, 2));
      z += (cheekL + cheekR) * 0.008;
      // Slight eye socket indentation
      const eyeL = Math.exp(-Math.pow((x + 0.031) / 0.018, 2) - Math.pow((y - 0.012) / 0.014, 2));
      const eyeR = Math.exp(-Math.pow((x - 0.031) / 0.018, 2) - Math.pow((y - 0.012) / 0.014, 2));
      z -= (eyeL + eyeR) * 0.006;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildLimbTube(rTop, rMid, rBot, len, segs) {
  const pts = [
    new THREE.Vector2(0.001, -len - rBot * 0.45),
    new THREE.Vector2(rBot * 0.85, -len - rBot * 0.15),
    new THREE.Vector2(rBot, -len * 0.90),
    new THREE.Vector2(rMid, -len * 0.50),
    new THREE.Vector2(rTop, -len * 0.10),
    new THREE.Vector2(rTop * 0.85, rTop * 0.15),
    new THREE.Vector2(0.001, rTop * 0.45),
  ];
  const geo = new THREE.LatheGeometry(pts, segs);
  geo.computeVertexNormals();
  return geo;
}

function buildTorsoGeometry(high) {
  // Smooth anatomical female t-shirt torso from hips (y=0) to collar (y=0.46)
  const segs = high ? 20 : 12;
  const rings = [
    [0.145, 0.105, 0.00],  // shirt hem at hips
    [0.132, 0.095, 0.10],  // waist
    [0.142, 0.112, 0.22],  // ribcage / bust lower
    [0.156, 0.118, 0.31],  // chest / bust
    [0.168, 0.095, 0.40],  // upper chest / shoulders
    [0.068, 0.062, 0.455], // collar base
  ];
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let r = 0; r < rings.length; r++) {
    const [rx, rz, y] = rings[r];
    const v = r / (rings.length - 1);
    for (let c = 0; c <= segs; c++) {
      const u = c / segs;
      // u = 0.5 maps to +Z front so chest turtle emblem sits squarely on front of shirt
      const ang = (u - 0.5) * TAU;
      const x = Math.sin(ang) * rx;
      // Subtle anatomical bust contour on front (+Z)
      const frontK = Math.max(0, Math.cos(ang));
      const bust = r === 3 ? frontK * frontK * 0.026 : r === 2 ? frontK * frontK * 0.012 : 0;
      const z = Math.cos(ang) * rz + bust;
      positions.push(x, y, z);
      uvs.push(u, 1.0 - v);
    }
  }
  const stride = segs + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let c = 0; c < segs; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = a + stride;
      const e = d + 1;
      indices.push(a, b, d, b, e, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildShortsPelvisGeometry(high) {
  const segs = high ? 18 : 11;
  const pts = [
    new THREE.Vector2(0.145, -0.10),
    new THREE.Vector2(0.162, -0.04),
    new THREE.Vector2(0.156, 0.04),
    new THREE.Vector2(0.138, 0.09),
  ];
  const geo = new THREE.LatheGeometry(pts, segs);
  geo.scale(1.02, 1.0, 0.78);
  geo.computeVertexNormals();
  return geo;
}

function buildCapGeometry(high) {
  // Coastal baseball cap: dome crown + curved front brim (+Z)
  const crown = new THREE.SphereGeometry(0.108, high ? 20 : 12, high ? 12 : 8, 0, TAU, 0, Math.PI * 0.52);
  crown.scale(0.87, 0.92, 0.99);
  crown.translate(0, 0.015, -0.004);
  return crown;
}

function buildCapBrimGeometry(high) {
  const segs = high ? 14 : 8;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let r = 0; r <= 2; r++) {
    const t = r / 2;
    const rad = 0.088 + t * 0.072;
    const y = 0.014 - t * 0.018;
    for (let c = 0; c <= segs; c++) {
      const u = c / segs;
      const ang = (u - 0.5) * Math.PI * 0.76;
      const droop = Math.cos(ang) * 0.008 * t;
      positions.push(Math.sin(ang) * rad * 0.92, y + droop, Math.cos(ang) * rad + 0.012);
      uvs.push(u, t);
    }
  }
  const stride = segs + 1;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < segs; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = a + stride;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildHandGroup(skinMat, side, high, disposables) {
  const g = new THREE.Group();
  const palmGeo = new THREE.BoxGeometry(0.062, 0.078, 0.024);
  palmGeo.translate(0, -0.038, 0);
  const palm = new THREE.Mesh(palmGeo, skinMat);
  palm.castShadow = high;
  g.add(palm);

  const fingerGroup = new THREE.Group();
  fingerGroup.position.set(0, -0.074, 0);
  const fGeo = new THREE.CylinderGeometry(0.0062, 0.0072, 0.064, high ? 7 : 5);
  fGeo.translate(0, -0.032, 0);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(fGeo, skinMat);
    const fx = ((i - 1.5) / 1.5) * 0.023;
    const lenK = i === 1 || i === 2 ? 1.05 : i === 0 ? 0.92 : 0.80;
    f.position.set(fx, 0, 0);
    f.scale.set(1, lenK, 1);
    f.castShadow = high;
    fingerGroup.add(f);
  }
  g.add(fingerGroup);

  const thumbGeo = new THREE.CylinderGeometry(0.007, 0.0085, 0.052, high ? 7 : 5);
  thumbGeo.translate(0, -0.026, 0);
  const thumb = new THREE.Mesh(thumbGeo, skinMat);
  thumb.position.set(-side * 0.032, -0.035, 0.012);
  thumb.rotation.set(0.35, 0, -side * 0.55);
  g.add(thumb);

  disposables.push(palmGeo, fGeo, thumbGeo);
  return { group: g, fingers: fingerGroup };
}

export class Volunteer {
  constructor(scene, opts = {}) {
    this.scene = scene || null;
    this.scale = opts.scale ?? 2.1;
    this.seed = (opts.seed ?? 6042) | 0;
    this.object = new THREE.Group();
    this.object.name = 'Volunteer';
    if (this.scene) this.scene.add(this.object);

    this.state = {
      pos: new THREE.Vector3(),
      dir: new THREE.Vector3(0, 0, 1),
      action: 'idle',
      busy: false,
    };

    this._loaded = false;
    this._tier = 'high';
    this._disposables = [];
    this._root = null; // scaled inner character root (in real meters)

    // Pose command state (closed-form evaluated from time)
    this._pos = new THREE.Vector3(0, 0, 0);
    this._yaw = 0;
    this._walkActive = false;
    this._walkFrom = new THREE.Vector3();
    this._walkTo = new THREE.Vector3();
    this._walkT0 = 0;
    this._walkDur = 0;
    this._walkYaw = 0;

    this._action = 'idle';
    this._actionT0 = 0;
    this._lookTarget = null;
    this._lookPos = new THREE.Vector3();

    // Articulated rig joints
    this._rig = {};
    this._props = {};
  }

  async load(tier = 'high') {
    const tId = typeof tier === 'string' ? tier : (tier && tier.id) || 'high';
    this._tier = tId === 'low' ? 'low' : 'high';
    const high = this._tier === 'high';

    this._clearMeshes();

    const faceTex = makeFaceTexture();
    const hairTex = makeHairTexture();
    const shirtTex = makeShirtTexture();
    const shortsTex = makeFabricTexture('#b8a586', 23911);
    const capTex = makeFabricTexture('#2c4d5e', 77213);
    this._disposables.push(faceTex, hairTex, shirtTex, shortsTex, capTex);

    const skinMat = std({ color: 0xefc1a2, roughness: 0.58, metalness: 0.0 }, { key: 'vol_skin', caustics: 0.0, rim: 0.08 });
    const faceMat = std({ map: faceTex, roughness: 0.54, metalness: 0.0 }, { key: 'vol_face', caustics: 0.0, rim: 0.08 });
    const hairMat = std({ map: hairTex, color: 0xf4dca0, roughness: 0.46, metalness: 0.05 }, { key: 'vol_hair', caustics: 0.0, rim: 0.14 });
    const shirtMat = std({ map: shirtTex, roughness: 0.85, metalness: 0.0 }, { key: 'vol_shirt', caustics: 0.0 });
    const shortsMat = std({ map: shortsTex, roughness: 0.88, metalness: 0.0 }, { key: 'vol_shorts', caustics: 0.0 });
    const capMat = std({ map: capTex, roughness: 0.84, metalness: 0.0, side: THREE.DoubleSide }, { key: 'vol_cap', caustics: 0.0 });
    const sandalMat = std({ color: 0x3b3530, roughness: 0.82, metalness: 0.0 }, { key: 'vol_sandal', caustics: 0.0 });
    const woodMat = std({ color: 0x9c7248, roughness: 0.8, metalness: 0.0 }, { key: 'vol_wood', caustics: 0.0 });
    const paperMat = std({ color: 0xf0ece0, roughness: 0.9, metalness: 0.0 }, { key: 'vol_paper', caustics: 0.0 });
    const camMat = std({ color: 0x262a2e, roughness: 0.42, metalness: 0.35 }, { key: 'vol_cam', caustics: 0.0 });
    this._disposables.push(skinMat, faceMat, hairMat, shirtMat, shortsMat, capMat, sandalMat, woodMat, paperMat, camMat);

    const segs = high ? 14 : 8;
    this._root = new THREE.Group();
    this._root.scale.setScalar(this.scale);
    this.object.add(this._root);

    // Hips & Pelvis (~0.94 m above ground)
    const hips = new THREE.Group();
    hips.position.set(0, 0.94, 0);
    this._root.add(hips);

    const pelvisGeo = buildShortsPelvisGeometry(high);
    const pelvisMesh = new THREE.Mesh(pelvisGeo, shortsMat);
    pelvisMesh.castShadow = high;
    pelvisMesh.receiveShadow = true;
    hips.add(pelvisMesh);

    // Spine & Chest
    const spine = new THREE.Group();
    spine.position.set(0, 0.06, 0);
    hips.add(spine);

    const torsoGeo = buildTorsoGeometry(high);
    const torsoMesh = new THREE.Mesh(torsoGeo, shirtMat);
    torsoMesh.castShadow = high;
    torsoMesh.receiveShadow = true;
    spine.add(torsoMesh);

    // Neck & Head
    const neck = new THREE.Group();
    neck.position.set(0, 0.45, 0.005);
    spine.add(neck);

    const neckGeo = new THREE.CylinderGeometry(0.044, 0.052, 0.105, segs);
    neckGeo.translate(0, 0.045, 0);
    const neckMesh = new THREE.Mesh(neckGeo, skinMat);
    neckMesh.castShadow = high;
    neck.add(neckMesh);

    const head = new THREE.Group();
    head.position.set(0, 0.145, 0.008);
    neck.add(head);

    const headGeo = buildSculptedHeadGeometry(high);
    const headMesh = new THREE.Mesh(headGeo, faceMat);
    headMesh.castShadow = high;
    headMesh.receiveShadow = true;
    head.add(headMesh);

    // Blonde hair crown + tucked temple hair curving naturally behind ears + articulated ponytail
    const hairBackGeo = new THREE.SphereGeometry(0.107, high ? 18 : 10, high ? 12 : 8, 0, TAU, 0, Math.PI * 0.68);
    hairBackGeo.scale(0.90, 1.02, 1.0);
    const hairBack = new THREE.Mesh(hairBackGeo, hairMat);
    hairBack.position.set(0, 0.008, -0.014);
    hairBack.rotation.x = -0.32;
    head.add(hairBack);

    const wispGeo = buildLimbTube(0.015, 0.013, 0.005, 0.11, high ? 8 : 5);
    const wispL = new THREE.Mesh(wispGeo, hairMat);
    wispL.position.set(-0.082, 0.018, 0.006);
    wispL.rotation.set(0.28, 0, -0.08);
    const wispR = new THREE.Mesh(wispGeo, hairMat);
    wispR.position.set(0.082, 0.018, 0.006);
    wispR.rotation.set(0.28, 0, 0.08);
    head.add(wispL, wispR);

    // Articulated blonde ponytail (2 segments for natural sway)
    const ponyRoot = new THREE.Group();
    ponyRoot.position.set(0, 0.012, -0.105);
    head.add(ponyRoot);
    const ponyGeo1 = buildLimbTube(0.026, 0.038, 0.030, 0.17, high ? 10 : 6);
    const ponyMesh1 = new THREE.Mesh(ponyGeo1, hairMat);
    ponyMesh1.castShadow = high;
    ponyRoot.add(ponyMesh1);

    const ponyTip = new THREE.Group();
    ponyTip.position.set(0, -0.16, 0);
    ponyRoot.add(ponyTip);
    const ponyGeo2 = buildLimbTube(0.028, 0.024, 0.007, 0.16, high ? 10 : 6);
    const ponyMesh2 = new THREE.Mesh(ponyGeo2, hairMat);
    ponyMesh2.castShadow = high;
    ponyTip.add(ponyMesh2);

    // Coastal volunteer baseball cap (tilted slightly back so sunlight illuminates her eyes and smile)
    const capGroup = new THREE.Group();
    capGroup.position.set(0, 0.014, -0.004);
    capGroup.rotation.x = -0.16;
    head.add(capGroup);
    const capCrownGeo = buildCapGeometry(high);
    const capBrimGeo = buildCapBrimGeometry(high);
    const capCrown = new THREE.Mesh(capCrownGeo, capMat);
    const capBrim = new THREE.Mesh(capBrimGeo, capMat);
    capCrown.castShadow = high;
    capBrim.castShadow = high;
    capGroup.add(capCrown, capBrim);

    // Arms (Left = -X, Right = +X) with rounded deltoid shoulder caps
    const sleeveCapGeo = new THREE.SphereGeometry(0.056, segs, high ? 10 : 6);
    sleeveCapGeo.scale(0.95, 0.92, 0.95);
    const sleeveGeo = new THREE.CylinderGeometry(0.054, 0.047, 0.115, segs);
    sleeveGeo.translate(0, -0.058, 0);
    const upperArmGeo = buildLimbTube(0.042, 0.037, 0.032, 0.27, segs);
    const forearmGeo = buildLimbTube(0.032, 0.028, 0.022, 0.25, segs);

    const buildArm = (side) => {
      const sh = new THREE.Group();
      sh.position.set(side * 0.172, 0.388, 0);
      spine.add(sh);
      const sCap = new THREE.Mesh(sleeveCapGeo, shirtMat);
      sCap.castShadow = high;
      sh.add(sCap);
      const sleeve = new THREE.Mesh(sleeveGeo, shirtMat);
      sleeve.castShadow = high;
      sh.add(sleeve);
      const uArm = new THREE.Mesh(upperArmGeo, skinMat);
      uArm.castShadow = high;
      sh.add(uArm);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.27, 0);
      sh.add(elbow);
      const fArm = new THREE.Mesh(forearmGeo, skinMat);
      fArm.castShadow = high;
      elbow.add(fArm);

      const hand = buildHandGroup(skinMat, side, high, this._disposables);
      hand.group.position.set(0, -0.25, 0);
      elbow.add(hand.group);

      return { sh, elbow, hand: hand.group, fingers: hand.fingers };
    };
    const armL = buildArm(-1);
    const armR = buildArm(1);

    // Legs (shorts cuff + smooth thighs, shins, and feet with coastal sandals)
    const shortsLegGeo = new THREE.CylinderGeometry(0.088, 0.080, 0.16, segs);
    shortsLegGeo.translate(0, -0.08, 0);
    const thighGeo = buildLimbTube(0.072, 0.062, 0.048, 0.43, segs);
    const shinGeo = buildLimbTube(0.047, 0.046, 0.031, 0.43, segs);
    const footGeo = new THREE.BoxGeometry(0.078, 0.038, 0.21);
    footGeo.translate(0, -0.022, 0.055);
    const soleGeo = new THREE.BoxGeometry(0.084, 0.016, 0.225);
    soleGeo.translate(0, -0.045, 0.055);

    const buildLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.095, -0.04, 0);
      hips.add(hip);
      const sLeg = new THREE.Mesh(shortsLegGeo, shortsMat);
      sLeg.castShadow = high;
      hip.add(sLeg);
      const thigh = new THREE.Mesh(thighGeo, skinMat);
      thigh.castShadow = high;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.43, 0);
      hip.add(knee);
      const shin = new THREE.Mesh(shinGeo, skinMat);
      shin.castShadow = high;
      knee.add(shin);

      const ankle = new THREE.Group();
      ankle.position.set(0, -0.42, 0);
      knee.add(ankle);
      const foot = new THREE.Mesh(footGeo, skinMat);
      const sole = new THREE.Mesh(soleGeo, sandalMat);
      foot.castShadow = high;
      ankle.add(foot, sole);

      return { hip, knee, ankle };
    };
    const legL = buildLeg(-1);
    const legR = buildLeg(1);

    // Pre-built field props (zero allocations during play)
    // 1. Wooden clipboard + paper sheet (in left hand for 'write' / 'inspect')
    const clipboard = new THREE.Group();
    const boardGeo = new THREE.BoxGeometry(0.22, 0.29, 0.012);
    const paperGeo = new THREE.BoxGeometry(0.19, 0.25, 0.004);
    const boardMesh = new THREE.Mesh(boardGeo, woodMat);
    const paperMesh = new THREE.Mesh(paperGeo, paperMat);
    paperMesh.position.z = 0.008;
    clipboard.add(boardMesh, paperMesh);
    clipboard.position.set(0.02, -0.08, 0.05);
    clipboard.rotation.set(-0.75, 0.15, 0.1);
    clipboard.visible = false;
    armL.hand.add(clipboard);

    // 2. Pen (in right hand for 'write')
    const penGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.13, 6);
    const pen = new THREE.Mesh(penGeo, camMat);
    pen.position.set(-0.01, -0.07, 0.03);
    pen.rotation.set(0.9, 0, 0.35);
    pen.visible = false;
    armR.hand.add(pen);

    // 3. Compact field camera (in right hand for 'photo')
    const cameraProp = new THREE.Group();
    const camBodyGeo = new THREE.BoxGeometry(0.11, 0.072, 0.052);
    const camLensGeo = new THREE.CylinderGeometry(0.024, 0.026, 0.048, 10);
    camLensGeo.rotateX(Math.PI * 0.5);
    const camBody = new THREE.Mesh(camBodyGeo, camMat);
    const camLens = new THREE.Mesh(camLensGeo, camMat);
    camLens.position.z = 0.04;
    cameraProp.add(camBody, camLens);
    cameraProp.position.set(-0.05, -0.06, 0.06);
    cameraProp.visible = false;
    armR.hand.add(cameraProp);

    // 4. Wooden nest stake (in left hand) + rubber mallet (in right hand) for 'stake'
    const stakeGeo = new THREE.BoxGeometry(0.032, 0.56, 0.018);
    const stake = new THREE.Mesh(stakeGeo, woodMat);
    stake.position.set(0, -0.14, 0.03);
    stake.visible = false;
    armL.hand.add(stake);

    const mallet = new THREE.Group();
    const mHandleGeo = new THREE.CylinderGeometry(0.012, 0.014, 0.28, 7);
    const mHeadGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.095, 10);
    mHeadGeo.rotateZ(Math.PI * 0.5);
    const mHandle = new THREE.Mesh(mHandleGeo, woodMat);
    const mHead = new THREE.Mesh(mHeadGeo, camMat);
    mHead.position.y = 0.14;
    mallet.add(mHandle, mHead);
    mallet.position.set(0, -0.07, 0.04);
    mallet.rotation.set(1.2, 0, 0);
    mallet.visible = false;
    armR.hand.add(mallet);

    this._disposables.push(
      pelvisGeo, torsoGeo, neckGeo, headGeo, hairBackGeo, wispGeo, ponyGeo1, ponyGeo2,
      capCrownGeo, capBrimGeo, sleeveCapGeo, sleeveGeo, upperArmGeo, forearmGeo, shortsLegGeo,
      thighGeo, shinGeo, footGeo, soleGeo, boardGeo, paperGeo, penGeo, camBodyGeo,
      camLensGeo, stakeGeo, mHandleGeo, mHeadGeo
    );

    this._rig = { hips, spine, neck, head, ponyRoot, ponyTip, armL, armR, legL, legR };
    this._props = { clipboard, pen, cameraProp, stake, mallet };

    this._loaded = true;
    this.update(0, 0, null);
  }

  place(pos, yaw = 0) {
    this._walkActive = false;
    if (pos) {
      const px = pos.x ?? 0;
      const pz = pos.z ?? 0;
      const py = pos.y !== undefined ? pos.y : beachY(px, pz);
      this._pos.set(px, py, pz);
    }
    this._yaw = Number(yaw) || 0;
    this.state.pos.copy(this._pos);
    this.state.dir.set(Math.sin(this._yaw), 0, Math.cos(this._yaw));
    this.state.action = this._action;
    this.state.busy = false;
  }

  walkTo(pos, t0 = 0) {
    if (!pos) return;
    this._walkFrom.copy(this.state.pos);
    const tx = pos.x ?? 0;
    const tz = pos.z ?? 0;
    const ty = pos.y !== undefined ? pos.y : beachY(tx, tz);
    this._walkTo.set(tx, ty, tz);

    const dx = tx - this._walkFrom.x;
    const dz = tz - this._walkFrom.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.02 * this.scale) {
      this._walkActive = false;
      this._action = 'idle';
      this._actionT0 = Number(t0) || 0;
      return;
    }
    const speed = 1.35 * this.scale; // ~1.35 m/s natural beach walk
    this._walkT0 = Number(t0) || 0;
    this._walkDur = dist / speed;
    this._walkYaw = Math.atan2(dx, dz);
    this._walkActive = true;
    this._action = 'idle';
    this._actionT0 = this._walkT0 + this._walkDur;
  }

  play(name, t0 = 0) {
    const clean = VALID_ACTIONS.has(name) ? name : 'idle';
    this._walkActive = false;
    this._action = clean;
    this._actionT0 = Number(t0) || 0;
  }

  lookAt(pos) {
    if (!pos) {
      this._lookTarget = null;
      return;
    }
    this._lookPos.set(pos.x ?? 0, pos.y ?? 0, pos.z ?? 0);
    this._lookTarget = this._lookPos;
  }

  update(dt, time, camera) {
    if (!this._loaded) return;
    const t = Number(time) || 0;

    // 1. Evaluate closed-form locomotion and active action
    let curAction = this._action;
    let actAge = Math.max(0, t - this._actionT0);
    let busy = false;

    if (this._walkActive) {
      const wt = t - this._walkT0;
      if (wt <= 0) {
        this._pos.copy(this._walkFrom);
        curAction = 'walk';
        busy = true;
      } else if (wt < this._walkDur) {
        const u = wt / this._walkDur;
        const px = lerp(this._walkFrom.x, this._walkTo.x, u);
        const pz = lerp(this._walkFrom.z, this._walkTo.z, u);
        const py = lerp(this._walkFrom.y, this._walkTo.y, u);
        this._pos.set(px, py, pz);
        this._yaw = this._walkYaw;
        curAction = 'walk';
        actAge = wt;
        busy = true;
      } else {
        this._pos.copy(this._walkTo);
        this._yaw = this._walkYaw;
        curAction = 'idle';
        actAge = Math.max(0, wt - this._walkDur);
        busy = false;
      }
    } else {
      const dur = ACTION_BUSY_DUR[curAction] || 0;
      busy = dur > 0 && actAge < dur;
    }

    this.object.position.copy(this._pos);
    this.object.rotation.set(0, this._yaw, 0);

    this.state.pos.copy(this._pos);
    this.state.dir.set(Math.sin(this._yaw), 0, Math.cos(this._yaw));
    this.state.action = curAction;
    this.state.busy = busy;

    // 2. Reset rig joints to clean neutral standing pose
    const r = this._rig;
    const breath = Math.sin(t * 2.1 + 0.5) * 0.015;
    r.hips.position.set(0, 0.94, 0);
    r.hips.rotation.set(0, 0, 0);
    r.spine.rotation.set(0.02 + breath, 0, 0);
    r.neck.rotation.set(0, 0, 0);
    r.head.rotation.set(0, 0, 0);

    r.armL.sh.rotation.set(0.05, 0, -0.10);
    r.armL.elbow.rotation.set(-0.22, 0, 0);
    r.armL.hand.rotation.set(0, 0, 0);
    r.armL.fingers.rotation.set(0.28, 0, 0);

    r.armR.sh.rotation.set(0.05, 0, 0.10);
    r.armR.elbow.rotation.set(-0.22, 0, 0);
    r.armR.hand.rotation.set(0, 0, 0);
    r.armR.fingers.rotation.set(0.28, 0, 0);

    r.legL.hip.rotation.set(0, 0, 0.02);
    r.legL.knee.rotation.set(0.04, 0, 0);
    r.legL.ankle.rotation.set(0, 0, 0);

    r.legR.hip.rotation.set(0, 0, -0.02);
    r.legR.knee.rotation.set(0.04, 0, 0);
    r.legR.ankle.rotation.set(0, 0, 0);

    // Toggle props off by default
    this._props.clipboard.visible = false;
    this._props.pen.visible = false;
    this._props.cameraProp.visible = false;
    this._props.stake.visible = false;
    this._props.mallet.visible = false;

    // Helper for kneeling lower-body pose (right knee on sand, left foot planted forward)
    const applyKneel = (k) => {
      r.hips.position.y = lerp(0.94, 0.50, k);
      r.hips.position.z = lerp(0, -0.05, k);
      r.legL.hip.rotation.x = lerp(0, -1.48, k);
      r.legL.knee.rotation.x = lerp(0.04, 1.52, k);
      r.legL.ankle.rotation.x = lerp(0, -0.06, k);
      r.legR.hip.rotation.x = lerp(0, 0.14, k);
      r.legR.knee.rotation.x = lerp(0.04, 1.62, k);
      r.legR.ankle.rotation.x = lerp(0, 0.72, k);
    };

    // 3. Apply action-specific choreography
    if (curAction === 'walk') {
      const cyc = actAge * 6.4;
      const s = Math.sin(cyc);
      const c = Math.cos(cyc);
      r.hips.position.y = 0.93 + Math.abs(c) * 0.032;
      r.hips.rotation.y = s * 0.11;
      r.hips.rotation.z = c * 0.03;
      r.spine.rotation.y = -s * 0.12;
      r.spine.rotation.x = 0.06;

      r.legL.hip.rotation.x = s * 0.52;
      r.legL.knee.rotation.x = Math.max(0.04, -c * 0.65 + 0.15);
      r.legR.hip.rotation.x = -s * 0.52;
      r.legR.knee.rotation.x = Math.max(0.04, c * 0.65 + 0.15);

      r.armL.sh.rotation.x = -s * 0.42;
      r.armL.elbow.rotation.x = -0.25 - Math.max(0, s) * 0.35;
      r.armR.sh.rotation.x = s * 0.42;
      r.armR.elbow.rotation.x = -0.25 - Math.max(0, -s) * 0.35;
    } else if (curAction === 'idle') {
      const sway = Math.sin(t * 0.85) * 0.035;
      r.hips.rotation.z = sway;
      r.spine.rotation.z = -sway * 0.8;
      r.head.rotation.y = Math.sin(t * 0.55) * 0.14;
      r.head.rotation.x = Math.sin(t * 0.42 + 1.0) * 0.04;
    } else if (curAction === 'kneel') {
      const k = smoothstep(0.0, 0.65, actAge);
      applyKneel(k);
      r.spine.rotation.x = lerp(0.02, 0.24, k) + breath;
      r.armL.sh.rotation.set(lerp(0.06, -0.45, k), 0, 0.12);
      r.armL.elbow.rotation.x = lerp(-0.22, -0.52, k);
      r.armR.sh.rotation.set(lerp(0.06, -0.35, k), 0, -0.12);
      r.armR.elbow.rotation.x = lerp(-0.22, -0.45, k);
    } else if (curAction === 'inspect') {
      const k = smoothstep(0.0, 0.5, actAge);
      applyKneel(k);
      r.spine.rotation.x = lerp(0.02, 0.48, k) + breath;
      r.head.rotation.x = 0.28 + Math.sin(t * 1.6) * 0.06;
      r.head.rotation.y = Math.sin(t * 1.1) * 0.22;
      r.armL.sh.rotation.set(-0.55, 0.1, 0.14);
      r.armL.elbow.rotation.x = -0.65;
      // Right hand hovering over sand/nest inspecting
      r.armR.sh.rotation.set(-0.88 + Math.sin(t * 2.2) * 0.08, -0.18, -0.08);
      r.armR.elbow.rotation.x = -0.58 + Math.cos(t * 2.2) * 0.12;
      this._props.clipboard.visible = true;
    } else if (curAction === 'write') {
      const scribble = Math.sin(t * 7.5);
      r.spine.rotation.x = 0.12 + breath;
      r.head.rotation.x = 0.34 + Math.sin(t * 0.9) * 0.06;
      r.head.rotation.y = -0.08;
      // Left arm holds clipboard in front of chest
      r.armL.sh.rotation.set(-0.58, 0.28, 0.08);
      r.armL.elbow.rotation.x = -1.28;
      r.armL.fingers.rotation.x = 0.85;
      // Right arm writes with pen on clipboard
      r.armR.sh.rotation.set(-0.62, -0.36, -0.06);
      r.armR.elbow.rotation.x = -1.32 + scribble * 0.06;
      r.armR.hand.rotation.z = scribble * 0.14;
      r.armR.fingers.rotation.x = 0.95;
      this._props.clipboard.visible = true;
      this._props.pen.visible = true;
    } else if (curAction === 'photo') {
      const steady = Math.sin(t * 1.3) * 0.025;
      r.spine.rotation.x = 0.14 + steady;
      r.head.rotation.x = 0.08;
      // Both hands hold compact camera up to eye level
      r.armR.sh.rotation.set(-1.38, -0.28, -0.12);
      r.armR.elbow.rotation.x = -1.48;
      r.armR.fingers.rotation.x = 0.85;
      r.armL.sh.rotation.set(-1.36, 0.32, 0.14);
      r.armL.elbow.rotation.x = -1.52;
      r.armL.fingers.rotation.x = 0.85;
      this._props.cameraProp.visible = true;
    } else if (curAction === 'smile') {
      r.hips.rotation.z = 0.04;
      r.spine.rotation.z = -0.03;
      r.spine.rotation.x = -0.02 + breath;
      r.head.rotation.z = 0.08;
      r.head.rotation.y = Math.sin(t * 0.9) * 0.08;
      r.armL.sh.rotation.set(0.06, 0.10, -0.14);
      r.armL.elbow.rotation.x = -0.28;
      r.armR.sh.rotation.set(0.06, -0.10, 0.14);
      r.armR.elbow.rotation.x = -0.28;
    } else if (curAction === 'wave') {
      const wave = Math.sin(t * 6.5);
      r.hips.rotation.z = -0.04;
      r.spine.rotation.z = 0.04;
      r.head.rotation.z = -0.07;
      // Open friendly raised right-arm wave (+Z swings right arm outward and up)
      r.armR.sh.rotation.set(-0.18, 0, 2.38 + wave * 0.16);
      r.armR.elbow.rotation.set(-0.22, 0, 0.22 + wave * 0.26);
      r.armR.hand.rotation.z = wave * 0.22;
      r.armR.fingers.rotation.x = 0.06;
    } else if (curAction === 'stake') {
      const k = smoothstep(0.0, 0.45, actAge);
      applyKneel(k);
      r.spine.rotation.x = 0.32;
      r.head.rotation.x = 0.34;
      // Left hand holds wooden stake upright
      r.armL.sh.rotation.set(-0.78, 0.22, 0.08);
      r.armL.elbow.rotation.x = -0.72;
      r.armL.fingers.rotation.x = 1.05;
      // Right hand taps stake rhythmically with mallet
      const tapPhase = (actAge * 2.2) % 1.0;
      const swing = Math.sin(tapPhase * TAU);
      r.armR.sh.rotation.set(-0.92 - swing * 0.42, -0.22, -0.06);
      r.armR.elbow.rotation.x = -0.98 + swing * 0.35;
      r.armR.fingers.rotation.x = 1.05;
      this._props.stake.visible = true;
      this._props.mallet.visible = true;
    }

    // 4. Anatomically clamped lookAt tracking
    if (this._lookTarget) {
      _vHeadW.set(this._pos.x, this._pos.y + 1.55 * this.scale, this._pos.z);
      _vA.subVectors(this._lookTarget, _vHeadW);
      const distXZ = Math.hypot(_vA.x, _vA.z);
      if (distXZ > 0.05) {
        const targetYaw = Math.atan2(_vA.x, _vA.z);
        const relYaw = clamp(wrapAngle(targetYaw - this._yaw), -0.92, 0.92);
        const relPitch = clamp(-Math.atan2(_vA.y, distXZ), -0.45, 0.48);
        r.neck.rotation.y += relYaw * 0.35;
        r.head.rotation.y += relYaw * 0.65;
        r.neck.rotation.x += relPitch * 0.35;
        r.head.rotation.x += relPitch * 0.65;
      }
    }

    // 5. Secondary motion: sunlit blonde ponytail breeze & stride sway
    const walkK = curAction === 'walk' ? 1.0 : 0.25;
    r.ponyRoot.rotation.x = 0.24 + Math.sin(t * 2.4) * 0.06 * walkK;
    r.ponyRoot.rotation.z = Math.sin(t * 3.1 + 0.7) * (0.08 + 0.14 * walkK);
    r.ponyTip.rotation.x = 0.12 + Math.cos(t * 2.4) * 0.08 * walkK;
    r.ponyTip.rotation.z = Math.cos(t * 3.1 + 0.3) * (0.06 + 0.14 * walkK);
  }

  _clearMeshes() {
    while (this.object.children.length > 0) {
      this.object.remove(this.object.children[0]);
    }
    for (let i = 0; i < this._disposables.length; i++) {
      const d = this._disposables[i];
      if (d && typeof d.dispose === 'function') d.dispose();
    }
    this._disposables.length = 0;
    this._root = null;
    this._rig = {};
    this._props = {};
  }

  dispose() {
    this._clearMeshes();
    if (this.scene && this.object.parent === this.scene) {
      this.scene.remove(this.object);
    }
    this._loaded = false;
  }
}

export default Volunteer;
