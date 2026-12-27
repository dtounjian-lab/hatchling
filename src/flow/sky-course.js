// The way a sky takes from one moment to another when hours, nights or years go by in seconds. Always forward: if the goal is earlier in the
// day it goes through the night. The date itself is changed at midnight (04:00 UTC on Casey Key), under a full moon on either date, where
// nobody can see it: the 28th of August and the last days of June 2026 both have one.
const HOUR = 3600e3, DAY = 24 * HOUR, NIGHT = 4 * HOUR;
const before = (ms) => Math.floor((ms - NIGHT) / DAY) * DAY + NIGHT; // the midnight before this moment

// a list of [from, to] in milliseconds, one after the other. nights: pass through at least so many. always: also when it is as good as there
export function course(now, goal, nights = 0, always = false) {
  if (!nights) {
    const d = goal - now;
    if (Math.abs(d) < 30e3 && !always) return [];
    if (d > 0 && d < 14 * HOUR) return [[now, goal]];
    if (d <= 0 && d > -2 * HOUR && !always) return []; // (a little past it already: the sky simply goes on)
    nights = 1;
  }
  return [[now, before(now) + DAY], [before(goal) - (nights - 1) * DAY, goal]];
}
export const courseLength = (segs) => segs.reduce((s, [a, b]) => s + b - a, 0);
export function courseAt(segs, gone) {
  for (const [a, b] of segs) { if (gone <= b - a) return a + Math.max(0, gone); gone -= b - a; }
  return segs[segs.length - 1][1];
}
