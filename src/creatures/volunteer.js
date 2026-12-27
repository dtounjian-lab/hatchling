import * as THREE from 'three';
import { std } from '../core/shared.js';
import { clamp, lerp, smoothstep, wrapAngle, mulberry32, TAU } from '../core/util.js';
import { beachY } from '../world/terrain.js';

// Bone indices for the 24-bone continuous character skeleton
const B_ROOT = 0;
const B_HIPS = 1;
const B_SPINE = 2;
const B_CHEST = 3;
const B_NECK = 4;
const B_HEAD = 5;
const B_PONY1 = 6;
const B_PONY2 = 7;
const B_CLAV_L = 8;
const B_UARM_L = 9;
const B_FARM_L = 10;
const B_HAND_L = 11;
const B_FING_L = 12;
const B_CLAV_R = 13;
const B_UARM_R = 14;
const B_FARM_R = 15;
const B_HAND_R = 16;
const B_FING_R = 17;
const B_THIGH_L = 18;
const B_SHIN_L = 19;
const B_FOOT_L = 20;
const B_THIGH_R = 21;
const B_SHIN_R = 22;
const B_FOOT_R = 23;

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

// Pre-allocated scratch objects for zero per-frame heap allocations
const _vA = new THREE.Vector3();
const _vHeadW = new THREE.Vector3();
const _ikOut = { hipX: 0, hipZ: 0, kneeX: 0, ankleX: 0 };

