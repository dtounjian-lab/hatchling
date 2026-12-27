// A gull or a crab and her: near misses, what they get up to, being held and getting loose, being carried off. These are methods of the beach
// chapter (Run.prototype has them, run.js), in a file of their own: `this` is the chapter, this.game the game.
import { rand, clamp, lerp, smoothstep, wrapAngle, TAU } from '../core/util.js';
import { U } from '../core/shared.js';
import { TUNE } from '../tuning.js';

// The one door for everything on the beach that can end a run. First what protects her is asked: she only just escaped, she wears a shell or
// has a lucky set (play/beachcomb.js). Then the caught screen (flow/caught.js). What comes back says how it went:
//   'safe'    nothing happens to her          'shield'  something took it for her: let go of her, do no harm
//   'caught'  she is gone: the caught screen has her now, touch her no more
//   'drop'    the caught screen will not have her (the first time is for free, or there is none): put her down as gently as it was found
export function guarded(G, how) {
  const P = G.player, B = G.parts && G.parts.comb;
  if (G.state !== 'play' || P.invuln > 0 || !P.alive || G.dying || (G.chapter && G.chapter.caughtLock)) return 'safe';
  return B && B.shield && B.shield(how) ? 'shield' : null;
}
// (before: called when nothing saves her, just before the caught screen is asked. It takes the lens over from where it finds it)
export function seize(G, { how, by, pos, carry, before }) {
  const g = guarded(G, how); if (g) return g; if (before) before();
  return G.caught && G.caught({ who: G.player, how, by, pos, carry: carry || undefined }) ? 'caught' : 'drop';
}

