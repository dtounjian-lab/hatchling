// When to draw, and how much time a frame stands for.
//
// The browser calls back once per screen refresh. The time it passes in is the refresh itself, steady to a few
// microseconds; the moment the callback happens to run is not, and stepping the world by that made everything
// shiver a little. A frame here always stands for a whole number of refreshes.
//
// On a fast screen (120 Hz and up) a frame that takes ten milliseconds would land on every refresh, then every
// other, then every one again, which looks worse than an even 60. So the world is drawn on every second refresh
// there (every fourth at 240 Hz), always evenly.
const RATES = [50, 60, 72, 75, 90, 100, 120, 144, 165, 170, 180, 200, 240, 360];

export class Pacer {
  constructor() {
    this.interval = 1000 / 60; // ms between refreshes
    this.every = 1; // draw on every n-th refresh
    this.lastTick = 0; this.lastDraw = 0;
    this.gaps = [];
    this.gap = 0; // real seconds since the last drawn frame
  }

  // which screen this is. Asked only while nothing is moving (the title, a fade), so the beat never changes in play.
  measure() {
    if (this.gaps.length < 40) return;
    const s = this.gaps.slice().sort((a, b) => a - b), g = s[Math.floor(s.length * 0.25)];
    let best = 60;
    for (const r of RATES) if (Math.abs(1000 / r - g) < Math.abs(1000 / best - g)) best = r;
    this.interval = 1000 / best;
    this.every = Math.max(1, Math.floor(best / 60 + 0.01));
  }

  // Called on every refresh with the browser's own time. Returns seconds to step the world by, or 0: not this one.
  tick(ts, still) {
    const raw = ts - this.lastTick;
    this.lastTick = ts;
    if (raw > 2 && raw < 60) { this.gaps.push(raw); if (this.gaps.length > 120) this.gaps.shift(); }
    if (still) this.measure();
    const since = ts - this.lastDraw;
    if (since < this.interval * (this.every - 0.5)) return 0;
    this.lastDraw = ts;
    this.gap = since / 1000;
    const n = Math.max(1, Math.round(since / this.interval));
    const even = n * this.interval;
    return Math.min(Math.abs(since - even) < this.interval * 0.3 ? even : since, 50) / 1000;
  }
}
