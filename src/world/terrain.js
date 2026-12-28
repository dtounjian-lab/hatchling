// One continuous seabed: moonlit beach -> surf -> reef -> kelp -> open ocean -> the deep.
import * as THREE from 'three';
import { U, std, GLSL_SWASH, GLSL_NOISE } from '../core/shared.js';
import { SAND, GLSL_SAND, sandMeso } from './sand.js';
import { fbm2, ridged2, smoothstep, clamp, lerp } from '../core/util.js';
import { dropHeight, dropSink } from './deepGround.js'; // [deep]

export const WORLD = {
  nest: new THREE.Vector3(0, 0, 58),
  shoreZ: 0,
  surfEnd: -50,
  ripStart: -52,
  ripEnd: -80,
  reefStart: -80,
  kelpStart: -420,
  openStart: -720,
  deepStart: -1050,
  endZ: -1380,
  halfWidth: 220,
};

export const ZONES = [
  { id: 'shore', name: 'Casey Key Shallows', z0: 1e9, z1: -80 },
  { id: 'reef', name: 'Casey Key Reef', z0: -80, z1: -420 },
  { id: 'kelp', name: 'The Sargassum Line', z0: -420, z1: -720 },
  { id: 'open', name: 'The Open Gulf', z0: -720, z1: -1050 },
  { id: 'deep', name: 'The Florida Escarpment', z0: -1050, z1: -1e9 },
];

// (the bottom of the open Gulf lies at 85 to 105 all the way out. One depth for all of it, and the place had another name with every stroke along
// that bottom: before the drop it is only the deep the nearer she is to its edge)
export const inDeep = (z, y) => y < -95 - Math.max(0, z + 1050) * 0.42;
export function zoneIndexAt(z, y = 0) {
  if (z > -80) return 0;
  if (z > -420) return 1;
  if (z > -720) return 2;
  if (z > -1050) return inDeep(z, y) ? 4 : 3;
  return 4;
}

// ---- the wreck site: a scour basin at the shelf edge with a freighter in it, and the trench that leads there.
// The trench is the dark stretch (glowing jellyfish light the way); it opens onto the basin, where the sun
// comes down in shafts on the ship. Everything that places things on the seabed asks siteMask() first.
export const WRECK_SITE = { x: 64, z: -668, floor: -33.5, yaw: 0.95, list: 0.157, r: 42 };
export const TRENCH = { pts: [[-46, -536], [-36, -560], [-14, -584], [6, -604], [16, -628], [30, -648]], half: 7.5, wall: 8, floor0: -27, floor1: -36 };
const _tr = { d: 0, t: 0 };
function trenchDist(x, z) {
  const P = TRENCH.pts;
  let best = 1e9, bt = 0, acc = 0;
  if (!TRENCH.len) { let t = 0; for (let i = 0; i < P.length - 1; i++) t += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); TRENCH.len = t; }
  const total = TRENCH.len;
  for (let i = 0; i < P.length - 1; i++) {
    const ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1];
    const L = Math.hypot(bx - ax, bz - az);
    const u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (L * L)));
    const d = Math.hypot(x - (ax + (bx - ax) * u), z - (az + (bz - az) * u));
    if (d < best) { best = d; bt = (acc + u * L) / total; }
    acc += L;
  }
  _tr.d = best; _tr.t = bt;
  return _tr;
}
// 0 outside, 1 inside the basin or the trench (with a soft edge): keep kelp, reef dressing and food out of here
export function siteMask(x, z) {
  if (z > -500 || z < -760 || x < -90 || x > 150) return 0;
  const b = smoothstep(WRECK_SITE.r + 14, WRECK_SITE.r, Math.hypot(x - WRECK_SITE.x, z - WRECK_SITE.z));
  const t = smoothstep(TRENCH.half + TRENCH.wall + 3, TRENCH.half + 2, trenchDist(x, z).d);
  return Math.max(b, t);
}
// How far along the trench (0 at its mouth, 1 where it opens on the basin) and how deep inside it a point is:
// 0 in open water, toward 1 down between the walls. The light and the fog follow this.
export function gloomAt(x, y, z) {
  if (z > -510 || z < -670 || x < -80 || x > 60) return 0;
  const tr = trenchDist(x, z);
  const inside = smoothstep(TRENCH.half + TRENCH.wall, TRENCH.half * 0.6, tr.d);
  const ends = smoothstep(0, 0.14, tr.t) * (1 - smoothstep(0.86, 1, tr.t));
  const rim = lerp(-21, -25, tr.t);
  return inside * ends * smoothstep(rim + 1, rim - 5, y);
}
function siteCarve(x, z, h) {
  if (z > -500 || z < -760 || x < -90 || x > 150) return h;
  const S = WRECK_SITE;
  const db = Math.hypot(x - S.x, z - S.z);
  // the trench: steep rock walls, a sand floor that slopes down toward the ship
  const tr = trenchDist(x, z);
  const wob = 1 + 0.22 * Math.sin(x * 0.21 + z * 0.13) + 0.12 * Math.sin(z * 0.47 - x * 0.31);
  const kt = smoothstep(TRENCH.half * wob + TRENCH.wall, TRENCH.half * wob, tr.d) * smoothstep(-0.02, 0.1, tr.t);
  if (kt > 0) {
    const fl = lerp(TRENCH.floor0, TRENCH.floor1, tr.t) + 0.5 * Math.sin(x * 0.4) * Math.sin(z * 0.37);
    h = Math.min(h, lerp(h, fl, kt));
  }
  // the basin: scoured around the hull, sand banked a little against it
  const kb = smoothstep(S.r + 16, S.r - 4, db);
  if (kb > 0) {
    const fl = S.floor + 0.35 * Math.sin(x * 0.23 + 1.3) * Math.sin(z * 0.19) + 2.2 * smoothstep(S.r - 16, S.r + 10, db);
    h = lerp(h, Math.min(h, fl), kb);
    if (db < S.r) h = Math.min(h, fl);
  }
  return h;
}

