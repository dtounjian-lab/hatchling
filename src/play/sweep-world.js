// The stretch they clean up, for good. It is there in the free sea and in a life, and what it looks like comes from one number, how
// many pieces the two of them have ever carried off (home 'sweep.n'):
//   1 bare and littered   2 the grass comes back, and colour on the rocks   3 small fish, a seahorse   4 a pillar of fish, a manatee, a grouper, a nurse shark
// In between it grows a little with every piece. `g` is that number as a stage, 1 to 4, and everything here knows from which g on it
// is there. The plants are the reef's own models and materials (G.reef.kit), so nothing of it can be told from the reef.
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { simplified } from '../core/simplify.js';
import { addCollider } from '../world/colliders.js';
import { M } from '../world/reefkit.js';
import { seabedY } from '../creatures/sealife.js';
import { mulberry32, smoothstep } from '../core/util.js';
import { SWEEP as W } from './tune.js';
import { Shoal } from './sweep-shoal.js';
import { rubbishOf, stuffMaterial, KIND, pick } from './sweep-rubbish.js';

const UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _e = new THREE.Euler();
const FAR = 100, SEEN = 92; // from how far off it is drawn at all, and how far each plant is
const lin = (hex, k = 1) => { const c = new THREE.Color(hex); return [Math.min(c.r * k, 1.45), c.g * k, c.b * k]; };
export const stageOf = (n) => Math.min(4, 1 + Math.floor(n / W.per));
// (the change itself comes all at once, when it is earned; between two of them a little grows with every piece)
export const grown = (n) => { const s = stageOf(n), f = n / W.per - (s - 1); return s === 1 ? 1 + 0.75 * f : s === 4 ? 4.4 : s + 0.4 + 0.55 * f; };
export const STAGE = ['', 'Bare sand and litter', 'The grass is back', 'The small fish have moved in', 'Everybody is home again'];
const pop = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k < 0.7 ? 1.12 * smoothstep(0, 0.7, k) : 1.12 - 0.12 * smoothstep(0.7, 1, k)); // (grown, a little too far, and back)

