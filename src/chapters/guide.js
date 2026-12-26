// Nobody is ever left without a next step. Each chapter says what comes next (next(): where it is, how far she has got, and the
// words for it). While she gets on, nothing is said. Once she has idled, wandered off or left it alone for a while, the goal line
// lights up, the compass shows the way and two short lines say how. All of it goes again as soon as she gets on.
import { wrapAngle } from '../core/util.js';

const IDLE = 9; // seconds without a key or any way made that count as "she does not know what to do" (less than the chapter's own patience)

export class Guide {
  constructor(game) { this.game = game; this.el = document.getElementById('hudObjective'); this.reset(); }
  reset() { this.t = 0; this.idle = 0; this.best = 1e9; this.prog = -1; this.key = ''; if (this.on) this.show(null); this.on = false; }
  get quiet() {
    const G = this.game;
    return G.state !== 'play' || G.paused || G.frozen || !G.chapter || !G.chapter.next || (G.play && G.play.on) || (G.photo && G.photo.on) || (G.album && G.album.isOpen) || (G.hunt && G.hunt.mapOpen) || !G.player.alive;
  }
  update(dt) {
    const G = this.game, P = G.player, C = G.chapter;
    if (C !== this.of) { this.of = C; this.reset(); }
    if (this.quiet) { if (this.on) { this.on = false; this.show(null); } return; }
    const N = C.next(); if (!N) { this.reset(); return; }
    // has she got on? Nearer than she has been, or further in what she is doing
    const d = N.at ? Math.hypot(N.at.x - P.pos.x, N.at.z - P.pos.z) : 0, step = N.step || 4;
    if (N.key !== this.key) { this.key = N.key; this.best = d; this.prog = N.prog ?? 0; if (this.on) this.show(N); }
    let on = false;
    if (N.at && d < this.best - step) { this.best = d; on = true; }
    if (N.prog !== undefined && N.prog > this.prog + (N.grain || 0.01)) { this.prog = N.prog; on = true; }
    const I = G.input, busy = I.forward || I.back || I.left || I.right || I.actionHeld;
    this.idle = busy ? 0 : this.idle + dt;
    if (this.idle > 2) on = false; // (carried along by the sea is not getting on)
    if (on) { this.t = 0; if (this.on) { this.on = false; this.show(null); } } else this.t += dt * (this.idle > IDLE ? 2 : 1);
    if (this.t > (N.after || 40) && !this.on) { this.on = true; this.shown = (this.shown || 0) + 1; this.show(N); }
    if (this.on && this.said && !document.getElementById('tips').innerHTML) this.show(N); // (the chapter has just put its own first words away)
    if (this.on && N.at && N.label) G.ui.compass(-wrapAngle(Math.atan2(N.at.x - P.pos.x, N.at.z - P.pos.z) - P.yaw), `${N.label}  ·  ${Math.round(d * 0.9)} m`);
  }
  show(N) {
    const G = this.game, T = document.getElementById('tips');
    this.el.classList.toggle('ask', !!N); T.classList.toggle('ask', !!N);
    if (N) { G.ui.tips(N.say); this.said = T.innerHTML; this.led = !!(N.at && N.label); return; }
    if (this.said) { if (T.innerHTML === this.said) G.ui.tips(''); this.said = ''; } // (unless the chapter has put words of its own there)
    if (this.led) { this.led = false; G.ui.compass(null); }
  }
}
