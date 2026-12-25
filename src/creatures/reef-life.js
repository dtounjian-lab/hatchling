// Fish with a life of their own, a few at a time, next to the schools: pairs that feed their way over the rock and slip
// into a hole when she comes too fast, a goliath grouper that has himself cleaned at the arch and then takes a turn round
// it beside her, a string of tarpon that rolls past at the height of her eyes.
// Each group has a brain here that says where every fish wants to be; how it gets there (turning, beating, banking) is
// the same as for every other fish (FishSchools._integrate). They answer to whichever turtle is nearer, never to "me",
// so both players see them do the same thing.
import * as THREE from 'three';
import { resolve as resolveCollider } from '../world/colliders.js';
import { mulberry32, clamp, lerp, smoothstep } from '../core/util.js';
import { M } from './sealife.js';

const D = 7, DS = 10, SEED = 16, FLOOR = 18, DR = 19, FEAR = 17, SIZE = 15, STRIDE = 29, TAU = Math.PI * 2;
const _hit = new THREE.Vector3(), _p = new THREE.Vector3(), _sandC = new THREE.Color(0x9a8d6e);

// ---------------------------------------------------------------- who is about
// The turtles as the fish see them: where, how big, how fast. (One list, the same on both screens)
const seen = [{ on: false }, { on: false }];
export function watchTurtles(game, dt) {
  const L = (game && game.players) || [];
  for (let i = 0; i < 2; i++) {
    const o = seen[i], p = L[i];
    if (!p || !p.pos || p.visible === false) { o.on = false; continue; }
    if (!o.on || (p.pos.x - o.x) ** 2 + (p.pos.z - o.z) ** 2 > 9) { o.x = p.pos.x; o.y = p.pos.y; o.z = p.pos.z; o.vx = o.vy = o.vz = 0; }
    const k = Math.min(1, dt * 5);
    o.vx += ((p.pos.x - o.x) / dt - o.vx) * k; o.vy += ((p.pos.y - o.y) / dt - o.vy) * k; o.vz += ((p.pos.z - o.z) / dt - o.vz) * k;
    o.x = p.pos.x; o.y = p.pos.y; o.z = p.pos.z; o.spd = Math.hypot(o.vx, o.vy, o.vz); o.size = p.size || 1; o.yaw = p.yaw || 0; o.on = p.pos.y < 0.4;
  }
}
function nearest(x, y, z) {
  let b = null, bd = 1e9;
  for (const o of seen) if (o.on) { const d = Math.hypot(o.x - x, o.y - y, o.z - z); if (d < bd) { bd = d; b = o; } }
  if (b) b.d = bd;
  return b;
}

// ---------------------------------------------------------------- the name, once in a life
const LINES = {
  snook: 'Snook, waiting in the lee of the bar for breakfast to drift by',
  tarpon: 'Tarpon, the silver king, on their way along the coast',
  goliath_grouper: 'A goliath grouper, as big as a car. He only wants to look at you',
  spotted_eagle_ray: 'Spotted eagle rays, flying more than swimming',
};
function tell(F, kind) {
  const G = F.game;
  if (!G || !G.ui || !G.stats || G.state !== 'play') return;
  const named = G.stats.named || (G.stats.named = {}); // (kept with the life, so a life picked up again does not repeat itself)
  if (named[kind]) return;
  named[kind] = 1;
  G.ui.toast(LINES[kind], 'good');
}

