// How her life begins: the hour and the weather she hatches into, chosen on a small screen after "Begin her life".
// It has the nest, the beach and the first swim (chapters 1 to 3). Everything after that keeps its own light.
// In a room whoever opened it chooses, and the other one sees what was chosen (shared as `bg`).
import { MOMENT, MAX_RATE } from '../world/ephemeris.js';

const at = (m, min) => MOMENT[m] + min * 60e3, HOUR = 3600e3;
const NIGHT = Date.parse('2026-08-28T09:00:00Z'); // 05:00: the full moon 29 degrees up over the Gulf, no trace of day yet

// Each time of day. nest, run: [moment, sky minutes in a minute of play]. surf: the first swim goes on under the sky she left the beach
// by, but never earlier than this. (the only jump there is, and it is made in the dark between two chapters)
// sky: which of the good skies, for clear weather, rain and a storm.
export const TIMES = {
  // (deep enough in the night for a real moonlit beach: the sun nine degrees down, the moon twelve up. The first birdlight comes about two minutes on)
  // The one number to turn for a sunrise that comes sooner or later: the sun comes up over the dunes (41 sky minutes) / 6 = seven minutes after she leaves the nest
  moon: { name: 'Full moon into sunrise', small: 'The moon leads, the sun follows', nest: [at('sunrise', -43), 1], run: [at('sunrise', -41), 6], surf: at('sunrise', -9), sky: ['veil', 'veil', 'broken'], lamps: true, mood: 'night',
    egg: 'Before dawn on Casey Key', beach: 'The full moon is going down over the Gulf', lead: 'Follow it to the water before the gulls wake', goal: 'Reach the Gulf. Head for the moonlit surf', turn: 'Turn toward the moon', swim: 'The night is ending behind you' },
  sunrise: { name: 'Sunrise', small: 'The sky on fire behind the dunes', nest: [at('sunrise', -9), 1], run: [at('sunrise', -7), 2], surf: at('sunrise', 4), sky: ['veil', 'veil', 'broken'], lamps: true, mood: 'night',
    egg: 'At daybreak on Casey Key', beach: 'The sun is coming up behind the dunes', lead: 'Turn your back to it and run for the water', goal: 'Reach the Gulf, away from the sunrise', turn: 'Turn toward the open water', swim: 'The first sun lies on the water' },
  midday: { name: 'Midday', small: 'White sand and green water', nest: [at('noon', -3), 1], run: [at('noon', 0), 2], surf: 0, sky: ['fair', 'broken', 'rain'], lamps: false, mood: 'reef',
    egg: 'At noon on Casey Key', beach: 'The sun stands high and the sand is warm', wet: 'the sand is still warm', lead: 'Run for the bright water before the gulls see you', goal: 'Reach the Gulf. Head for the bright water', turn: 'Turn toward the open water', swim: 'The sun reaches all the way to the bottom' },
  sunset: { name: 'Sunset', small: 'Straight into the setting sun', nest: [at('sunset', -17), 1], run: [at('sunset', -14), 2], surf: at('sunset', -9), sky: ['cirrus', 'veil', 'broken'], lamps: true, mood: 'night',
    egg: 'At the end of the day on Casey Key', beach: 'The sun is going down over the Gulf', lead: 'Follow it to the water', goal: 'Reach the Gulf. Head for the setting sun', turn: 'Turn toward the setting sun', swim: 'The last light lies on the water' },
  night: { name: 'Full moon night', small: 'Silver sand and no hurry', nest: [NIGHT - 3 * 60e3, 1], run: [NIGHT, 1], surf: 0, sky: ['clear', 'veil', 'veil'], lamps: true, mood: 'night',
    egg: 'Deep in the night on Casey Key', beach: 'The full moon stands over the Gulf', lead: 'Follow its path to the water', goal: 'Reach the Gulf. Head for the moonlit surf', turn: 'Turn toward the moon', swim: 'The moon goes with you' },
};
export const WEATHERS = {
  clear: { name: 'Clear', k: 0 },
  rain: { name: 'Rain', k: 0.8, egg: 'with rain drumming on the sand', beach: 'A warm rain is falling', swim: 'Rain rings cover the water' },
  storm: { name: 'Lightning', k: 1, egg: 'with thunder far out over the Gulf', beach: 'Thunder rolls far out at sea', swim: 'Lightning walks along the horizon' },
};
const T_IDS = Object.keys(TIMES), W_IDS = Object.keys(WEATHERS), KEY = 'hatchling.begin';
const valid = (c) => (c && TIMES[c.t] && WEATHERS[c.w] ? { t: c.t, w: c.w } : null);
const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);

