// Games for two, out on the day at sea. This file is everything the games have in common; each game is one file in
// games/ and knows nothing of rooms, countdowns or cards.
//
//   opening     four buttons on the title screen, or T while out at sea. In a room either may pick, and both go
//   a round     dark: the game sets itself up and both windows say they are ready. Then its name and its one line,
//               3, 2, 1, go. When the game says it is over: a card with who won, a print, the tally between the two
//   again       R, at once. T picks another game, Enter swims on
//   in a room   the room's host decides what is not a turtle (`lead`); a round starts at a moment on the room's clock.
//               If one of them goes, the other finishes alone. A dropped line has a few seconds to come back
//
// A game is a class with:
//   static meta   { id, name, line, solo, keys, low }   (line: what to do, for two; solo: alone; low: a small score is good)
//   constructor(play)   build everything it will ever draw, once, hidden. No lights
//   setup()             in the dark, before every round: place P, put everything back. play.pair says if there are two
//   start()             the moment of "go"
//   update(dt, t)       every frame from the countdown to the end of the card. t: seconds since "go" (below 0 before it)
//   pack() / apply(d)   (optional) the lead's word on the shared things, 15 times a second, small arrays of numbers
//   on(k, data)         (optional) what the other window sent with play.send(k, data)
//   alone()             (optional) her partner left: carry on as the solo game from where it stands
//   card(res)           what the end card says: { title, sub, cells: [[value, label], ...], award: [slot0, slot1] }
//   stop()              put everything away (hidden, not disposed: the next round is a second away)
import * as THREE from 'three';
import { RiverRace } from './games/race.js';
import { KeepAway } from './games/keepaway.js';
import { BreachContest } from './games/breach.js';
import { HideSeek } from './games/hide.js';
import { mulberry32 } from '../core/util.js';
import { LensSplat, tickKit } from './kit.js';

export const GAMES = [RiverRace, KeepAway, BreachContest, HideSeek];
const svg = (d) => `<svg viewBox="0 0 32 32" aria-hidden="true">${d}</svg>`;
const ICONS = {
  race: svg('<path d="M3 23c5 0 5-5 10-5s5 5 10 5 4-3 6-3"/><path d="M3 28c5 0 5-4 10-4s5 4 10 4 4-3 6-3" opacity=".55"/><path d="M12 13V4l9 3-9 3"/>'),
  keepaway: svg('<path d="M4 21c4-10 13-14 22-9-3 0-4 1-5 3 3 1 5 3 6 6-3-2-6-2-8-1-5 2-9 1-11-1"/><path d="M10 6c2-3 5-3 6-1s3 2 5 0"/><path d="M22 12.5v.1"/>'),
  breach: svg('<path d="M3 26c4 0 4-2.500 8-2.500s5 2.500 9 2.500 5-2.500 9-2.500"/><path d="M8 19C8 9 14 5 20 7"/><path d="M16.500 4l4 3-3 4"/><path d="M24 12l1 2.200 2.400.3-1.700 1.600.4 2.400-2.100-1.200-2.100 1.200.4-2.400-1.700-1.600 2.400-.3z"/>'),
  hide: svg('<path d="M5 25c-1-9 4-15 11-15s12 6 11 15z"/><path d="M10 25c0-4 3-4 3-7s-3-3-3-5M16 25c0-5 3-4 3-8s-2-4-2-6M23 25c0-3-1-4 0-7" opacity=".6"/><path d="M13 21v.1M19 21v.1" stroke-width="2.600"/>'),
};
for (const g of GAMES) g.meta.icon = ICONS[g.meta.id] || '';
const KEY = 'hatchling.play', params = new URLSearchParams(location.search);
export const TINT = ['#ffd98a', '#8ff0dc']; // the two of them, by seat: the same in both windows
const RATE = 1 / 15, GRACE = 7, WAIT = 14;
const _v = new THREE.Vector3();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const el = (cls, html, tag = 'div') => { const d = document.createElement(tag); d.className = cls; if (html) d.innerHTML = html; return d; };
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } };

export class Play {
  constructor(game) {
    this.game = game;
    game.play = this;
    this.made = {}; // the games built so far
    this.cur = null; // the one being played
    this.phase = 'off'; // off | dark | wait | count | run | end
    this.n = 0; this.seed = 1; this.t = 0; this.t0 = 0; this.pair = false;
    this.best = load();
    this.ready = [false, false];
    this.pins = [];
    this.build();
    this.lens = new LensSplat(); // play.lens.throw('ink' | 'water', seconds)
  }

  // ---------------------------------------------------------------- who is who
  get on() { return this.phase !== 'off'; }
  get me() { return this.pair ? this.game.net.slot : 0; }
  get lead() { return !this.pair || this.game.net.isHost; }
  get P() { return this.game.player; }
  get other() { return this.pair ? this.game.coop.partner : null; } // (null for a moment if the line drops)
  turtle(slot) { return slot === this.me ? this.P : this.other; }
  name(slot) { return slot === this.me ? this.game.turtleName || 'You' : (this.other && this.other.name) || this.foe || 'Your partner'; }
  tint(slot) { return TINT[slot] || TINT[0]; }
  now() { return this.pair ? this.game.net.now() : performance.now(); }
  // a stream of numbers both windows draw alike (salt: one per purpose)
  random(salt = 0) { return mulberry32((this.seed ^ Math.imul(salt + 1, 0x9e3779b9)) >>> 0); }

  // ---------------------------------------------------------------- the screen
  build() {
    const hud = document.getElementById('hud') || document.body;
    // the line at the top: her side, the middle, the other side
    this.bar = el('play-bar hidden', '<div class="pb-side a"><b></b><i><u></u></i><em></em></div><div class="pb-mid"></div><div class="pb-side b"><em></em><i><u></u></i><b></b></div>');
    this.call = el('play-call'); this.count = el('play-count'); this.key = el('play-key');
    this.intro = el('play-intro', '<h2></h2><p></p><small></small><em></em>');
    this.pinBox = el('play-pins');
    this.esc = el('play-esc', '<b>Esc</b> leave');
    hud.append(this.bar, this.pinBox, this.call, this.count, this.key, this.intro, this.esc);
    this.endCard = el('play-end', '<div class="pe-print"></div><div class="pe-text"><div class="eyebrow"></div><h2></h2><p class="pe-sub"></p><div class="pe-cells"></div><p class="pe-tally"></p><div class="pe-keys"><span><kbd>R</kbd> again</span><span><kbd>T</kbd> another game</span><span><kbd>Enter</kbd> swim on</span></div></div>');
    this.pick = el('play-pick', `<div class="pp-box glass"><div class="eyebrow">Play</div><div class="pp-row">${GAMES.map((g, i) => `<div class="pp-t" data-i="${i}"><kbd>${i + 1}</kbd><i>${g.meta.icon || ''}</i><b>${g.meta.name}</b><span>${g.meta.short}</span></div>`).join('')}</div><div class="pp-foot"></div></div>`);
    document.body.append(this.endCard, this.pick);
    for (const d of this.pick.querySelectorAll('.pp-t')) d.onclick = () => this.choose(+d.dataset.i);
    // the way out of a game, on the pause panel
    const resume = document.getElementById('resumeBtn');
    this.quitBtn = el('together today-pause hidden', 'Leave the game', 'button');
    if (resume) resume.after(this.quitBtn);
    this.quitBtn.onclick = () => { this.quitBtn.blur(); this.quit(); this.game.resume(); };
    window.addEventListener('keydown', (e) => this.onKey(e));
  }
  // on the title screen, under Today's card
  titleRow() {
    const row = el('play-title', `<div class="today-head"><span class="eyebrow">Play</span><span class="pt-note">Alone, or the two of you</span></div><div class="pt-row">${GAMES.map((g, i) => `<button data-i="${i}" title="${esc(g.meta.short)}"><i>${g.meta.icon || ''}</i><span>${g.meta.name}</span></button>`).join('')}</div>`);
    for (const b of row.querySelectorAll('button')) b.onclick = () => { b.blur(); this.fromTitle(GAMES[+b.dataset.i].meta.id); };
    return row;
  }
  fromTitle(id) { const T = this.game.today; T.playNext = { id, n: this.n + 1, seed: (Math.random() * 1e9) | 0 }; T.start(); }

