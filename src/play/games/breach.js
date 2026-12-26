// Breach contest: down through a ring, up through the surface, and as many flips as will fit before the water comes
// back. Three pelicans on a channel marker judge it, each one thing: how high, how many turns, how clean she went in.
// The other turtle floats in the front row and has to hold up a score before the birds show theirs. As mean as she
// likes, but further than four from their average and she is caught: her score is thrown out and the leaper is paid.
//
// Who decides what. The leaper's own window flies her and measures the leap; the watcher's own window says what she
// voted, what she called and whether her mullet hit. The lead only says when the boards turn and whose turn it is
// (pack), and adds up. Everything else is worked out alike in both from those few numbers.
import * as THREE from 'three';
import { BREACH as T } from '../tune.js';
import { BreachSet } from '../breachSet.js';
import { surfaceHeight } from '../../world/water.js';
import { clamp, damp, lerp, smoothstep, wrapAngle, TAU } from '../../core/util.js';

const DEG = 180 / Math.PI, HALF = Math.PI / 2;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();
// a leap as it goes over the wire: height, flips, which way (1 back, -1 forward), degrees off, kind, who got soaked, where
const H = 0, FL = 1, DIR = 2, OFF = 3, KIND = 4, WET = 5, X = 6, Z = 7;
const NONE = -1, CLEAN = 1, BELLY = 2, BACK = 3, TAIL = 4; // kinds
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];

// what a watcher may ask for in the last round (one of each row is offered)
const CALLS = [
  { t: 'Two backflips', say: 'two backflips', ok: (L) => L[FL] >= 2 && L[DIR] > 0 },
  { t: 'Three flips', say: 'three flips', ok: (L) => L[FL] >= 3 },
  { t: 'A belly flop', say: 'a belly flop', flop: true, ok: (L) => L[KIND] === BELLY },
  { t: 'Soak me', say: 'to be soaked', flop: true, ok: (L) => L[WET] === 1 },
  { t: 'No splash at all', say: 'no splash at all', ok: (L) => L[KIND] === CLEAN && L[OFF] <= 18 },
  { t: 'One lazy backflip', say: 'one lazy backflip', ok: (L) => L[FL] === 1 && L[DIR] > 0 && L[KIND] === CLEAN },
];

const trickOf = (L) => (L[FL] > 0 ? (L[DIR] > 0 ? 'b' : 'f') + Math.min(4, L[FL]) : L[KIND] === BELLY ? 'belly' : L[KIND] === BACK ? 'back' : L[KIND] === TAIL ? 'tail' : 'swan');
const trickName = (k) => ({ belly: 'belly flop', back: 'back flop', tail: 'tail first', swan: 'swan dive' }[k] || `${COUNT[+k[1]].toLowerCase()} ${k[0] === 'b' ? 'back' : 'front '}flip${k[1] > 1 ? 's' : ''}`);

// what the judges saw, in plain words
function words(L) {
  if (L[KIND] === NONE) return 'No leap at all';
  const out = [], n = L[FL], k = L[KIND];
  if (L[H] > 8.9) out.push('sky high'); else if (L[H] < 3.6) out.push('barely out of the water');
  if (n > 0) out.push(`${COUNT[Math.min(5, n)].toLowerCase()} ${L[DIR] > 0 ? 'back' : ''}flip${n > 1 ? 's' : ''}`); else if (k === CLEAN) out.push('a swan dive');
  out.push(L[WET] === 1 ? 'cannonball' : L[WET] ? 'judges soaked' : k === BELLY ? 'belly flop' : k === BACK ? 'flat on the back' : k === TAIL ? 'tail first' : L[OFF] <= 14 ? 'not a ripple' : L[OFF] <= 32 ? 'clean entry' : 'crooked entry');
  const s = out.join(', ');
  return s[0].toUpperCase() + s.slice(1);
}

// how much water flies as she goes in (0: hardly a drop, 1.55: flat on her belly), and what that sounds like
const flatIn = (L) => L[KIND] === BELLY || L[KIND] === BACK;
const waterOf = (L) => (flatIn(L) ? 1.55 : L[KIND] === TAIL ? 0.85 : lerp(0.05, 0.75, smoothstep(12, T.flop[0], L[OFF])));
const soundOf = (L) => (flatIn(L) ? 'slap' : waterOf(L) < 0.25 ? 'plip' : 'splash');

// The three birds: each gives 1 to 10 for one thing
export function pelicans(L, call) {
  if (L[KIND] === NONE) return [0, 0, 0];
  const h = Math.round(clamp(1 + 9 * (L[H] - T.high[0]) / (T.high[1] - T.high[0]), 1, 10));
  const f = T.turns[Math.min(4, L[FL])];
  let e = Math.round(clamp(10 - 9 * (L[OFF] - T.clean) / (T.flat - T.clean), 1, 10));
  if (call && call.flop && call.ok(L)) e = 10; // (she was asked to)
  return [h, f, e];
}
// Everything about a leap's points. vote: 1 to 10, or 0 when nobody (or nobody awake) held one up
export function judge(L, vote, { call = null, seen = false, pair = true } = {}) {
  const P = pelicans(L, call), sum = P[0] + P[1] + P[2], avg = sum / 3, r = { P, sum, avg, vote, how: 'alone', fourth: 0, wet: 0, four: 0, mult: 1, seen: false, called: false, pts: 0 };
  if (L[KIND] === NONE) { r.how = 'none'; return r; }
  if (pair) {
    const gap = vote - avg;
    if (!vote) { r.how = 'dozed'; r.fourth = Math.round(avg); } else if (gap < -T.near - 1e-6) { r.how = 'robbed'; r.fourth = Math.min(T.most, Math.round(avg) + Math.round(-gap)); } else if (gap > T.near + 1e-6) { r.how = 'bribe'; r.fourth = Math.round(avg); } else { r.how = 'fair'; r.fourth = vote; }
  }
  if (L[WET]) r.wet = T.soak;
  if (L[FL] >= 4 && L[KIND] === CLEAN) r.four = T.four;
  if (call && call.ok(L)) { r.called = true; r.mult = 2; } else if (seen) { r.seen = true; r.mult = 0.5; }
  r.pts = Math.ceil((sum + r.fourth + r.wet + r.four) * r.mult);
  return r;
}

const css = `
body[data-game="breach"] #mDash { display: none; }
body[data-game="breach"] .play-call { text-shadow: 0 1px 3px rgba(0,22,36,0.55), 0 2px 22px rgba(0,22,36,0.7); }
body.breach-show .play-call { top: max(8.6vh, 68px); }
.breach-ui { position: absolute; inset: 0; pointer-events: none; }
.breach-hint { padding: 7px 16px; border-radius: 22px; background: rgba(5,24,34,0.42); }
.play-key:has(.breach-hint) { padding: 0; background: none; } .play-key .breach-hint:not(.now) { display: block; background: rgba(5,25,35,0.58); } /* (one pill, not one inside the other) */
.breach-hint.now { padding: 9px 20px; font-size: 1.22em; color: #12304a; background: rgba(244,230,189,0.95); } .breach-hint.now b { color: #12304a; border-color: rgba(18,48,74,0.4); }
.breach-chip { position: absolute; left: 50%; top: 66px; transform: translateX(-50%); padding: 5px 15px; border-radius: 20px; font-size: 14.5px; color: #fff; background: rgba(5,24,34,0.5); white-space: nowrap; opacity: 0; transition: opacity 0.25s; }
.breach-chip.show { opacity: 1; } .breach-chip b { font-weight: 500; color: var(--moon); }
.breach-count { position: absolute; left: 21%; top: 25vh; transform: translateX(-50%); font: 400 clamp(46px, 5.6vw, 78px)/1 var(--display); color: var(--moon); text-shadow: 0 2px 22px rgba(0,22,36,0.6); opacity: 0; }
.breach-count.go { animation: breach-count 0.95s cubic-bezier(0.2, 1.6, 0.4, 1) forwards; }
@keyframes breach-count { 0% { opacity: 0; transform: translateX(-50%) scale(0.5); } 16%, 66% { opacity: 1; transform: translateX(-50%) scale(1); } 100% { opacity: 0; transform: translateX(-50%) scale(1); } }
.breach-row { position: absolute; left: 50%; bottom: 128px; transform: translate(-50%, 14px); text-align: center; opacity: 0; transition: opacity 0.2s, transform 0.2s; }
.breach-row.show { opacity: 1; transform: translate(-50%, 0); }
.breach-row b { display: inline-block; padding: 1px 9px; margin: 0 5px 0 2px; border-radius: 6px; font-weight: 500; border: 1px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.14); } .breach-row .breach-calls b { padding: 0; margin: 0 0 4px; border: 0; background: none; } .breach-row em { font-style: normal; } .breach-row p + p { margin-top: -2px; } .breach-row.sent em { display: none; }
.breach-row p { margin: 0 0 14px; font-size: 16px; color: #fff; text-shadow: 0 1px 10px rgba(0,0,0,0.75); white-space: nowrap; }
.breach-nums { --c: #fff; display: flex; justify-content: center; gap: 7px; }
.breach-nums i { display: block; width: 45px; height: 52px; border-radius: 7px; font: normal 400 29px/52px var(--display); color: #12304a; background: linear-gradient(#f2ead6, #ddd2b8); box-shadow: 0 5px 14px rgba(0,16,26,0.4); transition: transform 0.12s, opacity 0.2s; }
.breach-nums i.on { transform: translateY(-13px) scale(1.16); box-shadow: 0 0 0 3px var(--c), 0 9px 20px rgba(0,16,26,0.5); }
.breach-nums.set i:not(.on) { opacity: 0.45; }
.breach-time { width: 200px; height: 4px; margin: 12px auto 0; border-radius: 3px; background: rgba(255,255,255,0.22); overflow: hidden; } .breach-time u { display: block; height: 100%; background: #fff; transform-origin: left; }
.breach-calls { display: flex; justify-content: center; gap: 12px; }
.breach-calls span { min-width: 158px; padding: 13px 18px 14px; border-radius: 11px; font: 400 22px/1.15 var(--display); color: #12304a; background: linear-gradient(#f2ead6, #ddd2b8); box-shadow: 0 6px 18px rgba(0,16,26,0.4); white-space: nowrap; }
.breach-row.theirs .breach-calls span { opacity: 0.8; } .breach-row.theirs .breach-calls b { display: none; } .breach-calls span b { display: block; margin-bottom: 4px; font: 500 14px/1.2 var(--ui); color: rgba(18,48,74,0.7); }
.breach-sum { position: absolute; left: 50%; bottom: 30px; transform: translateX(-50%); display: flex; align-items: flex-end; gap: 9px; opacity: 0; transition: opacity 0.2s; }
.breach-sum.show { opacity: 1; }
.breach-sum div { --c: #fff; min-width: 74px; padding: 7px 12px 8px; border-radius: 12px; text-align: center; background: rgba(5,24,34,0.56); opacity: 0; transform: translateY(12px); }
.breach-sum div.in { opacity: 1; transform: none; transition: opacity 0.14s, transform 0.28s cubic-bezier(0.2, 1.9, 0.4, 1); }
.breach-sum b { display: block; font: 400 31px/1.05 var(--display); color: var(--c); font-variant-numeric: tabular-nums; }
.breach-sum span { display: block; margin-top: 2px; font-size: 12.5px; color: var(--ink-dim); white-space: nowrap; }
.breach-sum .out b { text-decoration: line-through; text-decoration-thickness: 3px; text-decoration-color: #ff8f78; opacity: 0.6; }
.breach-sum .tot { background: rgba(244,230,189,0.94); } .breach-sum .tot b { font-size: 40px; color: #12304a; } .breach-sum .tot span { color: rgba(18,48,74,0.78); }`;
const el = (cls, html = '', tag = 'div') => { const d = document.createElement(tag); d.className = cls; d.innerHTML = html; return d; };

