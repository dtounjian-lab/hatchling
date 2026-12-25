// The race without the picture: what the river does to a turtle in it, wakes, slings, sidesteps, bumps, the catching up,
// and the simple swimmer who plays it for the tests and swims the pace on the first run alone. It asks nothing of the
// screen, so a hundred races can be swum in a second to see whether the numbers in tune.js are fair.
import * as THREE from 'three';
import { RACE as T } from './tune.js';
import { clamp, lerp, damp, smoothstep, wrapAngle } from '../core/util.js';

const _d = new THREE.Vector3(), _f = new THREE.Vector3(), _p = new THREE.Vector3();
const TRAIL = 18, EVERY = 0.075; // her last second and a bit, for the wake

// What the race knows of one turtle
export function racer() {
  const q = { st: {}, dist: 0, had: null, r: 0, grip: 1, outT: 0, out: false, outs: 0, charge: 0, inWake: 0, slingT: 0, slings: 0, sideT: 0, side: 0, sides: 0, shoveT: 0, shove: 0,
    squid: 0, catch: 0, speed: 0, loose: 0, clipped: false, ready: 0, fullT: 9, held: 0, quick: 0, push: 1, lostT: 0, trail: [], trailT: 0, trailN: 0 };
  for (let i = 0; i < TRAIL; i++) q.trail.push(new THREE.Vector3());
  return q;
}
export function resetRacer(q, river, pos, dist) {
  Object.assign(q, { dist, had: null, r: 0, grip: 0, outT: 0, out: false, outs: 0, charge: 0, inWake: 0, slingT: 0, slings: 0, sideT: 0, side: 0, sides: 0, shoveT: 0, shove: 0, squid: 0, catch: 0, speed: 0, loose: 0, clipped: false, ready: 0, fullT: 9, held: 0, quick: 0, push: 1, lostT: 0, trailT: 0, trailN: 0 });
  q.st = {};
  for (const p of q.trail) p.copy(pos);
  river.locate(pos, q.st); q.had = q.st.s;
  return q;
}
// How far she has come, counted round the laps, and her wake: once a frame for each of them. afresh: she may be looked
// for anywhere (the other one, seen over the line). One's own turtle only ever goes on from where she was: she would gain
// half a lap by crossing the garden
export function follow(q, river, pos, dt, afresh = true) {
  const st = river.locate(pos, q.st), L = river.len;
  if (st.r > 4 && afresh) { st.near = null; river.locate(pos, st); } // (put down somewhere else: look for her afresh)
  let ds = q.had == null ? 0 : st.s - q.had;
  if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L;
  q.had = st.s; q.dist += ds; q.r = st.r;
  if (dt > 0) q.speed = damp(q.speed, ds / dt, 5, dt);
  q.trailT += dt;
  if (q.trailT >= EVERY) { q.trailT %= EVERY; const last = q.trail.pop(); last.copy(pos); q.trail.unshift(last); q.trailN = Math.min(TRAIL, q.trailN + 1); }
  return q;
}
// How deep in a wake a point is, 0..1 (trail: where the one ahead has been, the newest first)
export function wakeAt(q, pos, head) {
  let best = 0, along = pos.distanceTo(head);
  if (along < T.wakeFrom) return 0;
  for (let i = 0; i < q.trailN; i++) {
    const p = q.trail[i], back = head.distanceTo(p);
    if (back < T.wakeFrom) continue;
    if (back > T.wakeTo) break;
    const wide = T.wakeWide + T.wakeOpen * back, d = Math.hypot(pos.x - p.x, (pos.y - p.y) * 0.8, pos.z - p.z);
    best = Math.max(best, smoothstep(wide * 1.25, wide * 0.7, d) * smoothstep(T.wakeTo, T.wakeTo - 2.5, back));
  }
  return best;
}
export function catchUp(gap) {
  const B = T.behind;
  if (gap <= B[0][0]) return 0;
  for (let i = 1; i < B.length; i++) if (gap < B[i][0]) return lerp(B[i - 1][1], B[i][1], (gap - B[i - 1][0]) / (B[i][0] - B[i - 1][0]));
  return B[B.length - 1][1];
}

