// The way in through the breakers, to the beach she was born on. She is heavy with eggs and slow: only a wave makes her fast. It takes her when
// it comes up behind her while she swims for the beach (as it takes a hatchling, player/shore.js), and then it breaks along its crest. Just ahead
// of the foam lies the best of it, a bright strip she keeps to with A and D: there the sea carries her, and what she saves of her strength goes
// into her eggs (play/clutch.js). The foam over her only rolls her round. She may also just swim in, or swim out again for one more.
// Two on one wave break it at the same place. Numbers: tune/life.js, surfIn. Run by chapters/nesting.js
import { Shore } from '../player/shore.js';
import { WAVE, surfaceHeight, surfWave, surfEnvelope, crestOffset } from '../world/water.js';
import { isBig } from '../world/shoreline.js';
import { rand, clamp, damp, dampAngle, lerp, smoothstep, wrapAngle } from '../core/util.js';
import { TUNE } from '../tuning.js';

const T = TUNE.surfIn;
// where the crest with this number is, at x and at this time
const crestAt = (n, x, t) => n * WAVE.L + WAVE.c * t - crestOffset(x);
// Where she begins (z): out there, but just so far that the first wave is behind her when she comes to where they are worth riding
export function startZ(x, t) {
  let best = T.at[2], miss = 1e9;
  for (let z = T.at[2] - 9; z <= T.at[2] + 9; z += 0.25) { const m = Math.abs(z + (surfWave(x, z, t).u * WAVE.L * T.top) / (WAVE.c - T.top) - T.first); if (m < miss) { miss = m; best = z; } }
  return best;
}
// Where a wave breaks: the foam runs along the crest from x0 toward d. c: { n, x0, d, t0, v }, plain numbers, the same in both windows
export function curlX(c, t) { const s = Math.max(0, t - c.t0); return c.x0 + c.d * c.v * (s * 0.55 + 0.45 * s * s / (s + 1.6) + 0.5 * Math.sin(s * 0.9 + c.n) - 0.5 * Math.sin(c.n)); }

export class SurfIn {
  constructor(chapter) { this.C = chapter; this.game = chapter.game; this.on = false; }

  begin() {
    const G = this.game, P = G.player, S = P.shore ||= new Shore(P);
    this.on = true; this.count = 0; this.energy = T.from; this.curl = null; this.theirs = null; this.sum = 0; this.idle = 0; this.was = null; this.toldBig = null; this.noteT = 0; this.farT = 0;
    // (the shore knows the hatchling's years by their number: here it is told of these two as well)
    this.lend(P);
    if (P.shore.wave) P.shore.wave = null;
    const W = G.parts.comb && G.parts.comb.waves; if (W) { this.waves = W; W.reset(); W.update = () => {}; } // (what a hatchling does among the waves, a grown one does here)
    P.mod = T.top / 8; G.ui.calm = true; // (what lives here is told of when she is through the waves)
    document.getElementById('tips').classList.add('sea'); this.meter(true);
  }
  // her shore, and the other one's in this window
  lend(P) {
    const S = P.shore ||= new Shore(P), U = this; if (S.lent) return; S.lent = true;
    S.zone = function () { const G = U.game, p = this.P; return U.on && G.state === 'play' && p.pos.z > -60 && p.pos.z < 16 && (p.mode === 'land' || p.mode === 'swim' || p.mode === 'air'); };
    // (as heavy as she is she swims until there is hardly half of her in the water, and does not stand up on the bar between two waves)
    S.before = function (dt, I) { const W = TUNE.shore.wade, a = W.out, b = W.outSea; W.out = this.P.pos.z < -16 ? 0.16 : T.out; W.outSea = 0.16; try { Shore.prototype.before.call(this, dt, I); } finally { W.out = a; W.outSea = b; } };
    S.ride1 = (dt, I) => this.ride(dt, I);
    (this.lentTo ||= []).push(S);
  }
  end() {
    if (!this.on) return; this.on = false; const P = this.game.player;
    for (const S of this.lentTo || []) { delete S.zone; delete S.before; delete S.ride1; delete S.lent; S.wave = null; S.pull = 0; } this.lentTo = [];
    if (this.waves) { delete this.waves.update; this.waves.reset(); this.waves = null; }
    P.mod = 1; this.word(''); this.game.ui.calm = false; document.getElementById('tips').classList.remove('sea'); this.strip(null); this.meter(false); this.game.stats.energy = +this.energy.toFixed(3);
  }