export class BreachContest {
  static meta = {
    id: 'breach', name: 'Breach contest', tab: 'Breach', short: 'Leap, flip, and be judged',
    line: 'Dive through the ring, burst out and flip. The other one scores you',
    solo: 'Dive through the ring, burst out and flip. Three pelicans score you',
    keys: '<b>Shift</b> Dash <b>Space</b> Tuck and spin <b>W</b><b>S</b> Forward or back',
    icon: '', hold: 1.1,
  };

  constructor(play) {
    this.play = play; this.game = play.game;
    this.set = new BreachSet(play.game, T);
    this.c = this.set.c;
    this.set.onGulp = () => this.sound('gulp');
    this.ov = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 56, lambda: 30, follow: 8 };
    // her own leaps, kept frame by frame, so the best can be seen again
    this.rec = [0, 1, 2].map(() => ({ n: 0, a: new Float32Array(300 * 8) }));
    this.dropAt = new THREE.Vector3(); this.wetT = 0;
    this.S = { i: 0 }; this.seq = []; this.tot = [0, 0]; this.stat = [{}, {}];
    this.fly = (dt, P) => this.flight(dt, P);
    this.again = (dt, P) => this.replayHook(dt, P);
    // ---- on the screen
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    this.ui = el('breach-ui');
    this.chip = el('breach-chip');
    this.row = el('breach-row', `<p><em class="breach-hint"><b>E</b> Send a mullet</em></p><p><span class="breach-hint">Hold up a score. Too mean and the birds throw it out</span></p><div class="breach-nums">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<i>${n}</i>`).join('')}</div><div class="breach-time"><u></u></div>`);
    this.calls = el('breach-row', '<p><span class="breach-hint">Call the last leap. It counts double</span></p><div class="breach-calls"><span></span><span></span><span></span></div><div class="breach-time"><u></u></div>');
    this.sum = el('breach-sum', '<div></div>'.repeat(7));
    this.count = el('breach-count'); // (the flips, said beside her and not across her)
    this.ui.append(this.count, this.chip, this.row, this.calls, this.sum);
    (document.getElementById('hud') || document.body).appendChild(this.ui);
    this.ui.style.display = 'none';
  }

  // ---------------------------------------------------------------- who
  get turn() { return this.seq[this.S.i] || null; }
  get leaper() { return this.turn ? this.turn.who : 0; }
  get mine() { return !!this.turn && this.turn.who === this.play.me; }
  get last() { return !!this.turn && this.turn.r === 2; }
  body(slot) { return this.play.turtle(slot); }
  tell(k, d) { this.play.send(k, d); this.on(k, d, this.play.me); }

  // ---------------------------------------------------------------- a round
  setup() {
    const { play, game: G } = this, P = play.P, R = play.random(1), first = play.pair ? play.seed & 1 : 0;
    this.seq = [];
    for (let r = 0; r < 3; r++) { this.seq.push({ who: first, r }); if (play.pair) this.seq.push({ who: 1 - first, r }); }
    // (each of them is offered a trick, a flop and a clean one)
    this.offer = [0, 1].map(() => [0, 2, 4].map((k) => k + (R() < 0.5 ? 1 : 0)));
    this.tot = [0, 0]; this.shown = [0, 0]; this.done = [[], []]; this.res = [[], []];
    this.stat = [0, 1].map(() => ({ rob: 0, wet: 0, flop: 0, neat: 0, hit: 0, bonk: 0, high: 0, turns: 0, doze: 0, bribe: 0 }));
    for (const r of this.rec) r.n = 0;
    this.F = null; this.started = false; this.replayT = -1; this.tipped = this.told = false; this.blinkT = 0;
    if (!G.stats.breaches) G.stats.breaches = 1; // (the first breach of a day has a word of its own; not in here)
    this.ownKeys = true;
    this.set.show(true);
    this.ui.style.display = '';
    this.clearUI();
    this.begin(0, 0, true);
    P.control = false;
  }
  start() { this.started = true; this.begin(0, 0); }

  clearUI() { this.count.classList.remove('go'); this.chip.classList.remove('show'); this.row.classList.remove('show'); this.calls.classList.remove('show'); this.sum.classList.remove('show'); }

  // a turn begins, in either window
  begin(i, at, quiet = false) {
    const { play, game: G } = this, P = play.P;
    this.S = { i, at, d0: at, ringT: 0, again: false, show: false, call: -1, vote: 0, leap: null, ring: false, up: 0, down: 0, r: null, fish: 0, flips: 0, said: 0 };
    const S = this.S, set = this.set;
    if (this.last && play.pair && !quiet) S.d0 = -1; // (her clock stands still until her last leap has been called)
    this.unblink(); G.lookFree = false; this.topT = 0; this.out = false; this.ringSide = null;
    this.slide = 0; this.air = null; this.landing = null; this.lookAt = null; this.waterK = 0;
    set.pop = 0; set.ringK = 1; set.lineA = 1; set.lineB = 0.35; set.hideBoards(); set.mood('watch');
    if (set.fly) { set.fly = null; set.fish.mesh.visible = false; }
    this.clearUI(); document.body.classList.remove('breach-show');
    for (const n of this.row.querySelectorAll('i')) n.classList.remove('on'); this.row.querySelector('.breach-nums').classList.remove('set');
    this.calls.querySelectorAll('.breach-calls span').forEach((c, n) => { c.innerHTML = `<b>${n + 1}</b>${CALLS[this.offer[this.leaper][n]].t}`; });
    this.calls.classList.toggle('theirs', this.mine); this.calls.querySelector('.breach-hint').textContent = this.mine ? `${play.name(1 - this.leaper)} is choosing your last leap. It counts double` : 'Call the last leap. It counts double';
    P.airHook = this.fly; P.dashRest = 99; P.dashCD = 99; P.canBreach = false; P.slowT = 0; P.auto = { forward: false }; P.spinT = 0;
    if (this.mine) {
      this.toStart(P);
    } else {
      const s = this.seatAt(_v);
      P.placeAt(s, this.poolYaw(s), 'swim'); P.control = false; P.pitch = P.aimPitch = 0.1;
      this.watchCam(1, true);
    }
    if (quiet) { play.keyHint(''); return; }
    const who = play.name(this.leaper), n = this.turn.r + 1;
    if (this.mine) play.say(play.pair ? (n === 1 ? 'You leap first' : n === 3 ? 'Your last leap' : 'Your leap') : `Leap ${n}. They want ${T.solo[n - 1]}`, 'good', 1500);
    else play.say(`${who} leaps`, '', 1200);
    if (S.i && play.pair && n === 1 && this.mine) play.say('Now you', 'good', 1300);
    this.chips();
  }

  // at the top of the line of light. (W may still be down from the last score: it says nothing until it is let go once, or she steers)
  toStart(P) {
    const R = this.game.rig;
    P.placeAt(_v.set(this.c.x + T.start[0], T.start[1], this.c.z), HALF, 'swim');
    P.aimPitch = P.pitch = T.aim; P.vel.set(1.5, -0.5, 0); P.control = true; P.roll = 0;
    this.latch = true; this.heldT = 0; this.topT = 0; this.ringSide = null;
    this.cutT = 0.12; R.override = null; R.blend = 0; R.lensUnder = true; R.sideT = 9; R.snap(P); R.fov = 60;
  }
  // waiting to be told her last leap, or W still held: she hangs there, and may look round
  holdStill(dt, P, wait) {
    const I = this.game.input;
    if (this.latch && (!I.forward || !wait && (I.left || I.right || I.rise || I.dive || Math.abs(P.aimPitch - T.aim) + Math.abs(wrapAngle(P.aimYaw - HALF)) > 0.06))) this.latch = false;
    const still = wait || this.latch; this.game.lookFree = still;
    if (still) { P.control = false; P.auto = { forward: false, left: I.left, right: I.right, rise: false, dive: false, back: false, dash: false }; P.vel.multiplyScalar(Math.exp(-2.5 * dt)); this.heldT += dt; } else if (!P.control) { P.control = true; P.auto = { forward: false }; }
    return still;
  }
  // past the ring, under it, or up at the top without it
  missed(P, dt) {
    const p = this.set.ringAt, far = T.reach + T.past; this.topT = P.pos.y > -0.8 ? this.topT + dt : 0;
    return P.pos.x > p.x + far || P.pos.y < p.y - far || Math.abs(P.pos.z - p.z) > 9 || this.topT > T.top;
  }
  unblink() { if (this.blinkT > 0 && !this.play.busy) this.game.ui.fade(0, 200); this.blinkT = 0; }

  chips() {
    const { play, S } = this; let h = '';
    if (this.last && play.pair) {
      const c = CALLS[S.call], w = play.name(1 - this.leaper);
      if (c) h = this.mine ? `${this.esc(w)} wants <b>${c.say}</b>. Double if you do it` : `You called <b>${c.say}</b>`;
    }
    if (!h && this.mine && this.done[play.me].length) h = `Again counts half: <b>${[...new Set(this.done[play.me])].map(trickName).join(', ')}</b>`;
    this.chip.innerHTML = h; this.chip.classList.toggle('show', !!h && !S.show);
  }
  hint(h, now = false) { this.play.keyHint(h && `<span class="breach-hint${now ? ' now' : ''}">${h}</span>`); }
  esc(s) { return String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }

  // ---------------------------------------------------------------- every frame
  update(dt, t) {
    const { play, game: G, S, set } = this, P = play.P, I = G.input;
    this.t = t;
    if (this.cutT > 0) { this.cutT -= dt; G.atmos.grade.cut = 2; } // (after a cut the eye takes the new light as it is: out of the sea it would glare for a second)
    const o = play.other;
    if (o) { o.chomp = o.mode === 'air' ? -0.9 * smoothstep(0.5, 1, o.glide) : 0; }
    if (this.F || play.phase === 'end') { this.ending(dt); if (play.lead && play.phase === 'run' && this.over2()) play.finish(this.result()); return; }
    if (!this.started) { this.openingShot(dt, t); this.drawSet(dt); return; }
    if (this.mine) this.leap(dt, t); else this.watch(dt, t);
    if (S.show) this.showing(dt, t - S.at);
    if (play.lead && play.phase === 'run') { this.run(t); if (this.F) return; }
    // ---- the line at the top
    const me = play.me, sc = (s) => ({ v: String(this.shown[s]), hot: s === this.leaper && !S.show });
    const left = Math.ceil(S.ring ? T.grace - (t - S.ringT) : S.d0 < 0 ? 99 : T.dive - (t - S.d0)), n = this.turn ? this.turn.r + 1 : 3;
    play.score(play.pair || !me ? sc(0) : sc(me), play.pair ? sc(1) : null, !S.show && !S.up && left <= 9 && left > 0 ? `${left}\u00a0s` : `Leap\u00a0${n}\u00a0of\u00a03`);
    this.drawSet(dt);
  }
  drawSet(dt) {
    const w = this.body(1 - this.leaper), l = this.body(this.leaper);
    this.drip(l, dt);
    this.set.update(dt, this.S.show && !this.turnNone ? this.lookAt || (l && l.pos) : l && l.pos, this.play.pair && w && w.visible ? w : null);
  }

  // the sea runs off her as she goes round: what flies from her head draws the flip in the air
  drip(l, dt) {
    const D = this.dropAt, air = l && l.mode === 'air' && l.headPos;
    if (!air || dt <= 0) { this.wetT = 0; return; }
    if (this.wetT > 0 && this.wetT < 2.1) {
      _v.copy(l.headPos).sub(D).multiplyScalar(0.55 / dt);
      if (_v.lengthSq() < 260) for (let i = Math.floor(dt * (this.wetT < 1.2 ? 120 : 55) + Math.random()); i-- > 0;) { const k = Math.random(); this.game.particles.splash.spawn(lerp(D.x, l.headPos.x, k), lerp(D.y, l.headPos.y, k), lerp(D.z, l.headPos.z, k), _v.x + (Math.random() - 0.5) * 0.7, _v.y + (Math.random() - 0.5) * 0.7, _v.z + (Math.random() - 0.5) * 0.7, 0.55 + Math.random() * 0.4, 0.07 + Math.random() * 0.07); }
    }
    this.wetT += dt; D.copy(l.headPos);
  }

  // ---------------------------------------------------------------- the leaper
  leap(dt, t) {
    const { play, S, set, game: G } = this, P = play.P;
    if (S.show) { this.kissAndCry(dt); return; }
    if (this.landing) { this.landed(dt, t); return; }
    if (S.leap) { this.rise(dt); return; }
    if (P.mode === 'air') {
      this.airCam(dt);
      play.pin(0, null); play.pin(1, null);
      this.hint(this.tucked ? 'Let go of <b>Space</b> to open out' : '<b>Space</b> Tuck and spin &nbsp; <b>W</b> <b>S</b> Forward or back');
      return;
    }
    // ---- under water
    if (this.blinkT > 0) { // (round again: a blink, and she is back at the top of the line)
      this.blinkT += dt; P.vel.multiplyScalar(Math.exp(-5 * dt)); this.hint('');
      if (this.blinkT > 0.16) { this.toStart(P); this.unblink(); }
      return;
    }
    const wait = this.last && play.pair && S.call < 0; // (her last leap is still being chosen)
    if (this.calls.classList.toggle('show', wait)) this.calls.querySelector('u').style.transform = `scaleX(${clamp(1 - (t - S.at) / T.call, 0, 1)})`;
    if (this.holdStill(dt, P, wait) && !S.ring) {
      P.dashCD = 99; play.pin(0, set.ringAt, '', '#ffe2a0'); play.pin(1, null);
      this.hint(wait ? '' : this.heldT > 0.45 ? 'Let go of <b>W</b> first, then down through the ring' : 'Down through the ring');
      return;
    }
    if (!S.ring) {
      P.dashCD = 99;
      // through the ring? (or near enough: nobody is sent round again for a flipper's width)
      _v.copy(P.pos).sub(set.ringAt); const side = _v.dot(set.axis), was = this.ringSide ?? side; this.ringSide = side;
      if ((was < 0) !== (side < 0) && _v.length() < T.reach || _v.length() < T.reach * 0.55) this.tell('ring', 0);
      play.pin(0, S.ring ? null : set.ringAt, '', '#ffe2a0');
      this.hint('Down through the ring');
      if (!S.ring && !S.again && this.missed(P, dt)) { this.tell('again', 0); return; }
    } else {
      play.pin(0, null);
      // (the word comes only when it is time: a dash down in the deep is spent before she is out)
      const up = P.pitch > 0.6 && P.vel.y > 1, y = -P.pos.y, now = up && P.dashCD <= 0 && y < T.dash + P.vel.y * 0.12 && y > 0.3;
      if (now && !this.nowSaid) { this.nowSaid = true; this.sound('now'); } if (!up) this.nowSaid = false;
      this.hint(now ? '<b>Shift</b> Dash' : up ? 'Up and out' : 'Turn up', now);
    }
    const w = this.body(1 - play.me);
    let seen = false; if (S.ring && play.pair && w) { _u.copy(w.pos).project(G.camera); seen = _u.z < 1 && Math.abs(_u.x) < 0.9 && Math.abs(_u.y) < 0.66; }
    play.pin(1, seen ? w.pos : null, play.pair ? play.name(1 - play.me) : '', play.tint(1 - play.me));
    // (a clear pool, not the whole Gulf)
    _v.set(P.pos.x - this.c.x, 0, P.pos.z - this.c.z); const d = _v.length(); if (d > 27) P.vel.addScaledVector(_v, -(d - 27) * 4 * dt / d);
    this.clearOfPiles(P, dt);
  }
  clearOfPiles(P, dt) {
    const m = this.set.mk, dx = P.pos.x - m.x, dz = P.pos.z - m.z, rx = dx / 3.4, rz = dz / 2.2, k = Math.hypot(rx, rz);
    if (k < 1 && k > 1e-3 && P.pos.y < 7) { P.pos.x = m.x + dx / k; P.pos.z = m.z + dz / k; }
  }

  // she flies: called by the turtle herself after gravity has had its way with her
  flight(dt, P) {
    const { S, game: G } = this, I = G.input, v = P.vel;
    let A = this.air;
    if (!A) {
      // ---- the moment she leaves the water: what she brought up with her is what she gets
      // (and a dash is worth the most when it is fresh)
      const sp = v.y, since = P.dashCD > 0 ? P.dashRest - P.dashCD : 9, k = clamp((sp - T.from[0]) / (T.from[1] - T.from[0]), 0, 1) * lerp(1, T.stale, smoothstep(T.fresh[0], T.fresh[1], since));
      const h = Math.hypot(v.x, v.z) || 1e-3, across = clamp(h * 0.75, T.across[0], T.across[1]);
      v.y = lerp(T.up[0], T.up[1], k); v.x *= across / h; v.z *= across / h;
      A = this.air = { t: 0, w: 0, rot: 0, dir: 0, y0: surfaceHeight(P.pos.x, P.pos.z, G.time), peak: 0, flips: 0, knock: 0, kick: 0, kept: -1, yaw: Math.atan2(v.x, v.z), rec: this.rec[this.turn ? this.turn.r : 0] };
      A.rec.n = 0; this.tucked = false;
      this.tell('up', [P.pos.x, P.pos.z, v.x, v.y, v.z].map((q) => Math.round(q * 100) / 100));
    } else v.y += (15 - T.g * lerp(T.hang, 1, smoothstep(0.8, 4.2, Math.abs(v.y)))) * dt;
    A.t += dt;
    if (!I.forward) A.fw = true; // (W is still down from swimming up here: that is not yet a word about flips)
    A.daze = Math.max(0, (A.daze || 0) - dt);
    const able = !A.daze, pull = able && I.down('Space'), back = able && I.back && !I.forward, fwd = able && I.forward && !I.back && A.fw;
    if (back) A.dir = 1; else if (fwd || !A.dir) A.dir = -1;
    let want, rate;
    if (pull) { want = A.dir * T.tuck; rate = 13; } else if (back || fwd) { want = A.dir * T.turn; rate = 8; } else if (!able) { want = 0; rate = 3; } else { const e = wrapAngle(Math.atan2(v.y, Math.hypot(v.x, v.z)) - P.pitch); want = clamp(e * 3.4, -T.level, T.level); rate = 9; }
    A.w = damp(A.w, want, rate, dt);
    if (A.knock > 0) { A.knock = Math.max(0, A.knock - dt * 1.6); }
    const w = A.w + A.kick * A.knock;
    P.pitch += w * dt; A.rot += w * dt;
    P.yaw += wrapAngle(A.yaw - P.yaw) * Math.min(1, dt * 7); P.aimYaw = P.yaw; P.aimPitch = P.pitch;
    P.roll = damp(P.roll, A.knock * 1.1 * Math.sin(A.t * 24), 9, dt);
    // tucked: flippers in, head in. open: flippers wide
    this.tucked = pull;
    P.glide = damp(P.glide, pull ? 1 : 0, 16, dt); P.amp = damp(P.amp, pull ? 0 : 0.85, 14, dt); P.chomp = -0.9 * P.glide; P.stroke += dt * 0.5;
    const n = Math.floor((Math.abs(A.rot) + 0.45) / TAU);
    if (n > A.flips) { A.flips = n; this.tell('fl', n); }
    const sy = surfaceHeight(P.pos.x, P.pos.z, G.time);
    A.peak = Math.max(A.peak, P.pos.y - sy);
    const R = A.rec; if (R.n < 300 && A.t - A.kept > 0.0125) { A.kept = A.t;  R.a.set([A.t, P.pos.x, P.pos.y, P.pos.z, P.pitch, P.yaw, P.roll, P.glide], R.n * 8); R.n++; }
    if (A.t > 0.5) this.clearOfPiles(P, dt);
    if (P.pos.y < sy + 0.05 && v.y < 0) {
      // ---- and in she goes. (the turtle's own splashdown is stepped round: how much water flies is the whole point here)
      const cp = Math.cos(P.pitch), sp = Math.sin(P.pitch), L = v.length();
      const off = Math.acos(clamp((Math.sin(P.yaw) * cp * v.x + sp * v.y + Math.cos(P.yaw) * cp * v.z) / L, -1, 1)) * DEG;
      const under = -Math.sin(P.yaw) * sp * v.x + cp * v.y - Math.cos(P.yaw) * sp * v.z; // (below 0: falling belly first)
      const kind = off < T.flop[0] ? CLEAN : off > T.flop[1] ? TAIL : under < 0 ? BELLY : BACK;
      let wet = 0;
      if (kind === BELLY || kind === BACK) {
        const w = this.body(1 - this.play.me), m = this.set.mk;
        if (this.play.pair && w && Math.hypot(w.pos.x - P.pos.x, w.pos.z - P.pos.z) < T.soakR) wet = 1; else if (Math.hypot(m.x - P.pos.x, m.z - P.pos.z) < T.soakR) wet = 2;
      }
      const keep = kind === CLEAN ? 0.72 : kind === TAIL ? 0.35 : 0.1;
      this.landing = { vel: v.clone().multiplyScalar(keep), leap: [Math.round(A.peak * 100) / 100, A.flips, Math.sign(A.rot) || -1, Math.round(off), kind, wet, Math.round(P.pos.x * 10) / 10, Math.round(P.pos.z * 10) / 10] };
      v.y = 1e-4; P.mode = 'swim'; P.canBreach = false;
    }
  }
  // a mullet in the ribs: thrown back the way she came, and for a moment her flippers do as they like
  struck() { const A = this.air; if (!A) return; A.knock = 1; A.kick = -(A.dir || -1) * T.mullet.kick; A.w = 0; A.daze = T.mullet.daze; this.game.rig.shake(0.35); }
  // the first frame after
  landed(dt, t) {
    const { play } = this, P = play.P, L = this.landing; this.landing = null;
    P.vel.copy(L.vel);
    // (however far round she went, the sea takes her as a heading, a slope and a roll)
    let p = wrapAngle(P.pitch), y = P.yaw, r = P.roll;
    if (Math.abs(p) > HALF) { p = Math.sign(p) * (Math.PI - Math.abs(p)); y += Math.PI; r = wrapAngle(r + Math.PI); }
    P.pitch = clamp(p, -1.4, 1.4); P.yaw = P.aimYaw = wrapAngle(y); P.roll = r; P.aimPitch = P.pitch; P.pitchRate = P.yawRate = 0; P.chomp = 0;
    P.control = false; P.auto = { forward: false };
    this.tell('down', L.leap);
  }
  // she comes up again and looks round
  rise(dt) {
    const P = this.play.P, S = this.S, k = this.t - S.down; this.play.keyHint(''); this.airCam(dt);
    if (k > (S.leap[KIND] === CLEAN ? 0.75 : 0.35)) { P.aimPitch = damp(P.aimPitch, 0.25, 3, dt); this.float(P, dt, 2); }
  }
  float(P, dt, k = 5) { const top = surfaceHeight(P.pos.x, P.pos.z, this.game.time) - P.size * 0.1; P.vel.y = damp(P.vel.y, clamp((top - P.pos.y) * k, -3, 3), 8, dt); }
  // under the judges, looking up at them
  kissAndCry(dt) {
    const P = this.play.P; this.play.keyHint('');
    P.control = false; P.aimYaw = Math.PI + 0.12; P.aimPitch = 0.3; P.vel.x = damp(P.vel.x, 0, 4, dt); P.vel.z = damp(P.vel.z, 0, 4, dt); this.float(P, dt);
  }

  // ---------------------------------------------------------------- the watcher
  seatAt(out) { return out.set(this.c.x + T.seat[0] + (this.slide || 0), -0.25, this.c.z + T.seat[1]); }
  poolYaw(p) { return Math.atan2(this.c.x - p.x, this.c.z + 1 - p.z); }
  watch(dt, t) {
    const { play, S, set, game: G } = this, P = play.P, I = G.input, o = this.body(this.leaper);
    // ---- the front row: she may drift along it, out from under trouble or into the line of it
    const s = (I.left ? 1 : 0) - (I.right ? 1 : 0); // (she looks back toward the beach: her left is up the line)
    if (!S.show) this.slide = clamp(this.slide + s * T.slideSpeed * dt, -T.slide, T.slide);
    const at = this.seatAt(_w);
    P.control = false;
    P.vel.x = damp(P.vel.x, clamp((at.x - P.pos.x) * 4, -T.slideSpeed, T.slideSpeed), 8, dt); P.vel.z = damp(P.vel.z, clamp((at.z - P.pos.z) * 4, -4, 4), 8, dt); this.float(P, dt);
    const up = o && o.mode === 'air';
    const yaw = S.show ? Math.PI * 0.62 : up ? Math.atan2(o.pos.x - P.pos.x, o.pos.z - P.pos.z) : this.poolYaw(P.pos);
    P.aimYaw = P.yaw + clamp(wrapAngle(yaw - P.yaw), -1, 1); P.aimPitch = damp(P.aimPitch, up ? 0.42 : S.show ? 0.2 : 0.06, 5, dt);
    if (S.fish === 1 && set.fly && set.fly.mode === 'go') {
      const m = set.fish.mesh.position;
      if (o && o.mode === 'air' && m.distanceTo(o.pos) < T.mullet.hit) this.tell('hit', 0); else if (set.fly.t >= set.fly.dur) this.tell('bonk', 0);
    }
    if (S.show) { this.calls.classList.remove('show'); play.keyHint(''); return; }
    this.watchCam(dt);
    // ---- the last leap is hers to call
    const calling = this.last && S.call < 0 && !S.up;
    this.calls.classList.toggle('show', calling);
    if (calling) {
      const of = this.offer[this.leaper]; for (let k = 0; k < 3; k++) if (I.tap(`Digit${k + 1}`, `Numpad${k + 1}`)) { this.tell('call', of[k]); break; }
      this.calls.querySelector('u').style.transform = `scaleX(${clamp(1 - (t - S.at) / T.call, 0, 1)})`;
    }
    // ---- the mullet: one a leap
    const aim = this.aimable(o); if (aim && I.tap('KeyE', 'Mouse0')) this.heckle(o);
    // ---- her score: from the moment there is something to score
    const voting = S.up && !S.show;
    this.row.classList.toggle('show', !!voting); this.row.classList.toggle('sent', !!S.fish || !!S.down || !set.fish);
    if (voting) {
      for (let n = 1; n <= 10; n++) if (I.tap(`Digit${n % 10}`, `Numpad${n % 10}`)) this.tell('vote', n);
      this.row.querySelector('u').style.transform = `scaleX(${S.down ? clamp(1 - (t - S.down) / T.vote, 0, 1) : 1})`;
    }
    this.hint(calling || voting ? '' : aim ? '<b>E</b> Send a mullet' : '<b>A</b> <b>D</b> Drift along the front row');
  }
  // there is something to throw at: she is coming up, or in the air
  aimable(o) { const S = this.S; return !!o && !S.fish && !S.down && !!this.set.fish && (o.mode === 'air' || !!S.up || S.ring && o.pos.y > -T.mullet.see && o.vel.y > 2); }
  // (it goes for where she will be, at the height she has now: sent on the way up it flies under her, sent on the way down over her)
  heckle(o) {
    const M = T.mullet, k = M.cross, q = (v) => Math.round(v * 10) / 10;
    this.tell('mu', [q(o.pos.x + clamp(o.vel.x * k, -4, 4)), q(o.pos.z + clamp(o.vel.z * k, -4, 4)), q(clamp(o.pos.y, M.from, M.to))]);
  }

  // ---------------------------------------------------------------- word from either window (this one's own words come here too)
  on(k, d, from) {
    const { play, S, set, game: G } = this, A = G.audio, me = play.me;
    if (!this.turn) return;
    if (k === 'ring') {
      if (S.ring) return;
      S.ring = true; S.ringT = this.t; set.pop = 0.001; set.lineA = 0; set.lineB = 1;
      const p = set.ringAt; for (let i = 0; i < 40; i++) { const a = Math.random() * TAU; _v.set(Math.cos(a) * T.ringR, Math.sin(a) * T.ringR, 0).applyQuaternion(set.ring.quaternion).add(p); G.particles.bubbles.spawn(_v.x, _v.y, _v.z, (_v.x - p.x) * 0.8, 0.6, (_v.z - p.z) * 0.8, 1.5, 0.11); }
      if (this.mine) { play.P.canBreach = true; play.P.dashCD = 0; }
      this.sound('ring');
    } else if (k === 'again') {
      if (S.again || S.ring || S.show) return;
      S.again = true; S.d0 = this.t; this.sound('again');
      if (this.mine) { this.blinkT = 1e-3; play.P.control = false; play.P.auto = { forward: false }; G.ui.fade(1, 120); }
      play.say(this.mine ? 'Missed the ring. Have another go' : `${play.name(this.leaper)} missed the ring. One more go`, '', 2000);
    } else if (k === 'up') {
      if (S.up) return;
      S.up = this.t || 0.01; set.lineB = 0; set.ringK = 0;
      this.arc = { x: d[0], z: d[1], vx: d[2], vy: d[3], vz: d[4] }; this.arc.T = 2 * d[3] / T.g + 0.25; this.arc.h = d[3] * d[3] / (2 * T.g) + 0.3; // (and the hang at the top)
      if (this.last && play.pair && S.call < 0 && (play.lead)) this.tell('call', this.offer[this.leaper][Math.floor(Math.random() * 3)]);
      set.splash(d[0], d[1], 0.45 + 0.4 * smoothstep(8, 14, d[3])); this.sound('up', d[3]); this.chip.classList.toggle('show', !!this.chip.innerHTML && this.last && play.pair);
      if (this.mine) { this.airCam(0, true); G.rig.shake(0.12); }
    } else if (k === 'fl') { S.flips = d; this.count.textContent = COUNT[Math.min(5, d)]; this.count.classList.remove('go'); void this.count.offsetWidth; this.count.classList.add('go'); this.sound('flip', d); } else if (k === 'down') {
      if (S.leap) return;
      S.leap = d; S.down = this.t; const kind = d[KIND], flat = flatIn(d), pow = waterOf(d);
      set.splash(d[X], d[Z], pow); this.sound(soundOf(d), pow);
      if (flat) G.rig.shake(this.mine ? 0.5 : 0.3);
      const c = this.last && CALLS[S.call], asked = c && c.ok(d);
      play.say(words(d), !d[WET] && !asked && (flat || kind === TAIL) ? 'bad' : 'good', 2300);
      if (d[WET] === 1) {
        this.stat[this.leaper].wet++;
        if (!this.mine) { play.lens.throw('water', 3); G.rig.shake(0.9); play.P.vel.y = 4; play.P.spinT = 0.9; }
        this.sound('soak');
      }
      if (d[WET] === 2 || flat && Math.hypot(set.mk.x - d[X], set.mk.z - d[Z]) < 8) set.mood('soaked');
      const B = this.stat[this.leaper]; if (flat) B.flop++; if (kind === CLEAN && d[OFF] <= 20) B.neat++; B.high = Math.max(B.high, d[H]); B.turns += d[FL];
    } else if (k === 'call') { if (S.call < 0) { S.call = d; if (S.d0 < 0) S.d0 = this.t; this.calls.classList.remove('show'); this.chips(); this.sound('call'); if (this.mine) play.say(CALLS[d].t, 'good', 1500); } } else if (k === 'vote') {
      if (S.show) return;
      S.vote = d; set.hold(d, play.tint(1 - this.leaper)); this.sound('vote', d);
      if (!this.mine) { const B = this.row.querySelectorAll('i'); B.forEach((b, i) => b.classList.toggle('on', i === d - 1)); const N = this.row.querySelector('.breach-nums'); N.classList.add('set'); N.style.setProperty('--c', play.tint(me)); }
    } else if (k === 'mu') {
      if (S.fish || !set.fish) return;
      const w = this.body(1 - this.leaper); if (!w) return;
      S.fish = 1; set.throwFish(d[0], d[1], d[2], w, T.mullet); this.sound('mullet');
    } else if (k === 'hit') {
      if (S.fish !== 1) return;
      S.fish = 2; this.stat[1 - this.leaper].hit++; set.knockFish(1); this.sound('smack'); play.say(this.mine ? 'Mullet' : 'Got one', this.mine ? 'bad' : 'good', 900);
      const m = set.fish.mesh.position; G.particles.splash.burst(m, 26, 3.2, 0.7, 0.13, null, 1);
      if (this.mine) this.struck();
    } else if (k === 'bonk') {
      if (S.fish !== 1) return;
      S.fish = 3; this.stat[1 - this.leaper].bonk++; if (set.fly) { set.fly.mode = 'head'; set.fly.t = 0; } this.sound('bonk');
      G.particles.splash.burst(set.fish.mesh.position, 22, 2.4, 0.7, 0.12, null, 1);
      if (!this.mine) { play.say('On your own head', 'bad', 1500); G.rig.shake(0.3); }
    }
  }

  // ---------------------------------------------------------------- the lead: when the boards turn, and whose turn it is
  run(t) {
    const { play, S } = this;
    if (S.show) { if (t - S.at > this.showFor()) this.next(t); return; }
    if (this.last && play.pair && S.call < 0 && t - S.at > T.call && !S.up) this.tell('call', this.offer[this.leaper][Math.floor(Math.random() * 3)]);
    if (!S.leap) {
      const late = this.mine ? 0 : 0.35;
      if (S.up ? t - S.up > 7 : S.ring ? t - S.ringT > T.grace + late : S.d0 >= 0 && t - S.d0 > T.dive + late) { S.leap = [0, 0, -1, 90, NONE, 0, 0, 0]; S.down = t; this.reveal(t); }
      return;
    }
    const k = t - S.down;
    if (k > T.vote || k > T.look && (!play.pair || S.vote)) this.reveal(t);
  }
  showFor() { const r = this.S.r; return r && (r.how === 'robbed' || r.how === 'bribe') ? T.showLong : r && r.how === 'none' ? 2.3 : T.show; }
  next(t) {
    const { play, S } = this, i = S.i + 1;
    if (i < this.seq.length) { this.begin(i, t); return; }
    // ---- the last stage: the best leap of all once more
    const b = this.bestOf(); this.finale([Math.round(t * 1000) / 1000, b ? b.s : -1, b ? b.k : 0, b ? b.pts : 0, b ? b.w : '']);
  }
  bestOf() {
    let best = null; for (const s of this.play.pair ? [0, 1] : [0]) this.res[s].forEach((r) => { if (r.pts > 0 && (!best || r.pts > best.pts)) best = { s, k: r.round, pts: r.pts, w: words(r.leap) }; });
    return best;
  }
  // has it been seen? (or was there nothing to see)
  over2() { return this.t - this.F.at > (this.F.best ? 6.6 : 1.6) || this.F.best && this.sank > 0 && this.endT - this.sank > 1.1; }
  // who won, and what each of them was best at
  result() {
    const a = this.tot[0], b = this.tot[1], pair = this.play.pair;
    return { win: pair ? (a === b ? -1 : a > b ? 0 : 1) : null, tot: [a, b], best: this.bestOf(), aw: pair ? this.awards() : null, met: this.res[0].filter((r) => r.pts >= T.solo[r.round]).length, solo: !pair && !this.wasPair };
  }
  awards() {
    const out = [null, null], used = new Set();
    const list = [['rob', (s) => s.rob, 'Caught robbing'], ['wet', (s) => s.wet, 'Cannonball'], ['bonk', (s) => s.bonk, 'Wore the mullet'], ['hit', (s) => s.hit, 'Deadeye with a mullet'], ['bribe', (s) => s.bribe, 'Far too kind'], ['doze', (s) => s.doze, 'Slept through it'], ['flop', (s) => s.flop > 1, 'Loudest belly'], ['neat', (s) => s.neat > 1, 'Not a ripple'], ['turns', (s) => s.turns > 4, 'Dizziest'], ['high', (s) => s.high > 8.5, 'Nearly flew']];
    for (const s of [0, 1]) {
      let top = 0; for (const [k, f, t] of list) { if (used.has(k)) continue; const mine = +f(this.stat[s]) || 0, hers = +f(this.stat[1 - s]) || 0; if (mine > 0 && mine >= hers && (!top)) { top = 1; out[s] = t; used.add(k); } }
      if (!out[s]) out[s] = s && out[0] === 'Good sport' ? 'Better sport' : 'Good sport';
    }
    return out;
  }
  // the birds have made up their minds
  reveal(t, given = null) {
    const { play, S, set } = this, who = this.leaper, P = play.P;
    if (given) { S.leap = given.leap; S.vote = given.vote; S.call = given.call; }
    this.unblink(); this.game.lookFree = false;
    const key = trickOf(S.leap), call = play.pair ? CALLS[S.call] || null : null;
    S.r = judge(S.leap, play.pair ? S.vote : 0, { call: this.last ? call : null, seen: S.leap[KIND] !== NONE && this.done[who].includes(key), pair: play.pair });
    document.body.classList.add('breach-show'); S.show = true; S.at = given ? given.at : t; S.step = 0;
    if (S.leap[KIND] !== NONE) this.done[who].push(key);
    this.tot[who] += S.r.pts;
    this.res[who].push({ pts: S.r.pts, leap: S.leap, round: this.turn.r, sum: S.r.sum });
    const W = this.stat[1 - who]; if (S.r.how === 'robbed') W.rob++; if (S.r.how === 'bribe') W.bribe++; if (S.r.how === 'dozed') W.doze++;
    this.row.classList.remove('show'); this.calls.classList.remove('show'); this.chip.classList.remove('show'); play.keyHint(''); play.pin(0, null); play.pin(1, null);
    if (S.r.how === 'none') { set.mood('sleep'); play.say('The pelicans fell asleep', 'bad', 2000); this.sound('snore'); }
    if (this.mine) { P.mode = 'swim'; P.placeAt(_v.set(this.c.x + 1.0, -0.3, this.c.z - (play.pair ? 7 : 5)), Math.PI + 0.12, 'swim'); P.aimPitch = 0.3; P.control = false; P.canBreach = false; P.chomp = 0; }
    else if (play.pair) { this.slide = 0; P.placeAt(this.seatAt(_v), Math.PI * 0.75, 'swim'); P.control = false; P.pitch = P.aimPitch = 0.15; }
    this.judgeCam(1, true);
    // ---- the row of numbers under the picture
    const c = this.sum.children, r = S.r, cell = (i, v, k, slot, cls = '') => { c[i].className = cls; c[i].innerHTML = `<b>${v}</b><span>${this.esc(k)}</span>`; c[i].style.setProperty('--c', slot == null ? '#fff' : play.tint(slot)); c[i].style.display = ''; };
    for (const q of c) { q.style.display = 'none'; q.className = ''; }
    if (r.how !== 'none') {
      cell(0, r.P[0], 'height'); cell(1, r.P[1], 'flips'); cell(2, r.P[2], this.last && r.called && call.flop ? 'flop' : 'entry');
      if (play.pair) cell(3, r.vote || r.fourth, r.how === 'dozed' ? 'nobody voted' : play.name(1 - who), 1 - who);
      const more = r.how === 'robbed' ? ['+' + r.fourth, 'robbed'] : r.how === 'bribe' ? ['+' + r.fourth, 'instead'] : null, plus = r.wet ? ['+' + r.wet, 'soaked'] : r.four ? ['+' + r.four, 'four clean'] : null;
      if (more) cell(4, more[0], more[1]); if (plus) cell(5, plus[0], plus[1]);
      cell(6, r.pts, play.pair ? (r.called ? 'called, double' : r.seen ? 'again, half' : this.last && call ? 'not as called' : 'points') : r.seen ? 'again, half' : `they wanted ${T.solo[this.turn.r]}`, null, 'tot');
      this.sum.classList.add('show');
    }
  }
  showing(dt, k) {
    const { S, set, play } = this, r = S.r; this.judgeCam(dt);
    this.lookAt = null;
    if (r.how === 'none') { this.turnNone = true; return; } this.turnNone = false;
    const c = this.sum.children, at = [0.3, 0.62, 0.94], step = S.step;
    if (step < 3 && k > at[step]) { set.reveal(step, r.P[step]); c[step].classList.add('in'); this.sound('board', r.P[step]); this.game.rig.shake(0.05); S.step++;
      // (told once, as the bird who minds the height turns her board)
      if (step === 0 && this.mine && !this.tipped && S.leap[H] < T.low && !r.called && !r.seen && r.how !== 'robbed' && r.how !== 'bribe') { this.tipped = true; play.say('Low. Dash just under the surface', '', 2500); }
      else if (step === 1 && this.mine && !this.told && S.leap[FL] === 3 && S.leap[KIND] === CLEAN && r.how !== 'robbed' && r.how !== 'bribe') { this.told = true; play.say(`A clean fourth flip pays ${T.four} more`, '', 2300); }
    } else if (step === 3 && k > (play.pair ? 1.28 : 0.99)) {
      S.step++;
      if (play.pair) c[3].classList.add('in');
      const w = play.name(1 - this.leaper), mine = !this.mine;
      if (r.how === 'robbed') {
        c[3].classList.add('out'); set.mood('boo'); set.toss(2.2, 2.4); this.sound('boo');
        play.say(mine ? 'Robbery. Your score is thrown out' : `${w} was caught robbing you`, mine ? 'bad' : 'good', 2600);
      } else if (r.how === 'bribe') { c[3].classList.add('out'); set.mood('laugh'); set.toss(2.2, 2.4); this.sound('laugh'); play.say(mine ? 'Too kind. The pelicans smell a bribe' : `${w} was too kind. It does not count`, 'bad', 2600); }
    } else if (step === 4 && k > (r.how === 'robbed' || r.how === 'bribe' ? 2.05 : play.pair ? 1.55 : 1.25)) {
      S.step++; c[4].classList.add('in'); c[5].classList.add('in'); c[6].classList.add('in'); this.shown[this.leaper] = this.tot[this.leaper]; this.sound('total', r.pts);
      if (r.how === 'robbed') { set.mood('tip', 2); if (!this.mine) this.soakT = 0.28; }
      else if (r.called) { set.mood('cheer'); this.sound('cheer'); play.say('Just as it was called. Double', 'good', 1600); }
      else if (r.seen) { set.mood('nod'); play.say('Seen that one. Half', 'bad', 1600); }
      else if (!play.pair && r.pts >= T.solo[this.turn.r]) { set.mood('cheer'); this.sound('cheer'); }
      else if (r.avg >= 7.4) { set.mood('cheer'); this.sound('cheer'); }
    }
    // (the one who robbed gets the contents of a pouch)
    if (step >= 5 && r.how === 'robbed') {
      const u = k - 2.05, w = this.body(1 - this.leaper);
      if (u > 0.3 && u < 1.1 && w) { set.billTip(set.birds[2], _v, 0.5); for (let i = 0; i < 3; i++) { const q = 0.55 + Math.random() * 0.15; this.game.particles.splash.spawn(_v.x, _v.y, _v.z, (w.pos.x - _v.x) / q + (Math.random() - 0.5), 0.6 + Math.random(), (w.pos.z - _v.z) / q + (Math.random() - 0.5), 1.1, 0.16); } }
      if (this.soakT && u > 0.75) { this.soakT = 0; play.lens.throw('water', 1.7); this.sound('soak'); }
    }
  }

  // ---------------------------------------------------------------- the lead's word, fifteen times a second
  pack() { const S = this.S; return [S.i, S.show ? 1 : 0, Math.round(S.at * 1000) / 1000, S.call, S.show ? S.vote : 0, S.show ? S.leap : 0, this.tot[0], this.tot[1], this.F ? [this.F.at, this.F.best ? this.F.best.s : -1, this.F.best ? this.F.best.k : 0, this.F.best ? this.F.best.pts : 0, this.F.best ? this.F.best.w : ''] : 0]; }
  apply(d) {
    const S = this.S, [i, show, at, call, vote, leap, a, b, fin] = d;
    if (this.F) return;
    if (!this.started && (i > 0 || show)) this.start();
    if (i > S.i) { this.tot = [a, b]; this.shown = [a, b]; this.begin(i, at); }
    else if (i < S.i) return;
    if (this.S.call < 0 && call >= 0) this.on('call', call);
    if (show && !this.S.show) { this.reveal(at, { leap, vote, call, at }); }
    if (show || fin) { this.tot[0] = a; this.tot[1] = b; }
    if (fin) this.finale(fin);
  }
  // her partner is gone: the birds judge what is left
  alone(was) {
    if (was === 1) for (const q of [this.tot, this.shown, this.done, this.res, this.stat, this.offer]) q.reverse();
    if (was === 1) for (const s of this.seq) s.who = 1 - s.who;
    this.wasPair = true;
    const S = this.S, i = S.i, turn = this.seq[i];
    if (this.F) { if (this.F.best) { if (was === 1) this.F.best.s = 1 - this.F.best.s; if (this.F.best.s === 1) { this.F.best = null; this.replayT = -1; this.F.at = this.t; } } return; } // (her leap cannot be shown without her)
    if (!turn) return;
    const rest = this.seq.slice(i + 1).filter((s) => s.who === 0);
    this.set.hold(0, '#fff');
    if (turn.who === 0) { this.seq = [...this.seq.slice(0, i + 1), ...rest]; S.d0 = S.d0 < 0 ? this.t : Math.max(S.d0, this.t - 4); this.chips(); return; }
    // (it was the other one's leap: on to the next of hers, or to the end)
    this.seq = [...this.seq.slice(0, i + 1), ...rest];
    if (this.play.phase === 'run') this.next(this.t); else { this.seq = this.seq.filter((s) => s.who === 0); this.begin(0, 0, true); }
  }

  // ---------------------------------------------------------------- the lens
  aim(cut) { const R = this.game.rig, o = this.ov; R.override = o; if (cut) { this.cutT = 0.12; R.blend = 1; R.pos.copy(o.pos); R.look.copy(o.look); R.fov = o.fov; } }
  // before the count: the birds, looking down their bills at the two of them; then over to her place
  openingShot(dt, t) {
    const P = this.play.P, o = this.ov;
    if (!this.mine) this.watch(dt, 0); else { P.control = false; P.vel.set(0, 0, 0); P.pos.y = T.start[1]; }
    this.play.keyHint(''); this.play.pin(0, null); this.play.pin(1, null); this.calls.classList.remove('show');
    if (t < -1.9 || this.play.phase === 'wait') {
      const m = this.set.mk, k = Math.max(-9, t) * 0.12; o.pos.set(m.x + 2.8 + k, 2.6, m.z + 9.2 + k); o.look.set(m.x + 0.2, 5.3, m.z); o.fov = 52; o.follow = 9; this.aim(!this.opened); this.opened = true; this.over1 = false;
    } else if (!this.over1) { this.over1 = true; this.opened = false; if (this.mine) { const R = this.game.rig; this.cutT = 0.12; R.override = null; R.blend = 0; R.lensUnder = true; R.sideT = 9; R.snap(P); } else this.watchCam(1, true); }
    this.play.score({ v: '0' }, this.play.pair ? { v: '0' } : null, 'Three\u00a0leaps');
  }
  // from the front row: under the surface while there is something to see down there. She is watched all the way up, and a breath
  // before she is out the lens is out before her
  watchCam(dt, cut = false) {
    const { S, set, c, ov: o } = this, P = this.play.P, l = this.body(this.leaper), sy = surfaceHeight(P.pos.x, P.pos.z, this.game.time);
    let out = !!S.up || this.out; if (!S.up && l) { if (S.ring && l.pos.y > -2.6 && l.vel.y > 4) out = true; else if (l.pos.y < -4) out = false; }
    if (out !== this.out) { this.out = out; cut = true; }
    o.pos.set(P.pos.x + 1.5, out ? sy + 1.0 : -1.55, P.pos.z - 2.9);
    if (!out) {
      _u.copy(set.ringAt); if (l) _u.lerp(l.pos, S.ring ? 1 : 0.55); if (!S.ring) _u.y = Math.min(_u.y, -3.2);
      o.look.copy(_u); o.fov = S.ring ? 38 : 44;
    } else {
      const y = l && S.up ? Math.max(1.6, l.pos.y * 0.86 + 0.4) : 1.7, x = l ? lerp(c.x - 0.5, l.pos.x, 0.85) : c.x - 3, z = l ? lerp(c.z, l.pos.z, 0.85) : c.z;
      o.look.set(x, y, z); o.fov = 45;
    }
    o.follow = 8; this.aim(cut);
  }
  // side on, from a hand above the water: the whole arc, the sky over it, and the front row behind it
  airCam(dt, cut = false) {
    const A = this.arc, o = this.ov, P = this.play.P, G = this.game; if (!A) return;
    if (cut || !A.pos) {
      const h = Math.hypot(A.vx, A.vz) || 1, ux = A.vx / h, uz = A.vz / h; let sx = -uz, sz = ux; if (sz < 0) { sx = -sx; sz = -sz; }
      // (as near as the arc allows: a strip of water at the foot of the picture, a hand of sky over the top of her)
      const run = h * A.T, asp = G.camera.aspect, fov = 60, low = 9 / DEG, top = fov / DEG - low, D = clamp(Math.max((A.h + 0.5) / Math.tan(top), (run / 2 + 3) / (Math.tan(fov / 2 / DEG) * asp)), 6.2, 13);
      A.mid = new THREE.Vector3(A.x + A.vx * A.T / 2, 0, A.z + A.vz * A.T / 2); A.pos = new THREE.Vector3(A.mid.x + sx * D, 1, A.mid.z + sz * D); A.y = 1 + D * Math.tan(fov / 2 / DEG - low); A.fov = fov;
    }
    const y = surfaceHeight(A.pos.x, A.pos.z, G.time);
    o.pos.copy(A.pos); o.pos.y = Math.max(0.75, y + 0.7);
    o.look.set(lerp(A.mid.x, P.pos.x, 0.14), lerp(A.y, Math.max(0, P.pos.y), 0.14), A.mid.z); o.fov = A.fov; o.follow = 9;
    this.aim(cut);
  }
  judgeCam(dt, cut = false) {
    const o = this.ov, c = this.c, pair = this.play.pair, k = cut ? 0 : Math.min(1, (this.t - this.S.at) / 3);
    if (pair) { o.pos.set(c.x + 1.35 - 0.3 * k, 2.35, c.z + 3.2 - 0.9 * k); o.look.set(c.x + 0.75, 2.75, c.z - 9); o.fov = 47; } else { o.pos.set(c.x - 1.6, 2.4, c.z + 2.2 - 0.9 * k); o.look.set(c.x - 2.2, 3.35, c.z - 9); o.fov = 46; }
    o.follow = 6; this.aim(cut);
  }

  // ---------------------------------------------------------------- the end of it: the best leap once more, slowly, with a photo at its top
  finale([at, slot, k, pts, w]) {
    const { play, set } = this, P = play.P, b = slot < 0 ? null : { s: slot, k, pts, w }; this.F = { at, best: b };
    this.clearUI(); document.body.classList.remove('breach-show'); play.keyHint(''); play.pin(0, null); play.pin(1, null); set.hideBoards(); this.S.show = false;
    this.shown = [...this.tot]; this.endT = 0; this.snapped = false; this.replayT = -1; this.topY = -9; this.side = null; this.sank = 0; this.fell = false; this.seen = 0;
    play.score({ v: String(this.tot[0]) }, play.pair ? { v: String(this.tot[1]) } : null, 'The\u00a0best\u00a0leap');
    if (!b) { set.mood('sleep'); play.score({ v: '0' }, play.pair ? { v: '0' } : null, ''); return; }
    set.mood('watch');
    play.say(play.pair ? `Best of all: ${play.name(b.s)}, ${b.pts}` : `The best of them: ${b.pts}`, 'good', 3400);
    this.replayT = 0; this.sound('ring');
    if (b.s === play.me) {
      const R = this.rec[b.k];
      if (R.n > 4) { P.control = false; P.mode = 'air'; P.airHook = this.again; P.pos.set(R.a[1], R.a[2], R.a[3]); P.prevPos.copy(P.pos); }
    } else { const s = this.seatAt(_v); P.placeAt(s, this.poolYaw(s), 'swim'); P.control = false; }
  }
  replayHook(dt, P) {
    const R = this.rec[this.F.best.k], end = R.a[(R.n - 1) * 8], t = Math.min(end, Math.max(0, this.replayT) * Math.max(0.56, end / 4.6)); // (slowly, but in before the card is)
    let i = 0; while (i < R.n - 2 && R.a[(i + 1) * 8] < t) i++;
    const a = i * 8, b = a + 8, k = clamp((t - R.a[a]) / Math.max(1e-4, R.a[b] - R.a[a]), 0, 1), q = (j) => lerp(R.a[a + j], R.a[b + j], k);
    P.pos.set(q(1), q(2), q(3)); P.pitch = q(4); P.yaw = P.aimYaw = q(5); P.roll = q(6); P.glide = q(7); P.amp = 0.8 * (1 - P.glide); P.chomp = -0.9 * P.glide; P.aimPitch = P.pitch;
    P.vel.set(0, 0, 0);
    if (t >= end && !this.fell) { this.fell = true; P.mode = 'swim'; P.airHook = null; P.pitch = clamp(wrapAngle(P.pitch), -1.4, 1.4); P.vel.set(0, -5, 0); }
  }
  ending(dt) {
    const { play, set, ov: o } = this, P = play.P, b = this.F && this.F.best; this.endT += dt;
    const h = b && this.body(b.s); this.drip(h, dt);
    if (b && h && this.replayT >= 0) {
      this.replayT += dt;
      if (b.s !== play.me) { this.float(P, dt); P.aimPitch = 0.4; }
      // (the other one's turtle needs a moment to get there: her place comes over the wire and is eased)
      const L = b.s === play.me ? P : h; if (L.mode === 'air') this.seen += dt;
      const first = !this.side && L.mode === 'air' && (L === P || this.seen > 0.18);
      if (first) { this.side = 1; this.fell = false; this.wasAir = false; }
      if (this.side) {
        const k = this.replayT * 0.07; o.pos.set(L.pos.x + 1.2 - k * 4, Math.max(0.8, L.pos.y * 0.62 + 0.5), L.pos.z + 7.2 - k * 3); o.look.copy(L.pos); o.look.y += 0.2; o.fov = 46; o.follow = 11; this.aim(first);
        if (!this.wasAir && L.mode === 'air') { this.wasAir = true; const a = L.pos; set.splash(a.x, a.z, 0.8); this.sound('up', 10); }
        // the photo, at the top of it
        if (L.pos.y > this.topY) this.topY = L.pos.y; else if (!this.snapped && this.topY > 1.2 && L.pos.y < this.topY - 0.04) { this.snapped = true; play.snap(`Breach contest: ${play.pair ? play.name(b.s) + ', ' : ''}${b.w[0].toLowerCase() + b.w.slice(1)}, ${b.pts} points`); this.sound('snap'); set.mood('cheer'); }
        if (this.wasAir && L.mode !== 'air') { this.wasAir = false; this.replayT = -1; this.sank = this.endT; const R = this.res[b.s].find((q) => q.round === b.k), l = R ? R.leap : [0, 0, 0, 0, CLEAN]; set.splash(L.pos.x, L.pos.z, waterOf(l)); this.sound(soundOf(l), waterOf(l)); }
      }
    } else if (b && this.side && this.endT - this.sank < 0.55) this.aim(false);
    else { const m = set.mk, first = this.side !== 2, k = Math.min(1, (this.endT - this.sank) / 6); this.side = 2; o.pos.set(m.x + 0.7, 2.5, m.z + 9.4 - k); o.look.set(m.x + 0.1, 1.9, m.z); o.fov = 52; o.follow = 6; this.aim(first); }
    if (this.replayT < 0 && b && b.s === play.me && P.mode === 'swim') { P.aimPitch = 0.2; this.float(P, dt); }
    if (this.replayT < 0 && b && b.s !== play.me) this.float(P, dt);
    this.set.update(dt, h ? h.pos : null, null);
  }

  card(res) {
    const { play } = this, pair = res.win != null;
    if (!pair) {
      const tot = res.tot[0], rec = res.solo ? play.record('breach', tot) : null, b = res.best, leap = b ? play.record('breach.leap', b.pts) : null;
      const title = !b ? 'The pelicans are asleep' : !res.solo ? 'Finished for the both of you' : ['The pelicans have seen better', 'One pelican nodded', 'The pelicans want more', 'The pelicans are on their feet'][res.met];
      return { title, sub: b ? `Best leap: ${b.w[0].toLowerCase() + b.w.slice(1)}` : 'Dive through the ring, turn up, and dash', cells: [[tot, 'points'], [`${res.met} of 3`, 'leaps they liked'], [rec ? rec.best : tot, rec && rec.fresh ? 'your best yet' : 'your best']], foot: leap && leap.fresh && leap.was != null ? 'Your best single leap yet' : '' };
    }
    const w = res.win, L = 1 - w, b = res.best;
    if (b && b.s === play.me) play.record('breach.two', b.pts);
    return {
      title: w < 0 ? 'Nothing between you' : `${play.name(w)} wins`,
      sub: b ? `Best leap: ${play.name(b.s)}, ${b.w[0].toLowerCase() + b.w.slice(1)}, ${b.pts}` : '',
      cells: [[res.tot[0], res.aw ? res.aw[0] : '', 0], [res.tot[1], res.aw ? res.aw[1] : '', 1]], award: res.aw || [],
    };
  }

  stop() {
    const P = this.play.P, G = this.game, o = G.coop.partner;
    this.set.show(false); this.set.boards.visible = false; for (const m of this.set.all) m.visible = false;
    this.clearUI(); document.body.classList.remove('breach-show'); this.ui.style.display = 'none'; this.ownKeys = false; this.started = false; this.opened = false; this.wasPair = false; this.F = null;
    this.unblink(); G.lookFree = false;
    P.canBreach = true; P.dashCD = 0; P.airHook = null; P.chomp = 0; P.auto = { forward: false }; P.pitch = clamp(wrapAngle(P.pitch), -1.2, 1.2); P.aimPitch = 0;
    if (P.mode === 'air') { P.mode = 'swim'; P.pos.y = Math.min(P.pos.y, -0.5); P.vel.set(0, 0, 0); }
    if (o) o.chomp = 0;
  }

  // ---------------------------------------------------------------- sounds
  sound(k, v = 0) {
    const A = this.game.audio; if (!A.ready) return; const t = A.now, N = (n) => 440 * 2 ** ((n - 69) / 12);
    switch (k) {
      case 'ring': [72, 79, 84].forEach((n, i) => A.pluck(t + i * 0.06, N(n), 0.2)); A.noiseHit(t, 0.5, 'bandpass', 500, 1900, 0.18, 1.2); for (let i = 0; i < 5; i++) A.bubble(t + i * 0.05, 0.12); break;
      case 'now': A.pluck(t, N(86), 0.13); break;
      case 'again': [71, 67].forEach((n, i) => A.pluck(t + i * 0.1, N(n), 0.18)); A.noiseHit(t, 0.35, 'bandpass', 900, 300, 0.14, 1.2); break;
      case 'up': A.noiseHit(t, 0.75, 'bandpass', 700, 2600, 0.36, 0.9); A.noiseHit(t + 0.05, 1.4, 'highpass', 4400, 3200, 0.03); A.splash(clamp(v / 14, 0.4, 1)); break;
      case 'flip': A.noiseHit(t, 0.2, 'bandpass', 500, 1700, 0.3, 2.2); A.pluck(t, N(67 + v * 4), 0.26); A.pluck(t + 0.05, N(74 + v * 4), 0.16); break;
      case 'plip': A.tone(t, 'sine', 480, 1300, 0.08, 0.3); A.noiseHit(t, 0.35, 'bandpass', 3600, 2400, 0.12); A.bubble(t + 0.12, 0.16); A.pluck(t + 0.12, N(88), 0.12); break;
      case 'splash': A.splash(clamp(0.45 + v * 0.5, 0.4, 1)); break;
      case 'slap': A.noiseHit(t, 0.1, 'bandpass', 2000, 600, 0.6, 0.5); A.tone(t, 'sine', 190, 48, 0.24, 0.42); A.splash(0.8); A.noiseHit(t + 0.12, 0.8, 'lowpass', 900, 160, 0.4); break;
      case 'soak': A.noiseHit(t + 0.08, 0.7, 'bandpass', 1200, 260, 0.6, 0.6); for (let i = 0; i < 9; i++) A.bubble(t + 0.35 + i * 0.09, 0.11); break;
      case 'call': [76, 71].forEach((n, i) => A.pluck(t + i * 0.09, N(n), 0.22)); break;
      case 'vote': A.noiseHit(t, 0.05, 'bandpass', 1300, 800, 0.4, 3); A.pluck(t, N(55 + v * 2), 0.18); break;
      case 'board': A.noiseHit(t, 0.06, 'bandpass', 900, 520, 0.55, 2.4); A.tone(t, 'triangle', 240, 150, 0.07, 0.3); A.pluck(t + 0.02, N(55 + [0, 0, 2, 4, 5, 7, 9, 11, 12, 14, 16][v]), 0.24); break;
      case 'total': [60, 64, 67].forEach((n) => A.pluck(t, N(n + (v >= 24 ? 5 : 0)), 0.18)); break;
      case 'cheer': for (let i = 0; i < 9; i++) { A.noiseHit(t + i * 0.14 + (i % 3) * 0.03, 0.11, 'lowpass', 760, 240, 0.42, 0.8); } for (let i = 0; i < 12; i++) A.noiseHit(t + 0.1 + i * 0.09, 0.022, 'bandpass', 2100, 1500, 0.24, 4); break;
      // (a pelican has next to no voice: a hoarse groan, three of them, and all that bill)
      case 'boo': for (const [f, d, g] of [[176, 0, 0.17], [148, 0.07, 0.17], [205, 0.13, 0.12]]) { A.tone(t + d, 'triangle', f, f * 0.62, 1.15, g); A.tone(t + d, 'sawtooth', f * 1.01, f * 0.6, 1.1, g * 0.22); } A.noiseHit(t, 1.1, 'bandpass', 520, 260, 0.26, 1.4); for (let i = 0; i < 10; i++) A.noiseHit(t + 0.25 + i * 0.075, 0.025, 'bandpass', 1700, 1200, 0.3, 4); break;
      case 'laugh': for (let i = 0; i < 7; i++) { A.tone(t + i * 0.13, 'triangle', 330 - i * 14, 230 - i * 10, 0.09, 0.2); A.noiseHit(t + i * 0.13, 0.03, 'bandpass', 1900, 1300, 0.26, 4); } break;
      case 'snore': for (let i = 0; i < 2; i++) { A.noiseHit(t + i * 1.05, 0.7, 'bandpass', 170, 330, 0.5, 3); A.tone(t + i * 1.05 + 0.72, 'sine', 620, 380, 0.28, 0.07); } break;
      case 'mullet': A.tone(t, 'sine', 240, 940, 0.16, 0.34); A.splash(0.35); A.whistle(0.3, 0.6); break;
      case 'smack': A.noiseHit(t, 0.07, 'bandpass', 2200, 800, 0.55, 0.8); A.tone(t, 'triangle', 520, 130, 0.2, 0.34); A.tone(t + 0.1, 'sine', 300, 720, 0.13, 0.25); break;
      case 'bonk': A.tone(t, 'sine', 320, 120, 0.16, 0.42); A.noiseHit(t, 0.09, 'bandpass', 1500, 500, 0.5, 0.9); for (let i = 0; i < 7; i++) A.noiseHit(t + 0.16 + i * 0.075, 0.035, 'bandpass', 1300, 800, 0.32, 2); break;
      case 'gulp': A.tone(t, 'sine', 340, 95, 0.2, 0.5); A.tone(t + 0.24, 'sine', 170, 300, 0.1, 0.25); break;
      case 'snap': A.noiseHit(t, 0.03, 'bandpass', 3400, 2800, 0.45, 0.8); A.noiseHit(t + 0.07, 0.04, 'bandpass', 2500, 2100, 0.36, 0.8); break;
      default:
    }
  }

  // ---------------------------------------------------------------- a crude player, for the tests: the keys and the aim a person has
  robot(dt) {
    const { play, S, game: G } = this, P = play.P, I = G.input, K = I.keys;
    if (!this.started || play.phase !== 'run' || !this.turn || this.F) { K.clear(); return; }
    const B = this.bot && this.bot.i === S.i && this.bot.n === play.n ? this.bot : (K.clear(), this.bot = { i: S.i, n: play.n, back: Math.random() < 0.4, flips: Math.random() < 0.18 ? 0 : Math.random() < 0.45 ? 1 : Math.random() < 0.7 ? 2 : Math.random() < 0.85 ? 3 : 4, late: (Math.random() + Math.random() - 1) * 0.16, dashY: Math.random() < 0.2 ? 6 + Math.random() * 3 : 0.8 + Math.random() * 3.6, fix: Math.random() < 0.6, seeAt: 0.4 + Math.random() * 1.6, off: Math.round((Math.random() + Math.random() + Math.random() - 1.5) * 3.6 - 1), fish: Math.random() < 0.85, fishV: 2.6 + (Math.random() + Math.random() - 1) * 6, veer: Math.random() < 0.25 ? 0.5 : (Math.random() - 0.5) * 0.3 });
    const hold = (k, v) => { if (v) K.add(k); else K.delete(k); };
    if (this.mine) {
      if (S.show || S.leap) { K.clear(); return; }
      // (she tries for what was called, more often than not)
      if (this.last && S.call >= 0 && !B.heard) { B.heard = true; if (Math.random() < 0.7) Object.assign(B, [{ flips: 2, back: true }, { flips: 3, back: false }, { flips: 0, fix: false }, { flips: 0, fix: false, veer: 0.5 }, { flips: 1, back: false, late: B.late / 3 }, { flips: 1, back: true }][S.call]); }
      if (P.mode === 'air') {
        const A = this.air; if (!A) return;
        // tuck for as long as the turns she wants need, a little too long or too short
        const need = (B.back ? 1.15 : 0.86) * Math.PI + B.flips * TAU - (B.flips ? 1.1 : 0), land = (P.vel.y + Math.sqrt(P.vel.y ** 2 + 2 * T.g * Math.max(0, P.pos.y))) / T.g;
        if (A.daze) B.hurt = true; // (knocked about, she finishes the turn only if there is time for it)
        const left = need + B.late * T.tuck - 0.5 - Math.abs(A.rot), go = B.flips > 0 && left > 0 && !(B.hurt && left / T.tuck + 0.5 > land);
        // (and with the turns done, or knocked about, she steers her nose round into the fall)
        const e = wrapAngle(Math.atan2(P.vel.y, Math.hypot(P.vel.x, P.vel.z)) - P.pitch), fix = !go && B.fix && Math.abs(e) > 0.4 && P.vel.y < -1;
        hold('Space', go); hold('KeyS', go ? B.back : fix && e > 0); hold('KeyW', go ? !B.back : fix && e < 0);
        return;
      }
      hold('KeyW', true);
      if (!S.ring) { const p = this.set.ringAt, dx = p.x - P.pos.x, dy = p.y - P.pos.y, dz = p.z - P.pos.z; P.aimYaw = Math.atan2(dx, dz); P.aimPitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)) - 0.1, -1.2, 1.2); } else {
        P.aimPitch = 1.3; P.aimYaw = HALF + B.veer; hold('Space', P.pitch < 1.0);
        if (P.pitch > 0.6 && P.pos.y > -B.dashY && P.dashCD <= 0) I.pressed.add('ShiftLeft');
      }
      return;
    }
    if (S.show) { K.clear(); return; }
    if (this.last && S.call < 0 && this.t - S.at > B.seeAt) I.pressed.add(`Digit${1 + (Math.random() * 3 | 0)}`);
    const o = this.body(this.leaper);
    if (!S.fish && B.fish && o && o.mode === 'air' && this.t - S.up > 0.35 && o.vel.y < B.fishV) I.pressed.add('KeyE');
    if (S.leap && !S.vote && this.t - S.down > B.seeAt) { const p = pelicans(S.leap, null), avg = (p[0] + p[1] + p[2]) / 3; I.pressed.add(`Digit${clamp(Math.round(avg + B.off), 1, 10) % 10}`); }
    hold('KeyA', !!(o && S.up && Math.sin(this.t) > 0.4)); hold('KeyD', !!(o && S.up && Math.sin(this.t) < -0.4));
  }
}