// ---------------------------------------------------------------------------
// 1. Shared 1024x1024 (High) / 512x512 (Low) Procedural PBR Atlas
//    UV layout (Canvas Y=0 is UV v=1, Canvas Y=size is UV v=0):
//    Top-Left     u[0.00..0.50], v[0.50..1.00]: Face & Skin (natural eyes, brows, lips, warm skin)
//    Top-Right    u[0.50..1.00], v[0.50..1.00]: Sunlit Multi-Tone Blonde Hair
//    Bottom-Left  u[0.00..0.50], v[0.00..0.50]: Field Clothes (teal shirt + turtle patch, khaki shorts, slate cap, sandals)
//    Bottom-Right u[0.50..1.00], v[0.00..0.50]: Field Props (wood clipboard/stake, lined paper, camera, mallet)
// ---------------------------------------------------------------------------
function makeVolunteerAtlas(high) {
  const S = high ? 1024 : 512;
  const H = S * 0.5; // quadrant size

  const colCanvas = document.createElement('canvas');
  colCanvas.width = S;
  colCanvas.height = S;
  const ctx = colCanvas.getContext('2d');

  const rghCanvas = document.createElement('canvas');
  rghCanvas.width = S;
  rghCanvas.height = S;
  const rCtx = rghCanvas.getContext('2d');

  const rng = mulberry32(84217);

  // Default roughness = 0.72
  rCtx.fillStyle = 'rgb(184,184,184)';
  rCtx.fillRect(0, 0, S, S);

  // --- QUADRANT 1 (Top-Left: 0..H, 0..H): FACE & SKIN ---
  const skinGrad = ctx.createLinearGradient(0, 0, 0, H);
  skinGrad.addColorStop(0.0, '#ecc3a6');
  skinGrad.addColorStop(0.45, '#e8bc9d');
  skinGrad.addColorStop(0.85, '#e1b292');
  skinGrad.addColorStop(1.0, '#d8a686');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, H, H);

  // Soft skin roughness (0.54 on face, glossy 0.14 on eyes/lips)
  rCtx.fillStyle = 'rgb(142,142,142)';
  rCtx.fillRect(0, 0, H, H);

  // Subtle organic skin micro-variation & light coastal sun-kissed freckles across nose/cheeks
  for (let i = 0; i < (high ? 2200 : 700); i++) {
    const px = rng() * H;
    const py = rng() * H;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,232,214,0.04)' : 'rgba(165,112,84,0.035)';
    ctx.fillRect(px, py, high ? 2 : 1, high ? 2 : 1);
  }

  const addSoftGlow = (cx, cy, rx, ry, colInner, colOuter) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, colInner);
    g.addColorStop(1, colOuter);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
    ctx.restore();
  };

  // Warm rose-peach cheek blush, subtle brow/eye-socket depth, nose bridge highlight
  addSoftGlow(H * 0.405, H * 0.565, H * 0.08, H * 0.05, 'rgba(218,128,112,0.28)', 'rgba(218,128,112,0)');
  addSoftGlow(H * 0.595, H * 0.565, H * 0.08, H * 0.05, 'rgba(218,128,112,0.28)', 'rgba(218,128,112,0)');
  addSoftGlow(H * 0.500, H * 0.535, H * 0.03, H * 0.055, 'rgba(255,236,220,0.22)', 'rgba(255,236,220,0)');
  addSoftGlow(H * 0.428, H * 0.475, H * 0.055, H * 0.03, 'rgba(140,94,74,0.16)', 'rgba(140,94,74,0)');
  addSoftGlow(H * 0.572, H * 0.475, H * 0.055, H * 0.03, 'rgba(140,94,74,0.16)', 'rgba(140,94,74,0)');
  addSoftGlow(H * 0.500, H * 0.605, H * 0.036, H * 0.018, 'rgba(142,96,76,0.20)', 'rgba(142,96,76,0)');
  addSoftGlow(H * 0.500, H * 0.745, H * 0.045, H * 0.025, 'rgba(255,232,216,0.16)', 'rgba(255,232,216,0)');

  // Faint sun-kissed freckles on cheekbones & nose bridge
  for (let i = 0; i < 42; i++) {
    const fx = H * (0.37 + rng() * 0.26);
    const fy = H * (0.52 + rng() * 0.07);
    ctx.fillStyle = 'rgba(155,102,72,0.18)';
    ctx.beginPath();
    ctx.arc(fx, fy, H * (0.0018 + rng() * 0.0016), 0, TAU);
    ctx.fill();
  }

  // Natural feathered golden-taupe eyebrows (individual fine hair strokes)
  const drawBrow = (side) => {
    ctx.strokeStyle = 'rgba(134, 106, 72, 0.78)';
    ctx.lineCap = 'round';
    for (let k = 0; k < 22; k++) {
      const f = k / 21;
      const bx = H * (0.5 + side * lerp(0.032, 0.118, f));
      const arch = Math.sin(f * Math.PI) * 0.018 - f * 0.006;
      const by = H * (0.432 - arch);
      ctx.lineWidth = H * (0.0042 - f * 0.0016);
      ctx.beginPath();
      ctx.moveTo(bx - side * H * 0.005, by + H * 0.004);
      ctx.lineTo(bx + side * H * 0.007, by - H * 0.003);
      ctx.stroke();
    }
  };
  drawBrow(-1);
  drawBrow(1);

  // Realistic human eyes (natural proportions, warm sclera shadow under upper lid, detailed hazel-blue iris, crisp corneal catchlight)
  const drawEye = (cx, cy, side) => {
    const ew = H * 0.035;
    const eh = H * 0.0175;
    // Soft tear-duct pink at inner corner
    ctx.fillStyle = '#d4988a';
    ctx.beginPath();
    ctx.ellipse(cx - side * ew * 0.92, cy + eh * 0.1, ew * 0.22, eh * 0.42, 0, 0, TAU);
    ctx.fill();

    // Sclera with subtle upper-lid ambient shadow
    const scGrad = ctx.createLinearGradient(cx, cy - eh, cx, cy + eh);
    scGrad.addColorStop(0.0, '#c8c4be');
    scGrad.addColorStop(0.35, '#f2efe9');
    scGrad.addColorStop(1.0, '#e6e0d8');
    ctx.fillStyle = scGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, ew, eh, 0, 0, TAU);
    ctx.fill();

    // Detailed iris (limbal ring + radial ocean-hazel fibers)
    const ir = eh * 0.92;
    const ig = ctx.createRadialGradient(cx, cy, ir * 0.15, cx, cy, ir);
    ig.addColorStop(0.0, '#182228');
    ig.addColorStop(0.32, '#5a8a98');
    ig.addColorStop(0.68, '#467486');
    ig.addColorStop(0.88, '#2d4e5c');
    ig.addColorStop(1.0, '#1e323c');
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.arc(cx, cy, ir, 0, TAU);
    ctx.fill();

    // Subtle iris fibers
    ctx.strokeStyle = 'rgba(176, 212, 222, 0.28)';
    ctx.lineWidth = Math.max(1, H * 0.0014);
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * TAU;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * ir * 0.35, cy + Math.sin(ang) * ir * 0.35);
      ctx.lineTo(cx + Math.cos(ang) * ir * 0.85, cy + Math.sin(ang) * ir * 0.85);
      ctx.stroke();
    }

    // Pupil
    ctx.fillStyle = '#0e1216';
    ctx.beginPath();
    ctx.arc(cx, cy, ir * 0.40, 0, TAU);
    ctx.fill();

    // Crisp corneal catchlight + secondary horizon reflection
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.beginPath();
    ctx.arc(cx + ir * 0.30, cy - ir * 0.32, ir * 0.22, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(220,240,255,0.45)';
    ctx.beginPath();
    ctx.arc(cx - ir * 0.26, cy + ir * 0.26, ir * 0.11, 0, TAU);
    ctx.fill();

    // Upper lash line (dark brown-charcoal, thicker toward outer corner)
    ctx.strokeStyle = '#36271e';
    ctx.lineWidth = H * 0.0052;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - ew * 1.02, cy + eh * 0.12);
    ctx.quadraticCurveTo(cx, cy - eh * 1.25, cx + ew * 1.05, cy + eh * 0.05);
    ctx.stroke();

    // Soft lower lash rim & upper eyelid crease
    ctx.strokeStyle = 'rgba(118, 82, 66, 0.38)';
    ctx.lineWidth = H * 0.0022;
    ctx.beginPath();
    ctx.moveTo(cx - ew * 0.85, cy + eh * 0.65);
    ctx.quadraticCurveTo(cx, cy + eh * 1.15, cx + ew * 0.85, cy + eh * 0.58);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(128, 86, 66, 0.42)';
    ctx.lineWidth = H * 0.0024;
    ctx.beginPath();
    ctx.moveTo(cx - ew * 0.9, cy - eh * 1.15);
    ctx.quadraticCurveTo(cx, cy - eh * 1.95, cx + ew * 0.95, cy - eh * 1.1);
    ctx.stroke();

    // Glossy eye roughness
    rCtx.fillStyle = 'rgb(30,30,30)';
    rCtx.beginPath();
    rCtx.ellipse(cx, cy, ew, eh, 0, 0, TAU);
    rCtx.fill();
  };
  drawEye(H * 0.432, H * 0.486, -1);
  drawEye(H * 0.568, H * 0.486, 1);

  // Subtle nostrils
  ctx.fillStyle = 'rgba(124, 80, 62, 0.36)';
  ctx.beginPath();
  ctx.ellipse(H * 0.486, H * 0.590, H * 0.0068, H * 0.0036, -0.25, 0, TAU);
  ctx.ellipse(H * 0.514, H * 0.590, H * 0.0068, H * 0.0036, 0.25, 0, TAU);
  ctx.fill();

  // Natural sculpted warm-rose lips with subtle Cupid's bow and relaxed smile
  const lipGrad = ctx.createLinearGradient(0, H * 0.645, 0, H * 0.705);
  lipGrad.addColorStop(0.0, '#c67c72');
  lipGrad.addColorStop(0.45, '#d48c80');
  lipGrad.addColorStop(1.0, '#c2786e');
  ctx.fillStyle = lipGrad;
  ctx.beginPath();
  ctx.moveTo(H * 0.440, H * 0.668);
  ctx.quadraticCurveTo(H * 0.478, H * 0.648, H * 0.500, H * 0.658);
  ctx.quadraticCurveTo(H * 0.522, H * 0.648, H * 0.560, H * 0.668);
  ctx.quadraticCurveTo(H * 0.530, H * 0.702, H * 0.500, H * 0.702);
  ctx.quadraticCurveTo(H * 0.470, H * 0.702, H * 0.440, H * 0.668);
  ctx.fill();

  // Soft lip parting line + gentle lower-lip sheen
  ctx.strokeStyle = 'rgba(126, 66, 62, 0.52)';
  ctx.lineWidth = H * 0.0032;
  ctx.beginPath();
  ctx.moveTo(H * 0.442, H * 0.668);
  ctx.quadraticCurveTo(H * 0.500, H * 0.680, H * 0.558, H * 0.668);
  ctx.stroke();

  addSoftGlow(H * 0.500, H * 0.686, H * 0.032, H * 0.009, 'rgba(255,232,224,0.34)', 'rgba(255,232,224,0)');
  rCtx.fillStyle = 'rgb(96,96,96)';
  rCtx.beginPath();
  rCtx.ellipse(H * 0.500, H * 0.676, H * 0.058, H * 0.022, 0, 0, TAU);
  rCtx.fill();

  // Soft sunlit blonde hairline blend at top of head UV
  const hlGrad = ctx.createLinearGradient(0, 0, 0, H * 0.30);
  hlGrad.addColorStop(0.0, '#d8b672');
  hlGrad.addColorStop(0.68, '#d4b26e');
  hlGrad.addColorStop(1.0, 'rgba(212,178,110,0)');
  ctx.fillStyle = hlGrad;
  ctx.fillRect(0, 0, H, H * 0.30);

  // --- QUADRANT 2 (Top-Right: H..S, 0..H): SUNLIT MULTI-TONE BLONDE HAIR ---
  ctx.fillStyle = '#d5b26a';
  ctx.fillRect(H, 0, H, H);
  rCtx.fillStyle = 'rgb(118,118,118)';
  rCtx.fillRect(H, 0, H, H);

  for (let i = 0; i < (high ? 900 : 420); i++) {
    const x = H + rng() * H;
    const tone = rng();
    ctx.strokeStyle = tone > 0.68
      ? 'rgba(248, 228, 168, 0.56)' // sunlit champagne highlights
      : tone > 0.32
        ? 'rgba(210, 174, 102, 0.48)' // warm honey blonde
        : 'rgba(154, 118, 64, 0.44)'; // natural golden-brown roots/lowlights
    ctx.lineWidth = (high ? 1.5 : 1.0) + rng() * (high ? 2.8 : 1.6);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(
      x + (rng() - 0.5) * H * 0.06, H * 0.33,
      x + (rng() - 0.5) * H * 0.06, H * 0.66,
      x + (rng() - 0.5) * H * 0.03, H
    );
    ctx.stroke();
  }

  // --- QUADRANT 3 (Bottom-Left: 0..H, H..S): FIELD CLOTHES ---
  // Top half of Q3 (y: H..H*1.5): Sea-teal coastal conservation cotton t-shirt
  const shirtY = H;
  const shirtH = H * 0.5;
  ctx.fillStyle = '#3f7d82';
  ctx.fillRect(0, shirtY, H, shirtH);
  rCtx.fillStyle = 'rgb(220,220,220)';
  rCtx.fillRect(0, shirtY, H, H);

  // Subtle cotton heather knit weave
  for (let i = 0; i < (high ? 2400 : 800); i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(rng() * H, shirtY + rng() * shirtH, 2, 1);
  }
  // Tasteful plain cream sea-turtle silhouette emblem on shirt chest center (x=H*0.5, y=shirtY+shirtH*0.42)
  const tx = H * 0.50;
  const ty = shirtY + shirtH * 0.46;
  const ts = H * 0.055;
  ctx.fillStyle = 'rgba(238, 234, 222, 0.82)';
  ctx.beginPath();
  ctx.ellipse(tx, ty, ts * 0.58, ts * 0.74, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(tx, ty - ts * 0.90, ts * 0.24, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(tx - ts * 0.84, ty - ts * 0.30, ts * 0.48, ts * 0.18, -0.5, 0, TAU);
  ctx.ellipse(tx + ts * 0.84, ty - ts * 0.30, ts * 0.48, ts * 0.18, 0.5, 0, TAU);
  ctx.ellipse(tx - ts * 0.52, ty + ts * 0.62, ts * 0.28, ts * 0.13, 0.55, 0, TAU);
  ctx.ellipse(tx + ts * 0.52, ty + ts * 0.62, ts * 0.28, ts * 0.13, -0.55, 0, TAU);
  ctx.fill();

  // Bottom-Left of Q3 (x: 0..H*0.5, y: H*1.5..S): Sand-khaki woven field shorts
  const shortsY = H * 1.5;
  ctx.fillStyle = '#bca989';
  ctx.fillRect(0, shortsY, H * 0.5, H * 0.5);
  for (let i = 0; i < (high ? 1400 : 500); i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,250,240,0.05)' : 'rgba(60,48,32,0.05)';
    ctx.fillRect(rng() * H * 0.5, shortsY + rng() * H * 0.5, 2, 2);
  }
  // Subtle stitched hem & waistband accent
  ctx.strokeStyle = 'rgba(92,76,54,0.35)';
  ctx.lineWidth = Math.max(1, H * 0.004);
  ctx.strokeRect(2, shortsY + H * 0.04, H * 0.5 - 4, H * 0.42);

  // Bottom-Right of Q3 (x: H*0.5..H, y: H*1.5..S): Slate-navy cotton twill cap + dark trail sandal straps
  ctx.fillStyle = '#2e4e60';
  ctx.fillRect(H * 0.5, shortsY, H * 0.5, H * 0.32);
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(H * 0.5 + rng() * H * 0.5, shortsY + rng() * H * 0.32, 2, 1);
  }
  // Trail sandal dark leather/webbing (y: H*1.82..S)
  ctx.fillStyle = '#403832';
  ctx.fillRect(H * 0.5, H * 1.82, H * 0.5, H * 0.18);

  // --- QUADRANT 4 (Bottom-Right: H..S, H..S): FIELD PROPS ---
  // Wood (clipboard & nest stake): x H..H*1.5, y H..H*1.5
  ctx.fillStyle = '#a3784c';
  ctx.fillRect(H, H, H * 0.5, H * 0.5);
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,235,205,0.08)' : 'rgba(62,38,18,0.09)';
    ctx.fillRect(H + rng() * H * 0.5, H, 2, H * 0.5);
  }
  // Lined field data paper: x H*1.5..S, y H..H*1.5
  ctx.fillStyle = '#f2eee2';
  ctx.fillRect(H * 1.5, H, H * 0.5, H * 0.5);
  ctx.fillStyle = 'rgba(100,130,150,0.35)';
  for (let row = 0; row < 12; row++) {
    ctx.fillRect(H * 1.54, H + H * (0.06 + row * 0.036), H * 0.42, Math.max(1, H * 0.003));
  }
  // Charcoal camera & rubber mallet: x H..S, y H*1.5..S
  ctx.fillStyle = '#282c32';
  ctx.fillRect(H, H * 1.5, H, H * 0.5);
  rCtx.fillStyle = 'rgb(110,110,110)';
  rCtx.fillRect(H, H * 1.5, H, H * 0.5);

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = true;
  map.anisotropy = high ? 4 : 1;

  const roughnessMap = new THREE.CanvasTexture(rghCanvas);
  roughnessMap.flipY = true;

  return { map, roughnessMap };
}

// ---------------------------------------------------------------------------
// 2. Continuous SkinnedMesh Geometry Builder (zero seams across joints!)
// ---------------------------------------------------------------------------
class SkinnedBuilder {
  constructor() {
    this.pos = [];
    this.uv = [];
    this.sIdx = [];
    this.sWgt = [];
    this.idx = [];
    this.vCount = 0;
  }

