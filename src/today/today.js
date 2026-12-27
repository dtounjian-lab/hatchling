// Today: ten minute missions for two.
//
//   the card      on the title screen: the date, the day's three missions with an empty or a filled stamp
//                 beside each, and one button. Alone or in a room; in a room either of them may start, and
//                 both go
//   the outing    a free day at sea as grown turtles (outing.js). Not a chapter of a life: nothing of
//                 lineage, lives or a life's results is touched
//   the missions  three a day from a pool of six, by the date (missions.js), in any order, never a way to
//                 fail one, a hint after a minute and a half of nothing
//   stamps        a finished mission stamps the card and earns a cutting for the reef garden (garden.js);
//                 three stamps finish the day. Kept in localStorage (`hatchling.today`, by date, plus a
//                 running total) and, in a room, in the room's shared state, so both cards agree
//
// In a room the missions' progress lives in the room's shared state (keys td0, td1, td2, each stamped with
// its date; tdD is the host's date, which is the room's date). Every change is merged, never overwritten:
// whichever window is further along wins, bit by bit and count by count.
import * as THREE from 'three';
import { TUNE } from '../tuning.js';
import { MOMENT } from '../world/ephemeris.js';
import { TODAY, dayKey, validDay, dateLabel, dayNumber, hash, missionsFor, MISSIONS } from './day.js';
import { makeMission } from './missions.js';
import { Garden } from './garden.js';
import { Followers } from './followers.js';
import { Play } from '../play/play.js';
import { Treasures } from '../play/treasures.js';
import { Hats } from '../play/hats.js';
import { Magic } from './magic.js'; // [magic]
import { Mate } from './mate.js';
import { Florida, words, moonIcon } from './florida.js';

const KEY = 'hatchling.today';
const SEA = '<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.5 18a6.5 6.5 0 0 1 13 0"/><path d="M17 5.5v2.6M6.6 9.6l1.9 1.8M27.4 9.6l-1.9 1.8" opacity=".6"/><path d="M4 22.5c3.3 0 3.3-2.4 6.5-2.4s3.3 2.4 6.5 2.4 3.3-2.4 6.5-2.4 3.3 2.4 6.5 2.4"/><path d="M8 28c2.3 0 2.3-1.8 4.5-1.8S14.8 28 17 28s2.3-1.8 4.5-1.8S23.8 28 26 28" opacity=".6"/></svg>';
const HINT_AFTER = 90; // seconds without progress before a gentle hint
const params = new URLSearchParams(location.search);
const _v = new THREE.Vector3(), _c = new THREE.Color();
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
// a state as one string, whatever order its keys came in (and nothing said of what is still zero)
const canon = (o) => JSON.stringify(Object.keys(o).filter((k) => o[k]).sort().map((k) => [k, o[k]]));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// the stamp: a small postmark with a turtle's shell in it
const STAMP = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle class="ring" cx="20" cy="20" r="17"/><g class="ink"><circle cx="20" cy="20" r="13.2"/><path d="M20 11.5c4.6 0 8 3.6 8 8.3 0 4.5-3.4 7.9-8 7.9s-8-3.4-8-7.9c0-4.7 3.4-8.3 8-8.3z"/><path d="M20 11.5v16.2M12.6 17.6l14.8 0M13.4 23.4l13.2 0M16 12.8l-3.4 4.8M24 12.8l3.4 4.8M13.4 23.4l2.8 3.4M26.6 23.4l-2.8 3.4"/></g></svg>';

function blankStore() { return { v: 1, total: 0, days: {} }; }
function loadStore() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && typeof s === 'object' && s.days && typeof s.days === 'object') return { v: 1, total: Math.max(0, s.total | 0), days: s.days };
  } catch (e) { /* storage unavailable: the day lasts for this visit */ }
  return blankStore();
}

