// How a turtle digs her nest, in numbers: one hind flipper after the other goes down into the hole behind her, curls like a hand round a cup of
// sand, comes up with it and flicks it out to its own side, while the other one lies on the sand and holds her. Her body sinks to the side that
// digs, swings it over the hole and rocks back. No engine in here: chapters/laying.js puts it on her
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
// (on: how much of a flipper lies on the sand, wherever that is under it. z is then how high over it)
export const newDig = () => ({ x: 0, y: 1.25, z: 0, bend: 0, long: 1, on: 1, rest: { x: 0, y: 1.25, z: 0 }, body: { y: 0, side: 0, pitch: 0, yaw: 0, roll: 0 } });
export const TOSS = 0.72; // (when in its turn the sand leaves the flipper)

// q: where in its turn the flipper is (0 to 1), k: how deep the hole is by now. Angles as flipperPose has them for her right side
// (x twist, y sweep: 0 straight out, half a turn straight back, more than that in under her tail, z up), long: how far she stretches it.
// body: for a dig on her right side (+), the other way round on her left
export function digPose(q, k, o) {
  const over = ss(0, 0.16, q), down = ss(0.1, 0.34, q), hold = ss(0.3, 0.5, q), up = ss(0.48, 0.66, q), toss = ss(0.64, 0.78, q), back = ss(0.84, 1, q);
  const inn = down * (1 - up), deep = mix(0.35, 1.02, k), out = toss * (1 - back);
  // (over the rim it goes with its edge first, high enough to clear the heap)
  o.y = mix(mix(mix(1.25, 1.86, over), 0.62, toss), 1.25, back);
  o.on = 1 - over * (1 - back); o.z = 0.16 * over * (1 - down) - deep * inn + 0.3 * up * (1 - toss) + 0.14 * out;
  o.x = 0.5 * hold * (1 - toss) - 0.55 * out;
  o.bend = -0.9 * hold * (1 - toss) + 0.5 * out;
  o.long = 1 + 0.34 * over * (1 - back) * mix(0.75, 1, k);
  // the other one is pressed flat into the sand beside the hole and carries her
  const lean = over * (1 - back); o.rest.x = 0; o.rest.y = 1.25 - 0.3 * lean; o.rest.z = -0.06 * lean;
  const B = o.body, sink = inn * mix(0.5, 1, k); B.y = -0.012 * sink; B.side = -0.05 * lean; B.pitch = -0.055 * k * lean - 0.05 * sink; B.yaw = 0.11 * lean; B.roll = -0.075 * inn + 0.05 * up * (1 - back);
  return o;
}
