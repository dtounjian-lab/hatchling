// The edge of the sea, as whoever walks, wades and swims there needs to know it. Only sums from the one clock and the one wave formula
// (water.js): two windows of a room get the same answers. All numbers are in tune/shore.js
import { surfaceHeight, surfPhase, surfEnvelope, swashFront, setAmp } from './water.js';
import { beachY, groundHeight } from './terrain.js';
import { clamp, smoothstep, TAU } from '../core/util.js';
import { TUNE } from '../tuning.js';

// The height of the water as a body feels it: it follows the real one, a little late and never in a jerk. One for her, one for whoever else asks
export class Level {
  constructor() { this.y = null; this.x = this.z = this.sand = 0; }
  step(x, z, t, dt) {
    const L = TUNE.shore.level, sand = beachY(x, z);
    // (a rising wave takes hold of her a moment before its crest is there: late, she went through every one of them instead of over it)
    const sea = Math.max(surfaceHeight(x, z, t), surfaceHeight(x, z, t + L.lead)), ease = (want, y) => clamp((want - y) * (1 - Math.exp(-(want > y ? L.up : L.down) * dt)), -L.most * dt, L.most * dt);
    if (this.y === null || Math.abs(x - this.x) + Math.abs(z - this.z) > L.jump) this.y = Math.max(sea, sand);
    // (where there is no water it is the sand itself, and only what still stood there runs off. Following the height of the sand as if that
    // were water, it hung in the air behind whoever ran down the dune: she felt a wave under her up there, and began to paddle)
    else if (sea <= sand) { const deep = Math.max(0, this.y - this.sand); this.y = sand + Math.max(0, deep + ease(0, deep)); }
    else this.y += ease(sea, this.y);
    this.x = x; this.z = z; this.sand = sand;
    return this.y;
  }
}

const depthAt = (x, z, t) => surfaceHeight(x, z, t) - beachY(x, z);
// how deep it is there when the sea lies still
export const stillDepth = (x, z) => -groundHeight(x, z);
// Every wave keeps its number from far out to the sand, and it is the same in both windows. One in five is a big one
export const isBig = (n) => setAmp(n) > 1.1;

// How the water runs, up the beach (+) or down (-), in units a second. In the wash the sheet runs up and draws back; out among the
// waves it goes with each crest and draws back between two of them. Nowhere is anything switched on or off
export function flow(x, z, t, size = 0.34) {
  if (z < -80 || z > 13) return 0;
  const F = TUNE.shore.flow, env = surfEnvelope(z);
  let v = 0;
  if (env > 1e-3) {
    const u = surfPhase(x, z, t); // (1: just behind a crest, 0: the next one is here)
    v += env * (F.crest * (Math.exp(-9 * u) + Math.exp(-9 * (1 - u))) - F.under * smoothstep(0.12, 0.4, u) * (1 - smoothstep(0.62, 0.9, u)));
  }
  const wash = smoothstep(-5, 1.5, z);
  if (wash > 0) {
    const { s } = swashFront(x, t), d = depthAt(x, z, t);
    const run = s < 0.32 ? F.up * smoothstep(0, 0.04, s) * (1 - s / 0.32) : s < 0.95 ? -F.back * Math.sin(((s - 0.32) / 0.63) * TAU / 2) : 0;
    v += wash * run * smoothstep(0.02, 0.5 * size, d);
  }
  return v;
}
