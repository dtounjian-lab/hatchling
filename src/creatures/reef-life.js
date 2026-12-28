// Fish with a life of their own, a few at a time, next to the schools: pairs that feed their way over the rock and slip
// into a hole when she comes near, a goliath grouper that has himself cleaned at the arch and then takes a turn round
// it beside her, a string of tarpon that rolls past at the height of her eyes, and common snook patrolling the sandbar lee.
// Each group has a brain here that says where every fish wants to be; how it gets there (turning, beating, banking) is
// the same as for every other fish (FishSchools._integrate). They answer to whichever turtle is nearer, never to "me",
// so both players see them do the same thing.
import * as THREE from 'three';
import { resolve as resolveCollider } from '../world/colliders.js';
import { mulberry32, clamp, lerp, smoothstep } from '../core/util.js';
import { M } from './sealife.js';

const D = 7, DS = 10, BEND = 13, ROLL = 14, SIZE = 15, SEED = 16, FEAR = 17, FLOOR = 18, DR = 19, AUX = 22, AUX2 = 23, FLASH = 28, STRIDE = 29;
const TAU = Math.PI * 2;
const _hit = new THREE.Vector3(), _p = new THREE.Vector3(), _sandC = new THREE.Color(0x9a8d6e);

// Pure deterministic integer hash -> [0, 1) so brain schedules and evasion peels never call Math.random() or drift across peers.
function detHash(n, salt = 0) {
  let h = (Math.imul(n | 0, 374761393) + Math.imul(salt | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- who is about
// The turtles as the fish see them: where, how big, how fast. Pre-allocated so update() allocates nothing.
const seen = [
  { on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spd: 0, size: 1, yaw: 0, d: 0 },
  { on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spd: 0, size: 1, yaw: 0, d: 0 },
  { on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spd: 0, size: 1, yaw: 0, d: 0 },
  { on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spd: 0, size: 1, yaw: 0, d: 0 },
];

function trackSlot(o, px, py, pz, size, yaw, visible, dt, mine = true) {
  o.mine = mine;
  if (!visible) { o.on = false; return; }
  const jump = !o.on || dt <= 0 || (px - o.x) ** 2 + (py - o.y) ** 2 + (pz - o.z) ** 2 > 9;
  if (jump) {
    o.x = px; o.y = py; o.z = pz;
    o.vx = o.vy = o.vz = 0;
  } else {
    const k = Math.min(1, dt * 6);
    o.vx += ((px - o.x) / dt - o.vx) * k;
    o.vy += ((py - o.y) / dt - o.vy) * k;
    o.vz += ((pz - o.z) / dt - o.vz) * k;
    o.x = px; o.y = py; o.z = pz;
  }
  o.spd = Math.hypot(o.vx, o.vy, o.vz);
  o.size = size;
  o.yaw = yaw;
  o.on = py < 0.4;
}

export function watchTurtles(game, dt, threats = null) {
  const L = (game && game.players) || null;
  let used = 0;
  if (L && L.length) {
    for (let i = 0; i < L.length && used < seen.length; i++) {
      const p = L[i];
      if (!p || !p.pos) continue;
      trackSlot(seen[used++], p.pos.x, p.pos.y, p.pos.z, p.size || 1, p.yaw || 0, p.visible !== false, dt, !p.remote);
    }
  } else if (threats && threats.length) {
    for (let i = 0; i < threats.length && used < seen.length; i++) {
      const th = threats[i];
      if (!th || !th.pos || (i > 0 && !th.turtle)) continue;
      const sz = th.size ?? Math.max(0.35, ((th.r || 5.5) - 2.5) / 3);
      trackSlot(seen[used++], th.pos.x, th.pos.y, th.pos.z, sz, th.yaw || 0, th.visible !== false, dt);
    }
  }
  for (let i = used; i < seen.length; i++) seen[i].on = false;
}

export function resetWatchedTurtles() {
  for (let i = 0; i < seen.length; i++) {
    const o = seen[i];
    o.on = false;
    o.x = o.y = o.z = o.vx = o.vy = o.vz = o.spd = o.yaw = o.d = 0;
    o.size = 1;
  }
}

function nearest(x, y, z) {
  let b = null, bd = 1e9;
  for (let i = 0; i < seen.length; i++) {
    const o = seen[i];
    if (!o.on) continue;
    const d = Math.hypot(o.x - x, o.y - y, o.z - z);
    if (d < bd) { bd = d; b = o; }
  }
  if (b) b.d = bd;
  return b;
}

// ---------------------------------------------------------------- the name, once in a life
const LINES = {
  snook: 'Snook, patrolling the lee of the bar for something to drift by',
  tarpon: 'Tarpon, the silver king, on their way along the coast',
  goliath_grouper: 'A goliath grouper, as big as a car. He only wants to look at you',
  spotted_eagle_ray: 'Spotted eagle rays, flying more than swimming',
};
// (only to the one who has them near her: the fish mind both of them, and the snook that the other one met on the bar were named here as well, sixty meters off)
function tell(F, kind, x, y, z, r) {
  const G = F.game, me = seen.find((o) => o.on && o.mine);
  if (!me || Math.hypot(me.x - x, me.y - y, me.z - z) > r) return;
  if (!G || !G.ui || !G.stats || G.state !== 'play' || G.ui.calm) return; // (she rides the last waves, or leads them: then not a word about fish. It comes when she next sees one)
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

// out of the rock and out of her way; close turtle bumps trigger an immediate radial C-start kick and silver flash on fish
function shoulder(F, s, o, i, rock = true) {
  const f = s.f, bl = s.bl * f[o + SIZE], isFish = s.sp.mesh.startsWith('fish_') && s.sp.mode === 0;
  const uSc = F.unitScale || 1;
  if ((F.frame + i) % 3 === 0) {
    f[o + FLOOR] = s.life && s.life.wall ? -1e9 : F._top(f[o], f[o + 2]) + 0.12 * uSc + bl * 0.2;
    if (rock && s.camDist < 45 * uSc) {
      _hit.set(f[o], f[o + 1], f[o + 2]);
      if (resolveCollider(_hit, bl * 0.25)) {
        f[o + DR] += (_hit.x - f[o]) * 6;
        f[o + DR + 1] += (_hit.y - f[o + 1]) * 6;
        f[o + DR + 2] += (_hit.z - f[o + 2]) * 6;
      }
    }
  }
  if (!isFish) {
    if ((F.frame + i) % 3) return;
    const T = nearest(f[o], f[o + 1], f[o + 2]);
    const r = T ? 0.5 + T.size * 0.75 + bl * 0.35 : 0;
    if (T && T.d < r) {
      const k = (r - T.d) / r * 3 / (T.d || 0.1);
      f[o + DR] += (f[o] - T.x) * k;
      f[o + DR + 1] += (f[o + 1] - T.y) * k * 0.6;
      f[o + DR + 2] += (f[o + 2] - T.z) * k;
    }
    return;
  }
  const T = nearest(f[o], f[o + 1], f[o + 2]);
  if (!T) return;
  const bumpR = (1.1 + T.size * 0.95) * uSc + bl * 0.5;
  if (T.d < bumpR) {
    const d = T.d || 0.08, w = 1 - d / bumpR;
    let rx = (f[o] - T.x) / d, ry = (f[o + 1] - T.y) / d * 0.55, rz = (f[o + 2] - T.z) / d;
    const side = f[o + SEED] < 0.5 ? -1 : 1;
    const px = rx * 0.78 - rz * side * 0.62, pz = rz * 0.78 + rx * side * 0.62;
    const kick = (2.4 * uSc + bl * 2.2 + T.spd * 0.45) * (0.45 + 0.85 * w);
    f[o + DR] += px * kick * 0.32;
    f[o + DR + 1] += ry * kick * 0.22;
    f[o + DR + 2] += pz * kick * 0.32;
    f[o + D] = px; f[o + D + 1] = clamp(ry, -0.35, 0.35); f[o + D + 2] = pz;
    f[o + DS] = Math.max(f[o + DS], s.cruise * (2.8 + 1.4 * w));
    f[o + FEAR] = Math.max(f[o + FEAR], 0.75 + 0.25 * w);
    f[o + FLASH] = Math.max(f[o + FLASH], 0.72 + 0.28 * w);
    if (w > 0.22) {
      f[o + BEND] += (side * 0.46 - f[o + BEND]) * 0.55;
      f[o + ROLL] += (-side * 0.48 - f[o + ROLL]) * 0.5;
    }
  }
}

const finish = (s) => {
  const f = s.f;
  let x = 0, y = 0, z = 0;
  for (let o = 0; o < f.length; o += STRIDE) { x += f[o]; y += f[o + 1]; z += f[o + 2]; }
  s.anchor.set(x / s.n, y / s.n, z / s.n);
};

// ---------------------------------------------------------------- feeding, hiding, coming along
// One to three fish that live on a piece of reef. o.life: shy (how near she may come, in units), curious (0 to 1: how
// likely they come along with her), sand (they root in the sand instead of picking at rock), range (how far they feed)
function browse(F, s) {
  const L = { shy: 2.6, curious: 0.3, sand: false, range: 9, ...s.opts.life };
  const r = s.rnd, f = s.f, bl = s.bl, C = s.center, eat = [], P = F.game && F.game.particles;
  const salt = ((s.id * 7919 + 17) ^ F.seed) | 0;
  for (let t = 0; t < 90 && eat.length < 9; t++) {
    const a = r() * TAU, d = Math.sqrt(r()) * L.range, x = C.x + Math.cos(a) * d, z = C.z + Math.sin(a) * d, h = F._rock(x, z);
    if (L.sand ? h > 0.05 : h < 0.3) continue;
    if (t < 70 && F.reef && F.reef.grownAt && F.reef.grownAt(x, z, bl * 0.75)) continue;
    eat.push([x, F._top(x, z), z]);
  }
  if (L.spots) eat.splice(0, 99, ...L.spots);
  if (!eat.length) eat.push([C.x, F._top(C.x, C.z), C.z]);
  let hole = null, best = 0.3;
  for (let t = 0; t < 80; t++) {
    const a = r() * TAU, d = Math.sqrt(r()) * (L.range + 3), x = C.x + Math.cos(a) * d, z = C.z + Math.sin(a) * d;
    if (F._rock(x, z) > 0.2) continue;
    let hi = 0, hx = 0, hz = 0;
    for (let k = 0; k < 6; k++) {
      const c = Math.cos(k * 1.047), q = Math.sin(k * 1.047), h = F._rock(x + c * 1.1, z + q * 1.1);
      if (h > hi) { hi = h; hx = c; hz = q; }
    }
    if (hi > best) { best = hi; hole = [x + hx * 0.35, F._top(x, z) + 0.2 + bl * 0.32, z + hz * 0.35, -hx, -hz]; }
  }
  if (L.spots) { const q = L.spots[0]; hole = [q[0] + q[3] * bl * 0.55, q[1] - 2.2, q[2] + q[4] * bl * 0.55, q[3], q[4]]; }
  if (!hole) hole = [eat[0][0], eat[0][1] + bl, eat[0][2], 1, 0];
  const ang0 = r() * TAU, ph0 = r() * 14;
  const S = { mode: 'eat', wall: !!L.spots, hideUntil: -99, lastT: -99 };
  s.life = S;
  return (dt, time) => {
    const uSc = F.unitScale || 1;
    if (Math.abs(time - (S.lastT + dt)) > 0.35) S.hideUntil = -99;
    S.lastT = time;
    const T = nearest(s.anchor.x, s.anchor.y, s.anchor.z), d = T ? T.d : 999;
    // Decisive evasion whenever a turtle comes close OR bumps, even at slow approach speed!
    const proxR = (Math.max(2.9, L.shy * 1.2) + (T ? T.size * 1.05 : 0)) * uSc + bl * 0.5;
    const rushR = T && T.spd > 2.6 * uSc ? proxR + (1.8 + T.spd * 0.35) * uSc : proxR;
    let closeFish = false;
    if (T) {
      for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
        const fd = Math.hypot(f[o] - T.x, f[o + 1] - T.y, f[o + 2] - T.z);
        if (fd < rushR) { closeFish = true; break; }
      }
    }
    const scare = !!T && (d < rushR || closeFish);
    if (scare) {
      const holdDur = 2.4 + 1.4 * detHash(Math.floor(time * 0.5), salt);
      if (S.mode !== 'hide') {
        for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
          f[o + FEAR] = Math.max(f[o + FEAR], 0.88);
          f[o + FLASH] = Math.max(f[o + FLASH], 0.82);
        }
      }
      S.mode = 'hide';
      S.hideUntil = Math.max(S.hideUntil, time + holdDur);
    } else if (S.mode === 'hide' && time >= S.hideUntil && d > proxR + 1.1 * uSc) {
      S.mode = 'regroup';
    }
    const cyc = Math.floor((time + ph0) / 13.5);
    const at = eat[Math.floor(detHash(cyc, salt) * eat.length) % eat.length];
    const wantAlong = !scare && S.mode !== 'hide' && T && d > proxR + 0.9 * uSc && d < 9.5 * uSc && T.spd < 3.5 * uSc &&
      Math.hypot(s.anchor.x - C.x, s.anchor.z - C.z) < (L.range + 22) * uSc &&
      detHash(Math.floor(time / 16), salt ^ 0x51a) < L.curious;
    if (S.mode !== 'hide') S.mode = wantAlong ? 'along' : S.mode === 'regroup' ? 'regroup' : 'eat';

    const ang = ang0 + time * 0.03;
    let settled = 0;
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const b = bl * f[o + SIZE], a = ang + i * 2.1, seed = f[o + SEED];
      if (S.mode === 'hide') {
        let tx = hole[0] + hole[4] * (i - (s.n - 1) / 2) * bl * 0.7;
        let ty = hole[1];
        let tz = hole[2] - hole[3] * (i - (s.n - 1) / 2) * bl * 0.7;
        // If the turtle stands between the fish and its shelter hole, dart radially clear of the turtle first, never through her!
        if (T) {
          const fdx = f[o] - T.x, fdz = f[o + 2] - T.z, fd = Math.hypot(fdx, fdz) || 0.1;
          const hdx = tx - f[o], hdz = tz - f[o + 2], hl = Math.hypot(hdx, hdz) || 1;
          const towardTurtle = (hdx * -fdx + hdz * -fdz) / (hl * fd);
          if (fd < proxR * 1.15 && (towardTurtle > 0.25 || Math.hypot(tx - T.x, tz - T.z) < proxR * 0.85)) {
            const side = seed < 0.5 ? -1 : 1;
            const rx = fdx / fd, rz = fdz / fd;
            tx = T.x + (rx * 0.82 - rz * side * 0.57) * (proxR + 1.4 * uSc);
            tz = T.z + (rz * 0.82 + rx * side * 0.57) * (proxR + 1.4 * uSc);
            ty = Math.max(f[o + FLOOR] + 0.35 * uSc, f[o + 1] + 0.15 * bl);
          }
        }
        const l = go(f, o, tx, ty, tz, s.cruise * 3.5, bl);
        if (l < bl * 0.7 && (!T || Math.hypot(tx - T.x, tz - T.z) > proxR * 0.85)) {
          hang(f, o, tx, ty, tz, hole[3], 0, hole[4], bl);
        }
        f[o + FEAR] = Math.max(f[o + FEAR], l > bl * 0.9 ? 0.68 : 0.18);
      } else if (S.mode === 'along' && T) {
        const vl = T.spd > 0.4 ? T.spd : 1, dx = T.spd > 0.4 ? T.vx / vl : f[o + 3], dz = T.spd > 0.4 ? T.vz / vl : f[o + 5];
        const side = (i % 2 ? 1 : -1) * (seed < 0.5 ? 1 : -1), k = (1.8 + T.size * 1.05 + i * 0.5) * uSc;
        go(f, o, T.x + dz * side * k - dx * (0.5 * uSc + i * bl), T.y + 0.25 * uSc * Math.sin(time * 0.7 + seed * 9) + 0.2 * uSc, T.z - dx * side * k - dz * (0.5 * uSc + i * bl), Math.max(s.cruise, T.spd * 1.25), bl);
      } else {
        const face = at.length > 3, hx = face ? at[3] : Math.cos(a), hz = face ? at[4] : Math.sin(a);
        const out = 0.42 * b, up = face ? 0 : (L.sand ? 0.5 : 0.42) * b, aside = face ? (i - (s.n - 1) / 2) * b * 1.1 : 0;
        const px = at[0] + hx * (out + (face ? 0.1 : i * b * 0.55)) + hz * aside;
        const py = at[1] + up + 0.06 * uSc + aside * 0.3;
        const pz = at[2] + hz * (out + (face ? 0.1 : i * b * 0.55)) - hx * aside;
        const l = Math.hypot(px - f[o], py - f[o + 1], pz - f[o + 2]);
        if (l > 1.1 * bl) {
          const regSpd = S.mode === 'regroup' ? 1.65 : 1.0;
          go(f, o, px, Math.max(py, l > 2 * uSc ? f[o + FLOOR] + 0.65 * uSc : -999) + Math.min(1.1 * uSc, l * 0.12), pz, s.cruise * regSpd * (i ? 1.12 : 1), bl);
        } else {
          settled++;
          const beat = time * (L.sand ? 1.5 : 2.3) + seed * 40, bite = Math.max(0, Math.sin(beat)) ** 6, look = Math.sin(time * 0.35 + seed * 20) > 0.72;
          const pit = look ? 0.05 : face ? -0.12 : L.sand ? -0.72 : -0.5, ch = Math.sqrt(1 - pit * pit);
          hang(f, o, px - hx * bite * b * 0.13, py - bite * b * 0.13 * (look ? 0 : 1), pz - hz * bite * b * 0.13, -hx * ch, pit, -hz * ch, bl, 2.4);
          if (L.sand && bite > 0.9 && !look && s.camDist < 22 * uSc && P && P.sand && (s.puff = (s.puff || 0) - dt) < 0) {
            s.puff = 0.7;
            P.sand.burst(_p.set(at[0], at[1] + 0.05, at[2]), 9, 0.5, 0.7, 0.07, _sandC, 1.1);
          }
        }
      }
      shoulder(F, s, o, i, S.mode !== 'hide');
    }
    if (S.mode === 'regroup' && settled === s.n) S.mode = 'eat';
    finish(s);
  };
}

// ---------------------------------------------------------------- the goliath at the arch
// He hangs at its mouth with his own mouth open while the cleaners go over him. She comes: he turns to look. She stays:
// he takes a slow turn round the arch and through it, at her pace if she swims with him, and goes back to his place.
function sentinel(F, s) {
  const o0 = s.opts, post = s.center.clone(), way = (o0.way || []).map((p) => new THREE.Vector3(...p)), f = s.f;
  const S = { mode: 'post', t: 0, i: 0, cool: 10, gape: 0.8 };
  s.life = S; s.gape = 0;
  let hx = s.face.x, hz = s.face.z;
  return (dt, time) => {
    const uSc = F.unitScale || 1;
    const x = f[0], y = f[1], z = f[2], T = nearest(x, y, z), d = T ? T.d : 99;
    S.cool -= dt;
    let gape = 0.12 + 0.1 * Math.sin(time * 1.1);
    const bumpR = (1.7 + (T ? T.size * 0.95 : 0)) * uSc + s.bl * 0.28;
    if (T && d < bumpR) {
      // Even a giant grouper pivots and powers aside if bumped right on the nose, then returns to his post.
      const rx = (x - T.x) / (d || 0.1), rz = (z - T.z) / (d || 0.1);
      go(f, 0, T.x + rx * (bumpR + 1.4 * uSc), post.y, T.z + rz * (bumpR + 1.4 * uSc), s.cruise * 4.2, s.bl * 0.5);
      f[FEAR] = Math.max(f[FEAR], 0.45);
    } else if (S.mode === 'post') {
      if (T && d < 20 * uSc) {
        const wx = (T.x - x) / d, wz = (T.z - z) / d, k = Math.min(1, dt * 0.7);
        hx += (wx - hx) * k; hz += (wz - hz) * k;
        const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
        S.t += dt;
        if (d < 15 * uSc) tell(F, 'goliath_grouper', x, y, z, 15 * uSc);
        if (S.t > 6 && S.cool < 0 && d < 13 * uSc && way.length) { S.mode = 'stroll'; S.i = 0; S.t = 0; }
      } else {
        S.t = Math.max(0, S.t - dt);
        const k = Math.min(1, dt * 0.25);
        hx += (s.face.x - hx) * k; hz += (s.face.z - hz) * k;
        const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
        gape = 0.75 + 0.2 * Math.sin(time * 0.9);
      }
      const ty = post.y + 0.22 * uSc * Math.sin(time * 0.37);
      const dy = T && d < 20 * uSc ? clamp((T.y - y) / d, -0.25, 0.25) : 0.04;
      if (Math.hypot(post.x - x, post.z - z) > s.bl * 0.8) go(f, 0, post.x, ty, post.z, s.cruise * 2.6, s.bl);
      else hang(f, 0, post.x, ty, post.z, hx, dy, hz, s.bl, 0.5);
    } else {
      const w = way[S.i], beside = T && d < 13 * uSc, v = (beside ? clamp(T.spd * 1.02, 1.3 * uSc, 3.2 * uSc) : 1.5 * uSc);
      const wait = T && d > 13 * uSc && d < 30 * uSc ? 0.45 : 1;
      if (go(f, 0, w.x, w.y, w.z, v * wait, s.bl * 0.35) < 2.4 * uSc) {
        S.i++;
        if (S.i >= way.length) { S.mode = 'post'; S.cool = 26; S.t = 0; hx = f[3]; hz = f[5]; }
      }
    }
    s.gape += (gape - s.gape) * Math.min(1, dt * 2.2);
    if (F.frame % 4 === 0) f[FLOOR] = F._under(x, z) + s.bl * 0.2;
    s.busy = S.mode !== 'post' || (T && d < 5 * uSc);
    s.anchor.set(x, y, z);
  };
}

// ---------------------------------------------------------------- the cleaners
// Young porkfish over the grouper's back and cheeks, a peck here and there; when he swims off or a turtle comes close they dart aside and regroup.
function clean(F, s) {
  const f = s.f, host = s.opts.host, home = s.center.clone();
  const salt = ((s.id * 7919 + 31) ^ F.seed) | 0;
  return (dt, time) => {
    const uSc = F.unitScale || 1;
    const h = host.f, H = host.bl * h[SIZE], busy = host.busy;
    const fx = h[3], fy = h[4], fz = h[5], q = Math.hypot(fx, fz) || 1, lx = fz / q, lz = -fx / q;
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const seed = f[o + SEED];
      const cyc = Math.floor((time + seed * 9.7) / 4.2);
      const u = i === 0 ? 0.47 : lerp(-0.3, 0.42, detHash(cyc * 31 + i, salt));
      const angA = i === 0 ? -0.2 : (detHash(cyc * 31 + i + 97, salt) - 0.35) * 2.6;
      const sideK = detHash(cyc * 31 + i + 193, salt) < 0.5 ? -1 : 1;

      const T = nearest(f[o], f[o + 1], f[o + 2]);
      const shyR = (2.5 + (T ? T.size * 0.95 : 0)) * uSc + s.bl;
      if (T && T.d < shyR) {
        const d = T.d || 0.1, rx = (f[o] - T.x) / d, rz = (f[o + 2] - T.z) / d, side = seed < 0.5 ? -1 : 1;
        const ex = T.x + (rx * 0.8 - rz * side * 0.6) * (shyR + 0.9 * uSc);
        const ez = T.z + (rz * 0.8 + rx * side * 0.6) * (shyR + 0.9 * uSc);
        go(f, o, ex, home.y + 0.35 * uSc, ez, s.cruise * 3.1, s.bl);
        f[o + FEAR] = Math.max(f[o + FEAR], 0.72);
        f[o + FLASH] = Math.max(f[o + FLASH], 0.72);
      } else if (busy) {
        const a = seed * TAU + time * 0.5;
        go(f, o, home.x + Math.cos(a) * 1.3 * uSc, home.y - 0.2 * uSc + 0.4 * uSc * Math.sin(time * 0.6 + seed * 9), home.z + Math.sin(a) * 1.3 * uSc, s.cruise * 1.25, s.bl);
      } else {
        const w = H * 0.155 * Math.sqrt(Math.max(0.05, 1 - ((u - 0.12) / 0.5) ** 2));
        const v = H * 0.17 * Math.sqrt(Math.max(0.05, 1 - ((u - 0.1) / 0.55) ** 2));
        const nx = lx * Math.cos(angA) * sideK, ny = Math.sin(angA), nz = lz * Math.cos(angA) * sideK;
        const off = 1 + (0.1 + 0.08 * Math.max(0, Math.sin(time * 3.1 + seed * 30))) * s.bl / w * 2.2;
        const front = i === 0;
        const x = h[0] + fx * H * u + (front ? fx * 0.3 * uSc : nx * w * off);
        const y = h[1] + fy * H * u + (front ? -0.1 * uSc : ny * v * off);
        const z = h[2] + fz * H * u + (front ? fz * 0.3 * uSc : nz * w * off);
        const l = Math.hypot(x - f[o], y - f[o + 1], z - f[o + 2]);
        if (l > s.bl * 1.4) go(f, o, x, y, z, s.cruise * 1.45, s.bl);
        else hang(f, o, x, y, z, front ? -fx : -nx * 0.8 + fx * 0.5, front ? 0 : -ny * 0.6, front ? -fz : -nz * 0.8 + fz * 0.5, s.bl, 3);
      }
      shoulder(F, s, o, i, false);
      if ((F.frame + i) % 5 === 0) f[o + FLOOR] = F._top(f[o], f[o + 2]) + 0.15 * uSc;
    }
    finish(s);
  };
}

