// Games for two, out on the day at sea. This file is everything the games have in common; each game is one file in
// games/ and knows nothing of rooms, countdowns or cards.
//
//   opening     "Games" on the title screen, or T while out at sea. In a room either may pick, and both go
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
//   framed()            (optional) right after a frame was drawn: the only moment the canvas can be read
//   stop()              put everything away (hidden, not disposed: the next round is a second away)
//
// More a game may have or use
//   meta.tab            its name in one short word, for the title screen
//   meta.own            for one alone, also in a room: the partner swims on and is not brought along
//   meta.place          not a game but a place or a thing of their own (the bottle, the cove): it stands in its own row
//   meta.soon           still being built: shown nowhere, but ?play=<id> goes there (and ?soon shows it)
//   static World        a class made once when the sea is loaded, constructor(play), update(dt): what is always there, in the free
//                       sea and in a life (a stretch of reef they cleaned, an octopus in a jar). play.worlds[id] is it
//   play.door({ id, at, r, text, x, when })   E beside this spot in the free sea starts it. at: a Vector3 it may move, x: comes back as play.x
//   play.propose(id, x) and play.x            a round with something to say about it (small plain JSON)
//   play.badge(id, text)                      a small gold word on its button on the title screen, and on the sheet of games ('' for none)
//   card() may also say: find (what the sea gives them, a treasure's id; left out: anything; null: nothing) and again: false (no R)
import * as THREE from 'three';
import { RiverRace } from './games/race.js';
import { KeepAway } from './games/keepaway.js';
import { BreachContest } from './games/breach.js';
import { HideSeek } from './games/hide.js';
import { BigSweep } from './games/sweep.js';
import { OctopusHat } from './games/octopus.js';
import { CrabRun } from './games/crabs.js';
import { OldWhale } from './games/whale.js';
import { ToothGame } from './games/teeth.js';
import { Bottle } from './games/bottle.js';
import { Cove } from './games/cove.js';
import { TrustMe } from './games/slab.js';
import { mulberry32 } from '../core/util.js';
import { LensSplat, tickKit } from './kit.js';