  onKey(e) {
    const G = this.game, T = G.today;
    if (e.target && e.target.tagName === 'INPUT') return;
    if (G.state !== 'play' || !T || !T.inOuting || (G.photo && G.photo.on) || (G.album && G.album.isOpen) || T.endOpen || e.repeat) return;
    if (this.picking) {
      const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (i >= 0 && GAMES[i]) this.choose(i);
      else if (['KeyT', 'Enter', 'Backspace'].includes(e.code)) this.showPick(false);
      return;
    }
    if (G.paused) return;
    if (e.code === 'KeyT' && (this.phase === 'off' || this.phase === 'end')) { this.showPick(true); return; }
    if (this.phase === 'end' && this.cardUp) {
      if (e.code === 'KeyR') this.propose(this.cur.constructor.meta.id);
      else if (e.code === 'Enter') this.leave(true);
    }
  }
  showPick(v) {
    this.picking = v;
    this.pick.classList.toggle('show', v);
    if (this.cardUp) this.endCard.classList.toggle('show', !v);
    const o = this.game.coop.partner;
    if (v) { this.pick.querySelector('.pp-foot').textContent = this.game.today.pair && o ? `${o.name} comes too  ·  T to close` : 'T to close'; this.game.audio.chirp(); }
  }
  choose(i) { this.showPick(false); this.propose(GAMES[i].meta.id); }

  // the score line. a, b: { v: words, k: 0..1 bar or null } for seat 0 and seat 1 (b: null alone)
  score(a, b, mid = '') {
    const mine = this.me, L = mine === 0 ? a : b, R = mine === 0 ? b : a, put = (side, o, slot) => {
      side.classList.toggle('off', !o);
      if (!o) return;
      const key = `${o.v}|${o.k == null ? '' : Math.round(o.k * 200)}|${slot}|${this.name(slot)}|${o.hot ? 1 : 0}`;
      if (side._k === key) return;
      side._k = key;
      side.style.setProperty('--c', this.tint(slot));
      side.classList.toggle('hot', !!o.hot);
      side.querySelector('b').textContent = slot < 2 && !o.name ? this.name(slot) : o.name || '';
      side.querySelector('em').textContent = o.v;
      const bar = side.querySelector('i');
      bar.style.display = o.k == null ? 'none' : '';
      if (o.k != null) bar.firstChild.style.width = `${Math.round(Math.max(0, Math.min(1, o.k)) * 100)}%`;
    };
    const s = this.bar.children;
    put(s[0], L, mine); put(s[2], R, 1 - mine);
    this.bar.classList.toggle('one', !R); // (alone, her bar fills like any other: left to right)
    if (this.midText !== mid) { this.midText = mid; s[1].textContent = mid; }
  }
  // a word that pops up and is gone: "Stolen!"
  say(text, kind = '', ms = 1300) {
    const c = this.call;
    c.textContent = text; c.className = `play-call ${kind}`; void c.offsetWidth; c.classList.add('show');
    clearTimeout(this.callTO); this.callTO = setTimeout(() => c.classList.remove('show'), ms);
  }
  // the one key that matters right now ('' for none): "E  Throw"
  keyHint(text) { if (text !== this.keyText) { this.keyText = text; this.key.innerHTML = text; this.key.classList.toggle('show', !!text); } }
  // a small mark over something, which waits at the edge of the screen while the thing is out of it. pos null: gone
  pin(i, pos, label = '', color = '#fff') {
    let p = this.pins[i];
    if (!p) { p = this.pins[i] = { el: el('play-pin', '<i></i><span></span>'), pos: new THREE.Vector3(), on: false }; this.pinBox.appendChild(p.el); }
    p.on = !!pos;
    if (!pos) { p.el.style.opacity = 0; return; }
    p.pos.copy(pos);
    if (p.label !== label) { p.label = label; p.el.lastChild.textContent = label; }
    if (p.color !== color) { p.color = color; p.el.style.setProperty('--c', color); }
  }
  drawPins() {
    const cam = this.game.camera, w = innerWidth, h = innerHeight;
    this.pinBox.style.opacity = this.intro.classList.contains('show') ? 0 : 1; // (they would lie across the words that say what to do)
    for (const p of this.pins) {
      if (!p || !p.on) continue;
      const d = _v.copy(p.pos).sub(cam.position).length();
      _v.copy(p.pos).project(cam);
      const behind = _v.z > 1;
      let x = _v.x, y = _v.y;
      if (behind) { x = -x; y = -y; }
      // (clear of the score above and of the dash bar below)
      const m = Math.max(Math.abs(x) / 0.94, y > 0 ? y / 0.8 : -y / 0.72), out = behind || m > 1;
      if (out) { const k = 1 / Math.max(m, 1e-3); x *= k; y *= k; }
      const px = ((x + 1) / 2) * w, half = p.label.length * 3.6 + 12, sx = Math.round(Math.min(w - half, Math.max(half, px)) - px);
      p.el.style.transform = `translate(${px}px, ${((1 - y) / 2) * h}px)`;
      if (p.sx !== sx) { p.sx = sx; p.el.lastChild.style.marginLeft = `${sx}px`; } // (the words never run off the side)
      p.el.style.opacity = out ? 1 : Math.max(0, Math.min(0.9, (d - 5) / 8));
      p.el.classList.toggle('out', out);
      if (out) p.el.style.setProperty('--a', `${Math.atan2(x, y)}rad`);
    }
  }