  // the thin line that says what the waves are good for
  meter(on) {
    this.el ||= (() => { const e = document.createElement('div'); e.className = 'surf-strength'; e.innerHTML = '<span>Strength for the nest</span><i><b></b></i>'; document.body.append(e); this.bar = e.querySelector('b'); return e; })();
    if (!on) { this.el.classList.remove('on'); const e = this.el; setTimeout(() => e.remove(), 900); this.el = null; return; }
    this.shown = this.told = undefined; this.tell(true);
  }

  tell(show) {
    if (show !== this.shown) { this.shown = show; this.el.classList.toggle('on', show); }
    const w = Math.round(this.energy * 100); if (w !== this.told) { this.told = w; this.bar.style.width = `${w}%`; }
  }

  hear(k, d, from) { if (k === 'curl' && from !== null && Number.isFinite(d.x0 + d.t0 + d.v + d.n)) this.theirs = { n: d.n, x0: d.x0, d: d.d < 0 ? -1 : 1, t0: d.t0, v: clamp(d.v, 0.5, 5), at: this.game.time }; }

  update(dt) {
    if (!this.on) return;
    const G = this.game, P = G.player, S = P.shore, I = G.input, t = G.time, { x, z } = P.pos, C = G.coop, Q = C && C.on ? C.partner : null;
    if (Q && !Q.away) this.lend(Q);
    this.tell(P.mode === 'swim' && z < -6 && !G.ui.hush); G.stats.energy = +this.energy.toFixed(3);
    if (this.said && (!S.wave || S.wave.t > 5.5)) this.word('');
    if (this.w && S.wave !== this.w) { const w = this.w, c = this.curl; this.w = this.curl = null; this.strip(null); if (c) this.best(w, true); } // (it laid her down on the sand)
    if (P.mode !== 'swim' || z > -3) { this.drop(); this.strip(null); S.pull = 0; return; }
    const { n, u } = surfWave(x, z, t), env = surfEnvelope(z), sunk = (S.level.y - P.pos.y) / P.size, W = S.wave;
    // the big one of each set is called out while there is time to turn round for it, and when it really comes: in four seconds it is at her. (A share of the way was ten seconds for somebody who swam from it)
    const eta = (u * WAVE.L) / Math.max(0.8, WAVE.c - P.vel.z); if (isBig(n) && !W && z < -20 && this.toldBig !== n && eta < 4 && eta > 1 && surfEnvelope(z + P.vel.z * eta) > T.real) { this.toldBig = n; G.ui.toast('The big one is coming', 'gold'); this.hiss(1); }
    // (A and D steer along the wave. Held on when it has let go of her, or pressed a moment too late, they turned her away from the beach: until the key is let go, she swims on for it)
    const key = I.left || I.right; if (W) this.after = 1.6; else { this.after = Math.max(0, (this.after || 0) - dt); if (!key) this.late = false; else if (this.after > 0) this.late = true; if (this.late && (P.lookedT ?? 9) > 0.3) P.aimYaw = dampAngle(this.aim ?? 0, 0, 2.5, dt); } this.aim = P.aimYaw;
    if (W && !this.curl) { if (I.back || S.dive || W.idle > 1.6) { S.wave = this.w = null; return; } if (env < T.real) { P.vel.y += dt * T.lift * clamp(sunk - 0.15, 0, 1); return; } this.stands(W, t); } // (it lifts her as it comes: left where she swam she was so deep under its crest that the lens went down with her)
    if (W) { this.riding(dt, W, env, Q); return; }
    this.strip(null);
    // it takes her if she swims for the beach as it comes; and the water before it draws her toward it a little first
    // (whoever does nothing at all is carried in by the sea)
    this.idle = I.forward || I.back || I.left || I.right || I.dive ? 0 : this.idle + dt; const lazy = this.idle > 9;
    // (only near the surface: from under water she comes up by herself first, if she swims for the beach and does not want to go down)
    const along = Math.cos(P.yaw), ahead = along > 0.75 && (P.pushing || I.forward || lazy) && !S.dive && !I.dive && z < -14 && S.tumT <= 0, home = ahead && sunk < T.near && env > 0.3;
    if (ahead && sunk > T.near * 0.7 && P.aimPitch > -0.5) P.vel.y += dt * T.lift * clamp(sunk - T.near * 0.7, 0, 1);
    if (home && u < T.catch && this.gone !== n) { this.take(n); return; }
    S.pull = lazy ? -1.7 : home && u < T.far ? T.draw : 0; if (lazy && z < -58) P.vel.z += dt * 2.2;
    if (home && u < 0.24 && this.hissed !== n) { this.hissed = n; this.hiss(isBig(n) ? 1 : 0.8); }
  }

