import * as THREE from 'three';
import { std } from '../core/shared.js';
import { clamp, lerp, smoothstep, mulberry32, TAU } from '../core/util.js';
import { drawnSurface } from './water.js';

// Module-level scratch objects to guarantee zero per-frame heap allocations.
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vUp = new THREE.Vector3();
const _vSide = new THREE.Vector3();
const _vBin = new THREE.Vector3();
const _vPos = new THREE.Vector3();
const _vScale = new THREE.Vector3();
const _qTmp = new THREE.Quaternion();
const _qWorld = new THREE.Quaternion();
const _eTmp = new THREE.Euler(0, 0, 0, 'YXZ');
const _mTmp = new THREE.Matrix4();
const _cTmp = new THREE.Color();

function makeRopeTextures() {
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

  const rng = mulberry32(41091);
  // Pre-bake deterministic fiber grain
  const grain = new Float32Array(size * size);
  for (let i = 0; i < grain.length; i++) grain[i] = (rng() - 0.5) * 2.0;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // 3-strand diagonal braided polypropylene twist
      const phase = (u * 3.0 + v * 6.0) * TAU;
      const strand = Math.sin(phase);
      const ridge = 0.5 + 0.5 * strand;
      const micro = Math.sin((u * 18.0 - v * 9.0) * TAU) * 0.14;
      const g = grain[y * size + x] * 0.08;
      // Salt-bleached olive-teal / weathered hemp palette
      const salt = smoothstep(0.55, 0.95, 0.5 + 0.5 * Math.sin(v * TAU * 2.0 + Math.sin(u * TAU * 3.0)));
      const shade = clamp(0.48 + 0.36 * ridge + micro + g, 0.15, 1.0);

      const r = clamp((76 + salt * 48) * shade, 0, 255);
      const gr = clamp((92 + salt * 44) * shade, 0, 255);
      const b = clamp((78 + salt * 38) * shade, 0, 255);

      const idx = (y * size + x) * 4;
      cd[idx] = r;
      cd[idx + 1] = gr;
      cd[idx + 2] = b;
      cd[idx + 3] = 255;

      // Tangent-space normal from twist derivative
      const dStr = Math.cos(phase) * 0.65;
      const nx = clamp(0.5 + dStr * 0.42 + g * 0.12, 0, 1);
      const ny = clamp(0.5 + dStr * 0.28 + g * 0.12, 0, 1);
      const nz = 0.92;
      nd[idx] = nx * 255;
      nd[idx + 1] = ny * 255;
      nd[idx + 2] = nz * 255;
      nd[idx + 3] = 255;
    }
  }
  cCtx.putImageData(colImg, 0, 0);
  nCtx.putImageData(nrmImg, 0, 0);

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const normalMap = new THREE.CanvasTexture(nrmCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;

  return { map, normalMap };
}

function makeFloatTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const rng = mulberry32(92813);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Algae & grime collar near top/bottom ends of cylindrical float
    const endGrime = smoothstep(0.32, 0.04, Math.min(v, 1.0 - v));
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const pit = (rng() - 0.5) * 0.16;
      const band = Math.sin(v * TAU * 4.0 + Math.sin(u * TAU * 2.0) * 0.4) * 0.05;
      const saltCrust = smoothstep(0.62, 0.92, 0.5 + 0.5 * Math.sin(u * TAU * 5.0 + v * TAU * 3.0) + pit * 1.4);
      const base = clamp(0.84 + pit + band, 0.45, 1.0);
      // Neutral light albedo tinted per-instance, darkened by marine bio-fouling at ends
      let r = lerp(225 * base, 72, endGrime * 0.65);
      let g = lerp(218 * base, 84, endGrime * 0.6);
      let b = lerp(206 * base, 58, endGrime * 0.65);
      r = lerp(r, 235, saltCrust * 0.25);
      g = lerp(g, 232, saltCrust * 0.25);
      b = lerp(b, 224, saltCrust * 0.25);
      const idx = (y * size + x) * 4;
      d[idx] = clamp(r, 0, 255);
      d[idx + 1] = clamp(g, 0, 255);
      d[idx + 2] = clamp(b, 0, 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeAlgaeTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const rng = mulberry32(77319);
  // Central tangled stem
  ctx.strokeStyle = 'rgba(66, 74, 34, 0.95)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.04);
  ctx.bezierCurveTo(size * 0.42, size * 0.35, size * 0.58, size * 0.68, size * 0.48, size * 0.96);
  ctx.stroke();

  // Organic sargassum / marine algae blades and filaments
  for (let i = 0; i < 42; i++) {
    const t = 0.08 + 0.84 * (i / 42);
    const sy = size * t;
    const sx = size * (0.5 + Math.sin(t * 7.0) * 0.06);
    const side = i % 2 === 0 ? 1 : -1;
    const len = size * (0.14 + rng() * 0.24) * Math.sin(t * Math.PI);
    const ang = side * (0.35 + rng() * 0.9) + (rng() - 0.5) * 0.3;
    const ex = sx + Math.sin(ang) * len;
    const ey = sy + Math.cos(ang) * len * 0.75 + len * 0.25;
    const cx = (sx + ex) * 0.5 + side * (rng() * 14);
    const cy = (sy + ey) * 0.5 + (rng() - 0.5) * 10;

    const r = Math.round(98 + rng() * 54);
    const g = Math.round(118 + rng() * 52);
    const b = Math.round(46 + rng() * 32);
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.94)`;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(cx + side * 5, cy - 4, ex, ey);
    ctx.quadraticCurveTo(cx - side * 4, cy + 5, sx, sy + 3);
    ctx.closePath();
    ctx.fill();

    // Tiny sargassum gas bladders (pneumatocysts)
    if (rng() > 0.68) {
      ctx.fillStyle = `rgba(${r + 22}, ${g + 18}, ${b + 8}, 0.95)`;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2 + rng() * 2.2, 0, TAU);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildFloatGeometry(high) {
  // Real-meter marine cylindrical buoy float (~0.11 m long, ~0.036 m radius)
  const pts = [
    new THREE.Vector2(0.011, -0.055),
    new THREE.Vector2(0.028, -0.052),
    new THREE.Vector2(0.036, -0.038),
    new THREE.Vector2(0.038, 0.0),
    new THREE.Vector2(0.036, 0.038),
    new THREE.Vector2(0.028, 0.052),
    new THREE.Vector2(0.011, 0.055),
  ];
  const segs = high ? 12 : 7;
  const geo = new THREE.LatheGeometry(pts, segs);
  // Align float bore along +X so it threads neatly along the headline rope
  geo.rotateZ(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function buildKnotGeometry(high) {
  // Real-meter 3D knotted rope intersection (~0.016 m radius)
  const geo = new THREE.IcosahedronGeometry(0.014, high ? 1 : 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Pinch into an organic doubled-twine knot silhouette
    const bump = 1.0 + 0.22 * Math.sin(x * 180.0) * Math.cos(y * 160.0);
    pos.setXYZ(i, x * 1.18 * bump, y * 0.92 * bump, z * 0.85 * bump);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildAlgaeClusterGeometry(high) {
  // Crossed hanging marine algae fronds (~0.24 m drop in real meters)
  const planes = high ? 3 : 2;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let vOff = 0;
  for (let p = 0; p < planes; p++) {
    const ang = (p / planes) * Math.PI + p * 0.35;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const w = 0.085;
    const h = 0.24;
    const segsY = high ? 3 : 2;
    for (let j = 0; j <= segsY; j++) {
      const ty = j / segsY;
      const y = -ty * h;
      const sway = Math.sin(ty * Math.PI) * 0.022 * (p % 2 === 0 ? 1 : -1);
      const hw = w * (0.65 + 0.35 * Math.sin(ty * Math.PI));
      for (let i = 0; i <= 1; i++) {
        const tx = i;
        const lx = (tx - 0.5) * 2.0 * hw;
        const px = lx * c - sway * s;
        const pz = lx * s + sway * c;
        positions.push(px, y, pz);
        normals.push(-s, 0.2, c);
        uvs.push(tx, 1.0 - ty);
      }
    }
    for (let j = 0; j < segsY; j++) {
      const a = vOff + j * 2;
      const b = a + 1;
      const d = a + 2;
      const e = a + 3;
      indices.push(a, d, b, b, d, e);
    }
    vOff += (segsY + 1) * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function buildSinkerGeometry() {
  const geo = new THREE.CylinderGeometry(0.011, 0.011, 0.042, 6);
  geo.rotateZ(Math.PI * 0.5);
  return geo;
}

function buildTailGeometry() {
  // Tapered frayed rope end (~0.32 m long in real meters)
  const geo = new THREE.CylinderGeometry(0.0025, 0.0075, 0.32, 5, 4);
  geo.translate(0, -0.16, 0);
  return geo;
}

export class GhostNet {
  constructor(scene, opts = {}) {
    this.scene = scene || null;
    this.scale = opts.scale ?? 2.1;
    this.seed = (opts.seed ?? 2026) | 0;
    this.object = new THREE.Group();
    this.object.name = 'GhostNet';
    if (this.scene) this.scene.add(this.object);

    this._loaded = false;
    this._tier = 'high';
    this._mode = 'drifting'; // 'drifting' | 'attached'
    this._turtle = null;
    this._dims = {
      length: 1.05 * this.scale,
      width: 0.85 * this.scale,
      height: 0.42 * this.scale,
    };
    this._progress = 0;
    this._struggle = 0;
    this._driftPos = new THREE.Vector3(0, -0.35 * this.scale, 0);
    this._driftYaw = 0;

    // Pre-allocated resources populated in load()
    this._disposables = [];
    this._cols = 0;
    this._rows = 0;
    this._nodeX = null;
    this._nodeY = null;
    this._nodeZ = null;
    this._nodeNx = null;
    this._nodeNy = null;
    this._nodeNz = null;
    this._nodeTear = null;

    this._strands = [];
    this._netGeo = null;
    this._netMesh = null;
    this._ringSides = 4;
    this._strandSegs = 2;

    this._knotInst = null;
    this._floatInst = null;
    this._floatMeta = [];
    this._sinkerInst = null;
    this._sinkerMeta = [];
    this._algaeInst = null;
    this._algaeMeta = [];
    this._tailInst = null;
    this._tailMeta = [];
  }

  async load(tier = 'high') {
    const tId = typeof tier === 'string' ? tier : (tier && tier.id) || 'high';
    this._tier = tId === 'low' ? 'low' : 'high';
    const high = this._tier === 'high';

    // Clean any previous load if called again
    this._clearMeshes();

    const rng = mulberry32(this.seed ^ 0x51a7c3);

    // Textures (small 256x256 procedural PBR maps)
    const ropeTex = makeRopeTextures();
    const floatTex = makeFloatTexture();
    const algaeTex = makeAlgaeTexture();
    this._disposables.push(ropeTex.map, ropeTex.normalMap, floatTex, algaeTex);

    // Materials integrated with Hatchling shared lighting/fog/caustics/water clip
    const ropeMat = std(
      {
        map: ropeTex.map,
        normalMap: ropeTex.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughness: 0.9,
        metalness: 0.0,
        vertexColors: true,
      },
      { key: 'ghostnet_rope', caustics: 0.85, rim: 0.14 }
    );
    const knotMat = std(
      {
        map: ropeTex.map,
        normalMap: ropeTex.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        color: 0x8e9b89,
        roughness: 0.92,
        metalness: 0.0,
      },
      { key: 'ghostnet_knot', caustics: 0.8, rim: 0.1 }
    );
    const floatMat = std(
      {
        map: floatTex,
        roughness: 0.72,
        metalness: 0.0,
      },
      { key: 'ghostnet_float', caustics: 0.75, rim: 0.12 }
    );
    const sinkerMat = std(
      {
        color: 0x3b4046,
        roughness: 0.65,
        metalness: 0.45,
      },
      { key: 'ghostnet_sinker', caustics: 0.4 }
    );
    const algaeMat = std(
      {
        map: algaeTex,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.78,
        metalness: 0.0,
      },
      { key: 'ghostnet_algae', caustics: 0.9, translucency: 0.38 }
    );
    this._disposables.push(ropeMat, knotMat, floatMat, sinkerMat, algaeMat);

    // Grid resolution
    this._cols = high ? 12 : 8;
    this._rows = high ? 8 : 6;
    const nodeCount = (this._cols + 1) * (this._rows + 1);
    this._nodeX = new Float32Array(nodeCount);
    this._nodeY = new Float32Array(nodeCount);
    this._nodeZ = new Float32Array(nodeCount);
    this._nodeNx = new Float32Array(nodeCount);
    this._nodeNy = new Float32Array(nodeCount);
    this._nodeNz = new Float32Array(nodeCount);
    this._nodeTear = new Float32Array(nodeCount);

    // Build strand list: diamond diagonals + thicker headline/leadline/selvedge ropes
    this._strands = [];
    const stride = this._cols + 1;
    const addStrand = (a, b, kind, uMid, vMid) => {
      // Natural tear seam starts along the dorsal centerline (u ~ 0.5, v ~ 0.25..0.75) and opens outward
      const seamDist = Math.abs(uMid - 0.5) * 1.45 + Math.abs(vMid - 0.48) * 0.45;
      const jitter = (rng() - 0.5) * 0.16;
      const tearAt = clamp(0.05 + seamDist * 0.82 + jitter, 0.04, 0.96);
      const curlSign = uMid >= 0.5 ? 1 : -1;
      const curlPhase = rng() * TAU;
      // Kind: 0 = diamond twine, 1 = headline/leadline rope, 2 = selvedge border rope
      const radiusM = kind === 1 ? 0.0115 : kind === 2 ? 0.0085 : 0.0044;
      const tint = kind === 1 ? 0.88 : kind === 2 ? 0.92 : 0.78 + rng() * 0.24;
      this._strands.push({ a, b, kind, tearAt, curlSign, curlPhase, radiusM, tint, uMid, vMid });
    };

    for (let r = 0; r < this._rows; r++) {
      for (let c = 0; c < this._cols; c++) {
        const i00 = r * stride + c;
        const i10 = i00 + 1;
        const i01 = i00 + stride;
        const i11 = i01 + 1;
        const uMid = (c + 0.5) / this._cols;
        const vMid = (r + 0.5) / this._rows;
        // Diamond cross strands
        addStrand(i00, i11, 0, uMid, vMid);
        addStrand(i10, i01, 0, uMid, vMid);
      }
    }
    // Top headline and bottom lead-line ropes
    for (let c = 0; c < this._cols; c++) {
      const uMid = (c + 0.5) / this._cols;
      addStrand(c, c + 1, 1, uMid, 0.0);
      const bOff = this._rows * stride;
      addStrand(bOff + c, bOff + c + 1, 1, uMid, 1.0);
    }
    // Left and right selvedge ropes
    for (let r = 0; r < this._rows; r++) {
      const vMid = (r + 0.5) / this._rows;
      addStrand(r * stride, (r + 1) * stride, 2, 0.0, vMid);
      addStrand(r * stride + this._cols, (r + 1) * stride + this._cols, 2, 1.0, vMid);
    }

    // Build dynamic 3D tube BufferGeometry for all strands (each strand has 2 half-tubes so it can cleanly snap in two)
    this._ringSides = high ? 4 : 3;
    this._strandSegs = 2; // 2 segments per half-strand (3 rings) = 6 rings per strand
    const ringsPerStrand = (this._strandSegs + 1) * 2;
    const vertsPerStrand = ringsPerStrand * this._ringSides;
    const quadsPerHalf = this._strandSegs * this._ringSides;
    const idxPerStrand = quadsPerHalf * 2 * 6;

    const totalVerts = this._strands.length * vertsPerStrand;
    const totalIdx = this._strands.length * idxPerStrand;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const colors = new Float32Array(totalVerts * 3);
    const indices = new Uint32Array(totalIdx);

    const sides = this._ringSides;
    const halfRings = this._strandSegs + 1;

    for (let s = 0; s < this._strands.length; s++) {
      const st = this._strands[s];
      const vBase = s * vertsPerStrand;
      const iBase = s * idxPerStrand;
      // Subtle weathered color variation per strand (algae-tinted olive, bleached teal, weathered polypropylene)
      const cr = st.kind === 1 ? 0.78 * st.tint : 0.72 * st.tint;
      const cg = st.kind === 1 ? 0.76 * st.tint : 0.84 * st.tint;
      const cb = st.kind === 1 ? 0.64 * st.tint : 0.74 * st.tint;

      for (let h = 0; h < 2; h++) {
        for (let seg = 0; seg < halfRings; seg++) {
          const ringIdx = h * halfRings + seg;
          const vTex = (h * 0.5 + (seg / this._strandSegs) * 0.5) * (st.kind === 1 ? 3.5 : 2.2);
          for (let k = 0; k < sides; k++) {
            const vi = vBase + ringIdx * sides + k;
            uvs[vi * 2] = k / sides;
            uvs[vi * 2 + 1] = vTex;
            colors[vi * 3] = cr;
            colors[vi * 3 + 1] = cg;
            colors[vi * 3 + 2] = cb;
          }
        }
      }

      let ptr = iBase;
      for (let h = 0; h < 2; h++) {
        for (let seg = 0; seg < this._strandSegs; seg++) {
          const r0 = vBase + (h * halfRings + seg) * sides;
          const r1 = vBase + (h * halfRings + seg + 1) * sides;
          for (let k = 0; k < sides; k++) {
            const kn = (k + 1) % sides;
            const a = r0 + k;
            const b = r0 + kn;
            const c = r1 + k;
            const d = r1 + kn;
            indices[ptr++] = a;
            indices[ptr++] = c;
            indices[ptr++] = b;
            indices[ptr++] = b;
            indices[ptr++] = c;
            indices[ptr++] = d;
          }
        }
      }
    }

    this._netGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const nrmAttr = new THREE.BufferAttribute(normals, 3);
    nrmAttr.setUsage(THREE.DynamicDrawUsage);
    this._netGeo.setAttribute('position', posAttr);
    this._netGeo.setAttribute('normal', nrmAttr);
    this._netGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this._netGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this._netGeo.setIndex(new THREE.BufferAttribute(indices, 1));
    this._disposables.push(this._netGeo);

    this._netMesh = new THREE.Mesh(this._netGeo, ropeMat);
    this._netMesh.frustumCulled = false;
    this._netMesh.castShadow = high;
    this._netMesh.receiveShadow = true;
    this.object.add(this._netMesh);

    // Instanced 3D knots at lattice nodes
    const knotGeo = buildKnotGeometry(high);
    this._disposables.push(knotGeo);
    this._knotInst = new THREE.InstancedMesh(knotGeo, knotMat, nodeCount);
    this._knotInst.frustumCulled = false;
    this._knotInst.castShadow = high;
    this._knotInst.receiveShadow = true;
    this.object.add(this._knotInst);

    // Instanced weathered foam/cork floats along top headline
    const floatGeo = buildFloatGeometry(high);
    this._disposables.push(floatGeo);
    const floatCount = high ? 11 : 7;
    this._floatInst = new THREE.InstancedMesh(floatGeo, floatMat, floatCount);
    this._floatInst.frustumCulled = false;
    this._floatInst.castShadow = high;
    this._floatInst.receiveShadow = true;
    this._floatMeta = [];
    const floatPalette = [0xc96b38, 0xb88b3b, 0xc8c1af, 0x9e5332, 0x5c7c78];
    for (let i = 0; i < floatCount; i++) {
      const u = (i + 0.5) / floatCount;
      const phase = rng() * TAU;
      const sVar = 0.86 + rng() * 0.3;
      this._floatMeta.push({ u, phase, sVar });
      _cTmp.setHex(floatPalette[Math.floor(rng() * floatPalette.length)]);
      this._floatInst.setColorAt(i, _cTmp);
    }
    if (this._floatInst.instanceColor) this._floatInst.instanceColor.needsUpdate = true;
    this.object.add(this._floatInst);

    // Instanced oxidized lead sinkers along bottom lead-line
    const sinkerGeo = buildSinkerGeometry();
    this._disposables.push(sinkerGeo);
    const sinkerCount = high ? 9 : 5;
    this._sinkerInst = new THREE.InstancedMesh(sinkerGeo, sinkerMat, sinkerCount);
    this._sinkerInst.frustumCulled = false;
    this._sinkerMeta = [];
    for (let i = 0; i < sinkerCount; i++) {
      this._sinkerMeta.push({ u: (i + 0.5) / sinkerCount, phase: rng() * TAU });
    }
    this.object.add(this._sinkerInst);

    // Instanced tangled sargassum / algae clumps
    const algaeGeo = buildAlgaeClusterGeometry(high);
    this._disposables.push(algaeGeo);
    const algaeCount = high ? 34 : 16;
    this._algaeInst = new THREE.InstancedMesh(algaeGeo, algaeMat, algaeCount);
    this._algaeInst.frustumCulled = false;
    this._algaeMeta = [];
    const algaePalette = [0x829944, 0x999142, 0x6c8842, 0xa89248, 0x768b48];
    for (let i = 0; i < algaeCount; i++) {
      const col = Math.floor(rng() * (this._cols + 1));
      const row = Math.floor(rng() * (this._rows + 1));
      const nodeIdx = row * stride + col;
      this._algaeMeta.push({
        nodeIdx,
        phase: rng() * TAU,
        yaw: rng() * TAU,
        scale: 0.65 + rng() * 0.9,
      });
      _cTmp.setHex(algaePalette[Math.floor(rng() * algaePalette.length)]);
      this._algaeInst.setColorAt(i, _cTmp);
    }
    if (this._algaeInst.instanceColor) this._algaeInst.instanceColor.needsUpdate = true;
    this.object.add(this._algaeInst);

    // Instanced frayed loose rope tails along ragged lower/outer edges
    const tailGeo = buildTailGeometry();
    this._disposables.push(tailGeo);
    const tailCount = high ? 12 : 6;
    this._tailInst = new THREE.InstancedMesh(tailGeo, knotMat, tailCount);
    this._tailInst.frustumCulled = false;
    this._tailMeta = [];
    for (let i = 0; i < tailCount; i++) {
      const isBottom = i < Math.ceil(tailCount * 0.65);
      const col = isBottom ? Math.floor(rng() * (this._cols + 1)) : (i % 2 === 0 ? 0 : this._cols);
      const row = isBottom ? this._rows : Math.floor(1 + rng() * (this._rows - 1));
      this._tailMeta.push({
        nodeIdx: row * stride + col,
        phase: rng() * TAU,
        lenScale: 0.65 + rng() * 0.85,
      });
    }
    this.object.add(this._tailInst);

    this._loaded = true;
    this.update(0, 0, null);
  }

  attach(turtleObject, dims = {}) {
    this._turtle = turtleObject || null;
    this._mode = 'attached';
    this._dims.length = dims.length ?? 1.05 * this.scale;
    this._dims.width = dims.width ?? 0.85 * this.scale;
    this._dims.height = dims.height ?? 0.42 * this.scale;
    this.object.visible = true;
  }

  setProgress(p) {
    this._progress = clamp(Number(p) || 0, 0, 1);
  }

  setStruggle(s) {
    this._struggle = clamp(Number(s) || 0, 0, 1);
  }

  release() {
    if (this._turtle) {
      this._turtle.getWorldPosition(this._driftPos);
      this._turtle.getWorldQuaternion(_qWorld);
      _eTmp.setFromQuaternion(_qWorld, 'YXZ');
      this._driftYaw = _eTmp.y;
    }
    this._turtle = null;
    this._mode = 'drifting';
    this._struggle = 0;
  }

  placeDrifting(pos, yaw = 0) {
    this._turtle = null;
    this._mode = 'drifting';
    if (pos) {
      this._driftPos.set(pos.x ?? 0, pos.y ?? 0, pos.z ?? 0);
    }
    this._driftYaw = Number(yaw) || 0;
    this.object.visible = true;
  }

  _evalSurfaceNode(u, v, time, outPos, outNrm) {
    const sc = this.scale;
    const p = this._progress;
    const st = this._struggle;
    const seedOff = (this.seed & 1023) * 0.037;

    if (this._mode === 'drifting') {
      // Drifting 3D derelict fishing net curtain (~2.5 m wide x 1.7 m deep in real meters)
      // Taper and pinch organically toward the bottom so it hangs like a real tangled ghost net
      const pinch = 1.0 - 0.22 * v * v + 0.08 * Math.sin(v * 4.5 + u * 3.0 + seedOff);
      const W = 2.5 * sc * pinch;
      const H = (1.55 + 0.28 * Math.sin(u * Math.PI * 1.3 + 0.4) + 0.14 * Math.cos(u * 9.0 + seedOff)) * sc;
      const lx = (u - 0.5) * W + Math.sin(v * 3.1 - time * 0.7 + seedOff) * 0.16 * sc * v;
      // Natural catenary sag along top headline, drooping deeper in center
      const sag = Math.sin(u * Math.PI) * 0.19 * sc * (1.0 - 0.25 * v);
      const ly = (0.42 - v) * H - sag;
      // Billowing ocean swell waves + S-curve drift fold as pure closed-form function of (u, v, seed, time)
      const sFold = Math.sin((u - 0.5) * Math.PI * 1.65) * 0.34 * sc;
      const w1 = Math.sin(u * 4.2 + v * 2.1 - time * 1.15 + seedOff) * 0.24 * sc;
      const w2 = Math.cos(u * 7.4 - v * 3.8 + time * 0.85 + seedOff * 1.7) * 0.09 * sc;
      const bow = Math.sin(u * Math.PI) * 0.26 * sc * (0.35 + 0.65 * v);
      const lz = sFold + w1 + w2 + bow;

      // Subtle vertical heave from shared ocean surface if available
      const surf = drawnSurface(this._driftPos.x + lx, this._driftPos.z + lz, time);
      const heave = (Number.isFinite(surf) ? surf : 0) * 0.22 * (1.0 - 0.5 * v);

      outPos.set(lx, ly + heave, lz);
      outNrm.set(
        -Math.cos(u * 4.2 - time * 1.15 + seedOff) * 0.25,
        0.15,
        1.0
      ).normalize();
      return;
    }

    // Attached mode: drape snugly over turtle carapace dome (+Y dorsal, +Z forward) and front/rear flippers
    const L = this._dims.length;
    const W = this._dims.width;
    const H = this._dims.height;

    // Tear opening: as progress -> 1, the two halves peel outward away from the dorsal centerline
    const sideSign = u >= 0.5 ? 1.0 : -1.0;
    const distFromSeam = Math.abs(u - 0.5) * 2.0; // 0 at dorsal seam, 1 at outer flanks
    const peelMask = smoothstep(0.0, 0.85, p - distFromSeam * 0.32);
    const peelAngle = peelMask * 0.68;
    const peelOut = peelMask * (0.3 + 0.36 * (1.0 - distFromSeam)) * sc;

    // Struggle cinching: pulls outer slack tight onto the shell without clipping inside the carapace
    const slack = (1.0 - st) * 0.032 * sc * (1.0 - peelMask);
    const tremor = st * (1.0 - peelMask) * 0.008 * sc * Math.sin(time * 24.0 + u * 19.0 + v * 13.0 + seedOff);

    // Map u in [0..1] to azimuth over the carapace (-118 deg to +118 deg)
    const theta = (u - 0.5) * 2.38 + sideSign * peelAngle;
    // Map v in [0..1] along anterior-posterior axis (+0.54 L at front flippers to -0.54 L at rear)
    const zNorm = (0.5 - v) * 2.0; // +1 front, -1 rear

    // Flipper shoulder bulges around zNorm ~ +0.32 (front flippers) and zNorm ~ -0.72 (rear flippers)
    const frontFlipper = Math.exp(-Math.pow((zNorm - 0.32) / 0.28, 2.0)) * smoothstep(0.35, 0.95, Math.abs(theta));
    const rearFlipper = Math.exp(-Math.pow((zNorm + 0.72) / 0.24, 2.0)) * smoothstep(0.3, 0.9, Math.abs(theta));

    // Carapace ellipsoid cross-section with generous clearance outside the dorsal shell dome
    const zProfile = Math.sqrt(Math.max(0.12, 1.0 - zNorm * zNorm * 0.72));
    const rx = W * 0.56 * zProfile + frontFlipper * W * 0.32 + rearFlipper * W * 0.14 + 0.038 * sc + slack;
    const ry = H * 0.58 * zProfile + 0.072 * sc + slack;

    // Organic ocean current billow on loose/peeling edges
    const loose = smoothstep(0.55, 1.0, distFromSeam) * 0.55 + peelMask * 0.9;
    const waveX = Math.sin(time * 2.3 + v * 5.2 + seedOff) * 0.045 * sc * loose;
    const waveY = Math.cos(time * 1.9 + u * 6.0 + seedOff) * 0.035 * sc * loose;
    const waveZ = Math.sin(time * 2.1 + u * 4.5 - v * 3.0) * 0.04 * sc * loose;

    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    const x = sinT * rx + sideSign * peelOut + waveX + tremor;
    const y = cosT * ry + H * 0.05 - peelMask * 0.14 * sc + waveY + tremor * 0.6;
    const z = zNorm * L * 0.55 + waveZ - peelMask * 0.12 * sc;

    outPos.set(x, y, z);
    outNrm.set(sinT / Math.max(0.05, rx), cosT / Math.max(0.05, ry), zNorm * 0.35).normalize();
  }

  update(dt, time, camera) {
    if (!this._loaded) return;
    const t = Number(time) || 0;
    const sc = this.scale;

    // Sync root transform
    if (this._mode === 'attached' && this._turtle) {
      this._turtle.getWorldPosition(this.object.position);
      this._turtle.getWorldQuaternion(this.object.quaternion);
    } else {
      this.object.position.copy(this._driftPos);
      _eTmp.set(0, this._driftYaw, 0, 'YXZ');
      this.object.quaternion.setFromEuler(_eTmp);
    }

    const cols = this._cols;
    const rows = this._rows;
    const stride = cols + 1;

    // 1. Evaluate all lattice node positions and outward normals
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const idx = r * stride + c;
        this._evalSurfaceNode(u, v, t, _vPos, _vUp);
        this._nodeX[idx] = _vPos.x;
        this._nodeY[idx] = _vPos.y;
        this._nodeZ[idx] = _vPos.z;
        this._nodeNx[idx] = _vUp.x;
        this._nodeNy[idx] = _vUp.y;
        this._nodeNz[idx] = _vUp.z;
        this._nodeTear[idx] = 0;
      }
    }

    // 2. Update 3D strand tube vertices (each strand splits into two curling half-strands when torn)
    const posArr = this._netGeo.attributes.position.array;
    const nrmArr = this._netGeo.attributes.normal.array;
    const sides = this._ringSides;
    const segs = this._strandSegs;
    const halfRings = segs + 1;
    const vertsPerStrand = halfRings * 2 * sides;
    const p = this._progress;
    const st = this._struggle;
    const attached = this._mode === 'attached';

    for (let s = 0; s < this._strands.length; s++) {
      const strand = this._strands[s];
      const ia = strand.a;
      const ib = strand.b;

      _vA.set(this._nodeX[ia], this._nodeY[ia], this._nodeZ[ia]);
      _vB.set(this._nodeX[ib], this._nodeY[ib], this._nodeZ[ib]);

      // Outward surface normal average at strand midpoint
      _vUp.set(
        this._nodeNx[ia] + this._nodeNx[ib],
        this._nodeNy[ia] + this._nodeNy[ib],
        this._nodeNz[ia] + this._nodeNz[ib]
      ).normalize();

      // Tear progression for this specific strand (only tears in attached mode, or when progress > 0)
      const tearFrac = smoothstep(strand.tearAt - 0.04, strand.tearAt + 0.12, p);
      if (tearFrac > 0.5) {
        this._nodeTear[ia] += 0.25;
        this._nodeTear[ib] += 0.25;
      }

      // Compute strand tangent basis
      _vDir.subVectors(_vB, _vA);
      const len = _vDir.length();
      if (len > 1e-5) _vDir.multiplyScalar(1.0 / len);
      else _vDir.set(1, 0, 0);

      _vSide.crossVectors(_vDir, _vUp);
      if (_vSide.lengthSq() < 1e-5) _vSide.set(0, 0, 1);
      else _vSide.normalize();
      _vBin.crossVectors(_vSide, _vDir).normalize();

      // Tension vibration when intact and struggling
      const vib = attached && tearFrac < 0.05
        ? st * 0.005 * sc * Math.sin(t * 28.0 + strand.curlPhase)
        : 0.0;

      const rad = strand.radiusM * sc;
      const vBase = s * vertsPerStrand;

      // Two halves: h=0 goes from A toward midpoint; h=1 goes from B toward midpoint
      for (let h = 0; h < 2; h++) {
        const startPt = h === 0 ? _vA : _vB;
        const endPt = h === 0 ? _vB : _vA;
        const dirSign = h === 0 ? 1.0 : -1.0;

        for (let seg = 0; seg < halfRings; seg++) {
          const frac = seg / segs; // 0 at anchor knot, 1 at midpoint / cut tip
          // If torn, cut tip retracts slightly and curls outward + flutters in current
          const reach = lerp(0.5, 0.34, tearFrac) * frac;
          _vC.lerpVectors(startPt, endPt, reach);

          if (tearFrac > 0.001) {
            const curlK = tearFrac * frac * frac;
            const flutter = Math.sin(t * (3.2 + st * 4.5) + strand.curlPhase + h * 2.1) * 0.032 * sc * curlK;
            const outLift = (0.065 * sc + flutter) * curlK;
            const sideCurl = strand.curlSign * dirSign * 0.045 * sc * curlK;
            _vC.addScaledVector(_vUp, outLift);
            _vC.addScaledVector(_vSide, sideCurl);
            // Slight downward droop on torn loose tips
            _vC.y -= 0.035 * sc * curlK;
          } else {
            // Arch intact strands gently over the convex carapace dome so chords never clip the shell
            const archK = Math.sin(frac * Math.PI * 0.5);
            const domeLift = attached ? 0.022 * sc : 0.0;
            _vC.addScaledVector(_vUp, (domeLift + vib) * archK);
          }

          // Taper radius slightly at frayed cut tip
          const rCur = rad * (1.0 - tearFrac * frac * 0.38);
          const ringBase = vBase + (h * halfRings + seg) * sides;

          for (let k = 0; k < sides; k++) {
            const ang = (k / sides) * TAU;
            const ca = Math.cos(ang);
            const sa = Math.sin(ang);
            const nx = _vSide.x * ca + _vBin.x * sa;
            const ny = _vSide.y * ca + _vBin.y * sa;
            const nz = _vSide.z * ca + _vBin.z * sa;

            const vi = (ringBase + k) * 3;
            posArr[vi] = _vC.x + nx * rCur;
            posArr[vi + 1] = _vC.y + ny * rCur;
            posArr[vi + 2] = _vC.z + nz * rCur;
            nrmArr[vi] = nx;
            nrmArr[vi + 1] = ny;
            nrmArr[vi + 2] = nz;
          }
        }
      }
    }

    this._netGeo.attributes.position.needsUpdate = true;
    this._netGeo.attributes.normal.needsUpdate = true;

    // 3. Update instanced 3D knots
    const knotCount = (cols + 1) * (rows + 1);
    _vScale.set(sc, sc, sc);
    for (let i = 0; i < knotCount; i++) {
      _vPos.set(this._nodeX[i], this._nodeY[i], this._nodeZ[i]);
      _eTmp.set((i % 7) * 0.4, (i % 11) * 0.5, 0, 'YXZ');
      _qTmp.setFromEuler(_eTmp);
      // Hide knots that have completely torn free at progress ~ 1 if near center seam
      const kScale = this._nodeTear[i] > 0.85 && p > 0.92 ? 0.0001 : sc;
      _vScale.set(kScale, kScale, kScale);
      _mTmp.compose(_vPos, _qTmp, _vScale);
      this._knotInst.setMatrixAt(i, _mTmp);
    }
    this._knotInst.instanceMatrix.needsUpdate = true;

    // 4. Update instanced weathered floats along top headline (row 0)
    for (let i = 0; i < this._floatMeta.length; i++) {
      const fm = this._floatMeta[i];
      const fCol = fm.u * cols;
      const c0 = Math.min(cols - 1, Math.floor(fCol));
      const frac = fCol - c0;
      const i0 = c0;
      const i1 = c0 + 1;

      _vA.set(this._nodeX[i0], this._nodeY[i0], this._nodeZ[i0]);
      _vB.set(this._nodeX[i1], this._nodeY[i1], this._nodeZ[i1]);
      _vPos.lerpVectors(_vA, _vB, frac);

      // Jerk floats with damped tension during struggle
      if (attached && st > 0.01) {
        const jerk = Math.sin(t * 14.0 + fm.phase) * st * 0.032 * sc;
        _vPos.y += jerk;
      }

      _vDir.subVectors(_vB, _vA);
      if (_vDir.lengthSq() > 1e-6) _vDir.normalize();
      else _vDir.set(1, 0, 0);
      _vUp.set(0, 1, 0);
      _qTmp.setFromUnitVectors(_vSide.set(1, 0, 0), _vDir);

      // Roll float slightly in current
      _eTmp.set(Math.sin(t * 1.4 + fm.phase) * 0.35, 0, 0, 'YXZ');
      _qWorld.setFromEuler(_eTmp);
      _qTmp.multiply(_qWorld);

      const fs = sc * fm.sVar;
      _vScale.set(fs, fs, fs);
      _mTmp.compose(_vPos, _qTmp, _vScale);
      this._floatInst.setMatrixAt(i, _mTmp);
    }
    this._floatInst.instanceMatrix.needsUpdate = true;

    // 5. Update instanced lead sinkers along bottom lead-line (row = rows)
    const botOff = rows * stride;
    for (let i = 0; i < this._sinkerMeta.length; i++) {
      const sm = this._sinkerMeta[i];
      const fCol = sm.u * cols;
      const c0 = Math.min(cols - 1, Math.floor(fCol));
      const frac = fCol - c0;
      const i0 = botOff + c0;
      const i1 = botOff + c0 + 1;

      _vA.set(this._nodeX[i0], this._nodeY[i0], this._nodeZ[i0]);
      _vB.set(this._nodeX[i1], this._nodeY[i1], this._nodeZ[i1]);
      _vPos.lerpVectors(_vA, _vB, frac);
      _vDir.subVectors(_vB, _vA);
      if (_vDir.lengthSq() > 1e-6) _vDir.normalize();
      else _vDir.set(1, 0, 0);
      _qTmp.setFromUnitVectors(_vSide.set(1, 0, 0), _vDir);
      _vScale.set(sc, sc, sc);
      _mTmp.compose(_vPos, _qTmp, _vScale);
      this._sinkerInst.setMatrixAt(i, _mTmp);
    }
    this._sinkerInst.instanceMatrix.needsUpdate = true;

    // 6. Update instanced tangled algae fronds
    for (let i = 0; i < this._algaeMeta.length; i++) {
      const am = this._algaeMeta[i];
      const ni = am.nodeIdx;
      _vPos.set(this._nodeX[ni], this._nodeY[ni], this._nodeZ[ni]);
      const whip = 0.22 + st * 0.45;
      const rx = Math.sin(t * (1.8 + st * 3.8) + am.phase) * whip;
      const rz = Math.cos(t * (1.5 + st * 3.2) + am.phase * 1.3) * whip;
      _eTmp.set(rx, am.yaw + Math.sin(t * 0.7 + am.phase) * 0.2, rz, 'YXZ');
      _qTmp.setFromEuler(_eTmp);
      const as = sc * am.scale;
      _vScale.set(as, as, as);
      _mTmp.compose(_vPos, _qTmp, _vScale);
      this._algaeInst.setMatrixAt(i, _mTmp);
    }
    this._algaeInst.instanceMatrix.needsUpdate = true;

    // 7. Update instanced frayed trailing rope tails
    for (let i = 0; i < this._tailMeta.length; i++) {
      const tm = this._tailMeta[i];
      const ni = tm.nodeIdx;
      _vPos.set(this._nodeX[ni], this._nodeY[ni], this._nodeZ[ni]);
      const swayX = Math.sin(t * (2.0 + st * 4.0) + tm.phase) * (0.28 + st * 0.35);
      const swayZ = Math.cos(t * (1.7 + st * 3.5) + tm.phase * 0.8) * (0.25 + st * 0.3);
      _eTmp.set(swayX, tm.phase, swayZ, 'YXZ');
      _qTmp.setFromEuler(_eTmp);
      _vScale.set(sc, sc * tm.lenScale, sc);
      _mTmp.compose(_vPos, _qTmp, _vScale);
      this._tailInst.setMatrixAt(i, _mTmp);
    }
    this._tailInst.instanceMatrix.needsUpdate = true;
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
    this._netGeo = null;
    this._netMesh = null;
    this._knotInst = null;
    this._floatInst = null;
    this._sinkerInst = null;
    this._algaeInst = null;
    this._tailInst = null;
  }

  dispose() {
    this._clearMeshes();
    if (this.scene && this.object.parent === this.scene) {
      this.scene.remove(this.object);
    }
    this._turtle = null;
    this._loaded = false;
  }
}

export default GhostNet;