  addVert(x, y, z, u, v, b0, w0, b1 = 0, w1 = 0, b2 = 0, w2 = 0, b3 = 0, w3 = 0) {
    const sum = w0 + w1 + w2 + w3;
    const inv = sum > 1e-6 ? 1.0 / sum : 1.0;
    this.pos.push(x, y, z);
    this.uv.push(u, v);
    this.sIdx.push(b0, b1, b2, b3);
    this.sWgt.push(w0 * inv, w1 * inv, w2 * inv, w3 * inv);
    return this.vCount++;
  }

  addTri(a, b, c) {
    this.idx.push(a, b, c);
  }

  addQuad(a, b, c, d) {
    this.idx.push(a, b, c, a, c, d);
  }

  // Loft a closed continuous tube from an array of rings:
  // ring = { pts: [[x,y,z,u,v], ...], weights: [b0,w0,b1,w1,b2,w2,b3,w3] }
  addLoft(rings, flip = false) {
    const nR = rings.length;
    const nC = rings[0].pts.length;
    const base = this.vCount;
    for (let r = 0; r < nR; r++) {
      const ring = rings[r];
      const w = ring.weights;
      for (let c = 0; c < nC; c++) {
        const p = ring.pts[c];
        this.addVert(p[0], p[1], p[2], p[3], p[4], w[0], w[1], w[2] || 0, w[3] || 0, w[4] || 0, w[5] || 0, w[6] || 0, w[7] || 0);
      }
    }
    for (let r = 0; r < nR - 1; r++) {
      for (let c = 0; c < nC - 1; c++) {
        const a = base + r * nC + c;
        const b = a + 1;
        const d = a + nC;
        const e = d + 1;
        if (flip) this.addQuad(a, d, e, b);
        else this.addQuad(a, b, e, d);
      }
    }
  }

  toGeometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.sIdx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sWgt, 4));
    geo.setIndex(this.idx);
    geo.computeVertexNormals();
    return geo;
  }
}

// Helper UV mappers into the 4 quadrants of the shared atlas
// Face/Skin: u in [0.02..0.48], v in [0.52..0.98]
const uvSkin = (u, v) => [0.04 + u * 0.08, 0.55 + v * 0.08]; // clean warm skin patch
const uvFace = (u, v) => [u * 0.5, 0.5 + v * 0.5];
const uvHair = (u, v) => [0.51 + u * 0.48, 0.51 + v * 0.48];
const uvShirt = (u, v) => [0.01 + u * 0.48, 0.255 + v * 0.24];
const uvShorts = (u, v) => [0.01 + u * 0.23, 0.01 + v * 0.23];
const uvCap = (u, v) => [0.26 + u * 0.23, 0.10 + v * 0.14];
const uvSandal = (u, v) => [0.26 + u * 0.23, 0.01 + v * 0.07];