// ---------------------------------------------------------------- the string that rolls past
// Big fish (or eagle rays) one behind the other, out of the haze on one side, across her way at the height of her eyes.
// Note: spotted_eagle_ray (s.sp.mode === 2) keeps its exact flight path untouched; tarpon (isFish) peel and flash silver if approached/bumped, then rejoin the string.
function parade(F, s) {
  const o0 = { first: 14, every: [80, 130], gap: 1.0, near: 8, slow: 2.3, fast: 7, depth: [-14, -1.7], ...s.opts.pass };
  const f = s.f, isFish = s.sp.mesh.startsWith('fish_') && s.sp.mode === 0;
  const salt = ((s.id * 7919 + 43) ^ F.seed) | 0;
  const S = { on: false, t: o0.first, u: 0, cyc: 0 }, P0 = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3();
  s.life = S;
  const reach = 58, len = (s.n - 1) * o0.gap * s.bl;
  const think = (dt, time) => {
    const uSc = F.unitScale || 1;
    const T = nearest(s.anchor.x, s.anchor.y, s.anchor.z);
    if (!S.on) {
      s.center.set(0, -400, 0); s.anchor.copy(s.center);
      if (!T || T.z < o0.zone[0] || T.z > o0.zone[1] || T.y > -0.6) return;
      if ((S.t -= dt) > 0) return;
      const sp = Math.hypot(T.vx, T.vz), hx = sp > 0.5 ? T.vx / sp : Math.sin(T.yaw), hz = sp > 0.5 ? T.vz / sp : Math.cos(T.yaw);
      const k = detHash(S.cyc * 2, salt) < 0.5 ? 1 : -1;
      const an = (detHash(S.cyc * 2 + 1, salt) - 0.35) * 0.5;
      S.cyc++;
      dir.set(hz * k * Math.cos(an) + hx * Math.sin(Math.abs(an)), 0, -hx * k * Math.cos(an) + hz * Math.sin(Math.abs(an))).normalize();
      side.set(hx, 0, hz);
      S.on = true; S.u = -reach; S.fw = 0; S.y = T.y;
      P0.set(T.x + hx * (o0.near + sp * 6), T.y, T.z + hz * (o0.near + sp * 6));
      for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
        f[o] = P0.x + dir.x * (S.u - i * o0.gap * s.bl);
        f[o + 1] = T.y;
        f[o + 2] = P0.z + dir.z * (S.u - i * o0.gap * s.bl);
        f[o + 3] = dir.x; f[o + 4] = 0; f[o + 5] = dir.z;
        f[o + DR] = f[o + DR + 1] = f[o + DR + 2] = 0;
      }
      s.asleep = false;
    }
    const mid = S.u - len / 2, a = Math.abs(mid), slow = 1 - smoothstep(len / 2 + 2, len / 2 + 26, a), v = lerp(o0.fast, o0.slow, slow);
    S.u += v * dt;
    if (T) {
      const lead = o0.near + T.size * 1.2, al = (T.x + side.x * lead - P0.x) * side.x + (T.z + side.z * lead - P0.z) * side.z, by = mid < len * 0.45;
      S.fw += ((by ? clamp((T.vx * side.x + T.vz * side.z) + al * 0.9, -2, 7) : 0) - S.fw) * Math.min(1, dt * 1.5);
      P0.x += side.x * S.fw * dt; P0.z += side.z * S.fw * dt;
      S.y += (clamp(T.y + 0.9, o0.depth[0], o0.depth[1]) - S.y) * Math.min(1, dt * 0.6);
      if (Math.min(Math.abs(mid), Math.abs(S.u)) < 9 && T.d < 24) tell(F, s.kind, s.anchor.x, s.anchor.y, s.anchor.z, 24);
    }
    let x0 = 0, y0 = 0, z0 = 0;
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const seed = f[o + SEED], u = S.u - i * o0.gap * s.bl + (seed - 0.5) * s.bl * 0.5;
      const w = Math.sin(u * 0.055 + 0.8) * 3.2 + ((i * 0.618) % 1 - 0.5) * s.bl * 0.95;
      const yy = S.y + ((i * 0.382) % 1 - 0.5) * s.bl * 0.62 + 0.35 * Math.sin(u * 0.11 + seed * 6);
      let x = P0.x + dir.x * u + side.x * w, z = P0.z + dir.z * u + side.z * w, y = Math.max(yy, f[o + FLOOR] + s.bl * 0.25);
      const ahead = 3.5, wa = Math.sin((u + ahead) * 0.055 + 0.8) * 3.2 - Math.sin(u * 0.055 + 0.8) * 3.2;
      const sl = clamp(S.fw / v, -0.9, 0.9) * ahead;
      let hx = dir.x * ahead + side.x * (wa + sl), hz = dir.z * ahead + side.z * (wa + sl);
      let spdTarget = Math.hypot(v, S.fw);
      if (isFish) {
        const Tf = nearest(f[o], f[o + 1], f[o + 2]);
        const proxR = (3.4 + (Tf ? Tf.size * 1.15 : 0)) * uSc + s.bl * 0.45;
        if (Tf && Tf.d < proxR) {
          const d = Tf.d || 0.1, ew = 1 - d / proxR, rx = (f[o] - Tf.x) / d, rz = (f[o + 2] - Tf.z) / d;
          const pSide = seed < 0.5 ? -1 : 1;
          const ox = rx * 0.78 - rz * pSide * 0.62, oz = rz * 0.78 + rx * pSide * 0.62;
          x += ox * (proxR - d + 1.8 * uSc);
          z += oz * (proxR - d + 1.8 * uSc);
          hx += ox * 4.5 * ew;
          hz += oz * 4.5 * ew;
          spdTarget = Math.max(spdTarget, s.cruise * (2.6 + 1.4 * ew));
          f[o + FEAR] = Math.max(f[o + FEAR], 0.65 + 0.35 * ew);
          f[o + FLASH] = Math.max(f[o + FLASH], 0.75 + 0.25 * ew);
        }
      }
      const hl = Math.hypot(hx, hz) || 1;
      f[o + D] = hx / hl; f[o + D + 1] = clamp((y - f[o + 1]) * 0.15, -0.25, 0.25); f[o + D + 2] = hz / hl; f[o + DS] = spdTarget;
      const maxPull = isFish && f[o + FEAR] > 0.2 ? 5.5 : 3;
      const e = clamp((x - f[o]) * 1.2, -maxPull, maxPull), g = clamp((z - f[o + 2]) * 1.2, -maxPull, maxPull);
      f[o + DR] = e; f[o + DR + 1] = clamp((y - f[o + 1]) * 0.8, -1.2, 1.2); f[o + DR + 2] = g;
      shoulder(F, s, o, i, false);
      x0 += f[o]; y0 += f[o + 1]; z0 += f[o + 2];
    }
    s.anchor.set(x0 / s.n, y0 / s.n, z0 / s.n);
    if (S.u - len > reach) {
      S.on = false;
      S.t = lerp(o0.every[0], o0.every[1], detHash(S.cyc * 7 + 3, salt));
      s.center.set(0, -400, 0); s.anchor.copy(s.center);
    }
  };
  think.always = true;
  return think;
}