export class Beginning {
  constructor(game) {
    this.game = game;
    const p = new URLSearchParams(location.search).get('begin'), [t, w] = (p || '').split(',');
    this.given = p ? valid({ t, w: w || 'clear' }) : null; // (?begin=midday,rain: a test says what it is, and is not asked)
    this.mine = this.given || { t: 'moon', w: 'clear' };
    if (!this.given) try { this.mine = valid(JSON.parse(localStorage.getItem(KEY) || 'null')) || this.mine; } catch (e) { /* storage unavailable */ }
    this.life = null; this.on = false; this.open = false;
    this.build();
  }

  // ---------------------------------------------------------------- the choice
  // in a room the one who opened it has the say
  get theirs() { const N = this.game.net; return N.active && !N.isHost ? valid(N.shared && N.shared.bg) : null; }
  get choice() { return this.theirs || this.mine; }
  // the sky this life has: fixed when she sets out. (Somebody who comes into a life that is under way comes under its sky)
  get now() { return this.life || this.choice; }
  get T() { return TIMES[this.now.t]; }
  get W() { return WEATHERS[this.now.w]; }
  pick(t, w) {
    if (this.theirs) return;
    this.mine = { t: t || this.mine.t, w: w || this.mine.w };
    try { localStorage.setItem(KEY, JSON.stringify(this.mine)); } catch (e) { /* storage unavailable */ }
    this.say(); this.draw();
  }
  say() {
    const N = this.game.net, c = this.now;
    if (N.active && N.isHost && (!N.shared.bg || N.shared.bg.t !== c.t || N.shared.bg.w !== c.w)) N.setShared({ bg: { t: c.t, w: c.w } });
  }
  setOut() {
    const N = this.game.net;
    this.life = { ...((N.active && this.game.coop.partner && valid(N.shared.bg)) || this.choice) };
    this.say();
  }