export class Today {
  constructor(game) {
    this.game = game;
    game.today = this;
    this.store = loadStore();
    this.garden = game.garden = new Garden(game, this);
    this.followers = game.followers = new Followers(game, this);
    this.playNext = params.get('play') ? { id: params.get('play'), n: 1, seed: 7 } : null; // [play] (a test may go straight to a game)
    this.finds = new Treasures(game); this.hats = new Hats(game); // [play] (game.treasures, game.hats)
    this.play = new Play(game);
    { const L = this.play, worlds = L.buildWorlds; L.buildWorlds = async () => { await worlds.call(L); this.magic = new Magic(game); }; } // [magic] (made with the last of the sea's models, before anything is drawn for the first time)
    this.garden.onChange = () => { this.refreshCard(); this.refreshList(); };
    this.florida = new Florida(game); // the real hour, weather and moon over Casey Key
    this.mate = new Mate(this); // where the other one is
    this.missions = [];
    this.outingDay = null; // the date of the outing she is on (it does not change at midnight)
    this.partnerIn = false; this.partnerDay = null;
    this.track = 0; this.quietT = 0; this.cheers = []; this.cardT = 0;
    this.pushT = [0, 0, 0];
    this.forced = validDay(params.get('today')) ? params.get('today') : null;
    this.buildDOM();
    this.askSky();
  }
  // the weather there, said once beside the name of the place, and the moon on the button for the night
  askSky() {
    const F = this.florida, M = F.moon();
    this.nightBtn.innerHTML = `${moonIcon(M)}<b>Night swim</b>`; this.nightBtn.title = M.name;
    F.ask().then((w) => { const e = document.querySelector('.title-left > .eyebrow'); if (!e || !w) return; if (!this.skyEl) { this.skyEl = document.createElement('a'); this.skyEl.className = 'sky-now'; this.skyEl.href = 'https://open-meteo.com/'; this.skyEl.target = '_blank'; this.skyEl.rel = 'noopener'; this.skyEl.title = 'Off Casey Key right now. Weather data by Open-Meteo.com'; e.append(' · ', this.skyEl); } this.skyEl.textContent = `${w.f}° ${words(w)}`; });
  }

  // ---------------------------------------------------------------- which day
  get localDay() { return this.forced || dayKey(); }
  // the room's day is its host's; alone (or as the host) it is her own
  get day() {
    const N = this.game.net;
    if (this.outingDay) return this.outingDay;
    if (N.active && !N.isHost && N.peers.size && validDay(N.shared.tdD)) return N.shared.tdD;
    return this.localDay;
  }
  // (in a room's session, even through a dropped connection: what she does meanwhile is told when it is back)
  get inRoom() { const N = this.game.net; return N.status !== 'off' && !!N.code; }
  get inOuting() { return this.game.state === 'play' && this.game.chapterIndex === TODAY && !!this.outingDay; }
  // is her partner out there with her? (a ring of the reef run wants both only then; a third hatchling comes along)
  get pair() { const G = this.game; return this.inRoom && this.partnerIn && !!G.coop.partner; }
  now() { return this.inRoom ? this.game.net.now() : Date.now(); }
  // how many stamps this garden has seen: the room's count in a room, her own alone
  get stampsEver() { return this.inRoom ? this.garden.earned : Math.max(this.store.total, this.garden.local.earned); }