// Depth profile keypoints (z, height), sorted by descending z.
const KEYS = [
  [160, 9.0], [118, 6.8], [98, 4.4], [84, 3.4], [58, 2.3], [20, 0.75], [7, 0.27], [0, 0.0],
  [-12, -0.9], [-25, -1.9], [-45, -3.3], [-62, -5.0], [-80, -7.2], [-200, -10.5],
  [-420, -15], [-560, -21], [-720, -27], [-790, -86], [-1050, -106], [-1140, -162], [-1500, -182],
];

function profile(z) {
  if (z >= KEYS[0][0]) return KEYS[0][1];
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [z0, h0] = KEYS[i], [z1, h1] = KEYS[i + 1];
    if (z <= z0 && z >= z1) {
      const t = (z0 - z) / (z0 - z1);
      const s = t * t * (3 - 2 * t);
      // blend smooth and linear so long segments are not S-shaped
      const w = Math.abs(z0 - z1) > 60 ? 0.3 : 1.0;
      return h0 + (h1 - h0) * (s * w + t * (1 - w));
    }
  }
  return KEYS[KEYS.length - 1][1];
}

function zoneAmp(z) {
  // [low-frequency amplitude, ridged amplitude]
  const beach = smoothstep(-8, 6, z);
  const reef = smoothstep(-60, -110, z) * (1 - smoothstep(-400, -440, z));
  const kelp = smoothstep(-400, -440, z) * (1 - smoothstep(-700, -740, z));
  const open = smoothstep(-700, -760, z) * (1 - smoothstep(-1030, -1080, z));
  const deep = smoothstep(-1030, -1080, z);
  const surf = (1 - beach) * (1 - smoothstep(-60, -110, z));
  const low = beach * 0.45 + surf * 0.5 + reef * 2.6 + kelp * 4.0 + open * 9 + deep * 16;
  const mid = beach * 0.12 + surf * 0.15 + reef * 3.2 + kelp * 3.0 + open * 3.5 + deep * 7;
  return [low, mid];
}

export function groundHeight(x, z) {
  let h = profile(z);
  let [aLow, aMid] = zoneAmp(z);
  // the swash planes the foreshore smooth: the sea must meet the sand along one clean line at z = 0,
  // not pool in hollows up the beach
  const calm = 1 - 0.85 * Math.exp(-Math.pow((z - 3) / 7, 2));
  aLow *= calm;
  h += fbm2(x * 0.012, z * 0.012, 3) * aLow;
  if (aMid > 0.2) h += (ridged2(x * 0.045, z * 0.045, 3) - 0.55) * aMid;
  else h += fbm2(x * 0.08, z * 0.08, 2) * aMid * calm;
  // sandbar in the surf
  h += 0.55 * Math.exp(-Math.pow((z + 32 + 4 * Math.sin(x * 0.05)) / 6, 2));
  // the beach face: a berm crest above the wrack line with a shallow runnel behind it,
  // and cusps scalloping the foreshore (to a hatchling these are a ridge and a valley)
  if (z > -6 && z < 70) {
    const cusp = Math.sin(x * 0.19 + Math.sin(x * 0.043) * 1.5);
    const zb = z - 16.5 - cusp * 1.3;
    h += 0.2 * Math.exp(-zb * zb / 14) - 0.1 * Math.exp(-Math.pow(zb - 7.5, 2) / 18);
    h += 0.05 * cusp * Math.exp(-Math.pow(z - 6, 2) / 30);
  }
  // dunes
  h += smoothstep(80, 110, z) * (1.2 * fbm2(x * 0.04 + 5, z * 0.04, 3));
  // nest hollow
  const dx = x - WORLD.nest.x, dz = z - WORLD.nest.z;
  const d2 = dx * dx + dz * dz;
  h -= 0.22 * Math.exp(-d2 / 2.2) - 0.06 * Math.exp(-Math.pow(Math.sqrt(d2) - 1.9, 2) / 0.5);
  h = siteCarve(x, z, h);
  h = dropHeight(x, z, h); // [deep] the brink, the wall and the floor of the abyss
  // side walls underwater
  const ax = Math.abs(x);
  const wall = smoothstep(170, 270, ax);
  if (z < -10) h = Math.min(h + wall * 30, Math.max(h, -4.5)); // rise, but never break the surface
  else h += wall * 6;
  return h;
}

export function groundNormal(x, z, out = new THREE.Vector3()) {
  const e = 0.35;
  const hL = groundHeight(x - e, z), hR = groundHeight(x + e, z);
  const hD = groundHeight(x, z - e), hU = groundHeight(x, z + e);
  return out.set(hL - hR, 2 * e, hD - hU).normalize();
}

function buildGrid(x0, x1, z0, z1, nx, nz, sink, shape) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + cx, z = p.getZ(i) + cz;
    let y = groundHeight(x, z);
    if (sink) y -= sink(x, z);
    if (shape) y = shape(x, z, y);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// Height of the sand surface for things that walk on the beach: the terrain plus its meso relief.