  // (how far ahead of the foam she is, and which key takes her further: for the robots that play the game)
  get ahead() { const c = this.curl; return c && this.w ? c.d * (this.game.player.pos.x - curlX(c, this.game.time)) : null; }
  get away() { return this.curl && this.curl.d > 0 ? 'KeyA' : 'KeyD'; }

  // on it
  take(n) { const P = this.game.player, S = P.shore; S.wave = { n, z0: P.pos.z, x0: P.pos.x, t: 0, side: 0, foam: 0, v: Math.max(P.vel.z, 2), good: 0 }; this.w = S.wave; this.gone = n; S.pull = 0; this.curl = null; }
  // And here it stands up under her, and begins to break. (Out where it is hardly a swell she was told that she was on it, and saw flat water)
  stands(W, t) {
    const G = this.game, P = G.player, O = this.theirs, x = P.pos.x, n = W.n; this.count++; W.z0 = P.pos.z; W.x0 = x; W.t = W.idle = 0;
    // (on the wave the other one is on it breaks where it breaks for her)
    if (O && O.n === n && t - O.at < 14 && Math.abs(x - curlX(O, t)) < 15) this.curl = { ...O };
    else {
      const d = Math.abs(x) > 13 ? (x > 0 ? -1 : 1) : (n & 1 ? 1 : -1);
      this.curl = { n, x0: +(x - d * (T.lead + (this.count < 2 ? T.ease : 0))).toFixed(2), d, t0: +t.toFixed(2), v: +(lerp(T.pace[0], T.pace[1], clamp((this.count - 1) / 4, 0, 1)) * (isBig(n) ? 1.15 : 1)).toFixed(2) };
    }
    this.C.say('curl', this.curl); this.noteT = 0.4; this.step = 0; this.farT = 0;
    G.audio.swell(); G.audio.splash(0.6); G.particles.splash.burst(P.pos, 40, 2.6, 0.9, 0.09, null, 2.2);
    const way = this.curl.d > 0 ? 'A' : 'D';
    if (this.count <= 2) { G.ui.toast('She is on it!', 'good'); this.word(`Hold ${way} and stay ahead of the foam`); }
  }

  // The one line that matters stands large where every other thing to do is said, for as long as it takes to read and do it. (It was a small note among the small notes, gone in two seconds)
  word(text) { const U = this.game.ui; if (text) { this.said = text; U.prompt(text); } else if (this.said) { if (U.promptText === this.said) U.prompt(''); this.said = null; } }

