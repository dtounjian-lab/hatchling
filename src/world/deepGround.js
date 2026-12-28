// The shape of the drop: where the shelf ends, how the wall falls and how far down the bottom lies.
// Only sums, no meshes, so that the seabed (terrain.js) and everything that dresses the drop (deepPlace.js) agree.
//
// Coming from the Gulf (+z) the bed rises a little to a lip, breaks off along a wavering line, falls to a terrace two
// fifths of the way down, falls again, and runs out over the floor of the abyss.
import { fbm2, ridged2, smoothstep, lerp } from '../core/util.js';

export const DROP = {
  z: -1066, // the brink, on average
  lip: -103, // how deep it lies there
  floor: -236, // and at the foot of the wall
  run: 58, // from the brink to the foot, seen from above
  from: -1026, to: -1048, // where the old seabed hands over to this one
};
export const TERRACE = 0.45; // how far down the terrace is (0 the lip, 1 the floor)

// the brink's own line: bays and headlands
export const brinkZ = (x) => DROP.z + 9 * Math.sin(x * 0.021 + 0.6) + 5 * Math.sin(x * 0.053 + 2.1) + 2.6 * Math.sin(x * 0.131 + 0.4);
export const abyss = (x, z) => DROP.floor - 13 * smoothstep(-1120, -1370, z) + 5 * fbm2(x * 0.017 + 9, z * 0.017, 3) + 2.6 * (ridged2(x * 0.05, z * 0.05, 2) - 0.5);
// how far down the wall a point s beyond the brink is (0 the lip, 1 the foot)
const fall = (x, s) => {
  const w = 1 + 0.3 * Math.sin(x * 0.043 + 1.1) + 0.16 * Math.sin(x * 0.117); // (the terrace widens and pinches out)
  return TERRACE * smoothstep(0, 14, s) + 0.05 * smoothstep(10, 26, s) + (1 - TERRACE - 0.05) * smoothstep(15 + 11 * w, 40 + 9 * w, s);
};
export function dropHeight(x, z, h) {
  if (z > DROP.from) return h;
  const s = brinkZ(x) - z, lip = DROP.lip + 2.4 * fbm2(x * 0.03, z * 0.03, 2) + 2.4 * Math.exp(-((s + 6) * (s + 6)) / 40);
  const d = s <= 0 ? lip : lerp(lip, abyss(x, z), fall(x, s));
  return lerp(h, d, smoothstep(DROP.from, DROP.to, z));
}
// (the plain seabed is a coarse grid: under the wall, which has a skin of its own, it is drawn a little lower, and under the strip of finer sand
// along the brink a hand's height already: see brinkSand in deepPlace.js)
export function dropSink(x, z) {
  if (z > -1020) return 0;
  const s = brinkZ(x) - z;
  return (0.4 * smoothstep(-13, -8, s) + 4.6 * smoothstep(-5, 3, s)) * smoothstep(DROP.run + 7, DROP.run - 4, s);
}