let pitFn = null;
export function setPitSource(fn) { pitFn = fn; }
export function beachY(x, z) {
  return groundHeight(x, z) + (z > 1.5 ? (MESO_GEO.value ? mesoMesh(x, z) : sandMeso(x, z) + (pitFn ? pitFn(x, z) : 0)) : 0);
}
// (... and there ruts and footprints are only painted on. Standing in them she was sunk to the edge of her shell, her flippers under the sand.
// How deep they would be here, for what is hard going and what is not: that is the same for everybody)
export function rutDepth(x, z) { return MESO_GEO.value && z > 1.5 && pitFn ? pitFn(x, z) : 0; }
// (on Low the plain mesh carries the relief, at its own half meter: what stands on it asks for the height of its triangles)
const MESO_GEO = { value: 0 };
function mesoMesh(x, z) {
  const u = (x - FX0) / FCELL, v = (z - FZ0) / FCELL, x0 = FX0 + Math.floor(u) * FCELL, z0 = FZ0 + Math.floor(v) * FCELL, fu = u - Math.floor(u), fv = v - Math.floor(v);
  const b = sandMeso(x0, z0 + FCELL), d = sandMeso(x0 + FCELL, z0);
  if (fu + fv <= 1) { const a = sandMeso(x0, z0); return a + (d - a) * fu + (b - a) * fv; }
  const c = sandMeso(x0 + FCELL, z0 + FCELL); return c + (b - c) * (1 - fu) + (d - c) * (1 - fv);
}

// The seabed as it is drawn. Away from the beach and the wreck site the terrain mesh is a 4 unit grid
// (terrain.js: buildGrid(-330, 330, -1460, 170, 165, 408)), so between its vertices the drawn sand can sit
// a hand's width off groundHeight(). Anything that lies on the bottom asks this instead.
const GX0 = -330, GZ0 = -1460, GDX = 660 / 165, GDZ = 1630 / 408;
export function seabedY(x, z) {
  if ((x > -70 && x < 70 && z > -62) || (x > -82 && x < 138 && z > -746 && z < -526)) return groundHeight(x, z); // the fine grids
  const u = (x - GX0) / GDX, v = (z - GZ0) / GDZ;
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const xa = GX0 + i * GDX, za = GZ0 + j * GDZ;
  const hb = groundHeight(xa, za + GDZ), hd = groundHeight(xa + GDX, za);
  if (fu + fv <= 1) { const ha = groundHeight(xa, za); return ha + (hd - ha) * fu + (hb - ha) * fv; }
  const hc = groundHeight(xa + GDX, za + GDZ);
  return hc + (hb - hc) * (1 - fu) + (hd - hc) * (1 - fv);
}
// ... and how those squares lie in the light: the mean of the triangles around each corner, and between the corners as the graphics card has it
const _bend = new Map();
export function seabedNormal(x, z, out = new THREE.Vector3()) {
  const u = (x - GX0) / GDX, v = (z - GZ0) / GDZ, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const h = (a, b) => groundHeight(GX0 + a * GDX, GZ0 + b * GDZ), at = (a, b) => {
    const key = a * 1000 + b; let n = _bend.get(key); if (n) return n;
    const o = h(a, b), e = h(a + 1, b), w = h(a - 1, b), s = h(a, b + 1), t = h(a, b - 1), et = h(a + 1, b - 1), ws = h(a - 1, b + 1);
    n = new THREE.Vector3(-(2 * (e - w) + et - t + s - ws) / (6 * GDX), 1, -(2 * (s - t) + e - et + ws - w) / (6 * GDZ)).normalize(); _bend.set(key, n); return n;
  };
  const B = at(i, j + 1), D = at(i + 1, j);
  if (fu + fv <= 1) out.copy(at(i, j)).multiplyScalar(1 - fu - fv).addScaledVector(D, fu).addScaledVector(B, fv);
  else out.copy(at(i + 1, j + 1)).multiplyScalar(fu + fv - 1).addScaledVector(B, 1 - fu).addScaledVector(D, 1 - fv);
  return out.normalize();
}
// What she may not sink into, nor the lens: the sand by the formula or the sand that is drawn, whichever stands higher. (By the formula alone she
// lay in the drawn sand to the edge of her shell wherever the bed curves, and the lens behind her looked out from under the sea floor.
// Not at the great drop: there the ground is drawn by its own hand, and four meters from the edge is another world)
export function bedY(x, z) { const g = groundHeight(x, z); return z < -1000 || z > -8 ? g : Math.max(g, seabedY(x, z)); }

// ---------------------------------------------------------------- material
const FX0 = -72, FX1 = 72, FZ0 = -64, FZ1 = 112, FCELL = 0.5;
const SX0 = -84, SX1 = 140, SZ0 = -748, SZ1 = -524; // the wreck site's finer grid (about 1.1 per cell)