// One kind of thing that grows here. Every one of them knows its place, when it comes (at) and its colour dead and alive
class Grove {
  constructor(scene, name, geo, mat, list, solid = false) {
    const cap = Math.max(1, list.length), g = new THREE.BufferGeometry();
    for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    g.setIndex(geo.index);
    this.ai = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aInst', this.ai);
    const mesh = (this.mesh = new THREE.InstancedMesh(g, mat, cap)); mesh.name = 'sweep:' + name; mesh.count = 0; mesh.visible = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.receiveShadow = true; mesh.castShadow = solid; mesh.userData.shadowDone = true; mesh.userData.shadowCast = solid ? 1 : 0;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(W.at[0], W.bed + 3, W.at[1] + 5), W.meadow + 5);
    this.list = list; this.n = 0; scene.add(mesh);
  }
  // k: how far along this one is, live: how much of its colour has come back
  write(g) {
    let n = 0; const A = this.mesh.instanceMatrix.array, T = this.ai.array;
    for (const o of this.list) {
      const k = pop((g - o.at) / 0.22); if (k < 0.02) continue;
      const c = o.dead ? smoothstep(o.wake, o.wake + 0.35, g) : 1;
      _m.compose(o.p, o.q, _s.set(o.sx * k, o.sy * k, o.sx * k)).toArray(A, n * 16);
      for (let i = 0; i < 3; i++) T[n * 4 + i] = o.dead ? o.dead[i] + (o.tint[i] - o.dead[i]) * c : o.tint[i];
      T[n * 4 + 1] += 4 * (o.sat || 0); T[n * 4] += o.dark || 0; T[n * 4 + 3] = SEEN;
      n++;
    }
    this.n = this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.ai.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- a seahorse: a tail wound round a stem, a belly, a horse's head
function seahorse() {
  const pts = [], N = 46, col = new THREE.Color(), pos = [], cl = [], look = [], wear = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N; let y, z;
    if (t < 0.45) { const u = t / 0.45, a = -4.6 + u * 4.6, r = 0.035 + 0.1 * u; z = 0.1 - Math.cos(a) * r; y = 0.12 + Math.sin(a) * r + u * u * 0.1; } // the coil
    else { const u = (t - 0.45) / 0.55; z = -0.005 + 0.12 * Math.sin(u * 2.6) - 0.02 * u; y = 0.22 + u * 0.5; } // belly and neck
    pts.push([y, z, t < 0.45 ? 0.012 + 0.032 * (t / 0.45) : 0.044 + 0.062 * Math.sin(((t - 0.45) / 0.55) * Math.PI) ** 1.3 * (t < 0.8 ? 1 : 0.8)]);
  }
  const S = 9;
  pts.forEach(([y, z, r], i) => {
    const [ya, za] = pts[Math.max(0, i - 1)], [yb, zb] = pts[Math.min(N, i + 1)], l = Math.hypot(yb - ya, zb - za) || 1, ty = (yb - ya) / l, tz = (zb - za) / l, rr = r * (i % 2 ? 1.1 : 0.94); // (rings of bone)
    for (let j = 0; j <= S; j++) {
      const a = (j / S) * 6.2832, x = Math.cos(a) * rr * 0.72, u = Math.sin(a) * rr;
      pos.push(x, y + u * tz, z - u * ty); col.set(i % 6 < 2 ? '#a5631c' : '#e0a030').lerp(new THREE.Color('#fff0c0'), Math.max(0, -Math.sin(a)) * 0.55); cl.push(col.r, col.g, col.b); look.push(0.55, 0, 0.35); wear.push(0, 0);
      if (i < N && j < S) { const k = i * (S + 1) + j; idx.push(k, k + S + 1, k + 1, k + 1, k + S + 1, k + S + 2); }
    }
  });
  const add = (g, hex, soft = 0) => { const b = pos.length / 3, p = g.attributes.position; col.set(hex); for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); cl.push(col.r, col.g, col.b); look.push(0.5, 0, 0.35); wear.push(0, soft * Math.max(0, -p.getZ(i) - 0.02) * 6); } for (const i of g.index.array) idx.push(b + i); };
  add(new THREE.SphereGeometry(0.066, 10, 8).scale(0.72, 0.92, 1.15).translate(0, 0.755, 0.075), '#dc9a2c');
  add(new THREE.CylinderGeometry(0.02, 0.026, 0.13, 8).rotateX(Math.PI / 2 + 0.35).translate(0, 0.725, 0.185), '#e8b24a'); add(new THREE.SphereGeometry(0.028, 8, 6).scale(0.9, 0.8, 0.6).translate(0, 0.703, 0.247), '#e8b24a');
  add(new THREE.ConeGeometry(0.03, 0.075, 6).rotateX(-0.25).translate(0, 0.835, 0.055), '#b8741f');
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.016, 8, 6).translate(s * 0.045, 0.768, 0.1), '#15120e');
  add(new THREE.CircleGeometry(0.085, 10).rotateY(Math.PI / 2).scale(1, 1.1, 0.8).translate(0, 0.45, -0.035), '#f6dca0', 0.12);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setAttribute('aLook', new THREE.Float32BufferAttribute(look, 3)); g.setAttribute('aWear', new THREE.Float32BufferAttribute(wear, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export class SweepWorld {
  constructor(play) {
    const G = (this.game = play.game); this.play = play;
    this.reef = G.reef; this.kit = G.reef.kit;
    this.at = new THREE.Vector3(W.at[0], W.bed, W.at[1]);
    this.rubbish = rubbishOf(G);
    this.r = mulberry32(4711); this.on = false; this.held = this.busy = false; this.litterOn = true; this.g = this.want = 1; this.rate = 0; this.wrote = -1;
    const tier = G.quality.tier.id; this.k = tier === 'high' ? 1 : tier === 'medium' ? 0.72 : 0.42;
    this.groves = []; this.rocks = []; this.stones = [];
    this.buildRocks(); this.buildPlants(); this.buildFloor(); this.buildAnimals(); this.layLitter();
    this.show(false);
    // (what the two of them have done so far, whenever that is known, and whenever it changes)
    const H = G.home;
    if (H) { H.on('sweep.', (k) => { if ((k === '*' || k === 'sweep.n') && !this.held) this.to(grown(+H.get('sweep.n') || 0), this.on && this.wrote > 0 ? 3 : 0); }); this.to(grown(+H.get('sweep.n') || 0), 0); }
    play.door({ id: 'sweep', at: new THREE.Vector3(W.at[0], W.bed + 4, W.at[1]), r: 13, get text() { return (H && +H.get('sweep.n') >= 3 * W.per) ? 'Keep this place clean' : 'Clean this place up'; } });
  }
  y(x, z) { return this.reef.surface(x, z); }
  normal(x, z, out) { const e = 0.7; return out.set(this.y(x - e, z) - this.y(x + e, z), 2 * e, this.y(x, z - e) - this.y(x, z + e)).normalize(); }

  // boulders: cover, and corners to pull a tail round
  buildRocks() {
    const kinds = { rock_a: [], rock_c: [], stones: [] };
    // (each has a few stones of its own lying round its foot, or it looks like something put down there)
    const all = [], r = this.r;
    for (const o of W.rocks) { all.push(o); const [, dx, dz, s, h] = o; for (let i = 0; i < 3; i++) { const a = o[5] + i * 2.2 + r() * 0.9, d = s * (0.5 + 0.12 * r()), k = 0.36 + 0.22 * r(); all.push(['rock_c', dx + Math.sin(a) * d, dz + Math.cos(a) * d, s * k, h * k * 0.9, r() * 6.283, 1]); } }
    for (const [kind, dx, dz, s, high, yaw, small] of all) {
      // (h: from the sand up. Its widest part lies on the sand and the rest of it under)
      const h = high * 1.65, x = W.at[0] + dx, z = W.at[1] + dz, b = this.kit.size[kind], y = Math.min(this.y(x, z), this.y(x + s * 0.3, z), this.y(x - s * 0.3, z), this.y(x, z + s * 0.3), this.y(x, z - s * 0.3)) - 0.39 * h, sy = h / b.y;
      const o = { p: new THREE.Vector3(x, y, z), q: new THREE.Quaternion().setFromAxisAngle(UP, yaw), sx: s, sy, at: -9, tint: [0.9, 0.87, 0.78], dark: 0 };
      kinds[small ? 'stones' : kind].push(o);
      // two balls along its length are near enough to its shape
      const L = Math.max(b.x, b.z) * s * 0.5, w = Math.min(b.x, b.z) * s * 0.5, ax = b.x > b.z, r = w * 1.12, off = Math.max(0, L - r) * 0.92, cx = ax ? Math.cos(yaw) : Math.sin(yaw), cz = ax ? -Math.sin(yaw) : Math.cos(yaw), balls = [];
      for (const k of off > 0.4 ? [-1, 1] : [0]) { const c = { x: x + cx * off * k, y: y + h * 0.39, z: z + cz * off * k, r }; balls.push(c); addCollider(c.x, c.y, c.z, r, (h * 0.6) / r); }
      if (small) { this.stones.push({ balls }); continue; }
      this.rocks.push({ x, y: y + h * 0.39, z, h: high, r: Math.max(L, w), balls, o, kind });
    }
    // (the small ones are drawn far simpler, and cast no shadow: there are three times as many)
    const src = this.kit.geo.rock_c, few = simplified(src, 200 / ((src.index ? src.index.count : src.attributes.position.count) / 3), 0.3);
    for (const k in kinds) this.groves.push(new Grove(this.game.scene, k, k === 'stones' ? few : this.kit.geo[k], this.kit.mat.rock, kinds[k], k !== 'stones'));
  }
  // is there rock at x, z (with so much room round it)?
  solid(x, z, room = 0) { for (const L of [this.rocks, this.stones]) for (const R of L) for (const c of R.balls) if (Math.hypot(x - c.x, z - c.z) < c.r + room) return true; return this.reef.rockY(x, z) > this.y(x, z) + 0.25; }

  buildPlants() {
    const kit = this.kit, r = this.r, S = this.game.scene, L = {}, add = (kind, o) => (L[kind] ||= []).push(o);
    const seat = (kind, x, y, z, n, lean, s, tall, hex, k, o) => add(kind, { p: new THREE.Vector3(x, y, z), q: new THREE.Quaternion().setFromUnitVectors(UP, _n.lerpVectors(UP, n, lean).normalize()).multiply(_q2.setFromAxisAngle(UP, r() * 6.283)), sx: s, sy: s * tall, tint: lin(hex, k), ...o });
    // ---- on the rocks: old coral that has gone grey, and what comes to live beside it
    const ray = new THREE.Raycaster(), rockMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), hit = [];
    const DEAD = [0.42, 0.41, 0.36];
    for (const R of this.rocks) {
      const mesh = new THREE.Mesh(kit.geo[R.kind], rockMat); mesh.position.copy(R.o.p); mesh.quaternion.copy(R.o.q); mesh.scale.set(R.o.sx, R.o.sy, R.o.sx); mesh.updateMatrixWorld();
      const n = Math.round((R.h > 4 ? 18 : 13) * (0.5 + 0.5 * this.k));
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + r(), d = R.r * (0.12 + 0.72 * Math.sqrt((i + 0.5) / n)), x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d;
        hit.length = 0; ray.set(_p.set(x, R.y + R.h + 6, z), _n.set(0, -1, 0)); ray.intersectObject(mesh, false, hit);
        if (!hit.length || hit[0].point.y < this.y(x, z) + 0.2) continue;
        const y = hit[0].point.y - 0.05, nn = hit[0].face.normal.clone().applyQuaternion(R.o.q); if (nn.y < 0) nn.negate();
        const u = i % 9, at = 2 + r() * 0.12, late = 2.35 + r() * 1.3;
        if (i === 0) seat('coral_staghorn', x, y, z, nn, 0.5, (0.95 * M) / Math.max(kit.size.coral_staghorn.x, kit.size.coral_staghorn.z) * (0.8 + 0.5 * r()), 1, '#c08a4a', 1.15, { at: -9, dead: DEAD, wake: 2 });
        else if (u === 1) seat('coral_brain', x, y - 0.1, z, nn, 0.7, (0.62 * M) / kit.size.coral_brain.x * (0.8 + 0.5 * r()), 0.9, '#8f9a4c', 1.1, { at: -9, dead: DEAD, wake: 2 });
        else if (u === 2 || u === 6) seat('sea_fan_purple', x, y, z, nn, 0.3, M * (2.3 + 1.1 * r()), 1, r() < 0.7 ? '#b07ac8' : '#c89a5a', 1.2, { at: u === 2 ? at : late, sat: 3 });
        else if (u === 3 || u === 8) seat('sea_plume', x, y, z, nn, 0.2, M * (2.3 + 1.3 * r()), 1, r() < 0.5 ? '#e8d0e4' : '#d8b8e0', 1.05, { at: u === 3 ? at : late, sat: 1 });
        else if (u === 4 || u === 0) seat('sponge_tube_yellow', x, y, z, nn, 0.4, M * (2 + 1.1 * r()), 1, '#f0c850', 1.2, { at, sat: 3 });
        else if (u === 5) seat('sponge_rope_red', x, y, z, nn, 0.3, M * (1.8 + r()), 1, '#e07058', 1.15, { at: late, sat: 3 });
        else seat('sea_whip_a', x, y, z, nn, 0.2, M * (2.6 + 1.4 * r()), 1.1, r() < 0.5 ? '#e0a050' : '#c878b0', 1.15, { at: r() < 0.5 ? at : late, sat: 3 });
      }
    }
    rockMat.dispose();
    // ---- on the sand: grass, thick by the rocks and thin in the lanes between them
    const want = Math.round(W.grass * this.k); let left = want;
    for (let i = 0; i < want * 14 && left > 0; i++) {
      // (it runs out over the rise on the side toward the beach: that is where they come from, and see it first)
      const a = r() * 6.283, d = Math.sqrt(r()) * W.meadow, x = W.at[0] + Math.sin(a) * d, z = W.at[1] + 6 + Math.cos(a) * d;
      if (this.solid(x, z, 0.1) || Math.sin(x * 0.42 + 1) * Math.sin(z * 0.37 + 2) + 0.55 * Math.sin(x * 0.9 - z * 0.8) < -0.35 + r() * 0.3) continue;
      this.normal(x, z, _s); const nn = _s.clone(), few = left / want; left--;
      seat(r() < 0.55 ? 'seagrass_turtle_a' : 'seagrass_turtle_b', x, this.y(x, z) - 0.04, z, nn, 1, M * (2.2 + 0.9 * r()), 1 + 0.3 * r(), ['#a4c763', '#8fb858', '#b4cc6a'][i % 3], 0.95 + 0.2 * r(), { at: few > 0.92 ? 1.25 + r() * 0.6 : few > 0.36 ? 2 + r() * 0.15 : 2.2 + r() * 1.7 });
    }
    // ---- groves of soft coral standing on the sand near the rim: tall, so they are seen from outside
    for (let i = 0; i < 26 * (0.5 + 0.5 * this.k); i++) {
      const a = i * 2.4 + r() * 0.8, d = W.radius * (0.62 + 0.42 * r()), x = W.at[0] + Math.sin(a) * d, z = W.at[1] + Math.cos(a) * d; if (this.solid(x, z, 0.2)) continue;
      const u = i % 5, at = i % 3 === 0 ? 2 + r() * 0.12 : i % 3 === 1 ? 3 + r() * 0.12 : 2.3 + r() * 1.4; this.normal(x, z, _s); const nn = _s.clone(), y = this.y(x, z) - 0.05;
      if (u < 2) seat('sea_plume', x, y, z, nn, 0.2, M * (2.8 + 1.4 * r()), 1.05, r() < 0.5 ? '#e8d0e4' : '#cfa8dc', 1.05, { at, sat: 1 }); else if (u < 4) seat('sea_whip_a', x, y, z, nn, 0.1, M * (3.2 + 1.5 * r()), 1.1, r() < 0.5 ? '#e0a050' : '#c878b0', 1.1, { at, sat: 3 }); else seat('sea_fan_purple', x, y, z, nn, 0.1, M * (2.8 + 1.2 * r()), 1, '#b07ac8', 1.2, { at, sat: 3 });
    }
    // ---- and a few that walk, when it is worth walking here
    for (let i = 0; i < 9; i++) { const a = i * 2.4 + 0.7, d = 5 + (i / 9) * 11, x = W.at[0] + Math.sin(a) * d, z = W.at[1] + Math.cos(a) * d; if (this.solid(x, z, 0.4)) continue; const star = i % 3 !== 0; this.normal(x, z, _s); seat(star ? 'sea_star_cushion' : 'conch_queen', x, this.y(x, z) - 0.02, z, _s.clone(), 1, M * (star ? 1.7 : 1.35), 1, star ? '#e88a4a' : '#e8c8b8', 1.15, { at: 3 + r() * 0.7 }); }
    const T = { seagrass_turtle_a: 66, seagrass_turtle_b: 64, coral_staghorn: 500, coral_brain: 320, sea_fan_purple: 260, sea_plume: 240, sponge_tube_yellow: 240, sponge_rope_red: 240, sea_whip_a: 200, sea_star_cushion: 200, conch_queen: 320 };
    for (const kind in L) {
      const src = kit.geo[kind], tris = (src.index ? src.index.count : src.attributes.position.count) / 3, geo = T[kind] < tris ? simplified(src, T[kind] / tris, /staghorn/.test(kind) ? 0.6 : 0.2) : src;
      this.groves.push(new Grove(S, kind, geo, kit.mat[kind] || (/grass/.test(kind) ? kit.mat.greens : /conch|star_cush/.test(kind) ? kit.mat.animals : kit.mat.soft), L[kind]));
    }
  }

  // the ground itself: a grey film over dead sand, then the dark green floor of a meadow
  buildFloor() {
    // (laid on the very same squares as the seabed that is drawn, sealife.js: seabedY. Anything finer dips under its creases)
    const R = W.meadow + 3, pos = [], idx = [], mz = W.at[1] + 6, dx = 660 / 165, dz = 1630 / 408, i0 = Math.floor((W.at[0] - R + 330) / dx), j0 = Math.floor((mz - R + 1460) / dz), n = Math.ceil((2 * R) / dx) + 1, m0 = Math.ceil((2 * R) / dz) + 1;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m0; j++) {
      const x = -330 + (i0 + i) * dx, z = -1460 + (j0 + j) * dz, k = i * (m0 + 1) + j; pos.push(x, seabedY(x, z) + 0.05, z); if (i === n || j === m0 || Math.hypot(x + dx / 2 - W.at[0], z + dz / 2 - mz) > R + 3) continue;
      const c = k + 1, d = k + m0 + 1; idx.push(k, c, d, c, d + 1, d);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    this.uG = { value: 1 };
    const m = std({ color: 0xffffff, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, transparent: true, depthWrite: false }, {
      key: 'sweepfloor', caustics: 1, uniforms: { uG: this.uG, uMid: { value: new THREE.Vector3(W.at[0], mz, W.meadow) } }, fragHead: 'uniform float uG; uniform vec3 uMid;',
      fragDiffuse: `{
        vec2 q = vWPos.xz; float d = length(q - uMid.xy) / uMid.z;
        float n = vnoise(q * 0.55) * 0.6 + vnoise(q * 1.9 + 7.0) * 0.3 + vnoise(q * 6.0) * 0.1;
        float green = smoothstep(1.7, 2.12, uG), film = 1.0 - smoothstep(1.5, 2.1, uG);
        float edge = 1.0 - smoothstep(0.72, 1.06, d + (n - 0.5) * 0.5);
        float lanes = smoothstep(0.62, 0.36, n + 0.1 - 0.07 * (uG - 2.0));
        float a = edge * max(film * 0.75 * smoothstep(0.25, 0.7, n), green * lanes);
        diffuseColor.a = clamp((a - 0.04) / 0.92, 0.0, 1.0); if (diffuseColor.a < 0.01) discard;
        diffuseColor.rgb = mix(vec3(0.21, 0.19, 0.145), mix(vec3(0.07, 0.10, 0.03), vec3(0.13, 0.17, 0.05), vnoise(q * 3.1)), green);
      }`,
    });
    const mesh = (this.floor = new THREE.Mesh(g, m)); mesh.name = 'sweep:floor'; m.userData.decal = true; mesh.renderOrder = -4; // (blended, with the sand it lies on: by dots its edge was a cloud of them)
    mesh.receiveShadow = true; mesh.userData.shadowDone = true; mesh.visible = false; this.game.scene.add(mesh);
  }

  buildAnimals() {
    const G = this.game, F = G.fish, mid = this.rocks[0], k = F ? Math.max(0.5, F.density) : 0, V = (x, y, z) => new THREE.Vector3(W.at[0] + x, W.bed + y, W.at[1] + z);
    this.fish = []; this.extra = null;
    if (F && F.kit) {
      const add = (at, o) => { const s = F.addSchool(o); if (s && s.f) { F.removeSchool(s); this.fish.push({ at, s, in: false }); } };
      const R = this.rocks, over = (i, up) => new THREE.Vector3(R[i].x, R[i].y + R[i].h + up, R[i].z), c = (n) => Math.max(3, Math.round(n * k));
      add(3, { kind: 'sergeant_major', count: c(26), center: over(0, 1.2), radius: 5, bottom: [1.5, 5], behaviour: 'hover', seed: 11 });
      add(3, { kind: 'french_grunt', count: c(20), center: V(R[2].x - W.at[0] - 3.4, 1.4, R[2].z - W.at[1]), radius: 2.8, bottom: [0.4, 1.7], behaviour: 'ledge', seed: 12 });
      add(3, { kind: 'yellowtail_snapper', count: c(34), center: V(0, 7.5, 6), radius: 7, depth: [W.bed + 4.5, W.bed + 9], behaviour: 'circle', seed: 13 });
      add(3.2, { kind: 'blue_tang', count: c(14), center: over(1, 1), radius: 3.6, bottom: [0.5, 2.6], behaviour: 'graze', roam: 8, seed: 14 });
      add(3.5, { kind: 'queen_angelfish', count: 2, center: over(3, 0.6), radius: 2.4, bottom: [0.5, 1.8], behaviour: 'graze', roam: 6, seed: 15 });
      add(4, { kind: 'spadefish', count: c(20), center: V(3, 8, -4), radius: 6, depth: [W.bed + 6, W.bed + 10], behaviour: 'circle', seed: 16 });
      add(4, { kind: 'goliath_grouper', count: 1, center: V(R[2].x - W.at[0] - 3.8, 1.3, R[2].z - W.at[1] + 1.5), radius: 1.2, bottom: [1.0, 1.5], behaviour: 'lurk', seed: 17 });
      add(4, { kind: 'nurse', count: 1, center: V(-7.5, 0.4, 5.5), radius: 0.6, bottom: [0.1, 0.4], behaviour: 'rest', seed: 18 });
    }
    // (one more in the herd that grazes nearer the beach: her own batch draws her)
    const herd = G.dolphins && G.dolphins.manatees;
    if (herd && herd.list && herd.batch.cap > herd.list.length) this.extra = { herd, m: { home: { x: W.at[0] + 3, z: W.at[1] + 7 }, calf: false, size: 1, pos: new THREE.Vector3(W.at[0] + 3, W.bed + 1.4, W.at[1] + 7), yaw: 2, pitch: -0.2, speed: 0.2, state: 'graze', t: 60, ph: 0, amp: 0.2, bend: 0, arch: 0, seed: 0.37, wander: 5 }, in: false };
    // ---- the pillar of fish over the middle
    this.shoal = new Shoal(G.scene, V(0, 5, 0), Math.round(360 * (0.45 + 0.55 * this.k)));
    // ---- seahorses, each holding on to something
    const geo = seahorse(), n = 3; { const c = geo.attributes.color.array; for (let i = 0; i < c.length; i++) c[i] *= 0.6; } geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    const S = (this.horses = new THREE.InstancedMesh(geo, stuffMaterial(), n)); S.name = 'sweep:seahorse'; S.count = 0; S.visible = false; S.frustumCulled = false; S.userData.shadowDone = true; S.instanceMatrix.setUsage(THREE.DynamicDrawUsage); G.scene.add(S);
    this.perch = [[0, 1.9, 0.8], [0.9, -2.0, 0.55], [3, 0.6, -1.9]].map(([i, dx, dz], j) => { const Q = this.rocks[i | 0], x = Q.x + dx * 1.15, z = Q.z + dz * 1.15; return new THREE.Vector3(x, Math.max(this.y(x, z), Q.y + Q.h * 0.25) + 0.7 + j * 0.2, z); });
  }

  layLitter() {
    const r = mulberry32(99), L = (this.litter = []), odd = [['basket', 6.4, 3.2], ['seat', -7, 6.5], ['tyre', 3.5, 6.2], ['tyre', 4.3, 7.3], ['tyre', -8.5, -4.5]];
    for (let i = 0; L.length < W.litter && i < 400; i++) {
      const o = odd[L.length], a = r() * 6.283, d = 2.5 + Math.sqrt(r()) * (W.radius - 2), x = W.at[0] + (o ? o[1] : Math.sin(a) * d), z = W.at[1] + (o ? o[2] : Math.cos(a) * d);
      if (!o && this.solid(x, z, 0.3)) continue;
      L.push({ k: o ? KIND[o[0]] : pick(r()), x, z, y: this.y(x, z), yaw: r() * 6.283, tilt: r() * 2 - 1, own: r(), gone: 0 });
    }
    // (most of it goes with the first stage, the last of it with the third)
    L.forEach((p, i) => { const u = ((i * 7) % L.length) / L.length; p.gone = u < 0.3 ? 1.15 + u * 2.6 : u < 0.72 ? 2 : u < 0.9 ? 3 : 3.9; });
  }
  // where a stage stands: at once, or in so many seconds
  to(g, sec = 0) { this.want = g; if (sec <= 0) { this.g = g; this.rate = 0; } else this.rate = Math.abs(g - this.g) / sec; }
  litterShown(v) { if (v !== this.litterOn) { this.litterOn = v; this.wrote = -1; } }

  write() {
    const g = this.g; this.wrote = g; this.uG.value = g;
    for (const V of this.groves) V.write(g);
    if (this.litterOn) { this.rubbish.lay(this.litter.filter((p) => p.gone > g)); } else if (!this.play.on) this.rubbish.lay([]);
    this.horses.count = g >= 3 ? 3 : 0;
    for (const f of this.fish) if (f.in !== (this.on && g >= f.at)) { f.in = !f.in; const F = this.game.fish; if (f.in) { F.schools.push(f.s); f.s.batch.total += f.s.n; } else F.removeSchool(f.s); }
    if (this.extra && this.extra.in !== (g >= 4)) { const x = this.extra; x.in = !x.in; if (x.in) x.herd.list.push(x.m); else { const i = x.herd.list.indexOf(x.m); if (i >= 0) x.herd.list.splice(i, 1); } }
  }
  show(v) {
    this.on = v;
    for (const V of this.groves) V.mesh.visible = v;
    this.floor.visible = v; this.horses.visible = v; if (!v) this.shoal.mesh.visible = false;
    if (!this.play.cur || this.play.cur.constructor.meta.id !== 'sweep') this.rubbish.show(v);
    this.wrote = -1;
  }
  update(dt) {
    const c = this.game.camera.position, d = Math.hypot(c.x - W.at[0], c.z - W.at[1]), on = d < (this.on ? FAR + 6 : FAR);
    if (on !== this.on) this.show(on);
    if (!on) return;
    if (this.g !== this.want) { const s = this.rate * dt; this.g = this.rate <= 0 || Math.abs(this.want - this.g) <= s ? this.want : this.g + Math.sign(this.want - this.g) * s; }
    if (this.wrote !== this.g) this.write();
    this.shoal.update(dt, this.game.time, this.g >= 4 ? 1 : this.g >= 3 ? 0.42 : 0, this.game.player.pos, this.rate > 0, this.busy);
    if (this.horses.count && d < 45) {
      const t = this.game.time, A = this.horses.geometry.attributes.aTint;
      for (let i = 0; i < 3; i++) {
        const p = this.perch[i], s = 0.95 * pop((this.g - 3) / 0.2);
        _q.setFromEuler(_e.set(0.1 * Math.sin(t * 0.9 + i), i * 2.1 + 0.5 * Math.sin(t * 0.23 + i * 2), 0.12 * Math.sin(t * 0.9 * 0.8 + i * 1.7), 'YXZ'));
        _m.compose(p, _q, _s.set(s, s, s)).toArray(this.horses.instanceMatrix.array, i * 16); A.array.set([1, 1, 1, i * 0.3], i * 4);
      }
      this.horses.instanceMatrix.needsUpdate = true; A.needsUpdate = true;
    }
  }
}