const params = new URLSearchParams(location.search);
const ALL = [RiverRace, KeepAway, BreachContest, HideSeek, BigSweep, OctopusHat, CrabRun, OldWhale, TrustMe, ToothGame, Bottle, Cove];
const shown = ALL.filter((g) => !g.meta.soon || params.has('soon'));
export const GAMES = shown.filter((g) => !g.meta.place), PLACES = shown.filter((g) => g.meta.place);
const PICK = [...GAMES, ...PLACES], letter = (g) => g.meta.id[0].toUpperCase(); // the games by the keys 1 to 9 and 0, their own places by a letter
// rows of a menu, as even as they come: 7 is 4 and 3, never 6 and 1
const lines = (list, most) => { const k = Math.max(1, Math.ceil(list.length / most)), out = []; let i = 0; for (let r = 0; r < k; r++) { const n = Math.ceil((list.length - i) / (k - r)); out.push(list.slice(i, i + n)); i += n; } return out; };
const svg = (d) => `<svg viewBox="0 0 32 32" aria-hidden="true">${d}</svg>`;
const BALL = svg('<circle cx="16" cy="16" r="11.5"/><path d="M16 4.5c-5 6-5 17 0 23M16 4.5c5.5 4 8.5 12 7.5 20M5 13c6-3.5 15-4 22-1"/>');
const ICONS = {
  race: svg('<path d="M3 23c5 0 5-5 10-5s5 5 10 5 4-3 6-3"/><path d="M3 28c5 0 5-4 10-4s5 4 10 4 4-3 6-3" opacity=".55"/><path d="M12 13V4l9 3-9 3"/>'),
  keepaway: svg('<path d="M4 21c4-10 13-14 22-9-3 0-4 1-5 3 3 1 5 3 6 6-3-2-6-2-8-1-5 2-9 1-11-1"/><path d="M10 6c2-3 5-3 6-1s3 2 5 0"/><path d="M22 12.5v.1"/>'),
  breach: svg('<path d="M3 26c4 0 4-2.500 8-2.500s5 2.500 9 2.500 5-2.500 9-2.500"/><path d="M8 19C8 9 14 5 20 7"/><path d="M16.500 4l4 3-3 4"/><path d="M24 12l1 2.200 2.400.3-1.700 1.600.4 2.400-2.100-1.200-2.100 1.200.4-2.400-1.700-1.600 2.400-.3z"/>'),
  hide: svg('<path d="M5 25c-1-9 4-15 11-15s12 6 11 15z"/><path d="M10 25c0-4 3-4 3-7s-3-3-3-5M16 25c0-5 3-4 3-8s-2-4-2-6M23 25c0-3-1-4 0-7" opacity=".6"/><path d="M13 21v.1M19 21v.1" stroke-width="2.600"/>'),
};
Object.assign(ICONS, {
  sweep: svg('<path d="M8 4c5 4 11 4 16 0"/><path d="M8 4c0 9 3 17 8 22 5-5 8-13 8-22"/><path d="M11 6c1 8 3 14 5 20M21 6c-1 8-3 14-5 20M9 11c4 3 10 3 14 0M11 17c3 2 7 2 10 0" opacity=".55"/>'),
  octopus: svg('<path d="M9 15c-1-7 3-11 7-11s8 4 7 11"/><path d="M9 15c0 5-5 4-5 9M12 17c0 5-3 5-3 10M16 17v10M20 17c0 5 3 5 3 10M23 15c0 5 5 4 5 9"/><path d="M13.500 12v.1M18.500 12v.1" stroke-width="2.600"/>'),
  crabs: svg('<path d="M8 19c0-4 4-6 8-6s8 2 8 6-4 6-8 6-8-2-8-6z"/><path d="M9 15C5 14 4 10 6 6c1 2 3 3 4 2M23 15c4-1 5-5 3-9-1 2-3 3-4 2"/><path d="M8 21l-4 2M9 24l-3 3M24 21l4 2M23 24l3 3" opacity=".6"/><path d="M13.500 12V9M18.500 12V9"/>'),
  whale: svg('<path d="M3 19c3-6 9-8 15-7 5 1 7 4 8 8-6 5-17 6-23-1z"/><path d="M26 20c1-2 2-3 4-3"/><path d="M14 9c0-3-2-4-4-4M14 9c0-3 2-4 4-4" opacity=".7"/><path d="M9 18v.1" stroke-width="2.600"/>'),
  teeth: svg('<path d="M5 8c3-3 7-4 11-1 4-3 8-2 11 1-1 4-3 5-5 6-1 6-3 11-6 14-3-3-5-8-6-14-2-1-4-2-5-6z"/><path d="M10 14c4-3 8-3 12 0" opacity=".6"/><path d="M26 20v5M23.500 22.500h5" opacity=".7"/>'),
  bottle: svg('<path d="M13 4h6M14 4v6c0 2-4 3-4 7v9c0 1.500 1 2 2 2h8c1 0 2-.5 2-2v-9c0-4-4-5-4-7V4"/><path d="M13 18h6v6h-6z" opacity=".7"/>'),
  slab: svg('<path d="M4 25h24M6 25v-4M26 25v-4"/><path d="M5 20L25 8"/><path d="M9.500 17.500l2.500 1.500M14 14.700l2.500 1.500M18.500 12l2.500 1.500" opacity=".6"/><path d="M25 8c1.500-2 3-2 4-1"/><path d="M14 24c0-2 1.500-3 3-3s3 1 3 3" opacity=".8"/>'),
  cove: svg('<path d="M4 26c1-9 3-14 7-16 2 3 2 6 2 8M28 26c-1-9-3-14-7-16-2 3-2 6-2 8"/><path d="M4 26h24"/><path d="M13 26c0-3 1.500-5 3-5s3 2 3 5M16 21v5" opacity=".7"/>'),
});
for (const g of ALL) g.meta.icon = ICONS[g.meta.id] || '';
const KEY = 'hatchling.play';
export const TINT = ['#ffd23f', '#ff5cc8']; // the two of them, by seat: the same in both windows. (sun yellow and orchid: the two that are still two colors, and neither the water's, at 25 units)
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
    this.x = null; this.worlds = {}; this.doors = []; this.near = null;
    this.build();
    this.lens = new LensSplat(); // play.lens.throw('ink' | 'water', seconds)
  }

  // ---------------------------------------------------------------- who is who
  get on() { return this.phase !== 'off'; }
  get me() { return this.pair ? this.game.net.slot : 0; }
  get lead() { const N = this.game.net; return !this.pair || (N.active ? N.isHost : this.led); } // (with the line down, as it was)
  get P() { return this.game.player; }
  get other() { return this.pair ? this.game.coop.partner : null; } // (null for a moment if the line drops)
  // is the other one's window there right now? (her turtle is kept in her place while a line is down: net/coop.js)
  get here() { return this.pair && this.game.coop.here; }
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
    this.esc = el('play-esc', '<b>Esc</b> pause or leave');
    hud.append(this.bar, this.pinBox, this.call, this.count, this.key, this.intro, this.esc);
    this.endCard = el('play-end', '<div class="pe-print"></div><div class="pe-text"><div class="eyebrow"></div><h2></h2><p class="pe-sub"></p><div class="pe-cells"></div><div class="pe-find"></div><p class="pe-tally"></p><div class="pe-keys"><span><kbd>R</kbd> again</span><span><kbd>T</kbd> another game</span><span><kbd>Enter</kbd> swim on</span></div></div>');
    const tile = (g) => { const i = PICK.indexOf(g); return `<div class="pp-t" data-i="${i}" data-id="${g.meta.id}"><kbd>${g.meta.place ? letter(g) : (i + 1) % 10}</kbd><i>${g.meta.icon}</i><b>${g.meta.name}</b><span>${g.meta.short}</span></div>`; };
    const row = (L, c = '') => `<div class="pp-row ${c}">${L.map(tile).join('')}</div>`;
    this.pick = el('play-pick', `<div class="pp-box glass"><div class="eyebrow">Play</div>${lines(GAMES, 5).map((L) => row(L)).join('')}${PLACES.length ? row(PLACES, 'own') : ''}<div class="pp-foot"></div></div>`);
    this.pick.classList.toggle('many', PICK.length > 4);
    document.body.append(this.endCard, this.pick);
    for (const d of this.pick.querySelectorAll('.pp-t')) d.onclick = () => this.choose(+d.dataset.i);
    // the way out of a game, on the pause panel
    const resume = document.getElementById('resumeBtn');
    this.quitBtn = el('together today-pause hidden', 'Leave the game', 'button');
    if (resume) resume.after(this.quitBtn);
    this.quitBtn.onclick = () => { this.quitBtn.blur(); this.quit(); this.game.resume(); };
    window.addEventListener('keydown', (e) => this.onKey(e));
  }
  // on the title screen: one door for all the games, and the sheet behind it
  titleRow(after) {
    const b = (g) => `<button data-id="${g.meta.id}" title="${esc(g.meta.short)}"><i>${g.meta.icon}</i><span>${g.meta.tab || g.meta.name}</span></button>`;
    const door = el('guide-btn', `<i class="sr-i">${BALL}</i><b>Games</b>`, 'button'); door.id = 'gamesBtn'; door.dataset.sheet = 'gamesSheet'; door.title = 'Alone, or the two of you'; door.setAttribute('aria-haspopup', 'dialog');
    after.after(door);
    const sheet = el('t-sheet', `<div class="t-box play-title"><div class="t-head"><h2>Games</h2><span class="pt-note">Alone, or the two of you</span><button class="t-close">Close</button></div>${lines(GAMES, 5).map((L) => `<div class="pt-row">${L.map(b).join('')}</div>`).join('')}</div>`);
    sheet.id = 'gamesSheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'Games');
    document.getElementById('title').append(sheet);
    for (const q of sheet.querySelectorAll('.pt-row button')) q.onclick = () => { q.blur(); this.sheet(null); this.fromTitle(q.dataset.id); };
    this.titleFolds();
  }
  // what is theirs and not a game: beside the field guide, two more doors
  placeRow(dock) {
    for (const g of PLACES) {
      const b = el('guide-btn', `<i class="sr-i">${g.meta.icon}</i><b>${g.meta.tab || g.meta.name}</b>`, 'button');
      b.dataset.id = g.meta.id; b.title = g.meta.short; b.onclick = () => { b.blur(); this.fromTitle(g.meta.id); }; dock.append(b);
    }
  }
  // the folds of the title: a sheet over it (the games, the keys), one at a time, and the facts about her kind on the back of her panel
  titleFolds() {
    const T = document.getElementById('title'), about = document.getElementById('aboutBtn');
    for (const b of T.querySelectorAll('[data-sheet]')) b.onclick = () => this.sheet(b.dataset.sheet, b);
    for (const s of T.querySelectorAll('.t-sheet')) s.onclick = (e) => { if (e.target === s || e.target.closest('.t-close')) this.sheet(null, this.sheetFrom); };
    about.onclick = () => about.setAttribute('aria-expanded', about.parentElement.classList.toggle('about'));
    // Enter begins her life, unless the keyboard has walked to another button: then it presses that one, as Space does. Tab walks
    // round the title and nowhere else (the game's own keys leave it no Tab), Esc closes a sheet
    window.addEventListener('keydown', (e) => {
      const G = this.game, k = e.code, at = document.activeElement;
      if (G.state !== 'title' || [G.album && G.album.isOpen, G.shellshop && G.shellshop.open, G.begins && G.begins.open, G.bottlePanel && G.bottlePanel.on].some(Boolean)) return;
      if (k === 'Escape' && this.sheetUp) { e.preventDefault(); e.stopPropagation(); this.sheet(null, this.sheetFrom); }
      else if ((k === 'Enter' && this.sheetUp) || (['Enter', 'Space'].includes(k) && this.walked && at && at.matches('#title :is(button, a)'))) e.stopPropagation();
      else if (k === 'Tab') {
        const F = [...T.querySelectorAll('button, input, a[href]')].filter((q) => !q.closest('[inert]') && q.checkVisibility({ visibilityProperty: true })), i = F.indexOf(at);
        e.preventDefault(); e.stopPropagation(); this.walked = true;
        const q = i < 0 ? F.find((x) => x.id === 'beginBtn') || F[0] : F[(i + (e.shiftKey ? F.length - 1 : 1)) % F.length]; if (q) q.focus();
      }
    }, true);
    window.addEventListener('pointerdown', () => { this.walked = false; }, true); // (a button the mouse has pressed does not keep Enter)
  }
  // (from: the button it was opened with, or on closing the one that has the keyboard again)
  sheet(id, from) {
    const T = document.getElementById('title');
    if (!T || (id ? this.game.state !== 'title' : !this.sheetUp)) return;
    this.sheetUp = id; if (id) this.sheetFrom = from;
    for (const e of T.children) { const s = e.classList.contains('t-sheet'), on = e.id === id; if (s) e.classList.toggle('open', on); e.inert = s ? !on : !!id; }
    const q = id ? document.querySelector(`#${id} .t-close`) : from; if (q) q.focus({ preventScroll: true });
  }
  badge(id, text = '') { for (const q of document.querySelectorAll(`.sea-row [data-id="${id}"], .play-title [data-id="${id}"], .pp-t[data-id="${id}"]`)) { q.dataset.badge = text; q.classList.toggle('badged', !!text); } }
  fromTitle(id, x = null) {
    const T = this.game.today, C = ALL.find((g) => g.meta.id === id);
    // (a game may ask something first, on the title screen: a bottle wants its letter written)
    if (x === null && C && C.asks && C.asks(this, (y) => this.fromTitle(id, y))) return;
    T.playNext = { id, n: this.n + 1, seed: (Math.random() * 1e9) | 0, x, own: !!(C && C.meta.own) }; T.start();
  }

  onKey(e) {
    const G = this.game, T = G.today;
    if (e.target && e.target.tagName === 'INPUT') return;
    if (G.state !== 'play' || !T || !T.inOuting || (G.photo && G.photo.on) || (G.album && G.album.isOpen) || T.endOpen || e.repeat) return;
    if (this.picking) {
      const i = /^Digit\d$/.test(e.code) ? (+e.code[5] + 9) % 10 : PICK.findIndex((g) => g.meta.place && e.code === `Key${letter(g)}`);
      if (PICK[i] && (i < GAMES.length || !/^Digit/.test(e.code))) this.choose(i);
      else if (['KeyT', 'Enter', 'Backspace'].includes(e.code)) this.showPick(false);
      return;
    }
    if (G.paused) return;
    if (e.code === 'KeyT' && (this.phase === 'off' || this.phase === 'end')) { this.showPick(true); return; }
    if (e.code === 'KeyE' && this.phase === 'off' && this.near && !this.busy) { const d = this.near; this.propose(d.id, d.x ?? null); return; }
    // (whoever has seen enough of the end has the card at once)
    if (this.phase === 'end' && !this.cardUp && !this.going && this.endT > 0.7 && (e.code === 'KeyR' || e.code === 'Enter')) { this.endT = 99; return; }
    if (this.phase === 'end' && this.cardUp) {
      if (e.code === 'KeyR') { if (this.again_ !== false) this.propose(this.cur.constructor.meta.id, this.x); }
      else if (e.code === 'Enter') this.leave(true);
    }
  }
  showPick(v) {
    this.picking = v;
    this.pick.classList.toggle('show', v); document.body.classList.toggle('picking', v);
    if (this.cardUp) this.endCard.classList.toggle('show', !v);
    const o = this.game.coop.partner;
    if (v) { this.doorHint(null); this.pick.querySelector('.pp-foot').textContent = this.game.today.pair && o ? `${o.name} comes too  ·  T to close` : 'T to close'; this.game.audio.chirp(); }
  }
  choose(i) {
    const C = PICK[i], id = C.meta.id;
    this.showPick(false);
    if (C.asks && C.asks(this, (y) => this.propose(id, y))) return;
    this.propose(id);
  }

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
    p.on = !!pos; p.asked = null;
    if (!pos) { p.el.style.opacity = 0; return; }
    p.pos.copy(pos);
    if (p.label !== label) { p.label = label; p.el.lastChild.textContent = label; }
    if (p.color !== color) { p.color = color; p.el.style.setProperty('--c', color); }
  }
  // where the other one is, by name, once she is too far off to be known by her shell. (i: a pin the game has free. Asked for every
  // frame of the round: when nobody asks, it goes)
  whereIs(i, far = 12) {
    const o = this.pair ? this.other : null, on = o && o.pos.distanceToSquared(this.P.pos) > far * far;
    this.pin(i, on ? _v.copy(o.pos).setY(o.pos.y + 1.4 * (o.size || 1)) : null, on ? this.name(1 - this.me) : '', this.tint(1 - this.me)); if (this.pins[i]) this.pins[i].asked = this.game.time;
  }
  drawPins() {
    const cam = this.game.camera, w = innerWidth, h = innerHeight;
    this.pinBox.style.opacity = this.intro.classList.contains('show') ? 0 : 1; // (they would lie across the words that say what to do)
    const laid = this.laid || (this.laid = []), keys = !!this.keyText, calls = this.call.classList.contains('show'), bar = (this.pair ? 1140 : 660) / w; laid.length = 0; // (bar: how far to the sides the score reaches)
    if (this.shyX != null) { laid.push(this.shyX, this.shyY); this.shyX = null; } // (something said in the picture this frame: no name lies across it)
    for (const p of this.pins) {
      if (!p || !p.on) continue;
      if (p.asked != null && this.game.time - p.asked > 0.3) { p.on = false; p.asked = null; p.el.style.opacity = 0; continue; }
      const d = _v.copy(p.pos).sub(cam.position).length();
      _v.copy(p.pos).project(cam);
      const behind = _v.z > 1;
      let x = _v.x, y = _v.y;
      // (behind her: at the side she has to turn to, half way down. Anywhere else it pointed up or down at nothing)
      if (behind) { x = x > 0 ? -2 : 2; y = -0.2; }
      // (clear of the score above and of the dash bar below)
      const m = Math.max(Math.abs(x) / 0.94, y > 0 ? y / (Math.abs(x) < bar ? Math.min(0.66, 1 - 256 / h) : Math.min(0.8, 1 - 140 / h)) : -y / 0.72), out = behind || m > 1;
      if (out) { const k = 1 / Math.max(m, 1e-3); x *= k; y *= k; }
      let py = ((1 - y) / 2) * h; const px = ((x + 1) / 2) * w; if (keys && Math.abs(px - w / 2) < 360) py = Math.min(py, h - 168);
      // (one under the other, never on top of each other)
      if (p.label) { for (let i = 0, k = 0; i < laid.length && k < 6; i += 2) if (Math.abs(laid[i] - px) < 150 && Math.abs(laid[i + 1] - py) < (out ? 56 : 42)) { py = laid[i + 1] + (y > -0.3 ? 1 : -1) * (out ? 58 : 44); i = -2; k++; } laid.push(px, py); }
      const half = p.label.length * 4.8 + 14, sx = Math.round(Math.min(w - half, Math.max(half, px)) - px);
      p.el.style.transform = `translate(${px}px, ${py}px)`;
      if (p.sx !== sx) { p.sx = sx; p.el.lastChild.style.marginLeft = `${sx}px`; } // (the words never run off the side)
      const under = calls && Math.abs(px - w / 2) < 360 && py > 0.19 * h - 24 && py - (out ? 14 : 62) < 0.19 * h + 62; // (not through a word that is being said)
      p.el.style.opacity = under ? 0 : out ? 1 : Math.max(0, Math.min(0.9, (d - 5) / 8));
      p.el.classList.toggle('out', out);
      if (out) p.el.style.setProperty('--a', `${Math.atan2(x, y)}rad`);
    }
  }

  // ---------------------------------------------------------------- starting a round
  get(id) { const C = ALL.find((g) => g.meta.id === id); if (!C) return null; return this.made[id] || (this.made[id] = new C(this)); }
  // she picked a game (or "again"): both windows go
  propose(id, x = null) {
    const C = ALL.find((g) => g.meta.id === id), R = { id, n: this.n + 1, seed: (Math.random() * 1e9) | 0, by: this.game.turtleName, x };
    if (this.going && this.going.id === id) return;
    // (she was left in the middle of a round and is still finishing it: nobody is pulled out of a game unasked)
    const two = this.game.today.pair && this.game.coop.here, H = this.hers; if (H && !C.meta.own && two && performance.now() - H.at < 240e3 && !(performance.now() - (H.asked || -1e9) < 9000)) {
      H.asked = performance.now(); this.showPick(false); this.game.ui.toast(`${this.game.coop.partner.name || 'Your partner'} is still finishing the last round. Pick it again to start anyway`, 'good', true); return; }
    this.hers = null;
    if (this.on && C.meta.own && this.pair) { this.game.net.event('pl', { k: 'bye', n: this.n, mid: this.phase !== 'end' }); }
    if (two && !C.meta.own) this.game.net.event('pl', { k: 'go', ...R });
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
    if (first) this.light(); // (a game is always in good light)
    const o = G.coop.partner, own = (ALL.find((g) => g.meta.id === R.id) || ALL[0]).meta.own;
    this.doorHint(null); this.x = R.x ?? null; this.again_ = true;
    this.pair = !!(!own && G.today.inRoom && o && G.coop.here && (G.today.partnerIn || R.wait));
    this.foe = o ? o.name : ''; this.goneT = 0;
    this.n = R.n; this.seed = R.seed; this.waitT = 0; this.res = null; this.streamT = 0; this.t = -9; this.t0 = 0; this.shot = null; this.cardUp = false; this.otherGone = false; this.held = null;
    if (this.readyFor !== `${R.n}|${R.seed}`) { this.ready = [false, false]; this.readyFor = `${R.n}|${R.seed}`; }
    if (first) { this.sys = { ...G.sys }; G.today.quietly(true); G.ui.hush = true; }
    Object.assign(G.sys, { food: false, shells: false, sharks: false, currents: false });
    G.hud({ meters: true });
    document.body.classList.add('playing');
    this.phase = 'wait';
    this.cur = this.get(R.id);
    const m = this.cur.constructor.meta;
    document.body.dataset.game = m.id;
    P.health = P.maxHealth; P.breath = 1; P.dashCD = 0; P.slowT = 0; P.control = true; P.visible = true; P.airHook = null; P.mod = 1; P.turnMod = 1; P.dashRest = 2.3; P.noKick = P.dashed = false; P.fair = true;
    G.ui.prompt(''); G.parts.way.drop('day'); G.ui.tips(''); G.ui.warn(0);
    for (let i = 0; i < this.pins.length; i++) this.pin(i, null);
    this.keyHint(''); this.score({ v: '' }, this.pair ? { v: '' } : null, '');
    this.cur.setup();
    G.rig.override = null; G.rig.snap(P);
    this.bar.classList.remove('hidden');
    this.intro.children[0].textContent = m.name;
    this.intro.children[1].textContent = this.pair ? m.line : m.solo;
    this.intro.children[3].textContent = R.by && R.by !== G.turtleName ? `${R.by} is calling you` : ''; this.intro.children[3].style.color = this.tint(1 - this.me);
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
    if (this.pair && G.net.active) this.led = G.net.isHost;
    if (this.pair && !this.here) { this.goneT += dt; if (this.goneT > GRACE) this.goAlone(); } else this.goneT = 0;
    // (decided while the line was down: said as soon as it is back, unless the room has heard of it already)
    if (this.held && this.phase === 'run' && (!this.pair || G.net.active)) { const r = this.held; this.held = null; this.onShared(G.net.shared); if (this.phase === 'run') this.finish(r); }
    if (this.phase === 'wait') {
      this.waitT += dt;
      if (this.pair && !this.ready[1 - this.me]) {
        this.count.textContent = this.waitT > 1.2 ? `Waiting for ${this.name(1 - this.me)}` : '';
        this.count.className = 'play-count words show';
        // (only when she is really not coming: a slow laptop that is still setting the game up is waited for)
        if (this.waitT > (this.here && this.other.stale < 3 ? WAIT * 3 : WAIT)) this.goAlone();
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
  // ---- what is always there, and the spots in the free sea where something can be started
  buildWorlds() {
    for (const C of ALL) if (C.World && (!C.meta.soon || params.has('soon') || params.get('play') === C.meta.id)) { try { this.worlds[C.meta.id] = new C.World(this); } catch (e) { console.warn(`play: the world of ${C.meta.id}`, e); } }
  }
  door(o) { this.doors.push(o); return o; }
  doorHint(d) { if (d === this.near) return; this.near = d; if (!this.on) this.keyHint(d ? `<b>E</b> ${d.text}` : ''); }
  always(dt) {
    for (const id in this.worlds) { const w = this.worlds[id]; if (w && w.update) { try { w.update(dt); } catch (e) { console.error(`play: the world of ${id}`, e); this.worlds[id] = null; } } }
    const G = this.game, T = G.today, P = G.player;
    let best = null, bd = 1e9;
    if (!this.on && T.inOuting && !G.paused && !this.picking && !T.endOpen && P.mode === 'swim' && !(G.photo && G.photo.on) && !(G.album && G.album.isOpen)) {
      for (const d of this.doors) { const q = d.at.distanceTo(P.pos); if (q < d.r && q < bd && (!d.when || d.when())) { bd = q; best = d; } }
    }
    this.doorHint(best);
  }
  // after the lens has moved
  late() { if (this.on) this.drawPins(); if (this.game.today.mate) this.game.today.mate.draw(!this.on); }
  // (a stumble in a game must not take the day at sea with it)
  guard(fn, ...a) { try { if (this.cur && typeof this.cur[fn] === 'function') return this.cur[fn](...a); } catch (e) { if (this.broke !== this.n) { this.broke = this.n; console.error(`play: ${fn}`, e); } } return undefined; }
  tick(c) { const A = this.game.audio; if (!A.ready) return; const t = A.now; if (c > 0) A.pluck(t, 523.25, 0.3); else [523.25, 783.99, 1046.5].forEach((f, i) => A.pluck(t + i * 0.05, f, 0.26)); }

  // ---------------------------------------------------------------- the end of a round
  // The lead's window says how it ended. res: { win: 0 | 1 | -1 (a draw) | null (alone), ... whatever the game's card needs }
  finish(res) {
    if (this.phase !== 'run' || !this.lead) return;
    if (this.pair && !this.game.net.active) { this.held = this.held || res; return; }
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
    this.phase = 'end'; this.res = res; this.endT = 0; this.freed(); this.inMenu = false;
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
    const all = [0, 1].map((i) => Object.values(this.game.net.shared.pt || {}).reduce((n, g) => n + ((g && g[key(i)]) || 0), 0)), ever = T ? [T[key(0)] || 0, T[key(1)] || 0] : null;
    const tally = (n) => [0, 1].map((i) => `${names[i]} ${n[i]}`.replace(/ /g, '\u00a0')).join('\u00a0 · '); // (a name and its number stay on one line)
    q('.pe-tally').textContent = T ? `${m.name}${/\?$/.test(m.name) ? '' : ':'} ${tally(ever)}${all[0] + all[1] > ever[0] + ever[1] ? `\nAll games: ${tally(all)}` : ''}` : c.foot || '';
    // what the sea gives them for it, the same in both windows and counted once
    const F = this.game.treasures, find = c.find !== undefined ? c.find : F.roll(this.random(77)()), box = q('.pe-find');
    box.classList.toggle('has', !!find);
    if (find) { F.give(find, { once: `${this.seed}.${this.n}`, quiet: true }); box.innerHTML = `<img src="${F.icon(find)}" alt=""><span>${F.def(find).rare ? 'A rare find' : 'Found on the way'}<b>${esc(F.def(find).name)}</b></span>`; }
    this.again_ = c.again; q('.pe-keys span').style.display = c.again === false ? 'none' : '';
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
  snap(caption, then = null) { this.want = caption; this.then = then; }
  afterFrame() {
    if (this.cur && this.cur.framed) this.cur.framed(); // (the canvas can only be read right after a frame is drawn)
    if (!this.want) return;
    const cap = this.want, then = this.then, G = this.game, box = this.endCard.querySelector('.pe-print');
    this.want = this.then = null;
    if (!G.album || !G.album.scrap) return;
    G.album.scrap.keep(G.renderer.domElement, cap).then((p) => { if (p && then) then(G.album.scrap.url(p)); else if (p && this.on) { box.style.backgroundImage = `url(${G.album.scrap.url(p)})`; box.classList.add('has'); } }).catch(() => {});
  }

  // ---------------------------------------------------------------- leaving
  putAway() {
    this.guard('stop');
    const P = this.game.player, o = this.game.coop.partner;
    for (const q of [P, o]) if (q) { q.seeThrough = false; if (q.model && q.model.setMark) q.model.setMark(null); }
    P.mod = 1; P.turnMod = 1; P.dashRest = 2.3; P.noKick = P.dashed = false; P.fair = false; P.airHook = null; P.visible = true; P.control = true;
    this.game.rig.override = null; this.game.rig.distScale = 1; this.game.rig.wide = 0;
    this.lens.clear(); this.keyHint(''); this.intro.classList.remove('show'); this.count.classList.remove('show'); this.call.classList.remove('show');
    this.endCard.querySelector('.pe-print').classList.remove('has');
    for (let i = 0; i < this.pins.length; i++) this.pin(i, null);
    this.cur = null;
  }
  // From a low sun or a night, both windows into a good hour of the day (it is dark on the screen, and whoever leads the room sets the sky)
  light() { const G = this.game, T = G.today; if (G.skyClock.now.sunEl < 24 || T.florida.night) { T.florida.night = false; T.goodLight(); } }
  // back to the free sea. tell: say so to the other window (hers goes on alone if a round is under way)
  leave(tell) {
    if (!this.on) return;
    const G = this.game, mid = this.phase !== 'end';
    if (tell && this.pair) { G.net.event('pl', { k: 'bye', n: this.n, mid }); if (mid) this.hers = { at: performance.now() }; }
    this.freed();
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
  // (left alone in a round, and now it is over: the other one may call again)
  freed() { if (this.orphan) { this.orphan = false; if (this.game.today.inRoom) this.game.net.event('pl', { k: 'free' }); } }
  // the pause menu stops nothing in the other window: there it is said why a turtle hangs still
  menu(v) { if (this.on && this.pair && this.phase !== 'end' && this.inMenu !== v) { this.inMenu = v; this.game.net.event('pl', { k: 'menu', n: this.n, v }); } }
  goAlone() {
    if (!this.pair) return;
    const who = this.name(1 - this.me), was = this.me;
    if (this.phase === 'end') { this.pair = false; return; }
    this.t0 = performance.now() - this.t * 1000;
    this.guard('beforeAlone', was);
    this.pair = false; this.ready = [true, false]; this.orphan = true;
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
      if (this.on && this.cur && this.cur.constructor.meta.own && this.phase !== 'end') { G.ui.toast(`${m.by || 'Your partner'} is calling you to a game. Finish this first, then T`, 'good'); return; }
      this.go({ id: m.id, n: m.n, seed: m.seed, x: m.x ?? null, by: this.on && !this.otherGone ? '' : m.by }); // (by: she was swimming about, so she is told who calls)
      return;
    }
    if (m.k === 'free') { if (this.hers) { this.hers = null; if (!this.on) G.ui.toast(`${(G.coop.partner && G.coop.partner.name) || 'Your partner'} is done. T for the next one together`, 'good'); } return; }
    if (m.k === 'rdy') {
      if (m.n === this.n && m.seed === this.seed) this.ready[from] = true;
      else { this.ready = [false, false]; this.ready[from] = true; this.readyFor = `${m.n}|${m.seed}`; } // (she is ahead: this window is still loading)
      return;
    }
    // (one of them was gone for longer than the other one knew: a round is played by both or finished by each alone)
    if (m.k === 'still') {
      const same = this.on && this.phase !== 'end' && m.n === this.n && m.seed === this.seed;
      if (same && this.pair && !m.two) this.goAlone(); else if (m.two && !(same && this.pair) && !m.re) G.net.event('pl', { k: 'still', n: m.n, seed: m.seed, two: 0, re: 1 });
      return;
    }
    if (!this.on || m.n !== this.n) return;
    if (m.k === 'menu') { this.say(`${this.name(1 - this.me)} ${m.v ? 'opened the menu' : 'is back'}`, '', 2200); return; }
    if (m.k === 'w') { if (!this.lead) this.guard('apply', m.d); } else if (m.k === 'g') this.guard('on', m.g, m.d, from);
    else if (m.k === 'bye') { if (m.mid === false) { this.otherGone = true; this.tellGone(); } else this.goAlone(); }
  }
  onShared(p) {
    if (!this.on || !this.pair) return;
    if (p.pl && p.pl.n === this.n && p.pl.seed === this.seed && this.phase === 'wait') this.setStart(p.pl.t0);
    if (p.pr && p.pr.n === this.n && p.pr.seed === this.seed && this.phase !== 'end') this.ended(p.pr.res);
  }
  // (back after a dropped line: whatever the room decided meanwhile, and whether they are still in the same round)
  onWelcome() {
    this.onShared(this.game.net.shared || {});
    if (this.on && this.phase !== 'end' && this.game.today.inRoom) this.game.net.event('pl', { k: 'still', n: this.n, seed: this.seed, two: this.pair ? 1 : 0 });
  }
  // (held long enough: she is not coming back for this one)
  onPeers() { if (this.on && this.pair && !this.game.coop.partner) this.goAlone(); }
}