const FRAG_HEAD = /* glsl */ `
  #define SAND_TEX(t, uvw, dx, dy) textureGrad(t, uvw, dx, dy)
  ${GLSL_SAND}
  ${GLSL_SWASH}
  uniform sampler2D uGrain; uniform float uGrainS; uniform vec4 uHole; uniform float uDetail; uniform float uRain; uniform vec3 uMoonSand;
  #ifdef SAND_PATCH
  uniform vec4 uPatch; uniform float uRim;
  #endif
  vec3 gWet = vec3(0.0); vec2 gSandN = vec2(0.0); float gSandAO = 1.0; float gSandR = 0.9; float gGrain = 0.0; float gSpark = 0.0;
  // Sand the swash has run over: x = wetness (dries over ~15 s), y = the thin
  // mirror film right after the water leaves. Follows the same swash cycles as the water.
  // x = wetness, y = mirror film, z = foam the last backwash left at its highest reach
  vec3 swashWet(vec2 p, float t){
    vec3 sf = swashFront(p.x, t);
    if (p.y < sf.x) return vec3(1.0, sf.z > 0.5 ? 1.0 : 0.8, 0.0);
    float off = swCrestOff(p.x);
    float cyc = (5.2 * t - off + 2.0) / 30.0;
    float n = floor(cyc);
    float since = 1e3, line = 0.0;
    for (int k = 0; k < 6; k++) {
      float nk = n - float(k);
      float R = swashReach(p.x, nk);
      float u = (p.y + 1.0) / R;
      if (u < 1.0) {
        // the backwash uncovers this spot partway down its retreat (just when swashFront has it: it draws back slowly, fast and slowly again.
        // Taken for even, a strip of sand behind every wave was dry for a third of a second before it was wet: a dark band along the whole beach)
        float sBack = 0.32 + 0.63 * (0.5 - sin(asin(clamp(2.0 * u - 1.0, -1.0, 1.0)) / 3.0));
        float dt = t - ((nk + sBack) * 30.0 - 2.0 + off) / 5.2;
        if (dt >= 0.0) {
          since = min(since, dt);
          // a lacy line of foam and bubbles stranded where each wave turned back
          line = max(line, smoothstep(0.86, 0.985, u) * smoothstep(1.0, 0.985, u) * exp(-dt / 9.0));
        }
      }
    }
    return vec3(exp(-since / 15.0), exp(-since / 1.8), line);
  }
`;