export const GRAB = {
  // one of the clutch is taken where she can see it
  lost(agent, by) {
    const G = this.game, P = G.player;
    if (agent.pos.distanceTo(P.pos) > 9 || (this.lostT || 0) > G.time) return;
    this.lostT = G.time + 9;
    G.ui.toast(by === 'gull' ? 'A gull took one of your sisters' : 'A crab took one of your brothers', 'meh');
  },

  // It came at her and got nothing. The closer it was, the better it feels.
  dodged(by, d = 9) {
    const G = this.game, P = G.player;
    G.stats.closeCalls = (G.stats.closeCalls || 0) + 1;
    if (d > TUNE.gull.close || (G.parts.traffic && G.parts.traffic.flat)) return; // (nor is it one while she lies in the print of a tire)
    this.dodges = (this.dodges || 0) + 1; P.sharp = this.dodges >= TUNE.mercy.row ? 1 : 0;
    G.stats.dodges = Math.max(G.stats.dodges || 0, this.dodges);
    P.stamina = 1; P.rushT = TUNE.dodge.rush;
    G.parts.traffic && G.parts.traffic.me && G.parts.traffic.me();
    G.audio.note(Math.min(4, this.dodges), 0.3); G.later(0.12, () => G.audio.note(Math.min(4, this.dodges + 1), 0.3));
    const say = by === 'gull' ? ['Missed! Nice dodge', 'It ate sand', 'Not today, bird'] : by === 'wheel' ? ['That was close!', 'It missed you by a hair', 'Mind the wheels'] : by === 'over' ? ['It went right over you', 'Right between the wheels', 'Nerves of steel'] : by === 'board' ? ['Whoosh! Right past you', 'They never saw you', 'Too slow, surfer'] : ['Too slow, crab', 'Over it goes', 'All claws, no catch'];
    G.ui.toast(say[(this.dodges - 1) % say.length] + (this.dodges > 1 ? ` · ${this.dodges} in a row` : ''), 'good');
  },

  // what the gulls and crabs get up to, heard and seen from where she is
  antics(kind, pos, h) {
    const G = this.game, P = G.player, d = pos.distanceTo(P.pos), v = clamp(1.15 - d / 22, 0, 1), sand = G.particles.sand;
    if (v <= 0) return;
    if (kind === 'dive') { if (h.target && h.target.isPlayer) G.audio.whistle(v, TUNE.gull.dive); }
    else if (kind === 'plant') {
      G.audio.flump(v);
      // a crown of sand, most of it thrown the way the gull was going
      for (let i = 0; i < 120; i++) { const a = Math.random() * TAU, s = rand(0.5, 2.2), up = rand(1.2, 4.6); sand.spawn(pos.x + Math.cos(a) * 0.12, pos.y - 0.12, pos.z + Math.sin(a) * 0.12, Math.cos(a) * s + Math.sin(h.yaw) * 1.1, up, Math.sin(a) * s + Math.cos(h.yaw) * 1.1, rand(0.5, 1.2), i % 5 ? rand(0.03, 0.08) : rand(0.12, 0.26), null); }
      if (d < 3) { G.rig.shake(0.12 * v); if (d < 1.6) G.ui.speck && G.ui.speck(); }
    } else if (kind === 'squawk') G.audio.squawk(v);
    else if (kind === 'skim') { G.audio.dig(); G.audio.gull(v * 0.6); for (let i = 0; i < 26; i++) sand.spawn(pos.x + Math.sin(h.yaw) * i * 0.06, pos.y - 0.2, pos.z + Math.cos(h.yaw) * i * 0.06, rand(-0.7, 0.7) + Math.sin(h.yaw) * 1.6, rand(0.7, 2.2), rand(-0.7, 0.7) + Math.cos(h.yaw) * 1.6, rand(0.4, 0.8), rand(0.04, 0.12), null); }
    else if (kind === 'tumble') { G.audio.topple(v); sand.burst(pos, 22, 1.5, 0.6, 0.08, null, 1.2); }
    else if (kind === 'huff') G.audio.crab();
  },

  // A gull or a crab has her. She has a moment to understand it, then the gull lifts off with her toward the sea, or the crab hauls her tail
  // first to its hole. A meter runs out by itself and every tap fills it: tapped fast enough she drops free, from however high. If not, she is
  // gone (seize)
  grabbed(by, t) {
    const G = this.game, P = G.player;
    if (this.grab) return;
    this.dodges = 0; P.sharp = 0;
    this.grab = { by, t: 0, m: TUNE.grab.start, fuel: 2, taps: 0, kick: 0, target: t, stage: 'pin', y: 0, dip: 0, vy: 0, z0: P.pos.z, side: Math.random() < 0.5 ? 1 : -1, h: G.beachLife.holding(P) };
    document.body.classList.toggle('held', true);
    P.grabbed = true; // (her partner sees this and can come to free her)
    P.control = false;
    P.landSpeed = 0;
    G.audio.thud(0.5); G.audio.flump(0.6);
    G.rig.shake(0.22);
    G.particles.sand.burst(P.pos, 40, 1.8, 0.7, 0.08, null, 1.5);
    G.ui.prompt(by === 'gull' ? 'A gull has you! Tap Space fast' : 'A crab has you! Tap Space');
    G.ui.hold(this.grab.m);
  },

  // how fast the meter runs out: less for a stubborn one, with a friend near, and for whoever has been taken before
  slipping(by) {
    const T = TUNE.grab, G = this.game, P = G.player, base = by === 'gull' ? T.gull : T.crab;
    const soft = (P.trait ? P.trait.grit - 1 : 0) * 0.25 + (G.coop.patience > 1 ? 0.03 : 0) + TUNE.mercy.hold * (P.mercy || 0);
    return Math.max(Math.min(base, T.soft) * (by === 'gull' ? 1 : 0.7), base - Math.max(0, soft));
  },

  updateGrab(dt) {
    const G = this.game, P = G.player, gr = this.grab, T = TUNE.grab;
    if (!gr) { P.aloft = 0; return; }
    gr.t += dt; gr.kick = Math.max(0, gr.kick - dt * 2.6); gr.fuel = Math.min(2, gr.fuel + T.most * dt);
    if (gr.stage === 'fall') return this.falling(dt);
    const gull = gr.by === 'gull', h = (gr.h ||= G.beachLife.holding(P));
    // she struggles a little by herself; a tap is a great heave of the whole body
    P.stroke += dt * (1.6 + 7 * gr.kick);
    P.amp = 0.35 + 0.65 * gr.kick;
    P.yaw += Math.sin(gr.t * 27) * 5 * gr.kick * dt;
    if (G.input.action) {
      gr.taps++; gr.kick = 1; gr.dip += T.jerk;
      if (gr.fuel >= 1) { gr.m += T.tap; gr.fuel--; } // (faster than so many a second is no better, and no worse)
      G.audio.wriggle(Math.min(1, gr.m));
      G.beachLife.jolt(P);
      G.rig.shake(0.1);
      if (gr.y < 0.6) G.particles.sand.burst(P.pos, 24, 1.9, 0.6, 0.08, null, 1.6);
    }
    if (G.coop.takeRescue()) { gr.m += gr.y > 0.5 ? T.aloft : T.friend; } // (the other one has her by the flipper. Off the ground that is one good pull of several)
    if (gr.t > T.pin) {
      if (!gr.asked) { gr.asked = true; if (guarded(G, gr.by) === 'shield') { gr.shield = true; return this.popFree(true); } } // (what it has got hold of is her shell, or she is lucky)
      gr.m = Math.max(0, gr.m - this.slipping(gr.by) * dt);
    }
    G.ui.hold(Math.min(1, gr.m));
    if (gr.m >= 1) return this.popFree(true);
    if (gr.t < T.pin) return;
    if (gull) {
      const k = (gr.t - T.pin) / T.lift;
      gr.stage = 'lift';
      gr.dip = Math.max(0, gr.dip - dt * 0.9);
      const want = Math.max(0.02, T.top * Math.pow(Math.min(1, k), 1.55) - gr.dip * Math.min(1, k * 4));
      gr.y += clamp(want - gr.y, -3.5 * dt, 4 * dt); P.aloft = gr.y;
      // Along the beach first, a little inland, and only then round to the sea, though not out over it: a ride with a gull is no short cut. While
      // a friend is right there it gets away from the spot only slowly, so that she can be reached
      const f = G.players.find((p) => p.remote), near = f && Math.hypot(f.pos.x - P.pos.x, f.pos.z - P.pos.z) < T.stay[0] && gr.t - T.pin < T.stay[1] ? 0.12 : 1; gr.free = (gr.free ?? near) + (near - (gr.free ?? near)) * Math.min(1, dt * 2);
      gr.to ||= P.pos.x > 6 ? -1 : P.pos.x < -6 ? 1 : gr.side; const round = smoothstep(T.turn[0], T.turn[1], k), v = T.sea * smoothstep(0, 0.35, k) * gr.free, wx = gr.to * (1 - round * 0.8), wz = 0.3 - 1.3 * round;
      P.landDrift.x += wx * v; P.landDrift.z += wz * v * (wz < 0 ? smoothstep(T.shore, T.shore + 3, P.pos.z) : 1);
      P.yaw += clamp(wrapAngle(Math.atan2(wx, wz) - P.yaw), -1.6 * dt, 1.6 * dt);
      if (gr.y < 1.2 && Math.random() < dt * 40) G.particles.sand.spawn(P.pos.x + rand(-0.2, 0.2), P.pos.y - 0.05, P.pos.z + rand(-0.2, 0.2), rand(-0.6, 0.6), rand(-0.4, 0.3), rand(-0.6, 0.6), 0.7, rand(0.02, 0.05), null);
      if ((gr.wing = (gr.wing || 0) - dt) < 0) { gr.wing = 0.3; G.audio.wing && G.audio.wing(0.5 + 0.5 * k); }
      if (k >= 1) this.taken();
    } else if (h) {
      gr.stage = 'drag';
      const dx = h.home.x - P.pos.x, dz = h.home.z - P.pos.z, d = Math.hypot(dx, dz);
      if (!gr.v) gr.v = d / clamp(d / T.drag, T.dragFor[0], T.dragFor[1]);
      // tail first, digging in with every flipper
      if (d > 0.05) { const v = gr.v * (1 - 0.8 * gr.kick); P.landDrift.x += dx / d * v; P.landDrift.z += dz / d * v; }
      if (d > 0.3) P.yaw += clamp(wrapAngle(Math.atan2(-dx, -dz) - P.yaw), -4 * dt, 4 * dt);
      gr.y = -0.24 * smoothstep(0.55, 0.05, d); P.aloft = gr.y;
      if (Math.random() < dt * 22) G.particles.sand.spawn(P.pos.x + rand(-0.15, 0.15), P.pos.y, P.pos.z + rand(-0.15, 0.15), rand(-0.5, 0.5) - dx * 0.2, rand(0.5, 1.3), rand(-0.5, 0.5) - dz * 0.2, 0.5, rand(0.02, 0.06), null);
      if ((gr.dig = (gr.dig || 0) - dt) < 0) { gr.dig = 0.38; G.audio.dig(); }
      if (d < 0.14 || gr.t > T.pin + T.dragFor[1] + 2) this.taken();
    } else if (gr.t > 7) this.popFree(false); // (nobody has her: the other window never named the crab)
  },

  // She did not get loose. Whatever protects her is asked first (seize), and what has her takes her along
  taken() {
    const G = this.game, P = G.player, gr = this.grab, L = G.beachLife, h = gr.h;
    P.mercy = Math.min(TUNE.mercy.steps, (P.mercy || 0) + 1);
    const got = seize(G, { how: gr.by, by: h, pos: P.pos.clone(), carry: h ? (dt, pos) => L.carryAt(h, pos, dt) : null });
    if (got !== 'caught') return this.popFree(got === 'shield' || got === 'safe');
    this.letDown();
    if (h) { L.leave(h); if (!L.lead) { const i = L.gulls.indexOf(h); G.parts.traffic.say('took', { by: gr.by, i: i >= 0 ? i : L.crabs.indexOf(h) }); } }
  },

  // out of everybody's grip: the flags, the words and the lens as they were
  letDown() {
    const G = this.game, P = G.player;
    if (this.airCam && G.rig.override === this.airCam) G.rig.override = null;
    this.grab = null;
    document.body.classList.toggle('held', false);
    P.grabbed = false; P.aloft = 0; P.roll = 0;
    G.ui.prompt(''); G.ui.hold(null);
  },

  popFree(own) {
    const G = this.game, P = G.player, gr = this.grab;
    G.beachLife.release(gr.target);
    G.ui.prompt(''); G.ui.hold(null); gr.stage = 'fall';
    if (own) { G.audio.pop(1); if (G.coop.on) G.coop.net.event('emote', { k: 'pop' }); G.stats.closeCalls = (G.stats.closeCalls || 0) + 1; } else G.stats.caught++;
    if (!gr.shield) G.ui.toast(own ? 'Pop! Free' : gr.by === 'gull' ? 'The gull dropped you' : 'The crab lost its grip', 'good');
    gr.own = own; gr.vy = own && gr.y > 0.5 ? 1.2 : 0; gr.high = gr.y;
    P.grabbed = false; P.invuln = Math.max(P.invuln, 1);
    if (gr.y > 0.5) { P.spinT = own ? 0.9 : 0; G.audio.squawk(0.8); G.particles.sand.burst(P.pos, 20, 1.2, 0.8, 0.05, null, 0.3); } else { gr.y = 0; P.aloft = 0; this.landed(); }
  },

  // down again, flippers spread, into the soft sand
  falling(dt) {
    const G = this.game, P = G.player, gr = this.grab, T = TUNE.grab;
    gr.vy = Math.max(-T.fallMost, gr.vy - T.fall * dt); gr.y += gr.vy * dt;
    P.stroke += dt * 3.4; P.amp = 1; P.invuln = Math.max(P.invuln, 0.5);
    P.landDrift.z -= 0.9 * smoothstep(T.shore, T.shore + 2, P.pos.z);
    if (gr.y > 0) { P.aloft = gr.y; return; }
    gr.y = 0; P.aloft = 0; this.landed();
  },

  landed() {
    const G = this.game, P = G.player, gr = this.grab, far = gr.z0 - P.pos.z, high = gr.high || 0;
    this.letDown();
    P.control = true; P.invuln = TUNE.grab.peace; P.stamina = 1;
    P.hopT = gr.own ? 0.55 : 0; P.rushT = gr.own ? TUNE.dodge.rush : 0;
    if (high > 0.5) {
      // (her own shape in the sand: shell, and four flippers flung wide)
      const M = G.trackMap, S = P.size, s = Math.sin(P.yaw), c = Math.cos(P.yaw), k = Math.min(1, high / 3);
      M.stamp(P.pos.x, P.pos.z, P.yaw, S * 0.52, S * 0.64, 0.35 + 0.4 * k, 0.9, 0);
      for (const [x, z, a] of [[-0.62, 0.22, -0.9], [0.62, 0.22, 0.9], [-0.42, -0.5, -2.3], [0.42, -0.5, 2.3]]) M.stamp(P.pos.x + (c * x + s * z) * S, P.pos.z + (c * z - s * x) * S, P.yaw + a, S * 0.14, S * 0.34, 0.3 + 0.2 * k, 0.6, 1);
      G.audio.flump(0.5 + 0.5 * k); G.rig.shake(0.16 + 0.14 * k); P.landSpeed = 0;
      if (gr.own && far > 6) G.ui.toast('Thanks for the lift', 'good');
    } else G.rig.shake(0.16);
    G.particles.sand.burst(P.pos, 60, 2.4, 0.9, 0.09, null, 2.2);
  },

  // After she has moved in this frame (creatures/beachTraffic.js asks): she hangs exactly so high, turned as the struggle turns her, the gull
  // exactly over her, and the lens where all of it can be seen
  heldPose(dt) {
    const gr = this.grab, G = this.game, P = G.player; if (!gr) return;
    if (gr.by === 'gull' && gr.y > 0.03) { P.pos.y = P.rideY() + P.size * 0.062 + gr.y; P.groundV = 0; P.vel.set(0, 0, 0); }
    P.roll = Math.sin(gr.t * 34) * 0.55 * gr.kick + Math.sin(gr.t * 6) * 0.06 + (gr.stage === 'fall' ? Math.sin(gr.t * 9) * 0.2 : 0);
    if (gr.y > 0.2) P.pitch = gr.stage === 'fall' ? -0.35 : 0.22 + Math.sin(gr.t * 31) * 0.3 * gr.kick;
    P.syncModel(0);
    if (gr.h && gr.stage === 'lift') G.beachLife.stick(gr.h);
    // (through her own eyes there would be nothing but sand, and no gull: the lens is outside at once, a cut and no flight)
    const gull = gr.by === 'gull', C = (this.airCam ||= { air: true, pos: P.pos.clone(), look: P.pos.clone(), fov: 58, lambda: 3.2, follow: 9 }), eyes = G.rig.view === 'first' && !gr.cut;
    if (gull ? gr.y < 0.12 && !eyes && !gr.cut : !gr.h || gr.stage === 'fall') return;
    if (gull) {
      // (from the land side, a little to one side of her, never behind the gull. She, the gull over her, the sea and the shrinking beach. By night
      // she is a dark thing in front of a dark sky: then it is nearer and above her, on the side away from the moon, so that the light on the
      // sand and the foam is behind her and runs along her edge)
      const k = Math.min(1, gr.y / TUNE.grab.top), dark = clamp(1 - U.uDay.value * 1.6, 0, 1), L = U.uSunDir.value, D = (2.3 + 1.15 * Math.pow(k, 0.6)) * (1 - 0.4 * dark);
      if (gr.moon === undefined) gr.moon = clamp(Math.atan2(-L.x, -L.z), -1.25, 1.25); const a = lerp(gr.side * (0.95 - 0.25 * k), gr.moon, dark);
      const day = Math.max(P.pos.y + 0.25 - 0.9 * k, P.pos.y - gr.y + 0.5), night = P.pos.y + 0.5 + 0.55 * k;
      C.pos.set(P.pos.x + Math.sin(a) * D, lerp(day, night, dark), P.pos.z + Math.cos(a) * D); C.look.set(P.pos.x, P.pos.y + lerp(0.26, 0.16, dark), P.pos.z); C.lambda = 3.2;
    } else {
      // (across the way it hauls her: she, the crab and the dark hole it wants her in, all three to be seen)
      const H = gr.h.home, dx = H.x - P.pos.x, dz = H.z - P.pos.z, d = Math.hypot(dx, dz) || 1;
      if (!gr.ax) { gr.ax = dx / d; gr.az = dz / d; const L = G.camera.position; gr.side = (L.x - P.pos.x) * -gr.az + (L.z - P.pos.z) * gr.ax >= 0 ? 1 : -1; }
      const w = Math.min(d * 0.45, 0.9), D = 1.15 + Math.min(d, 2.6) * 0.42;
      C.look.set(P.pos.x + dx / d * w, P.pos.y + 0.08, P.pos.z + dz / d * w);
      C.pos.set(C.look.x + (-gr.az * gr.side * 0.86 - gr.ax * 0.5) * D, P.pos.y + 0.34 + 0.12 * D, C.look.z + (gr.ax * gr.side * 0.86 - gr.az * 0.5) * D); C.lambda = 4.5;
    }
    const R = G.rig; R.override = C; if (eyes) { gr.cut = true; R.blend = 1; R.pos.copy(C.pos); R.look.copy(C.look); R.fov = C.fov; }
  },

  // a huge foot lands right beside her: a scare and a tumble, not the end
  closeCall(from) {
    const G = this.game, P = G.player;
    if (P.invuln > 0 || this.grab) return;
    const away = P.pos.clone().sub(from || P.pos); away.y = 0;
    if (away.lengthSq() < 1e-4) away.set(1, 0, 0);
    away.normalize();
    P.pos.addScaledVector(away, 0.6);
    P.invuln = 1.5;
    P.landSpeed = 0;
    G.rig.shake(0.4);
    G.ui.hurtFlash(0.35);
    G.ui.toast('Whoa! Nearly squashed', 'meh');
  },
};
