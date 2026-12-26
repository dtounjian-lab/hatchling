// What the deep sounds like: nearly nothing. Long low notes that take seconds to arrive, water moving somewhere, and a
// few small clear ones when something shines. Nothing here is loud and nothing starts suddenly.
// (Measured with tools/sound.mjs. The lowest notes stood 8 dB over the music on headphones and were next to nothing on a laptop, whose
// speakers have little under 200 Hz: so less of the lowest, and a little more of what lies an octave or two above it.)
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export class DeepSound {
  constructor(game) { this.game = game; }
  get on() { const A = this.game.audio; return A && A.ready ? A : null; }
  // a note that swells up and dies away again: at its loudest after `rise` seconds
  long(A, t, type, f0, f1, rise, fall, vol, cut = 500) {
    const c = A.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), end = t + rise + fall;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), end);
    f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = 0.3;
    g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + rise); g.gain.linearRampToValueAtTime(0, end);
    o.connect(f).connect(g).connect(A.sfxBus); g.connect(A.revSend); o.start(t); o.stop(end + 0.05);
  }
  wash(A, t, f0, f1, rise, fall, vol, q = 0.8) {
    const c = A.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), end = t + rise + fall;
    s.buffer = A.brown; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, end);
    g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + rise); g.gain.linearRampToValueAtTime(0, end);
    s.connect(f).connect(g).connect(A.sfxBus); s.start(t, Math.random() * A.brown.duration); s.stop(end + 0.05);
  }
  // something calls, very far away and very large
  low(k = 0) {
    const A = this.on; if (!A) return; const t = A.now, b = [38, 36, 41][k % 3];
    this.long(A, t, 'sine', hz(b), hz(b - 5), 1.8, 4.5, 0.15); this.long(A, t + 0.15, 'triangle', hz(b + 12), hz(b + 6.5), 2.2, 3.6, 0.075, 420); this.long(A, t + 0.2, 'triangle', hz(b + 24), hz(b + 18.5), 2.2, 3.2, 0.022, 600);
    this.long(A, t + 5.2, 'sine', hz(b - 2), hz(b - 9), 1.2, 4, 0.1); this.long(A, t + 5.3, 'triangle', hz(b + 10), hz(b + 3), 1.4, 3.6, 0.045, 420); this.wash(A, t, 130, 60, 2, 5, 0.4);
  }
  pass() { const A = this.on; if (!A) return; const t = A.now; this.wash(A, t, 90, 240, 4.5, 4.5, 0.5, 0.6); this.long(A, t + 1, 'sine', 41, 33, 3.5, 4, 0.12); this.long(A, t + 1, 'triangle', 164, 132, 3.5, 4, 0.03); }
  dark() { const A = this.on; if (!A) return; const t = A.now; for (let i = 0; i < 9; i++) A.tone(t + i * 0.62 + Math.random() * 0.2, 'sine', hz(86 - i * 3), hz(84 - i * 3), 0.5, 0.02 * (1 - i * 0.06)); }
  bubbles() { const A = this.on; if (!A) return; const t = A.now; this.wash(A, t, 160, 420, 1.6, 4.5, 0.4, 0.9); for (let i = 0; i < 16; i++) A.bubble(t + 0.5 + Math.random() * 4.4, 0.05 + Math.random() * 0.06); }
  fish() { const A = this.on; if (!A) return; const t = A.now; for (let i = 0; i < 7; i++) A.noiseHit(t + i * 0.3 + Math.random() * 0.2, 0.5, 'bandpass', 500, 1700, 0.12, 1.2); }
  // before each of them a breath, in its own color
  come(who) {
    const A = this.on; if (!A) return; const t = A.now;
    const N = { gulper: [45, 52, 57], goblin: [38, 44, 50], squid: [33, 40, 45, 51], siphon: [45, 52, 59, 64, 69], legend: [26, 33, 38] }[who] || [38, 45];
    N.forEach((n, i) => this.long(A, t + i * 0.5, i ? 'triangle' : 'sine', hz(n), hz(n) * 0.997, 3.2, 7, (i ? 0.036 : 0.11), who === 'siphon' ? 1400 : 520));
    this.wash(A, t, 60, 120, 3, 5, who === 'legend' ? 0.6 : 0.3);
  }
  lid() { const A = this.on; if (!A) return; const t = A.now; this.long(A, t, 'sine', 52, 44, 0.9, 2.8, 0.13); this.long(A, t + 0.1, 'triangle', hz(56), hz(57), 1.2, 3, 0.05, 700); }
  flush() { const A = this.on; if (!A) return; const t = A.now; [44, 51, 56].forEach((n, i) => this.long(A, t + i * 0.25, 'triangle', hz(n), hz(n + 1), 1.6, 3.4, 0.045, 620)); }
  snap() { const A = this.on; if (!A) return; const t = A.now; A.tone(t, 'triangle', 150, 62, 0.16, 0.26); A.noiseHit(t + 0.02, 0.1, 'bandpass', 900, 380, 0.12, 1.4); this.wash(A, t, 220, 90, 0.05, 1.3, 0.4); }
  click() { const A = this.on; if (!A) return; const t = A.now; A.tone(t, 'triangle', 620, 300, 0.06, 0.12); A.noiseHit(t, 0.05, 'bandpass', 2100, 1300, 0.1, 2); }
  gulp() { const A = this.on; if (!A) return; const t = A.now; A.tone(t, 'sine', 210, 58, 0.5, 0.26); this.wash(A, t, 420, 110, 0.12, 0.9, 0.45); for (let i = 0; i < 4; i++) A.bubble(t + 0.5 + i * 0.16, 0.07); }
  wave(k = 0) { const A = this.on; if (!A) return; const t = A.now; [81, 76, 74, 69, 64, 62].forEach((n, i) => A.pluck(t + i * 0.11, hz(n + (k % 2 ? 5 : 0) - 12), 0.032)); }
  invite() { const A = this.on; if (!A) return; const t = A.now; [74, 69, 62, 57].forEach((n, i) => { A.pluck(t + i * 0.55, hz(n), 0.07); }); this.long(A, t + 0.6, 'sine', hz(38), hz(38), 2.4, 4.5, 0.07); this.long(A, t + 0.6, 'triangle', hz(50), hz(50), 2.4, 4.5, 0.025, 420); }
  find() { const A = this.on; if (!A) return; const t = A.now; [57, 64, 69, 73, 76, 81, 85].forEach((n, i) => A.pluck(t + i * 0.13, hz(n), 0.055)); }
}