function buildContinuousCharacterGeometry(high) {
  const b = new SkinnedBuilder();
  const segT = high ? 24 : 14;
  const segL = high ? 16 : 10;
  const segH = high ? 28 : 16;

  // -------------------------------------------------------------------------
  // A. CONTINUOUS PELVIS -> SHORTS -> TORSO -> SHOULDERS -> NECK -> HEAD
  // -------------------------------------------------------------------------
  // 1) Pelvis & Field Shorts (continuous waist to upper thigh openings)
  const pelvisRings = [
    { y: 0.83, rx: 0.155, rz: 0.108, w: [B_HIPS, 1.0] },
    { y: 0.88, rx: 0.168, rz: 0.118, w: [B_HIPS, 1.0] },
    { y: 0.94, rx: 0.164, rz: 0.115, w: [B_HIPS, 0.85, B_SPINE, 0.15] },
    { y: 1.00, rx: 0.146, rz: 0.102, w: [B_HIPS, 0.55, B_SPINE, 0.45] },
  ];
  const pLoft = pelvisRings.map((rn, ri) => {
    const pts = [];
    const vt = ri / (pelvisRings.length - 1);
    for (let c = 0; c <= segT; c++) {
      const ut = c / segT;
      const ang = (ut - 0.5) * TAU;
      const x = Math.sin(ang) * rn.rx;
      // Natural hip/glute fullness in back (-Z)
      const back = Math.max(0, -Math.cos(ang));
      const z = Math.cos(ang) * rn.rz - (ri === 1 ? back * back * 0.022 : 0);
      const [u, v] = uvShorts(ut, vt);
      pts.push([x, rn.y, z, u, v]);
    }
    return { pts, weights: rn.w };
  });
  b.addLoft(pLoft);

  // 2) Continuous Volunteer Shirt Torso (waist -> ribcage -> bust -> shoulders -> collar)
  const torsoRings = [
    { y: 0.97, rx: 0.148, rz: 0.104, bust: 0.000, w: [B_HIPS, 0.65, B_SPINE, 0.35] },
    { y: 1.04, rx: 0.132, rz: 0.095, bust: 0.000, w: [B_SPINE, 0.85, B_HIPS, 0.15] },
    { y: 1.12, rx: 0.138, rz: 0.102, bust: 0.008, w: [B_SPINE, 0.45, B_CHEST, 0.55] },
    { y: 1.20, rx: 0.150, rz: 0.112, bust: 0.026, w: [B_CHEST, 0.90, B_SPINE, 0.10] },
    { y: 1.28, rx: 0.162, rz: 0.108, bust: 0.022, w: [B_CHEST, 1.0] },
    { y: 1.34, rx: 0.174, rz: 0.092, bust: 0.005, w: [B_CHEST, 0.85, B_NECK, 0.15] },
    { y: 1.385, rx: 0.115, rz: 0.072, bust: 0.000, w: [B_CHEST, 0.55, B_NECK, 0.45] },
    { y: 1.402, rx: 0.062, rz: 0.058, bust: 0.000, w: [B_NECK, 0.85, B_CHEST, 0.15] },
  ];
  const tLoft = torsoRings.map((rn, ri) => {
    const pts = [];
    const vt = ri / (torsoRings.length - 1);
    for (let c = 0; c <= segT; c++) {
      const ut = c / segT;
      const ang = (ut - 0.5) * TAU; // ut=0.5 is +Z front center
      const sx = Math.sin(ang);
      const cz = Math.cos(ang);
      const front = Math.max(0, cz);
      const x = sx * rn.rx;
      const z = cz * rn.rz + front * front * rn.bust;
      const [u, v] = uvShirt(ut, vt);
      pts.push([x, rn.y, z, u, v]);
    }
    return { pts, weights: rn.w };
  });
  b.addLoft(tLoft);

  // 3) Continuous Neck -> Sculpted Natural Late-Twenties Face & Head
  const neckRings = [
    { y: 1.382, rx: 0.056, rz: 0.054, zOff: 0.002, w: [B_CHEST, 0.5, B_NECK, 0.5] },
    { y: 1.420, rx: 0.047, rz: 0.047, zOff: 0.005, w: [B_NECK, 0.85, B_HEAD, 0.15] },
    { y: 1.455, rx: 0.046, rz: 0.048, zOff: 0.007, w: [B_NECK, 0.45, B_HEAD, 0.55] },
    { y: 1.480, rx: 0.049, rz: 0.052, zOff: 0.006, w: [B_HEAD, 0.90, B_NECK, 0.10] },
  ];
  const nLoft = neckRings.map((rn, ri) => {
    const pts = [];
    const vt = ri / (neckRings.length - 1);
    for (let c = 0; c <= segL; c++) {
      const ut = c / segL;
      const ang = (ut - 0.5) * TAU;
      const x = Math.sin(ang) * rn.rx;
      const z = Math.cos(ang) * rn.rz + rn.zOff;
      const [u, v] = uvSkin(ut, vt);
      pts.push([x, rn.y, z, u, v]);
    }
    return { pts, weights: rn.w };
  });
  b.addLoft(nLoft);

  // Sculpted Female Head (center at y=1.548, z=0.012; soft natural oval jawline, cheekbones, nose, eye sockets, lips)
  const headRows = high ? 24 : 14;
  const hCenterY = 1.548;
  const hCenterZ = 0.012;
  const headLoft = [];
  for (let r = 0; r <= headRows; r++) {
    const phi = (r / headRows) * Math.PI; // 0 = crown (+Y), PI = chin/base (-Y)
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const pts = [];
    const headW = r >= headRows - 2 ? [B_HEAD, 0.85, B_NECK, 0.15] : [B_HEAD, 1.0];

    for (let c = 0; c <= segH; c++) {
      const ut = c / segH;
      const theta = (ut - 0.5) * TAU; // ut=0.5 faces +Z
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Soft natural late-twenties oval cranial proportions
      let lx = sinP * sinT * 0.079;
      let ly = cosP * 0.104;
      let lz = sinP * cosT * 0.094;

      // Gentle feminine jaw taper (soft oval, never pointy)
      if (ly < 0) {
        const lower = clamp(-ly / 0.104, 0, 1);
        const jawTaper = 1.0 - smoothstep(0.08, 0.96, lower) * 0.27;
        lx *= jawTaper;
        if (lz > 0) {
          const chin = Math.exp(-Math.pow(lx / 0.030, 2) - Math.pow((ly + 0.084) / 0.022, 2));
          lz += chin * 0.012;
        } else {
          lz *= 1.0 - lower * 0.28;
        }
      }

      // Sculpted facial features on front (+Z)
      if (lz > 0.03) {
        const noseBridge = Math.exp(-Math.pow(lx / 0.0095, 2) - Math.pow((ly + 0.002) / 0.023, 2));
        const noseTip = Math.exp(-Math.pow(lx / 0.0115, 2) - Math.pow((ly + 0.017) / 0.0115, 2));
        lz += noseBridge * 0.010 + noseTip * 0.014;

        const wingL = Math.exp(-Math.pow((lx + 0.0125) / 0.007, 2) - Math.pow((ly + 0.020) / 0.0065, 2));
        const wingR = Math.exp(-Math.pow((lx - 0.0125) / 0.007, 2) - Math.pow((ly + 0.020) / 0.0065, 2));
        lz += (wingL + wingR) * 0.0045;

        const cheekL = Math.exp(-Math.pow((lx + 0.041) / 0.025, 2) - Math.pow((ly + 0.014) / 0.022, 2));
        const cheekR = Math.exp(-Math.pow((lx - 0.041) / 0.025, 2) - Math.pow((ly + 0.014) / 0.022, 2));
        lz += (cheekL + cheekR) * 0.008;

        const eyeL = Math.exp(-Math.pow((lx + 0.029) / 0.016, 2) - Math.pow((ly - 0.005) / 0.012, 2));
        const eyeR = Math.exp(-Math.pow((lx - 0.029) / 0.016, 2) - Math.pow((ly - 0.005) / 0.012, 2));
        lz -= (eyeL + eyeR) * 0.006;

        const brow = Math.exp(-Math.pow(lx / 0.045, 2) - Math.pow((ly - 0.022) / 0.010, 2));
        lz += brow * 0.0038;

        const lipUp = Math.exp(-Math.pow(lx / 0.022, 2) - Math.pow((ly + 0.040) / 0.007, 2));
        const lipLo = Math.exp(-Math.pow(lx / 0.020, 2) - Math.pow((ly + 0.048) / 0.008, 2));
        lz += (lipUp * 0.006 + lipLo * 0.007);
      }

      const [u, v] = uvFace(ut, 1.0 - r / headRows);
      pts.push([lx, hCenterY + ly, hCenterZ + lz, u, v]);
    }
    headLoft.push({ pts, weights: headW });
  }
  b.addLoft(headLoft, true);

  // Subtle sculpted ears
  for (const side of [-1, 1]) {
    const earRows = 5;
    const earSegs = 8;
    const eLoft = [];
    for (let r = 0; r <= earRows; r++) {
      const f = r / earRows;
      const rad = Math.sin(f * Math.PI) * 0.013 + 0.002;
      const pts = [];
      for (let c = 0; c <= earSegs; c++) {
        const ang = (c / earSegs) * TAU;
        const ex = side * (0.073 + Math.sin(f * Math.PI) * 0.010);
        const ey = hCenterY - 0.006 + Math.cos(ang) * rad * 1.4;
        const ez = hCenterZ - 0.006 + Math.sin(ang) * rad * 0.8;
        const [u, v] = uvSkin(0.5, 0.5);
        pts.push([ex, ey, ez, u, v]);
      }
      eLoft.push({ pts, weights: [B_HEAD, 1.0] });
    }
    b.addLoft(eLoft, false);
  }

  // -------------------------------------------------------------------------
  // B. CONTINUOUS ARMS (SHOULDER DELTOID -> SLEEVE -> BICEP -> ELBOW -> FOREARM -> WRIST -> PALM + 5 FINGERS)
  //    Outward-facing CCW winding (flip=false for downward-Y, cos/sin rings)
  // -------------------------------------------------------------------------
  const buildContinuousArm = (side) => {
    const bClav = side < 0 ? B_CLAV_L : B_CLAV_R;
    const bU = side < 0 ? B_UARM_L : B_UARM_R;
    const bF = side < 0 ? B_FARM_L : B_FARM_R;
    const bH = side < 0 ? B_HAND_L : B_HAND_R;
    const bFg = side < 0 ? B_FING_L : B_FING_R;
    const ax = side * 0.170;

    // 1) Seamless shirt short-sleeve + rounded deltoid flare closed cleanly inside torso chest/clavicle
    const sleeveRings = [
      { x: side * 0.088, y: 1.355, rx: 0.014, rz: 0.018, tilt: side * 0.50, w: [B_CHEST, 0.90, bClav, 0.10] },
      { x: side * 0.125, y: 1.368, rx: 0.048, rz: 0.060, tilt: side * 0.42, w: [B_CHEST, 0.65, bClav, 0.35] },
      { x: side * 0.156, y: 1.362, rx: 0.056, rz: 0.060, tilt: side * 0.22, w: [B_CHEST, 0.28, bClav, 0.42, bU, 0.30] },
      { x: side * 0.172, y: 1.342, rx: 0.056, rz: 0.057, tilt: side * 0.05, w: [bClav, 0.30, bU, 0.70] },
      { x: side * 0.173, y: 1.298, rx: 0.052, rz: 0.052, tilt: 0, w: [bU, 0.92, bClav, 0.08] },
      { x: side * 0.171, y: 1.245, rx: 0.049, rz: 0.049, tilt: 0, w: [bU, 1.0] },
      { x: side * 0.170, y: 1.244, rx: 0.041, rz: 0.041, tilt: 0, w: [bU, 1.0] },
    ];
    const sLoft = sleeveRings.map((rn, ri) => {
      const pts = [];
      const vt = ri / (sleeveRings.length - 1);
      for (let c = 0; c <= segL; c++) {
        const ut = c / segL;
        const ang = ut * TAU;
        const lx = Math.cos(ang) * rn.rx;
        const lz = Math.sin(ang) * rn.rz;
        const ly = -lx * rn.tilt * 0.32;
        const [u, v] = uvShirt(ut * 0.25, 0.15 + vt * 0.4);
        pts.push([rn.x + lx, rn.y + ly, lz, u, v]);
      }
      return { pts, weights: rn.w };
    });
    b.addLoft(sLoft, false);

    // 2) Continuous seamless arm skin from inside sleeve (y=1.28) through ELBOW (y=1.080) to WRIST (y=0.840)
    const armSpec = [
      [1.280, 0.042, 0.042, 1.00, 0.00, 0.00],
      [1.220, 0.039, 0.040, 1.00, 0.00, 0.00],
      [1.150, 0.036, 0.037, 0.96, 0.04, 0.00],
      [1.110, 0.035, 0.036, 0.80, 0.20, 0.00],
      [1.080, 0.034, 0.036, 0.50, 0.50, 0.00],
      [1.050, 0.035, 0.036, 0.20, 0.80, 0.00],
      [1.000, 0.035, 0.035, 0.04, 0.96, 0.00],
      [0.930, 0.029, 0.029, 0.00, 1.00, 0.00],
      [0.870, 0.023, 0.022, 0.00, 0.85, 0.15],
      [0.842, 0.022, 0.019, 0.00, 0.45, 0.55],
      [0.822, 0.028, 0.015, 0.00, 0.10, 0.90],
      [0.785, 0.034, 0.014, 0.00, 0.00, 1.00],
      [0.766, 0.031, 0.012, 0.00, 0.00, 0.80],
    ];
    const aLoft = armSpec.map((sp, ri) => {
      const [y, rx, rz, wu, wf, wh] = sp;
      const pts = [];
      const vt = ri / (armSpec.length - 1);
      for (let c = 0; c <= segL; c++) {
        const ut = c / segL;
        const ang = ut * TAU;
        const x = ax + Math.cos(ang) * rx;
        const z = Math.sin(ang) * rz;
        const [u, v] = uvSkin(ut, vt);
        pts.push([x, y, z, u, v]);
      }
      const w = [];
      if (wu > 0) w.push(bU, wu);
      if (wf > 0) w.push(bF, wf);
      if (wh > 0) w.push(bH, wh);
      if (ri === armSpec.length - 1) w.push(bFg, 0.20);
      return { pts, weights: w };
    });
    b.addLoft(aLoft, false);

    // 3) Five sculpted natural fingers + thumb smoothly rooted into palm
    const fSegs = high ? 8 : 5;
    const fingerSpecs = [
      [-side * 0.022, 0.002, 0.066, 0.0068],
      [-side * 0.007, 0.003, 0.072, 0.0070],
      [side * 0.008, 0.002, 0.067, 0.0066],
      [side * 0.022, 0.000, 0.054, 0.0058],
    ];
    for (let fi = 0; fi < fingerSpecs.length; fi++) {
      const [fx, fz, flen, frad] = fingerSpecs[fi];
      const fRings = [
        [0.00, frad * 1.05, [bH, 0.55, bFg, 0.45]],
        [0.25, frad * 0.96, [bFg, 1.0]],
        [0.62, frad * 0.86, [bFg, 1.0]],
        [0.92, frad * 0.72, [bFg, 1.0]],
        [1.00, 0.001, [bFg, 1.0]],
      ];
      const fLoft = fRings.map(([t, r, w]) => {
        const pts = [];
        for (let c = 0; c <= fSegs; c++) {
          const ang = (c / fSegs) * TAU;
          const [u, v] = uvSkin(0.5, 0.5);
          pts.push([ax + fx + Math.cos(ang) * r, 0.770 - t * flen, fz + Math.sin(ang) * r, u, v]);
        }
        return { pts, weights: w };
      });
      b.addLoft(fLoft, false);
    }

    // Natural opposable thumb
    const thRings = [
      [0.00, 0.010, [bH, 1.0]],
      [0.35, 0.0085, [bH, 0.55, bFg, 0.45]],
      [0.78, 0.0072, [bH, 0.35, bFg, 0.65]],
      [1.00, 0.001, [bH, 0.35, bFg, 0.65]],
    ];
    const thLoft = thRings.map(([t, r, w]) => {
      const pts = [];
      const cx = ax - side * (0.026 + t * 0.022);
      const cy = 0.806 - t * 0.044;
      const cz = 0.008 + t * 0.020;
      for (let c = 0; c <= fSegs; c++) {
        const ang = (c / fSegs) * TAU;
        const [u, v] = uvSkin(0.5, 0.5);
        pts.push([cx + Math.cos(ang) * r, cy, cz + Math.sin(ang) * r, u, v]);
      }
      return { pts, weights: w };
    });
    b.addLoft(thLoft, false);
  };
  buildContinuousArm(-1);
  buildContinuousArm(1);

  // -------------------------------------------------------------------------
  // C. CONTINUOUS LEGS (SHORTS LEG -> THIGH -> KNEE -> CALF -> ANKLE -> FOOT + TRAIL SANDAL)
  //    Outward-facing CCW winding (flip=false)
  // -------------------------------------------------------------------------
  const buildContinuousLeg = (side) => {
    const bT = side < 0 ? B_THIGH_L : B_THIGH_R;
    const bS = side < 0 ? B_SHIN_L : B_SHIN_R;
    const bF = side < 0 ? B_FOOT_L : B_FOOT_R;
    const lx = side * 0.092;

    // 1) Khaki field shorts leg cuff tucked smoothly inside pelvis hip curve (zero outer-hip notch)
    const shRings = [
      { y: 0.915, rx: 0.072, rz: 0.086, w: [B_HIPS, 0.72, bT, 0.28] },
      { y: 0.855, rx: 0.076, rz: 0.086, w: [B_HIPS, 0.28, bT, 0.72] },
      { y: 0.790, rx: 0.078, rz: 0.082, w: [bT, 0.96, B_HIPS, 0.04] },
      { y: 0.728, rx: 0.076, rz: 0.078, w: [bT, 1.0] },
      { y: 0.727, rx: 0.067, rz: 0.069, w: [bT, 1.0] },
    ];
    const shLoft = shRings.map((rn, ri) => {
      const pts = [];
      const vt = ri / (shRings.length - 1);
      for (let c = 0; c <= segL; c++) {
        const ut = c / segL;
        const ang = ut * TAU;
        const [u, v] = uvShorts(ut, vt);
        pts.push([lx + Math.cos(ang) * rn.rx, rn.y, Math.sin(ang) * rn.rz, u, v]);
      }
      return { pts, weights: rn.w };
    });
    b.addLoft(shLoft, false);

    // 2) Continuous seamless leg skin from inside shorts (y=0.77) through KNEE (y=0.470) to ANKLE (y=0.060)
    const legSpec = [
      [0.770, 0.068, 0.071, 0.000, 1.00, 0.00, 0.00],
      [0.680, 0.064, 0.067, 0.002, 1.00, 0.00, 0.00],
      [0.575, 0.055, 0.058, 0.004, 0.96, 0.04, 0.00],
      [0.510, 0.049, 0.052, 0.006, 0.80, 0.20, 0.00],
      [0.470, 0.047, 0.050, 0.008, 0.50, 0.50, 0.00],
      [0.430, 0.046, 0.049, 0.003, 0.20, 0.80, 0.00],
      [0.350, 0.050, 0.053, -0.008, 0.04, 0.96, 0.00],
      [0.240, 0.043, 0.045, -0.005, 0.00, 1.00, 0.00],
      [0.130, 0.032, 0.034, -0.002, 0.00, 0.92, 0.08],
      [0.070, 0.031, 0.036, 0.002, 0.00, 0.55, 0.45],
      [0.032, 0.034, 0.050, 0.015, 0.00, 0.12, 0.88],
    ];
    const lLoft = legSpec.map((sp, ri) => {
      const [y, rx, rz, zOff, wt, ws, wf] = sp;
      const pts = [];
      const vt = ri / (legSpec.length - 1);
      for (let c = 0; c <= segL; c++) {
        const ut = c / segL;
        const ang = ut * TAU;
        const [u, v] = uvSkin(ut, vt);
        pts.push([lx + Math.cos(ang) * rx, y, zOff + Math.sin(ang) * rz, u, v]);
      }
      const w = [];
      if (wt > 0) w.push(bT, wt);
      if (ws > 0) w.push(bS, ws);
      if (wf > 0) w.push(bF, wf);
      return { pts, weights: w };
    });
    b.addLoft(lLoft, false);

    // 3) Anatomical barefoot instep + toes resting on a sleek coastal trail sandal sole (sole bottom at y = 0.0)
    const footRings = [
      [-0.045, 0.024, 0.028, 0.016],
      [0.010, 0.034, 0.036, 0.026],
      [0.085, 0.028, 0.039, 0.018],
      [0.138, 0.020, 0.035, 0.011],
      [0.158, 0.014, 0.004, 0.002],
    ];
    const fLoft = footRings.map(([z, yc, rx, ry]) => {
      const pts = [];
      for (let c = 0; c <= 10; c++) {
        const ang = (c / 10) * TAU;
        const [u, v] = uvSkin(0.5, 0.5);
        pts.push([lx + Math.cos(ang) * rx, Math.max(0.012, yc + Math.sin(ang) * ry), z, u, v]);
      }
      return { pts, weights: [bF, 1.0] };
    });
    b.addLoft(fLoft, true);

    // Coastal trail sandal sole (y = 0.000 .. 0.014) + front strap
    const soleRings = [
      [-0.052, 0.032],
      [0.010, 0.039],
      [0.095, 0.043],
      [0.155, 0.038],
      [0.172, 0.006],
    ];
    const soleLoft = soleRings.map(([z, rx]) => {
      const pts = [];
      for (let c = 0; c <= 10; c++) {
        const ang = (c / 10) * TAU;
        const [u, v] = uvSandal(0.5, 0.5);
        pts.push([lx + Math.cos(ang) * rx, 0.007 + Math.sin(ang) * 0.007, z, u, v]);
      }
      return { pts, weights: [bF, 1.0] };
    });
    b.addLoft(soleLoft, true);

    const strapRings = [
      [0.065, 0.041, 0.021],
      [0.098, 0.041, 0.019],
    ];
    const strapLoft = strapRings.map(([z, rx, ry]) => {
      const pts = [];
      for (let c = 0; c <= 10; c++) {
        const ang = (c / 10) * TAU;
        const [u, v] = uvSandal(0.5, 0.5);
        pts.push([lx + Math.cos(ang) * rx, 0.022 + Math.sin(ang) * ry, z, u, v]);
      }
      return { pts, weights: [bF, 1.0] };
    });
    b.addLoft(strapLoft, true);
  };
  buildContinuousLeg(-1);
  buildContinuousLeg(1);

  // -------------------------------------------------------------------------
  // D. NATURAL LAYERED BLONDE HAIR + ARTICULATED PONYTAIL + BASEBALL CAP
  // -------------------------------------------------------------------------
  // 1) Scalp & nape blonde hair mass tucked cleanly beneath cap crown
  const hCapRows = high ? 12 : 7;
  const hCapSegs = high ? 20 : 12;
  const hairShell = [];
  for (let r = 0; r <= hCapRows; r++) {
    const phi = (r / hCapRows) * Math.PI * 0.72;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const pts = [];
    for (let c = 0; c <= hCapSegs; c++) {
      const ut = c / hCapSegs;
      const theta = (ut - 0.5) * TAU;
      const frontMask = Math.max(0, Math.cos(theta));
      const yLift = frontMask * 0.024;
      const lx = sinP * Math.sin(theta) * 0.083;
      const ly = cosP * 0.103 + yLift;
      const lz = sinP * Math.cos(theta) * 0.096 - 0.007;
      const [u, v] = uvHair(ut, r / hCapRows);
      pts.push([lx, hCenterY + ly, hCenterZ + lz, u, v]);
    }
    hairShell.push({ pts, weights: [B_HEAD, 1.0] });
  }
  b.addLoft(hairShell, true);

  // 2) Soft curved blonde face-framing locks tucked naturally along temples and behind ears
  for (const side of [-1, 1]) {
    const lockPts = [
      [side * 0.068, hCenterY + 0.042, hCenterZ + 0.040, 0.013, 0.009],
      [side * 0.078, hCenterY + 0.012, hCenterZ + 0.028, 0.012, 0.008],
      [side * 0.080, hCenterY - 0.022, hCenterZ + 0.010, 0.010, 0.007],
      [side * 0.072, hCenterY - 0.056, hCenterZ - 0.006, 0.007, 0.005],
      [side * 0.062, hCenterY - 0.082, hCenterZ - 0.012, 0.002, 0.002],
    ];
    const lLoft = lockPts.map(([cx, cy, cz, rx, rz], ri) => {
      const pts = [];
      const vt = ri / (lockPts.length - 1);
      for (let c = 0; c <= 8; c++) {
        const ut = c / 8;
        const ang = ut * TAU;
        const [u, v] = uvHair(ut, vt);
        pts.push([cx + Math.cos(ang) * rx, cy, cz + Math.sin(ang) * rz, u, v]);
      }
      return { pts, weights: [B_HEAD, 1.0] };
    });
    b.addLoft(lLoft, false);
  }

  // 3) Lush articulated blonde ponytail pulled through cap back
  const ponySpec = [
    [1.515, -0.082, 0.018, 0.018, 0.85, 0.15, 0.00],
    [1.495, -0.108, 0.030, 0.028, 0.15, 0.85, 0.00],
    [1.440, -0.122, 0.036, 0.032, 0.00, 0.90, 0.10],
    [1.375, -0.120, 0.032, 0.028, 0.00, 0.50, 0.50],
    [1.300, -0.114, 0.024, 0.021, 0.00, 0.15, 0.85],
    [1.225, -0.118, 0.012, 0.011, 0.00, 0.00, 1.00],
    [1.190, -0.122, 0.002, 0.002, 0.00, 0.00, 1.00],
  ];
  const pSegs = high ? 12 : 7;
  const ponyLoft = ponySpec.map(([y, z, rx, rz, wh, w1, w2], ri) => {
    const pts = [];
    const vt = ri / (ponySpec.length - 1);
    for (let c = 0; c <= pSegs; c++) {
      const ut = c / pSegs;
      const ang = ut * TAU;
      const wave = Math.sin(vt * Math.PI * 2.0) * 0.006;
      const [u, v] = uvHair(ut, vt);
      pts.push([Math.cos(ang) * rx + wave, y, z + Math.sin(ang) * rz, u, v]);
    }
    const w = [];
    if (wh > 0) w.push(B_HEAD, wh);
    if (w1 > 0) w.push(B_PONY1, w1);
    if (w2 > 0) w.push(B_PONY2, w2);
    return { pts, weights: w };
  });
  b.addLoft(ponyLoft, false);

  // 4) Coastal Volunteer Baseball Cap (covers scalp crown cleanly with zero hair poke-through)
  const capTilt = -0.15;
  const cCos = Math.cos(capTilt);
  const cSin = Math.sin(capTilt);
  const rotCap = (x, y, z) => {
    const ry = y * cCos - z * cSin;
    const rz = y * cSin + z * cCos;
    return [x, hCenterY + 0.022 + ry, hCenterZ - 0.004 + rz];
  };

  const capRows = high ? 9 : 5;
  const capSegs = high ? 20 : 12;
  const capLoft = [];
  for (let r = 0; r <= capRows; r++) {
    const phi = (r / capRows) * Math.PI * 0.54;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const pts = [];
    for (let c = 0; c <= capSegs; c++) {
      const ut = c / capSegs;
      const theta = (ut - 0.5) * TAU;
      const lx = sinP * Math.sin(theta) * 0.091;
      const ly = cosP * 0.114;
      const lz = sinP * Math.cos(theta) * 0.108;
      const [wx, wy, wz] = rotCap(lx, ly, lz);
      const [u, v] = uvCap(ut, r / capRows);
      pts.push([wx, wy, wz, u, v]);
    }
    capLoft.push({ pts, weights: [B_HEAD, 1.0] });
  }
  b.addLoft(capLoft, true);

  // Curved baseball cap brim (top + underside)
  const brimSegs = high ? 14 : 8;
  const brimLoft = [];
  for (let r = 0; r <= 3; r++) {
    const t = r / 3;
    const rad = 0.088 + t * 0.066;
    const yOff = 0.008 - t * 0.014;
    const pts = [];
    for (let c = 0; c <= brimSegs; c++) {
      const ut = c / brimSegs;
      const ang = (ut - 0.5) * Math.PI * 0.70;
      const arch = Math.cos(ang) * 0.010 * t;
      const lx = Math.sin(ang) * rad * 0.90;
      const lz = Math.cos(ang) * rad + 0.008;
      const [wx, wy, wz] = rotCap(lx, yOff + arch, lz);
      const [u, v] = uvCap(ut, t);
      pts.push([wx, wy, wz, u, v]);
    }
    brimLoft.push({ pts, weights: [B_HEAD, 1.0] });
  }
  b.addLoft(brimLoft, true);
  const brimUnder = brimLoft.map((rn) => ({
    pts: rn.pts.map((p) => [p[0], p[1] - 0.003, p[2], p[3], p[4]]),
    weights: rn.weights,
  }));
  b.addLoft(brimUnder, false);

  return b.toGeometry();
}

