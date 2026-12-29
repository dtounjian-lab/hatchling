// DOM overlays: title/species select, HUD, chapter cards, fades, pause, results.
import { FOODS, FOOD_ICONS, dietGuide } from '../species.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// (only what has changed is written. The same word written again is a new word to the browser: it lays the screen out anew, and what the old one
// was made of piles up until the browser has to stop and tidy)
const put = (e, text) => { if (e.textContent !== text) e.textContent = text; };
const bar = (e, v) => { const s = `scaleX(${(Math.round(Math.max(0, Math.min(1, v)) * 200) / 200).toFixed(3)})`; if (e._bar !== s) { e._bar = s; e.style.transform = s; } };

export class UI {
  constructor() {
    this.el = {
      loading: $('loading'), title: $('title'), hud: $('hud'), card: $('card'), line: $('line'),
      pause: $('pause'), capture: $('capture'), results: $('results'), fade: $('fade'), hurt: $('hurt'), lowair: $('lowair'),
    };
    this.lastDietKey = '';
    this.promptText = '';
    this.fadeValue = 0;
  }

  // ---------------------------------------------------------- loading
  // The game cannot run here: say so plainly and stop.
  fatal(msg) {
    const el = document.getElementById('loading');
    if (!el) return;
    el.classList.add('show');
    const t = el.querySelector('.load-text'), bar = el.querySelector('.load-bar');
    if (bar) bar.style.display = 'none';
    if (t) { t.textContent = msg; t.classList.add('load-fatal'); }
  }
  setLoading(p) { const b = document.querySelector('.load-bar i'); if (b) b.style.width = `${Math.round(p * 100)}%`; }
  hideLoading() { this.el.loading.classList.remove('show'); }
  // the loading screen again, over everything, with a word on what it is waiting for
  cover(text) { const t = document.querySelector('.load-text'); if (t) t.textContent = text; this.el.loading.classList.add('show'); }

