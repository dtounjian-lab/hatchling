// A gull or a crab and her: near misses, what they get up to, being held and getting loose, being carried off. These are methods of the beach
// chapter (Run.prototype has them, run.js), in a file of their own: `this` is the chapter, this.game the game.
import { rand, clamp, smoothstep, TAU } from '../core/util.js';
import { TUNE } from '../tuning.js';

export const GRAB = {
  // a gull or crab has her: tap to wriggle free before she is carried off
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
    if (d > TUNE.gull.close) return;
    this.dodges = (this.dodges || 0) + 1;
    G.stats.dodges = Math.max(G.stats.dodges || 0, this.dodges);
    P.stamina = 1; P.rushT = TUNE.dodge.rush;
    G.audio.note(Math.min(4, this.dodges), 0.3); G.later(0.12, () => G.audio.note(Math.min(4, this.dodges + 1), 0.3));
    const say = by === 'gull' ? ['Missed! Nice dodge', 'It ate sand', 'Not today, bird'] : ['Too slow, crab', 'Over it goes', 'All claws, no catch'];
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

  // a gull or a crab has her: a few taps and she pops free. If she does nothing it loses its grip by itself and she is
  // dropped a little farther on. Either way she goes on from where she is, and everything leaves her alone for a while
  grabbed(by, t) {
    const G = this.game, P = G.player;
    if (this.grab) return;
    this.dodges = 0;
    this.grab = { by, t: 0, taps: 0, kick: 0, target: t };
    document.body.classList.toggle('held', true);
    P.grabbed = true; // (her partner sees this and can come to free her)
    P.control = false;
    P.landSpeed = 0;
    G.audio.thud(0.5);
    G.rig.shake(0.18);
    G.ui.prompt(by === 'gull' ? 'A gull has you! Tap Space' : 'A crab has you! Tap Space');
    G.ui.hold(0);
  },

  updateGrab(dt) {
    const G = this.game, P = G.player, gr = this.grab;
    if (!gr) { P.aloft = 0; return; }
    gr.t += dt; gr.kick = Math.max(0, gr.kick - dt * 2.6);
    const need = Math.max(2, Math.round(TUNE.grab.taps / (P.trait ? P.trait.grit : 1))), long = TUNE.grab.hold * Math.min(1.6, G.coop.patience);
    // she struggles a little by herself; a tap is a great heave of the whole body
    P.stroke += dt * (1.6 + 7 * gr.kick);
    P.amp = 0.35 + 0.65 * gr.kick;
    P.roll = Math.sin(gr.t * 34) * 0.75 * gr.kick + Math.sin(gr.t * 6) * 0.06;
    P.yaw += Math.sin(gr.t * 27) * 5 * gr.kick * dt;
    if (G.input.action) {
      gr.taps++; gr.kick = 1;
      G.audio.wriggle(gr.taps / need);
      G.beachLife.jolt(P);
      G.rig.shake(0.1);
      G.particles.sand.burst(P.pos, 24, 1.9, 0.6, 0.08, null, 1.6);
    }
    if (G.coop.takeRescue()) gr.taps = need;
    G.ui.hold(Math.min(1, gr.taps / need));
    // (the longer she leaves it, the farther it gets with her: always toward the water)
    const k = smoothstep(long * 0.4, long, gr.t);
    P.aloft = gr.by === 'gull' ? k * 0.7 * (1 - 0.6 * gr.kick) : 0;
    P.landDrift.z -= k * (gr.by === 'gull' ? 1.6 : 0.7);
    if (gr.taps >= need) this.popFree(true); else if (gr.t > long) this.popFree(false);
  },

  popFree(own) {
    const G = this.game, P = G.player, by = this.grab.by;
    G.beachLife.release(this.grab.target);
    this.grab = null;
    document.body.classList.toggle('held', false);
    P.grabbed = false; P.control = true; P.roll = 0; P.aloft = 0;
    P.invuln = TUNE.grab.peace;
    G.ui.prompt(''); G.ui.hold(null);
    if (own) {
      P.hopT = 0.55; P.spinT = 0.9; P.stamina = 1; P.rushT = TUNE.dodge.rush;
      G.audio.pop(1);
      if (G.coop.on) G.coop.net.event('emote', { k: 'pop' });
      G.stats.closeCalls = (G.stats.closeCalls || 0) + 1;
    } else { G.audio.flump(0.7); G.stats.caught++; }
    G.rig.shake(0.16);
    G.particles.sand.burst(P.pos, 60, 2.4, 0.9, 0.09, null, 2.2);
    G.ui.toast(own ? 'Pop! Free' : by === 'gull' ? 'The gull dropped you' : 'The crab lost its grip', 'good');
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