  // ---------------------------------------------------------------- starting a round
  get(id) { const C = GAMES.find((g) => g.meta.id === id); if (!C) return null; return this.made[id] || (this.made[id] = new C(this)); }
  // she picked a game (or "again"): both windows go
  propose(id) {
    const R = { id, n: this.n + 1, seed: (Math.random() * 1e9) | 0, by: this.game.turtleName };
    if (this.going && this.going.id === id) return;
    if (this.game.today.pair) this.game.net.event('pl', { k: 'go', ...R });
    this.go(R);
  }
  async go(R) {
    this.going = R; // (a word from the other seat may still change it, until the dark)
    if (this.busy) return;
    this.busy = true;
    const G = this.game;
    try {
      this.showPick(false); this.hideCard();
      await G.ui.fade(1, 320);
      if (!G.today.inOuting) return;
      do { R = this.going; await G.unseen(() => this.prepare(R)); } while (this.going !== R);
      G.ui.fade(0, 420);
    } finally { this.busy = false; this.going = null; }
  }
  // still dark. (Also called by the outing itself, when the game was picked on the title screen)
  prepare(R) {
    const G = this.game, P = G.player, first = !this.on;
    if (this.cur) this.putAway();
    const o = G.coop.partner;
    this.pair = !!(G.today.inRoom && o && (G.today.partnerIn || R.wait));
    this.foe = o ? o.name : ''; this.goneT = 0;
    this.n = R.n; this.seed = R.seed; this.waitT = 0; this.res = null; this.streamT = 0; this.t = -9; this.t0 = 0; this.shot = null; this.cardUp = false; this.otherGone = false;
    if (this.readyFor !== `${R.n}|${R.seed}`) { this.ready = [false, false]; this.readyFor = `${R.n}|${R.seed}`; }
    if (first) { this.sys = { ...G.sys }; G.today.quietly(true); G.ui.hush = true; }
    Object.assign(G.sys, { food: false, shells: false, sharks: false, currents: false });
    G.hud({ meters: true });
    document.body.classList.add('playing');
    this.phase = 'wait';
    this.cur = this.get(R.id);
    const m = this.cur.constructor.meta;
    document.body.dataset.game = m.id;
    P.health = P.maxHealth; P.breath = 1; P.dashCD = 0; P.slowT = 0; P.control = true; P.visible = true; P.airHook = null; P.mod = 1; P.turnMod = 1; P.dashRest = 2.3; P.fair = true;
    G.ui.prompt(''); G.ui.compass(null); G.ui.tips(''); G.ui.warn(0);
    for (let i = 0; i < this.pins.length; i++) this.pin(i, null);
    this.keyHint(''); this.score({ v: '' }, this.pair ? { v: '' } : null, '');
    this.cur.setup();
    G.rig.override = null; G.rig.snap(P);
    this.bar.classList.remove('hidden');
    this.intro.children[0].textContent = m.name;
    this.intro.children[1].textContent = this.pair ? m.line : m.solo;
    this.intro.children[3].textContent = R.by && R.by !== G.turtleName ? `${R.by} is calling you` : '';
    this.intro.children[2].innerHTML = (!this.pair && m.soloKeys) || m.keys || '';
    this.intro.classList.add('show');
    this.ready[this.me] = true;
    this.quitBtn.classList.remove('hidden');
    { const r = document.getElementById('resumeBtn'); if (r) r.after(this.quitBtn); } // (first under Resume, whatever else stands there)
    if (this.pair) G.net.event('pl', { k: 'rdy', n: this.n, seed: this.seed });
  }
  setStart(t0) {
    this.t0 = t0; this.phase = 'count'; this.said = 4;
    this.t = (this.now() - t0) / 1000;
  }

