import * as THREE from 'three';
import { std, phys } from '../core/shared.js';
import { clamp, lerp, smoothstep, mulberry32, TAU } from '../core/util.js';
import { beachY } from './terrain.js';

const MAX_EGGS = 160;
const MAX_THROWS = 6;

// Pre-allocated scratch objects for zero per-frame heap allocations.
const _vPos = new THREE.Vector3();
const _vScale = new THREE.Vector3();
const _qTmp = new THREE.Quaternion();
const _eTmp = new THREE.Euler(0, 0, 0, 'YXZ');
const _mTmp = new THREE.Matrix4();
const _cTmp = new THREE.Color();

function makeSandTextures() {
  const size = 256;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const cCtx = colCanvas.getContext('2d');

  const nrmCanvas = document.createElement('canvas');
  nrmCanvas.width = size;
  nrmCanvas.height = size;
  const nCtx = nrmCanvas.getContext('2d');

  const colImg = cCtx.createImageData(size, size);
  const nrmImg = nCtx.createImageData(size, size);
  const cd = colImg.data;
  const nd = nrmImg.data;

  const rng = mulberry32(55109);
  const hMap = new Float32Array(size * size);
  for (let i = 0; i < hMap.length; i++) {
    const g1 = rng();
    const g2 = rng();
    hMap[i] = g1 * 0.65 + g2 * 0.35;
  }

  for (let y = 0; y < size; y++) {
    const ym = (y + size - 1) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x + size - 1) % size;
      const xp = (x + 1) % size;
      const h = hMap[y * size + x];
      // Occasional dark shell fleck or pale quartz grain
      const fleck = h > 0.94 ? 1.12 : h < 0.06 ? 0.74 : 0.88 + h * 0.24;
      const idx = (y * size + x) * 4;
      cd[idx] = clamp(188 * fleck, 0, 255);
      cd[idx + 1] = clamp(166 * fleck, 0, 255);
      cd[idx + 2] = clamp(132 * fleck, 0, 255);
      cd[idx + 3] = 255;

      const dx = (hMap[y * size + xp] - hMap[y * size + xm]) * 1.4;
      const dy = (hMap[yp * size + x] - hMap[ym * size + x]) * 1.4;
      nd[idx] = clamp((0.5 - dx * 0.5) * 255, 0, 255);
      nd[idx + 1] = clamp((0.5 - dy * 0.5) * 255, 0, 255);
      nd[idx + 2] = 240;
      nd[idx + 3] = 255;
    }
  }
  cCtx.putImageData(colImg, 0, 0);
  nCtx.putImageData(nrmImg, 0, 0);

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);

  const normalMap = new THREE.CanvasTexture(nrmCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(3, 3);

  return { map, normalMap };
}

function makeEggTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const rng = mulberry32(88421);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Soft parchment-white leathery eggshell with subtle organic mottling and stray sand specks
      const mottle = Math.sin(x * 0.14) * Math.cos(y * 0.16) * 0.03;
      const grain = (rng() - 0.5) * 0.05;
      const sandSpeck = rng() > 0.965 ? -0.14 : 0.0;
      const k = clamp(0.95 + mottle + grain + sandSpeck, 0.72, 1.0);
      const idx = (y * size + x) * 4;
      d[idx] = clamp(244 * k, 0, 255);
      d[idx + 1] = clamp(238 * k, 0, 255);
      d[idx + 2] = clamp(224 * k, 0, 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildEggGeometry(high) {
  // Unit-radius leathery sea turtle egg with a subtle natural soft-shell dimple on one side
  const geo = new THREE.SphereGeometry(1.0, high ? 14 : 9, high ? 11 : 7);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Subtle leathery dimple near (+0.55, +0.62, +0.55)
    const dx = x - 0.52;
    const dy = y - 0.62;
    const dz = z - 0.52;
    const d2 = dx * dx + dy * dy + dz * dz;
    const dimple = Math.exp(-d2 * 5.2) * 0.14;
    // Slight organic oval softness
    const rad = 1.0 - dimple;
    pos.setXYZ(i, x * rad * 1.02, y * rad * 0.96, z * rad * 1.01);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildChamberGeometry(high) {
  // Real-meter flask-shaped sea turtle egg chamber sized to comfortably hold up to 160 eggs:
  // Mouth radius ~0.24 m, widening into a ~0.33 m belly, depth ~0.58 m.
  // Built with inward-facing normals and vertex-color moisture/AO darkening toward the bottom.
  const radSegs = high ? 32 : 18;
  const profile = [
    [0.255, 0.024],  // upper lip meeting berm inner edge
    [0.235, -0.06],  // narrow neck
    [0.250, -0.17],  // neck-to-belly transition
    [0.305, -0.30],  // widening flask belly
    [0.325, -0.43],  // widest chamber wall
    [0.275, -0.52],  // rounded floor cove
    [0.165, -0.565], // chamber floor outer
    [0.001, -0.580], // chamber floor center
  ];

  const rows = profile.length;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  const rng = mulberry32(31907);

  const rimJitter = new Float32Array(radSegs);
  for (let c = 0; c < radSegs; c++) rimJitter[c] = (rng() - 0.5) * 0.022;

  for (let r = 0; r < rows; r++) {
    const [rad, y] = profile[r];
    const v = r / (rows - 1);
    // Moist dark lower sand + ambient occlusion gradient
    const moist = lerp(0.82, 0.28, smoothstep(0.0, 0.88, v));
    const cr = moist * 0.96;
    const cg = moist * 0.88;
    const cb = moist * 0.78;

    for (let c = 0; c <= radSegs; c++) {
      const ci = c % radSegs;
      const u = c / radSegs;
      const ang = u * TAU;
      const organic = rad > 0.03 ? (rimJitter[ci] + Math.sin(ang * 5.0 + r * 1.4) * 0.008) : 0.0;
      const rr = Math.max(0.001, rad + organic);
      positions.push(Math.cos(ang) * rr, y, Math.sin(ang) * rr);
      uvs.push(u * 3.0, v * 2.5);
      colors.push(cr, cg, cb);
    }
  }

  const stride = radSegs + 1;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < radSegs; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = a + stride;
      const e = d + 1;
      // Inward-facing CCW winding (normals point toward center/up)
      indices.push(a, d, b, b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildBermGeometry(high) {
  // Sculpted damp excavated sand collar / berm around the chamber opening (~0.245 m inner to ~0.78 m outer).
  // Upward-facing CCW winding so it catches sun/moonlight naturally and blends into dry beach sand.
  const radSegs = high ? 36 : 20;
  const rings = [
    [0.245, 0.020, 0.66], // inner lip meeting chamber top (damp dark sand)
    [0.335, 0.072, 0.76], // raised damp crest
    [0.470, 0.052, 0.86], // mid slope
    [0.620, 0.015, 0.95], // outer toe
    [0.780, -0.022, 1.0], // buried skirt edge
  ];

  const rows = rings.length;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  for (let r = 0; r < rows; r++) {
    const [rad, yBase, shade] = rings[r];
    const v = r / (rows - 1);
    for (let c = 0; c <= radSegs; c++) {
      const u = c / radSegs;
      const ang = u * TAU;
      const mound = (1.0 - Math.abs(v - 0.35) * 1.4) * (0.022 * Math.sin(ang * 2.0 + 0.6) + 0.014 * Math.cos(ang * 3.0));
      const rr = rad * (1.0 + 0.045 * Math.sin(ang * 3.0 + r * 0.7));
      const y = yBase + Math.max(0, mound) * (r > 0 && r < rows - 1 ? 1.0 : 0.25);
      positions.push(Math.cos(ang) * rr, y, Math.sin(ang) * rr);
      uvs.push(Math.cos(ang) * rr * 1.8, Math.sin(ang) * rr * 1.8);
      colors.push(shade * 0.98, shade * 0.94, shade * 0.88);
    }
  }

  const stride = radSegs + 1;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < radSegs; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = a + stride;
      const e = d + 1;
      // Upward-facing CCW winding (normals point +Y)
      indices.push(a, b, d, b, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildCoverMoundGeometry(high) {
  // Undulating damp-sand fill cap that rises from chamber floor to bury eggs and form a camouflaged mound
  const geo = new THREE.SphereGeometry(0.32, high ? 24 : 14, high ? 14 : 8, 0, TAU, 0, Math.PI * 0.55);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const bump = 1.0 + 0.05 * Math.sin(x * 18.0 + z * 16.0);
    pos.setXYZ(i, x * bump, y * 0.42 * bump, z * bump);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildClumpGeometry() {
  // Irregular damp sand clump for rear-flipper throws
  const geo = new THREE.DodecahedronGeometry(0.018, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const s = 0.85 + 0.3 * Math.abs(Math.sin(x * 90 + y * 70));
    pos.setXYZ(i, x * s * 1.15, y * s * 0.8, z * s);
  }
  geo.computeVertexNormals();
  return geo;
}

export class NestKit {
  constructor(scene, opts = {}) {
    this.scene = scene || null;
    this.scale = opts.scale ?? 2.1;
    this.eggRadius = opts.eggRadius ?? 0.10;
    this.seed = (opts.seed ?? 5021) | 0;
    this.object = new THREE.Group();
    this.object.name = 'NestKit';
    if (this.scene) this.scene.add(this.object);

    this._loaded = false;
    this._tier = 'high';
    this._disposables = [];

    this._dig = 0;
    this._cover = 0;
    this._count = 0;
    this._lastTime = 0;

    // Egg deterministic packing slots (in real-meter chamber local coords) and drop timestamps
    this._eggTargetX = new Float32Array(MAX_EGGS);
    this._eggTargetY = new Float32Array(MAX_EGGS);
    this._eggTargetZ = new Float32Array(MAX_EGGS);
    this._eggRotX = new Float32Array(MAX_EGGS);
    this._eggRotY = new Float32Array(MAX_EGGS);
    this._eggRotZ = new Float32Array(MAX_EGGS);
    this._eggDropT0 = new Float32Array(MAX_EGGS);
    this._eggActive = new Uint8Array(MAX_EGGS);
    this._eggDropT0.fill(-999);

    // Pre-allocated sand-throw event ring buffer
    this._throws = [];
    for (let i = 0; i < MAX_THROWS; i++) {
      this._throws.push({ active: false, side: 1, strength: 0, t0: -999, seed: i * 97 + 13 });
    }
    this._throwCursor = 0;

    // Per-clump deterministic flight parameters
    this._clumpMeta = [];
    this._clumpCount = 0;

    this._apertureMesh = null;
    this._chamberMesh = null;
    this._bermMesh = null;
    this._coverMesh = null;
    this._eggInst = null;
    this._clumpInst = null;
  }

  _buildEggPacking() {
    // Pack all 160 eggs organically in concentric hexagonal-like layers strictly inside the flask chamber (y in -0.53..-0.07 m)
    const rng = mulberry32(this.seed ^ 0x3b81f);
    const rM = clamp(this.eggRadius / Math.max(0.1, this.scale), 0.018, 0.052);
    const layerDy = Math.min(rM * 1.42, 0.062);
    const baseY = -0.525 + rM;

    let idx = 0;
    let layer = 0;
    while (idx < MAX_EGGS) {
      const y = Math.min(-0.075 - rM * 0.4, baseY + layer * layerDy);
      // Flask radius widest in belly (-0.45..-0.24), narrower at neck (y > -0.18)
      const bellyR = y > -0.18 ? 0.22 : y < -0.48 ? 0.21 : 0.295;
      const maxR = Math.max(rM * 0.5, bellyR - rM * 0.95);

      if (idx < MAX_EGGS) {
        this._eggTargetX[idx] = (rng() - 0.5) * rM * 0.45;
        this._eggTargetY[idx] = y + (rng() - 0.5) * rM * 0.16;
        this._eggTargetZ[idx] = (rng() - 0.5) * rM * 0.45;
        this._eggRotX[idx] = rng() * TAU;
        this._eggRotY[idx] = rng() * TAU;
        this._eggRotZ[idx] = rng() * TAU;
        idx++;
      }

      const ringStep = rM * 1.72;
      for (let rad = ringStep; rad <= maxR + 0.004 && idx < MAX_EGGS; rad += ringStep) {
        const countInRing = Math.max(6, Math.round((TAU * rad) / (rM * 1.78)));
        const angOff = rng() * TAU;
        for (let k = 0; k < countInRing && idx < MAX_EGGS; k++) {
          const ang = angOff + (k / countInRing) * TAU + (rng() - 0.5) * 0.16;
          const rJit = Math.min(maxR, rad * (0.94 + rng() * 0.1));
          this._eggTargetX[idx] = Math.cos(ang) * rJit;
          this._eggTargetY[idx] = y + (rng() - 0.5) * rM * 0.24;
          this._eggTargetZ[idx] = Math.sin(ang) * rJit;
          this._eggRotX[idx] = rng() * TAU;
          this._eggRotY[idx] = rng() * TAU;
          this._eggRotZ[idx] = rng() * TAU;
          idx++;
        }
      }
      layer++;
      if (layer > 16) break;
    }
  }

  async load(tier = 'high') {
    const tId = typeof tier === 'string' ? tier : (tier && tier.id) || 'high';
    this._tier = tId === 'low' ? 'low' : 'high';
    const high = this._tier === 'high';

    this._clearMeshes();
    this._buildEggPacking();

    const rng = mulberry32(this.seed ^ 0x91e4a);
    const sandTex = makeSandTextures();
    const eggTex = makeEggTexture();
    this._disposables.push(sandTex.map, sandTex.normalMap, eggTex);

    // 1. Depth-clear aperture disc (GLSL3): punches a true 3D depth window into any beach terrain below y = 0
    const apertureGeo = new THREE.CircleGeometry(0.248, high ? 32 : 18);
    apertureGeo.rotateX(-Math.PI * 0.5);
    const apertureMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: /* glsl */ `
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        out vec4 outColor;
        void main() {
          gl_FragDepth = 0.99999;
          outColor = vec4(0.0);
        }
      `,
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      depthFunc: THREE.AlwaysDepth,
    });
    this._disposables.push(apertureGeo, apertureMat);
    this._apertureMesh = new THREE.Mesh(apertureGeo, apertureMat);
    this._apertureMesh.position.y = 0.022;
    this._apertureMesh.renderOrder = 1;
    this.object.add(this._apertureMesh);

    // 2. Sculpted flask egg chamber interior walls (damp dark lower sand)
    const chamberGeo = buildChamberGeometry(high);
    const chamberMat = std(
      {
        map: sandTex.map,
        normalMap: sandTex.normalMap,
        normalScale: new THREE.Vector2(1.2, 1.2),
        color: 0x9e8360,
        roughness: 0.72,
        metalness: 0.0,
        vertexColors: true,
      },
      { key: 'nestkit_chamber', caustics: 0.0 }
    );
    this._disposables.push(chamberGeo, chamberMat);
    this._chamberMesh = new THREE.Mesh(chamberGeo, chamberMat);
    this._chamberMesh.receiveShadow = true;
    this._chamberMesh.renderOrder = 2;
    this.object.add(this._chamberMesh);

    // 3. Damp excavated sand berm / collar around the rim
    const bermGeo = buildBermGeometry(high);
    const bermMat = std(
      {
        map: sandTex.map,
        normalMap: sandTex.normalMap,
        normalScale: new THREE.Vector2(1.05, 1.05),
        color: 0xc2ab87,
        roughness: 0.86,
        metalness: 0.0,
        vertexColors: true,
      },
      { key: 'nestkit_berm', caustics: 0.0 }
    );
    this._disposables.push(bermGeo, bermMat);
    this._bermMesh = new THREE.Mesh(bermGeo, bermMat);
    this._bermMesh.castShadow = high;
    this._bermMesh.receiveShadow = true;
    this._bermMesh.renderOrder = 2;
    this.object.add(this._bermMesh);

    // 4. Cover-fill damp sand mound that rises to bury the clutch
    const coverGeo = buildCoverMoundGeometry(high);
    const coverMat = std(
      {
        map: sandTex.map,
        normalMap: sandTex.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        color: 0xb09671,
        roughness: 0.82,
        metalness: 0.0,
      },
      { key: 'nestkit_cover', caustics: 0.0 }
    );
    this._disposables.push(coverGeo, coverMat);
    this._coverMesh = new THREE.Mesh(coverGeo, coverMat);
    this._coverMesh.castShadow = high;
    this._coverMesh.receiveShadow = true;
    this._coverMesh.renderOrder = 3;
    this.object.add(this._coverMesh);

    // 5. Instanced leathery white sea turtle eggs (capacity 160)
    const eggGeo = buildEggGeometry(high);
    const eggMat = high
      ? phys(
          {
            map: eggTex,
            color: 0xf6f1e6,
            roughness: 0.44,
            metalness: 0.0,
            clearcoat: 0.35,
            clearcoatRoughness: 0.38,
          },
          { key: 'nestkit_egg_hi', caustics: 0.0, rim: 0.08 }
        )
      : std(
          {
            map: eggTex,
            color: 0xf4eee2,
            roughness: 0.48,
            metalness: 0.0,
          },
          { key: 'nestkit_egg_lo', caustics: 0.0 }
        );
    this._disposables.push(eggGeo, eggMat);
    this._eggInst = new THREE.InstancedMesh(eggGeo, eggMat, MAX_EGGS);
    this._eggInst.frustumCulled = false;
    this._eggInst.castShadow = high;
    this._eggInst.receiveShadow = true;
    this._eggInst.renderOrder = 2;
    for (let i = 0; i < MAX_EGGS; i++) {
      // Subtle warm parchment variation per egg
      const v = 0.94 + rng() * 0.06;
      _cTmp.setRGB(v, v * 0.985, v * 0.955);
      this._eggInst.setColorAt(i, _cTmp);
    }
    if (this._eggInst.instanceColor) this._eggInst.instanceColor.needsUpdate = true;
    this.object.add(this._eggInst);

    // 6. Instanced thrown damp sand clumps for rear-flipper arcs
    const clumpGeo = buildClumpGeometry();
    const clumpMat = std(
      {
        map: sandTex.map,
        color: 0xa68c67,
        roughness: 0.88,
        metalness: 0.0,
      },
      { key: 'nestkit_clump', caustics: 0.0 }
    );
    this._disposables.push(clumpGeo, clumpMat);
    this._clumpCount = high ? 180 : 72;
    this._clumpInst = new THREE.InstancedMesh(clumpGeo, clumpMat, this._clumpCount);
    this._clumpInst.frustumCulled = false;
    this._clumpInst.castShadow = false;
    this._clumpInst.receiveShadow = true;
    this._clumpInst.renderOrder = 4;

    this._clumpMeta = [];
    const perThrow = Math.floor(this._clumpCount / MAX_THROWS);
    for (let i = 0; i < this._clumpCount; i++) {
      const slot = Math.min(MAX_THROWS - 1, Math.floor(i / perThrow));
      this._clumpMeta.push({
        slot,
        delay: rng() * 0.14,
        speed: 0.95 + rng() * 1.15,
        elev: 0.55 + rng() * 0.55,
        spread: (rng() - 0.5) * 0.72,
        backBias: -0.25 - rng() * 0.45,
        spinX: (rng() - 0.5) * 14.0,
        spinY: (rng() - 0.5) * 14.0,
        size: 0.42 + rng() * 0.95,
      });
      const shade = 0.78 + rng() * 0.28;
      _cTmp.setRGB(shade, shade * 0.96, shade * 0.9);
      this._clumpInst.setColorAt(i, _cTmp);
    }
    if (this._clumpInst.instanceColor) this._clumpInst.instanceColor.needsUpdate = true;
    this.object.add(this._clumpInst);

    // Apply current scale to the root group (everything inside is authored in real meters)
    this.object.scale.setScalar(this.scale);

    this._loaded = true;
    this.update(0, this._lastTime, null);
  }

  place({ pos, yaw = 0, eggRadius } = {}) {
    if (eggRadius !== undefined && Number.isFinite(eggRadius)) {
      this.eggRadius = Math.max(0.01, Number(eggRadius));
      this._buildEggPacking();
    }
    if (pos) {
      const px = pos.x ?? 0;
      const pz = pos.z ?? 0;
      const py = pos.y !== undefined ? pos.y : beachY(px, pz);
      this.object.position.set(px, py, pz);
    }
    this.object.rotation.set(0, Number(yaw) || 0, 0);
    this.object.scale.setScalar(this.scale);
    this.object.visible = true;
  }

  setDig(p) {
    this._dig = clamp(Number(p) || 0, 0, 1);
  }

  layEgg(i) {
    const idx = i | 0;
    if (idx < 0 || idx >= MAX_EGGS) return;
    this._eggActive[idx] = 1;
    this._eggDropT0[idx] = this._lastTime;
    if (idx + 1 > this._count) this._count = idx + 1;
  }

  setCount(n) {
    const target = clamp(Math.floor(Number(n) || 0), 0, MAX_EGGS);
    this._count = target;
    for (let i = 0; i < MAX_EGGS; i++) {
      if (i < target) {
        this._eggActive[i] = 1;
        // Mark as already settled if not recently dropped
        if (this._eggDropT0[i] < -100) this._eggDropT0[i] = -10.0;
      } else {
        this._eggActive[i] = 0;
        this._eggDropT0[i] = -999;
      }
    }
  }

  setCover(p) {
    this._cover = clamp(Number(p) || 0, 0, 1);
  }

  throwSand(side, strength = 0.8) {
    const slot = this._throws[this._throwCursor];
    this._throwCursor = (this._throwCursor + 1) % MAX_THROWS;
    slot.active = true;
    slot.side = side < 0 ? -1 : 1;
    slot.strength = clamp(Number(strength) || 0.8, 0.1, 1.0);
    slot.t0 = this._lastTime;
  }

  clear() {
    this._dig = 0;
    this._cover = 0;
    this._count = 0;
    this._eggActive.fill(0);
    this._eggDropT0.fill(-999);
    for (let i = 0; i < MAX_THROWS; i++) {
      this._throws[i].active = false;
      this._throws[i].t0 = -999;
    }
  }

  update(dt, time, camera) {
    const t = Number(time) || 0;
    this._lastTime = t;
    if (!this._loaded) return;

    const dig = this._dig;
    const cover = this._cover;

    // 1. Dig depth and berm scale
    const holeOpen = smoothstep(0.02, 0.25, dig) * (1.0 - smoothstep(0.75, 0.98, cover));
    this._apertureMesh.visible = holeOpen > 0.005;
    if (this._apertureMesh.visible) {
      const aScale = lerp(0.2, 1.0, smoothstep(0.0, 0.55, dig));
      this._apertureMesh.scale.set(aScale, 1, aScale);
    }

    this._chamberMesh.visible = dig > 0.01 && cover < 0.99;
    if (this._chamberMesh.visible) {
      const radS = lerp(0.45, 1.0, smoothstep(0.0, 0.5, dig));
      const depS = lerp(0.08, 1.0, dig);
      this._chamberMesh.scale.set(radS, depS, radS);
    }

    this._bermMesh.visible = dig > 0.01 || cover > 0.01;
    if (this._bermMesh.visible) {
      const bermH = lerp(0.15, 1.0, dig) * lerp(1.0, 1.25, cover);
      const bermR = lerp(0.7, 1.0, dig) * lerp(1.0, 1.18, cover);
      this._bermMesh.scale.set(bermR, bermH, bermR);
    }

    // 2. Cover-fill sand mound rising from chamber floor up to bury the eggs
    this._coverMesh.visible = cover > 0.005;
    if (this._coverMesh.visible) {
      const cy = lerp(-0.55, 0.012, smoothstep(0.0, 0.88, cover));
      const cRad = lerp(0.88, 1.38, smoothstep(0.55, 1.0, cover));
      const cH = lerp(0.45, 1.05, cover);
      this._coverMesh.position.set(0, cy, 0);
      this._coverMesh.scale.set(cRad, cH, cRad);
    }

    // 3. Update up to 160 leathery eggs (drop, impact dent, settle)
    const eggR = clamp(this.eggRadius / Math.max(0.1, this.scale), 0.014, 0.08);
    const digDepthScale = lerp(0.08, 1.0, Math.max(0.15, dig));
    for (let i = 0; i < MAX_EGGS; i++) {
      if (!this._eggActive[i]) {
        _vPos.set(0, -10, 0);
        _qTmp.identity();
        _vScale.set(0.0001, 0.0001, 0.0001);
        _mTmp.compose(_vPos, _qTmp, _vScale);
        this._eggInst.setMatrixAt(i, _mTmp);
        continue;
      }

      const tx = this._eggTargetX[i];
      const ty = this._eggTargetY[i] * digDepthScale;
      const tz = this._eggTargetZ[i];
      const age = t - this._eggDropT0[i];

      const dropDur = 0.36;
      let px = tx;
      let py = ty;
      let pz = tz;
      let sx = eggR;
      let sy = eggR;
      let sz = eggR;

      if (age >= 0 && age < dropDur) {
        // Falling from rear cloacal point into the chamber
        const u = age / dropDur;
        const grav = u * u;
        px = lerp(tx * 0.25, tx, u);
        pz = lerp(tz * 0.25, tz, u);
        py = lerp(0.06, ty, grav);
        // Subtle aerodynamic stretch on fall
        sy = eggR * (1.0 + 0.08 * u);
        sx = eggR * (1.0 - 0.04 * u);
        sz = eggR * (1.0 - 0.04 * u);
      } else if (age >= dropDur && age < dropDur + 0.28) {
        // Soft leathery impact dent and gentle damped rebound
        const b = (age - dropDur) / 0.28;
        const squash = Math.sin(b * Math.PI) * Math.exp(-b * 2.8) * 0.16;
        sy = eggR * (1.0 - squash);
        sx = eggR * (1.0 + squash * 0.55);
        sz = eggR * (1.0 + squash * 0.55);
        py = ty - eggR * squash * 0.35;
      }

      _vPos.set(px, py, pz);
      _eTmp.set(this._eggRotX[i], this._eggRotY[i], this._eggRotZ[i], 'YXZ');
      _qTmp.setFromEuler(_eTmp);
      _vScale.set(sx, sy, sz);
      _mTmp.compose(_vPos, _qTmp, _vScale);
      this._eggInst.setMatrixAt(i, _mTmp);
    }
    this._eggInst.instanceMatrix.needsUpdate = true;

    // 4. Update ballistic rear-flipper sand spray arcs
    const gravity = 3.8; // real m/s^2 scaled slightly for readable beach spray arc
    for (let i = 0; i < this._clumpCount; i++) {
      const cm = this._clumpMeta[i];
      const th = this._throws[cm.slot];
      const age = th.active ? (t - th.t0 - cm.delay) : -1;
      const flightDur = 0.72 * (0.65 + 0.35 * th.strength);

      if (!th.active || age < 0 || age > flightDur) {
        _vPos.set(0, -10, 0);
        _qTmp.identity();
        _vScale.set(0.0001, 0.0001, 0.0001);
        _mTmp.compose(_vPos, _qTmp, _vScale);
        this._clumpInst.setMatrixAt(i, _mTmp);
        continue;
      }

      const spd = cm.speed * (0.55 + 0.75 * th.strength);
      const vx = th.side * spd * (0.82 + 0.25 * cm.spread);
      const vy = spd * cm.elev * 0.95;
      const vz = spd * (cm.backBias + cm.spread * 0.35);

      const x = th.side * 0.11 + vx * age;
      const y = 0.035 + vy * age - 0.5 * gravity * age * age;
      const z = -0.04 + vz * age;

      const fade = smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(flightDur * 0.65, flightDur, age));
      const s = cm.size * (0.65 + 0.55 * th.strength) * fade;

      _vPos.set(x, Math.max(-0.02, y), z);
      _eTmp.set(cm.spinX * age, cm.spinY * age, 0, 'YXZ');
      _qTmp.setFromEuler(_eTmp);
      _vScale.set(s, s, s);
      _mTmp.compose(_vPos, _qTmp, _vScale);
      this._clumpInst.setMatrixAt(i, _mTmp);
    }
    this._clumpInst.instanceMatrix.needsUpdate = true;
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
    this._apertureMesh = null;
    this._chamberMesh = null;
    this._bermMesh = null;
    this._coverMesh = null;
    this._eggInst = null;
    this._clumpInst = null;
  }

  dispose() {
    this._clearMeshes();
    if (this.scene && this.object.parent === this.scene) {
      this.scene.remove(this.object);
    }
    this._loaded = false;
  }
}

export default NestKit;