// One frame of the river for the turtle in one's own hands, before she moves herself. P: her body (player.js). q: what the
// race knows of her. foe: { q, pos } or null. I: what she is pressing: { forward, dash, left, right }. Says what happened in `out`.
export function carry(P, q, river, dt, foe, I, out) {
  const st = q.st, S = st.S, at = st.at;
  out.side = 0; out.bump = 0; out.left = false; out.back = false; out.clip = false; out.lost = false;
  // (how much of the squeeze of the short stream is round her: none yet in its mouth, where she may still choose)
  const squeeze = st.way ? smoothstep(6, 18, at) * smoothstep(S.len - 2, S.len - 14, at) : 0;
  river.lean(st, P.aimYaw, P.aimPitch);
  P.mod = 1 + q.catch;
  // clip the side of the narrows and the stream lets go of her for a while: that is the price of the short way
  if (squeeze > 0.7 && st.r > 1.1 && !q.clipped) { q.clipped = true; q.loose = T.clipFor; P.vel.multiplyScalar(T.clipSlow); out.clip = true; } else if (!st.way) q.clipped = false;
  q.loose = Math.max(0, q.loose - dt);
  const grip = q.loose > 0 ? 0 : 1 - smoothstep(T.core, T.bank, st.r);
  q.grip = damp(q.grip, grip, grip < q.grip ? 9 : 6, dt);
  q.catch = damp(q.catch, foe && !foe.pale ? catchUp(foe.q.dist - q.dist) : 0, 1.2, dt);
  const g = q.grip, tx = S.read(S.tx, at), ty = S.read(S.ty, at), tz = S.read(S.tz, at), nx = S.read(S.nx, at), nz = S.read(S.nz, at), k = S.read(S.k, at + 2);
  // ---- the water carries her, and in a bend it pushes her toward the outer bank
  q.push = damp(q.push, I.forward === false ? 0 : 1, 2.5, dt);
  q.quick = damp(q.quick, st.way ? 0 : smoothstep(T.quickWide * 1.8, T.quickWide, Math.abs(st.across - S.read(S.q, at))) * river.quick(st.s), 6, dt);
  let run = ((st.way ? T.cutFlow : T.flow) * (1 + q.catch) + T.quick * q.quick) * lerp(T.drift, 1, q.push) + T.wakePull * q.inWake;
  if (q.slingT > 0) { q.slingT = Math.max(0, q.slingT - dt); run += T.sling * Math.sin(Math.min(1, (1 - q.slingT / T.slingFor) * 1.6 + 0.35) * Math.PI * 0.5) * Math.min(1, q.slingT / (T.slingFor * 0.4)); }
  const M = Math.min(1, run * g * dt);
  P.pos.x += tx * run * g * dt; P.pos.y += ty * run * g * dt; P.pos.z += tz * run * g * dt;
  const v = clamp(q.speed, 0, 16), flung = q.slingT > 0, thrown = flung ? Math.min(v, 13) : v; // (the fling itself throws her no wider)
  let across = k * thrown * thrown * T.throwOut * g; // (k > 0 turns left, and the outside of that is to her right)
  if (Math.abs(st.u) > 0.72 && st.r < 1.3) across -= Math.sign(st.u) * T.cushion * smoothstep(0.72, 1, Math.abs(st.u));
  // ---- a shove from the other one, and her own sidestep
  if (q.shoveT > 0) { across += q.shove * (T.bumpPush / T.bumpFor) * Math.min(1, q.shoveT / dt); q.shoveT = Math.max(0, q.shoveT - dt); }
  P.dashRest = g > 0.4 ? T.sideRest : 2.3; P.noKick = q.sideT > 0;
  if (I.dash && P.dashCD <= 0 && P.control !== false) {
    if (g > 0.4) {
      const diff = wrapAngle(P.aimYaw - S.heading(at)), near = foe && !foe.pale && Math.abs(foe.q.dist - q.dist) < 3.4 && Math.abs(foe.q.st.across - st.across) < 5.5 && foe.q.st.way === st.way;
      q.side = I.left ? -1 : I.right ? 1 : near ? Math.sign(foe.q.st.across - st.across) || 1 : Math.abs(diff) > 0.1 ? -Math.sign(diff) : st.u > 0 ? -1 : 1;
      q.sideT = T.sideFor; q.sides++; q.hitOne = false; out.side = q.side;
      // (player.js is about to throw her forward: in the river that goes sideways instead)
      P.forward(_f); P.vel.addScaledVector(_f, -P.maxSpeed * 1.15);
      q.plain = false;
    } else q.plain = true;
  }
  if (P.dashT > 0 && !q.plain && g > 0.2) { P.forward(_f); P.vel.addScaledVector(_f, -P.maxSpeed * 1.2 * dt); }
  if (q.sideT > 0) {
    const f = Math.min(q.sideT, dt); q.sideT = Math.max(0, q.sideT - dt);
    across += q.side * (T.side / T.sideFor) * (f / dt) * (0.55 + 0.9 * (q.sideT / T.sideFor));
    if (foe && !foe.pale && !q.hitOne) {
      const dx = foe.pos.x - P.pos.x, dy = foe.pos.y - P.pos.y, dz = foe.pos.z - P.pos.z, side = dx * nx + dz * nz;
      if (Math.hypot(dx, dy * 0.8, dz) < T.bumpNear * (P.size || 2) / 2 && side * q.side > -0.2) { q.hitOne = true; out.bump = q.side; q.sideT = 0; q.shoveT = T.bumpFor; q.shove = -q.side * T.bumpBack / T.bumpPush; }
    }
  }
  // (just outside, the water still draws her back in: a clipped bank costs time, not the race)
  if (st.r > 1.02 && st.r < 2.4 && !st.end) across -= Math.sign(st.u) * T.drawIn * smoothstep(1.02, 1.2, st.r) * smoothstep(2.4, 1.6, st.r);
  // (far out it is stronger than she is, and leads back to where she left)
  if (st.r > 1.7) { const pull = T.leash * smoothstep(1.7, 3.6, st.r); S.at(at + 5, 0, 0, _p); _p.sub(P.pos); P.pos.addScaledVector(_p, Math.min(1, (pull * dt) / Math.max(0.01, _p.length()))); }
  q.lostT = st.r > 2.4 ? q.lostT + dt : 0;
  if (q.lostT > T.lostFor) { q.lostT = 0; out.lost = true; }
  // her own sidestep and her own fling end at the bank: the nearer it is, the slower she goes toward it, whatever way she looks
  q.held = q.sideT > 0 || flung ? 0.5 : Math.max(0, q.held - dt);
  if (q.held > 0 && q.shoveT <= 0 && st.r < 1.3) {
    const sg = Math.sign(st.u), going = (P.vel.x * nx + P.vel.z * nz + across) * sg, most = Math.max(-2.5, (T.hold * st.w - Math.abs(st.across)) * 5);
    if (going > most) across -= sg * (going - most);
  }
  P.pos.x += nx * across * dt; P.pos.z += nz * across * dt;
  // ---- the pull to the middle depth
  const vv = clamp(st.v, -2, 2), dep = -vv * T.depth * (1 + Math.max(0, Math.abs(vv) - 0.7) * 2.5) * (1 + squeeze);
  if (st.r < 1.6) P.pos.y += clamp(dep, -7, 7) * dt * Math.max(g, 0.35);
  // ---- her head follows the river's turning a little, by itself
  const turn = Math.min(1, T.turn + 0.2 * squeeze + (flung ? 0.25 : 0)) * k * v * g * dt;
  P.yaw += turn; P.aimYaw += turn;
  const off = wrapAngle(S.heading(at + 3) - P.aimYaw);
  P.aimYaw += clamp(off, -0.6, 0.6) * (1 + squeeze) * T.straighten * g * dt;
  P.aimPitch += clamp(S.read(S.rise, at + 4) - P.aimPitch, -0.6, 0.6) * T.level * g * dt;
  // ---- out of it
  if (st.r > 1.08) { if (q.outT === 0) out.left = true; q.outT += dt; if (q.outT > 0.35 && !q.out) { q.out = true; q.outs++; } } else if (st.r < 0.98 || q.outT < 0.35) { if (q.out) out.back = true; q.out = false; q.outT = 0; }
  // ---- somebody's wake
  q.inWake = damp(q.inWake, foe && g > 0.3 && foe.q.dist > q.dist ? wakeAt(foe.q, P.pos, foe.pos) : 0, 8, dt);
  if (q.inWake > 0.35 && q.slingT <= 0) q.charge = Math.min(1, q.charge + dt / T.wakeFill);
  else if (q.ready <= 0) q.charge = Math.max(0, q.charge - dt / T.wakeLeak);
  // (a full ring waits for the hand that saw it: the wake wavers, and half a second later it is no longer quite full)
  if (q.charge >= 1 && q.inWake > 0.35) q.ready = T.ringKeep; else q.ready = Math.max(0, q.ready - dt);
  q.fullT = q.charge >= 1 ? 0 : q.fullT + dt;
  return M;
}
export function canSling(q, foe) { return q.charge >= 1 && !!foe && foe.q.dist - q.dist > -1 && foe.q.dist - q.dist < T.slingNear; }
export function sling(q) { q.charge = 0; q.ready = 0; q.slingT = T.slingFor; q.slings++; }
// The same key lets the squid go, but not while it is the ring she is watching
export function mayInk(q) { return !!q.squid && q.fullT > T.ringOnly && !(q.charge > 0.5 && q.inWake > 0.35); }
// Would ink let go by the one in front (`gap` ahead) find the one behind?
export function inReach(gap, a, b) { return gap > -0.8 && gap < T.inkReach && a.way === b.way && Math.abs(a.across - b.across) < T.inkLane; }

