// One run of a skimboarder, in seconds from the start word. He walks in with the board under his arm, stands and looks along the wash, runs, lets the
// board slide out before him, steps on, skims until it dies, steps off, picks it up and walks on. Only the numbers: they are drawn by
// creatures/standins.js, and play/outroPlan.js keeps the little ones out of their way
export const WALK = 1.32, RUN = 2.25; // (meters a second)
export const STEP = [['walk', 10], ['ready', 1.7], ['run', 1.9], ['drop', 0.55], ['skim', 3.4], ['off', 0.9], ['lift', 1.5], ['leave', 16]];
export const FROM = {}; { let t = 0; for (const [n, d] of STEP) { FROM[n] = t; t += d; } FROM.end = t; }
// how far along he is, and how fast (meters)
export function travel(t) {
  if (t < FROM.ready) return [(t - FROM.ready) * WALK, WALK];
  let s = 0; t -= FROM.ready; if (t < 1.7) return [0, 0];
  t -= 1.7; const up = 0.55, run = 1.9 + 0.55; // (getting up to speed)
  if (t < run) { const a = Math.min(t, up); return [RUN * (a * a) / (2 * up) + RUN * Math.max(0, t - up), RUN * Math.min(1, t / up)]; }
  s = RUN * (run - up / 2); t -= run; const v1 = 0.35, a = (RUN * 1.08 - v1) / 3.4;
  if (t < 3.4) return [s + RUN * 1.08 * t - a * t * t / 2, RUN * 1.08 - a * t];
  s += (RUN * 1.08 + v1) / 2 * 3.4; t -= 3.4; if (t < 0.9) return [s + v1 * t * (1 - t / 1.8), v1 * (1 - t / 0.9)];
  s += v1 * 0.45; t -= 0.9; if (t < 1.5) return [s, 0];
  t -= 1.5; const b = Math.min(t, 0.7); return [s + WALK * (b * b) / 1.4 + WALK * Math.max(0, t - 0.7), WALK * Math.min(1, t / 0.7)];
}