// ---------------------------------------------------------------- steering one fish
// toward a point, nose first, slowing as it gets there; `v` its speed on the way
function go(f, o, x, y, z, v, bl) {
  const dx = x - f[o], dy = y - f[o + 1], dz = z - f[o + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
  f[o + D] = dx / l; f[o + D + 1] = dy / l; f[o + D + 2] = dz / l;
  const facing = f[o + D] * f[o + 3] + f[o + D + 1] * f[o + 4] + f[o + D + 2] * f[o + 5];
  f[o + DS] = v * Math.min(1, 0.12 + l / (1.6 * bl)) * (0.35 + 0.65 * Math.max(0, facing));
  f[o + DR] *= 0.86; f[o + DR + 1] *= 0.86; f[o + DR + 2] *= 0.86;
  return l;
}
// in one place, pointing one way, sculling with its fins
function hang(f, o, x, y, z, hx, hy, hz, bl, stiff = 1.4) {
  f[o + D] = hx; f[o + D + 1] = hy; f[o + D + 2] = hz; f[o + DS] = 0;
  let kx = (x - f[o]) * stiff, ky = (y - f[o + 1]) * stiff, kz = (z - f[o + 2]) * stiff;
  const l = Math.sqrt(kx * kx + ky * ky + kz * kz), m = 0.9 * bl;
  if (l > m) { kx *= m / l; ky *= m / l; kz *= m / l; }
  f[o + DR] = kx; f[o + DR + 1] = ky; f[o + DR + 2] = kz;
}
// out of the rock and out of her way (every few frames)
function shoulder(F, s, o, i, rock = true) {
  const f = s.f, bl = s.bl * f[o + SIZE];
  if ((F.frame + i) % 3) return;
  f[o + FLOOR] = s.life && s.life.wall ? -1e9 : F._top(f[o], f[o + 2]) + 0.12 + bl * 0.2;
  if (rock && s.camDist < 45) {
    _hit.set(f[o], f[o + 1], f[o + 2]);
    if (resolveCollider(_hit, bl * 0.25)) { f[o + DR] += (_hit.x - f[o]) * 6; f[o + DR + 1] += (_hit.y - f[o + 1]) * 6; f[o + DR + 2] += (_hit.z - f[o + 2]) * 6; }
  }
  const T = nearest(f[o], f[o + 1], f[o + 2]);
  const r = T ? 0.5 + T.size * 0.75 + bl * 0.35 : 0;
  if (T && T.d < r) { const k = (r - T.d) / r * 3 / (T.d || 0.1); f[o + DR] += (f[o] - T.x) * k; f[o + DR + 1] += (f[o + 1] - T.y) * k * 0.6; f[o + DR + 2] += (f[o + 2] - T.z) * k; }
}
const finish = (s) => { const f = s.f; let x = 0, y = 0, z = 0; for (let o = 0; o < f.length; o += STRIDE) { x += f[o]; y += f[o + 1]; z += f[o + 2]; } s.anchor.set(x / s.n, y / s.n, z / s.n); };

// ---------------------------------------------------------------- feeding, hiding, coming along
// One to three fish that live on a piece of reef. o.life: shy (how near she may come, in units), curious (0 to 1: how
// likely they come along with her), sand (they root in the sand instead of picking at rock), range (how far they feed)
function browse(F, s) {
  const L = { shy: 2.6, curious: 0.3, sand: false, range: 9, ...s.opts.life }, r = s.rnd, f = s.f, bl = s.bl, C = s.center, eat = [], P = F.game && F.game.particles;
  for (let t = 0; t < 90 && eat.length < 9; t++) {
    const a = r() * TAU, d = Math.sqrt(r()) * L.range, x = C.x + Math.cos(a) * d, z = C.z + Math.sin(a) * d, h = F._rock(x, z);
    if (L.sand ? h > 0.05 : h < 0.3) continue;
    if (t < 70 && F.reef && F.reef.grownAt && F.reef.grownAt(x, z, bl * 0.75)) continue; // (beside the coral, not in it)
    eat.push([x, F._top(x, z), z]);
  }
  if (L.spots) eat.splice(0, 99, ...L.spots); // (on the side of a wall: [x, y, z, nx, nz])
  if (!eat.length) eat.push([C.x, F._top(C.x, C.z), C.z]);
  // the hole: the foot of the highest rock about
  let hole = null, best = 0.3;
  for (let t = 0; t < 80; t++) {
    const a = r() * TAU, d = Math.sqrt(r()) * (L.range + 3), x = C.x + Math.cos(a) * d, z = C.z + Math.sin(a) * d;
    if (F._rock(x, z) > 0.2) continue;
    let hi = 0, hx = 0, hz = 0;
    for (let k = 0; k < 6; k++) { const c = Math.cos(k * 1.047), q = Math.sin(k * 1.047), h = F._rock(x + c * 1.1, z + q * 1.1); if (h > hi) { hi = h; hx = c; hz = q; } }
    if (hi > best) { best = hi; hole = [x + hx * 0.35, F._top(x, z) + 0.2 + bl * 0.32, z + hz * 0.35, -hx, -hz]; }
  }
  if (L.spots) { const q = L.spots[0]; hole = [q[0] + q[3] * bl * 0.55, q[1] - 2.2, q[2] + q[4] * bl * 0.55, q[3], q[4]]; }
  if (!hole) hole = [eat[0][0], eat[0][1] + bl, eat[0][2], 1, 0];
  const S = { mode: 'eat', wall: !!L.spots, t: 2 + r() * 5, at: eat[Math.floor(r() * eat.length)], calm: 0, cool: 6 + r() * 12, ang: r() * TAU };
  s.life = S;
  return (dt, time) => {
    const T = nearest(s.anchor.x, s.anchor.y, s.anchor.z), d = T ? T.d : 99;
    S.t -= dt; S.cool -= dt;
    // too near, or coming too fast: into the hole, one after the other
    const scare = T && (d < L.shy * 0.55 + T.size * 0.4 || (T.spd > 3.2 && d < L.shy + 1.5 + T.size) || (T.spd > 5.5 && d < 11));
    if (scare && S.mode !== 'hide') { S.mode = 'hide'; S.t = 3.5 + r() * 3; }
    if (S.mode === 'hide') {
      if (S.t <= 0 && d > L.shy + 1) { S.mode = 'go'; S.t = 12; S.cool = 14; S.at = eat[Math.floor(r() * eat.length)]; } // (and out again, noses first)
    } else if (S.mode === 'along') {
      if (S.t <= 0 || d > 14 || Math.hypot(s.anchor.x - C.x, s.anchor.z - C.z) > L.range + 26) { S.mode = 'go'; S.t = 14; S.cool = 28 + r() * 20; S.at = eat[Math.floor(r() * eat.length)]; }
    } else {
      if (S.cool <= 0 && T && d < 8.5 && T.spd < 3.4) { if (r() < L.curious) { S.mode = 'along'; S.t = 7 + r() * 6; } S.cool = 9; }
      else if (S.t <= 0) { if (S.mode === 'eat') { S.at = eat[Math.floor(r() * eat.length)]; S.mode = 'go'; S.t = 11; } else { S.mode = 'eat'; S.t = 5 + r() * 7; } }
    }
    let there = 0;
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const b = bl * f[o + SIZE], a = S.ang + i * 2.1, seed = f[o + SEED];
      if (S.mode === 'hide') {
        const l = go(f, o, hole[0] + hole[4] * (i - (s.n - 1) / 2) * bl * 0.7, hole[1], hole[2] - hole[3] * (i - (s.n - 1) / 2) * bl * 0.7, s.cruise * 3.2, bl);
        if (l < bl * 0.7) hang(f, o, hole[0] + hole[4] * (i - (s.n - 1) / 2) * bl * 0.7, hole[1], hole[2] - hole[3] * (i - (s.n - 1) / 2) * bl * 0.7, hole[3], 0, hole[4], bl); // (looking out)
        f[o + FEAR] = Math.max(f[o + FEAR], l > bl ? 0.5 : 0);
      } else if (S.mode === 'along') {
        // off her shoulder, a little behind, never in her face
        const vl = T.spd > 0.4 ? T.spd : 1, dx = T.spd > 0.4 ? T.vx / vl : f[o + 3], dz = T.spd > 0.4 ? T.vz / vl : f[o + 5], side = (i % 2 ? 1 : -1) * (seed < 0.5 ? 1 : -1), k = 1.5 + T.size * 0.9 + i * 0.5;
        go(f, o, T.x + dz * side * k - dx * (0.4 + i * bl), T.y + 0.25 * Math.sin(time * 0.7 + seed * 9) + 0.2, T.z - dx * side * k - dz * (0.4 + i * bl), Math.max(s.cruise, T.spd * 1.25), bl);
      } else {
        // the one behind keeps to the one in front; over the food each finds its own bite
        const face = S.at.length > 3, hx = face ? S.at[3] : Math.cos(a), hz = face ? S.at[4] : Math.sin(a), out = 0.42 * b, up = face ? 0 : (L.sand ? 0.5 : 0.42) * b, aside = face ? (i - (s.n - 1) / 2) * b * 1.1 : 0;
        const px = S.at[0] + hx * (out + (face ? 0.1 : i * b * 0.55)) + hz * aside, py = S.at[1] + up + 0.06 + aside * 0.3, pz = S.at[2] + hz * (out + (face ? 0.1 : i * b * 0.55)) - hx * aside;
        const l = Math.hypot(px - f[o], py - f[o + 1], pz - f[o + 2]);
        if (S.mode === 'go' && l > 1.1 * bl) go(f, o, px, Math.max(py, l > 2 ? f[o + FLOOR] + 0.7 : -99) + Math.min(1.2, l * 0.12), pz, s.cruise * (i ? 1.12 : 1), bl);
        else {
          there++;
          // head down: a bite, a look, a bite
          const beat = time * (L.sand ? 1.5 : 2.3) + seed * 40, bite = Math.max(0, Math.sin(beat)) ** 6, look = Math.sin(time * 0.35 + seed * 20) > 0.72;
          const pit = look ? 0.05 : face ? -0.12 : L.sand ? -0.72 : -0.5, ch = Math.sqrt(1 - pit * pit);
          hang(f, o, px - hx * bite * b * 0.13, py - bite * b * 0.13 * (look ? 0 : 1), pz - hz * bite * b * 0.13, -hx * ch, pit, -hz * ch, bl, 2.4);
          if (L.sand && bite > 0.9 && !look && s.camDist < 22 && P && P.sand && (s.puff = (s.puff || 0) - dt) < 0) { s.puff = 0.7; P.sand.burst(_p.set(S.at[0], S.at[1] + 0.05, S.at[2]), 9, 0.5, 0.7, 0.07, _sandC, 1.1); }
        }
      }
      shoulder(F, s, o, i, S.mode !== 'hide');
    }
    if (S.mode === 'go' && there === s.n) { S.mode = 'eat'; S.t = 5 + r() * 7; }
    if (S.mode === 'eat') S.ang += dt * 0.03;
    finish(s);
  };
}