// ---------------------------------------------------------------- a simple swimmer
// It looks a little way ahead, aims for a line across the river, and steers with a hand that is slow and shakes: the
// better it is (k, 0 to 1) the less of both, the more it cuts the bends, and the more it dares the short way.
export function swimmer(k, seed = Math.random) {
  return { k, rnd: seed, t: seed() * 100, line: 0, aim: null, pitch: 0, way: 0, wayLap: -1, act: 0, ph: [seed() * 9, seed() * 9, seed() * 9], lost: 0, lostBy: 0, hand: { forward: true, left: false, right: false, dash: false, e: false } };
}
export function steer(b, P, q, river, dt, foe, world) {
  const st = q.st, S = st.S, k = b.k, H = b.hand, M = river.main;
  b.t += dt; H.dash = false; H.e = false; H.forward = true;
  // the parting of the ways: made up its mind once a lap, a while before
  const lap = Math.floor(q.dist / river.len);
  if (b.wayLap !== lap && st.s > river.forkS - 60 && st.s < river.forkS) { b.wayLap = lap; b.way = b.rnd() < (b.dare ?? 0.2 + 0.5 * k) ? 1 : 0; }
  const cut = (st.way === 1 && (b.way === 1 || st.at > 16)) || (b.way === 1 && b.wayLap === lap && st.s > river.forkS - 9 && st.s < river.joinS - 12);
  const L = lerp(7.5, 11.5, k), R = cut ? river.cut : M;
  let s = cut ? (st.way ? st.at : st.s - river.forkS) : st.near;
  // across: toward the inside of the bend that is coming, the better the more; and a hand that wanders
  let want = 0;
  if (!cut) {
    const bend = M.read(M.k, s + 9) + M.read(M.k, s + 16) * 0.7;
    want = -clamp(bend * 16, -1, 1) * (0.05 + 0.6 * k) * M.read(M.w, s);
  }
  // nobody to follow: the quick water
  if (!cut && !(foe && foe.q.dist - q.dist > 1.5 && foe.q.dist - q.dist < 13)) want = lerp(want, M.read(M.q, s + L * 0.8), (0.15 + 0.7 * k) * river.quick(st.s));
  want += (Math.sin(b.t * 0.53 + b.ph[0]) + Math.sin(b.t * 0.91 + b.ph[1]) * 0.7) * (1 - k) * (cut ? 0.7 : 1.9);
  const gap = foe ? foe.q.dist - q.dist : 99;
  if (foe && !cut && gap > 1.5 && gap < 13 && q.squid === 0 && foe.q.st.way === 0) want = lerp(want, foe.q.st.across, 0.55 + 0.35 * k); // tuck in
  else if (foe && !cut && gap > 1.5 && gap < 13 && foe.q.st.way === 0) want = lerp(want, foe.q.st.across, 0.7);
  if (!q.squid && world && world.squid && !cut) { const z = world.squid(st.s, st.across); if (z != null) want = lerp(want, z, 0.5 + 0.45 * k); }
  if (q.slingT > 0 && foe && gap > -3 && gap < 5) want = foe.q.st.across + (st.across > foe.q.st.across ? 2.6 : -2.6); // go round her
  const lim = R.read(R.w, s + L) * (0.8 - 0.1 * k);
  b.line = damp(b.line, clamp(want, -lim, lim), 1.8 + 2 * k, dt);
  R.at(s + L, b.line, 0, _p); _d.copy(_p).sub(P.pos);
  const yaw = Math.atan2(_d.x, _d.z) + Math.sin(b.t * 1.7 + b.ph[2]) * (1 - k) * 0.12, pitch = clamp(Math.atan2(_d.y, Math.hypot(_d.x, _d.z)), -0.7, 0.7);
  if (b.aim == null) { b.aim = yaw; b.pitch = pitch; }
  // (now and then the hand slips, or the eye was on something else)
  if (b.lost > 0) { b.lost -= dt; b.aim += b.lostBy * dt; } else if (b.rnd() < dt * 0.55 * (1 - k) * (1 - k)) { b.lost = 0.35 + b.rnd() * 0.65; b.lostBy = (b.rnd() < 0.5 ? -1 : 1) * (0.5 + b.rnd() * 1.1); }
  const slow = b.lost > 0 ? 0.6 : lerp(2.2, 9, k);
  b.aim += wrapAngle(yaw - b.aim) * (1 - Math.exp(-slow * dt)); b.pitch += (pitch - b.pitch) * (1 - Math.exp(-slow * dt));
  const rate = lerp(1.5, 3, k) * dt;
  P.aimYaw += clamp(wrapAngle(b.aim - P.aimYaw), -rate, rate); P.aimPitch += clamp(b.pitch - P.aimPitch, -rate, rate);
  // the keys
  b.act -= dt;
  if (foe && b.act <= 0) {
    if (canSling(q, foe) && gap > 1.5 && b.rnd() < dt * (1.2 + 4 * k)) { H.e = true; b.act = 0.6; }
    else if (mayInk(q) && inReach(-gap, st, foe.q.st) && b.rnd() < dt * (0.7 + 2.2 * k)) { H.e = true; b.act = 0.6; }
    else if (Math.abs(gap) < 2.2 && Math.abs(foe.q.st.across - st.across) < 4.2 && foe.q.st.way === st.way && P.dashCD <= 0 && b.rnd() < dt * (0.15 + 0.45 * k)) { H.dash = true; b.act = 0.5; }
  }
  if (q.out && P.dashCD <= 0 && b.rnd() < dt) H.dash = true;
  return H;
}