const FRAG_DIFFUSE = /* glsl */ `
  vec3 wp = vWPos;
  float z = wp.z;
  vec2 sp = wp.xz;
  // the near-field patch draws this ground instead
  { vec2 dq = abs(sp - uHole.xy) - uHole.zw; if (max(dq.x, dq.y) < 0.0) discard; }
  #ifdef SAND_PATCH
  // (and it stops a little beyond where the coarser one begins, below it by then: lying in the same strip they flickered through each other)
  { vec2 dq = abs(sp - uPatch.xy); if (max(dq.x, dq.y) > uPatch.w * (uRim < 0.92 ? 0.97 : 0.985)) discard; }
  #endif
  vec3 nW = normalize(vWNrm);
  float slope = 1.0 - clamp(nW.y, 0.0, 1.0);
  float camD = length(cameraPosition - wp);
  SandS sd = sandEval(sp, wp.y, dFdx(sp), dFdy(sp));
  float n1 = fbm2(sp * 0.08);
  vec3 c = sd.col * (0.93 + 0.14 * n1);
  gSandN = sd.n; gSandAO = sd.ao; gSandR = sd.rough;
  #ifndef SAND_PATCH
  {
    // meso relief shades the ground beyond the patch (the patch has it as real geometry)
    float e = uMesoS.x / 256.0;
    float h0 = sandMesoH(sp), hx = sandMesoH(sp + vec2(e, 0.0)), hz = sandMesoH(sp + vec2(0.0, e));
    gSandN -= vec2(hx - h0, hz - h0) / e;
  }
  #endif
  {
    // tracks and pits pressed into the sand: relief, and the darker damp sand they turn up
    vec2 gx = dFdx(sp), gy = dFdy(sp);
    float fx = length(gx), fy = length(gy), e = max(uTrackAmp.z, min(fx, fy)), far = smoothstep(0.05, 0.3, max(fx, fy));
    vec2 t0 = sandTrack(sp, gx, gy, far), tx = sandTrack(sp + vec2(e, 0.0), gx, gy, far), tz = sandTrack(sp + vec2(0.0, e), gx, gy, far);
    float h0 = t0.y - t0.x, hx = tx.y - tx.x, hz = tz.y - tz.x;
    gSandN -= vec2(hx - h0, hz - h0) / e;
    c *= 1.0 - 0.2 * smoothstep(0.0, 0.025, t0.x);
    gSandAO *= 1.0 - 0.35 * smoothstep(0.01, 0.12, t0.x);
  }
  {
    // the closest centimeters: single grains
    float gk = smoothstep(3.2, 0.5, camD / uSandK) * (uDetail > 0.5 ? 1.0 : 0.8 * step(0.0, wp.y)); // (on Low on the beach only: without its grain the sand there was snow)
    if (gk > 0.01) {
      vec4 g = texture(uGrain, sp / uGrainS);
      // (a second, rotated fetch breaks the grain's own repeat; a third, coarser one is the shell grit among the quartz)
      vec4 g2 = uDetail > 0.5 ? texture(uGrain, (SAND_R * sp) / (uGrainS * 1.37) + 0.31) : vec4(0.5);
      vec4 g3 = texture(uGrain, (SAND_R * sp.yx) / (uGrainS * 2.6) + 0.57);
      c *= mix(1.0, (0.5 + 0.7 * g.b) * (0.8 + 0.3 * g3.b), gk);
      // dark heavy minerals and warm shell among the pale quartz
      c = mix(c, c * vec3(1.1, 0.98, 0.84), gk * smoothstep(0.55, 0.75, g3.a) * 0.5);
      gSandN += ((g.rg * 2.0 - 1.0) * 0.5 + ((g2.rg * 2.0 - 1.0) * SAND_R) * 0.25 + (g3.rg * 2.0 - 1.0).yx * 0.3) * gk;
      gSandAO *= mix(1.0, 0.72 + 0.34 * g.b, gk);
      gGrain = gk; gSpark = g.a;
    }
  }
  // zones under the sea
  float reef = smoothstep(-70.0, -100.0, z) * (1.0 - smoothstep(-400.0, -440.0, z));
  float kelp = smoothstep(-400.0, -440.0, z) * (1.0 - smoothstep(-700.0, -740.0, z));
  float open = smoothstep(-700.0, -760.0, z);
  float deep = smoothstep(-1030.0, -1100.0, z);
  float rockMask = smoothstep(0.18, 0.42, slope + (n1 - 0.5) * 0.5);
  vec3 reefRock = mix(vec3(0.52, 0.45, 0.40), vec3(0.72, 0.42, 0.48), smoothstep(0.5, 0.75, vnoise(wp.xz * 0.35)));
  vec3 reefC = mix(c * vec3(0.93, 0.95, 0.9), reefRock, max(rockMask, smoothstep(0.55, 0.7, n1)));
  c = mix(c, reefC, reef);
  vec3 kelpC = mix(c * vec3(0.78, 0.8, 0.72), vec3(0.24, 0.27, 0.22), max(rockMask, smoothstep(0.45, 0.6, n1)));
  c = mix(c, kelpC, kelp);
  vec3 openC = mix(c * vec3(0.6, 0.62, 0.7), vec3(0.2, 0.22, 0.26), rockMask);
  c = mix(c, openC, open);
  vec3 deepC = mix(vec3(0.16, 0.16, 0.2), vec3(0.08, 0.08, 0.11), rockMask);
  c = mix(c, deepC, deep);
  c *= mix(1.0, 0.86, smoothstep(-0.5, -3.0, wp.y));
  // (the floor of the open Gulf, ninety meters down, is dull silt: pale as it was, it threw the soft lamp at the lens back and lay there brighter than the
  // water thirty meters higher. The sands nearer to the light keep their color)
  c *= mix(vec3(1.0), vec3(0.4, 0.43, 0.47), smoothstep(-56.0, -90.0, wp.y) * (1.0 - deep));
  // the floor of a sea is not swept: long low swells with dark crumbs of grass in their troughs, a golden film where it is quiet,
  // grit, and the little heaps of whoever lives in it
  if (wp.y < -0.7 && camD < 48.0) {
    float sea = smoothstep(-0.7, -1.8, wp.y) * (1.0 - rockMask) * (1.0 - 0.6 * open) * smoothstep(48.0, 26.0, camD);
    float w = vnoise(sp * 0.13 + 5.0), tr = smoothstep(0.15, 0.95, sin(sp.y * 0.85 + sp.x * 0.17 + 7.5 * w));
    float crumb = vnoise(sp * vec2(1.3, 4.6) + w * 5.0) * 0.42 + vnoise(sp * vec2(6.0, 11.0)) * 0.36 + vnoise(sp * 21.0) * 0.22;
    c *= 1.0 + (0.05 - 0.13 * tr) * sea;
    c = mix(c, c * vec3(0.44, 0.42, 0.33), tr * smoothstep(0.44, 0.66, crumb + 0.35 * (w - 0.5)) * 0.56 * sea);
    c = mix(c, c * vec3(0.95, 0.86, 0.6), smoothstep(0.5, 0.8, vnoise(sp * 0.21 + 31.0)) * 0.6 * sea);
    if (uDetail > 0.5) {
      float fw = max(length(dFdx(sp)), length(dFdy(sp))), k1 = smoothstep(17.0, 6.0, camD) * smoothstep(0.1, 0.035, fw) * sea, k2 = smoothstep(32.0, 16.0, camD) * smoothstep(0.3, 0.1, fw) * sea;
      if (k1 > 0.01) {
        vec2 g = sp * 6.0, gi = floor(g); float h = hash12(gi + 0.37), h2 = fract(h * 7.31), h3 = fract(h * 13.7);
        vec2 o = (fract(g) - 0.5 - (vec2(hash12(gi + 11.3), hash12(gi + 27.1)) - 0.5) * 0.6) * vec2(1.0, 0.65 + 0.7 * h3);
        float r = 0.03 + 0.1 * h2 * h2, on = step(0.86 - 0.34 * tr, fract(h * 3.77)) * smoothstep(r, r * 0.6, length(o));
        c = mix(c, h3 > 0.45 ? vec3(0.82, 0.76, 0.66) : vec3(0.25, 0.2, 0.16), on * 0.6 * k1);
      }
      if (k2 > 0.01) {
        vec2 q = sp / 2.1, qi = floor(q); float h = hash12(qi + 3.3);
        if (h > 0.66) {
          vec2 p = (q - qi - 0.25 - 0.5 * vec2(hash12(qi + 7.7), hash12(qi + 19.1))) * 2.1; float R = 0.12 + 0.17 * fract(h * 17.0), d2 = dot(p, p), e = exp(-d2 / (R * R));
          gSandN += p * (1.1 / R) * e * k2;
          c *= 1.0 + 0.1 * e * k2;
          c *= 1.0 - 0.72 * smoothstep(0.055, 0.025, sqrt(d2)) * k2;
        }
      }
    }
  }
  if (z > -9.0 && z < 12.0 && wp.y > -0.6) {
    // (out under the sea the dark of the wet sand fades: it began with a ruler line there)
    gWet = swashWet(wp.xz, uTime) * smoothstep(-9.0, -3.0, z);
    gWet.x = max(gWet.x, uRain * 0.8);
    c = mix(c, c * vec3(0.6, 0.57, 0.52), gWet.x);
    // stranded foam: broken into bubbles by the grain of the sand
    float fl = gWet.z * smoothstep(0.3, 0.75, vnoise(sp * 9.0) * 0.55 + vnoise(sp * 31.0) * 0.5);
    c = mix(c, vec3(0.86, 0.87, 0.85), fl * 0.6);
  } else if (uRain > 0.0 && wp.y > 0.0) {
    // rained on: darker everywhere, and a sheen in the hollows between the hummocks
    gWet = vec3(uRain * 0.8, uRain * 0.3 * smoothstep(0.52, 0.75, vnoise(sp * 0.55) * 0.7 + vnoise(sp * 2.1) * 0.3), 0.0);
    c = mix(c, c * vec3(0.6, 0.57, 0.52), gWet.x);
  }
  diffuseColor.rgb = c;
`;