// ---------------------------------------------------------------- snook patrolling the sandbar & ledge lee
// Real Florida common snook patrol deliberatively along sandbar troughs and structure edges, banking with a wet silver glint
// on turns, exploding into a fast C-start dart when a turtle comes close or bumps them, and circling smoothly back to station.
function lurkers(F, s) {
  const f = s.f, home = [];
  const salt = ((s.id * 7919 + 59) ^ F.seed) | 0;
  for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
    home.push([f[o], f[o + 1], f[o + 2]]);
    f[o + AUX] = 0;
    f[o + AUX2] = detHash(i, salt) < 0.5 ? -1 : 1;
  }
  return (dt, time) => {
    const uSc = F.unitScale || 1;
    const T0 = nearest(s.anchor.x, s.anchor.y, s.anchor.z);
    if (T0 && T0.d < 9 * uSc) tell(F, s.kind, s.anchor.x, s.anchor.y, s.anchor.z, 9 * uSc);
    const dirX = Math.sin(s.fa), dirZ = Math.cos(s.fa);
    const latX = dirZ, latZ = -dirX;
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const h = home[i], seed = f[o + SEED];
      // Closed-form figure-8 current patrol along the sandbar trough / ledge
      const beatLen = (1.55 + 0.75 * detHash(i * 3, salt)) * uSc;
      const beatWid = (0.58 + 0.35 * detHash(i * 3 + 1, salt)) * uSc;
      const w = (0.34 + 0.09 * seed);
      const ph = time * w + seed * TAU;
      const u = Math.sin(ph) * beatLen;
      const v = Math.sin(ph * 2 + 0.4) * beatWid * 0.5;
      const du = Math.cos(ph) * w * beatLen;
      const dv = Math.cos(ph * 2 + 0.4) * 2 * w * beatWid * 0.5;
      const px = h[0] + dirX * u + latX * v;
      const py = h[1] + 0.14 * uSc * Math.sin(time * 0.52 + seed * 19);
      const pz = h[2] + dirZ * u + latZ * v;

      // Patrol tangent vector and turnaround silver bank glint
      let thx = dirX * du + latX * dv, thz = dirZ * du + latZ * dv;
      const thl = Math.hypot(thx, thz) || 1;
      thx /= thl; thz /= thl;
      const turnPulse = Math.pow(Math.max(0, Math.abs(Math.sin(ph)) - 0.72) / 0.28, 1.5);
      if (turnPulse > 0.08 && f[o + FEAR] < 0.2) {
        f[o + FLASH] = Math.max(f[o + FLASH], turnPulse * 0.55);
      }

      // Check turtle proximity against both the snook's live body and its station (triggers even at zero turtle speed!)
      const T = nearest(f[o], f[o + 1], f[o + 2]);
      const proxR = (2.35 + (T ? T.size * 0.85 : 0)) * uSc + s.bl * 0.25;
      const bumpR = (1.35 + (T ? T.size * 0.65 : 0)) * uSc + s.bl * 0.20;
      let evading = false;

      if (T) {
        const dx = f[o] - T.x, dy = f[o + 1] - T.y, dz = f[o + 2] - T.z;
        const d = Math.hypot(dx, dy, dz) || 0.08;
        const hd = Math.hypot(px - T.x, py - T.y, pz - T.z);
        if (d < proxR || (f[o + AUX] > 0 && hd < proxR * 0.96)) {
          evading = true;
          const bump = d < bumpR;
          const wProx = clamp(1 - d / proxR, 0, 1);
          const rx = dx / d, rz = dz / d;
          if (f[o + AUX] <= 0.05) {
            // Pick the clearer tangential escape side away from the turtle's nose
            const cross = rx * (Math.cos(T.yaw || 0)) - rz * (Math.sin(T.yaw || 0));
            f[o + AUX2] = Math.abs(cross) > 0.12 ? Math.sign(cross) : (seed < 0.5 ? -1 : 1);
            // Sharp initial C-start spine snap and silver roll flash!
            f[o + BEND] = f[o + AUX2] * (bump ? 0.54 : 0.44);
            f[o + ROLL] = -f[o + AUX2] * (bump ? 0.52 : 0.40);
            f[o + FLASH] = 1.0;
          }
          f[o + AUX] = Math.max(f[o + AUX], bump ? 1.55 : 1.05);
          const peel = f[o + AUX2];
          const exDirX = rx * 0.84 - rz * peel * 0.54;
          const exDirZ = rz * 0.84 + rx * peel * 0.54;
          const clearDist = proxR + (0.85 + 0.65 * wProx) * uSc;
          const tx = T.x + exDirX * clearDist;
          const tz = T.z + exDirZ * clearDist;
          const ty = clamp(py + clamp(dy, -0.5 * uSc, 0.7 * uSc) * 0.45, f[o + FLOOR] + 0.25 * uSc, -0.45);
          const burst = s.cruise * (bump ? 4.2 : 2.8 + 1.1 * wProx);
          go(f, o, tx, ty, tz, burst, s.bl * 0.7);
          if (bump) {
            const kick = (1 - d / bumpR) * (2.2 * uSc + s.bl * 1.6);
            f[o + DR] += exDirX * kick * 0.4;
            f[o + DR + 2] += exDirZ * kick * 0.4;
          }
          f[o + FEAR] = Math.max(f[o + FEAR], bump ? 0.98 : 0.68 + 0.3 * wProx);
          f[o + FLASH] = Math.max(f[o + FLASH], bump ? 0.96 : 0.55 + 0.4 * wProx);
        }
      }

      if (!evading) {
        if (f[o + AUX] > 0) f[o + AUX] = Math.max(0, f[o + AUX] - dt);
        const kx = px - f[o], ky = py - f[o + 1], kz = pz - f[o + 2];
        const l = Math.hypot(kx, ky, kz);
        if (l > s.bl * 0.65 || f[o + AUX] > 0) {
          // Arcing regroup back to patrol beat after C-start scatter, or steady patrol cruise along the bar
          const regrouping = l > s.bl * 1.25 || f[o + AUX] > 0;
          const spd = regrouping ? s.cruise * clamp(1.35 + l / (3.2 * s.bl), 1.35, 2.35) : Math.max(s.cruise * 0.72, thl * 1.05);
          const aimX = regrouping ? px + thx * s.bl * 0.75 : px + thx * s.bl * 1.15;
          const aimZ = regrouping ? pz + thz * s.bl * 0.75 : pz + thz * s.bl * 1.15;
          go(f, o, aimX, py, aimZ, spd, s.bl);
        } else {
          const dx = thx + kx * 0.65, dz = thz + kz * 0.65, dy = ky * 0.4, dl = Math.hypot(dx, dy, dz) || 1;
          f[o + D] = dx / dl; f[o + D + 1] = dy / dl; f[o + D + 2] = dz / dl;
          f[o + DS] = s.cruise * (0.58 + 0.25 * Math.abs(Math.cos(ph)));
          f[o + DR] = kx * 0.85; f[o + DR + 1] = ky * 0.9; f[o + DR + 2] = kz * 0.85;
        }
      }
      shoulder(F, s, o, i, false);
    }
    finish(s);
  };
}