  // how it carries her (in place of the hatchling's ride1, called by the player as she moves): a little way down the face, at its own pace, and
  // along it as she steers. Her view steers as well, and swings back
  ride(dt, I) {
    const P = this.game.player, W = P.shore.wave, { u } = surfWave(P.pos.x, P.pos.z, this.game.time), off = u > 0.5 ? u - 1 : u;
    W.v = damp(W.v, clamp(WAVE.c - (off - T.face) * WAVE.L * 1.7, 2.5, 8.5), 6, dt);
    const key = (I.left ? 1 : 0) - (I.right ? 1 : 0), look = (P.lookedT ?? 9) < 0.5 ? clamp(wrapAngle(P.aimYaw) / 0.5, -1, 1) : 0;
    W.side = damp(W.side, key || look, 4.2, dt);
    let vx = W.side * T.slide;
    // (ahead of the foam the wave takes her along, and the farther out on its shoulder the less: whoever holds the key she was told stays in the
    // best of it. At her full pace she had run away from the wave two seconds after "hold A")
    const c = this.curl; if (c && vx * c.d > 0) { const t = this.game.time, pace = (curlX(c, t + 0.1) - curlX(c, t)) * 10 * c.d, d = c.d * (P.pos.x - curlX(c, t)); vx = c.d * Math.min(vx * c.d, Math.max(0, pace + (T.best - d) * 1.8)); }
    P.pos.z += (W.v - P.vel.z) * dt; P.pos.x += (vx - P.vel.x) * dt; P.vel.z = W.v; P.vel.x = vx;
    const k = 1 - Math.exp(-3.4 * dt), to = W.side * 0.62; P.yaw += wrapAngle(to - P.yaw) * k; if (!look) P.aimYaw += wrapAngle(to * 0.6 - P.aimYaw) * k; P.yawRate *= 1 - k;
    P.roll = damp(P.roll, -W.side * 0.34, 4, dt);
    W.idle = I.forward || key || this.idle > 9 ? 0 : (W.idle || 0) + dt;
  }

  riding(dt, W, env, Q) {
    const G = this.game, P = G.player, S = P.shore, I = G.input, t = G.time, c = this.curl, X = G.particles, cx = curlX(c, t), d = c.d * (P.pos.x - cx); W.t += dt;
    this.strip(c, cx, env);
    this.foam(c, cx, env, dt, t);
    // spray off her shoulders, a rushing in the ears
    W.foam += dt * 40 * env; while (W.foam > 1) { W.foam--; const s = Math.random() < 0.5 ? -1 : 1, cy = Math.cos(P.yaw), q = Math.sin(P.yaw), k = P.size * rand(0.35, 0.6) * s; X.splash.spawn(P.pos.x + cy * k, P.pos.y + rand(0, 0.15), P.pos.z - q * k + rand(-0.4, 0.5), cy * s * rand(0.5, 2.4) + q * 2, rand(1, 2.6), rand(2.6, 5), rand(0.35, 0.8), rand(0.04, 0.11)); }
    if ((W.rush = (W.rush ?? 0) - dt) <= 0 && G.audio.ready) { W.rush = 0.24; G.audio.noiseHit(G.audio.now, 0.5, 'bandpass', 520, 900, 0.1 * env, 0.6); }
    if (I.back || S.dive || (W.idle > 1.6)) { this.drop(true); return; }
    if (env < 0.2 || P.pos.z > -5) { this.drop(true); return; }
    if (W.t < 0.8) return;
    // under the lip, in the best of it, or out on the flat shoulder of the wave
    if (d < -0.5) { this.roll(); return; }
    const good = d < T.wide, by = Q && !Q.away && Q.mode === 'swim' && this.theirs && this.theirs.n === c.n && t - this.theirs.at < 14 && Math.hypot(Q.pos.x - P.pos.x, Q.pos.z - P.pos.z) < T.together;
    W.beside = by && Math.hypot(Q.pos.x - P.pos.x, Q.pos.z - P.pos.z) < 5 ? Q.pos : null;
    if (by && !W.pair) { W.pair = true; G.ui.toast('Together', 'good'); [0, 2, 4].forEach((k, i) => G.later(i * 0.06, () => G.audio.note(k, 0.24))); }
    if (good) {
      this.farT = 0; W.good += dt; this.sum += dt; const k = (isBig(c.n) ? 2 : 1) * (by ? 2 : 1); this.energy = Math.min(1, this.energy + T.gain * k * dt);
      if ((this.noteT -= dt) <= 0) { this.noteT = 1; G.audio.note(Math.min(9, this.step++), 0.2); }
      if (this.curl && Math.random() < dt * 14) X.glow.spawn(P.pos.x + rand(-0.8, 0.8), P.pos.y + 0.1, P.pos.z - rand(0, 1), 0, 0.5, 2, 0.8, rand(0.05, 0.1), { r: 0.5, g: 1, b: 0.9 });
    } else if (d > T.lost && W.t > 5) { this.farT += dt; if (this.farT > 1.3) { G.ui.toast('She ran away from it, and it let her go', 'meh'); this.drop(true); } } else this.farT = 0;
  }