  // ---------------------------------------------------------------- every frame (the outing calls it before she moves)
  update(dt) {
    if (!this.on) return;
    const G = this.game, P = G.player;
    P.breath = 1; P.health = P.maxHealth;
    if (this.pair) for (let s = 0; s < 2; s++) { const o = this.turtle(s); if (o && o.model && o.model.setMark) o.model.setMark(this.tint(s)); } // (which one is which)
    // ---- the other one: still there?
    if (this.pair && !G.coop.partner) { this.goneT += dt; if (this.goneT > GRACE) this.goAlone(); } else this.goneT = 0;
    if (this.phase === 'wait') {
      this.waitT += dt;
      if (this.pair && !this.ready[1 - this.me]) {
        this.count.textContent = this.waitT > 1.2 ? `Waiting for ${this.name(1 - this.me)}` : '';
        this.count.className = 'play-count words show';
        if (this.waitT > WAIT) this.goAlone();
      } else if (this.lead) {
        // (time to read one line, a little less when they have just played it)
        const t0 = this.now() + (this.again === this.cur ? 3300 : 5200);
        this.again = this.cur;
        if (this.pair) G.net.setShared({ pl: { id: this.cur.constructor.meta.id, n: this.n, seed: this.seed, t0 } });
        this.setStart(t0);
      }
    } else {
      const want = (this.now() - this.t0) / 1000;
      if (!this.pair) this.t += dt; else { this.t += dt; const e = want - this.t; this.t += Math.abs(e) > 0.4 ? e : e * Math.min(1, dt * 2); }
    }
    if (this.phase === 'count') {
      const c = Math.ceil(-this.t);
      if (c !== this.said) {
        this.said = c;
        if (c <= 3 && c > 0) { this.count.textContent = c; this.count.className = 'play-count'; void this.count.offsetWidth; this.count.classList.add('show'); this.tick(c); }
        else if (c > 3) this.count.classList.remove('show');
      }
      if (c <= 1) this.intro.classList.remove('show');
      if (this.t >= 0) {
        this.phase = 'run';
        this.intro.classList.remove('show');
        this.count.textContent = 'Go'; this.count.className = 'play-count go'; void this.count.offsetWidth; this.count.classList.add('show');
        setTimeout(() => this.count.classList.remove('show'), 700);
        this.tick(0);
        this.guard('start');
      }
    }
    tickKit(G.time);
    this.guard('update', dt, this.phase === 'wait' ? -9 : this.t);
    if (this.pair && this.lead && this.cur && this.cur.pack && (this.phase === 'run' || this.phase === 'count')) {
      this.streamT += dt;
      if (this.streamT >= RATE) { this.streamT %= RATE; const d = this.cur.pack(); if (d) G.net.event('pl', { k: 'w', n: this.n, d }); }
    }
    // (not while the next round is on its way: the old card came back up during the fade and stayed over the new one)
    if (this.phase === 'end' && !this.cardUp && !this.going && (this.endT += dt) > (this.cur.constructor.meta.hold ?? 1.8)) this.showCard();
  }
  // after the lens has moved
  late() { if (this.on) this.drawPins(); }
  // (a stumble in a game must not take the day at sea with it)
  guard(fn, ...a) { try { if (this.cur && this.cur[fn]) return this.cur[fn](...a); } catch (e) { if (this.broke !== this.n) { this.broke = this.n; console.error(`play: ${fn}`, e); } } return undefined; }
  tick(c) { const A = this.game.audio; if (!A.ready) return; const t = A.now; if (c > 0) A.pluck(t, 523.25, 0.3); else [523.25, 783.99, 1046.5].forEach((f, i) => A.pluck(t + i * 0.05, f, 0.26)); }

