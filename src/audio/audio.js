// Fully procedural audio: ocean ambience, generative music that follows the
// story, and every sound effect. No audio files.
import { TUNE } from '../tuning.js';
const clamp01 = (v) => Math.max(0, Math.min(1, v));

const MOODS = {
  night: {
    chords: [[50, 57, 62, 65, 69], [46, 53, 58, 62, 65], [41, 48, 57, 60, 64], [48, 55, 60, 64, 67]],
    scale: [62, 64, 65, 69, 72, 74, 76, 77, 81], len: 9, density: 0.22, bright: 900,
  },
  reef: {
    chords: [[50, 57, 62, 66, 69, 76], [47, 54, 62, 64, 69], [43, 50, 59, 62, 66, 69], [45, 52, 57, 62, 64, 71]],
    scale: [62, 64, 66, 69, 71, 74, 76, 78, 81, 83], len: 8, density: 0.5, bright: 1900,
  },
  kelp: {
    chords: [[52, 59, 62, 66, 71], [48, 55, 62, 64, 67], [43, 50, 59, 62, 66], [50, 57, 62, 66, 69]],
    scale: [64, 66, 67, 71, 74, 76, 78, 79, 83], len: 9, density: 0.35, bright: 1300,
  },
  open: {
    chords: [[45, 52, 57, 61, 64, 71], [42, 49, 57, 61, 64], [38, 45, 54, 57, 61, 64], [40, 47, 56, 59, 64]],
    scale: [64, 66, 69, 71, 73, 76, 78, 81, 83, 85], len: 10, density: 0.3, bright: 2200,
  },
  deep: {
    chords: [[38, 45, 50, 53], [36, 43, 50, 55], [34, 41, 50, 53], [38, 45, 52, 53]],
    scale: [50, 53, 55, 57, 60, 62, 65], len: 11, density: 0.14, bright: 520,
  },
  gathering: {
    chords: [[50, 57, 62, 66, 69, 74], [47, 54, 59, 62, 66, 71], [43, 50, 55, 59, 62, 67], [45, 52, 57, 61, 64, 69]],
    scale: [66, 69, 71, 74, 76, 78, 81, 83, 86], len: 6, density: 0.85, bright: 3200,
  },
  journey: {
    chords: [[40, 47, 52, 55, 59], [36, 43, 52, 55, 59], [43, 50, 55, 59, 62], [38, 45, 54, 57, 62]],
    scale: [64, 67, 69, 71, 74, 76, 79], len: 8, density: 0.35, bright: 1400,
  },
  nest: {
    chords: [[41, 48, 57, 60, 64], [36, 43, 52, 55, 60], [45, 52, 57, 60, 64], [43, 50, 55, 59, 62]],
    scale: [65, 67, 69, 72, 74, 76, 77, 79, 81], len: 9, density: 0.3, bright: 1100,
  },
};

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class AudioEngine {
  constructor() {
    this.ready = false;
    this.volume = 0.8;
    this.mood = 'night';
    this.intensity = 0.4;
    this.chordIdx = 0;
    this.lastThud = 0;
    this.muted = false;
    // Notes are written down this many seconds ahead. The sound is made in slices of about 10 ms on a thread of its own: a note
    // that starts "now" often reaches it late on a busy laptop, half way up its first swell, and that is a click
    this.ahead = 0.015;
    this.bells = []; // when the last notes ring (pluck)
    this.recent = {}; // when each sound was last heard (crowd)
  }

  init(given = null) { // (given: tools/sound.mjs hands in a context that renders to a file, in silence)
    if (this.muted) return; // automated test runs stay silent
    if (this.ready) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC && !given) return;
    const ctx = (this.ctx = given || new AC({ latencyHint: 'balanced' })); // (a little more in hand than for a game of reflexes: a busy laptop crackles otherwise)
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3.5; comp.attack.value = 0.01; comp.release.value = 0.3;
    // Behind it a ceiling, which nothing in ordinary play reaches: it catches ten things at once, slowly enough not to pump, and
    // the last bend rounds off what is left, so it can never clip, also with the volume all the way up
    const lim = ctx.createDynamicsCompressor(), trim = ctx.createGain(), round = ctx.createWaveShaper(), end = (this.out = ctx.createGain());
    lim.threshold.value = -5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.35;
    trim.gain.value = 0.7203 / 1.4; // (it turns everything up by itself, as every compressor in a browser does: back down again. And the bend reads from -1 to 1)
    const bend = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 1.4, a = Math.abs(x); bend[i] = a < 0.8 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18)); }
    round.curve = bend;
    this.master.connect(comp).connect(lim).connect(trim).connect(round).connect(end).connect(ctx.destination);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeIR(3.2, 2.2);
    this.revSend = ctx.createGain(); this.revSend.gain.value = 0.9;
    this.revSend.connect(this.reverb).connect(this.master);

    this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0.5;
    this.musicBus.connect(this.master);
    const mSend = ctx.createGain(); mSend.gain.value = 0.7;
    this.musicBus.connect(mSend).connect(this.revSend);

    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = 0.9;
    this.sfxFilter = ctx.createBiquadFilter(); this.sfxFilter.type = 'lowpass'; this.sfxFilter.frequency.value = 18000;
    this.sfxBus.connect(this.sfxFilter).connect(this.master);
    const sSend = ctx.createGain(); sSend.gain.value = 0.25;
    this.sfxFilter.connect(sSend).connect(this.revSend);

    this.ambFilter = ctx.createBiquadFilter(); this.ambFilter.type = 'lowpass'; this.ambFilter.frequency.value = 12000;
    this.ambBus = ctx.createGain(); this.ambBus.gain.value = 0.7;
    this.ambBus.connect(this.ambFilter).connect(this.master);

    this.white = this.makeNoise(4.3, 'white');
    this.brown = this.makeNoise(9.7, 'brown'); // (long enough that nobody hears it come round)

    // ambience layers
    this.surfGain = this.loop(this.brown, 'lowpass', 650, 0, this.ambBus);
    this.surfHiss = this.loop(this.white, 'bandpass', 2400, 0, this.ambBus, 0.5);
    this.windGain = this.loop(this.white, 'bandpass', 700, 0, this.ambBus, 0.4);
    this.underGain = this.loop(this.brown, 'lowpass', 220, 0, this.ambBus);
    this.rainGain = this.loop(this.white, 'bandpass', 5200, 0, this.ambBus, 0.4);

    // the water going past her: silent at a paddle, there at full speed, more in a dash, and a brighter edge in a hard turn
    this.rushGain = this.loop(this.brown, 'bandpass', 420, 0, this.sfxBus, 0.5);
    this.bankGain = this.loop(this.white, 'bandpass', 1500, 0, this.sfxBus, 0.8);

    // engine drone
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    const engF = ctx.createBiquadFilter(); engF.type = 'lowpass'; engF.frequency.value = 320;
    this.engO1 = ctx.createOscillator(); this.engO1.type = 'sawtooth'; this.engO1.frequency.value = 44;
    this.engO2 = ctx.createOscillator(); this.engO2.type = 'square'; this.engO2.frequency.value = 88.5;
    const o2g = ctx.createGain(); o2g.gain.value = 0.35;
    this.engLfo = ctx.createOscillator(); this.engLfo.frequency.value = 11;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.35;
    const engAmp = ctx.createGain(); engAmp.gain.value = 0.65;
    this.engLfo.connect(lfoG).connect(engAmp.gain);
    this.engO1.connect(engF); this.engO2.connect(o2g).connect(engF);
    engF.connect(engAmp).connect(this.engGain).connect(this.sfxBus);
    const engN = this.loop(this.brown, 'bandpass', 140, 0, this.engGain, 3);
    engN.gain.value = 0.6;

    // the four wheeler: a small one-cylinder engine that throbs, the tires in the sand, all of it from where the machine is
    this.quadPan = ctx.createStereoPanner(); this.quadPan.connect(this.sfxBus);
    this.quadGain = ctx.createGain(); this.quadGain.gain.value = 0; const qH = ctx.createBiquadFilter(); qH.type = 'highpass'; qH.frequency.value = 45; this.quadGain.connect(qH).connect(this.quadPan);
    this.quadF = ctx.createBiquadFilter(); this.quadF.type = 'lowpass'; this.quadF.frequency.value = 300; this.quadF.Q.value = 0.8;
    const qAmp = ctx.createGain(); qAmp.gain.value = 0.66; this.quadLfo = ctx.createOscillator(); this.quadLfo.type = 'triangle'; this.quadLfo.frequency.value = 17; const qL = ctx.createGain(); qL.gain.value = 0.34; this.quadLfo.connect(qL).connect(qAmp.gain);
    // (its exhaust: the bark that carries over the surf, and the only part of an engine the small speakers of a laptop can say, 250 to 1200 Hz)
    const qB = ctx.createGain(), qD = ctx.createWaveShaper(), bend2 = new Float32Array(513); for (let i = 0; i < 513; i++) bend2[i] = Math.tanh((i / 256 - 1) * 2.6); qD.curve = bend2; qB.gain.value = 1;
    this.quadO = [[1, 'sawtooth', 0.55], [2.01, 'square', 0.2], [0.5, 'triangle', 0.7]].map(([k, type, v]) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = 52 * k; g.gain.value = v; o.connect(g).connect(this.quadF); if (type !== 'triangle') g.connect(qB); o.start(); return [o, k]; });
    this.quadBark = ctx.createGain(); this.quadBark.gain.value = 0;
    this.quadHorn = [[390, 1.1, 2.2], [840, 1.4, 1.7]].map(([f, q, v]) => { const b = ctx.createBiquadFilter(), g = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = v; qB.connect(b).connect(g).connect(qD); return [b, f]; });
    qD.connect(this.quadBark).connect(qAmp); const qR = ctx.createGain(); qR.gain.value = 0.5; this.quadF.connect(qR).connect(qAmp).connect(this.quadGain); this.quadLfo.start();
    this.quadSand = this.loop(this.white, 'bandpass', 900, 0, this.quadPan, 0.5);
    this.boardGain = this.loop(this.white, 'highpass', 2600, 0, this.sfxBus, 0.4);
    this.engO1.start(); this.engO2.start(); this.engLfo.start();

    this.nextChord = ctx.currentTime + 0.5;
    this.ready = true;
  }

  resume() {
    if (!this.ctx) return;
    clearTimeout(this.restT); if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.resting) { this.resting = false; this.out.gain.cancelScheduledValues(0); this.out.gain.setTargetAtTime(1, this.ctx.currentTime, 0.04); }
  }
  // (the pause: down in a moment, and only then still. Stopped in the middle of a wave it clicks)
  rest() {
    if (!this.ctx || this.resting) return;
    this.resting = true; this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.025); clearTimeout(this.restT);
    this.restT = setTimeout(() => { if (this.resting) this.ctx.suspend(); }, 160);
  }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1); }

  // noise that can go round for ever: it is made a little too long, and what is too much is laid over the beginning, so
  // the last moment flows into the first
  makeNoise(sec, kind) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec), over = Math.floor(ctx.sampleRate * 0.3);
    const raw = new Float32Array(n + over), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0, sum = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; raw[i] = last * 3.5; } else raw[i] = w;
    }
    for (let i = 0; i < n; i++) { const k = i / over; d[i] = k < 1 ? raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k) : raw[i]; sum += d[i]; }
    for (let i = 0; i < n; i++) d[i] -= sum / n;
    return b;
  }

  makeIR(sec, decay) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  rain(k) { if (this.rainGain && k !== this.rainK) { this.rainK = k; this.rainGain.gain.setTargetAtTime(k * 0.05, this.ctx.currentTime, 0.25); } }
  loop(buffer, ftype, freq, gain, dest, q = 0.7) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter(); f.type = ftype; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(f).connect(g).connect(dest);
    src.start(0, Math.random() * buffer.duration);
    g.filt = f;
    return g;
  }

  // ------------------------------------------------------------ per frame
  update(dt, s) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    // (what has not changed is not sent again)
    const set = (param, v, tc = 0.25) => { const was = param.told; if (was !== undefined && Math.abs(v - was) <= Math.abs(v) * 0.012 + 1e-5) return; param.told = v; param.setTargetAtTime(v, t, tc); };
    const under = s.under ? 1 : 0, back = Math.pow(10, -(this.yield || 0) / 20), calm = (1 - (this.hush || 0)) * back; // (back: something is coming that has to be heard, see quad)
    // [deep] (the silence before something shows itself: world/deep*.js)
    set(this.ambFilter.frequency, under ? 420 : 14000, 0.15);
    set(this.sfxFilter.frequency, under ? 2600 : 18000, 0.15);
    set(this.surfGain.gain, ((1 - under) * s.surf * 0.9 + under * s.surf * 0.25) * back);
    set(this.surfHiss.gain, (1 - under) * s.surf * 0.12 * back);
    set(this.windGain.gain, (1 - under) * s.wind * 0.18 * back);
    set(this.underGain.gain, under * (0.45 + Math.min(0.24, s.depth * 0.004)) * calm); // (no more of it below 60 m: down there it drowned the music)
    const v = s.rush || 0, r = clamp01((v - 0.45) / 0.55) + 0.9 * clamp01((v - 1) / 0.9);
    set(this.rushGain.gain, r * TUNE.swim.rush * calm, 0.18); set(this.rushGain.filt.frequency, 300 + 420 * Math.min(1.9, v), 0.2);
    set(this.bankGain.gain, (s.bank || 0) * TUNE.swim.turn * calm, 0.12);
    set(this.engGain.gain, Math.min(1, s.engine) * 0.55, 0.1);
    set(this.engO1.frequency, 40 + s.engine * 16 + s.enginePitch * 4, 0.2);
    set(this.engO2.frequency, 81 + s.engine * 32 + s.enginePitch * 8, 0.2);
    set(this.musicBus.gain, (0.32 + this.intensity * 0.3) * calm, this.hush > 0.5 || this.yield > 0.5 ? 0.7 : 1.5);

    if (s.mood && s.mood !== this.mood) { this.mood = s.mood; this.turned = true; this.nextChord = Math.min(this.nextChord, Math.max(t + 1.2, (this.chordAt || 0) + 4)); }
    this.intensity += ((s.intensity ?? 0.4) - this.intensity) * Math.min(1, dt * 0.8);
    if (t > this.nextChord - 0.05) this.playChord(Math.max(this.nextChord, t + 0.05)); // (after a long wait it is in the past: then from here on, or all of it falls in at once)
  }

  // ------------------------------------------------------------ music
  playChord(t0) {
    const M = MOODS[this.mood] || MOODS.reef;
    const chord = M.chords[this.chordIdx % M.chords.length];
    this.chordIdx++;
    const len = M.len * (this.intensity > 0.7 ? 0.85 : 1);
    const ctx = this.ctx;
    // (every chord has a door of its own: when the mood turns, the old one is let out early, or four of them pile up)
    if (this.turned && this.chord) { this.chord.gain.setValueAtTime(1, t0); this.chord.gain.linearRampToValueAtTime(0, t0 + 2.6); }
    this.turned = false; this.chordAt = t0;
    const door = (this.chord = ctx.createGain()); door.connect(this.musicBus);
    const bright = M.bright * (0.6 + this.intensity * 0.8);
    // pad
    for (const [i, n] of chord.entries()) {
      for (const [type, det, gv] of [['triangle', -5, 0.05], ['sawtooth', 6, 0.018]]) {
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = mtof(n); o.detune.value = det + (Math.random() - 0.5) * 6;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = bright; f.Q.value = 0.4;
        const g = ctx.createGain(); g.gain.value = 0;
        const peak = gv * (i === 0 ? 1.2 : 1) * (0.7 + this.intensity * 0.5);
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 2.4);
        g.gain.setValueAtTime(peak, t0 + len);
        g.gain.linearRampToValueAtTime(0, t0 + len + 3.5);
        o.connect(f).connect(g).connect(door);
        o.start(t0); o.stop(t0 + len + 3.6);
      }
    }
    // bass
    {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = mtof(chord[0] - 12);
      const g = ctx.createGain(); g.gain.value = 0;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.09, t0 + 1.5);
      g.gain.setValueAtTime(0.09, t0 + len); g.gain.linearRampToValueAtTime(0, t0 + len + 2.5);
      o.connect(g).connect(door); o.start(t0); o.stop(t0 + len + 2.6);
    }
    // swelling strings when intensity is high
    if (this.intensity > 0.55) {
      const k = (this.intensity - 0.55) / 0.45;
      for (const n of chord.slice(1)) {
        for (const det of [-8, 8]) {
          const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n + 12); o.detune.value = det;
          const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(400, t0); f.frequency.linearRampToValueAtTime(1800 + 2000 * k, t0 + len * 0.7);
          const g = ctx.createGain(); g.gain.setValueAtTime(0, t0);
          g.gain.linearRampToValueAtTime(0.018 * k, t0 + len * 0.6); g.gain.linearRampToValueAtTime(0, t0 + len + 2);
          o.connect(f).connect(g).connect(door); o.start(t0); o.stop(t0 + len + 2.1);
        }
      }
    }
    // plucks
    const n = Math.round(len * M.density * (0.5 + this.intensity) * 1.2);
    for (let i = 0; i < n; i++) {
      const tt = t0 + 0.4 + Math.random() * (len - 0.5);
      const note = M.scale[Math.floor(Math.random() * M.scale.length)];
      this.pluck(tt, mtof(note), 0.05 + Math.random() * 0.04);
    }
    this.nextChord = t0 + len;
  }

  pluck(t, f, v) {
    const ctx = this.ctx;
    if (v > 0.12) v = 0.12 + (v - 0.12) * 0.5; // (the games ring louder than anything in the life did: half of what is over goes)
    const near = this.bells = this.bells.filter((b) => b > this.ctx.currentTime - 1), n = near.reduce((k, b) => k + (Math.abs(b - t) < 0.35), 1); near.push(t);
    if (n > 6) v *= Math.sqrt(6 / n); // (a finish, a win and a find in the same half second)
    for (const [mul, gv, type] of [[1, 1, 'sine'], [2, 0.3, 'triangle'], [3.01, 0.12, 'sine']]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f * mul;
      const g = ctx.createGain(); g.gain.value = 0; g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(v * gv, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2 / mul);
      o.connect(g).connect(this.musicBus); o.start(t); o.stop(t + 2.3);
    }
  }

  // ------------------------------------------------------------ sfx helpers
  // (closed until its moment comes: open for the one sample before it, a door let a spike of noise through. And it goes round,
  // because a hit longer than the noise is broke off in the middle)
  noiseHit(t, dur, ftype, f0, f1, vol, q = 1, dest = this.sfxBus) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.white; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = ftype; f.Q.value = q; f.frequency.automationRate = 'k-rate';
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * src.buffer.duration); src.stop(t + dur + 0.05);
  }
  tone(t, type, f0, f1, dur, vol, dest = this.sfxBus) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  // The same sound many times in one moment is one sound: the second and the third are softer, and more are not played.
  // Gives how loud it may be, 0 for not at all
  crowd(what, most = 3, span = 0.3) {
    const t = this.ctx.currentTime, h = (this.recent[what] ||= []); while (h.length && t - h[0] > span) h.shift();
    if (h.length >= most) return 0; h.push(t); return [1, 0.6, 0.45, 0.35][h.length - 1] || 0.3;
  }
  get now() { return this.ctx ? this.ctx.currentTime + this.ahead : 0; }

  // ------------------------------------------------------------ sfx
  thud(v = 1) {
    if (!this.ready) return;
    v *= this.crowd('thud'); if (!v) return;
    const t = this.now;
    this.tone(t, 'sine', 72, 30, 0.45, 0.8 * v);
    this.tone(t, 'triangle', 110, 40, 0.18, 0.35 * v);
    this.tone(t, 'triangle', 230, 95, 0.12, 0.1 * v); // (a laptop has nothing under 150 or so: this is what it can say of it)
    this.noiseHit(t, 0.25, 'lowpass', 400, 80, 0.5 * v);
  }
  gull(v = 0.5) {
    if (!this.ready) return;
    v *= this.crowd('gull', 3, 0.5); if (!v) return;
    const t = this.now;
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.22 + Math.random() * 0.05;
      const ctx = this.ctx;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(1500, tt); o.frequency.exponentialRampToValueAtTime(820, tt + 0.2);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 3;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(v * 0.25, tt + 0.03); g.gain.exponentialRampToValueAtTime(0.001, tt + 0.21);
      o.connect(f).connect(g).connect(this.sfxBus); o.start(tt); o.stop(tt + 0.25);
    }
  }
  // a gull with something to say about it: one long rising complaint, then three short ones, falling
  squawk(v = 0.5) {
    if (!this.ready) return;
    const t = this.now, ctx = this.ctx;
    [[0, 0.42, 700, 1500, 1050], [0.5, 0.13, 1350, 1500, 1000], [0.67, 0.13, 1280, 1400, 920], [0.84, 0.24, 1200, 1250, 560]].forEach(([at, d, a, b, c]) => {
      const tt = t + at, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), w = ctx.createOscillator(), wg = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(a, tt); o.frequency.exponentialRampToValueAtTime(b, tt + d * 0.4); o.frequency.exponentialRampToValueAtTime(c, tt + d);
      w.type = 'square'; w.frequency.value = 38; wg.gain.value = 90; w.connect(wg).connect(o.frequency);
      f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 2.2;
      g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(v * 0.34, tt + 0.025); g.gain.linearRampToValueAtTime(v * 0.3, tt + d * 0.6); g.gain.exponentialRampToValueAtTime(0.001, tt + d);
      o.connect(f).connect(g).connect(this.sfxBus); o.start(tt); w.start(tt); o.stop(tt + d + 0.05); w.stop(tt + d + 0.05);
    });
  }
  // something falling out of the sky at you
  whistle(v = 0.5, long = 0.8) { if (!this.ready) return; const t = this.now; this.tone(t, 'sine', 1900, 620, long, 0.07 * v); this.noiseHit(t, long, 'bandpass', 600, 2600, 0.16 * v, 1.4); }
  // face first into the beach
  flump(v = 1) { if (!this.ready) return; v *= this.crowd('flump'); if (!v) return; const t = this.now; this.tone(t, 'sine', 150, 42, 0.22, 0.55 * v); this.noiseHit(t, 0.38, 'bandpass', 1500, 380, 0.5 * v, 0.6); this.noiseHit(t + 0.1, 0.5, 'highpass', 3600, 2600, 0.09 * v); }
  // the four wheeler: how near (0: far off, 1: here), how high (1 is as it is), from the left or the right (-1..1), how near its tires are (0..1),
  // and how much of it there is to hear (less with her head under water). While it comes the surf, the wind and the music give way to it
  quad(v, pitch = 1, pan = 0, near = 0, much = 1) {
    if (!this.ready || (!v && !this.quadOn)) return; this.quadOn = v > 0; const T = TUNE.traffic.loud, t = this.ctx.currentTime, set = (p, x, k = 0.07) => p.setTargetAtTime(x, t, k);
    const up = v > 0 ? clamp01(v / T.rise) * Math.pow(10, (T.far * (1 - v) + T.here * v) / 20) * much : 0; this.yield = clamp01(v / T.rise) * T.yield * much;
    set(this.quadGain.gain, up); set(this.quadPan.pan, pan); set(this.quadF.frequency, 160 + 1500 * v * v); set(this.quadLfo.frequency, 17 * pitch); set(this.quadSand.gain, (0.12 * v * v + near * near * 0.5) * much);
    set(this.quadBark.gain, T.bark); for (const [b, f] of this.quadHorn) set(b.frequency, f * (0.86 + 0.14 * v) * pitch);
    for (const [o, k] of this.quadO) set(o.frequency, 52 * k * pitch);
  }
  // a board on a film of water
  hiss(v) { if (!this.ready || (!v && !this.boardOn)) return; this.boardOn = v > 0; this.boardGain.gain.setTargetAtTime(v * 0.22, this.ctx.currentTime, 0.08); }
  // a bare foot of somebody large, heard through the sand
  thump(v = 1) { if (!this.ready) return; const t = this.now; this.tone(t, 'sine', 74, 34, 0.16, 0.6 * v); this.noiseHit(t, 0.09, 'lowpass', 520, 160, 0.3 * v); }
  // (and its slap on wet sand, which is what the small speakers of a laptop can say of it)
  slap(v = 1) { if (!this.ready) return; this.thump(v); this.noiseHit(this.now, 0.12, 'bandpass', 820, 360, 3 * v, 0.6); }
  // a wing hauling air, close by
  wing(v = 0.6) { if (!this.ready) return; const t = this.now; this.noiseHit(t, 0.2, 'bandpass', 520, 210, 0.26 * v, 0.9); this.tone(t, 'sine', 120, 70, 0.14, 0.12 * v); }
  // a cork coming out, and a little slide up after it (k: how far through the wriggle she is)
  pop(v = 1) { if (!this.ready) return; const t = this.now; this.tone(t, 'sine', 260, 1150, 0.085, 0.45 * v); this.noiseHit(t, 0.05, 'highpass', 1800, 1200, 0.2 * v); [74, 81, 86].forEach((n, i) => this.pluck(t + 0.09 + i * 0.07, mtof(n), 0.1 * v)); }
  wriggle(k = 0) { if (!this.ready) return; const t = this.now; this.tone(t, 'triangle', 420 + k * 260, 760 + k * 420, 0.1, 0.22); this.tone(t + 0.09, 'triangle', 700 + k * 380, 480 + k * 260, 0.09, 0.16); this.noiseHit(t, 0.16, 'bandpass', 1200, 700, 0.22, 0.8); }
  // shell on its back, legs in the air: a hollow knock and a rattle that runs down
  topple(v = 1) { if (!this.ready) return; const t = this.now; this.tone(t + 0.32, 'triangle', 520, 300, 0.09, 0.4 * v); this.tone(t + 0.44, 'triangle', 430, 260, 0.08, 0.22 * v); for (let i = 0; i < 11; i++) this.noiseHit(t + 0.5 + i * 0.09 + i * i * 0.004, 0.025, 'highpass', 3300, 2800, 0.16 * v); }
  crab() {
    if (!this.ready) return;
    const t = this.now, v = this.crowd('crab'); if (!v) return;
    for (let i = 0; i < 6; i++) this.noiseHit(t + i * 0.05, 0.03, 'bandpass', 3400, 2900, 0.42 * v, 0.6); // (a rattle of dry legs. It had two thirds of itself above 8 kHz, where it only hissed)
  }
  splash(v = 1) {
    if (!this.ready) return;
    v *= this.crowd('splash'); if (!v) return;
    const t = this.now;
    this.noiseHit(t, 0.9, 'bandpass', 2500, 300, 0.7 * v, 0.8);
    this.noiseHit(t, 0.4, 'lowpass', 900, 100, 0.5 * v);
    for (let i = 0; i < 5; i++) this.bubble(t + 0.2 + Math.random() * 0.5, 0.15);
  }
  bubble(t = this.now, v = 0.2) {
    if (!this.ready) return;
    this.tone(t, 'sine', 300 + Math.random() * 300, 900 + Math.random() * 700, 0.07, v);
  }
  chomp(quality) {
    if (!this.ready) return;
    const t = this.now, v = this.crowd('chomp'); if (!v) return;
    this.noiseHit(t, 0.08, 'bandpass', 1400, 600, 0.45 * v, 2);
    this.tone(t, 'sine', 180, 90, 0.1, 0.35 * v);
    if (quality > 0.7) { this.tone(t + 0.06, 'sine', 988, 990, 0.35, 0.12 * v); this.tone(t + 0.12, 'sine', 1480, 1482, 0.4, 0.1 * v); }
    else if (quality > 0.2) this.tone(t + 0.06, 'sine', 740, 742, 0.3, 0.08 * v);
    else this.tone(t + 0.06, 'square', 140, 110, 0.35, 0.08 * v);
  }
  pickup() {
    if (!this.ready) return;
    const t = this.now, v = this.crowd('pickup'); if (!v) return;
    [74, 78, 81, 86].forEach((n, i) => this.pluck(t + i * 0.08, mtof(n), 0.12 * v));
  }
  hurt() {
    if (!this.ready) return;
    const t = this.now;
    this.tone(t, 'sine', 120, 40, 0.4, 0.8);
    this.noiseHit(t, 0.3, 'lowpass', 1200, 200, 0.5);
  }
  stroke(v = 0.5) {
    if (!this.ready) return;
    this.noiseHit(this.now, 0.35, 'bandpass', 260, 700, 0.16 * v, 0.9); // (it was 30 dB under the water around her: nobody can have heard it)
  }
  dash() {
    if (!this.ready) return;
    const t = this.now, v = this.crowd('dash', 2); if (!v) return;
    this.noiseHit(t, 0.5, 'bandpass', 300, 2200, 0.5 * v, 1.2);
    this.tone(t, 'sine', 92, 38, 0.24, 0.3 * v);
    for (let i = 0; i < 4; i++) this.bubble(t + 0.05 + i * 0.06, 0.12);
  }
  // the next dash is ready: the smallest of ticks
  ready_() { if (!this.ready) return; const t = this.now; this.tone(t, 'sine', 880, 1180, 0.06, 0.035); }
  crack() {
    if (!this.ready) return;
    const t = this.now;
    this.noiseHit(t, 0.06, 'highpass', 2500, 2000, 0.5);
    this.tone(t, 'triangle', 1800, 900, 0.05, 0.15);
  }
  chirp() {
    if (!this.ready) return;
    const t = this.now;
    this.tone(t, 'sine', 2200, 3000, 0.08, 0.06);
    this.tone(t + 0.1, 'sine', 2400, 3300, 0.08, 0.05);
  }
  dig() {
    if (!this.ready) return;
    const v = this.crowd('dig', 3, 0.2); if (v) this.noiseHit(this.now, 0.35, 'bandpass', 900, 500, 0.35 * v, 0.8);
  }
  // the egg tooth going through leather: a dry tick, lower every time, and the rip after it (k 0 to 1). far: from the egg beside hers
  slit(k = 0, far = false) {
    if (!this.ready) return; const t = this.now, v = far ? 0.3 : 1;
    this.tone(t, 'triangle', 980 - 520 * k, 380 - 190 * k, 0.045, 0.2 * v); this.noiseHit(t, 0.05, far ? 'lowpass' : 'bandpass', far ? 700 : 2700 - 1300 * k, 500, 0.5 * v, 1.6);
    if (!far) { this.noiseHit(t + 0.03, 0.13 + 0.12 * k, 'bandpass', 1900 - 700 * k, 3300 - 900 * k, 0.26, 1.1); this.tone(t, 'sine', 88, 46, 0.12, 0.3); }
  }
  // a flap of the shell giving way
  flap(v = 1) { if (!this.ready) return; const t = this.now; this.noiseHit(t, 0.32, 'bandpass', 700, 1700, 0.3 * v, 0.7); this.tone(t, 'sine', 130, 62, 0.2, 0.22 * v); }
  egg() {
    if (!this.ready) return;
    const t = this.now;
    this.tone(t, 'sine', 520, 380, 0.15, 0.15);
    this.pluck(t + 0.02, mtof(81 + [0, 2, 4, 7, 9][Math.floor(Math.random() * 5)]), 0.03);
  }
  wave(v = 1) {
    if (!this.ready) return;
    const t = this.now;
    this.noiseHit(t, 2.2, 'lowpass', 3500, 300, 0.6 * v, 0.5);
    this.noiseHit(t + 0.1, 1.6, 'bandpass', 1500, 400, 0.3 * v, 0.6);
  }
  whale() {
    if (!this.ready) return;
    const ctx = this.ctx, t = this.now;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(160, t); o.frequency.linearRampToValueAtTime(260, t + 1.4); o.frequency.linearRampToValueAtTime(140, t + 3.2);
    const vib = ctx.createOscillator(); vib.frequency.value = 5; const vg = ctx.createGain(); vg.gain.value = 6;
    vib.connect(vg).connect(o.frequency);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.8); g.gain.linearRampToValueAtTime(0, t + 3.4);
    o.connect(g).connect(this.revSend); o.connect(g).connect(this.musicBus);
    o.start(t); vib.start(t); o.stop(t + 3.5); vib.stop(t + 3.5);
  }
  dolphin(v = 0.5) {
    if (!this.ready) return;
    const ctx = this.ctx, t = this.now;
    // a rising, warbling whistle followed by a click train
    const o = ctx.createOscillator(); o.type = 'sine';
    const f0 = 3800 + Math.random() * 1500;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * 1.7, t + 0.35);
    o.frequency.linearRampToValueAtTime(f0 * 1.2, t + 0.6);
    const vib = ctx.createOscillator(); vib.frequency.value = 18; const vg = ctx.createGain(); vg.gain.value = 180;
    vib.connect(vg).connect(o.frequency);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06 * v, t + 0.05); g.gain.linearRampToValueAtTime(0, t + 0.65);
    o.connect(g).connect(this.sfxBus);
    o.start(t); vib.start(t); o.stop(t + 0.7); vib.stop(t + 0.7);
    for (let i = 0; i < 10; i++) this.noiseHit(t + 0.75 + i * 0.035, 0.01, 'highpass', 5000, 4500, 0.12 * v);
  }
  heartbeat(v = 1) {
    if (!this.ready) return;
    const t = this.now;
    this.tone(t, 'sine', 60, 40, 0.15, 0.5 * v);
    this.tone(t + 0.22, 'sine', 55, 38, 0.15, 0.35 * v);
    this.knock(t, 0.5 * v); this.knock(t + 0.22, 0.35 * v);
  }
  // the part of a heartbeat that a laptop can say: its speakers have next to nothing under 150 or so, and the warning that
  // her air is running out was not to be heard on one at all. Soft enough that headphones only make it rounder
  knock(t, v) {
    this.tone(t, 'triangle', 190, 105, 0.1, 0.34 * v);
    this.noiseHit(t, 0.07, 'lowpass', 620, 240, 0.3 * v, 0.7);
  }
  // one note of the wreck's five-note scale (0 lowest): a small bell with a long soft tail.
  // Everything that rings down there uses this, so any order of notes is in tune.
  note(k, v = 0.18) {
    if (!this.ready) return;
    const t = this.now, f = mtof([62, 64, 66, 69, 71][Math.max(0, Math.min(4, k | 0))]);
    this.pluck(t, f, v * 0.55);
    this.pluck(t + 0.004, f * 2, v * 0.22);
    this.tone(t, 'sine', f * 4.02, f * 4, 0.9, v * 0.05, this.musicBus);
  }
  chime() {
    if (!this.ready) return;
    const t = this.now;
    [62, 69, 74, 78].forEach((n, i) => this.pluck(t + i * 0.18, mtof(n), 0.08));
  }
  swell() {
    if (!this.ready) return;
    const t = this.now;
    this.noiseHit(t, 3.5, 'bandpass', 200, 1800, 0.2, 0.7);
  }
}
