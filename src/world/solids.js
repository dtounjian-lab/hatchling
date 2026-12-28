// The rock and the coral as they are drawn, solid: she slides along them, and the lens stays outside.
//
// Each SHAPE (a brain coral, a slab) is baked once into a small grid of distances (solid-bake.js, in a worker behind the title). Each of the
// two thousand that stand in the sea is only its place, so asking how near she is to one costs a few additions. What is asked is the same
// geometry and the same matrices the reef draws with (reef.streams), so a new model is solid by itself.
//
// Only she and the lens ask here, through colliders.js. Everybody who lays things out (food, courses, the shared garden) and every hunter
// keeps to the balls of old: those are the same in both windows, whatever each of them draws.
// A thing narrower than TUNE.solid.least gives way: nobody is held up by a pebble or a polyp. In a game only rock is solid, for the rock is
// the same on every tier and a coral may stand in one window only.
import * as THREE from 'three';
import { TUNE } from '../tuning.js';
import { clamp, lerp, wrapAngle } from '../core/util.js';
import { bedY } from './terrain.js';
import { setField, balls, rocks, gap } from './colliders.js';

const ROCK = ['slab0', 'slab1', 'slab2', 'arch', 'rock_a', 'rock_c', 'pinnacle'];
const LUMPS = ['coral_brain', 'coral_brain_b', 'coral_maze', 'coral_star', 'sponge_barrel', 'sponge_tube_yellow', 'sponge_vase_azure'];
const BRANCHED = ['coral_lettuce', 'coral_pencil', 'coral_fire', 'coral_elkhorn', 'coral_staghorn']; // (the gaps between two branches are closed)
const CELL = 6, DOWN = 1 / 32;
const _v = new THREE.Vector3(), _f = new THREE.Vector3();

export class Solids {
  constructor(game) {
    this.game = game; this.ready = false; this.on = true;
    this.shapes = {}; this.grid = new Map(); this.count = 0;
    this.n = { x: 0, y: 0, z: 0 }; // which way out, of the last thing asked
    this.m = { x: 0, y: 0, z: 0 }; this.wall = { x: 0, y: 1, z: 0 }; this.list = []; this.sight = []; this.stamp = 1;
    this.at = new THREE.Vector3(1e9, 0, 0); this.lead = { x: 0, y: 0, z: 0, t: 0 }; this.slow = 0; this.mark = new THREE.Vector3(); this.markT = 0; this.brushT = 0; this.touch = 0; this.rubT = 0;
    this.lens = false; this.dt = 1 / 60;
    setField(this);
    game.reef.onBuilt = () => this.start(game.reef);
    // (while the lens looks for free water it is not her who asks)
    const rig = game.rig, look = rig.free.bind(rig); rig.free = (...a) => { this.lens = this.on; const r = look(...a); this.lens = false; return r; };
    // (the plates of the ship stop her by themselves, wreck.js. Whatever she runs into there leads her on, as a coral does)
    const W = game.wreck, hold = W && W.collide.bind(W), v0 = new THREE.Vector3(), n = { x: 0, y: 0, z: 0 };
    if (W) W.collide = (pos, r, vel, prev) => { const P = game.player; if (!vel || !P || pos !== P.pos || !this.ready) return hold(pos, r, vel, prev); v0.copy(vel); const hit = hold(pos, r, vel, prev); if (hit) { const k = v0.distanceTo(vel); if (k > 1e-5) { n.x = (vel.x - v0.x) / k; n.y = (vel.y - v0.y) / k; n.z = (vel.z - v0.z) / k; this.rub(P, n, k); } } return hit; };
  }