  // ---------------------------------------------------------------- the end of a round
  // The lead's window says how it ended. res: { win: 0 | 1 | -1 (a draw) | null (alone), ... whatever the game's card needs }
  finish(res) {
    if (this.phase !== 'run' || !this.lead) return;
    if (this.pair) {
      const who = [this.name(0), this.name(1)], id = this.cur.constructor.meta.id, all = { ...(this.game.net.shared.pt || {}) }, T = { ...(all[id] || {}) };
      if (res.win === 0 || res.win === 1) { const k = who[0] === who[1] ? `${who[res.win]} ${res.win + 1}` : who[res.win]; T[k] = (T[k] || 0) + 1; }
      all[id] = T;
      this.game.net.setShared({ pt: all, pr: { n: this.n, seed: this.seed, res } });
    }
    this.ended(res);
  }
  ended(res) {
    if (this.phase === 'end' || !this.cur) return;
    this.phase = 'end'; this.res = res; this.endT = 0;
    this.keyHint('');
    this.guard('over', res);
  }
  // a time or a score worth keeping: { best, fresh }
  record(id, value, low = false) {
    const b = this.best[id], fresh = value != null && (b == null || (low ? value < b : value > b));
    if (fresh) { this.best[id] = value; try { localStorage.setItem(KEY, JSON.stringify(this.best)); } catch (e) { /* storage unavailable */ } }
    return { best: this.best[id], was: b, fresh };
  }
  keep(id, value) { this.best[id] = value; try { localStorage.setItem(KEY, JSON.stringify(this.best)); } catch (e) { /* storage unavailable */ } }

