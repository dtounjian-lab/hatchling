// The four wheeler and the skimboarders on the beach (step 4)
import { Part } from '../core/part.js';
import { TUNE } from '../tuning.js';
import { GRAB } from '../play/grab.js';

export class BeachTraffic extends Part {
  static id = 'traffic';

  constructor(game) {
    super(game);
    const L = game.beachLife, G = game;
    this.told = '';
    // the hunters of a beach the clutch has left: who may still be hunted there (run.js says when that is: `peace`)
    if (L) L.awake = (p) => { const C = G.chapter; return !!C && C.ready !== false && p.mode === 'land' && p.pos.z > 2 && !(p === G.player && (C.caughtLock || C.grab || !p.control)); };
  }

  onChapter() { const G = this.game; if (G.rig.override && G.rig.override.air) G.rig.override = null; this.ring(false); if (G.beachLife) G.beachLife.calm = false; }
  rest() { this.ring(false); }

  // what the window that moves the hunters has to know of her: how often she was taken, whether she dodges everything, whether they fear her
  me() {
    const P = this.game.player, B = this.game.parts.comb, d = [P.mercy || 0, P.sharp || 0, B && B.shark ? 1 : 0]; P.scary = !!d[2];
    if (d.join() === this.told) return;
    this.told = d.join(); this.say('me', { d, s: this.game.net.slot });
  }
  hear(k, d, from) {
    const G = this.game, far = from !== null ? G.players.find((p) => p.remote) : null;
    if (k === 'me' && far && Array.isArray(d.d)) { far.mercy = d.d[0]; far.sharp = d.d[1]; far.scary = !!d.d[2]; }
    else if (k === 'took' && far && G.beachLife.lead) G.beachLife.leaveSlot(d.by, d.i);
    else if (k === 'pull' && far && G.chapter && G.chapter.grab && G.chapter.grab.stage !== 'fall') { const g = G.chapter.grab; g.m += TUNE.grab.pull; g.dip += TUNE.grab.jerk * 1.5; g.kick = Math.max(g.kick, 0.6); G.beachLife.jolt(G.player); }
  }

  update(dt) {
    const G = this.game, C = G.chapter, P = G.player;
    G.beachLife.calm = !!(C && C.peace);
    this.me();
    if (C && C.grab && C.heldPose) C.heldPose(dt);
    this.help();
  }

  // the other one hangs under a gull, too high to be reached: a jump and a pull from below
  help() {
    const G = this.game, P = G.player, o = G.players.find((p) => p.remote), T = TUNE.grab;
    const up = !!(o && o.grabbed && P.control && P.mode === 'land' && Math.hypot(o.pos.x - P.pos.x, o.pos.z - P.pos.z) < T.near && o.pos.y - P.pos.y > 1.2);
    if (up !== !!this.under) { this.under = up; G.ui.prompt(up ? `Tap Space to pull ${o.name} down` : ''); }
    if (up && G.input.action) { P.hopT = 0.4; G.audio.wriggle(0.5); this.say('pull'); }
  }

  late() { const C = this.game.chapter; this.ring(!!(C && C.grab && C.grab.stage !== 'fall')); }

  // the ring that fills as she fights stands round her, wherever she is in the picture
  ring(on) {
    const el = (this.ringEl ||= document.getElementById('hudHold')); if (!el || (!on && !this.ringOn)) return;
    const fill = el.querySelector('.track');
    if (!on) { this.ringOn = false; el.removeAttribute('style'); fill.style.fill = ''; return; }
    if (!this.ringOn) { this.ringOn = true; fill.style.fill = 'none'; }
    const G = this.game, P = G.player, v = (this._v ||= P.pos.clone()).copy(P.pos), cam = G.camera, d = cam.position.distanceTo(P.pos);
    v.y += P.size * 0.1; v.project(cam);
    const r = Math.max(70, Math.min(230, (P.size * 1.75 / (d * Math.tan(cam.fov * Math.PI / 360))) * innerHeight * 0.5 * 2));
    el.style.cssText = `left:${((v.x + 1) / 2 * innerWidth).toFixed(1)}px;top:${((1 - v.y) / 2 * innerHeight - r / 2).toFixed(1)}px;bottom:auto;width:${r.toFixed(0)}px;height:${r.toFixed(0)}px`;
  }
}
void GRAB;