const FRAG_ROUGH = /* glsl */ `
  // scanned roughness; wet sand is glossier and a fresh film of water is nearly a mirror
  roughnessFactor = gSandR;
  roughnessFactor = mix(roughnessFactor, 0.16, gWet.x * 0.85);
  roughnessFactor = mix(roughnessFactor, 0.04, gWet.y);
`;

const FRAG_NORMAL = /* glsl */ `
  {
    vec3 nWd = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    // a film of water hides the relief under it
    vec2 d = gSandN * (1.0 - 0.85 * gWet.y);
    nWd = normalize(vec3(nWd.x + d.x * nWd.y, nWd.y, nWd.z + d.y * nWd.y));
    // (no shadow map on Low: under a sun on the horizon every swell of the sand was either all lit or all dark, in hard orange tongues.
    // There the light lies evenly over the sand and only its ripples catch a little more)
    if (uDetail < 0.5 && vWPos.y > 0.0) nWd = normalize(mix(nWd, vec3(0.0, 1.0, 0.0), 0.82 * smoothstep(0.17, 0.03, uSunDir.y) * (1.0 - uMoonK)));
    normal = normalize((viewMatrix * vec4(nWd, 0.0)).xyz);
  }
`;

const FRAG_AO = /* glsl */ `
  reflectedLight.indirectDiffuse *= gSandAO;
  reflectedLight.indirectSpecular *= gSandAO;
  reflectedLight.directDiffuse *= mix(1.0, gSandAO, 0.55);
  if (uMoonK > 0.0 && vWPos.y > 0.02) {
    // toward the moon every ripple's lit side faces her and the sand runs silver, brightest along the line to where it stands:
    // the way to the water. (what the moon does not reach stays blue: it goes by the light that really falls here)
    vec3 Vm = cameraPosition - vWPos; float md = length(Vm); Vm /= md;
    vec2 hv = normalize(-Vm.xz + 1e-5), hl = normalize(uSunDir.xz + 1e-5);
    float az = max(dot(hv, hl), 0.0), graze = 1.0 - smoothstep(0.05, 0.75, Vm.y);
    vec3 lm = reflectedLight.directDiffuse / max(dot(diffuseColor.rgb, vec3(0.333)), 0.05);
    float road = pow(az, 60.0) * 1.5 + pow(az, 9.0) * 0.45;
    reflectedLight.directSpecular += lm * vec3(0.92, 1.0, 1.1) * uMoonK * road * (0.35 + 0.65 * graze) * (uMoonSand.x + uMoonSand.y * gWet.x);
    // (on wet sand the road is a crowd of small lights and never one white sheet)
    float far = smoothstep(9.0, 2.0, md), bits = vnoise(vWPos.xz * vec2(15.0, 9.0) + uTime * vec2(0.13, -0.2)) * vnoise(vWPos.xz * vec2(31.0, 19.0) - uTime * vec2(0.21, 0.1));
    vec3 ms = reflectedLight.directSpecular * mix(1.0, 0.3 + 2.2 * smoothstep(0.16, 0.5, bits), gWet.x * uMoonK * (0.35 + 0.65 * far));
    reflectedLight.directSpecular = ms / (1.0 + uMoonK * dot(ms, vec3(0.333)) * 0.75);
  }
  if ((uDetail > 0.5 || uMoonK > 0.0) && vWPos.y > 0.05) {
    // quartz glitter: here and there a grain's facet lines up with the sun and flashes.
    // Cells follow the pixel footprint, so the glints stay pixel-sized near and far.
    vec3 Vg = normalize(cameraPosition - vWPos), Lg = normalize(uSunDir);
    vec3 Hg = normalize(Vg + Lg);
    float fp = max(length(dFdx(vWPos.xz)), length(dFdy(vWPos.xz)));
    float lvl = floor(log2(max(fp, 1e-5) * 1.6));
    float cs = exp2(lvl);
    vec2 cell = floor(vWPos.xz / cs);
    float h1 = hash12(cell + lvl * 17.0), h2 = hash12(cell * 1.7 + 9.1 + lvl);
    vec3 fn = normalize(vec3((h1 - 0.5) * 1.3, 1.0, (h2 - 0.5) * 1.3));
    float sp = pow(max(dot(fn, Hg), 0.0), 900.0) * step(0.88, hash12(cell + 3.3 + lvl * 5.0));
    // only where the sun actually reaches (direct light already carries the shadow)
    float lit = dot(reflectedLight.directDiffuse, vec3(0.333)) / max(dot(diffuseColor.rgb, vec3(0.333)), 0.05);
    reflectedLight.directSpecular += uSunColor * sp * lit * (4.0 + uMoonSand.z * uMoonK) * (1.0 - gWet.x) * smoothstep(0.02, 0.2, Lg.y);
  }
`;

