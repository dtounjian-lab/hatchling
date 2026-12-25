// Tracks in the sand: flipper marks and the drag of a plastron, pressed into the
// persistent deformation map (sand.js), so every crawl stays on the beach for the
// whole scene. Also lays down what people left the day before: footprints and the
// turtle patrol's tire tracks, which are real terrain to a hatchling.
import { groundHeight } from './terrain.js';
import { mulberry32 } from '../core/util.js';

export class Tracks {
  constructor(map) {
    this.map = map;
  }

  // One half-stride of a crawling turtle. side: +1 or -1 for the alternating gait
  // (loggerheads, ridleys, hawksbills), 0 for both flippers at once (greens, leatherbacks).
  step(pos, yaw, size, side = 0, front = true) {
    const M = this.map;
    if (groundHeight(pos.x, pos.z) < 0.03) return; // the sea erases them
    const hx = Math.sin(yaw), hz = Math.cos(yaw), sx = Math.cos(yaw), sz = -Math.sin(yaw);
    const depth = Math.min(1, 0.045 + size * 0.11), lip = Math.min(1, 0.1 + size * 0.2);
    for (const s of side === 0 ? [-1, 1] : [side]) {
      // front flipper: a long scoop angled back; rear flipper: a short push mark behind it
      const fx = pos.x + sx * s * size * 0.5 + hx * size * 0.12, fz = pos.z + sz * s * size * 0.5 + hz * size * 0.12;
      M.stamp(fx, fz, yaw + s * 0.55, size * 0.11, size * 0.21, depth, lip, 1);
      const rx = pos.x + sx * s * size * 0.3 - hx * size * 0.42, rz = pos.z + sz * s * size * 0.3 - hz * size * 0.42;
      M.stamp(rx, rz, yaw + s * 0.2, size * 0.09, size * 0.11, depth * 0.7, lip * 0.6, 1);
    }
    // the belly drags a shallow, smooth furrow between them
    M.stamp(pos.x - hx * size * 0.1, pos.z - hz * size * 0.1, yaw, size * 0.27, size * 0.36, depth * 0.45, lip * 0.25, 0);
  }

  // a resting hollow or a dug pit
  pit(x, z, r, depth = 0.5, lip = 0.6) { this.map.stamp(x, z, 0, r, r, depth, lip, 0); }

  clear() { this.map.clear(); }
  update() {}

  // What yesterday left on the beach (seeded, so every player sees the same sand).
  layStatics(seed = 7) {
    const M = this.map, rnd = mulberry32(seed);
    M.clearStatics();
    const r = (a, b) => a + (b - a) * rnd();
    // the turtle patrol's ATV: two lugged ruts along the upper beach, with a gentle wander
    for (const off of [-1.05, 1.05]) {
      // (each piece is 1.6 m further along the rut and the tread repeats every 0.4 m, so one piece runs into the next without a jump)
      const at = (x) => 36 + Math.sin(x * 0.045) * 2.2 + Math.sin(x * 0.13 + 1) * 0.6 + off;
      for (let x = -52; x < 52;) {
        const k = 1.6 / Math.hypot(1, (at(x + 0.8) - at(x - 0.8)) / 1.6);
        M.addStatic(x, at(x), Math.atan2(1.6, at(x + 0.8) - at(x - 0.8)), 0.42, 0.86, 0.34, 0.5, 3, 2.15);
        x += k;
      }
    }
    // walkers: a few lines of footprints along the shore and up to the dunes
    const trail = (x, z, yaw, n, stride, wob) => {
      for (let i = 0; i < n; i++) {
        yaw += r(-wob, wob);
        x += Math.sin(yaw) * stride; z += Math.cos(yaw) * stride;
        if (z < 4 || z > 78 || Math.abs(x) > 50) break;
        const s = i % 2 ? 1 : -1;
        M.addStatic(x + Math.cos(yaw) * s * 0.42, z - Math.sin(yaw) * s * 0.42, yaw + s * 0.12 + (s > 0 ? 0 : 0), 0.33 * (s > 0 ? 1 : -1), 0.62, r(0.32, 0.5), 0.45, 2);
      }
    };
    trail(-50, 19, Math.PI / 2 + 0.05, 60, 1.75, 0.06);
    trail(50, 24.5, -Math.PI / 2 - 0.04, 60, 1.6, 0.07);
    trail(-30, 9, Math.PI / 2 + 0.3, 40, 1.9, 0.08);
    trail(14, 8, 0.25, 34, 1.7, 0.1);
    trail(-17, 74, Math.PI + 0.5, 38, 1.7, 0.09);
    trail(33, 70, Math.PI - 0.2, 30, 1.8, 0.08);
    // a child's hole and the moat of a washed-out sandcastle
    M.addStatic(-9.5, 22.5, 0, 1.25, 1.25, 0.95, 0.9, 0);
    M.addStatic(11, 15.5, 0, 0.8, 0.8, 0.7, 0.9, 0);
    for (let a = 0; a < 6.28; a += 0.5) M.addStatic(21 + Math.cos(a) * 1.5, 29 + Math.sin(a) * 1.5, a, 0.4, 0.5, 0.4, 0.6, 0);
    // ghost crab burrows with their fans of thrown sand
    this.burrows = [];
    for (let i = 0; i < 26; i++) {
      const x = r(-44, 44), z = r(10, 60), yaw = r(0, 6.28);
      M.addStatic(x, z, yaw, 0.34, 0.34, 0.85, 0.75, 4);
      this.burrows.push({ x, z, yaw });
    }
    M.clear();
  }
}