  // ---------------------------------------------------------------- what is kept
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.store)); } catch (e) { /* storage unavailable */ } }
  dayRec(d) {
    const s = this.store;
    if (!s.days[d]) {
      s.days[d] = { done: [], st: {} };
      // (a month of days is plenty to remember)
      const keys = Object.keys(s.days).sort();
      while (keys.length > 40) delete s.days[keys.shift()];
    }
    const r = s.days[d];
    if (!Array.isArray(r.done)) r.done = [];
    if (!r.st || typeof r.st !== 'object') r.st = {};
    return r;
  }
  // a stamp, written down once for its day (true if it is new to her own card)
  record(d, id) {
    const r = this.dayRec(d);
    if (r.done.includes(id)) return false;
    r.done.push(id);
    this.store.total++;
    this.save();
    return true;
  }
  // the three stamps of a day as the card should show them: the room's in a room, her own alone
  stampsOf(d) {
    const ids = missionsFor(d), N = this.game.net;
    if (this.inOuting && d === this.outingDay) return this.missions.map((m) => m.done);
    if (this.inRoom) return ids.map((id, i) => { const p = N.shared['td' + i]; return !!(p && p.d === d && p.id === id && p.x); });
    const r = this.store.days[d];
    return ids.map((id) => !!(r && Array.isArray(r.done) && r.done.includes(id)));
  }

  // ---------------------------------------------------------------- the things on screen
  buildDOM() {
    const el = (tag, cls, html) => { const d = document.createElement(tag); if (cls) d.className = cls; if (html) d.innerHTML = html; return d; };
    // the day on the title screen: one quiet line over the doors (the date, its three missions, what there is to say), and the first two doors
    const card = (this.card = el('div', 'today-card', `
      <div class="today-line"><span class="eyebrow">Today</span><span class="today-date"></span><div class="today-row"></div><div class="today-foot"></div></div>
      <button class="guide-btn today-go">${SEA}<b>Swim today's sea</b></button><button class="guide-btn today-night"></button>`));
    const dock = document.querySelector('.title-dock');
    if (dock) { dock.prepend(card); this.play.titleRow(card); this.play.placeRow(dock); }
    this.cardDate = card.querySelector('.today-date'); this.cardRow = card.querySelector('.today-row');
    this.goBtn = card.querySelector('.today-go'); this.nightBtn = card.querySelector('.today-night'); this.cardFoot = card.querySelector('.today-foot');
    // the checklist on the HUD (it comes and goes with the HUD)
    const list = (this.list = el('div', 'today-list hidden'));
    const hud = document.getElementById('hud');
    (hud || document.body).appendChild(list);
    // the day's tune, large, beside the compass while she is in the trench with it still to ring
    this.tuneEl = el('div', 'today-tune hidden');
    (hud || document.body).appendChild(this.tuneEl);
    // the line under the lens in photo mode, on a portrait day
    this.photoLine = el('div', 'today-photo hidden');
    document.body.appendChild(this.photoLine);
    // the end of the day
    const end = (this.endCard = el('div', 'overlay today-end', `
      <div class="today-end-box glass">
        <div class="eyebrow"></div>
        <h2 class="today-end-title">A good day at sea</h2>
        <div class="today-end-stamps"></div>
        <p class="today-end-line"></p>
        <div class="today-end-btns"><button class="begin" data-k="stay">Keep swimming</button><button class="together" data-k="beach">Back to the beach</button></div>
      </div>`));
    document.body.appendChild(end);
    end.querySelector('[data-k=stay]').onclick = (e) => { e.currentTarget.blur(); this.closeEnd(); };
    end.querySelector('[data-k=beach]').onclick = (e) => { e.currentTarget.blur(); this.closeEnd(true); this.leave(); };
    // two ways out of an outing on the pause panel
    const pauseBox = document.querySelector('.pause-box'), resume = document.getElementById('resumeBtn');
    this.beachBtn = el('button', 'together today-pause hidden', 'Back to the beach');
    this.joinBtn = el('button', 'together today-pause hidden', '');
    if (pauseBox) { pauseBox.appendChild(this.beachBtn); pauseBox.appendChild(this.joinBtn); if (resume) resume.after(this.beachBtn, this.joinBtn); }
    this.beachBtn.onclick = () => { this.beachBtn.blur(); this.leave(); };
    this.joinBtn.onclick = () => { this.joinBtn.blur(); this.joinFromLife(); };
  }

  bindUI() {
    // (the button gives the keyboard back at once: Space and Enter are the game's keys)
    this.goBtn.onclick = () => { this.goBtn.blur(); this.florida.night = false; this.start(); };
    this.nightBtn.onclick = () => { this.nightBtn.blur(); this.florida.night = true; this.start(); };
    window.addEventListener('keydown', (e) => {
      const G = this.game;
      if (e.target && e.target.tagName === 'INPUT') return;
      // (Enter keeps swimming and takes the pointer back; Esc closes the card and leaves the pointer free, as Esc does)
      if (this.endOpen) {
        if (e.code === 'Enter') { e.preventDefault(); this.closeEnd(); }
        else if (e.code === 'Escape') { e.preventDefault(); this.closeEnd(true); G.unpause(); if (!params.has('nolock') && !G.input.locked) G.ui.capture(true); }
        return;
      }
      if (!this.inOuting) return;
      if (e.code === 'Tab' && !G.paused && !(G.photo && G.photo.on)) this.next();
      // (with the pointer held, Esc is the browser's and pauses by itself. A test run holds no pointer: Esc pauses here)
      else if (e.code === 'Escape' && params.has('nolock') && !(G.photo && G.photo.on) && !(G.album && G.album.isOpen)) { if (G.paused) G.unpause(); else G.pause(); }
    });
    this.refreshCard();
    setInterval(() => this.slowTick(), 250);
    // (and at once when the camera comes out or is put away: its bar of keys shows and hides)
    const bar = this.game.photo && this.game.photo.bar;
    if (bar && window.MutationObserver) new MutationObserver(() => this.slowTick()).observe(bar, { attributes: true, attributeFilter: ['class'] });
  }

  refreshCard() {
    if (!this.card) return;
    const G = this.game, d = this.day, ids = missionsFor(d), st = this.stampsOf(d), N = G.net, who0 = G.coop && G.coop.partner;
    // (in a room a stamp is theirs: it goes onto her own card too)
    if (this.inRoom) st.forEach((on, i) => { if (on) this.record(d, ids[i]); });
    const theirs = this.partnerIn && who0 ? (N.shared.fl && N.shared.fl.n ? 'night' : 'day') : ''; // (she comes under the sky the other one is out in)
    const key = `${d}|${st.join()}|${this.waiting ? 1 : 0}|${this.partnerIn ? 1 : 0}|${theirs}|${this.garden.cuttings}|${this.stampsEver}|${this.inRoom ? 1 : 0}`;
    if (key === this.cardKey) return;
    this.cardKey = key;
    this.cardDate.textContent = dateLabel(d);
    this.cardRow.innerHTML = ids.map((id, i) => `<div class="today-m${st[i] ? ' on' : ''}"><i class="stamp">${STAMP}</i><span>${MISSIONS[id].name}</span></div>`).join('');
    const all = st.every(Boolean), who = G.coop && G.coop.partner;
    this.goBtn.querySelector('b').textContent = this.waiting ? 'Gathering the sea' : theirs ? `Join ${who0.name || 'your partner'}` : "Swim today's sea";
    this.nightBtn.classList.toggle('hidden', !!theirs);
    this.goBtn.classList.toggle('wait', !!this.waiting); this.goBtn.classList.toggle('join', !!theirs);
    const cut = this.garden.cuttings, n = this.stampsEver, bits = [];
    if (this.partnerIn && who) bits.push(`${esc(who.name)} is out there now, by ${theirs || 'day'}`);
    else if (all) bits.push('All three stamped. The sea is still there');
    else if (N.active && who) bits.push("Start today's sea and both of you go");
    if (n) bits.push(`${n} ${n === 1 ? 'stamp' : 'stamps'} so far`);
    if (cut) bits.push(`${cut} ${cut === 1 ? 'cutting' : 'cuttings'} to plant`);
    if (!bits.length) bits.push('Three small things to do at sea, in any order');
    this.cardFoot.innerHTML = bits.join(' · ');
  }

  // the quiet checklist: a stamp, a name and a read-out for each of the day's three (and the garden, when there
  // is something to plant)
  refreshList() {
    if (!this.list || !this.inOuting) return;
    const cut = this.garden.cuttings;
    const rows = this.missions.map((m, i) => `<div class="tl-row${m.done ? ' done' : ''}${i === this.track ? ' track' : ''}"><i class="stamp">${STAMP}</i><b>${m.name}</b><span class="tl-read">${m.done ? '' : m.readout()}</span></div>`);
    if (cut > 0) rows.push(`<div class="tl-row garden${this.track === 3 ? ' track' : ''}"><i class="sprig"></i><b>The reef garden</b><span class="tl-read">${cut} to plant</span></div>`);
    const html = `<div class="tl-head"><span>Today's three</span><em><kbd>Tab</kbd> next</em></div>${rows.join('')}`;
    if (html !== this.listHtml) { this.listHtml = html; this.list.innerHTML = html; }
  }

  // ---------------------------------------------------------------- going out, and coming back
  // from the card. (fromNet: her partner started it, and both go)
  start(fromNet = false, d = null, g = null, night = false) {
    const G = this.game, N = G.net;
    if (G.state !== 'title' || this.starting) return false;
    if (this.waiting) return true;
    if (fromNet) this.florida.night = !!night;
    if (g || this.playNext) this.florida.night = false; // (a game is always in good light)
    const day = validDay(d) ? d : this.partnerIn && validDay(this.partnerDay) ? this.partnerDay : this.day;
    // [play] (a game picked on the card goes with them)
    if (fromNet && g) this.playNext = g;
    if (!fromNet && N.active && !(this.playNext && this.playNext.own)) N.event('td', { k: 'go', d: day, g: this.playNext, n: this.florida.night ? 1 : 0 });
    // the sea may still be arriving behind the title: the button says so, and she goes the moment it is in
    if (!G.seaLoaded && G.seaReady) {
      this.waiting = day; this.cardKey = '';
      this.refreshCard();
      if (G.startSea) G.startSea();
      G.seaReady.then(() => { const w = this.waiting; this.waiting = null; this.cardKey = ''; this.refreshCard(); if (w && G.state === 'title') this.begin(w, fromNet); });
      return true;
    }
    this.begin(day, fromNet);
    return true;
  }
  async begin(day, fromNet) {
    const G = this.game;
    if (G.state !== 'title' || this.starting) return;
    this.starting = true; this.play.sheet(null);
    try {
      G.audio.init();
      await Promise.all([G.ui.fade(1, 550), this.florida.ask()]); // (two seconds at the very most, and then without)
      if (G.state !== 'title') return;
      this.outingDay = day;
      this.ledBy = fromNet ? (G.coop.partner ? G.coop.partner.name : 'Your partner') : null;
      G.startGame(TODAY, 1);
    } finally { this.starting = false; }
  }
  // from a chapter of a life, when her partner is out on today's sea (the button on the pause panel)
  joinFromLife() {
    const G = this.game;
    if (G.state !== 'play' || G.chapterIndex === TODAY || !this.partnerIn) return;
    this.outingDay = validDay(this.partnerDay) ? this.partnerDay : this.day;
    this.ledBy = G.coop.partner ? G.coop.partner.name : null;
    G.unpause();
    if (!params.has('nolock')) G.input.lock();
    G.goto(TODAY);
  }
  // back to the title screen, without a reload
  async leave() {
    const G = this.game, P = G.player;
    if (!this.inOuting || this.leaving) return;
    this.leaving = true;
    try {
      this.closeEnd(true);
      if (G.photo && G.photo.on) G.photo.exit();
      window.onbeforeunload = null;
      G.unpause();
      await G.ui.fade(1, 500);
      if (G.chapter) G.chapter.exit();
      G.chapter = null; G.chapterIndex = undefined;
      G.state = 'title';
      G.input.unlock();
      G.ui.showHUD(false); G.ui.compass(null); G.ui.prompt(''); G.ui.hold(null); G.ui.setObjective(''); G.ui.tips(''); G.ui.setShells('');
      Object.assign(G.sys, { food: false, shells: false, sharks: false, currents: false });
      G.hud({ meters: false, growth: false, diet: false });
      P.vel.set(0, 0, 0); P.bounds = null; P.control = true; P.growth = 0; P.entangled = null; P.wet = 0.15;
      G.mood = 'night';
      G.skyClock.hold = false;
      G.setTime(MOMENT.title);
      G.setupTitle();
      G.ui.showTitle(true);
      this.cardKey = '';
      this.refreshCard();
      if (G.coop) G.coop.refreshPanel();
      await G.ui.fade(0, 900);
    } finally { this.leaving = false; }
  }

  // ---------------------------------------------------------------- the outing (outing.js calls these)
  beginOuting() {
    const G = this.game, N = G.net, d = this.outingDay || (this.outingDay = this.day);
    const ids = missionsFor(d), rec = this.dayRec(d);
    this.nightOut = this.florida.night;
    this.missions = this.nightOut ? [] : ids.map((id, i) => makeMission(this, i, id, d)); // (a night has no list: only the sea)
    for (const m of this.missions) {
      // what is already done or begun today: the room's word in a room, her own notes alone
      const p = this.inRoom ? N.shared['td' + m.i] : rec.st[m.id];
      if (p && (!this.inRoom || (p.d === d && p.id === m.id))) m.merge(p);
      if (!this.inRoom && rec.done.includes(m.id)) m.state.x = 1;
      m.check();
      m.stamped = m.done;
      if (m.done) this.record(d, m.id);
    }
    for (const m of this.missions) { try { m.begin(); } catch (e) { console.warn(`today: ${m.id} could not be set out`, e); } }
    this.track = Math.max(0, this.missions.findIndex((m) => !m.done));
    this.quietT = 0; this.cheers = []; this.cardT = 0; this.hints = 0; this.listHtml = '';
    this.list.classList.toggle('hidden', this.nightOut);
    this.followers.begin();
    if (N.active) {
      N.event('td', { k: 'in', d });
      if (N.isHost && N.shared.tdD !== d) N.setShared({ tdD: d });
      // (a hunt the room finished on another day: the freighter hides her things somewhere new for this outing)
      if (!this.partnerIn && N.shared.huntDone) N.setShared({ huntFound: [], huntDoor: 0, huntDone: 0, huntN: (N.shared.huntN || 0) + 1 });
    }
    this.refreshList();
    G.ui.setObjective(this.objective());
  }
  endOuting() {
    const G = this.game, N = G.net;
    for (const m of this.missions) { try { m.end(); } catch (e) { /* its things are gone with the scene anyway */ } }
    this.followers.end();
    this.missions = [];
    this.outingDay = null;
    this.list.classList.add('hidden');
    this.tuneEl.classList.add('hidden'); this.tuneHtml = '';
    this.photoLine.classList.add('hidden');
    this.closeEnd(true);
    if (N.active) N.event('td', { k: 'out' });
  }

  objective() {
    if (this.nightOut) return '';
    if (this.track === 3) return this.garden.cuttings > 0 ? 'Plant a cutting in the reef garden. Each stamp brings one' : 'The reef garden is planted for today';
    const m = this.missions[this.track];
    if (!m) return '';
    if (this.missions.every((q) => q.done)) return 'The day is stamped. Swim on, or Esc to go back to the beach';
    return m.line();
  }
  // Tab: the compass turns to the next thing still to do
  next() {
    if (!this.missions.length) return;
    const n = this.missions.length + (this.garden.cuttings > 0 ? 1 : 0);
    for (let k = 1; k <= n; k++) {
      const i = (this.track + k) % n;
      if (i === 3 || !this.missions[i].done) { this.track = i; break; }
    }
    this.quietT = Math.min(this.quietT, HINT_AFTER - 30);
    this.refreshList();
    this.game.ui.setObjective(this.objective());
  }

  // a mission changed here: keep it, tell the room, stamp it if it is finished
  missionChanged(m) {
    const d = this.outingDay;
    if (!d) return;
    this.quietT = 0;
    if (this.inRoom) this.push(m);
    else { this.dayRec(d).st[m.id] = { ...m.state }; this.save(); }
    if (m.done && !m.stamped) this.stamp(m);
    this.refreshList();
    if (m.i === this.track) this.game.ui.setObjective(this.objective());
  }
  push(m) { this.game.net.setShared({ ['td' + m.i]: { d: this.outingDay, id: m.id, ...m.state } }); }

  stamp(m) {
    const G = this.game, d = this.outingDay;
    m.stamped = true;
    this.record(d, m.id);
    // a cutting for the garden: once for this mission on this day, whoever says it and however often
    this.garden.earn(`st:${d}:${m.id}`, 1, { stamp: true });
    this.cheers.push(m);
    const left = this.missions.filter((q) => !q.done);
    if (!left.length) this.cardT = 3.4;
    // the compass moves on to what is nearest of the rest
    if (m.i === this.track && left.length) {
      let best = left[0], bd = 1e18;
      for (const q of left) { const t = q.target(G.player); const dd = t ? t.pos.distanceToSquared(G.player.pos) : 1e17; if (dd < bd) { bd = dd; best = q; } }
      this.track = best.i;
    } else if (!left.length) this.track = 3; // (the garden: there is a cutting to plant now)
  }

  // the end of the day: three stamps, the cuttings, two buttons
  openEnd() {
    const G = this.game, E = this.endCard, cut = this.garden.cuttings;
    if (this.endOpen || !this.inOuting) return;
    this.endOpen = true; this.pausedUI = true;
    E.querySelector('.eyebrow').textContent = `Today · ${dateLabel(this.outingDay)}`;
    E.querySelector('.today-end-stamps').innerHTML = this.missions.map((m) => `<div class="today-m on"><i class="stamp">${STAMP}</i><span>${m.name}</span></div>`).join('');
    E.querySelector('.today-end-line').innerHTML = cut > 0
      ? `<span class="sprigs">${'<i class="sprig"></i>'.repeat(Math.min(cut, 6))}</span>${WORDS[cut] || cut} ${cut === 1 ? 'cutting waits' : 'cuttings wait'} to be planted in the reef garden, in the clearing past the first ledge`
      : 'The reef garden has every cutting it was given today';
    E.classList.add('show');
    // (the world holds still behind the card, as it does behind the pause panel)
    G.paused = true;
    G.input.unlock();
  }
  closeEnd(quiet = false) {
    const G = this.game;
    if (!this.endOpen) return;
    this.endOpen = false; this.pausedUI = false;
    this.endCard.classList.remove('show');
    if (!quiet) G.resume();
  }

  // a good hour of a summer's day, a different one each date, and the sky that date drew
  goodLight(n = dayNumber(this.outingDay || this.day)) {
    const G = this.game, F = this.florida, N = G.net; F.leave(); F.night = false; if (N.active) N.setShared({ fl: F.say() });
    if (this.nightOut && this.inOuting) G.ui.setChapter(`Today  ·  ${dateLabel(this.outingDay)}`);
    G.skySeed = hash(n * 31 + 7); G.skyClock.hold = false;
    G.setTime(MOMENT.morning + (50 + (hash(n) % 4) * 80) * 60e3); G.runTime(MOMENT.afternoon + 40 * 60e3, 5); G.setSky('day');
  }

  // [play] while a game is on, the day's list, its compass and the hatchlings who tag along step aside
  quietly(v) {
    if (this.magic) this.magic.quietly(v); // [magic]
    // (the reef run's rings of light would look like gates of the game)
    for (const m of this.missions) if (m.hoops) for (const h of m.hoops) if (h) h.m.visible = !v && h.m.visible;
    if (v) { this.followers.end(); this.list.classList.add('hidden'); this.game.ui.setObjective(''); this.tuneEl.classList.add('hidden'); }
    else { this.followers.begin(); this.list.classList.toggle('hidden', this.nightOut); this.quietT = 0; this.listHtml = ''; this.refreshList(); this.game.ui.setObjective(this.objective()); }
  }

  // a few motes strung along the first stretch of a path (the pale lights to a find, the nudge of a hint)
  trail(path, color, n = 9) {
    if (!path || path.length < 2) return;
    const G = this.game;
    let left = n, k = 0;
    _c.set(color);
    for (let i = 0; i < path.length - 1 && left > 0; i++) {
      const a = path[i], b = path[i + 1], L = a.distanceTo(b);
      for (let s = 0.7; s < L && left > 0; s += 1.15, left--, k++) {
        _v.copy(a).lerp(b, s / L);
        G.particles.glow.spawn(_v.x, _v.y, _v.z, 0, 0.08, 0, 1.0 + k * 0.05, 0.11, _c);
      }
    }
  }

  updateOuting(dt) {
    const G = this.game, P = G.player, ui = G.ui;
    for (const m of this.missions) { try { m.update(dt); } catch (e) { if (!m.broken) { m.broken = true; console.warn(`today: ${m.id}`, e); } } }
    this.followers.update(dt);
    const photo = !!(G.photo && G.photo.on);
    // a fresh stamp: the chime, the name, a line of praise (after the camera is put away, if it was a photograph)
    if (this.cheers.length && !photo) {
      const m = this.cheers.shift();
      G.audio.chime();
      ui.banner(m.name, m.praise, 5200);
      G.later(1.3, () => ui.toast(this.missions.every((q) => q.done) ? 'Stamped. That is all three' : 'Stamped. A cutting for the reef garden', 'gold'));
      this.refreshList();
      ui.setObjective(this.objective());
    }
    if (this.cardT > 0 && !photo && !this.cheers.length) { this.cardT -= dt; if (this.cardT <= 0) this.openEnd(); }
    // the compass: the mission she is following, or the garden
    let tg = null;
    if (this.track === 3) { const S = this.garden.site; if (S && this.garden.cuttings > 0) tg = { pos: _v.set(S.x, S.y + 2, S.z), label: 'The reef garden' }; }
    else { const m = this.missions[this.track]; if (m && !m.done) tg = m.target(P); }
    if (tg) {
      const dx = tg.pos.x - P.pos.x, dz = tg.pos.z - P.pos.z, dist = Math.hypot(dx, dz, tg.pos.y - P.pos.y);
      // (chosen by her, with Tab: it stands as long as she follows it, and is gone close by. A meal is shown to the last meter, above and below too)
      if (tg.meal || dist > (G.parts.way.has('day') ? 9 : 10.5)) G.parts.way.offer('day', { key: tg.meal || `${this.track}|${tg.label}`, pos: (this.dayAt ||= new THREE.Vector3()).copy(tg.pos), label: tg.label, rank: 2, own: true, meal: !!tg.meal, patience: tg.meal ? TUNE.way.meal : 1e9 }); else G.parts.way.drop('day');
      this.aim = this.aim || new THREE.Vector3(); this.aim.copy(tg.pos); this.hasAim = true;
    } else { G.parts.way.drop('day'); this.hasAim = false; }
    // a gentle hint after a while with nothing done: the nearest thing still open, and a few lights toward it
    this.quietT += dt;
    if (this.quietT > HINT_AFTER && !photo) {
      this.quietT = 0;
      const left = this.missions.filter((q) => !q.done);
      if (left.length) {
        let best = left[0], bd = 1e18;
        for (const q of left) { const t = q.target(P); const dd = t ? t.pos.distanceToSquared(P.pos) : 1e17; if (dd < bd) { bd = dd; best = q; } }
        this.track = best.i;
        ui.toast(best.hint(), 'meh');
        ui.setObjective(this.objective());
        this.refreshList();
        const t = best.target(P);
        if (t) { const to = _v.copy(t.pos).sub(P.pos); const L = to.length(); if (L > 4) this.trail([P.pos.clone(), P.pos.clone().addScaledVector(to, Math.min(1, 12 / L))], '#f4e6bd', 9); }
        this.hints = (this.hints || 0) + 1;
      }
    }
    // list read-outs that move by themselves (the dots of a tune, the count of rings)
    this.listT = (this.listT || 0) - dt;
    if (this.listT <= 0) {
      this.listT = 0.5;
      this.refreshList();
      // in the trench the tune is written large beside the compass
      const tm = this.missions.find((q) => q.id === 'tune' && !q.done && q.near);
      const html = tm ? tm.readout() : '';
      if (html !== this.tuneHtml) { this.tuneHtml = html; this.tuneEl.innerHTML = html; this.tuneEl.classList.toggle('hidden', !html); }
    }
  }

  // Four times a second, by the wall clock (the game's own clock stands still in photo mode and behind the pause
  // panel): labels in the world step back while the camera is out, and on a portrait day the camera says whether
  // today's animal is in the picture.
  slowTick() {
    const G = this.game, photo = !!(G.photo && G.photo.on);
    const quiet = photo || G.paused || G.state !== 'play' || !!(G.album && G.album.isOpen);
    if (quiet !== this.quiet) { this.quiet = quiet; document.body.classList.toggle('today-quiet', quiet); }
    const pm = photo && this.inOuting ? this.missions.find((q) => q.id === 'portrait' && !q.done) : null;
    if (pm) {
      let f = 0;
      try { f = pm.framed(G.camera); } catch (e) { f = 0; }
      const name = pm.subject.name;
      const text = f === 2 ? `${name.replace(/^./, (c) => c.toUpperCase())} fills the picture. Enter keeps it` : f === 1 ? `Closer to ${name}, or zoom in` : `Today's portrait: ${name}`;
      if (text !== this.photoText) { this.photoText = text; this.photoLine.textContent = text; }
      this.photoLine.classList.toggle('ok', f === 2);
      this.photoLine.classList.remove('hidden');
    } else if (this.photoText) { this.photoText = ''; this.photoLine.classList.add('hidden'); }
  }

  // ---------------------------------------------------------------- hooks from the rest of the game
  // (main.js handleEat)
  onEat(it, match) { if (!this.inOuting) return; const m = this.missions.find((q) => q.id === 'breakfast'); if (m) m.eat(match); }
  // (wreckHunt.js updateMusic: a trench jellyfish rang under her flipper)
  onNote(n, id) { if (!this.inOuting) return; const m = this.missions.find((q) => q.id === 'tune'); if (m) m.note(n, id); }
  // (photo.js save: a picture was kept)
  onPhoto(cam) { if (!this.inOuting) return; const m = this.missions.find((q) => q.id === 'portrait'); if (m && m.photo(cam)) { this.photoText = ''; this.photoLine.classList.add('hidden'); } }

  // ---------------------------------------------------------------- the room (coop.js hands these on)
  onWelcome() {
    const N = this.game.net;
    if (!(N.back && this.game.coop.partner)) this.partnerIn = false; // (not after a drop of a few seconds: she is held in her place)
    N.event('td', { k: 'ask' });
    this.publishDay();
    if (this.inOuting) { N.event('td', { k: 'in', d: this.outingDay }); for (const m of this.missions) this.takeShared(m, N.shared['td' + m.i]); }
    this.cardKey = '';
    this.refreshCard();
  }
  // the host's day is the room's day
  publishDay() { const N = this.game.net; if (N.active && N.isHost && N.shared.tdD !== this.localDay && !this.outingDay) N.setShared({ tdD: this.localDay }); }
  onPeers() {
    if (!this.game.coop.partner) this.partnerIn = false;
    this.publishDay();
    this.cardKey = '';
    this.refreshCard();
    this.pauseButtons();
  }
  takeShared(m, p) {
    if (!p || p.d !== this.outingDay || p.id !== m.id) return;
    const before = canon(m.state);
    m.merge(p);
    m.check();
    const after = canon(m.state);
    if (after !== before) {
      this.quietT = 0;
      try { m.sync(); } catch (e) { /* its things follow on the next frame */ }
      if (m.done && !m.stamped) this.stamp(m);
      this.refreshList();
      if (m.i === this.track) this.game.ui.setObjective(this.objective());
    }
    // (this window knows more than the word that arrived: say so, once things have settled)
    const { d, id, ...theirs } = p;
    void d; void id;
    if (canon(theirs) !== after) this.pushT[m.i] = 0.35;
  }
  onShared(patch) {
    if (this.magic) this.magic.onShared(patch); // [magic]
    if (this.inOuting) for (const m of this.missions) if (patch['td' + m.i]) this.takeShared(m, patch['td' + m.i]);
    if (patch.tdD !== undefined || patch.td0 || patch.td1 || patch.td2) { this.cardKey = ''; this.refreshCard(); }
  }
  onEvent(data) {
    const G = this.game, N = G.net, who = G.coop.partner;
    if (!data) return;
    if (data.k === 'go') {
      this.partnerIn = true; this.partnerDay = data.d;
      if (G.state === 'title') this.start(true, data.d, data.g, data.n);
      else if (G.state === 'play' && G.chapterIndex !== TODAY) G.ui.toast(`${who ? who.name : 'Your partner'} went to swim today's sea. Esc, to join her`, 'good');
    } else if (data.k === 'in') { this.partnerIn = true; this.partnerDay = data.d; }
    else if (data.k === 'out') this.partnerIn = false;
    else if (data.k === 'ask') N.event('td', this.inOuting ? { k: 'in', d: this.outingDay } : { k: 'out' });
    this.cardKey = '';
    this.refreshCard();
    this.pauseButtons();
    if (G.coop) G.coop.refreshPanel();
  }
  pauseButtons() {
    const G = this.game, who = G.coop && G.coop.partner;
    this.beachBtn.classList.toggle('hidden', !this.inOuting);
    const join = G.state === 'play' && G.chapterIndex !== TODAY && this.partnerIn && !!who;
    this.joinBtn.classList.toggle('hidden', !join);
    if (join) this.joinBtn.textContent = `Join ${who.name} at today's sea`;
  }

  // ---------------------------------------------------------------- every frame, title and play (main.js)
  update(dt) {
    const G = this.game;
    try { this.garden.update(dt); } catch (e) { if (!this.gardenBroke) { this.gardenBroke = true; console.warn('the reef garden stumbled', e); } }
    this.finds.update(dt); this.hats.update(dt); this.play.always(dt); // [play]
    this.tickT = (this.tickT || 0) - dt;
    if (this.tickT <= 0) {
      this.tickT = 1;
      // (midnight comes while the title is up: the card turns over)
      if (G.state === 'title') { this.publishDay(); this.refreshCard(); }
      this.pauseButtons();
    }
    if (this.inOuting) for (let i = 0; i < 3; i++) if (this.pushT[i] > 0) { this.pushT[i] -= dt; if (this.pushT[i] <= 0 && this.missions[i] && this.inRoom) this.push(this.missions[i]); }
  }
}
