// The beach and the first water, for the two parts of the first chapter that play there (run.js and surf.js): who is after her, her
// brothers and sisters going into the sea and out through the waves, and the last of the night running by while she does the same.
// These are methods of both: `this` is the chapter. What it is like to be caught is in play/grab.js.
import * as THREE from 'three';
import { groundHeight } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { updateRunner } from './base.js';
import { rand, clamp, lerp, smoothstep, damp, dampAngle, wrapAngle } from '../core/util.js';
import * as Grab from '../play/grab.js';
import { TUNE } from '../tuning.js';

// ---- her brothers and sisters, going before her on the first swim. Each has a place of her own a few lengths ahead and to one
// side, so there is always somebody to swim after; when she falls back or rests they turn small circles until she comes, and
// where the reef begins they are off into it. Told by a sibling's own place and by where the turtles are, both of which the
// two windows of a room share: both see the same ones go the same way (net/world.js eases out what is left).
const WAKE = new THREE.Color(0.22, 1.2, 1.6);
//                    ahead, to the side, higher or lower
export const PLACE = [[4.4, -1.5, 0.12], [5.6, 1.3, 0.26], [7.0, -0.5, 0.42], [7.8, 2.7, 0.05], [9.2, -2.9, 0.2], [10.6, 0.9, 0.34]];
export function swimAhead(a, dt, G, L) {
  const sd = a.data.seed ?? 0, k = (a.data.place ?? 0) % PLACE.length, e = (sd * 3.77) % 1, Q = PLACE[k], t = G.time;
  a.t += dt; a.mode = 'swim';
  const off = smoothstep(-70, -84, L.z), far = Q[0] * (1 - 0.28 * L.rest) + L.sp * 0.75 + off * (22 + 3 * k);
  // (nearer to the reef they draw together over the channel of sand that leads into it)
  const mid = lerp(L.x, 1 + 1.4 * Math.sin(L.z * 0.09), 0.2 + 0.6 * smoothstep(-20, -70, L.z)), own = 0.35 + 0.95 * L.rest, w = 0.55 + 0.07 * k;
  // (while she is still on the sand they wait among the first waves, where she can see them)
  const x = mid + Q[1] * (1 + 0.25 * Math.sin(t * 0.23 + k)) + (e - 0.5) * 0.9 + own * Math.sin(t * w + k * 2.1), z = Math.min(L.z, -8) - far + own * Math.cos(t * w + k * 2.1);
  const dx = x - a.pos.x, dz = z - a.pos.z, d = Math.hypot(dx, dz);
  const was = a.yaw; a.yaw = dampAngle(a.yaw, Math.atan2(dx, dz), 1.2 + Math.min(2.2, d), dt);
  const rate = dt > 0 ? wrapAngle(a.yaw - was) / dt : 0, want = clamp(0.45 + d * 1.15, 0.45, Math.max(3.6, L.sp + 1.7) + off * 2.5) * (0.4 + 0.6 * Math.max(0, Math.cos(wrapAngle(Math.atan2(dx, dz) - a.yaw))));
  const sp = (a.data.v = damp(a.data.v ?? 1.6, want, 2.6, dt));
  a.pos.x += Math.sin(a.yaw) * sp * dt; a.pos.z += Math.cos(a.yaw) * sp * dt;
  a.vel.set(Math.sin(a.yaw) * sp, 0, Math.cos(a.yaw) * sp);
  const sy = surfaceHeight(a.pos.x, a.pos.z, t), g = groundHeight(a.pos.x, a.pos.z), y0 = a.pos.y;
  // (as long as she rides on top of the waves so do they, heads in the air; under water they go where she goes)
  const low = smoothstep(0.35, 0.9, sy - L.y - 0.1) * smoothstep(-8, -16, a.pos.z), top = sy - a.size * 0.15;
  const y = Math.min(top, Math.max(g + a.size * 0.5, lerp(top - 0.05 * k * smoothstep(-12, -20, a.pos.z), Math.min(L.y + Q[2] + 0.14 * Math.sin(t * 0.7 + k * 1.7), sy - 0.3), low)));
  a.pos.y = Math.min(damp(a.pos.y, y, low > 0.5 ? 1.6 : 5, dt), Math.max(top, g + a.size * 0.2));
  a.pitch = damp(a.pitch, clamp((a.pos.y - y0) / Math.max(dt, 0.004) / Math.max(sp, 0.8), -0.45, 0.45), 4, dt);
  a.roll = damp(a.roll, clamp(-rate * 0.32, -0.5, 0.5), 4, dt); a.turn = clamp(rate * 0.4, -1, 1);
  a.phase += dt * (0.75 + 0.3 * sp); a.amp = 0.8 + 0.2 * Math.min(1, sp / 2.5); a.glide = 0;
  // (in the dark the water lights up where a flipper stirs it: a few sparks behind each, to follow by)
  if (G.day < 0.3 && sp > 0.7 && Math.random() < dt * 9) G.particles.glow.spawn(a.pos.x + rand(-0.12, 0.12), a.pos.y - 0.03, a.pos.z + rand(-0.12, 0.12), rand(-0.12, 0.12), rand(-0.1, 0.1), rand(-0.12, 0.12), rand(1.4, 2.6), rand(0.035, 0.07), WAKE);
  // (gone for good only where they are decided: the other window is told. It used to judge by itself, in the first moment, from where the
  // slower of the two still was up on the beach, and she had none of them to follow)
  if (!a.puppet && (a.pos.z < -118 || a.pos.distanceToSquared(L.p) > 90 * 90)) a.active = false;
}