// ---------------------------------------------------------------- the goliath at the arch
// He hangs at its mouth with his own mouth open while the cleaners go over him. She comes: he turns to look. She stays:
// he takes a slow turn round the arch and through it, at her pace if she swims with him, and goes back to his place.
function sentinel(F, s) {
  const o0 = s.opts, post = s.center.clone(), way = (o0.way || []).map((p) => new THREE.Vector3(...p)), f = s.f, S = { mode: 'post', t: 0, i: 0, cool: 10, gape: 0.8 };
  s.life = S; s.gape = 0;
  let hx = s.face.x, hz = s.face.z;
  return (dt, time) => {
    const x = f[0], y = f[1], z = f[2], T = nearest(x, y, z), d = T ? T.d : 99;
    S.cool -= dt;
    let gape = 0.12 + 0.1 * Math.sin(time * 1.1); // (breathing)
    if (S.mode === 'post') {
      if (T && d < 20) {
        // the look: slowly round, and then he holds it
        const wx = (T.x - x) / d, wz = (T.z - z) / d, k = Math.min(1, dt * 0.7);
        hx += (wx - hx) * k; hz += (wz - hz) * k; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
        S.t += dt;
        if (d < 15) tell(F, 'goliath_grouper');
        if (S.t > 6 && S.cool < 0 && d < 13 && way.length) { S.mode = 'stroll'; S.i = 0; S.t = 0; }
      } else { S.t = Math.max(0, S.t - dt); const k = Math.min(1, dt * 0.25); hx += (s.face.x - hx) * k; hz += (s.face.z - hz) * k; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l; gape = 0.75 + 0.2 * Math.sin(time * 0.9); }
      const ty = post.y + 0.22 * Math.sin(time * 0.37);
      const dy = T && d < 20 ? clamp((T.y - y) / d, -0.25, 0.25) : 0.04;
      if (Math.hypot(post.x - x, post.z - z) > s.bl * 0.8) go(f, 0, post.x, ty, post.z, s.cruise * 2.6, s.bl); else hang(f, 0, post.x, ty, post.z, hx, dy, hz, s.bl, 0.5);
    } else {
      const w = way[S.i], beside = T && d < 13, v = beside ? clamp(T.spd * 1.02, 1.3, 3.2) : 1.5;
      // (he waits for her: slower and slower the further back she is)
      const wait = T && d > 13 && d < 30 ? 0.45 : 1;
      if (go(f, 0, w.x, w.y, w.z, v * wait, s.bl * 0.35) < 2.4) { S.i++; if (S.i >= way.length) { S.mode = 'post'; S.cool = 26; S.t = 0; hx = f[3]; hz = f[5]; } }
    }
    s.gape += (gape - s.gape) * Math.min(1, dt * 2.2);
    if (F.frame % 4 === 0) f[FLOOR] = F._under(x, z) + s.bl * 0.2;
    s.busy = S.mode !== 'post' || (T && d < 5);
    s.anchor.set(x, y, z);
  };
}