// ---------------------------------------------------------------- the cloud in the arch
// Grunts and porkfish going slowly round and round in the opening; when a turtle approaches at any speed they part radially
// with a gold-silver flash into a living tunnel around her, and smoothly close and regroup behind her tail.
function mill(F, s) {
  const o0 = s.opts.mill, C = s.center, f = s.f, r = s.rnd, at = [];
  for (let i = 0; i < s.n; i++) {
    at.push({ a0: r() * TAU, k: 0.35 + 0.65 * Math.sqrt(r()), y: lerp(o0.y0, o0.y1, r()), w: 0.85 + 0.3 * r(), ox: 0, oy: 0, oz: 0 });
  }
  s.life = { wall: true };
  return (dt, time) => {
    const uSc = F.unitScale || 1;
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const c = at[i], seed = f[o + SEED];
      const ang = c.a0 + (time * TAU / o0.turn) * c.w;
      let x = C.x + Math.cos(ang) * o0.x * c.k, z = C.z + Math.sin(ang) * o0.z * c.k, y = c.y + 0.16 * uSc * Math.sin(time * 0.6 + seed * 20);
      const hx = -Math.sin(ang) * o0.x * Math.sign(o0.turn), hz = Math.cos(ang) * o0.z * Math.sign(o0.turn), hl = Math.hypot(hx, hz) || 1;

      let wx = 0, wy = 0, wz = 0, near = 0;
      for (let t = 0; t < seen.length; t++) {
        const p = seen[t];
        if (!p.on) continue;
        const R = (2.15 + p.size * 1.05) * uSc + s.bl * 0.5;
        const dz = z - p.z, kZ = 1 - smoothstep(1.8 * uSc + R, 5.8 * uSc + R, Math.abs(dz));
        if (kZ <= 0) continue;
        const dx = x - p.x, dy = y - p.y, d3 = Math.hypot(dx, dy, dz) || 0.1, l2 = Math.hypot(dx, dy) || 0.1;
        const push = Math.max(0, R * 1.35 - l2 * 0.55) * kZ;
        wx += (dx / l2) * push;
        wy += (dy / l2) * push * 0.75;
        wz += (dz / d3) * Math.max(0, R - d3) * 0.65;
        near = Math.max(near, clamp(1 - d3 / (R * 1.25), 0, 1));
      }
      const q = Math.min(1, dt * (near > 0.1 ? 6.5 : 2.6));
      c.ox += (wx - c.ox) * q; c.oy += (wy - c.oy) * q; c.oz += (wz - c.oz) * q;
      x += c.ox; z += c.oz;
      y = Math.max(o0.y0 - 0.5 * uSc, Math.min(o0.y1 + 0.5 * uSc, y + c.oy));

      const half = o0.half * Math.sqrt(Math.max(0.1, 1 - ((y - o0.y0) / (o0.top - o0.y0)) ** 2)), over = Math.abs(x - C.x) - half;
      if (over > 0 && Math.abs(z - C.z) < 3.4 * uSc) x -= Math.sign(x - C.x) * over;
      const v = (TAU / Math.abs(o0.turn)) * c.w * c.k * hl, kx = x - f[o], ky = y - f[o + 1], kz = z - f[o + 2], l = Math.hypot(kx, ky, kz);
      if (l > 2.6 * s.bl + 0.5 * uSc || near > 0.25) {
        go(f, o, x, y, z, Math.max(v * 2.2, s.cruise * (1.65 + 1.85 * near)), s.bl);
      } else {
        const dx = hx / hl + kx * 0.5, dz = hz / hl + kz * 0.5, dy = ky * 0.35, dl = Math.hypot(dx, dy, dz) || 1;
        f[o + D] = dx / dl; f[o + D + 1] = dy / dl; f[o + D + 2] = dz / dl; f[o + DS] = v * 0.92;
        const g = 1.15 + 3.2 * near;
        f[o + DR] = kx * g; f[o + DR + 1] = ky * g; f[o + DR + 2] = kz * g;
      }
      f[o + FEAR] = Math.max(f[o + FEAR], near * 0.85);
      if (near > 0.22) f[o + FLASH] = Math.max(f[o + FLASH], near * 0.82);
      shoulder(F, s, o, i, false);
      f[o + FLOOR] = -1e9;
    }
    finish(s);
  };
}