// near-field patch: real displacement in the vertex stage
const PATCH_VERT_HEAD = /* glsl */ `
  #define SAND_TEX(t, uvw, dx, dy) textureLod(t, uvw, uDispLod)
  uniform float uDispLod; uniform vec4 uPatch; uniform float uRim; uniform sampler2D uHMacro; uniform vec4 uHM; uniform vec2 uHMInv;
  ${GLSL_SAND}
  vec3 gPP;
  // smooth (B-spline) fetch of the terrain heights, whose texel centers sit on the terrain vertices
  float macroH(vec2 p){
    vec2 t = (p - uHM.xy) * uHM.z;
    vec2 f = fract(t); vec2 tc = t - f;
    vec2 f2 = f * f, f3 = f2 * f;
    vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
    vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0, w3 = f3 / 6.0;
    vec2 g0 = w0 + w1, g1 = w2 + w3;
    vec2 p0 = (tc + w1 / g0 - 1.0 + 0.5) * uHMInv, p1 = (tc + w3 / g1 + 1.0 + 0.5) * uHMInv;
    return g0.y * (g0.x * textureLod(uHMacro, vec2(p0.x, p0.y), 0.0).r + g1.x * textureLod(uHMacro, vec2(p1.x, p0.y), 0.0).r)
         + g1.y * (g0.x * textureLod(uHMacro, vec2(p0.x, p1.y), 0.0).r + g1.x * textureLod(uHMacro, vec2(p1.x, p1.y), 0.0).r);
  }
  float patchH(vec2 p){ return macroH(p) + sandMesoH(p); }
  void patchVertex(vec3 pos, out vec3 nrm){
    vec2 pp = uPatch.xy + pos.xz * uPatch.z;
    float e = max(uPatch.z, 0.03);
    vec2 dq = abs(pos.xz * uPatch.z) / uPatch.w; float rim = max(dq.x, dq.y);
    // the coarse ring sinks slowly into the plain terrain; the fine one hands over to the coarse one at full height
    // (it used to flatten out there: a strip of whole sand lay across the tire marks and went along with her)
    float slow = uRim < 0.92 ? 1.0 : 1.0 - smoothstep(0.45, 0.93, rim);
    float h0 = patchH(pp), hx = patchH(pp + vec2(e, 0.0)), hz = patchH(pp + vec2(0.0, e));
    nrm = normalize(vec3(h0 - hx, e, h0 - hz));
    h0 -= sandMesoH(pp) * (1.0 - (uRim < 0.92 ? 1.0 : 1.0 - smoothstep(0.7, 0.93, rim)));
    // only the finest relief fades toward the edge
    float edge = 1.0 - smoothstep(0.75, 0.9, rim);
    SandS sd = sandEval(pp, h0, vec2(0.0), vec2(0.0));
    vec2 tr = sandTrack(pp, vec2(uPatch.z, 0.0), vec2(0.0, uPatch.z), 0.0);
    gPP = vec3(pp.x, h0 + (sd.h - 0.5) * sd.amp * edge + (tr.y - tr.x) * slow, pp.y);
    // (each reaches a little way in under the next one, sinking from it: edge to edge a thin dark crack ran round her on the flat wet sand)
    gPP.y -= (uRim < 0.92 ? 0.04 : 0.02) * uPatch.w * max(0.0, rim - (uRim < 0.92 ? 0.9 : 0.93));
  }
`;

// by moonlight: how silver the dry sand runs toward the moon, how much more the wet sand, how bright its grains flash
export const MOON_SAND = { value: new THREE.Vector3(0.5, 0.9, 14) };

function terrainMaterial(variant, uniforms) {
  const patch = variant === 'patch';
  return std(
    { roughness: 0.95, metalness: 0.0, color: 0xffffff },
    {
      key: 'terrain' + (patch ? 'Patch' : ''),
      caustics: 0.95,
      uniforms: { ...SAND, uRain: U.uRain, uMoonSand: MOON_SAND, uMesoGeo: MESO_GEO, ...uniforms },
      defines: patch ? { SAND_PATCH: 1, SAND_HQ: 1 } : { SAND_HQ: 1 },
      // (Low has no fine patch: there the plain mesh carries the hummocks itself. Left flat, everything on the beach stood as if they were
      // there, sunk to the flippers in one place and floating in the next)
      vertexHead: patch ? PATCH_VERT_HEAD : `uniform sampler2D uMeso; uniform vec2 uMesoS; uniform float uMesoGeo;
        float mesoY(vec2 p){ return (textureLod(uMeso, p / uMesoS.x, 0.0).r - 0.5) * uMesoS.y * clamp((p.y - 1.5) / 6.0, 0.0, 1.0); }`,
      vertexNormal: patch ? 'patchVertex(position, objectNormal);' : '',
      vertexTransform: patch ? 'transformed = gPP;' : 'if (uMesoGeo > 0.5 && position.z > 1.5) transformed.y += mesoY(position.xz);',
      fragHead: FRAG_HEAD, fragDiffuse: FRAG_DIFFUSE, fragRoughness: FRAG_ROUGH, fragNormal: FRAG_NORMAL, fragAO: FRAG_AO,
    }
  );
}

// Depth-only twin of the patch, so its relief casts real shadows at low sun.
function patchDepthMaterial(uniforms) {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, SAND, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${GLSL_NOISE}\n${PATCH_VERT_HEAD}\nvarying vec2 vHoleP;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n{ vec3 nn; patchVertex(position, nn); transformed = gPP; vHoleP = gPP.xz; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uHole; varying vec2 vHoleP;')
      .replace('void main() {', 'void main() {\n{ vec2 dq = abs(vHoleP - uHole.xy) - uHole.zw; if (max(dq.x, dq.y) < 0.0) discard; }');
  };
  m.customProgramCacheKey = () => 'terrainPatchDepth';
  return m;
}