// ---------------------------------------------------------------- the cleaners
// Young porkfish over the grouper's back and cheeks, a peck here and there; when he swims off they wait at his place.
function clean(F, s) {
  const f = s.f, r = s.rnd, host = s.opts.host, home = s.center.clone(), at = [];
  for (let i = 0; i < s.n; i++) at.push({ t: 0, u: 0, a: 0, k: 1 });
  return (dt, time) => {
    const h = host.f, H = host.bl * h[SIZE], busy = host.busy;
    const fx = h[3], fy = h[4], fz = h[5], q = Math.hypot(fx, fz) || 1, lx = fz / q, lz = -fx / q;
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const c = at[i], seed = f[o + SEED];
      if ((c.t -= dt) < 0) { c.t = 2.5 + r() * 4; c.u = i === 0 ? 0.47 : lerp(-0.3, 0.42, r()); c.a = i === 0 ? -0.2 : (r() - 0.35) * 2.6; c.k = r() < 0.5 ? -1 : 1; }
      if (busy) {
        const a = seed * TAU + time * 0.5;
        go(f, o, home.x + Math.cos(a) * 1.3, home.y - 0.2 + 0.4 * Math.sin(time * 0.6 + seed * 9), home.z + Math.sin(a) * 1.3, s.cruise, s.bl);
      } else {
        // how thick he is there: about a sixth of his length each way at the shoulder
        const w = H * 0.155 * Math.sqrt(Math.max(0.05, 1 - ((c.u - 0.12) / 0.5) ** 2)), v = H * 0.17 * Math.sqrt(Math.max(0.05, 1 - ((c.u - 0.1) / 0.55) ** 2));
        const nx = lx * Math.cos(c.a) * c.k, ny = Math.sin(c.a), nz = lz * Math.cos(c.a) * c.k, off = 1 + (0.1 + 0.08 * Math.max(0, Math.sin(time * 3.1 + seed * 30))) * s.bl / w * 2.2;
        const front = i === 0; // (one is always at his lips)
        const x = h[0] + fx * H * c.u + (front ? fx * 0.3 : nx * w * off), y = h[1] + fy * H * c.u + (front ? -0.1 : ny * v * off), z = h[2] + fz * H * c.u + (front ? fz * 0.3 : nz * w * off);
        const l = Math.hypot(x - f[o], y - f[o + 1], z - f[o + 2]);
        if (l > s.bl * 1.4) go(f, o, x, y, z, s.cruise * 1.3, s.bl);
        else hang(f, o, x, y, z, front ? -fx : -nx * 0.8 + fx * 0.5, front ? 0 : -ny * 0.6, front ? -fz : -nz * 0.8 + fz * 0.5, s.bl, 3);
      }
      if ((F.frame + i) % 5 === 0) f[o + FLOOR] = F._top(f[o], f[o + 2]) + 0.15;
    }
    finish(s);
  };
}