// ---------------------------------------------------------------- the ribbon
// Glass minnows, a loose ribbon of them, a few lengths ahead of a hatchling on her first way out.
// If a turtle swims right into the ribbon, individual minnows burst and flash radially aside, then weave straight back into the eight.
const LEAD = { from: -13, to: -94, home: [1, -66], ahead: 8.6, wait: 5.4, wide: 3.5, deep: 2.0, turn: 0.72 };
function ribbon(F, s) {
  const r = s.rnd, f = s.f, bl = s.bl;
  const C = { x: LEAD.home[0], y: -3, z: LEAD.home[1], vx: 0, vz: 0 };
  const ph0 = r() * TAU;
  const S = { ph: ph0, rest: 0, half: 0, lastT: -99 };
  const at = new Float32Array(s.n * 3);
  for (let i = 0; i < s.n; i++) {
    const u = (i + 0.5) / s.n, w = Math.sin(Math.PI * Math.pow(u, 0.7)) * 0.42 + 0.06, a = r() * TAU, d = Math.sqrt(r()) * w;
    at[i * 3] = u * 2.5 + (r() - 0.5) * 0.08;
    at[i * 3 + 1] = Math.cos(a) * d;
    at[i * 3 + 2] = Math.sin(a) * d * 0.7;
  }
  return (dt, time) => {
    const uSc = F.unitScale || 1;
    let T = null;
    for (let i = 0; i < seen.length; i++) {
      const o = seen[i];
      if (o.on && o.size < 0.7 && o.z < 3 && o.z > LEAD.to - 6 && (!T || o.z < T.z)) T = o;
    }
    if (Math.abs(time - (S.lastT + dt)) > 0.35) S.ph = ph0 + time * LEAD.turn * (T ? 1 : 0.6);
    else S.ph += dt * LEAD.turn * (T ? 1 : 0.6);
    S.lastT = time;

    S.rest += ((T && T.spd > 0.9 ? 0 : 1) - S.rest) * Math.min(1, dt * 0.55);
    let x = LEAD.home[0], z = LEAD.home[1], y;
    if (T) {
      const goK = clamp((T.z - 6) / -78, 0, 1);
      x = T.x + (1 + 2.2 * Math.sin(T.z * 0.09) - T.x) * (0.25 + 0.5 * goK);
      z = clamp(T.z - lerp(LEAD.ahead + Math.min(2.4, T.spd * 0.6), LEAD.wait, S.rest), LEAD.to, LEAD.from);
    }
    const g = F._top(C.x, C.z), hi = -0.75, lo = g + 0.9;
    y = T ? T.y + 0.15 : g + 2.4;
    y = lo > hi ? (lo + hi) / 2 : clamp(y, lo, hi);
    if ((x - C.x) ** 2 + (z - C.z) ** 2 > 45 * 45) {
      const dx = x - C.x, dy = y - C.y, dz = z - C.z;
      for (let o = 0; o < f.length; o += STRIDE) { f[o] += dx; f[o + 1] += dy; f[o + 2] += dz; }
      C.x = x; C.y = y; C.z = z;
    }
    const most = T ? Math.max(4.2, T.spd * 1.35) : 1.2, k = Math.min(1, dt * 1.8);
    C.vx += (clamp((x - C.x) * 1.3, -most, most) - C.vx) * k;
    C.vz += (clamp((z - C.z) * 1.3, -most, most) - C.vz) * k;
    C.x += C.vx * dt; C.z += C.vz * dt; C.y += clamp(y - C.y, -1, 1) * Math.min(1, dt * 1.5);
    const half = Math.floor((S.ph - Math.PI / 2) / Math.PI);
    if (half !== S.half) { S.half = half; F._wave(s, half % 2 ? 1 : -1, 0); }
    const v = (3.4 + Math.hypot(C.vx, C.vz) * 1.5) * uSc;
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const p = S.ph - at[i * 3], c = Math.cos(p), c2 = Math.cos(2 * p), l = Math.hypot(LEAD.wide * c, LEAD.deep * c2) || 1;
      const sx = -LEAD.deep * c2 / l, sz = LEAD.wide * c / l, q = at[i * 3 + 1] * (1 + 0.25 * Math.sin(time * 0.9 + p * 2));
      let tx = C.x + (LEAD.wide * Math.sin(p) + sx * q) * uSc;
      let ty = C.y + (0.3 * Math.sin(p * 1.5 + 0.6) + at[i * 3 + 2]) * uSc;
      let tz = C.z + (LEAD.deep * 0.5 * Math.sin(2 * p) + sz * q) * uSc;
      const Tn = nearest(f[o], f[o + 1], f[o + 2]);
      const proxR = (2.35 + (Tn ? Tn.size * 0.95 : 0)) * uSc + bl;
      if (Tn && Tn.d < proxR) {
        const d = Tn.d || 0.08, ew = 1 - d / proxR, rx = (f[o] - Tn.x) / d, rz = (f[o + 2] - Tn.z) / d;
        tx = Tn.x + rx * (proxR + 0.8 * uSc);
        tz = Tn.z + rz * (proxR + 0.8 * uSc);
        f[o + FEAR] = Math.max(f[o + FEAR], 0.7 + 0.3 * ew);
        f[o + FLASH] = Math.max(f[o + FLASH], 0.8 + 0.2 * ew);
      }
      go(f, o, tx, ty, tz, v * (1 + 0.8 * f[o + FEAR]), bl);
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
  if (P) {
    home('spotfin_butterflyfish', 2, R.fans.x - 5, R.fans.z - 4, SPOT, 1.6);
    home('scrawled_cowfish', 1, R.fans.x + 4, R.fans.z + 3, COW);
    home('hogfish', 1, R.fans.x + 5, R.fans.z - 9, HOG);
    home('blue_angelfish', 2, R.garden.x - 7, R.garden.z + 3, BLUE);
    home('queen_triggerfish', 1, R.garden.x + 8, R.garden.z - 5, QUEEN);
    home('rock_beauty', 1, R.garden.x - 8, R.garden.z - 8, ROCK, 1.6);
    home('spotfin_butterflyfish', 2, R.garden.x + 7, R.garden.z + 6, SPOT, 1.6);
    crowd('porkfish', 9, R.garden.x + 5.5, R.garden.z + 1, 2.0, [0.6, 2.2], { behaviour: 'ledge' });
    crowd('lookdown', 22, R.glow.x - 2, R.glow.z + 1, 3.4, [1.4, 4.0], { behaviour: 'circle' });
    home('rock_beauty', 1, R.glow.x + 6, R.glow.z + 3, ROCK, 1.6);
    home('blue_angelfish', 2, R.glow.x - 7, R.glow.z - 4, BLUE);
  }
  const inside = (kind, n, d0, d1, m) => F.addSchool({ kind, count: Math.max(8, Math.round(n * Dn)), center: V(W.x, W.floor + (d0 + d1) / 2, W.z), radius: 3, under: true, depth: [W.floor + d0, W.floor + d1], behaviour: 'mill', scale: 1.4, mill: { y0: W.floor + d0, y1: W.floor + d1, half: W.half - 0.5, top: W.top - 0.6, ...m } });
  inside('french_grunt', 90, 0.6, 4.3, { x: 4.1, z: 4.4, turn: 26 });
  inside('porkfish', 22, 0.9, 3.4, { x: 3.0, z: 5.6, turn: -34 });
  F.addSchool({ kind: 'sergeant_major', count: Math.max(6, Math.round(26 * Dn)), center: V(W.x, W.top + 1.6, W.z), radius: 5, depth: [W.top + 0.5, W.top + 3], behaviour: 'hover', scale: 1.4 });
  home('queen_triggerfish', 1, W.x + 8, W.z - 9, QUEEN);
  home('spotfin_butterflyfish', 2, W.x - 8, W.z + 5, SPOT, 1.6);
  home('hogfish', 2, W.x - 5, W.z + 13, HOG);
  home('scrawled_cowfish', 1, W.x + 4, W.z - 11, COW);
  const KIND = [['hogfish', 1, HOG], ['spotfin_butterflyfish', 2, SPOT], ['queen_triggerfish', 1, QUEEN], ['blue_angelfish', 2, BLUE], ['scrawled_cowfish', 1, COW], ['rock_beauty', 1, ROCK]];
  let k = 0;
  for (const z of [-143, -196, -219, -240, -298, -322, -348, -376, -402]) {
    const [kind, n, life] = KIND[k++ % KIND.length], x = 3 + (k % 2 ? 1 : -1) * (4 + r() * 4);
    if (low && k % 2) continue;
    home(kind, n, x, z, life, n === 2 && kind !== 'blue_angelfish' ? 1.6 : 1.3);
  }
  if (R.wall && R.wall.face) {
    const on = (kind, n, a, y, life, scale) => {
      const spots = [];
      for (let i = 0; i < 6; i++) spots.push(R.wall.face(a + (r() - 0.5) * 0.5, y + (r() - 0.5) * 5));
      F.addSchool({ kind, count: n, center: V(spots[0][0] + spots[0][3] * 2, y, spots[0][2] + spots[0][4] * 2), radius: 0.8, behaviour: 'browse', scale, life: { ...life, spots } });
    };
    on('blue_angelfish', 2, 2.5, -20, BLUE, 1.4); on('queen_angelfish', 2, 3.05, -24, BLUE, 1.5); on('rock_beauty', 1, 2.75, -28, ROCK, 1.7); on('queen_triggerfish', 1, 2.1, -22, QUEEN, 1.4);
    if (!low) { on('spotfin_butterflyfish', 2, 3.4, -19, SPOT, 1.8); on('porkfish', 3, 2.3, -30, SPOT, 1.4); }
    const c = R.wall.face(2.7, -19);
    F.addSchool({ kind: 'blue_tang', count: Math.max(8, Math.round(38 * Dn)), center: V(c[0] + c[3] * 6, -19, c[2] + c[4] * 6), radius: 5, depth: [-24, -15], behaviour: 'hover', scale: 1.4 });
  }
  // eagle rays: three abreast out of the blue, over the reef and past the wall
  F.addSchool({ kind: 'spotted_eagle_ray', count: 3, center: V(0, -400, 0), radius: 4, behaviour: 'parade', scale: 1.1, pass: { zone: [-420, -112], first: 48, every: [110, 170], near: 6.5, gap: 0.75, slow: 2.4, fast: 6 } });
  F.addSchool({ kind: 'spotted_eagle_ray', count: 3, center: V(0, -400, 0), radius: 4, behaviour: 'parade', scale: 1.1, pass: { zone: [-960, -780], first: 16, every: [90, 140], near: 7, gap: 0.75, slow: 2.4, fast: 6, depth: [-40, -3] } });
}