  // ---------------------------------------------------------------- the screen
  build() {
    const el = (this.el = document.getElementById('beginning')); if (!el) return;
    const tile = (kind, id, name) => `<button class="bg-tile" data-${kind}="${id}"><i class="bg-sky ${id}"></i><span>${name}</span></button>`;
    el.querySelector('.bg-times').innerHTML = T_IDS.map((id) => tile('t', id, TIMES[id].name)).join('');
    el.querySelector('.bg-weathers').innerHTML = W_IDS.map((id) => tile('w', id, WEATHERS[id].name)).join('');
    el.addEventListener('click', (e) => { const b = e.target.closest('.bg-tile'); if (b) { this.pick(b.dataset.t, b.dataset.w); this.game.audio.init(); } else if (e.target === el) this.show(false); });
    document.getElementById('bgGo').onclick = () => this.go();
    document.getElementById('bgBack').onclick = () => this.show(false);
  }
  // "Begin her life" was pressed
  ask() {
    const G = this.game;
    if (G.state !== 'title') return;
    // (the other one is out there already: she goes straight to her)
    if (!this.el || this.given || this.begun) { G.startGame(0, 0); return; }
    this.draw(); this.show(true);
  }
  go() { this.show(false); this.game.startGame(0, 0); }
  show(on) { this.open = on; this.el.classList.toggle('show', on); this.el.setAttribute('aria-hidden', on ? 'false' : 'true'); if (on) document.getElementById('bgGo').focus({ preventScroll: true }); }
  // the other one's name, if she has set out already
  get begun() { const G = this.game, w = G.coop.partner; return w && w.out && G.net.active && G.net.shared.ch !== undefined && !G.coop.partnerDone ? w.name || 'her' : ''; }
  draw() {
    const c = this.choice, theirs = this.theirs, who = this.game.coop.partner; const far = this.begun; this.drawn = c.t + c.w + !!theirs + far;
    const panes = this.el.querySelectorAll('.bg-view i'), k = (this.pane = this.pane ? 0 : 1);
    if (panes[1 - k].dataset.is !== c.t) { panes[k].className = `bg-sky ${c.t} on`; panes[k].dataset.is = c.t; panes[1 - k].classList.remove('on'); } else this.pane = 1 - k;
    this.el.querySelector('.bg-view').dataset.w = c.w;
    for (const b of this.el.querySelectorAll('.bg-tile')) { const on = b.dataset.t === c.t || b.dataset.w === c.w; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.disabled = !!theirs; }
    document.getElementById('bgGo').textContent = far ? `Join ${far}` : 'Begin';
    this.el.querySelector('.bg-line').textContent = far ? `${far} is already on her way under this sky` : theirs ? (who ? `Both of you hatch under ${who.name}'s sky` : 'Both of you hatch under one sky') : TIMES[c.t].small;
  }
  // the title's keys while it is up. Left and right the hour, up and down the weather
  key(e) {
    if (!this.open) return false;
    const step = (ids, i, d) => ids[(ids.indexOf(i) + d + ids.length) % ids.length], c = this.mine, k = e.code;
    if (k === 'Escape') this.show(false);
    else if (k === 'Enter' || k === 'NumpadEnter') { e.preventDefault(); if (!e.repeat) this.go(); }
    else if (k === 'ArrowLeft' || k === 'KeyA') this.pick(step(T_IDS, c.t, -1));
    else if (k === 'ArrowRight' || k === 'KeyD') this.pick(step(T_IDS, c.t, 1));
    else if (k === 'ArrowUp' || k === 'KeyW') { e.preventDefault(); this.pick(null, step(W_IDS, c.w, -1)); }
    else if (k === 'ArrowDown' || k === 'KeyS') { e.preventDefault(); this.pick(null, step(W_IDS, c.w, 1)); }
    return true;
  }
  titleUpdate() {
    const N = this.game.net;
    if (N.active && N.isHost && !this.game.coop.partner) this.say(); // (a room hears it as soon as it is open)
    if (this.open && this.drawn !== this.choice.t + this.choice.w + !!this.theirs + this.begun) this.draw();
  }

  // ---------------------------------------------------------------- the sky, set out in the dark
  // where: 'nest', 'run' or 'surf'
  sky(where) {
    const G = this.game, T = this.T, F = G.today && G.today.florida, wet = W_IDS.indexOf(this.now.w);
    let [ms, rate] = where === 'nest' ? T.nest : T.run;
    if (where === 'surf') {
      // (on from the sky she left the beach by. Straight into this chapter, there is no such sky: then it is where she would have been)
      const t = G.skyClock.ms, been = t >= T.run[0] && t < T.run[0] + 3 * HOUR;
      ms = Math.max(been ? t : ms, T.surf);
    }
    G.setTime(ms); G.runTime(ms + 3 * HOUR, Math.min(rate, MAX_RATE));
    G.setSky(T.sky[wet]);
    this.on = true;
    if (F) { F.rain.on = wet > 0; F.rain.k = this.W.k; F.storm = wet === 2; F.inside = where === 'nest'; }
  }
  update(dt) { if (this.on) { const F = this.game.today && this.game.today.florida; if (F) F.update(dt); } }
  // the later chapters have their own light, and it is dry there
  leave() { if (!this.on) return; this.on = false; const F = this.game.today && this.game.today.florida; if (F) { F.inside = false; F.leave(); } }

  // ---------------------------------------------------------------- the words
  get lamps() { return this.T.lamps; }
  get mood() { return this.T.mood; }
  nestLine() { return `${this.T.egg}${this.W.egg ? ` ${this.W.egg}` : ''}, under half a meter of sand, something stirs`; }
  runLine() { return `${this.W.beach ? `${this.W.beach}, and ${this.T.wet || low(this.T.beach)}` : this.T.beach}. ${this.T.lead}`; }
  swimLine() { return `${this.W.swim || this.T.swim}. The sea pushes back. Push harder`; }
}