  // ---------------------------------------------------------- title
  showTitle(show) {
    if (!show && this.el.title.classList.contains('show')) { const c = document.body.classList; c.add('leaving'); setTimeout(() => c.remove('leaving'), 900); } // (her name stood over the place line of the title while that was still going)
    this.el.title.classList.toggle('show', show);
    if (show && !this.fitting) {
      this.fitting = true;
      const fit = () => this.fitTitle();
      window.addEventListener('resize', fit);
      // (the room's panel opens, a family line appears, another row of games: whatever makes either half taller)
      if (window.ResizeObserver) { const o = new ResizeObserver(fit); for (const half of this.halves()) for (const c of half.children) o.observe(c); }
    }
    if (show) this.fitTitle();
  }
  halves() { return [...this.el.title.querySelectorAll('.title-left, .species-panel')]; }
  // Both halves of the title fit the window whatever its height: drawn a little smaller when they would not (never
  // below 0.7: from there the right one scrolls)
  fitTitle() {
    if (!this.el.title.classList.contains('show')) return;
    // (what is under them, a bottle's line or a note and the doors, keeps its height: they have what is left over it)
    const T = this.el.title, c = getComputedStyle(T), z = T.offsetHeight ? T.getBoundingClientRect().height / T.offsetHeight : 1, top = parseFloat(c.paddingTop) * z;
    const under = [...T.querySelectorAll(':scope > .bottle-strip, :scope > .title-note, :scope > .title-dock')].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0);
    const column = c.display !== 'grid', H = column || !under.length ? window.innerHeight - 40 : Math.min(...under.map((r) => r.top)) - parseFloat(c.rowGap) * z - top;
    for (const el of this.halves()) {
      const was = el.style.zoom, left = el.classList.contains('title-left');
      el.style.maxHeight = 'none'; el.style.zoom = 1;
      const h = el.getBoundingClientRect().height, k = column ? 1 : Math.max(0.7, Math.min(1, Math.floor((H / h) * 50) / 50));
      el.style.zoom = k;
      if (left) el.style.transform = `translateY(${-Math.max(0, Math.min(window.innerHeight * 0.04, (H - h * k) / 2)) / k}px)`;
      else if (h * k > H + 1 && !column) el.style.maxHeight = `${H / k}px`;
      if (was !== el.style.zoom) el.style.setProperty('--fit', k);
    }
  }
  setSpecies(sp, idx, total) {
    $('spCount').textContent = `${idx + 1} / ${total}`;
    $('spName').textContent = sp.name;
    $('spLatin').textContent = sp.latin;
    $('spDesc').textContent = sp.desc;
    $('spStats').innerHTML = Object.entries(sp.pips).map(([k, v]) =>
      `<div class="stat"><span>${k}</span><div class="pips">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= v ? 'on' : ''}"></i>`).join('')}</div></div>`).join('');
    const g = dietGuide(sp, 0);
    const g2 = dietGuide(sp, 1);
    let chips = g.full.map((t) => this.chip(t));
    if (sp.id === 'green') chips = [...g2.full.map((t) => this.chip(t)), ...g.full.filter((t) => !g2.full.includes(t)).map((t) => this.chip(t, 'part', ' (young)'))];
    $('spDiet').innerHTML = chips.join('');
    const st = $('spStatus');
    st.textContent = sp.status;
    st.className = 'status' + (sp.status.startsWith('Critically') ? ' cr' : sp.status.startsWith('Least') ? ' lc' : '');
    $('spLocal').textContent = sp.local;
  }
  setName(n) { $('hudName').textContent = n; }
  banner(title, sub, ms = 4200) {
    $('zbTitle').textContent = title;
    $('zbSub').textContent = sub || '';
    const b = $('zoneBanner');
    b.classList.add('show');
    clearTimeout(this.bannerTO);
    this.bannerTO = setTimeout(() => b.classList.remove('show'), ms);
  }
  warn(side) {
    $('warnL').style.opacity = side < 0 ? 1 : 0;
    $('warnR').style.opacity = side > 0 ? 1 : 0;
  }
  lineage(text) { $('resLineage').textContent = text; }
  // [life2] why she laid as many as she did, in one line under the numbers: [{ say, n }]
  whyEggs(list, eggs) {
    let e = $('resWhy'); if (!e) { e = document.createElement('p'); e.id = 'resWhy'; e.className = 'results-lineage'; e.style.cssText = 'font-size:14px;color:var(--ink-dim);text-wrap:balance;max-width:620px'; $('resGrid').after(e); }
    e.classList.toggle('hidden', !list); if (!list) return;
    const all = ['100 to begin with', ...list.map((r) => `${r.say} <b style="color:var(--moon);font-weight:600">${r.n > 0 ? '+' : '\u2212'}${Math.abs(r.n)}</b>`), `${eggs} eggs`];
    // (as few lines as they need, all about as long, and no dot left over at the end of one)
    e.innerHTML = all.map((t) => `<span style="white-space:nowrap">${t}</span>`).join(' '); const w = [...e.children].map((c) => c.getBoundingClientRect().width + 12), room = e.clientWidth || 600;
    const fill = (most) => { const L = [[]]; let at = 0; all.forEach((t, i) => { if (at && at + w[i] > most) { L.push([]); at = 0; } L.at(-1).push(t); at += w[i]; }); return L; }; let L = fill(room + 12); const n = L.length; for (let m = room; m > 80; m -= 12) { const q = fill(m); if (q.length > n) break; L = q; }
    e.innerHTML = L.map((l) => `<span style="display:block">${l.map((t) => `<span style="white-space:nowrap">${t}</span>`).join(' \u00b7 ')}</span>`).join('');
  }
  // Words with dots between them, in as few lines as they need, all about as long, and no line begins or ends with a dot. (Asked again when the place is as wide as it will be: at the title it may still be hidden)
  rows(e, text) {
    const all = text.split(' \u00b7 '), lay = () => {
      const room = e.clientWidth; e.classList.add('rows'); e.innerHTML = ''; const bits = all.map((t) => e.appendChild(Object.assign(document.createElement('span'), { textContent: t }))); if (!room) return;
      const dot = 11, w = bits.map((b) => b.getBoundingClientRect().width), fill = (most) => { const L = [[]]; let at = 0; w.forEach((v, i) => { if (at && at + dot + v > most) { L.push([]); at = 0; } L.at(-1).push(all[i]); at += v + (at ? dot : 0); }); return L; };
      let L = fill(room); const n = L.length; for (let m = room; m > 60; m -= 8) { const q = fill(m); if (q.length > n) break; L = q; }
      e.innerHTML = ''; for (const l of L) e.appendChild(Object.assign(document.createElement('span'), { textContent: l.join(' \u00b7 ') })).className = 'row';
    };
    lay(); if (!e.watch && window.ResizeObserver) { let was = 0; e.watch = new ResizeObserver(() => { const v = e.clientWidth; if (v && v !== was) { was = v; e.lay(); } }); e.watch.observe(e); } e.lay = lay;
  }
  // at the end of her life: what the other one is doing meanwhile
  friend(text) { let e = $('resFriend'); if (!e) { if (!text) return; e = document.createElement('p'); e.id = 'resFriend'; e.className = 'results-friend'; $('againBtn').after(e); } if (e.textContent !== text) e.textContent = text; e.classList.toggle('hidden', !text); }
  // what this life hands to the next, and the button that begins it
  legacy(text, button) { const e = $('resLegacy'); e.textContent = text; e.classList.remove('hidden'); if (button) $('againBtn').textContent = button; }
  chip(t, cls = '', suffix = '') {
    return `<span class="chip ${cls}">${FOOD_ICONS[t]}${FOODS[t].name}${suffix}</span>`;
  }

  // ---------------------------------------------------------- hud
  showHUD(v) { this.el.hud.classList.toggle('hidden', !v); }
  setChapter(label) { $('hudChapter').textContent = label; }
  setObjective(text) {
    // (what it will say in a moment counts, not what it still says: a line taken back within a quarter of a second came all the same, and stayed)
    const o = $('hudObjective'); if ((this.goalNext ?? o.textContent) === text) return;
    const under = this.goalNext !== undefined; this.goalNext = text; if (under) return; // (a tally may change while it fades)
    o.style.opacity = 0; setTimeout(() => { o.textContent = this.goalNext; this.goalNext = undefined; o.style.opacity = 1; }, 250);
  }
  setZone(text) { const z = $('hudZone'); if (z.textContent !== text) z.textContent = text; }
  setShells(t) { const s = $('hudShells'); if (s.textContent !== t) s.textContent = t; }
  meters(health, air, dash, showHealth, showAir, showDash) {
    const set = (id, v, show) => {
      const m = $(id);
      m.style.display = show ? '' : 'none';
      bar(m.querySelector('i'), v);
      m.classList.toggle('low', v < 0.28);
    };
    set('mHealth', health, showHealth);
    set('mAir', air, showAir);
    set('mDash', dash, showDash); $('hudMeters').style.display = showHealth || showAir || showDash ? '' : 'none'; // (no shade behind nothing)
    put(document.querySelector('#mDash span'), showHealth ? 'Dash' : 'Scramble');
  }
  growth(g, stage, show, words) {
    $('hudGrowth').classList.toggle('hidden', !show);
    if (!show) return;
    $('growthArc').style.strokeDashoffset = `${264 * (1 - g)}`;
    put($('growthStage'), stage);
    put($('growthPct'), words || `${Math.round(g * 100)}%`);
  }
  diet(sp, growth, show) {
    const d = $('hudDiet');
    d.classList.toggle('hidden', !show);
    if (!show) return;
    const g = dietGuide(sp, growth);
    const key = sp.id + g.full.join() + g.part.join();
    if (key === this.lastDietKey) return;
    this.lastDietKey = key;
    d.innerHTML = `<div class="dt">Your diet</div><div class="row">${g.full.map((t) => this.chip(t)).join('')}</div>`
      + (g.part.length ? `<div class="dt">A little</div><div class="row">${g.part.map((t) => this.chip(t, 'part')).join('')}</div>` : '')
      + `<div class="dt">Avoid</div><div class="row">${this.chip('plastic', 'bad')}</div>`;
  }
  // (high: a warning that wants an answer at once. It stands clear of her, over the sand before her and not across her back)
  prompt(text, high = false) {
    const p = $('hudPrompt');
    if (text === this.promptText) return;
    this.promptText = text;
    // (one thing at a time: "A crab has you" stood in the middle of the line about the moon. And the line goes quickly, before the word is there: in the dance the two stand in the same place, and for half a second nobody could read either of them)
    const soft = $('softLine'), there = !!text && soft.classList.contains('show'); if (text) { this.soft(''); if (there) soft.classList.add('quick'); }
    p.style.transitionDelay = there ? '0.2s' : ''; if (text) { p.textContent = text; p.classList.toggle('high', !!high); p.classList.add('show'); } else { if (p.classList.contains('show')) this.promptOff = performance.now(); p.classList.remove('show'); }
  }
  // (how: a class of its own for this ring. 'count': one that closes by the clock, with its whole way to be seen, 'shut': it is closed)
  hold(progress, how = '') {
    const h = $('hudHold');
    if (progress == null) { h.classList.add('hidden'); return; }
    const c = how ? `hud-hold ${how}` : 'hud-hold'; if (h.className !== c) h.className = c;
    $('holdArc').style.strokeDashoffset = `${252 * (1 - progress)}`;
  }
  // While her life goes by (flow/passage.js) nothing is told: it is kept, and what is still worth knowing comes afterwards, two notes at most and one
  // after the other: what she has become, and what is open to her now
  holdNotes(on) {
    if (on) { this.kept ||= []; return; }
    const K = this.kept; if (!K) return; this.kept = null;
    const gold = K.filter((n) => n[1] === 'gold'), two = (gold.length ? gold : K).slice(-2);
    two.forEach((n, i) => setTimeout(() => this.toast(...n), 1600 + i * 3000)); // (the title of the chapter stands first)
  }
  // (calm: she leads the school, or chooses her mate. Small notes about food and finds wait until she is on her way home: whoever has one asks for this)
  toast(text, kind = 'good', always = false) {
    if (this.hush && !always) return; // [play] (a game for two has words of its own; the line to the other one is always spoken of)
    if (this.kept && !always) { this.kept = this.kept.filter((n) => n[0] !== text); this.kept.push([text, kind]); return; }
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.textContent = text;
    const box = $('toasts');
    // (the same words twice are said once, and no more than two things at a time. What is said of the other one stays longest: "the gull took
    // her" was pushed out by the field guide)
    t.kept = always;
    for (const c of [...box.children]) if (c.textContent === text) c.remove();
    box.appendChild(t);
    while (box.children.length > 2) ([...box.children].slice(0, -1).find((c) => !c.kept) || box.firstChild).remove();
    setTimeout(() => t.remove(), 2700);
  }
  tips(html) { $('tips').innerHTML = html || ''; }
  compass(angle, label) {
    const c = $('hudCompass');
    if (angle == null) { c.classList.add('hidden'); return; }
    c.classList.toggle('hidden', false);
    $('compassNeedle').style.transform = `rotate(${angle}rad)`;
    put($('compassLabel'), label);
  }
  harmony(v) {
    const h = $('hudHarmony');
    if (v == null) { h.classList.add('hidden'); return; }
    h.classList.toggle('hidden', false);
    bar($('harmonyFill'), v);
  }
  hurtFlash(a = 1) {
    this.el.hurt.style.opacity = a;
    clearTimeout(this.hurtTO);
    this.hurtTO = setTimeout(() => { this.el.hurt.style.transition = 'opacity 0.8s'; this.el.hurt.style.opacity = 0; setTimeout(() => (this.el.hurt.style.transition = 'opacity 0.12s'), 800); }, 120);
  }
  lowAir(v) { this.el.lowair.style.opacity = v; }

  // ---------------------------------------------------------- cards and fades
  async card(num, title, sub, right = false, ms = 3600) {
    // (one after the other: the quiet line of the way here stood in the same corner, and for a moment they were printed over each other)
    const n = (this.cardN = (this.cardN || 0) + 1), soft = $('softLine'); if (soft.classList.contains('low') && +getComputedStyle(soft).opacity > 0.02) { this.soft(''); soft.classList.add('quick'); await wait(260); if (n !== this.cardN) return; }
    this.el.card.classList.toggle('right', right);
    $('cardNum').textContent = num;
    $('cardTitle').textContent = title;
    $('cardSub').textContent = sub;
    this.el.card.classList.add('show');
    await wait(ms);
    this.el.card.classList.remove('show');
    await wait(900);
  }
  // one quiet line low on the screen: where the story goes on inside a chapter. It never stands in the middle, where she is being steered
  soft(text, ms = 4200) {
    const el = $('softLine'); clearTimeout(this.softT);
    if (!text) { el.style.transitionDelay = ''; el.classList.remove('show'); return; }
    el.classList.remove('quick'); el.style.transitionDelay = performance.now() - (this.promptOff || -1e4) < 320 ? '0.25s' : ''; el.textContent = text; el.classList.toggle('low', document.body.classList.contains('passing') || !!(this.between && this.between())); el.classList.add('show');
    this.softT = setTimeout(() => el.classList.remove('show'), ms);
  }
  async line(text, ms = 3200) {
    $('lineText').textContent = text;
    this.el.line.classList.add('show');
    await wait(ms);
    this.el.line.classList.remove('show');
    await wait(900);
  }
  fade(to, ms = 800) {
    const f = this.el.fade;
    f.style.transition = `opacity ${ms}ms ease`;
    // force style flush so the transition runs
    void f.offsetWidth;
    f.style.opacity = to;
    this.fadeValue = to;
    return wait(ms);
  }
  // one line at the foot of the title screen, for something she ought to know about this computer
  note(text) { const d = document.createElement('div'); d.className = 'title-note'; d.textContent = text; this.el.title.appendChild(d); this.fitTitle(); }
  // the screen is dark while something is got ready. A moment of that is a cut; longer than a second or so and it looks broken: then there
  // is moonlight from above, a small turtle rowing against it, and a word. (Drawn by the page, in movements the browser makes by itself:
  // they go on while the game is too busy to draw)
  dark(on, say = 'A little further', long = 'Still swimming. This computer needs a moment') {
    clearTimeout(this.darkTO);
    const e = (this.darkEl ||= (() => { const d = document.createElement('div'); d.id = 'dark'; d.className = 'still'; d.innerHTML = `<div class="dk"><b></b><b></b><div class="dk-her">${['fl', 'fr', 'bl', 'br', 'hd', 'sh'].map((k) => `<i class="${k}"></i>`).join('')}</div>${'<u></u>'.repeat(5)}</div><span></span>`; document.body.appendChild(d); return d; })());
    // (gone altogether as soon as it has faded: unseen, she went on rowing for the rest of the game, and the browser worked it out again every frame)
    if (!on) { e.classList.remove('show'); this.darkTO = setTimeout(() => e.classList.add('still'), 700); return; }
    this.darkTO = setTimeout(() => { e.lastChild.textContent = say; e.classList.remove('still'); void e.offsetWidth; e.classList.add('show'); this.darkTO = setTimeout(() => { e.lastChild.textContent = long; }, 7000); }, 1300);
  }
  pause(v) { this.el.pause.classList.toggle('show', v); }
  capture(v) { this.el.capture.classList.toggle('show', v); }

  results(stats) {
    $('resTitle').textContent = stats.title;
    $('resSub').textContent = stats.sub;
    const n = stats.items.length; $('resGrid').style.setProperty('--per', Math.ceil(n / Math.ceil(n / 5))); // [shells] (rows as even as they can be: nine are five and four)
    $('resGrid').innerHTML = stats.items.map(([k, v]) => `<div class="res"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('');
    this.el.results.classList.add('show');
  }
}

export { wait };
