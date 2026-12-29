// The album: one book with four tabs.
//   Creatures          every animal she has met (near her and in view for about a second)
//   Shells and teeth   the shells of the beach and the fossil shark teeth of the wrack line
//   Scrapbook          the photographs kept from photo mode
//   Hitchhikers        what rides on her: one at a time, earned by filling the book
// It opens from the title ("Field guide") and in play with G, pauses nothing, and closes with Esc or G.
// Nothing here costs a frame anything while the book is shut: the world is looked at four times a second.
//
// For co-op (not wired into the net code here): exportState() / merge(state) swap two players' notes,
// currentAccessory() / setAccessory(id) say and set what the local turtle carries; a partner's turtle is
// dressed with `remotePlayer.model.setAccessory(id)`.
import { Guide } from './guide.js';
import { Finds } from './finds.js';
import { Scrapbook, MAX_PRINTS } from './scrapbook.js';
import { Wardrobe } from './accessories.js';
import { Studio } from './studio.js';
import { CREATURES, GROUPS, SHELLS, TEETH, TEETH_NOTE, HITCHHIKERS, NEED_TEXT, byId } from './data.js';

let album = null;
// ---------------------------------------------------------------- for co-op
// (the same four are on the album itself, as game.album.exportState() and so on)
export const exportState = () => (album ? album.exportState() : null);
export const merge = (state) => (album ? album.merge(state) : 0);
export const currentAccessory = () => (album ? album.currentAccessory() : null);
export const setAccessory = (id) => (album ? album.setAccessory(id) : false);