// ---------------------------------------------------------------- the string that rolls past
// Big fish one behind the other, out of the haze on one side, across her way at the height of her eyes, slower and slower
// as they pass, one after the other rolling a side into the sun, and off into the haze on the other side.
// o.pass: { zone: [z0, z1] where, first and every: seconds, gap: body lengths between them, near: how close, slow: speed as they pass }
function parade(F, s) {
  const o0 = { first: 14, every: [80, 130], gap: 1.0, near: 8, slow: 2.3, fast: 7, depth: [-14, -1.7], ...s.opts.pass }, f = s.f, r = s.rnd, S = { on: false, t: o0.first, u: 0 }, P0 = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3();
  s.life = S;
  const reach = 58, len = (s.n - 1) * o0.gap * s.bl;
  const think = (dt, time) => {
    const T = nearest(s.anchor.x, s.anchor.y, s.anchor.z);
    if (!S.on) {
      s.center.set(0, -400, 0); s.anchor.copy(s.center); // (nowhere, until they are due)
      if (!T || T.z < o0.zone[0] || T.z > o0.zone[1] || T.y > -0.6) return;
      if ((S.t -= dt) > 0) return;
      // across her way, a little ahead: from the side with more water
      const sp = Math.hypot(T.vx, T.vz), hx = sp > 0.5 ? T.vx / sp : Math.sin(T.yaw), hz = sp > 0.5 ? T.vz / sp : Math.cos(T.yaw), k = r() < 0.5 ? 1 : -1;
      const an = (r() - 0.35) * 0.5; // (never quite square on: more a long slant toward the way she is going)
      dir.set(hz * k * Math.cos(an) + hx * Math.sin(Math.abs(an)), 0, -hx * k * Math.cos(an) + hz * Math.sin(Math.abs(an))).normalize();
      side.set(hx, 0, hz);
      S.on = true; S.u = -reach; S.fw = 0; S.y = T.y;
      P0.set(T.x + hx * (o0.near + sp * 6), T.y, T.z + hz * (o0.near + sp * 6));
      for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) { f[o] = P0.x + dir.x * (S.u - i * o0.gap * s.bl); f[o + 1] = T.y; f[o + 2] = P0.z + dir.z * (S.u - i * o0.gap * s.bl); f[o + 3] = dir.x; f[o + 4] = 0; f[o + 5] = dir.z; f[o + DR] = f[o + DR + 1] = f[o + DR + 2] = 0; }
      s.asleep = false;
    }
    // where the middle of the string is with respect to her
    const mid = S.u - len / 2, a = Math.abs(mid), slow = 1 - smoothstep(len / 2 + 2, len / 2 + 26, a), v = lerp(o0.fast, o0.slow, slow);
    S.u += v * dt;
    if (T) {
      // (while they pass they keep up with her, so it is one long slant across her bows and not a line she leaves behind)
      const lead = o0.near + T.size * 1.2, al = (T.x + side.x * lead - P0.x) * side.x + (T.z + side.z * lead - P0.z) * side.z, by = mid < len * 0.45;
      S.fw += ((by ? clamp((T.vx * side.x + T.vz * side.z) + al * 0.9, -2, 7) : 0) - S.fw) * Math.min(1, dt * 1.5);
      P0.x += side.x * S.fw * dt; P0.z += side.z * S.fw * dt;
      S.y += (clamp(T.y + 0.9, o0.depth[0], o0.depth[1]) - S.y) * Math.min(1, dt * 0.6);
      if (Math.min(Math.abs(mid), Math.abs(S.u)) < 9 && T.d < 24) tell(F, s.kind);
    }
    let x0 = 0, y0 = 0, z0 = 0;
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const seed = f[o + SEED], u = S.u - i * o0.gap * s.bl + (seed - 0.5) * s.bl * 0.5, w = Math.sin(u * 0.055 + 0.8) * 3.2 + ((i * 0.618) % 1 - 0.5) * s.bl * 0.95, yy = S.y + ((i * 0.382) % 1 - 0.5) * s.bl * 0.62 + 0.35 * Math.sin(u * 0.11 + seed * 6);
      const x = P0.x + dir.x * u + side.x * w, z = P0.z + dir.z * u + side.z * w, y = Math.max(yy, f[o + FLOOR] + s.bl * 0.25);
      const ahead = 3.5, wa = Math.sin((u + ahead) * 0.055 + 0.8) * 3.2 - Math.sin(u * 0.055 + 0.8) * 3.2;
      const sl = clamp(S.fw / v, -0.9, 0.9) * ahead, hx = dir.x * ahead + side.x * (wa + sl), hz = dir.z * ahead + side.z * (wa + sl), hl = Math.hypot(hx, hz);
      f[o + D] = hx / hl; f[o + D + 1] = clamp((y - f[o + 1]) * 0.15, -0.25, 0.25); f[o + D + 2] = hz / hl; f[o + DS] = Math.hypot(v, S.fw);
      const e = clamp((x - f[o]) * 1.2, -3, 3), g = clamp((z - f[o + 2]) * 1.2, -3, 3);
      f[o + DR] = e; f[o + DR + 1] = clamp((y - f[o + 1]) * 0.8, -1.2, 1.2); f[o + DR + 2] = g;
      shoulder(F, s, o, i, false);
      x0 += f[o]; y0 += f[o + 1]; z0 += f[o + 2];
    }
    s.anchor.set(x0 / s.n, y0 / s.n, z0 / s.n);
    if (S.u - len > reach) { S.on = false; S.t = lerp(o0.every[0], o0.every[1], r()); s.center.set(0, -400, 0); s.anchor.copy(s.center); }
  };
  think.always = true; // (it goes on counting while they are out of sight)
  return think;
}

// ---------------------------------------------------------------- snook under the bar
// They hang nose to the current in the lee of the sandbar, big and still, and slide aside to let her through.
function lurkers(F, s) {
  const f = s.f, home = [];
  for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) home.push([f[o], f[o + 1], f[o + 2]]);
  return (dt, time) => {
    const T = nearest(s.anchor.x, s.anchor.y, s.anchor.z);
    if (T && T.d < 8) tell(F, s.kind);
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const h = home[i], seed = f[o + SEED], an = s.fa + Math.sin(time * 0.21 + seed * 20) * 0.22;
      let x = h[0] + Math.sin(time * 0.13 + seed * 9) * 0.5, y = h[1] + 0.12 * Math.sin(time * 0.5 + seed * 30), z = h[2];
      if (T) {
        const dx = x - T.x, dz = z - T.z, d = Math.hypot(dx, dz) || 0.1, room = 1.5 + T.size + s.bl * 0.3;
        if (d < room) { x += dx / d * (room - d); z += dz / d * (room - d); }
      }
      const l = Math.hypot(x - f[o], y - f[o + 1], z - f[o + 2]);
      if (l > s.bl * 1.3) go(f, o, x, y, z, s.cruise * 2, s.bl); else hang(f, o, x, y, z, Math.sin(an), 0, Math.cos(an), s.bl, 1.1);
      shoulder(F, s, o, i, false);
    }
    finish(s);
  };
}