  // ------------------------------------------------------------ what there is
  // The reef has just been built: the shapes go off to be baked, the places are noted down. Until the shapes are back the balls do
  start(reef) {
    if (this.count || !reef.streams) return;
    const T = TUNE.solid, jobs = [];
    for (const st of reef.streams) {
      const rock = ROCK.includes(st.name), open = BRANCHED.includes(st.name);
      if (!st.count || !(rock || open || LUMPS.includes(st.name))) continue;
      jobs.push(this.shape(st.name, st.src, rock, T.fine[st.name] || T.cells[rock ? 0 : 1], open ? T.close : 0));
      this.place(this.shapes[st.name], st);
    }
    // (the balls of this rock are for everybody else from now on)
    const mine = new Set((reef.solids || []).map((c) => `${c.x} ${c.y} ${c.z} ${c.r}`)); this.mine = mine;
    this.bake(jobs, () => this.finish());
  }
  // one drawn shape: noted down here, and what the baker needs to know of it
  shape(name, src, rock, cells, close) {
    const p = src.attributes.position, ix = src.index, pos = new Float32Array(p.count * 3);
    if (p.isInterleavedBufferAttribute || p.normalized || !(p.array instanceof Float32Array)) for (let k = 0; k < p.count; k++) { pos[k * 3] = p.getX(k); pos[k * 3 + 1] = p.getY(k); pos[k * 3 + 2] = p.getZ(k); } else pos.set(p.array.subarray(0, p.count * 3));
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let k = 0; k < pos.length; k++) { const j = k % 3; if (pos[k] < b[j]) b[j] = pos[k]; if (pos[k] > b[j + 3]) b[j + 3] = pos[k]; }
    this.shapes[name] = { name, rock, src, g: null, cx: (b[0] + b[3]) / 2, cy: (b[1] + b[4]) / 2, cz: (b[2] + b[5]) / 2, w: [b[3] - b[0], b[4] - b[1], b[5] - b[2]] };
    return { name, pos, index: ix ? Uint32Array.from(ix.array) : null, cells, close };
  }
  // Rock that is not the reef's and is built later (the stones of the cove). list: [{ name, src, mats: [Matrix4] }]. balls: what stood for it
  // until now. From the moment its shapes are back those are for everybody else (drawn: 1, or 2 where they go on holding the lens)
  more(list, stood, drawn = () => 1) {
    const jobs = list.map((q) => this.shape(q.name, q.src, true, TUNE.solid.cells[0], 0));
    this.bake(jobs, () => { for (const q of list) this.place(this.shapes[q.name], { count: q.mats.length, mats: Float32Array.from(q.mats.flatMap((m) => m.elements)) }); for (const c of stood) c.drawn = drawn(c); this.tidy(); });
  }
  // ... and where they are the reef's own shapes, standing in a place of their own (the bend on the way of the two crabs): nothing to bake, only where they are.
  // Unknown here, the lens went right through a stone of six meters while she ate at its foot
  also(name, mats, stood) {
    const go = () => { const s = this.shapes[name]; if (!s || !s.g) return; this.place(s, { count: mats.length, mats: Float32Array.from(mats.flatMap((m) => m.elements)) }); for (const c of stood) c.drawn = true; };
    if (this.ready) { go(); this.tidy(); } else (this.later ||= []).push(go);
  }
  bake(jobs, then) {
    let left = jobs.length; const done = (name, g) => { this.shapes[name].g = g; if (--left === 0) then(); };
    const here = async () => { const { bake } = await import('./solid-bake.js'); for (const j of jobs) if (!this.shapes[j.name].g) { done(j.name, bake(j)); await new Promise((r) => setTimeout(r, 0)); } };
    try {
      const w = new Worker(new URL('./solid-bake.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { done(e.data.name, e.data.g); if (!left) w.terminate(); };
      w.onerror = (e) => { e.preventDefault && e.preventDefault(); w.terminate(); here(); };
      for (const j of jobs) w.postMessage(j);
    } catch (e) { here(); }
  }
  place(shape, st) {
    const M = st.mats, m = new THREE.Matrix4(), q = new THREE.Matrix4(), least = TUNE.solid.least, w = shape.w;
    for (let i = 0; i < st.count; i++) {
      const a = i * 16, sx = Math.hypot(M[a], M[a + 1], M[a + 2]), sy = Math.hypot(M[a + 4], M[a + 5], M[a + 6]), sz = Math.hypot(M[a + 8], M[a + 9], M[a + 10]);
      if (Math.max(w[0] * sx, w[2] * sz) < least) continue;
      m.fromArray(M, a); q.copy(m).invert(); const e = q.elements;
      _v.set(shape.cx, shape.cy, shape.cz).applyMatrix4(m);
      const o = { s: shape, x: _v.x, y: _v.y, z: _v.z, r: 0.5 * Math.hypot(w[0] * sx, w[1] * sy, w[2] * sz), i: [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]], k: Math.min(sx, sy, sz), seen: 0 };
      for (let x = Math.floor((o.x - o.r) / CELL); x <= Math.floor((o.x + o.r) / CELL); x++) for (let z = Math.floor((o.z - o.r) / CELL); z <= Math.floor((o.z + o.r) / CELL); z++) { const k = x * 4096 + z, l = this.grid.get(k); if (l) l.push(o); else this.grid.set(k, [o]); }
      this.count++;
    }
  }
  finish() {
    if (this.mine) for (const c of rocks()) if (this.mine.has(`${c.x} ${c.y} ${c.z} ${c.r}`)) c.drawn = true;
    this.mine = null; this.ready = true; for (const go of this.later || []) go(); this.later = null; this.tidy();
  }
  tidy() {
    // (a meal or a tooth inside a coral could not be reached. The plastic lies in the same places in both windows, so for it only rock counts)
    const F = this.game.food, S = this.game.shells; if (F && F.items) for (const it of F.items) if (it.home && this.free(it.home, 0.3, 8, it.type === 'plastic')) it.pos.copy(it.home);
    if (S && S.items) { const a = S.spark.geometry.attributes.position; S.items.forEach((t, i) => { if (!t.land && this.free(t.pos, 0.35)) { a.setXYZ(i, t.pos.x, a.getY(i) < -9999 ? a.getY(i) : t.pos.y + 0.25, t.pos.z); a.needsUpdate = true; } }); }
  }

  // ------------------------------------------------------------ asking
  // whatever of it lies within r of a place, or of the line from it to b
  gather(out, x, y, z, r, b = null, rock = this.only) {
    out.length = 0; const S = ++this.stamp, dx = b ? b.x - x : 0, dy = b ? b.y - y : 0, dz = b ? b.z - z : 0, L = dx * dx + dy * dy + dz * dz;
    const x0 = Math.floor((Math.min(x, x + dx) - r) / CELL), x1 = Math.floor((Math.max(x, x + dx) + r) / CELL), z0 = Math.floor((Math.min(z, z + dz) - r) / CELL), z1 = Math.floor((Math.max(z, z + dz) + r) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const l = this.grid.get(i * 4096 + j); if (!l) continue;
      for (const o of l) {
        if (o.seen === S || (rock && !o.s.rock)) continue; o.seen = S;
        const ex = o.x - x, ey = o.y - y, ez = o.z - z, t = L > 0 ? clamp((ex * dx + ey * dy + ez * dz) / L, 0, 1) : 0, fx = ex - dx * t, fy = ey - dy * t, fz = ez - dz * t, R = o.r + r;
        if (fx * fx + fy * fy + fz * fz < R * R) out.push(o);
      }
    }
    return out;
  }
  // How far a place is from one of them (minus: inside), and which way leads out of it (this.n)
  one(o, x, y, z) {
    const n = this.n, bx = x - o.x, by = y - o.y, bz = z - o.z, away = Math.sqrt(bx * bx + by * by + bz * bz) || 1e-4;
    if (away > o.r + 3) { n.x = bx / away; n.y = by / away; n.z = bz / away; return away - o.r; }
    const m = o.i, G = o.s.g, { h, d, D } = G, X = d[1] * d[2], Y = d[2];
    const lx = m[0] * x + m[1] * y + m[2] * z + m[3], ly = m[4] * x + m[5] * y + m[6] * z + m[7], lz = m[8] * x + m[9] * y + m[10] * z + m[11];
    const gx = (lx - G.o[0]) / h, gy = (ly - G.o[1]) / h, gz = (lz - G.o[2]) / h, cx = clamp(gx, 0, d[0] - 1.001), cy = clamp(gy, 0, d[1] - 1.001), cz = clamp(gz, 0, d[2] - 1.001);
    const i = cx | 0, j = cy | 0, k = cz | 0, u = cx - i, v = cy - j, w = cz - k, a = i * X + j * Y + k;
    const a0 = D[a], a1 = D[a + 1], a2 = D[a + Y], a3 = D[a + Y + 1], b0 = D[a + X], b1 = D[a + X + 1], b2 = D[a + X + Y], b3 = D[a + X + Y + 1];
    const p0 = a0 + (a1 - a0) * w, p1 = a2 + (a3 - a2) * w, q0 = b0 + (b1 - b0) * w, q1 = b2 + (b3 - b2) * w, p = p0 + (p1 - p0) * v, q = q0 + (q1 - q0) * v;
    let s = (p + (q - p) * u) * DOWN; // (in cells)
    let ux = q - p, uy = (p1 - p0) * (1 - u) + (q1 - q0) * u, uz = ((a1 - a0) * (1 - v) + (a3 - a2) * v) * (1 - u) + ((b1 - b0) * (1 - v) + (b3 - b2) * v) * u, g = Math.sqrt(ux * ux + uy * uy + uz * uz);
    if (g < 6) { // (so deep in it, or so far off, that the grid knows no way: straight away from its middle, up a little rather than down)
      ux = bx / away; uy = by / away + (s < 0 ? 0.6 : 0); uz = bz / away; const l = Math.hypot(ux, uy, uz) || 1; n.x = ux / l; n.y = uy / l; n.z = uz / l;
      return s < 0 ? s * h * o.k : Math.max(s * h * o.k, away - o.r);
    }
    ux /= g; uy /= g; uz /= g;
    if (gx !== cx || gy !== cy || gz !== cz) { // (beside its box: the way from the nearest place of the surface that the edge of the box knows)
      const e = Math.max(0, s); ux = gx - cx + ux * e; uy = gy - cy + uy * e; uz = gz - cz + uz * e; s = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1e-4; ux /= s; uy /= s; uz /= s;
    }
    // (back to the sea: a direction on a stretched thing turns, and a length on it shrinks)
    const wx = m[0] * ux + m[4] * uy + m[8] * uz, wy = m[1] * ux + m[5] * uy + m[9] * uz, wz = m[2] * ux + m[6] * uy + m[10] * uz, l = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1;
    n.x = wx / l; n.y = wy / l; n.z = wz / l;
    return (s * h) / l;
  }
  // the nearest of a list
  dist(list, x, y, z) {
    let best = 1e9; const n = this.n, m = this.m;
    for (const o of list) { const d = this.one(o, x, y, z); if (d < best) { best = d; m.x = n.x; m.y = n.y; m.z = n.z; } }
    n.x = m.x; n.y = m.y; n.z = m.z; return best;
  }
  // Moves a place out until nothing is nearer than r. Says whether it had to
  free(p, r, rounds = 8, rock = this.only) {
    if (!this.ready) return false;
    const L = this.gather(this.sight, p.x, p.y, p.z, r + 0.5, null, rock); if (!L.length) return false;
    let moved = false;
    for (let k = 0; k < rounds; k++) { const d = this.dist(L, p.x, p.y, p.z); if (d >= r - 1e-3) break; const g = (r - d) * 1.02 + 1e-3; p.x += this.n.x * g; p.y += this.n.y * g; p.z += this.n.z * g; moved = true; }
    // (wedged between two of them, each of which only hands it to the other: straight up until there is room)
    if (moved && rounds >= 8) for (let k = 0; k < 24 && p.y < -0.9 && this.dist(this.gather(L, p.x, p.y, p.z, r + 0.5, null, rock), p.x, p.y, p.z) < 0; k++) p.y += 0.4;
    return moved;
  }
  // what the race asks: is she touching rock? Which way is out, or null. (p, r: a ball of hers, for what is still a ball)
  touches(p, r) { return !this.ready ? balls(p, r) : this.touch > 0.6 ? this.wall : balls(p, r, true); }
  get only() { const P = this.game.play; return !!(P && P.on); }

  // ------------------------------------------------------------ the lens
  get rig() { return this.game.rig; }
  isLens(p) { return this.ready && this.on && this.rig && p === this.rig.pos; }
  isHer(p) { return this.ready && this.on && this.game.player && p === this.game.player.pos && this.game.player.mode === 'swim'; }
  // How far from her toward where it wants to be the lens may go (0..1): as long as it sees her, and where it stands it needs room round it (r)
  clear(a, b, r) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz); if (L < 1e-3) return 1;
    const l = this.gather(this.sight, a.x, a.y, a.z, r, b); if (!l.length) return 1;
    let s = 0, good = 0;
    for (let k = 0; k < 60; k++) {
      const t = s / L, d = this.dist(l, a.x + dx * t, a.y + dy * t, a.z + dz * t);
      if (d >= r) good = t; else if (d < 0.03 && k) return good;
      if (s >= L) return good;
      s = Math.min(L, s + (d > r ? Math.max(0.05, (d - r) * 0.95) : Math.max(0.05, d * 0.7)));
    }
    return good;
  }

  // ------------------------------------------------------------ her
  // Once a frame, after she has moved. She is three balls: nose, middle, tail. They are eased out of whatever they touch, the part of her speed
  // that points into it is taken away, and some of it is given back along it: held straight at a coral she is led over it or round it
  slide(P, dt) {
    const T = TUNE.solid, S = P.size, p = P.pos, v = P.vel, f = P.forward(_f), V = P.maxSpeed, skin = T.skin * S, last = this.at;
    const went = Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z), far = went > 3 + V * 4 * dt; // (she has been put somewhere: there and then out of it)
    const l = this.gather(this.list, p.x, p.y, p.z, S * 0.62 + skin + 0.2);
    this.brushT -= dt; this.rubT -= dt; this.touch = 0;
    if (!l.length) { last.copy(p); if (this.rubT <= 0) this.lead.t = 0; this.calm(P, dt); return; }
    if (far) this.free(p, S * 0.3 + 0.02, 24);
    const rest = far ? 1e9 : went + T.out * dt; let moved = 0, hx = 0, hy = 0, hz = 0, hard = 0, turn = 0;
    const body = this.body || (this.body = [[0, 0], [0, 0], [0, 0]]); body[0][0] = T.nose[0] * S; body[0][1] = T.nose[1] * S; body[1][0] = 0; body[1][1] = T.middle * S; body[2][0] = T.tail[0] * S; body[2][1] = T.tail[1] * S;
    for (let round = 0; round < 6; round++) {
      let any = false;
      for (let q = 0; q < 3; q++) {
        const at = body[q][0], r = body[q][1], n = this.n;
        const d = this.dist(l, p.x + f.x * at, p.y + f.y * at, p.z + f.z * at) - r; if (d > skin) continue;
        // (the sand below her holds too: what would press her into it leads her aside)
        if (n.y < 0 && p.y < bedY(p.x, p.z) + S * 0.42) { const h = Math.hypot(n.x, n.z); if (h > 0.05) { n.x /= h; n.z /= h; n.y = 0; } }
        const near = 1 - clamp(d / skin, 0, 1), vn = v.x * n.x + v.y * n.y + v.z * n.z;
        if (d < 0) { const g = Math.min(-d, Math.max(0, rest - moved)); if (g > 0) { p.x += n.x * g; p.y += n.y * g; p.z += n.z * g; moved += g; } any = true; }
        if (round === 0 && near > this.touch) { this.touch = near; this.wall.x = n.x; this.wall.y = n.y; this.wall.z = n.z; }
        // (within the skin the speed into it fades, at the surface there is none left)
        const take = vn < 0 ? -vn * near : 0; if (take > 0) { v.x += n.x * take; v.y += n.y * take; v.z += n.z * take; if (take > hard) { hard = take; hx = n.x; hy = n.y; hz = n.z; } }
        if (q === 0 && round === 0) turn = near;
      }
      if (!any) break;
    }
    // (a dash up out of a notch: what eases her out came on top of it, and she shot out. The rest of it can wait a frame)
    if (!far) { const dx = p.x - last.x, dy = p.y - last.y, dz = p.z - last.z, net = Math.sqrt(dx * dx + dy * dy + dz * dz), most = Math.max(went, V * 2 * dt) + T.out * dt; if (net > most) { const k = most / net; p.set(last.x + dx * k, last.y + dy * k, last.z + dz * k); } }
    last.copy(p);
    if (hard > 0) {
      P.bump(hard, hx, hy, hz, V);
      if (P.pushing && P.control) this.along(P, dt, hx, hy, hz, hard, V, S, l);
      // her nose follows the wall, unless she is steering herself
      if (turn > 0 && P.pushing) this.veer(P, dt, f, hx, hy, hz, turn);
      if (this.touch >= 0.5) this.brush(P);
    } else if (this.rubT <= 0) this.lead.t = Math.max(0, this.lead.t - dt * 2);
    this.calm(P, dt);
  }
  veer(P, dt, f, nx, ny, nz, turn) {
    const side = f.x * nz - f.z * nx, on = clamp(-(f.x * nx + f.z * nz) * 1.6, 0, 1) * (this.lead.t > 0 ? 1 - Math.abs(this.lead.y) : 1);
    if (P.keyTurn || Math.abs(P.aimYaw - P.yaw) > 0.5 || P.fair || Math.abs(f.y) > 0.95 || Math.abs(side) <= 0.12 || Math.abs(ny) >= 0.75) return;
    const by = -Math.sign(side) * TUNE.solid.steer * turn * on * Math.min(1, Math.abs(side) * 1.6) * dt; P.yaw += by; P.aimYaw += by;
  }
  // The same for what stopped her elsewhere: a plate of the ship, a stone that is still a ball. n: which way it pushes her, hard: how much of her
  // speed it took. (These used to hold whoever swam on at them, until after five seconds she was put back where she had come from)
  rub(P, n, hard) {
    if (P.mode !== 'swim' || P.entangled) return;
    this.rubT = 0.25; if (!P.pushing || !P.control) return;
    // (in the rooms of the ship more gently: there the lens has no way back, and led on fast she turned into it)
    const W = this.game.wreck, k = W && W.ready && W.roomAt(P.pos) ? TUNE.solid.ship : 1;
    this.along(P, this.dt, n.x, n.y, n.z, hard * k, P.maxSpeed * k, P.size, this.list);
    this.veer(P, this.dt, P.forward(_f), n.x, n.y, n.z, 1); this.brush(P);
  }
  stopped(P, n) { const v = P.vel, vn = v.x * n.x + v.y * n.y + v.z * n.z; if (vn >= 0) return; P.bump(-vn, n.x, n.y, n.z, P.maxSpeed); v.x -= n.x * vn; v.y -= n.y * vn; v.z -= n.z * vn; this.rub(P, n, -vn); }
  // how much room there is round a place: rock and coral, what is still a ball, and the plates of the ship
  room(l, x, y, z) { const W = this.game.wreck; let d = Math.min(this.dist(l, x, y, z), gap(x, y, z)); if (W && W.ready && W.gap) d = Math.min(d, W.gap(x, y, z)); return d; }
  // some of the speed that went into it comes back along it. With nothing to go along (nose on), toward the side with the most room
  along(P, dt, nx, ny, nz, hard, V, S, l) {
    const T = TUNE.solid, v = P.vel, L = this.lead, p = P.pos, sp = Math.hypot(v.x, v.y, v.z);
    if (L.t <= 0 || L.x * nx + L.y * ny + L.z * nz < -0.75) {
      // (eight ways round it, seen from her: over it a little rather than under it, and on as she was going)
      const ax = Math.abs(ny) > 0.92 ? 1 : nz, az = Math.abs(ny) > 0.92 ? 0 : -nx, al = Math.hypot(ax, az) || 1, sx = ax / al, sz = az / al; // (level, along the wall)
      const ux = -ny * nx, uy = 1 - ny * ny, uz = -ny * nz, ul = Math.hypot(ux, uy, uz) || 1; let best = -1e9;
      for (let k = 0; k < 8; k++) {
        const c = Math.cos(k * 0.7854), s = Math.sin(k * 0.7854); let x = sx * c + (ux / ul) * s, y = (uy / ul) * s, z = sz * c + (uz / ul) * s; const e = Math.hypot(x, y, z) || 1; x /= e; y /= e; z /= e;
        const R = S * 1.1 + 0.5, qx = p.x + x * R, qy = p.y + y * R, qz = p.z + z * R, fw = this.fw || (this.fw = new THREE.Vector3()); P.forward(fw);
        let room = Math.min(this.room(l, qx, qy, qz), S) + 0.7 * Math.min(S, this.room(l, qx + fw.x * R, qy + fw.y * R, qz + fw.z * R));
        room += S * (0.35 * y + (sp > 0.1 ? (0.5 * (x * v.x + y * v.y + z * v.z)) / Math.max(sp, V * 0.3) : 0)); if (qy < bedY(qx, qz) + S * 0.4 || qy > -S * 0.2) room -= S * 2;
        if (room > best) { best = room; L.x = x; L.y = y; L.z = z; }
      }
      L.t = 0.7;
    } else L.t -= dt;
    // (along the wall as it is here)
    const d = L.x * nx + L.y * ny + L.z * nz; let x = L.x - nx * d, y = L.y - ny * d, z = L.z - nz * d; const e = Math.hypot(x, y, z); if (e < 0.05) { L.t = 0; return; } x /= e; y /= e; z /= e;
    const has = v.x * x + v.y * y + v.z * z, want = V * Math.min(1, lerp(T.along[0], T.along[1], clamp((S - 0.4) / 1.6, 0, 1)) * (1 + this.slow)); if (has < want) { const g = Math.min(want - has, hard + V * T.quick * dt); v.x += x * g; v.y += y * g; v.z += z * g; }
  }
  // Swimming and not getting on (a notch between two of them): another way is taken, back out if there is no better one, long before anybody would call it stuck
  calm(P, dt) {
    if (!P.pushing || !P.control || P.grabbed) { this.markT = 0; this.slow = 0; this.mark.copy(P.pos); return; }
    if ((this.markT += dt) < 0.6) return;
    const far = this.mark.distanceTo(P.pos); this.markT = 0; this.mark.copy(P.pos);
    if (far > P.size * 0.35 || (this.touch <= 0 && this.rubT <= 0)) { this.slow = 0; return; }
    this.slow += far < P.size * 0.1 ? 2 : 1; this.lead.t = 0; // (not getting on at all: at once)
    if (this.slow < 2) return;
    let best = -1e9; const p = P.pos, S = P.size, R = S * 1.3 + 0.4, L = this.gather(this.sight, p.x, p.y, p.z, R * 2);
    for (let k = 0; k < 14; k++) {
      const up = k < 8 ? 0 : k < 12 ? 0.8 : k === 12 ? 1 : -1, a = k * 0.7854 + this.slow, h = Math.sqrt(1 - up * up), x = Math.sin(a) * h, y = up, z = Math.cos(a) * h; let room = 1e9;
      for (let q = 1; q <= 3; q++) { const t = (R * q) / 2; room = Math.min(room, this.room(L, p.x + x * t, p.y + y * t, p.z + z * t) + (q - 1) * S * 0.15); if (p.y + y * t < bedY(p.x + x * t, p.z + z * t) + S * 0.4 || p.y + y * t > -S * 0.15) room -= S; }
      room += S * 0.2 * up; if (room > best) { best = room; _v.set(x, y, z); }
    }
    P.vel.addScaledVector(_v, P.maxSpeed * 0.8); this.lead.x = _v.x; this.lead.y = _v.y; this.lead.z = _v.z; this.lead.t = 0.9;
    // (and she looks where she is being led)
    if (!P.fair) { const by = wrapAngle(Math.atan2(_v.x, _v.z) - P.yaw); if (Math.abs(_v.y) < 0.95) P.aimYaw = P.yaw + clamp(by, -0.6, 0.6); P.aimPitch += (Math.asin(clamp(_v.y, -1, 1)) * 0.7 - P.aimPitch) * 0.6; }
  }
  // a soft brush as she slides along
  brush(P) {
    const v = P.vel.length(); if (this.brushT > 0 || v < 1) return;
    this.brushT = 0.38; const A = this.game.audio, k = clamp(v / P.maxSpeed, 0, 1);
    if (A && A.ready && A.noiseHit) A.noiseHit(A.now, 0.22, 'bandpass', 620, 380, 0.045 * k, 0.7);
  }
}

export const makeSolids = (game) => new Solids(game);