const TABS = ['creatures', 'finds', 'scrapbook', 'hitch'];
const H = byId(HITCHHIKERS);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const artKey = (art, met) => art.join(':') + (art[0] === 'turtle' ? (met ? ':met' : ':shape') : '');
const day = (t) => { try { return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };

// Never a row with one stray tile: n tiles in rows of at most `max` come out as even as they can be,
// the longer rows first (7 at up to 6 is 4 + 3).
export function balance(n, max) {
  max = Math.max(1, max);
  const rows = Math.ceil(n / max), base = Math.floor(n / rows), extra = n - base * rows, out = [];
  for (let i = 0; i < rows; i++) out.push(base + (i < extra ? 1 : 0));
  return out;
}

// what the sky is doing, in a few words, for a photograph's caption
function timeOfDay(G) {
  const K = G.skyClock;
  if (K && K.on) {
    const el = K.now.sunEl, label = K.label(), am = /am$/.test(label);
    const name = el < -12 ? 'Night' : el < -6 ? (am ? 'Before dawn' : 'Dusk') : el < -0.5 ? (am ? 'First light' : 'Twilight') : el < 5 ? (am ? 'Sunrise' : 'Sunset')
      : el < 14 ? (am ? 'Early morning' : 'Golden hour') : el < 45 ? (am ? 'Morning' : 'Afternoon') : 'Midday';
    return `${name}, ${label}`;
  }
  const d = G.day ?? 1;
  return d < 0.2 ? 'Night' : d < 0.33 ? 'Twilight' : d < 0.5 ? 'Low sun' : d < 0.85 ? 'Daylight' : 'Midday';
}

export class Album {
  constructor(game) {
    this.game = game;
    album = this;
    this.guide = new Guide(game);
    this.scrap = new Scrapbook();
    this.finds = new Finds(game, this.guide);
    this.wear = new Wardrobe(game, this.guide);
    this.studio = null; // made the first time the book opens
    this.isOpen = false;
    this.tab = 'creatures';
    this.sel = { creatures: null, finds: null, hitch: null };
    this.art = new Map(); // art key -> data URL ('' = there will be none)
    this.queue = [];
    this.acc = 0;
    this.toasts = []; this.toastT = 0;
    this.dirty = false;

    this.guide.onNew = () => {
      // (the book fills quietly: it is there to be found in, and a line for every shell and fish buried what mattered)
      this.changed();
    };
    // (said once: it fills up all the time while the two of them are out there)
    this.guide.onMerge = () => { if (!this.toldMerge) { this.toldMerge = true; this.say('You two share one field guide'); } this.changed(); };
    this.finds.onTooth = (def, tooth) => {
      const G = this.game;
      // a soft chime, a few motes of light, one line
      if (G.audio.pickup) G.audio.pickup();
      if (G.particles && G.particles.glow) G.particles.glow.burst({ x: tooth.x, y: tooth.y + 0.05, z: tooth.z }, 8, 0.9, 0.7, 0.03 + G.player.size * 0.02, { r: 0.8, g: 0.9, b: 1 });
      this.say(def.toast);
      this.changed();
    };
    this.finds.onShell = (s) => { const def = SHELLS.find((k) => k.id === s.id), S = this.game.seashells; return def && S ? S.met(def, s.id !== 'horseshoe_crab') : true; };
    this.scrap.onChange = () => this.changed();
    this.wear.onChange = () => { this.titleRow(); this.changed(); };
    this.unlockedBefore = new Set(HITCHHIKERS.filter((h) => this.wear.unlocked(h.id)).map((h) => h.id));

    this.build();
    this.bindTitle();
    window.addEventListener('resize', () => { if (this.isOpen) this.render(); });
  }

  // ---------------------------------------------------------------- for co-op
  // her notes as a small JSON-safe object: { v, c: creatures, s: shells, t: teeth, photos }
  exportState() { return this.guide.exportState(); }
  // take in her partner's notes (the union of the two books). Returns how many entries were new to hers
  merge(state) { return this.guide.merge(state); }
  // what rides on the local turtle: 'sprig' | 'crab' | 'barnacles' | 'remora' | null
  currentAccessory() { return this.wear.current(); }
  // choose it (null or '' for none). False if she has not earned that one yet
  setAccessory(id) { return this.wear.set(id); }

  // ---------------------------------------------------------------- the frame's share
  // (nothing in here may ever stop the game: a fault is noted once and the book goes quiet)
  update(dt) {
    if (this.broken) return;
    try {
      this.acc += dt;
      if (this.acc >= 0.25) {
        const d = this.acc;
        this.acc = 0;
        this.guide.scan(d);
        this.finds.update(d);
      }
      if (this.toasts.length) {
        this.toastT -= dt;
        if (this.toastT <= 0 && !(this.game.play && this.game.play.on) && !this.game.ui.calm) { this.toastT = 1.5; const [text, kind] = this.toasts.shift(); this.game.ui.toast(text, kind); }
      }
      if (this.isOpen) {
        if (this.dirty) { this.dirty = false; this.render(); }
        this.develop();
      }
    } catch (e) { this.broken = true; console.warn('the field guide stopped', e); }
  }
  say(text, kind = 'gold') { if (this.toasts.length < 6) this.toasts.push([text, kind]); }

  // something in the book changed: redraw it if it is open, and see whether a hitchhiker has been earned
  changed() {
    this.dirty = true;
    for (const h of HITCHHIKERS) {
      if (this.unlockedBefore.has(h.id) || !this.wear.unlocked(h.id)) continue;
      this.unlockedBefore.add(h.id);
      this.say(`${h.earned}  ·  G, Hitchhikers`, 'good');
    }
    this.titleRow();
  }

  // ---------------------------------------------------------------- photographs
  // called by photo mode right after the frame is drawn (the canvas is only good until this task ends)
  keep(canvas) {
    const G = this.game;
    let who = null;
    try { who = this.guide.nearestInFrame(G.camera); } catch (e) { /* a caption without an animal */ }
    const T = G.today, sea = T && T.inOuting && !(T.play && T.play.on) ? T.florida.stamp() : '';
    const title = G.chapter && G.chapter.constructor.meta ? G.chapter.constructor.meta.title : '';
    const caption = [sea || title, sea ? '' : timeOfDay(G), who && who.name].filter(Boolean).join(' · ');
    return this.scrap.keep(canvas, caption).then((p) => { if (p) { this.guide.addPhoto(); this.changed(); } return p; });
  }

  // ---------------------------------------------------------------- keys
  // true: the key was the book's (while it is open, every key is)
  key(e) {
    const G = this.game;
    if (this.isOpen) {
      if (e.code === 'Escape' || (e.code === 'KeyG' && !e.repeat)) { if (this.lightId) this.light(null); else this.close(); }
      else if (e.code === 'Tab' && !e.repeat) { e.preventDefault(); this.show(TABS[(TABS.indexOf(this.tab) + (e.shiftKey ? TABS.length - 1 : 1)) % TABS.length]); }
      return true;
    }
    if (e.code !== 'KeyG' || e.repeat || (G.state === 'title' && (G.shellshop.open || G.begins.open))) return false; // (one thing at a time over the title)
    if (G.state === 'title' || (G.state === 'play' && !G.paused && !(G.photo && G.photo.on))) { this.open(); return true; }
    return false;
  }

  open(tab) {
    const G = this.game;
    if (this.isOpen) { if (tab) this.show(tab); return; }
    this.isOpen = true;
    if (tab) this.tab = tab;
    if (!this.studio) { try { this.studio = new Studio(G); } catch (e) { this.studio = null; } }
    // in play the mouse belongs to the turtle: borrow it without the game taking that for a pause
    this.hadLock = false;
    if (G.state === 'play' && G.input.locked) { this.hadLock = true; this.gameHadLock = G.hadLock; G.hadLock = false; G.input.unlock(); }
    this.lightId = null;
    this.root.classList.add('show');
    this.render();
  }

  close() {
    const G = this.game;
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.remove('show');
    this.queue.length = 0;
    if (this.hadLock && G.state === 'play') {
      G.hadLock = this.gameHadLock;
      G.input.lock();
      // (if the browser will not hand the mouse straight back, the game's own "click to take control" asks for it)
      setTimeout(() => { if (!this.isOpen && G.state === 'play' && !G.paused && !G.input.locked) G.ui.capture(true); }, 500);
    }
    this.hadLock = false;
  }
  toggle() { if (this.isOpen) this.close(); else this.open(); }

  show(tab) { if (TABS.includes(tab) && tab !== this.tab) { this.tab = tab; this.lightId = null; this.render(true); } }

  // ---------------------------------------------------------------- the title screen
  bindTitle() {
    const $ = (id) => document.getElementById(id);
    const btn = $('guideBtn');
    if (btn) btn.onclick = () => { btn.blur(); this.open(); };
    const prev = $('hitchPrev'), next = $('hitchNext');
    if (prev) prev.onclick = () => { prev.blur(); this.wear.cycle(-1); };
    if (next) next.onclick = () => { next.blur(); this.wear.cycle(1); };
    this.titleRow();
  }
  titleRow() {
    const $ = (id) => document.getElementById(id);
    const name = $('hitchName');
    const id = this.wear.current();
    if (name) name.textContent = id ? H[id].name : 'None';
    const note = $('hitchNote');
    if (note) note.textContent = id === 'remora' ? 'It joins her at sea' : '';
    const count = $('guideBtnCount');
    if (count) { const p = this.guide.progress; count.textContent = `${p.creatures} of ${CREATURES.length} creatures  ·  ${p.shells + p.kinds} of ${SHELLS.length + TEETH.length} finds  ·  ${this.scrap.items.length} ${this.scrap.items.length === 1 ? 'photograph' : 'photographs'}`; }
  }

  // ---------------------------------------------------------------- the page
  build() {
    const d = (this.root = document.createElement('div'));
    d.id = 'album';
    d.className = 'overlay album';
    d.innerHTML = `
      <div class="album-book glass" role="dialog" aria-label="Field guide">
        <div class="album-top">
          <div class="album-heading"><div class="eyebrow">Field notes · Casey Key</div><div class="album-title"></div></div>
          <div class="album-tabs" role="tablist"></div>
          <button class="album-close" aria-label="Close the book"><b>Esc</b></button>
        </div>
        <div class="album-body"></div>
        <div class="album-foot"><span><b>G</b> or <b>Esc</b> closes</span><span><b>Tab</b> turns to the next section</span><span class="album-foot-note"></span></div>
      </div>`;
    document.body.appendChild(d);
    this.el = { title: d.querySelector('.album-title'), tabs: d.querySelector('.album-tabs'), body: d.querySelector('.album-body'), note: d.querySelector('.album-foot-note') };
    // (a click must not leave a button holding the keyboard: Space and Enter are hers)
    d.addEventListener('mousedown', (e) => { if (!e.target.closest('a')) e.preventDefault(); });
    d.addEventListener('click', (e) => this.click(e));
  }

  click(e) {
    const t = e.target;
    if (t === this.root) { this.close(); return; }
    if (t.closest('a')) setTimeout(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }, 0);
    const hit = (sel) => t.closest(sel);
    let n;
    if (hit('.album-close')) this.close();
    else if ((n = hit('.album-tab'))) this.show(n.dataset.tab);
    else if ((n = hit('[data-wear]'))) { this.wear.set(n.dataset.wear === 'none' ? '' : n.dataset.wear); this.sel.hitch = n.dataset.wear; this.render(); }
    else if ((n = hit('.plate'))) { this.sel[this.tab] = n.dataset.id; this.render(false, this.tab !== 'hitch'); }
    else if ((n = hit('[data-remove]'))) {
      // twice, so a photograph is never lost to one stray click
      const id = +n.dataset.remove;
      if (this.sure === id) { this.sure = null; this.lightId = null; this.scrap.remove(id); this.render(); } else { this.sure = id; n.textContent = 'Remove for good?'; n.classList.add('sure'); clearTimeout(this.sureT); this.sureT = setTimeout(() => { this.sure = null; if (this.isOpen) this.render(); }, 3200); }
    } else if (hit('.light-close') || t.classList.contains('album-light')) this.light(null);
    else if ((n = hit('.print'))) { if (!hit('a')) this.light(+n.dataset.id); }
  }
  light(id) { this.lightId = id; this.sure = null; this.render(); }

  counts() {
    const p = this.guide.progress;
    return {
      creatures: `${p.creatures} / ${CREATURES.length}`, finds: `${p.shells + p.kinds} / ${SHELLS.length + TEETH.length}`,
      scrapbook: `${this.scrap.items.length}`, hitch: `${HITCHHIKERS.filter((h) => this.wear.unlocked(h.id)).length} / ${HITCHHIKERS.length}`,
    };
  }

  // how many tiles of this width fit across the list
  per(tile, gap = 10) {
    const list = this.el.body.querySelector('.album-list');
    const w = (list ? list.clientWidth : 700) - 8;
    return Math.max(2, Math.floor((w + gap) / (tile + gap)));
  }

  // entryOnly: a plate was chosen on this page. The plates stay as they are, only the entry beside them is rewritten
  render(top = false, entryOnly = false) {
    const G = this.game, E = this.el;
    const nameEl = document.getElementById('turtleName');
    const name = (G.state === 'title' ? nameEl && nameEl.value : G.turtleName) || (nameEl && nameEl.value) || 'Her';
    E.title.textContent = `${name.trim().slice(0, 16)}'s field guide`;
    const C = this.counts(), LAB = { creatures: 'Creatures', finds: 'Shells and teeth', scrapbook: 'Scrapbook', hitch: 'Hitchhikers' };
    E.tabs.innerHTML = TABS.map((t) => `<button class="album-tab${t === this.tab ? ' on' : ''}" role="tab" data-tab="${t}"><span>${LAB[t]}</span><i>${C[t]}</i></button>`).join('');
    const keep = E.body.querySelector('.album-list'), scroll = keep && !top && E.body.dataset.tab === this.tab ? keep.scrollTop : 0;
    // (the frame of a page first, so the rows can be laid out to its real width)
    if (E.body.dataset.tab !== this.tab || !keep) {
      E.body.dataset.tab = this.tab;
      E.body.innerHTML = `<div class="album-page ${this.tab}"><div class="album-list"></div>${this.tab === 'scrapbook' ? '' : '<aside class="album-entry"></aside>'}</div>`;
    }
    const list = E.body.querySelector('.album-list'), entry = E.body.querySelector('.album-entry');
    const only = entryOnly && !!keep && list.children.length > 0;
    if (only) for (const p of list.querySelectorAll('.plate')) p.classList.toggle('on', p.dataset.id === this.sel[this.tab]);
    if (this.tab === 'creatures') this.pageCreatures(only ? null : list, entry);
    else if (this.tab === 'finds') this.pageFinds(only ? null : list, entry);
    else if (this.tab === 'scrapbook') this.pageScrapbook(list);
    else this.pageHitch(list, entry);
    list.scrollTop = scroll;
    E.note.textContent = this.tab === 'scrapbook' && !this.scrap.persistent ? 'This browser cannot keep prints between visits' : '';
    this.fill();
  }

  // rows of plates, balanced. items: [{ id, no, art, met, name }]
  rows(items, tile) {
    const per = this.per(tile);
    let i = 0;
    return balance(items.length, per).map((n) => `<div class="album-row">${items.slice(i, (i += n)).map((p) => this.plate(p)).join('')}</div>`).join('');
  }
  plate(p) {
    const sel = this.sel[this.tab] === p.id;
    return `<button class="plate ${p.met ? 'met' : 'unmet'}${sel ? ' on' : ''}" data-id="${p.id}"><span class="plate-no">No. ${String(p.no).padStart(2, '0')}</span><span class="plate-art"><img alt="" data-art="${esc(artKey(p.art, p.met))}" data-src="${esc(p.art.join(':'))}" data-met="${p.met ? 1 : 0}" /></span><span class="plate-name">${p.met ? esc(p.name) : p.blank}</span></button>`;
  }

  pageCreatures(list, entry) {
    const st = this.guide.state.c;
    let no = 0;
    const all = CREATURES.map((c) => ({ ...c, no: ++no, met: !!st[c.id], blank: 'Not met yet' }));
    if (!this.sel.creatures) this.sel.creatures = (all.find((c) => c.met) || all[0]).id;
    if (list) list.innerHTML = GROUPS.map((g) => {
      const mine = all.filter((c) => c.group === g.id), met = mine.filter((c) => c.met).length;
      return `<section class="album-group"><header><span>${g.name}</span><i>${met} of ${mine.length}</i></header>${this.rows(mine, 126)}</section>`;
    }).join('');
    const e = all.find((c) => c.id === this.sel.creatures) || all[0], g = GROUPS.find((x) => x.id === e.group);
    this.entry(entry, e, `Plate ${String(e.no).padStart(2, '0')}  ·  ${g.name}`, st[e.id], 'First met', 'Not met yet', 'It goes in the book once it has been near her, and in view, for a moment');
  }

  pageFinds(list, entry) {
    const S = this.guide.state.s, T = this.guide.state.t;
    let no = 0;
    const shells = SHELLS.map((c) => ({ ...c, no: ++no, met: !!S[c.id], blank: 'Not found yet', kind: 's' }));
    const teeth = TEETH.map((c) => ({ ...c, no: ++no, met: !!T[c.id], blank: 'Not found yet', kind: 't' }));
    const all = [...shells, ...teeth];
    if (!this.sel.finds) this.sel.finds = (all.find((c) => c.met) || all[0]).id;
    let n = 0;
    for (const id in T) n += T[id].n || 1;
    if (list) list.innerHTML = `<section class="album-group"><header><span>Shells and beach finds</span><i>${shells.filter((c) => c.met).length} of ${shells.length}</i></header>${this.rows(shells, 126)}</section>
      <section class="album-group"><header><span>Fossil shark teeth</span><i>${teeth.filter((c) => c.met).length} of ${teeth.length} kinds  ·  ${n} found</i></header><p class="album-aside">${TEETH_NOTE}</p>${this.rows(teeth, 126)}</section>`;
    const e = all.find((c) => c.id === this.sel.finds) || all[0];
    if (e.kind === 's') this.entry(entry, e, `Find ${String(e.no).padStart(2, '0')}  ·  Shells`, S[e.id], 'First found', 'Not found yet', 'Walk over a whole shell, or nose it, and its kind goes in the book');
    else this.entry(entry, e, `Find ${String(e.no).padStart(2, '0')}  ·  Shark teeth`, T[e.id], 'First found', 'Not found yet', e.rare ? 'The rare one. Some lives it lies on the wrack line, most it does not' : 'Crawl over a tooth on the wrack line and she keeps it');
  }

  entry(el, e, kicker, rec, label, blank, hint) {
    const met = !!rec;
    const when = met ? `<div class="entry-met"><span class="label">${label}</span><span>${esc(rec.z || 'Casey Key')}${rec.g ? `, as ${esc(rec.g)}` : ''}</span><span>${[rec.k, rec.t ? day(rec.t) : ''].filter(Boolean).map(esc).join('  ·  ')}</span>${rec.n > 1 ? `<span>${rec.n} found so far</span>` : ''}${rec.p ? "<span>From her partner's notes</span>" : ''}</div>` : '';
    el.innerHTML = `<div class="entry-art ${met ? 'met' : 'unmet'}"><img alt="" data-art="${esc(artKey(e.art, met))}@2" data-src="${esc(e.art.join(':'))}" data-met="${met ? 1 : 0}" data-big="1" /></div>
      <div class="entry-kicker">${kicker}</div>
      <h3 class="entry-name">${met ? esc(e.name) : blank}</h3>
      ${met ? `<div class="entry-latin">${esc(e.latin)}</div>` : ''}
      <div class="entry-rule"></div>
      <p class="entry-line">${met ? esc(e.line) : hint}</p>${when}`;
  }

  pageScrapbook(list) {
    const P = this.scrap.items;
    if (!P.length) { list.innerHTML = '<div class="album-empty"><div class="album-empty-mark"></div><p>No photographs yet. <b>P</b> opens the camera, and <b>Enter</b> keeps the picture here</p></div>'; return; }
    const per = Math.min(4, this.per(214, 22));
    let i = 0;
    const print = (p, k) => `<figure class="print" data-id="${p.id}" style="--tilt:${((k * 37) % 5 - 2) * 0.55}deg"><img alt="" src="${this.scrap.url(p)}" /><figcaption>${esc(p.caption)}</figcaption><div class="print-links"><a href="${this.scrap.url(p)}" download="${this.fileName(p)}">Save</a><button data-remove="${p.id}"${this.sure === p.id ? ' class="sure"' : ''}>${this.sure === p.id ? 'Remove for good?' : 'Remove'}</button></div></figure>`;
    let k = 0;
    list.innerHTML = `<section class="album-group prints"><header><span>Photographs</span><i>${P.length} of ${MAX_PRINTS} pages  ·  newest first</i></header>${balance(P.length, per).map((n) => `<div class="album-row">${P.slice(i, (i += n)).map((p) => print(p, k++)).join('')}</div>`).join('')}</section>`;
    const big = this.lightId && P.find((p) => p.id === this.lightId);
    const old = this.el.body.querySelector('.album-light');
    if (old) old.remove();
    if (big) {
      const d = document.createElement('div');
      d.className = 'album-light';
      d.innerHTML = `<figure class="print big"><img alt="" src="${this.scrap.url(big)}" /><figcaption>${esc(big.caption)}</figcaption><div class="print-links"><span>${esc(day(big.t))}</span><a href="${this.scrap.url(big)}" download="${this.fileName(big)}">Save</a><button data-remove="${big.id}"${this.sure === big.id ? ' class="sure"' : ''}>${this.sure === big.id ? 'Remove for good?' : 'Remove'}</button><button class="light-close">Back to the page</button></div></figure>`;
      this.el.body.appendChild(d);
    }
  }
  fileName(p) { const t = new Date(p.t), z = (n) => String(n).padStart(2, '0'); return `hatchling-${t.getFullYear()}${z(t.getMonth() + 1)}${z(t.getDate())}-${z(t.getHours())}${z(t.getMinutes())}${z(t.getSeconds())}.jpg`; }

  pageHitch(list, entry) {
    const cur = this.wear.current() || 'none', sp = this.game.species ? this.game.species.id : 'loggerhead';
    if (!this.sel.hitch) this.sel.hitch = cur;
    const tile = (h) => {
      const none = !h, id = none ? 'none' : h.id, open = none || this.wear.unlocked(id), on = cur === id, [have, need] = none ? [1, 1] : this.wear.toward(id);
      const state = none ? (on ? 'Travelling alone' : 'Nothing rides') : on ? 'Riding with her' : open ? 'Ready to ride' : `${NEED_TEXT[h.need[0]](need)}`;
      return `<button class="plate wear ${open ? 'met' : 'unmet'}${this.sel.hitch === id ? ' on' : ''}${on ? ' worn' : ''}" data-id="${id}" ${open ? `data-wear="${id}"` : ''}><span class="plate-no">${on ? (none ? 'As she is' : 'With her') : open ? 'Hers' : 'Not yet'}</span><span class="plate-art">${none ? `<img alt="" data-art="turtle:${sp}:met" data-src="turtle:${sp}" data-met="1" />` : `<img alt="" data-art="wear:${id}" data-src="wear:${id}" data-met="${open ? 1 : 0}" />`}</span><span class="plate-name">${none ? 'Bare shell' : esc(h.name)}</span><span class="plate-state">${state}</span>${open ? '' : `<span class="plate-bar"><i style="width:${Math.round((have / need) * 100)}%"></i></span>`}</button>`;
    };
    const tiles = [null, ...HITCHHIKERS];
    let i = 0;
    // her, as she is now, with the chosen one riding (a locked one shows her as she is)
    const id = this.sel.hitch, h = H[id];
    const shown = h && this.wear.unlocked(id) ? id : h ? cur : 'none', grown = Math.round(Math.min(1, Math.max(0, this.game.player.growth || 0)) * 10) / 10;
    const ride = `ride:${sp}:${shown}:${grown}`;
    const cap = shown === 'none' ? 'Travelling alone' : shown === 'remora' ? 'Seen from below, at sea. On the sand it lets go' : shown === cur ? 'As she carries it now' : 'How it would ride on her';
    list.innerHTML = `<section class="album-group"><header><span>What rides on a sea turtle</span><i>one at a time</i></header><p class="album-aside">Nobody dresses a turtle. These are the travellers that really settle on one. The first is hers already, and filling the book brings the others</p>${balance(tiles.length, this.per(134, 10)).map((n) => `<div class="album-row">${tiles.slice(i, (i += n)).map(tile).join('')}</div>`).join('')}
      <figure class="ride"><div class="ride-art"><img alt="" data-art="${ride}" data-src="${ride}" data-met="1" data-wide="1" /></div><figcaption>${cap}</figcaption></figure></section>`;
    if (!h) {
      entry.innerHTML = `<div class="entry-art met"><img alt="" data-art="turtle:${sp}:met@2" data-src="turtle:${sp}" data-met="1" data-big="1" /></div><div class="entry-kicker">Hitchhikers</div><h3 class="entry-name">Bare shell</h3><div class="entry-rule"></div><p class="entry-line">Nothing but her own carapace, the way she hatched</p><div class="entry-met"><span class="label">Now</span><span>${cur === 'none' ? 'Nothing rides with her' : 'Choose it to travel alone'}</span></div>`;
      return;
    }
    const open = this.wear.unlocked(id), [have, need] = this.wear.toward(id);
    entry.innerHTML = `<div class="entry-art ${open ? 'met' : 'unmet'}"><img alt="" data-art="wear:${id}@2" data-src="wear:${id}" data-met="${open ? 1 : 0}" data-big="1" /></div>
      <div class="entry-kicker">Hitchhiker  ·  ${esc(h.where)}</div><h3 class="entry-name">${esc(h.name)}</h3><div class="entry-latin">${esc(h.latin)}</div><div class="entry-rule"></div>
      <p class="entry-line">${esc(h.line)}</p>
      <div class="entry-met"><span class="label">${open ? (cur === id ? 'Now' : 'Hers') : 'To earn it'}</span><span>${open ? (cur === id ? 'Riding with her' : 'Choose it and it rides with her') : `${NEED_TEXT[h.need[0]](need)}  ·  ${have} of ${need} so far`}</span></div>`;
  }

  // ---------------------------------------------------------------- pictures for the plates
  // give every picture on the page what the studio already has, and ask for the rest
  fill() {
    for (const img of this.el.body.querySelectorAll('img[data-art]')) {
      const key = img.dataset.art, url = this.art.get(key);
      if (url) { if (img.getAttribute('src') !== url) img.src = url; img.classList.add('in', 'now'); } else if (url === undefined && !this.queue.some((q) => q.key === key)) {
        const job = { key, art: img.dataset.src.split(':'), met: img.dataset.met === '1', big: !!img.dataset.big, wide: !!img.dataset.wide };
        if (job.big || job.wide) this.queue.unshift(job); else this.queue.push(job);
      }
    }
  }
  // a couple of pictures a frame, while the book is open
  develop() {
    if (!this.studio || !this.queue.length) return;
    const t0 = performance.now();
    let tries = this.queue.length;
    while (this.queue.length && tries-- > 0 && performance.now() - t0 < 7) {
      const job = this.queue.shift();
      const s = this.studio.subject(job.art, job.met);
      if (!s) { this.queue.push(job); continue; } // its model has not arrived yet: come back to it
      let url = '';
      if (s.obj) url = this.studio.shoot(s.obj, { view: s.view, pad: s.pad, yaw: s.yaw || 0, top: s.top, front: s.front, w: job.wide ? 800 : job.big ? 600 : 272, h: job.wide ? 400 : job.big ? 400 : 180 }) || '';
      this.art.set(job.key, url);
      // (plates are small and all kept; the large pictures are let go again, oldest first)
      if (job.big || job.wide) { (this.large ||= []).push(job.key); while (this.large.length > 18) this.art.delete(this.large.shift()); }
      if (url) for (const img of this.el.body.querySelectorAll('img[data-art]')) if (img.dataset.art === job.key) { img.src = url; img.classList.add('in'); }
    }
  }
}