// ---------------------------------------------------------------------------
// 3. Shared-Atlas Prop Geometries (mapped into Quadrant 4 so zero extra materials!)
// ---------------------------------------------------------------------------
function mapBoxUV(geo, u0, v0, u1, v1) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, lerp(u0, u1, uv.getX(i)), lerp(v0, v1, uv.getY(i)));
  }
  return geo;
}

function mergeSimpleGeos(geos) {
  const pos = [];
  const nrm = [];
  const uv = [];
  const idx = [];
  let vOff = 0;
  for (let g = 0; g < geos.length; g++) {
    const src = geos[g];
    const p = src.attributes.position;
    const n = src.attributes.normal;
    const t = src.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(t.getX(i), t.getY(i));
    }
    if (src.index) {
      const ix = src.index;
      for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + vOff);
    } else {
      for (let i = 0; i < p.count; i++) idx.push(i + vOff);
    }
    vOff += p.count;
    src.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

// ---------------------------------------------------------------------------
// 4. Analytical 2-Bone Leg IK (guarantees zero foot sliding & grounded kneeling!)
//    Solves hipX, kneeX, ankleX in sagittal (Y-Z) plane for thigh=0.43, shin=0.41
// ---------------------------------------------------------------------------
function solveLegIK(hipY, hipZ, targetY, targetZ, footWorldPitch, out) {
  const L1 = 0.43;
  const L2 = 0.41;
  // Vector from hip to ankle target
  const dy = targetY - hipY; // negative (downward)
  const dz = targetZ - hipZ;
  const distSq = dy * dy + dz * dz;
  const maxD = L1 + L2 - 0.006;
  const minD = Math.abs(L1 - L2) + 0.02;
  const d = clamp(Math.sqrt(distSq), minD, maxD);

  // Law of cosines for knee bend angle (positive X rotation bends shin backward in Three.js -Y bone chain!)
  const cosK = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  const kneeBend = Math.PI - Math.acos(cosK); // 0 = straight, >0 = bent backward

  // Angle of hip-to-ankle vector relative to straight down (-Y)
  // Rotating (0, -1, 0) around +X by theta gives (0, -cos(theta), -sin(theta))
  // So forward (+Z) leg lift is NEGATIVE X rotation!
  const baseAng = Math.atan2(-dz, -dy); // negative when dz > 0 (forward)

  const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const hipOffset = Math.acos(cosA);

  // Hip rotates forward (more negative X) by hipOffset, then knee bends backward (+X) by kneeBend
  out.hipX = baseAng - hipOffset;
  out.kneeX = kneeBend;
  out.ankleX = footWorldPitch - (out.hipX + out.kneeX);
  return out;
}

