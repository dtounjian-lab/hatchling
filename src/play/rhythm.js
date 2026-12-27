// The dance as plain numbers: when the beats come, which of them are hers, and how near she was. No picture and no sound in here, so node can
// dance it too (tools/mate-test.mjs). The song runs on a clock that begins with the count: 0 is the first of four beats that only show how it goes.
import { TUNE } from '../tuning.js';

const T = TUNE.mate;
const COUNT = 4, REST = 2; // beats counted in, and beats of rest between two movements
// [the beat, the tone, and how many beats it is held]. What she plays is a tune: every beat she meets sounds the next note of it
const MOVES = [
  // side by side
  { bars: 3, notes: [[0, 66], [1, 69], [2, 71], [3, 69], [4, 66], [5, 64], [6, 62], [7, 64], [8, 66], [9, 69], [10, 71], [10.5, 74], [11, 71]] },
  // round each other: tap, tap, hold
  { bars: 4, notes: [[0, 69], [1, 71], [2, 74, 2], [4, 71], [5, 69], [6, 66, 2], [8, 64], [8.5, 66], [9, 69], [10, 71, 2], [12, 74], [12.5, 71], [13, 69], [14, 66, 2]] },
  // up into the light, slower and slower
  { bars: 3, slow: true, notes: [[0, 62], [1, 66], [2, 69], [3, 74], [4, 76], [5, 74], [6, 71], [7, 69], [8, 71], [9, 78], [10, 74, 2]] },
];
const BASS = [[38, 57, 66], [35, 54, 62], [43, 59, 62], [45, 57, 64]]; // (the four chords underneath, a bar each)

export const song = (() => {
  const beats = [], notes = [], parts = []; let t = 0, bar = 0;
  for (let i = 0; i < COUNT; i++) { beats.push({ t, i, m: -1, chord: BASS[0], count: true }); t += T.beat; }
  MOVES.forEach((M, m) => {
    const n = M.bars * 4, at = []; const from = t; for (let i = 0; i <= n; i++) { at.push(t); if (i < n) { beats.push({ t, i: i % 4, m, chord: BASS[(bar + Math.floor(i / 4)) % 4] }); t += M.slow ? T.beat + (T.slow - T.beat) * (i / (n - 1)) : T.beat; } }
    const when = (b) => { const i = Math.min(n - 1, Math.floor(b)); return at[i] + (at[i + 1] - at[i]) * (b - i); };
    for (const [b, f, long] of M.notes) notes.push({ n: notes.length, t: when(b), end: long ? when(Math.min(n, b + long)) : 0, m, f });
    bar += M.bars; parts.push({ m, from, to: t, bars: M.bars, at }); t = from + (t - from);
    if (m < MOVES.length - 1) for (let i = 0; i < REST; i++) { beats.push({ t, i: i + 2, m, chord: BASS[(bar + 3) % 4], rest: true }); t += T.beat; }
  });
  return { beats, notes, parts, start: COUNT * T.beat, long: t };
})();
// how many beats have gone by at the time t, with everything between two of them
export function beatsAt(t) { const B = song.beats; if (t <= 0) return t / T.beat; let i = B.length - 1; while (i > 0 && B[i].t > t) i--; const next = i + 1 < B.length ? B[i + 1].t : B[i].t + T.slow; return i + (t - B[i].t) / (next - B[i].t); }

export class Dance {
  constructor() { this.got = song.notes.map(() => null); this.next = 0; this.held = null; this.off = []; this.late = 0; this.empty = 0; }
  // Space goes down at t: { q: 'together' | 'near', note } or null (no beat of hers was near). (Whoever hammers away is always a little early: near, and
  // no more than that)
  press(t) {
    t -= this.late; let best = null, bd = 1e9;
    for (const n of song.notes) { if (this.got[n.n] !== null) continue; const d = t - n.t; if (d < -T.ok) break; if (d > T.ok) continue; if (Math.abs(d) < bd) { bd = Math.abs(d); best = n; } }
    // (a key on no beat at all: a few are nothing. Whoever only hammers does not dance with him, though nobody fails for it)
    if (!best) { if (t > song.start - T.ok && t < song.long) this.empty++; return null; } const d = t - best.t, q = Math.abs(d) <= T.good ? 'together' : 'near';
    // (sound that comes late over the air: whoever is behind the beat by the same little every time is met there)
    this.off.push(d + this.late); if (this.off.length > 8) this.off.shift(); if (this.off.length > 4) this.late = Math.max(0, Math.min(0.12, this.off.reduce((a, b) => a + b, 0) / this.off.length));
    this.got[best.n] = q === 'together' ? 1 : 0.6; if (best.end) this.held = best; return { q, note: best, d };
  }
  // and up again. (Let go a little early is as good as held to the end; long before it, it was a tap)
  release(t) { const h = this.held; if (!h) return null; this.held = null; const k = Math.max(0, Math.min(1, (t - this.late - h.t) / (h.end - h.t - 0.35))); this.got[h.n] *= 0.4 + 0.6 * k; return { note: h, k }; }
  // the time goes by: what was let go by is told once, and a tone held to its end is done
  step(t) { const out = []; while (this.next < song.notes.length && t - this.late > song.notes[this.next].t + T.ok) { const n = song.notes[this.next++]; if (this.got[n.n] === null) { this.got[n.n] = 0; out.push(n); } } if (this.held && t - this.late >= this.held.end) { this.done = this.held; this.held = null; } return out; }
  get score() { const k = this.got.reduce((a, b) => a + (b || 0), 0) / this.got.length; return Math.max(Math.min(k, 0.2), k - 0.009 * Math.max(0, this.empty - 6)); }
}
export const words = (s) => (s > 0.75 ? 'They moved as one' : s > 0.35 ? "They found each other's rhythm" : 'A shy dance');