  // the lip comes over: round and round, and never hurt
  roll() {
    const G = this.game, P = G.player, S = P.shore; const W = S.wave; S.wave = this.w = null; this.strip(null);
    S.tumble(this.curl.d > 0 ? -1 : 1); this.tumbles = (this.tumbles || 0) + 1; if (this.tumbles > 1) this.energy = Math.max(0, this.energy - T.lose);
    G.audio.splash(0.8); G.rig.shake(0.05); G.particles.bubbles.burst(P.pos, 50, 3, 1.2, 0.09); G.particles.splash.burst(P.pos, 60, 3.4, 1, 0.1, null, 2.6);
    G.ui.toast('The wave has her', 'meh'); this.best(W); this.curl = null; this.fell = (this.fell || 0) + 1;
  }
  // off it, by herself
  drop(said) { const S = this.game.player.shore, W = S.wave; if (!W) return; if (this.game.player.pos.z < -16) this.fell = (this.fell || 0) + 1; S.wave = this.w = null; this.strip(null); if (said) this.best(W, true); this.curl = null; }
  best(W, said) {
    const G = this.game, s = Math.round(W.good), far = Math.round(Math.hypot(G.player.pos.z - W.z0, G.player.pos.x - W.x0) / G.player.size); G.stats.surfed = Math.max(G.stats.surfed || 0, s);
    if (said && far > 3) { G.ui.toast(s >= 6 ? `What a ride · ${far} lengths` : `Rode it in · ${far} lengths`, s >= 3 ? 'gold' : 'good'); G.audio.note(2, 0.24); G.later(0.1, () => G.audio.note(4, 0.24)); }
  }
  hiss(v) { const A = this.game.audio; if (!A || !A.ready) return; A.noiseHit(A.now, 1.4, 'highpass', 2200, 4600, 0.05 * v, 0.6); A.noiseHit(A.now + 0.3, 1.3, 'bandpass', 380, 760, 0.11 * v, 0.7); }

  // the white of the breaking crest, from the curl back along the wave
  foam(c, cx, env, dt, t) {
    const X = this.game.particles.splash; this.white = (this.white || 0) + dt * 150 * env;
    while (this.white > 1) {
      this.white--; const back = Math.pow(Math.random(), 1.6) * 9, x = cx - c.d * back + rand(-0.3, 0.3), z = crestAt(c.n, x, t) + rand(-0.7, 0.7) * (1 + back * 0.12), y = surfaceHeight(x, z, t), lip = 1 - back / 9;
      X.spawn(x, y + rand(0, 0.35) * lip, z, c.d * rand(0, 1.6), rand(0.3, 2.4) * (0.35 + lip), WAVE.c * rand(0.75, 1.1), rand(0.4, 1), rand(0.05, 0.17));
    }
  }
  // the bright strip on the face just ahead of the foam (made behind the title: creatures/patrol.js)
  strip(c, cx, env) { const M = this.game.parts.patrol && this.game.parts.patrol.face; if (M) M.lay(c, cx, env, this.game.time, T.wide); }
}
export { crestAt };