export const SWIM_KEYS = '<b>Mouse</b> steer<br><b>W</b> or <b>Up</b> swim<br><b>C</b> dive under waves<br><b>Space</b> rise<br><b>Shift</b> dash';
export const OUT = 'Swim out past the breaking waves';
// (the hunters may know by themselves what it is to meet a shark, and ask after her shell once they have hold of it: then they are left to it)
const WISE = 'seize' in Grab;
const EV = { onCatch() {}, onTelegraph() {}, onMiss() {}, onScene() {}, onGullCry() {}, onCrab() {} };

export const STRAND = {
  // every hatchling on the sand: the players (local first) and the clutch
  buildTargets() {
    const G = this.game, comb = G.parts.comb;
    const T = [];
    for (const P of G.players) {
      const local = P === G.player;
      // (nobody hunts a shark: play/beachcomb.js)
      T.push({ pos: P.pos, vel: P.vel, isPlayer: true, player: P, alive: () => this.ready && !this.peace && P.mode === 'land' && (WISE || !comb.sharkOf(P)) && !(local && (this.caughtLock || this.grab || this.away > TUNE.grab.away)), invuln: () => P.invuln > 0 });
    }
    for (const a of G.crowd.agents) {
      if (a.active && (a.state === 'run')) T.push({ pos: a.pos, vel: a.vel, agent: a, alive: () => a.active && a.state === 'run' && !a.data.to && !G.caught.me.spares(a) });
    }
    return T;
  },

  // As soon as the last of the clutch is off the sand nobody is after her in earnest any more, and that is how it stays. The same rule in both
  // parts, looked at again and again: it used to be settled in the moment she swam out, by who happened to be running still
  calmer() {
    if (this.peace || this.grab || this.game.crowd.agents.some((a) => a.active && (a.state === 'run' || a.state === 'emerge'))) return false;
    return (this.peace = true);
  },
  // What she is about in this part, in words. While she looks for shells the beach has words of its own up there (play/beachcomb.js)
  aim(text) { this.aimText = text; if (!this.game.parts.comb.on) this.game.ui.setObjective(text); },

  // Something has hold of her. If what she wears or carries saves her, she is free at once and it goes off with that instead
  grabbed(by, t) {
    if (!WISE && !this.grab && this.game.parts.comb.shield(by)) { this.game.beachLife.release(t); return; }
    Grab.GRAB.grabbed.call(this, by, t);
  },

  // gulls and crabs
  hunters(dt) {
    const G = this.game, P = G.player;
    if (!G.beachLife.group.visible) return;
    G.beachLife.update(dt, G.time, this.buildTargets(), {
      ...EV,
      onCatch: (t, by) => {
        if (t.isPlayer) { if (t.player === P) this.grabbed(by, t); }
        else if (t.agent) { t.agent.state = 'taken'; G.stats.siblingsLost++; this.lost(t.agent, by); }
      },
      onTelegraph: (t, by) => {
        if (!t.isPlayer || t.player !== P) return;
        const first = !this.warned; this.warned = true;
        G.ui.toast(by === 'gull' ? 'Gull! Get off its shadow' : first ? 'A ghost crab! Go around it' : 'Crab!', 'bad');
      },
      onMiss: (t, by, d) => { if (t.isPlayer && t.player === P) this.dodged(by, d); },
      onScene: (kind, pos, h) => this.antics(kind, pos, h),
      onGullCry: (p) => G.audio.gull(clamp(1.2 - p.distanceTo(P.pos) / 40, 0.2, 1)),
      onCrab: () => G.audio.crab(),
    });
    // (while something is after her, and a moment longer to see how it ended, the lens gives her room)
    if (G.beachLife.after(P) || this.grab) this.waryT = 1.7; else this.waryT = Math.max(0, (this.waryT || 0) - dt);
    G.rig.wary = this.grab && this.grab.by === 'gull' ? 2.6 : this.waryT > 0 ? 1 : 0; // (a gull with its wings out needs a lot of room)
  },

  // who her brothers and sisters go before: the turtle that is furthest out, and how fast she is on her way
  ahead(dt) {
    const L = (this.lead ||= { x: this.game.player.pos.x, y: 0, z: 0, sp: 0, rest: 1, p: this.game.player.pos }); let w = null;
    for (const q of this.game.players) if (q.visible && q.pos.z > -125 && (!w || q.pos.z < w.pos.z)) w = q;
    if (!w) w = this.game.player;
    const v = L.p === w.pos && dt > 0 && w.pos.z < 2 ? clamp((L.z - w.pos.z) / dt, 0, 6) : w.pos.z < 2 ? L.sp : 0;
    L.sp = damp(L.sp, v, 1.5, dt); L.rest = damp(L.rest, L.sp < 0.7 ? 1 : 0, 0.8, dt);
    L.p = w.pos; L.x = w.pos.x; L.y = w.pos.z < -2 ? w.pos.y : 0; L.z = w.pos.z;
    return L;
  },

  // The clutch: over the sand, into the water, and out through the waves. The first six of them that swim stay about and wait for her,
  // the others are on their way. (Who has which place is decided once, in the window that decides the world, and told: net/world.js)
  clutchGoes(dt) {
    const G = this.game, L = this.ahead(dt), mine = G.world.leads;
    // (whoever is a shark for the moment has them all close behind her: nothing dares come near)
    const big = mine ? G.players.filter((P) => P.mode === 'land' && G.parts.comb.sharkOf(P)) : []; let row = 0;
    for (const a of G.crowd.agents) {
      if (!a.active) continue;
      a.data.to = null;
      if (big.length && a.state === 'run' && !a.puppet) for (const P of big) if (row < 14 && a.pos.distanceToSquared(P.pos) < 64) {
        const k = 1.3 + 0.42 * (row >> 1), c = (row & 1 ? 1 : -1) * (0.24 + 0.1 * ((row >> 1) % 3)), s = Math.sin(P.yaw), q = Math.cos(P.yaw); row++;
        a.data.to = (a.data.spot ||= { x: 0, z: 0 }); a.data.to.x = P.pos.x - s * k * 0.5 + q * c; a.data.to.z = P.pos.z - q * k * 0.5 - s * c; break;
      }
      if (a.state === 'swim' && a.data.place >= 0) swimAhead(a, dt, G, L); else updateRunner(a, dt, G.time, G.obstacles);
      if (a.state === 'swim' && a.data.place === undefined && mine) a.data.place = this.freePlace(a);
    }
  },
  freePlace(b) {
    const taken = new Set(); for (const a of this.game.crowd.agents) if (a !== b && a.active && a.data.place >= 0) taken.add(a.data.place);
    for (let k = 0; k < PLACE.length; k++) if (!taken.has(k)) return k;
    return -1;
  },

  // The moment the sea has her, and the moment the sand has her again (told by player/shore.js). In the shallows that can be every wave:
  // it splashes now and then, and what is on the screen follows only when she stays
  wetOrDry(dt) {
    const G = this.game, P = G.player, wet = P.mode === 'swim' || P.mode === 'air';
    if (wet && !this.wasWet) {
      if (G.time - (this.splashedAt ?? -9) > 7 && P.shore && P.shore.on) { this.splashedAt = G.time; G.audio.splash(0.35); this.spray(P); G.particles.bubbles.burst(P.pos, 10, 0.7, 1, 0.03); }
      this.startDawn();
      if (!this.floated) { this.floated = true; this.outward(); }
    }
    this.wasWet = wet;
    this.dryT = wet ? 0 : (this.dryT || 0) + dt;
    const m = wet ? true : this.dryT > 0.5 ? 'stamina' : G.hudFlags.meters;
    if (G.hudFlags.meters !== m) G.hud({ meters: m });
  },
  // (drops of her own size, thrown up on both sides of her)
  spray(P) {
    const G = this.game, y = surfaceHeight(P.pos.x, P.pos.z, G.time);
    for (let i = 0; i < 26; i++) { const a = rand(0, 6.283), r = P.size * rand(0.35, 0.8), s = Math.sin(a), c = Math.cos(a); G.particles.splash.spawn(P.pos.x + s * r, y + 0.02, P.pos.z + c * r, s * rand(0.3, 1.1), rand(0.7, 1.7), c * rand(0.3, 1.1), rand(0.35, 0.6), rand(0.012, 0.032)); }
  },
  // she floats for the first time: what there is to do now, and with which keys
  outward() {
    const G = this.game;
    this.aim(OUT);
    G.ui.tips(SWIM_KEYS); G.later(14, () => G.ui.tips(''));
  },

  // She is in the water, and the sky is up to half an hour behind the first light she is to swim out under. It is not cut: from the moment
  // she floats the night goes by over her, a minute in a second, and the dawn comes up while she fights through the breakers
  startDawn() {
    const G = this.game, S = G.skyClock, goal = G.begins.T.surf;
    if (G.dawn || !G.world.leads || S.hold || !G.begins.on || !(goal > S.ms + 60e3)) return;
    const T = TUNE.shore.dawn, len = goal - S.ms;
    G.dawn = { t: 0, from: S.ms, len, secs: clamp(len / 60e3 * T.minute, T.least, T.most), rate: S.target ? S.target.rate : 1, end: S.target ? S.target.ms : goal };
  },
  dawn(dt) {
    const G = this.game, S = G.skyClock, D = G.dawn;
    // (the other window sees it by its leader's clock, and keeps the picture of the sky in the water as fresh)
    if (!D) { const c = !G.world.leads && G.world.clock; if (c && c.rate > 12 && G.skyfx.cutCube && (this.cubeN = (this.cubeN || 0) + 1) % 6 === 0) G.skyfx.cutCube(); return; }
    if (!G.world.leads || !G.begins.on || S.hold) { G.dawn = null; return; }
    D.t += dt; const k = clamp(D.t / D.secs, 0, 1), e = k < 0.12 ? (k * k) / 0.24 : k > 0.88 ? 0.88 - (1 - k) ** 2 / 0.24 : k - 0.06; // (a gentle start and a gentle end)
    S.target = null; S.ms = Math.max(S.ms, D.from + D.len * clamp(e / 0.88, 0, 1));
    if ((this.cubeN = (this.cubeN || 0) + 1) % 6 === 0 && G.skyfx.cutCube) G.skyfx.cutCube();
    if (k >= 1) { G.dawn = null; G.runTime(D.end, D.rate); }
  },
};
