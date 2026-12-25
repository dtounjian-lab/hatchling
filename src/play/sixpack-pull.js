// The pull at the six pack ring, as plain numbers: when the beats come, what a pull is worth, when it tears.
// (tools/ring-sim.mjs plays it a thousand times without any graphics)
import { TUNE } from '../tuning.js';

const T = TUNE.ring;
export const beatAt = (k) => { const [a, b, q] = T.beat, n = Math.min(k, Math.ceil((a - b) / q)); return n * a - (q * n * (n - 1)) / 2 + (k - n) * b; };
export const beatOf = (t) => { let k = 0; while (beatAt(k + 1) <= t) k++; return t - beatAt(k) > beatAt(k + 1) - t ? k + 1 : k; };
export class Pull {
  constructor() { this.s = 0; this.t = 0; this.n = 0; this.last = [-1, -1]; this.good = [-1, -1]; this.tight = 0; }
  step(t) {
    const dt = Math.max(0, t - this.t); this.t = Math.max(t, this.t);
    this.s = Math.max(0, this.s - T.back * dt); if (this.s > 0.9) this.tight += dt; else this.tight = 0;
  }
  // side 0 or 1 pulls at the time t: how well, whether both were on it, and whether that was the one that tore it
  heave(side, t) {
    this.step(t);
    const k = beatOf(t), q = Math.abs(t - beatAt(k)) <= T.good;
    if (this.last[side] === k) return { q: false, both: false, none: true };
    this.last[side] = k; this.n++; if (q) this.good[side] = k;
    const both = q && this.good[1 - side] === k, easy = 1 + Math.max(0, t - T.tired) / 9;
    const s = this.s + (q ? T.on : T.off) * easy + (both ? T.both * easy : 0);
    // (the last bit goes on a pull of the two of them, or, if that will not come, on the next good one, or on any)
    const snap = s >= 1 && (both || (q && this.tight > 2.5) || this.tight > 5);
    this.s = snap ? 1 : Math.min(s, 0.985);
    return { q, both, snap };
  }
}