  showCard() {
    const E = this.endCard, c = this.guard('card', this.res) || { title: 'Good game' }, m = this.cur.constructor.meta, q = (s) => E.querySelector(s);
    this.cardUp = true; this.bar.classList.add('away'); // (the card has the numbers)
    q('.eyebrow').textContent = m.name;
    q('h2').textContent = c.title;
    q('.pe-sub').textContent = c.sub || '';
    q('.pe-cells').innerHTML = (c.cells || []).map(([v, k, slot]) => `<div${slot != null ? ` style="--c:${this.tint(slot)}"` : ''}><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('');
    const T = this.pair && (this.game.net.shared.pt || {})[m.id], names = [this.name(0), this.name(1)];
    const key = (i) => (names[0] === names[1] ? `${names[i]} ${i + 1}` : names[i]);
    q('.pe-tally').textContent = T ? `Between you two: ${names[0]} ${T[key(0)] || 0}  ·  ${names[1]} ${T[key(1)] || 0}` : c.foot || '';
    E.classList.toggle('won', !!this.pair && this.res.win === this.me);
    this.tellGone();
    E.classList.add('show');
    const A = this.game.audio;
    if (A.ready) { const up = !this.pair || this.res.win === this.me || this.res.win === -1, t = A.now; (up ? [60, 64, 67, 72, 76] : [67, 64, 60]).forEach((k, i) => A.pluck(t + i * (up ? 0.09 : 0.16), 440 * 2 ** ((k - 69) / 12), 0.24)); }
  }
  // the other one has swum on from the card
  tellGone() { if (this.cardUp && this.otherGone && this.pair) this.endCard.querySelector('.pe-tally').textContent = `${this.name(1 - this.me)} swam on. R asks for one more`; }
  hideCard() { this.cardUp = false; this.endCard.classList.remove('show'); this.bar.classList.remove('away'); }

  // A print of what is on the screen now, for the card and the scrapbook (taken right after the frame is drawn)
  snap(caption) { this.want = caption; }
  afterFrame() {
    if (!this.want) return;
    const cap = this.want, G = this.game, box = this.endCard.querySelector('.pe-print');
    this.want = null;
    if (!G.album || !G.album.scrap) return;
    G.album.scrap.keep(G.renderer.domElement, cap).then((p) => { if (p && this.on) { box.style.backgroundImage = `url(${G.album.scrap.url(p)})`; box.classList.add('has'); } }).catch(() => {});
  }

  // ---------------------------------------------------------------- leaving
  putAway() {
    this.guard('stop');
    const P = this.game.player, o = this.game.coop.partner;
    for (const q of [P, o]) if (q && q.model && q.model.setMark) q.model.setMark(null);
    P.mod = 1; P.turnMod = 1; P.dashRest = 2.3; P.fair = false; P.airHook = null; P.visible = true; P.control = true;
    this.game.rig.override = null; this.game.rig.distScale = 1; this.game.rig.wide = 0;
    this.lens.clear(); this.keyHint(''); this.intro.classList.remove('show'); this.count.classList.remove('show'); this.call.classList.remove('show');
    this.endCard.querySelector('.pe-print').classList.remove('has');
    for (let i = 0; i < this.pins.length; i++) this.pin(i, null);
    this.cur = null;
  }
  // back to the free sea. tell: say so to the other window (hers goes on alone if a round is under way)
  leave(tell) {
    if (!this.on) return;
    const G = this.game, mid = this.phase !== 'end';
    if (tell && this.pair) G.net.event('pl', { k: 'bye', n: this.n, mid });
    this.hideCard(); this.showPick(false);
    this.putAway();
    this.phase = 'off'; this.pair = false; this.again = null; G.ui.hush = false;
    document.body.classList.remove('playing'); delete document.body.dataset.game;
    this.bar.classList.add('hidden');
    this.quitBtn.classList.add('hidden');
    if (this.sys) Object.assign(G.sys, this.sys);
    if (G.today.inOuting) { G.today.quietly(false); G.ui.toast('T to play again whenever you like', 'good'); }
  }
  quit() { this.leave(true); }
  goAlone() {
    if (!this.pair) return;
    const who = this.name(1 - this.me), was = this.me;
    if (this.phase === 'end') { this.pair = false; return; }
    this.t0 = performance.now() - this.t * 1000;
    this.guard('beforeAlone', was);
    this.pair = false; this.ready = [true, false];
    this.say(this.phase === 'wait' ? `${who} is not here. On your own, then` : `${who} left. Finish it for the both of you`, '', 2600);
    this.guard('alone', was);
  }

  // ---------------------------------------------------------------- the other window
  send(k, d) { if (this.pair) this.game.net.event('pl', { k: 'g', n: this.n, g: k, d }); }
  onEvent(m, from) {
    const G = this.game;
    if (!m || !G.today) return;
    if (m.k === 'go') {
      if (!G.today.inOuting || typeof m.n !== 'number') return;
      const mine = this.going;
      // (both pressed at once: the lower seat's pick stands)
      if (mine && mine.n === m.n && from > G.net.slot) return;
      if (!mine && m.n <= this.n && this.on && this.phase !== 'end') return;
      this.go({ id: m.id, n: m.n, seed: m.seed, by: this.on && !this.otherGone ? '' : m.by }); // (by: she was swimming about, so she is told who calls)
      return;
    }
    if (m.k === 'rdy') {
      if (m.n === this.n && m.seed === this.seed) this.ready[from] = true;
      else { this.ready = [false, false]; this.ready[from] = true; this.readyFor = `${m.n}|${m.seed}`; } // (she is ahead: this window is still loading)
      return;
    }
    if (!this.on || m.n !== this.n) return;
    if (m.k === 'w') { if (!this.lead) this.guard('apply', m.d); } else if (m.k === 'g') this.guard('on', m.g, m.d, from);
    else if (m.k === 'bye') { if (m.mid === false) { this.otherGone = true; this.tellGone(); } else this.goAlone(); }
  }
  onShared(p) {
    if (!this.on || !this.pair) return;
    if (p.pl && p.pl.n === this.n && p.pl.seed === this.seed && this.phase === 'wait') this.setStart(p.pl.t0);
    if (p.pr && p.pr.n === this.n && p.pr.seed === this.seed && this.phase !== 'end') this.ended(p.pr.res);
  }
  // (back after a dropped line: whatever the room decided meanwhile)
  onWelcome() { this.onShared(this.game.net.shared || {}); }
}
