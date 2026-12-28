// The nest itself: she digs with her hind flippers, one and then the other, she pushes and breathes and lays, one egg drawn for each egg counted,
// and she covers it. Beside the hole stands why there are so many (play/clutch.js), one reason after another while they fall, and under them the
// number as it grows. Space held does all of it; whoever presses in time with her is quicker. Run by chapters/nesting.js, which keeps the
// stages' names (dig, lay, cover) and what comes after. The hole is world/nestKit.js, the numbers are TUNE.laying
import * as THREE from 'three';
import { groundHeight, beachY } from '../world/terrain.js';
import { clamp, damp, lerp, rand, smoothstep } from '../core/util.js';
import { BASE } from '../play/clutch.js';
import { MOUTH } from '../world/nestKit.js';
import { SAND } from '../world/sand.js';
import { digPose, newDig, TOSS } from '../player/digPose.js';
import { TUNE } from '../tuning.js';

const T = TUNE.laying, D = newDig(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const sign = (n) => (n > 0 ? `+${n}` : `\u2212${-n}`);

// How the sand lies under her in this window: how high in her middle, and how steep along her and across her
function under(P) {
  const { x, z } = P.pos, B = (P.bed ||= { x: 1e9 }); if (Math.abs(B.x - x) + Math.abs(B.z - z) + Math.abs(B.yaw - P.yaw) < 1e-3) return B;
  const s = Math.sin(P.yaw), c = Math.cos(P.yaw), a = 0.42 * P.size, w = 0.32 * P.size, f = beachY(x + s * a, z + c * a), b = beachY(x - s * a, z - c * a), r = beachY(x + c * w, z - s * w), l = beachY(x - c * w, z + s * w);
  B.x = x; B.z = z; B.yaw = P.yaw; B.y = (2 * beachY(x, z) + f + b + r + l) / 6; B.along = (f - b) / (2 * a); B.across = (r - l) / (2 * w); return B;
}
// All of that on a turtle, w of it over whatever she was doing. She lies in the sand to the rim of her shell, tilted with it both ways, and her flippers lie
// on it. (Set down on it with the lowest point of her belly she hung over the slope above the tide line, and one saw through under her.)
// (The rocking of her crawl goes on while she digs, player.js: lying in the sand she keeps only a little of it, or one flipper was in the air and the other in the ground.)
// hollow: how deep the bed is that she has made for herself, where the sand really gives way (High)
const DEEP = 0.042, LIE = { bend: 0 };
// How much higher or lower than the beach the sand lies there, where it really gives way (High): the soft wall round her hollow, what she has thrown up at
// both sides of the hole, and the swelling when it is closed. The numbers are those of the stamps (world/sand.js, STAMP_FRAG) with their lumps at the
// upper end. k: how deep the hole is, c: how much of it is covered. (Laid on the plain beach her flippers were torn to pieces by all of it.)
export function risen(P, k, c, x, z) {
  const S = P.size, A = SAND.uTrackAmp.value, sn = Math.sin(P.yaw), cs = Math.cos(P.yaw), d = Math.hypot(x - P.pos.x - sn * 0.25, z - P.pos.z - cs * 0.25) / (S * 0.62), b = Math.min(1, k * 2);
  let l = 0.3 * smoothstep(0.55, 0.82, d) * smoothstep(1, 0.85, d) * b; const far = S * 0.5 * P.species.shape.shellL + MOUTH * T.under, X = x - P.pos.x + sn * far, Z = z - P.pos.z + cs * far, m = Math.hypot(X, Z) / MOUTH, on = (X * sn + Z * cs) / (m * MOUTH || 1);
  l = Math.max(l, k * smoothstep(0.92, 1.3, m) * Math.max(0, 1 - Math.max(0, m - 1.25) / 1.3) ** 1.5 * (0.6 + 0.4 * Math.sqrt(Math.max(0, 1 - on * on))) * (1 - 0.9 * smoothstep(-0.1, 0.7, on)) * 1.1 * (1 - smoothstep(0.3, 0.74, c)), 0.7 * smoothstep(0.66, 1, c) * Math.max(0, 1 - m * m / 5) ** 2);
  return l * A.y - 0.36 * b * smoothstep(1, 0.25, d) * A.x;
}
function wear(m, N, w, P, hollow = 0, k = 0, c = 0) {
  const b = m.body, B = N.body, g = m.rig, r = g.rf.s, G = under(P), S = P.size, sn = Math.sin(P.yaw), cs = Math.cos(P.yaw), low = g.shell.p[1] - 0.35 * g.shell.s[1], top = low + DEEP + hollow;
  // (the angle at which a flipper lies on the sand: its root at p, so long, swept back by y, s: 1 her right one, -1 her left)
  // (LIE: that angle, and on High how it bends over what lies under it, so that it goes over the wall of her hollow and its tip still comes down on the sand.
  // Her body rocks while she works, and the flippers stay where they lie)
  const to = (p, y, s, q, e) => { const X = s * (p[0] + q * Math.cos(y) + e * Math.sin(y)), Z = p[2] - q * Math.sin(y) + e * Math.cos(y), x = P.pos.x + S * (X * cs + Z * sn), z = P.pos.z + S * (Z * cs - X * sn); return (top + (beachY(x, z) + (hollow ? risen(P, k, c, x, z) + 0.01 : 0) - G.y) / S - X * (G.across + B.roll) - Z * (G.along - B.pitch) - B.y + 0.006 - p[1]) / q; };
  const lies = (p, L, y, s) => {
    let a = to(p, y, s, 0.75 * L, 0); LIE.bend = 0;
    if (hollow) { const [u, v, n] = [0.45, 0.65, 0.92].map((q) => Math.max(to(p, y, s, q * L, -0.14 * L), to(p, y, s, q * L, 0.14 * L))), f = clamp((n - u) / 0.47, -0.5, 0); a = Math.max(u - 0.45 * f, v - 0.65 * f, n - 0.92 * f); LIE.bend = f / 0.34; }
    return Math.asin(clamp(a, -0.6, 0.8));
  };
  for (const [mesh, mat, a, s] of [[m.rfR, m.mats.rfR, N.R, 1], [m.rfL, m.mats.rfL, N.L, -1]]) {
    const o = mesh.rotation, L = r * a.long, z = lerp(a.z + (0.028 + top) / L, a.on > 0 ? lies(g.rf.p, L, a.y, s) + a.z : 0, a.on);
    o.set(lerp(o.x, a.x, w), lerp(o.y, s * a.y, w), lerp(o.z, s * z, w)); mesh.scale.x = r * lerp(1, a.long, w); const u = mat.userData.uniforms.uBend; u.value = lerp(u.value, a.bend + (a.on > 0 ? LIE.bend * a.on : 0), w);
  }
  for (const [mesh, s] of [[m.ffR, 1], [m.ffL, -1]]) { const o = mesh.rotation, u = mesh.material.userData.uniforms.uBend; o.x = lerp(o.x, 0.1, w); o.z = lerp(o.z, s * lies(g.ff.p, g.ff.s, s * o.y, s), w); if (hollow) u.value = lerp(u.value, LIE.bend, w); }
  b.position.y = lerp(b.position.y, B.y + (G.y - P.pos.y) / S - low - DEEP - hollow, w); b.position.x = B.side * w; m.headPivot.rotation.x += N.head * w;
  b.rotation.set(lerp(b.rotation.x, B.pitch + P.pitch - Math.atan(G.along), w), lerp(b.rotation.y, B.yaw, w), lerp(b.rotation.z, B.roll + Math.atan(G.across) - 0.85 * (P.roll || 0), w));
}
const bed = (game, k) => (game.tier && game.tier.sandPatch ? 0.022 * smoothstep(0, 1, k) : 0);
// Four sweeps over the hole, one flipper and then the other: out to the side, down flat, and in with the sand before it. k: how much of it is done
function sweep(k, set) {
  let roll = 0, yaw = 0;
  for (const s of [1, -1]) {
    const w = Math.min(3.999, k * 4 + (s > 0 ? 0 : -0.45)), n = Math.floor(w), q = w - n; if (w < 0) { set(s, 0, 1.25, 0); PAT[1] = -1; continue; }
    const out = smoothstep(0, 0.28, q), inn = smoothstep(0.34, 0.74, q), back = smoothstep(0.84, 1, q);
    // (down into the hole as long as there is one, and once it is full flat over the sand: pressed on into it there was only a black splinter left of it to see)
    const flat = smoothstep(0.22, 0.5, k), in1 = inn * (1 - back);
    set(s, lerp(0.35, 0.06, flat) * in1, lerp(lerp(lerp(1.25, 0.5, out), 1.92, inn), 1.25, back), 0.17 * Math.sin(out * Math.PI) + lerp(-0.23, 0.1, flat) * in1 + 0.14 * Math.sin(back * Math.PI), lerp(-0.35, -0.06, flat) * in1 + 0.3 * out * (1 - inn), 1 + 0.22 * out * (1 - back));
    roll += s * 0.045 * (out - inn); yaw += s * 0.06 * inn * (1 - back); PAT[s > 0 ? 0 : 1] = q > 0.46 ? n : n - 1;
  }
  SWAY.roll = roll; SWAY.yaw = yaw;
}
const SWAY = { roll: 0, yaw: 0 }, PAT = [-1, -1];
// a flipper full of sand, thrown out from there. d: which way (one long), f: which way she faces
const throwSand = (G, at, d, f, k) => { const X = G.particles.sand; for (let i = 0; i < 26 * k; i++) X.spawn(at.x + rand(-0.12, 0.12), at.y + rand(-0.05, 0.1), at.z + rand(-0.12, 0.12), d.x * rand(0.8, 3.4) - f.x * rand(-0.2, 1.2), rand(1.1, 3), d.z * rand(0.8, 3.4) - f.z * rand(-0.2, 1.2), rand(0.5, 1), rand(0.05, 0.12)); };
// The hollow she lies in, a little deeper with each of her first five scoops. (In both windows: it is in the sand she lies on)
const hollow = (G, P, n) => { if (G.tracks && G.tracks.pit && n < 5) G.tracks.pit(P.pos.x + Math.sin(P.yaw) * 0.25, P.pos.z + Math.cos(P.yaw) * 0.25, P.size * 0.62, 0.16 + 0.05 * n, 0.3); };
// what flies while the other one digs: her sand, when her flipper throws it (q and Q as below, x and z the middle of her hole)
export function sandToo(G, q, Q, x, z) {
  const n = Math.floor(q.go / T.scoop); if (q.st || q.go / T.scoop - n < TOSS - 0.02 || q.thrown === n) return;
  for (let i = q.thrown === undefined ? 0 : q.thrown + 1; i <= Math.min(n, 4); i++) hollow(G, Q, i); q.thrown = n; const s = n & 1 ? 1 : -1, sn = Math.sin(Q.yaw), cs = Math.cos(Q.yaw);
  _v.set(x + s * cs * MOUTH * 0.8 + sn * MOUTH * 0.55, 0, z - s * sn * MOUTH * 0.8 + cs * MOUTH * 0.55); _v.y = beachY(x, z) + 0.2; throwSand(G, _v, { x: s * cs, z: -s * sn }, { x: sn, z: cs }, 1);
}
// The other one at her nest, as this window sees her. q: what is known of it (chapters/nesting.js, theirNest): st 0 she digs, 1 she lays, 2 she covers it and
// 3 it is closed, k, n and c how far she is with each, and `go`, the seconds she has been at it. w: how much of it she wears
const Q0 = { R: {}, L: {}, body: {}, head: 0 }, put0 = (s, x, y, z, bend = 0, long = 1, on = 1) => { const a = s > 0 ? Q0.R : Q0.L; a.x = x; a.y = y; a.z = z; a.bend = bend; a.long = long; a.on = on; };
export function digsToo(m, q, w, Q, game) {
  if (!m.rig) return; const t = q.go || 0, u = t / T.scoop, n = Math.floor(u), s = n & 1 ? 1 : -1, B = Q0.body; Q0.head = 0;
  if (!q.st) { digPose(u - n, q.k, D); put0(s, D.x, D.y, D.z, D.bend, D.long, D.on); put0(-s, D.rest.x, D.rest.y, D.rest.z); Object.assign(B, D.body); B.side *= s; B.yaw *= s; B.roll *= s; }
  else if (q.st === 2) { sweep(q.c, put0); Object.assign(B, { y: 0, side: 0, pitch: -0.02, yaw: SWAY.yaw, roll: SWAY.roll }); }
  else { const c = q.st === 1 ? Math.max(0, Math.sin((game.time / (T.push + T.rest)) * Math.PI * 2)) : 0; for (const h of [1, -1]) put0(h, -0.14 * c, 1.32 - 0.2 * c, 0.18 * c, 0.4 * c); Object.assign(B, { y: -0.006 * c, side: 0, pitch: -0.05 * c, yaw: 0, roll: 0 }); }
  // (she has heard her friend call: her head comes up)
  if (q.heard) Q0.head = -0.3 * Math.sin(Math.PI * clamp((game.time - q.heard) / 2.2, 0, 1));
  wear(m, Q0, w, Q, bed(game, q.st ? 1 : q.k * 2), q.st ? 1 : q.k, q.st === 3 ? 1 : q.st === 2 ? q.c : 0);
}

export class Laying {
  constructor(chapter) { this.C = chapter; this.game = chapter.game; this.kit = this.game.parts.patrol.kit; this.on = false; }

  // f: which way she faces (0 to the dunes), side: the side the lens stands on (1 or -1)
  begin(f, side) {
    const G = this.game, P = G.player, S = P.size; this.on = true; document.body.classList.add('laying');
    this.f = f.clone(); this.side = new THREE.Vector3(f.z, 0, -f.x).multiplyScalar(side); this.s = side;
    this.end0 = S * 0.5 * P.species.shape.shellL; this.hole = P.pos.clone().addScaledVector(f, -this.end0 - MOUTH * T.under); this.hole.y = groundHeight(this.hole.x, this.hole.z);
    this.kit.place({ pos: this.hole, yaw: Math.atan2(f.x, f.z) }); G.eggs.clear();
    this.C.say('hole', { x: +this.hole.x.toFixed(2), z: +this.hole.z.toFixed(2) });
    this.slow = this.C.site && this.C.site.id === 'oats' ? T.roots : 1;
    this.t = 0; this.scoop = 0; this.scooped = -1; this.beat = 0; this.push = 0; this.breath = 0; this.told = 0; this.near = 0; this.wasHeld = false; this.dropT = 0; this.shotT = 0; this.shot = 'hole'; this.shotWas = ''; this.pat = [-1, -1]; this.lie = 0; this.set = { R: { x: 0, y: 1.25, z: 0, bend: 0, long: 1, on: 1 }, L: { x: 0, y: 1.25, z: 0, bend: 0, long: 1, on: 1 }, body: { y: 0, side: 0, pitch: 0, yaw: 0, roll: 0 }, head: 0 }; this.now = JSON.parse(JSON.stringify(this.set));
    G.rig.override = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 48, follow: 1.6, lambda: 1.3 }; this.frame(0, true);
  }
  end() { const m = this.game.player.model, r = m.rig && m.rig.rf.s; if (r) { m.rfR.scale.x = m.rfL.scale.x = r; m.body.position.x = 0; } if (!this.on) return; this.on = false; document.body.classList.remove('laying'); for (const h of [1, -1]) this.hind(h, 0, 1.25, 0); this.sway(0, 0, 0, 0, 0); this.set.head = 0; if (this.el) { const e = this.el; this.el = null; e.classList.remove('on'); setTimeout(() => e.remove(), 900); } this.kit.tear.visible = false; }

  // ---- pictures: down into the hole from over her tail, and two more that come by themselves while she lays
  frame(dt, at) {
    const G = this.game, P = G.player, o = G.rig.override, S = P.size, H = this.hole, f = this.f, s = this.side; if (!o) return;
    const y = this.kit.pos.y || H.y, L = this.C.stage === 'lay', back = this.C.stage === 'cover' ? 0.35 : 0;
    if (this.shot === 'face') { o.pos.copy(P.pos).addScaledVector(f, S * 1.28).addScaledVector(s, S * 0.62); o.pos.y = groundHeight(o.pos.x, o.pos.z) + S * 0.24; o.look.copy(P.pos).addScaledVector(f, S * 0.52); o.look.y += S * 0.05; o.fov = 34; o.follow = 2.4; }
    else if (this.shot === 'watch') { const V = this.C.watcher; o.pos.copy(P.pos).addScaledVector(f, S * 0.95).addScaledVector(s, S * 1.0); o.pos.y = groundHeight(o.pos.x, o.pos.z) + S * 0.5; _v.copy(V).setY(V.y + 1.2); o.look.copy(o.pos).lerp(_v, 0.6); o.fov = 40; o.follow = 2.4; }
    else {
      // (as the heap rises the lens comes a little lower and nearer to it)
      const k = L ? this.C.eggCount / Math.max(1, this.C.count) : 0, far = lerp(1.62, 1.4, k) + back, up = lerp(2.15, 1.9, k) + back * 0.6;
      o.pos.copy(H).addScaledVector(f, -far).addScaledVector(s, 0.62); o.pos.y = y + up; o.look.copy(H).addScaledVector(f, 0.42); o.look.y = y - 0.02; o.fov = 50; o.follow = 1.8;
    }
    if (at) { /* (the rig glides there from wherever it is) */ }
    // (to her face and back it is a cut: on its way there the lens went so close over her back that a whole picture was nothing but shell)
    if (this.shotWas && this.shotWas !== this.shot) { G.rig.pos.copy(o.pos); G.rig.look.copy(o.look); G.rig.fov = o.fov; } this.shotWas = this.shot;
  }

  // ---- how she lies there, and what her hind flippers do. It is worked out with the hole (update), and put on her after the crawl has had its say
  // (creatures/patrol.js calls pose). Written before that, all of it was gone again by the time she was drawn, and she lay still while the hole grew.
  // side: 1 her right, -1 her left. a: the angles of flipperPose for the right one, and bend (the blade curls) and long (she stretches it)
  // on: how much of it lies on the sand (z is then how high over it)
  hind(side, x, y, z, bend = 0, long = 1, on = 1) { const a = side > 0 ? this.set.R : this.set.L; a.x = x; a.y = y; a.z = z; a.bend = bend; a.long = long; a.on = on; }
  sway(y, side, pitch, yaw, roll) { const b = this.set.body; b.y = y; b.side = side; b.pitch = pitch; b.yaw = yaw; b.roll = roll; }
  pose(dt) {
    // (and she stays lying there while she watches over the other one's nest)
    const P = this.game.player, m = P.model, stay = this.on || this.C.stage === 'closed'; if (!m.rig || !this.set || (!stay && this.lie < 0.002)) return;
    this.lie = damp(this.lie, stay ? 1 : 0, stay ? 3 : 4, dt); const w = this.lie, N = this.now, S = this.set, q = 1 - Math.exp(-15 * dt);
    for (const k of ['R', 'L', 'body']) for (const j in N[k]) N[k][j] += (S[k][j] - N[k][j]) * q; N.head += (S.head - (this.heard ? 0.3 * Math.sin(Math.PI * clamp((this.game.time - this.heard) / 2.2, 0, 1)) : 0) - N.head) * q; wear(m, N, w, P, bed(this.game, (this.scoop || 0) / 5), this.kit.dug, this.kit.cover);
  }

  update(dt, held, tap) {
    if (!this.on) return; const G = this.game, C = this.C, P = G.player, K = this.kit; this.t += dt;
    if (C.stage === 'dig') this.dig(dt, held, tap); else if (C.stage === 'lay') this.lay(dt, held, tap); else if (C.stage === 'cover') this.close(dt, held, tap);
    K.update(dt); this.frame(dt); this.list();
    G.ui.hold(C.prog);
  }

  // left, right, left: down into it, a cup of sand, and out to the side with it
  dig(dt, held, tap) {
    const G = this.game, C = this.C, P = G.player;
    if (tap && this.t - this.beat > 0.22) { this.near = Math.min(1, this.near + 0.5); this.beat = this.t; }
    this.near = Math.max(0, this.near - dt * 1.1); const go = held || this.near > 0 ? 1 + this.near : 0;
    C.prog = Math.min(1, C.prog + (dt * go) / (T.dig * this.slow));
    this.scoop += (dt * go) / T.scoop; const n = Math.floor(this.scoop), q = this.scoop - n, s = n & 1 ? 1 : -1;
    digPose(q, this.kit.dug, D); this.hind(s, D.x, D.y, D.z, D.bend, D.long, D.on); this.hind(-s, D.rest.x, D.rest.y, D.rest.z); const B = D.body; this.sway(B.y, B.side * s, B.pitch, B.yaw * s, B.roll * s); this.set.head = -0.05 * B.roll / 0.075;
    if (q > TOSS - 0.02 && this.scooped !== n) {
      // (off the end of the flipper that has just come up, to its own side)
      this.scooped = n; const k = C.prog, lip = _v.copy(this.hole).addScaledVector(this.side, s * this.s * MOUTH * 0.8).addScaledVector(this.f, MOUTH * 0.55); lip.y = this.kit.pos.y + 0.2;
      G.audio.dig(); throwSand(G, lip, _w.copy(this.side).multiplyScalar(s * this.s), this.f, 1);
      // her own hollow first: she lies in it, and the hole is behind it
      hollow(G, P, n);
      if (k > 0.55 && Math.random() < 0.5) G.audio.noiseHit && G.audio.ready && G.audio.noiseHit(G.audio.now + 0.18, 0.3, 'lowpass', 500, 160, 0.14, 0.8);
    }
    this.kit.setDig(damp(this.kit.dug, C.prog, 9, dt));
    if (C.prog >= 1) { this.kit.setDig(1); C.prog = 0; C.stage = 'lay'; this.breath = -0.9; this.push = 0; this.quota = 0; G.ui.setObjective('Lay the next generation'); P.model.setGlow(0.9); this.asks(); }
  }

  // She pushes, and she breathes. A dozen times or so; they fall one after another while Space is down
  lay(dt, held, tap) {
    const G = this.game, C = this.C, P = G.player, was = this.breath; const per = T.push + T.rest;
    this.breath += dt; const q = this.breath;
    if (was < 0 && q >= 0) this.quota = Math.ceil((C.count / T.pushes) * (held && !this.wasHeld ? T.timed : 1));
    // (pressed as she begins to push: a few more this time)
    if (tap && q > -0.25 && q < 0.35 && this.quota) { this.quota = Math.ceil((C.count / T.pushes) * T.timed); G.audio.note(Math.min(9, this.push % 5), 0.12); }
    this.wasHeld = held;
    const rest = q >= T.push, on = q >= 0 && !rest, k = on ? Math.sin((q / T.push) * Math.PI) : 0;
    if (on && held && this.quota > 0 && C.eggCount < C.count) {
      this.dropT -= dt; const gap = (T.push - 0.25) / Math.max(1, Math.ceil(C.count / T.pushes) * T.timed);
      while (this.dropT <= 0 && this.quota > 0 && C.eggCount < C.count) {
        this.dropT += gap; this.quota--; _v.copy(P.pos).addScaledVector(this.f, -this.end0 - 0.06); _v.y = this.kit.pos.y + 0.16; _v.x += rand(-0.025, 0.025); _v.z += rand(-0.025, 0.025);
        this.kit.layEgg(C.eggCount, _v); C.eggCount++; if (C.eggCount % 3 === 0) G.audio.egg();
      }
    } else this.dropT = 0;
    const late = rest && !(q >= per && (held || this.near > 0)); // (not in the frame in which the next push begins: that was one single picture of her face)
    if (q >= per) { if (held || this.near > 0) { this.breath = 0; this.push++; this.quota = Math.ceil(C.count / T.pushes); } else this.breath = T.push + 0.2; if (held) this.sigh(); }
    // her hind flippers curl up at the sides as she pushes, and sink again; her whole back rises and falls with it
    const c = (this.curl = damp(this.curl || 0, k, 6, dt)), calm = on ? 0 : Math.sin(clamp((q - T.push) / T.rest, 0, 1) * Math.PI), rock = c * Math.sin(this.push * 2.4 + clamp(q / T.push, 0, 1) * Math.PI * 2);
    for (const s of [1, -1]) this.hind(s, -0.14 * c, 1.32 - 0.2 * c, 0.18 * c + 0.03 * s * rock, 0.4 * c, 1.08);
    this.sway(0.008 * calm - 0.006 * c, 0, -0.05 * c + 0.012 * calm, 0.02 * rock, 0.03 * rock); this.set.head = 0.1 * calm - 0.12 * c;
    // two pictures by themselves: her face, and whoever watches from far behind her
    const look = late && this.push === T.face ? 'face' : this.push === T.face + 1 ? 'face' : (this.push === T.far || (late && this.push === T.far - 1)) && C.watcher ? 'watch' : 'hole';
    if (look !== this.shot) this.shot = look; this.shotT = look === 'hole' ? 0 : this.shotT + dt; this.weep(look === 'face' ? this.shotT : -1);
    C.prog = C.eggCount / C.count; this.asks();
    if (C.eggCount >= C.count && !this.kit.fall.length) { this.done = (this.done || 0) + dt; this.shot = 'hole'; if (this.done > 1.6) { this.done = 0; this.weep(-1); C.prog = 0; C.stage = 'cover'; C.laid(); G.ui.setObjective('Cover and hide the nest'); this.asks(); } }
  }
  sigh() { const A = this.game.audio; if (A.ready) { A.noiseHit(A.now + 0.1, 0.8, 'bandpass', 420, 240, 0.1, 0.8); A.noiseHit(A.now + 0.5, 0.7, 'lowpass', 300, 160, 0.08, 0.7); } }
  // (the salt of the sea leaves her at the eyes: it looks as if she wept)
  weep(t) {
    const P = this.game.player, m = this.kit.tear, e = P.model.eyeSpec; if (!(t > 0) || !e) { m.visible = false; return; }
    const s = this.s > 0 ? -1 : 1, k = clamp((t - 0.7) / 2.4, 0, 1), r = e[3]; m.visible = t > 0.5;
    if (m.parent !== P.model.head) P.model.head.add(m);
    m.position.set(s * (e[0] + r * 0.62), e[1] - r * 0.75 - k * k * 0.62, e[2] + r * 0.25 - k * 0.05); const q = 0.055 * smoothstep(0.4, 1.1, t) * (1 - smoothstep(0.92, 1, k)); m.scale.set(q * 0.9, q * (1.25 + k), q * 0.9);
  }

  // four sweeps, and it is gone
  close(dt, held, tap) {
    const G = this.game, C = this.C, P = G.player;
    if (tap && this.t - this.beat > 0.22) { this.near = Math.min(1, this.near + 0.5); this.beat = this.t; } this.near = Math.max(0, this.near - dt * 1.1);
    const go = held || this.near > 0 ? 1 + this.near : 0; C.prog = Math.min(1, C.prog + (dt * go) / T.cover);
    sweep(C.prog, (...a) => this.hind(...a));
    for (const s of [1, -1]) { const i = s > 0 ? 0 : 1, n = PAT[i]; if (go && n >= 0 && this.pat[i] !== n) { this.pat[i] = n; G.audio.dig(); _v.copy(this.hole).addScaledVector(this.side, s * this.s * 0.72); _v.y = this.kit.pos.y + 0.08; throwSand(G, _v, _w.copy(this.side).multiplyScalar(-s * this.s), this.f, 0.6); if (G.tracks && G.tracks.map && C.prog > 0.4) G.tracks.map.stamp(this.hole.x + this.side.x * s * this.s * MOUTH * 2.1, this.hole.z + this.side.z * s * this.s * MOUTH * 2.1, Math.atan2(this.f.x, this.f.z) - s * 1.1, 0.13, 0.34, 0.1, 0.3, 1); } }
    this.sway(0, 0, -0.02, SWAY.yaw, SWAY.roll); this.set.head = 0;
    this.kit.setCover(C.prog); if (C.prog > 0.72) G.eggs.clear(); this.asks();
    if (C.prog >= 1) this.finish();
  }
  // it is closed, and she is done with it. (Also when somebody else could not wait: chapters/nesting.js, ownNest)
  finish() { const G = this.game; this.kit.shutNow(); G.eggs.clear(); this.weep(-1); this.end(); this.C.shut(); G.ui.prompt(''); G.ui.hold(null); G.player.digging = false; }
  asks() { const s = this.C.stage, w = s === 'dig' ? 'Hold Space to dig' : s === 'lay' ? 'Hold Space to lay your eggs' : 'Hold Space to cover the nest'; if (w !== this.word) { this.word = w; this.game.ui.prompt(w); } }

  // ---- why there are so many: beside the hole, while they fall
  list() {
    const G = this.game, C = this.C; if (C.stage === 'dig') return;
    if (!this.el) {
      const e = (this.el = document.createElement('div')); e.className = 'nest-why'; const row = (say, n) => { const d = document.createElement('p'), a = document.createElement('span'), b = document.createElement('b'); a.textContent = say; b.textContent = n; d.append(a, b); return d; };
      this.rows = [row('To begin with', BASE), ...C.why.map((r) => row(r.say, sign(r.n)))]; e.append(...this.rows); this.sum = document.createElement('strong'); e.append(this.sum); document.body.append(e); this.told = 0; this.shown = -1;
    }
    const k = C.stage === 'lay' ? C.eggCount / C.count : 1, want = Math.min(this.rows.length, Math.floor(k * (this.rows.length + 0.6) + 0.35));
    while (this.told < want) { this.rows[this.told].classList.add('on'); if (this.told) G.audio.note(Math.min(9, this.told + 1), 0.1); this.told++; }
    if (this.shown !== C.eggCount) { this.shown = C.eggCount; this.sum.textContent = `${C.eggCount} ${C.eggCount === 1 ? 'egg' : 'eggs'}`; }
    this.el.classList.toggle('on', C.eggCount > 0 && this.shot === 'hole' && G.state === 'play' && (C.stage === 'lay' || (C.stage === 'cover' && C.prog <= 0.6)));
    // (to the right of the hole and of her shell, wherever the lens is. In a window with no room there it is smaller, and at the very edge)
    const w = innerWidth / innerHeight < 1.45 ? 0.8 : 1; if (w !== this.wide) { this.wide = w; this.el.style.fontSize = `${15 * w}px`; this.el.style.width = `${248 * w}px`; }
    _v.copy(this.kit.pos).project(G.camera); const at = ((_v.x + 1) / 2) * innerWidth, x = clamp(Math.max(at + innerHeight * 0.27, at + (innerWidth - at) * 0.4), 20, innerWidth - 248 * w - 20), y = clamp(((1 - _v.y) / 2) * innerHeight, 170, innerHeight - 190);
    this.el.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translateY(-50%)`;
  }
}