// ---------------------------------------------------------------- the cloud in the arch
// Grunts and porkfish going slowly round and round in the opening, some of them out of either mouth and back in. She swims
// at it: those before her slide aside to the rock, a tunnel of fish just wide enough for her, and it closes behind her.
// o.mill: { x: how wide, z: how far out of the mouths, y0, y1, turn: seconds for a round }
function mill(F, s) {
  const o0 = s.opts.mill, C = s.center, f = s.f, r = s.rnd, at = [];
  for (let i = 0; i < s.n; i++) at.push({ a: r() * TAU, k: 0.35 + 0.65 * Math.sqrt(r()), y: lerp(o0.y0, o0.y1, r()), w: 0.85 + 0.3 * r(), ox: 0, oy: 0 });
  s.life = { wall: true };
  return (dt, time) => {
    const ts = F.game && F.game.players ? F.game.players : [];
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const c = at[i], seed = f[o + SEED];
      c.a += (dt * TAU / o0.turn) * c.w;
      let x = C.x + Math.cos(c.a) * o0.x * c.k, z = C.z + Math.sin(c.a) * o0.z * c.k, y = c.y + 0.16 * Math.sin(time * 0.6 + seed * 20);
      const hx = -Math.sin(c.a) * o0.x, hz = Math.cos(c.a) * o0.z, hl = Math.hypot(hx, hz) || 1;
      // aside: across the line she swims, never along it
      let wx = 0, wy = 0, near = 0;
      for (const p of ts) {
        if (!p || !p.pos || p.visible === false) continue;
        const dz = z - p.pos.z, R = 1.25 + (p.size || 1) * 0.85, k = (1 - smoothstep(2.2 + R, 6 + R, Math.abs(dz)));
        if (k <= 0) continue;
        const dx = x - p.pos.x, dy = y - p.pos.y, l = Math.hypot(dx, dy) || 0.1, push = Math.max(0, R - l * 0.45) * k;
        wx += ((dx || 0.1) / l) * push; wy += (dy / l) * push * 0.7; near = Math.max(near, k * Math.max(0, 1 - l / (R + 1)));
      }
      const q = Math.min(1, dt * 3.2); c.ox += (wx - c.ox) * q; c.oy += (wy - c.oy) * q;
      x += c.ox; y = Math.max(o0.y0 - 0.5, Math.min(o0.y1 + 0.5, y + c.oy));
      // (the rock on either side is as far as they can give way: the rest goes up or down)
      const half = o0.half * Math.sqrt(Math.max(0.1, 1 - ((y - o0.y0) / (o0.top - o0.y0)) ** 2)), over = Math.abs(x - C.x) - half;
      if (over > 0 && Math.abs(z - C.z) < 3.4) x -= Math.sign(x - C.x) * over;
      const v = (TAU / o0.turn) * c.w * c.k * hl, kx = x - f[o], ky = y - f[o + 1], kz = z - f[o + 2], l = Math.hypot(kx, ky, kz);
      if (l > 3.5 * s.bl + 0.8) go(f, o, x, y, z, Math.max(v * 2.2, s.cruise * 1.6), s.bl);
      else {
        const dx = hx / hl + kx * 0.5, dz = hz / hl + kz * 0.5, dy = ky * 0.35, dl = Math.hypot(dx, dy, dz) || 1;
        f[o + D] = dx / dl; f[o + D + 1] = dy / dl; f[o + D + 2] = dz / dl; f[o + DS] = v * 0.9;
        const g = 1.1 + 2.6 * near; f[o + DR] = kx * g; f[o + DR + 1] = ky * g; f[o + DR + 2] = kz * g;
      }
      f[o + FEAR] = Math.max(f[o + FEAR], near * 0.4);
      f[o + FLOOR] = -1e9;
    }
    finish(s);
  };
}

// ---------------------------------------------------------------- the ribbon
// Glass minnows, a loose ribbon of them, a few lengths ahead of a hatchling on her first way out. It winds across her way in a
// long eight and moves on as she does; when she stops it comes back toward her and waits, still turning. Every time it
// doubles back the flash runs through it from the first fish to the last. Whoever takes no notice of it loses nothing.
// With two of them out it goes before the one who is further. With no hatchling about it mills over the fans, where it lives.
const LEAD = { from: -13, to: -94, home: [1, -66], ahead: 8.6, wait: 5.4, wide: 3.5, deep: 2.0, turn: 0.72 };
function ribbon(F, s) {
  const r = s.rnd, f = s.f, bl = s.bl, C = { x: LEAD.home[0], y: -3, z: LEAD.home[1], vx: 0, vz: 0 }, S = { ph: r() * TAU, rest: 0, half: 0, spread: 1 };
  // each one's place: how far behind the first, how far beside the middle line (thin at both ends)
  const at = new Float32Array(s.n * 3);
  for (let i = 0; i < s.n; i++) { const u = (i + 0.5) / s.n, w = Math.sin(Math.PI * Math.pow(u, 0.7)) * 0.42 + 0.06, a = r() * TAU, d = Math.sqrt(r()) * w; at[i * 3] = u * 2.5 + (r() - 0.5) * 0.08; at[i * 3 + 1] = Math.cos(a) * d; at[i * 3 + 2] = Math.sin(a) * d * 0.7; }
  return (dt, time) => {
    let T = null;
    for (const o of seen) if (o.on && o.size < 0.7 && o.z < 3 && o.z > LEAD.to - 6 && (!T || o.z < T.z)) T = o;
    S.rest += ((T && T.spd > 0.9 ? 0 : 1) - S.rest) * Math.min(1, dt * 0.55);
    let x = LEAD.home[0], z = LEAD.home[1], y;
    if (T) { const go = clamp((T.z - 6) / -78, 0, 1); x = T.x + (1 + 2.2 * Math.sin(T.z * 0.09) - T.x) * (0.25 + 0.5 * go); z = clamp(T.z - lerp(LEAD.ahead + Math.min(2.4, T.spd * 0.6), LEAD.wait, S.rest), LEAD.to, LEAD.from); }
    const g = F._top(C.x, C.z), hi = -0.75, lo = g + 0.9; y = T ? T.y + 0.15 : g + 2.4; y = lo > hi ? (lo + hi) / 2 : clamp(y, lo, hi);
    // (a new life, or a jump to another chapter: it is there already, out of sight in the haze)
    if ((x - C.x) ** 2 + (z - C.z) ** 2 > 45 * 45) { const dx = x - C.x, dy = y - C.y, dz = z - C.z; for (let o = 0; o < f.length; o += STRIDE) { f[o] += dx; f[o + 1] += dy; f[o + 2] += dz; } C.x = x; C.y = y; C.z = z; }
    const most = T ? Math.max(4.2, T.spd * 1.35) : 1.2, k = Math.min(1, dt * 1.8);
    C.vx += (clamp((x - C.x) * 1.3, -most, most) - C.vx) * k; C.vz += (clamp((z - C.z) * 1.3, -most, most) - C.vz) * k;
    C.x += C.vx * dt; C.z += C.vz * dt; C.y += clamp(y - C.y, -1, 1) * Math.min(1, dt * 1.5);
    S.ph += dt * LEAD.turn * (T ? 1 : 0.6);
    const half = Math.floor((S.ph - Math.PI / 2) / Math.PI); if (half !== S.half) { S.half = half; F._wave(s, half % 2 ? 1 : -1, 0); }
    const v = 3.4 + Math.hypot(C.vx, C.vz) * 1.5;
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const p = S.ph - at[i * 3], c = Math.cos(p), c2 = Math.cos(2 * p), l = Math.hypot(LEAD.wide * c, LEAD.deep * c2) || 1, sx = -LEAD.deep * c2 / l, sz = LEAD.wide * c / l, q = at[i * 3 + 1] * (1 + 0.25 * Math.sin(time * 0.9 + p * 2));
      go(f, o, C.x + LEAD.wide * Math.sin(p) + sx * q, C.y + 0.3 * Math.sin(p * 1.5 + 0.6) + at[i * 3 + 2], C.z + LEAD.deep * 0.5 * Math.sin(2 * p) + sz * q, v, bl);
      shoulder(F, s, o, i, false);
    }
    finish(s);
  };
}