// ---------------------------------------------------------------------------
// 5. Volunteer Class (Exact API Contract)
// ---------------------------------------------------------------------------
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

    this._rootGroup = null;
    this._skinnedMesh = null;
    this._bones = [];
    this._props = {};

    this._pos = new THREE.Vector3(0, 0, 0);
    this._yaw = 0;
    this._walkActive = false;
    this._walkFrom = new THREE.Vector3();
    this._walkTo = new THREE.Vector3();
    this._walkT0 = 0;
    this._walkDur = 0;
    this._walkDist = 0;
    this._walkYaw = 0;

    this._action = 'idle';
    this._actionT0 = 0;
    this._lookTarget = null;
    this._lookPos = new THREE.Vector3();
  }

  async load(tier = 'high') {
    const tId = typeof tier === 'string' ? tier : (tier && tier.id) || 'high';
    this._tier = tId === 'low' ? 'low' : 'high';
    const high = this._tier === 'high';

    this._clearMeshes();

    // 1. Single shared PBR atlas material (character + all props = 1 material!)
    const atlas = makeVolunteerAtlas(high);
    this._disposables.push(atlas.map, atlas.roughnessMap);

    const charMat = std(
      {
        map: atlas.map,
        roughnessMap: atlas.roughnessMap,
        roughness: 1.0,
        metalness: 0.0,
      },
      { key: high ? 'vol_v2_hi' : 'vol_v2_lo', caustics: 0.0, rim: 0.07 }
    );
    this._disposables.push(charMat);

    // 2. Build 24-bone THREE.Skeleton (real meters)
    const bones = [];
    for (let i = 0; i < 24; i++) bones.push(new THREE.Bone());

    bones[B_ROOT].position.set(0, 0, 0);
    bones[B_HIPS].position.set(0, 0.93, 0);
    bones[B_SPINE].position.set(0, 0.11, 0);
    bones[B_CHEST].position.set(0, 0.16, 0);
    bones[B_NECK].position.set(0, 0.18, 0.005);
    bones[B_HEAD].position.set(0, 0.10, 0.006);
    bones[B_PONY1].position.set(0, 0.04, -0.10);
    bones[B_PONY2].position.set(0, -0.15, -0.015);

    bones[B_CLAV_L].position.set(-0.055, 0.15, 0);
    bones[B_UARM_L].position.set(-0.115, -0.005, 0);
    bones[B_FARM_L].position.set(0, -0.265, 0);
    bones[B_HAND_L].position.set(0, -0.240, 0);
    bones[B_FING_L].position.set(0, -0.072, 0);

    bones[B_CLAV_R].position.set(0.055, 0.15, 0);
    bones[B_UARM_R].position.set(0.115, -0.005, 0);
    bones[B_FARM_R].position.set(0, -0.265, 0);
    bones[B_HAND_R].position.set(0, -0.240, 0);
    bones[B_FING_R].position.set(0, -0.072, 0);

    bones[B_THIGH_L].position.set(-0.092, -0.03, 0);
    bones[B_SHIN_L].position.set(0, -0.43, 0);
    bones[B_FOOT_L].position.set(0, -0.41, 0);

    bones[B_THIGH_R].position.set(0.092, -0.03, 0);
    bones[B_SHIN_R].position.set(0, -0.43, 0);
    bones[B_FOOT_R].position.set(0, -0.41, 0);

    // Hierarchy
    bones[B_ROOT].add(bones[B_HIPS]);
    bones[B_HIPS].add(bones[B_SPINE], bones[B_THIGH_L], bones[B_THIGH_R]);
    bones[B_SPINE].add(bones[B_CHEST]);
    bones[B_CHEST].add(bones[B_NECK], bones[B_CLAV_L], bones[B_CLAV_R]);
    bones[B_NECK].add(bones[B_HEAD]);
    bones[B_HEAD].add(bones[B_PONY1]);
    bones[B_PONY1].add(bones[B_PONY2]);

    bones[B_CLAV_L].add(bones[B_UARM_L]);
    bones[B_UARM_L].add(bones[B_FARM_L]);
    bones[B_FARM_L].add(bones[B_HAND_L]);
    bones[B_HAND_L].add(bones[B_FING_L]);

    bones[B_CLAV_R].add(bones[B_UARM_R]);
    bones[B_UARM_R].add(bones[B_FARM_R]);
    bones[B_FARM_R].add(bones[B_HAND_R]);
    bones[B_HAND_R].add(bones[B_FING_R]);

    bones[B_THIGH_L].add(bones[B_SHIN_L]);
    bones[B_SHIN_L].add(bones[B_FOOT_L]);

    bones[B_THIGH_R].add(bones[B_SHIN_R]);
    bones[B_SHIN_R].add(bones[B_FOOT_R]);

    // 3. Build ONE continuous SkinnedMesh for the entire character (1 draw call!)
    const charGeo = buildContinuousCharacterGeometry(high);
    this._disposables.push(charGeo);

    this._rootGroup = new THREE.Group();
    this._rootGroup.scale.setScalar(this.scale);
    this.object.add(this._rootGroup);

    this._skinnedMesh = new THREE.SkinnedMesh(charGeo, charMat);
    this._skinnedMesh.add(bones[B_ROOT]);
    const skeleton = new THREE.Skeleton(bones);
    this._skinnedMesh.bind(skeleton);
    this._skinnedMesh.frustumCulled = false;
    this._skinnedMesh.castShadow = high;
    this._skinnedMesh.receiveShadow = true;
    this._rootGroup.add(this._skinnedMesh);
    this._bones = bones;

    // 4. Pre-built merged field props attached to hand bones using the SAME atlas material
    //    (at most 2 props visible simultaneously -> 1 to 3 draw calls total without shadows!)
    // Clipboard + lined paper (1 mesh on handL)
    const clipBoardG = mapBoxUV(new THREE.BoxGeometry(0.22, 0.29, 0.011), 0.52, 0.26, 0.73, 0.48);
    const clipPaperG = mapBoxUV(new THREE.BoxGeometry(0.19, 0.25, 0.004), 0.76, 0.26, 0.98, 0.48);
    clipPaperG.translate(0, -0.008, 0.0075);
    const clipMetalG = mapBoxUV(new THREE.BoxGeometry(0.08, 0.025, 0.018), 0.52, 0.02, 0.72, 0.22);
    clipMetalG.translate(0, 0.125, 0.006);
    const clipboardGeo = mergeSimpleGeos([clipBoardG, clipPaperG, clipMetalG]);
    const clipboard = new THREE.Mesh(clipboardGeo, charMat);
    clipboard.position.set(0.05, -0.06, 0.05);
    clipboard.rotation.set(0.95, 0.25, -0.15);
    clipboard.castShadow = high;
    clipboard.visible = false;
    bones[B_HAND_L].add(clipboard);

    // Pen (1 mesh on handR)
    const penGeo = mapBoxUV(new THREE.CylinderGeometry(0.004, 0.0035, 0.135, 6), 0.52, 0.02, 0.72, 0.22);
    const pen = new THREE.Mesh(penGeo, charMat);
    pen.position.set(-0.015, -0.068, 0.032);
    pen.rotation.set(0.95, 0, 0.32);
    pen.visible = false;
    bones[B_HAND_R].add(pen);

    // Compact field camera (1 merged mesh on handR)
    const camBodyG = mapBoxUV(new THREE.BoxGeometry(0.115, 0.072, 0.052), 0.52, 0.02, 0.72, 0.22);
    const camLensG = mapBoxUV(new THREE.CylinderGeometry(0.024, 0.027, 0.048, 12), 0.52, 0.02, 0.72, 0.22);
    camLensG.rotateX(Math.PI * 0.5);
    camLensG.translate(0, 0, 0.042);
    const cameraGeo = mergeSimpleGeos([camBodyG, camLensG]);
    const cameraProp = new THREE.Mesh(cameraGeo, charMat);
    cameraProp.position.set(-0.055, -0.06, 0.055);
    cameraProp.rotation.set(0.25, 0.1, 0);
    cameraProp.castShadow = high;
    cameraProp.visible = false;
    bones[B_HAND_R].add(cameraProp);

    // Wooden nest stake (1 mesh on handL)
    const stakeGeo = mapBoxUV(new THREE.BoxGeometry(0.032, 0.58, 0.020), 0.52, 0.26, 0.73, 0.48);
    const stake = new THREE.Mesh(stakeGeo, charMat);
    stake.position.set(0.02, -0.06, 0.04);
    stake.rotation.set(1.38, 0, -0.18);
    stake.castShadow = high;
    stake.visible = false;
    bones[B_HAND_L].add(stake);

    // Rubber mallet (1 merged mesh on handR)
    const mHandleG = mapBoxUV(new THREE.CylinderGeometry(0.012, 0.014, 0.28, 7), 0.52, 0.26, 0.73, 0.48);
    const mHeadG = mapBoxUV(new THREE.CylinderGeometry(0.032, 0.032, 0.098, 10), 0.52, 0.02, 0.72, 0.22);
    mHeadG.rotateZ(Math.PI * 0.5);
    mHeadG.translate(0, 0.14, 0);
    const malletGeo = mergeSimpleGeos([mHandleG, mHeadG]);
    const mallet = new THREE.Mesh(malletGeo, charMat);
    mallet.position.set(0, -0.07, 0.04);
    mallet.rotation.set(1.25, 0, 0);
    mallet.castShadow = high;
    mallet.visible = false;
    bones[B_HAND_R].add(mallet);

    this._disposables.push(clipboardGeo, penGeo, cameraGeo, stakeGeo, malletGeo);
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
    const speed = 1.35 * this.scale;
    this._walkT0 = Number(t0) || 0;
    this._walkDist = dist;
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

    // 1. Evaluate closed-form locomotion & action state
    let curAction = this._action;
    let actAge = Math.max(0, t - this._actionT0);
    let busy = false;
    let distTraveledM = 0;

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
        distTraveledM = (this._walkDist * u) / Math.max(0.01, this.scale);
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

    // 2. Reset 24 bones to relaxed natural standing posture
    const b = this._bones;
    for (let i = 0; i < b.length; i++) b[i].rotation.set(0, 0, 0);
    b[B_HIPS].position.set(0, 0.93, 0);

    const breath = Math.sin(t * 1.9 + 0.4) * 0.012;
    b[B_SPINE].rotation.x = 0.02 + breath * 0.5;
    b[B_CHEST].rotation.x = 0.01 + breath;

    // Natural relaxed arms hanging gently at sides (no stiff T/A pose)
    b[B_CLAV_L].rotation.z = 0.03;
    b[B_UARM_L].rotation.set(0.04, 0.06, -0.09);
    b[B_FARM_L].rotation.set(-0.20, 0, 0);
    b[B_FING_L].rotation.set(0.28, 0, 0);

    b[B_CLAV_R].rotation.z = -0.03;
    b[B_UARM_R].rotation.set(0.04, -0.06, 0.09);
    b[B_FARM_R].rotation.set(-0.20, 0, 0);
    b[B_FING_R].rotation.set(0.28, 0, 0);

    // Hide props by default
    this._props.clipboard.visible = false;
    this._props.pen.visible = false;
    this._props.cameraProp.visible = false;
    this._props.stake.visible = false;
    this._props.mallet.visible = false;

    // Helper: grounded one-knee coastal kneel using exact 2-bone Leg IK
    // Left foot planted solidly forward at (y=0.06, z=+0.34), right knee resting on sand (y=0.045, z=-0.06)
    const applyKneelIK = (k) => {
      const hipY = lerp(0.93, 0.48, k);
      const hipZ = lerp(0.0, -0.04, k);
      b[B_HIPS].position.set(0, hipY, hipZ);

      // Left leg: front planted foot stays locked at y=0.06 (sole at y=0)
      solveLegIK(hipY - 0.03, hipZ, 0.06, lerp(0.0, 0.33, k), 0.0, _ikOut);
      b[B_THIGH_L].rotation.x = _ikOut.hipX;
      b[B_SHIN_L].rotation.x = _ikOut.kneeX;
      b[B_FOOT_L].rotation.x = _ikOut.ankleX;

      // Right leg: knee drops onto sand, lower shin trails back with toes resting on sand
      b[B_THIGH_R].rotation.x = lerp(0.0, 0.08, k);
      b[B_SHIN_R].rotation.x = lerp(0.04, 1.56, k);
      b[B_FOOT_R].rotation.x = lerp(0.0, 0.72, k);
    };

    // 3. Action choreography
    if (curAction === 'walk') {
      // Exact kinematic non-sliding walk cycle locked to distTraveledM!
      // Full 2-step cycle = 1.36 m (strideLen = 0.68 m per step).
      // During stance (u in [0..0.52]), foot moves backward in local Z at exact speed -v -> ZERO SLIDING!
      const strideLen = 0.68;
      const cycleLen = strideLen * 2.0;
      const cyclePhase = (distTraveledM / cycleLen) % 1.0;

      // Natural subtle vertical pelvis bob + hip sway
      const bob = Math.sin(cyclePhase * TAU * 2.0) * 0.022;
      const hipY = 0.905 + bob;
      b[B_HIPS].position.set(Math.sin(cyclePhase * TAU) * 0.018, hipY, 0);
      b[B_HIPS].rotation.y = Math.sin(cyclePhase * TAU) * 0.09;
      b[B_HIPS].rotation.z = Math.cos(cyclePhase * TAU) * 0.03;
      b[B_SPINE].rotation.y = -Math.sin(cyclePhase * TAU) * 0.06;
      b[B_CHEST].rotation.y = -Math.sin(cyclePhase * TAU) * 0.07;
      b[B_SPINE].rotation.x = 0.04;

      const evalFoot = (phaseOffset, bThigh, bShin, bFoot) => {
        const u = (cyclePhase + phaseOffset) % 1.0;
        const stanceEnd = 0.50;
        let fz = 0;
        let fy = 0.06;
        let pitch = 0;
        if (u < stanceEnd) {
          // Stance: planted solidly on y=0.06, moving linearly at exact speed -v -> ZERO SLIDING!
          const s = u / stanceEnd;
          fz = lerp(strideLen * 0.5, -strideLen * 0.5, s);
          fy = 0.06;
          pitch = s < 0.12 ? lerp(-0.16, 0.0, s / 0.12) : s > 0.82 ? lerp(0.0, 0.24, (s - 0.82) / 0.18) : 0.0;
        } else {
          // Swing: lifts smoothly over sand and swings forward
          const s = (u - stanceEnd) / (1.0 - stanceEnd);
          fz = lerp(-strideLen * 0.5, strideLen * 0.5, smoothstep(0.0, 1.0, s));
          fy = 0.06 + Math.sin(s * Math.PI) * 0.095;
          pitch = lerp(0.22, -0.16, s);
        }
        solveLegIK(hipY - 0.03, 0, fy, fz, pitch, _ikOut);
        bThigh.rotation.x = _ikOut.hipX;
        bShin.rotation.x = _ikOut.kneeX;
        bFoot.rotation.x = _ikOut.ankleX;
      };

      evalFoot(0.0, b[B_THIGH_L], b[B_SHIN_L], b[B_FOOT_L]);
      evalFoot(0.5, b[B_THIGH_R], b[B_SHIN_R], b[B_FOOT_R]);

      // Natural counter-swinging arms
      const swing = Math.sin(cyclePhase * TAU);
      b[B_UARM_L].rotation.x = swing * 0.36;
      b[B_FARM_L].rotation.x = -0.22 - Math.max(0, -swing) * 0.30;
      b[B_UARM_R].rotation.x = -swing * 0.36;
      b[B_FARM_R].rotation.x = -0.22 - Math.max(0, swing) * 0.30;
    } else if (curAction === 'idle') {
      // Relaxed natural contrapposto weight shift on right hip, soft grounded feet
      const sway = Math.sin(t * 0.75) * 0.02;
      b[B_HIPS].position.set(0.018 + sway * 0.4, 0.922, 0);
      b[B_HIPS].rotation.z = 0.038 + sway;
      b[B_SPINE].rotation.z = -0.025 - sway * 0.7;
      b[B_CHEST].rotation.z = -0.015;
      b[B_HEAD].rotation.y = Math.sin(t * 0.52) * 0.12;
      b[B_HEAD].rotation.x = Math.sin(t * 0.38 + 0.9) * 0.035;
      // Left knee gently relaxed forward while both soles stay planted at y=0
      solveLegIK(0.892, 0, 0.06, 0.05, 0, _ikOut);
      b[B_THIGH_L].rotation.x = _ikOut.hipX;
      b[B_SHIN_L].rotation.x = _ikOut.kneeX;
      b[B_FOOT_L].rotation.x = _ikOut.ankleX;
      solveLegIK(0.892, 0, 0.06, -0.02, 0, _ikOut);
      b[B_THIGH_R].rotation.x = _ikOut.hipX;
      b[B_SHIN_R].rotation.x = _ikOut.kneeX;
      b[B_FOOT_R].rotation.x = _ikOut.ankleX;
    } else if (curAction === 'kneel') {
      const k = smoothstep(0.0, 0.65, actAge);
      applyKneelIK(k);
      b[B_SPINE].rotation.x = lerp(0.02, 0.16, k) + breath;
      b[B_CHEST].rotation.x = lerp(0.01, 0.10, k);
      b[B_UARM_L].rotation.set(lerp(0.04, -0.42, k), 0.08, -0.08);
      b[B_FARM_L].rotation.x = lerp(-0.20, -0.54, k);
      b[B_UARM_R].rotation.set(lerp(0.04, -0.34, k), -0.08, 0.08);
      b[B_FARM_R].rotation.x = lerp(-0.20, -0.46, k);
    } else if (curAction === 'inspect') {
      const k = smoothstep(0.0, 0.5, actAge);
      applyKneelIK(k);
      b[B_SPINE].rotation.x = lerp(0.02, 0.28, k) + breath;
      b[B_CHEST].rotation.x = lerp(0.01, 0.18, k);
      b[B_NECK].rotation.x = 0.12;
      b[B_HEAD].rotation.x = 0.20 + Math.sin(t * 1.4) * 0.05;
      b[B_HEAD].rotation.y = Math.sin(t * 0.95) * 0.18;
      // Left arm rests clipboard naturally on left thigh
      b[B_UARM_L].rotation.set(-0.48, 0.16, -0.08);
      b[B_FARM_L].rotation.x = -0.82;
      // Right hand gently reaches toward nest rim
      b[B_UARM_R].rotation.set(-0.82 + Math.sin(t * 2.0) * 0.06, -0.20, 0.06);
      b[B_FARM_R].rotation.x = -0.52 + Math.cos(t * 2.0) * 0.10;
      this._props.clipboard.visible = true;
    } else if (curAction === 'write') {
      const scribble = Math.sin(t * 7.2);
      b[B_HIPS].position.set(0.012, 0.922, 0);
      b[B_SPINE].rotation.x = 0.07 + breath;
      b[B_CHEST].rotation.x = 0.06;
      b[B_NECK].rotation.x = 0.14;
      b[B_HEAD].rotation.x = 0.22 + Math.sin(t * 0.8) * 0.04;
      b[B_HEAD].rotation.y = -0.06;
      // Left arm cradles wooden clipboard naturally in front of torso
      b[B_UARM_L].rotation.set(-0.52, 0.26, -0.06);
      b[B_FARM_L].rotation.x = -1.26;
      b[B_FING_L].rotation.x = 0.85;
      // Right arm writes with pen directly on lined log sheet
      b[B_UARM_R].rotation.set(-0.58, -0.34, 0.05);
      b[B_FARM_R].rotation.x = -1.28 + scribble * 0.04;
      b[B_HAND_R].rotation.z = scribble * 0.12;
      b[B_FING_R].rotation.x = 0.95;
      this._props.clipboard.visible = true;
      this._props.pen.visible = true;
    } else if (curAction === 'photo') {
      const steady = Math.sin(t * 1.2) * 0.015;
      b[B_SPINE].rotation.x = 0.08 + steady;
      b[B_CHEST].rotation.x = 0.06;
      b[B_HEAD].rotation.x = 0.06;
      // Both elbows tucked naturally while hands cup camera cleanly at eye level
      b[B_CLAV_R].rotation.z = 0.04;
      b[B_UARM_R].rotation.set(-1.26, -0.44, 0.04);
      b[B_FARM_R].rotation.x = -1.52;
      b[B_FING_R].rotation.x = 0.88;
      b[B_CLAV_L].rotation.z = -0.04;
      b[B_UARM_L].rotation.set(-1.24, 0.44, -0.04);
      b[B_FARM_L].rotation.x = -1.54;
      b[B_FING_L].rotation.x = 0.88;
      this._props.cameraProp.visible = true;
    } else if (curAction === 'smile') {
      b[B_HIPS].position.set(0.016, 0.922, 0);
      b[B_HIPS].rotation.z = 0.036;
      b[B_SPINE].rotation.z = -0.025;
      b[B_HEAD].rotation.z = 0.07;
      b[B_HEAD].rotation.y = Math.sin(t * 0.85) * 0.07;
      b[B_UARM_L].rotation.set(0.05, 0.08, -0.12);
      b[B_FARM_L].rotation.x = -0.26;
      b[B_UARM_R].rotation.set(0.05, -0.08, 0.12);
      b[B_FARM_R].rotation.x = -0.26;
    } else if (curAction === 'wave') {
      const wave = Math.sin(t * 6.2);
      b[B_HIPS].rotation.z = -0.03;
      b[B_SPINE].rotation.z = 0.03;
      b[B_HEAD].rotation.z = -0.06;
      b[B_CLAV_R].rotation.z = 0.18;
      // Open friendly raised right-arm wave
      b[B_UARM_R].rotation.set(-0.18, 0, 2.28 + wave * 0.14);
      b[B_FARM_R].rotation.set(-0.22, 0, 0.24 + wave * 0.26);
      b[B_HAND_R].rotation.z = wave * 0.20;
      b[B_FING_R].rotation.x = 0.05;
    } else if (curAction === 'stake') {
      const k = smoothstep(0.0, 0.45, actAge);
      applyKneelIK(k);
      b[B_SPINE].rotation.x = 0.20;
      b[B_CHEST].rotation.x = 0.12;
      b[B_NECK].rotation.x = 0.12;
      b[B_HEAD].rotation.x = 0.22;
      // Left hand steadies vertical wooden nest stake
      b[B_UARM_L].rotation.set(-0.72, 0.22, -0.06);
      b[B_FARM_L].rotation.x = -0.76;
      b[B_FING_L].rotation.x = 1.05;
      // Right hand drives stake with rhythmic mallet taps
      const tapPhase = (actAge * 2.1) % 1.0;
      const swing = Math.sin(tapPhase * TAU);
      b[B_UARM_R].rotation.set(-0.88 - swing * 0.36, -0.22, 0.06);
      b[B_FARM_R].rotation.x = -0.96 + swing * 0.32;
      b[B_FING_R].rotation.x = 1.05;
      this._props.stake.visible = true;
      this._props.mallet.visible = true;
    }

    // 4. Anatomically clamped lookAt tracking
    if (this._lookTarget) {
      _vHeadW.set(this._pos.x, this._pos.y + 1.56 * this.scale, this._pos.z);
      _vA.subVectors(this._lookTarget, _vHeadW);
      const distXZ = Math.hypot(_vA.x, _vA.z);
      if (distXZ > 0.05) {
        const targetYaw = Math.atan2(_vA.x, _vA.z);
        const relYaw = clamp(wrapAngle(targetYaw - this._yaw), -0.90, 0.90);
        const relPitch = clamp(-Math.atan2(_vA.y, distXZ), -0.42, 0.46);
        b[B_NECK].rotation.y += relYaw * 0.35;
        b[B_HEAD].rotation.y += relYaw * 0.65;
        b[B_NECK].rotation.x += relPitch * 0.35;
        b[B_HEAD].rotation.x += relPitch * 0.65;
      }
    }

    // 5. Secondary motion: natural blonde ponytail sway
    const walkK = curAction === 'walk' ? 1.0 : 0.25;
    b[B_PONY1].rotation.x = 0.14 + Math.sin(t * 2.3) * 0.05 * walkK;
    b[B_PONY1].rotation.z = Math.sin(t * 3.0 + 0.6) * (0.06 + 0.14 * walkK);
    b[B_PONY2].rotation.x = 0.10 + Math.cos(t * 2.3) * 0.07 * walkK;
    b[B_PONY2].rotation.z = Math.cos(t * 3.0 + 0.2) * (0.05 + 0.13 * walkK);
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
    this._rootGroup = null;
    this._skinnedMesh = null;
    this._bones = [];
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