// Terrain heights with texel centers on the fine mesh's vertices.
function macroTexture() {
  const w = Math.round((FX1 - FX0) / FCELL) + 1, h = Math.round((FZ1 - FZ0) / FCELL) + 1;
  const data = new Uint16Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = THREE.DataUtils.toHalfFloat(groundHeight(FX0 + i * FCELL, FZ0 + j * FCELL));
  const t = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return { tex: t, w, h };
}

export function createTerrain(scene) {
  const hole = { value: new THREE.Vector4(0, 0, -1, -1) };
  const mat = terrainMaterial('base', { uHole: hole });

  const group = new THREE.Group();
  // Coarse whole-world mesh, sunk slightly under the fine beach mesh.
  const sink = (x, z) => {
    const inX = smoothstep(FX1, FX1 - 6, Math.abs(x));
    const inZ = smoothstep(FZ0, FZ0 + 6, z) * smoothstep(FZ1, FZ1 - 6, z);
    // (and under the finer mesh that carries the trench walls and the wreck basin)
    const sX = smoothstep(SX0, SX0 + 8, x) * smoothstep(SX1, SX1 - 8, x), sZ = smoothstep(SZ0, SZ0 + 8, z) * smoothstep(SZ1, SZ1 - 8, z);
    return inX * inZ * 0.35 + sX * sZ * 1.2 + dropSink(x, z); // [deep] (and under the wall of the drop)
  };
  const coarse = new THREE.Mesh(buildGrid(-330, 330, -1460, 170, 165, 408, sink), mat);
  // (the last meters of the fine mesh settle onto the coarse one's own triangles: a hand's height of step ran across the sea floor there)
  const cy = (i, j) => { const x = -330 + i * 4, z = -1460 + j * (1630 / 408); return groundHeight(x, z) - sink(x, z); };
  const settle = (x, z, y) => {
    const k = smoothstep(0, 5, Math.min(x - FX0, FX1 - x, z - FZ0, FZ1 - z));
    if (k >= 1) return y;
    const u = (x + 330) / 4, v = (z + 1460) / (1630 / 408), i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, b = cy(i, j + 1), d = cy(i + 1, j);
    const c = fu + fv <= 1 ? cy(i, j) * (1 - fu - fv) + d * fu + b * fv : cy(i + 1, j + 1) * (fu + fv - 1) + b * (1 - fu) + d * (1 - fv);
    return lerp(c, y, k);
  };
  const fine = new THREE.Mesh(buildGrid(FX0, FX1, FZ0, FZ1, 288, 352, null, settle), mat);
  const site = new THREE.Mesh(buildGrid(SX0, SX1, SZ0, SZ1, 208, 208), mat);
  coarse.matrixAutoUpdate = fine.matrixAutoUpdate = site.matrixAutoUpdate = false;
  group.add(coarse, fine, site);

  // ---- the near-field patch: two nested displaced grids that follow her
  const macro = macroTexture();
  const shared = {
    uHMacro: { value: macro.tex }, uHM: { value: new THREE.Vector4(FX0, FZ0, 1 / FCELL, 0) }, uHMInv: { value: new THREE.Vector2(1 / macro.w, 1 / macro.h) },
  };
  const rings = [];
  let ringN = 0;
  const makeRings = (N) => {
    for (const r of rings) { group.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.material.dispose(); r.mesh.customDepthMaterial.dispose(); }
    rings.length = 0;
    ringN = N;
    if (!N) return;
    const g = new THREE.PlaneGeometry(N, N, N, N);
    g.rotateX(-Math.PI / 2);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    for (let i = 0; i < 2; i++) {
      const u = { uPatch: { value: new THREE.Vector4(0, 0, 0.01, 1) }, uRim: { value: i ? 0.94 : 0.905 }, uDispLod: { value: 3 }, uHole: { value: new THREE.Vector4(0, 0, -1, -1) }, ...shared };
      const m = new THREE.Mesh(g, terrainMaterial('patch', u));
      m.customDepthMaterial = patchDepthMaterial(u);
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.userData.shadowDone = true;
      m.receiveShadow = true; m.castShadow = true;
      m.visible = false;
      group.add(m);
      rings.push({ mesh: m, u });
    }
  };
  scene.add(group);

  return {
    group, mat, rings,
    setTier(t) { MESO_GEO.value = t.sandPatch ? 0 : 1; if ((t.sandPatch || 0) !== ringN) makeRings(t.sandPatch || 0); },
    // Center the patch on a point; size (her body length) sets the grid density.
    updatePatch(on, focus, size) {
      if (!on || !rings.length) {
        for (const r of rings) r.mesh.visible = false;
        hole.value.set(0, 0, -1, -1);
        return;
      }
      const k = clamp(size / 0.34, 1, 3);
      const texel = SAND.uSandS.value / 2048;
      const cells = [0.0105 * k, 0.042 * k];
      rings.forEach((r, i) => {
        const c = cells[i], half = c * ringN * 0.5;
        const cx = Math.round(focus.x / c) * c, cz = Math.round(focus.z / c) * c;
        r.u.uPatch.value.set(cx, cz, c, half);
        r.u.uDispLod.value = Math.max(0, Math.log2(c / texel) - 0.5);
        r.mesh.visible = true;
      });
      const p0 = rings[0].u.uPatch.value, p1 = rings[1].u.uPatch.value;
      // each ring yields to the finer one inside it; the plain terrain yields to the outer ring
      rings[1].u.uHole.value.set(p0.x, p0.y, p0.w * 0.9, p0.w * 0.9);
      hole.value.set(p1.x, p1.y, p1.w * 0.93, p1.w * 0.93);
    },
  };
}