export const BRAINS = { browse, sentinel, clean, parade, lurkers, mill, ribbon };

// ---------------------------------------------------------------- who lives at the five places
export function populateReefLife(F) {
  const R = F.reef && F.reef.places, Dn = F.density, r = mulberry32(F.seed ^ 0x2f6e2b1), V = (x, y, z) => new THREE.Vector3(x, y, z);
  if (!R || !R.window) return;
  const low = Dn < 0.5;
  const top = (x, z) => F._top(x, z), W = R.window;

  // ---- the three big ones, on her way
  // snook: in the trough under the bar she swims over first of all, and again where the grass ends
  for (const [x, z, n] of [[-2.5, -41, 4], [6.5, -60, 3]]) F.addSchool({ kind: 'snook', count: n, center: V(x, top(x, z) + 1.0, z), radius: 2.6, behaviour: 'lurkers', scale: 1.25, face: Math.PI * 0.5 + 0.2, bottom: [0.7, 1.7] });
  // tarpon: a string of them past her in the shallows, on the reef and over the weed; as many on every machine
  F.addSchool({ kind: 'tarpon', count: low ? 6 : 9, center: V(0, -400, 0), radius: 4, behaviour: 'parade', scale: 1.3, pass: { zone: [-430, -58], first: 9, every: [75, 120], near: 6.4 } });
  // the goliath: at the mouth of the arch, with the young porkfish that keep him clean
  const gy = W.floor + 2.6, goliath = F.addSchool({ kind: 'goliath_grouper', count: 1, center: V(W.x + 6.8, gy + 0.6, W.z + 8), radius: 0.2, behaviour: 'sentinel', scale: 1.3, face: -0.5,
    way: [[W.x + 13, gy + 0.6, W.z + 11], [W.x + 17, gy + 0.8, W.z + 4], [W.x + 17, gy + 0.8, W.z - 5], [W.x + 11, gy + 0.8, W.z - 13], [W.x + 2, gy + 0.3, W.z - 14], [W.x, gy, W.z - 6], [W.x, gy, W.z + 2], [W.x + 3, gy + 0.4, W.z + 9]] });
  F.addSchool({ kind: 'porkfish', count: low ? 3 : 6, center: V(W.x + 6.8, gy + 0.6, W.z + 8), radius: 1.6, behaviour: 'clean', scale: 0.5, host: goliath });

  // ---- the bright ones: two by two or alone, at every place that makes her stop and here and there on the way between
  const home = (kind, n, x, z, life, scale = 1.3) => F.addSchool({ kind, count: n, center: V(x, top(x, z) + 0.8, z), radius: 0.8, behaviour: 'browse', scale, life });
  const crowd = (kind, n, x, z, radius, band, extra) => F.addSchool({ kind, count: Math.max(3, Math.round(n * Dn)), center: V(x, top(x, z) + (band[0] + band[1]) / 2, z), radius, bottom: band, scale: 1.3, ...extra });
  const BLUE = { shy: 2.4, curious: 0.55, range: 9 }, SPOT = { shy: 1.8, curious: 0.25, range: 7 }, ROCK = { shy: 3.0, curious: 0.15, range: 5 }, QUEEN = { shy: 2.6, curious: 0.35, range: 9 }, HOG = { shy: 2.2, curious: 0.7, range: 9, sand: true }, COW = { shy: 1.6, curious: 0.3, range: 7, sand: true };
  const P = R.fans ? R : null;
  // the slope of sea fans
  if (P) {
    home('spotfin_butterflyfish', 2, R.fans.x - 5, R.fans.z - 4, SPOT, 1.6);
    home('scrawled_cowfish', 1, R.fans.x + 4, R.fans.z + 3, COW);
    home('hogfish', 1, R.fans.x + 5, R.fans.z - 9, HOG);
    // the coral garden: the most of everything, on both sides of the lane
    home('blue_angelfish', 2, R.garden.x - 7, R.garden.z + 3, BLUE);
    home('queen_triggerfish', 1, R.garden.x + 8, R.garden.z - 5, QUEEN);
    home('rock_beauty', 1, R.garden.x - 8, R.garden.z - 8, ROCK, 1.6);
    home('spotfin_butterflyfish', 2, R.garden.x + 7, R.garden.z + 6, SPOT, 1.6);
    crowd('porkfish', 9, R.garden.x + 5.5, R.garden.z + 1, 2.0, [0.6, 2.2], { behaviour: 'ledge' });
    // the hollow that glows: silver sides to catch it
    crowd('lookdown', 22, R.glow.x - 2, R.glow.z + 1, 3.4, [1.4, 4.0], { behaviour: 'circle' });
    home('rock_beauty', 1, R.glow.x + 6, R.glow.z + 3, ROCK, 1.6);
    home('blue_angelfish', 2, R.glow.x - 7, R.glow.z - 4, BLUE);
  }
  // the arch: full
  const inside = (kind, n, d0, d1, m) => F.addSchool({ kind, count: Math.max(8, Math.round(n * Dn)), center: V(W.x, W.floor + (d0 + d1) / 2, W.z), radius: 3, under: true, depth: [W.floor + d0, W.floor + d1], behaviour: 'mill', scale: 1.4, mill: { y0: W.floor + d0, y1: W.floor + d1, half: W.half - 0.5, top: W.top - 0.6, ...m } });
  inside('french_grunt', 90, 0.6, 4.3, { x: 4.1, z: 4.4, turn: 26 });
  inside('porkfish', 22, 0.9, 3.4, { x: 3.0, z: 5.6, turn: -34 });
  F.addSchool({ kind: 'sergeant_major', count: Math.max(6, Math.round(26 * Dn)), center: V(W.x, W.top + 1.6, W.z), radius: 5, depth: [W.top + 0.5, W.top + 3], behaviour: 'hover', scale: 1.4 });
  home('queen_triggerfish', 1, W.x + 8, W.z - 9, QUEEN);
  home('spotfin_butterflyfish', 2, W.x - 8, W.z + 5, SPOT, 1.6);
  home('hogfish', 2, W.x - 5, W.z + 13, HOG);
  home('scrawled_cowfish', 1, W.x + 4, W.z - 11, COW);
  // on the way between, one or two at a time (z of the low gardens)
  const KIND = [['hogfish', 1, HOG], ['spotfin_butterflyfish', 2, SPOT], ['queen_triggerfish', 1, QUEEN], ['blue_angelfish', 2, BLUE], ['scrawled_cowfish', 1, COW], ['rock_beauty', 1, ROCK]];
  let k = 0;
  for (const z of [-143, -196, -219, -240, -298, -322, -348, -376, -402]) { const [kind, n, life] = KIND[k++ % KIND.length], x = 3 + (k % 2 ? 1 : -1) * (4 + r() * 4); if (low && k % 2) continue; home(kind, n, x, z, life, n === 2 && kind !== 'blue_angelfish' ? 1.6 : 1.3); }
  // the sponge wall in the Gulf: they pick along its side, and swallow a crowd of silver before it
  if (R.wall && R.wall.face) {
    const on = (kind, n, a, y, life, scale) => { const spots = []; for (let i = 0; i < 6; i++) spots.push(R.wall.face(a + (r() - 0.5) * 0.5, y + (r() - 0.5) * 5)); F.addSchool({ kind, count: n, center: V(spots[0][0] + spots[0][3] * 2, y, spots[0][2] + spots[0][4] * 2), radius: 0.8, behaviour: 'browse', scale, life: { ...life, spots } }); };
    on('blue_angelfish', 2, 2.5, -20, BLUE, 1.4); on('queen_angelfish', 2, 3.05, -24, BLUE, 1.5); on('rock_beauty', 1, 2.75, -28, ROCK, 1.7); on('queen_triggerfish', 1, 2.1, -22, QUEEN, 1.4);
    if (!low) { on('spotfin_butterflyfish', 2, 3.4, -19, SPOT, 1.8); on('porkfish', 3, 2.3, -30, SPOT, 1.4); }
    const c = R.wall.face(2.7, -19); F.addSchool({ kind: 'blue_tang', count: Math.max(8, Math.round(38 * Dn)), center: V(c[0] + c[3] * 6, -19, c[2] + c[4] * 6), radius: 5, depth: [-24, -15], behaviour: 'hover', scale: 1.4 });
  }
  // eagle rays: three abreast out of the blue, over the reef and past the wall
  F.addSchool({ kind: 'spotted_eagle_ray', count: 3, center: V(0, -400, 0), radius: 4, behaviour: 'parade', scale: 1.1, pass: { zone: [-420, -112], first: 48, every: [110, 170], near: 6.5, gap: 0.75, slow: 2.4, fast: 6 } });
  F.addSchool({ kind: 'spotted_eagle_ray', count: 3, center: V(0, -400, 0), radius: 4, behaviour: 'parade', scale: 1.1, pass: { zone: [-960, -780], first: 16, every: [90, 140], near: 7, gap: 0.75, slow: 2.4, fast: 6, depth: [-40, -3] } });
}
