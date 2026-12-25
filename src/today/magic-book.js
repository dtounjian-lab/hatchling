// What the field guide knows of the four rare moments (magic.js): a row of four at the end of the creatures. Until one has been met there is
// a dark shape and no name; afterwards its name, the day, who was there, and the print that was taken by itself at the best second.
//
// Kept in this browser and, for the two of them, in the room (game.home): magic.<id> { t, s, by } and the print as pic.magic.<id>.
// The book itself is src/album/book.js; this only writes one more row on its page.
import { balance } from '../album/book.js';

const svg = (d, box = '0 0 100 70') => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="200" height="140"><g fill="#fff" stroke="none">${d}</g></svg>`)}`;
export const RARE = [
  { id: 'glow', name: 'Sea sparkle', latin: 'Noctiluca scintillans', kicker: 'By night',
    line: 'Thousands of single cells in every glass of water, and each one flashes when it is touched. Whatever swims among them writes in light',
    art: svg('<path d="M4 44C16 26 26 26 36 40S58 54 68 38S86 22 97 30C88 28 78 34 70 46S46 62 34 50S14 38 4 44Z"/><circle cx="18" cy="20" r="2.4"/><circle cx="47" cy="25" r="1.7"/><circle cx="58" cy="15" r="2.6"/><circle cx="83" cy="52" r="2.2"/><circle cx="26" cy="61" r="1.8"/><circle cx="91" cy="14" r="1.6"/>') },
  { id: 'stars', name: 'Falling stars', latin: 'Grains of old comets', kicker: 'By night',
    line: 'Dust that has gone round the sun since before there were turtles, and burns up in one second over the Gulf. One of them did not burn up',
    art: svg('<path d="M96 6L36 46L30 40Z"/><path d="M27 34l4 9 9 3-8 6 1 10-8-6-9 4 2-10-7-7 10-1z"/><path d="M72 40L50 55L48 52Z" opacity=".7"/><path d="M48 8L30 20L28 17Z" opacity=".6"/>') },
  { id: 'manta', name: 'Oceanic manta', latin: 'Mobula birostris', kicker: 'By day',
    line: 'The widest are eight meters from tip to tip. They have the largest brain of any fish, and there is reason to think they know themselves in a mirror',
    art: svg('<path d="M50 14c4 0 5-5 8-7 1 4-1 8 1 11 14 3 28 9 39 23-14-4-25-2-34 7-5 5-9 8-13 8l1 13-2-13c-5 0-9-3-14-8-9-9-20-11-34-7 11-14 25-20 39-23 2-3 0-7 1-11 3 2 4 7 8 7z"/>') },
  { id: 'whale', name: 'White whale', latin: 'Balaenoptera ricei', kicker: 'By day',
    line: "Rice's whale is the Gulf's own, and there may be no more than fifty of them. This book knows of one white one",
    art: svg('<path d="M3 38c8-9 24-15 42-15 14 0 25 4 33 9 5 1 8-1 11-5 2 3 2 6 0 9 4 0 7 2 9 5-6 1-11 0-15-3-9 3-19 7-31 8-3 5-8 8-13 9 1-3 2-6 2-9-16 0-30-3-38-8z"/><path d="M62 24c1-4 4-6 7-7 0 4 0 7 1 10z"/>') },
];
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const KEY = 'hatchling-magic.', day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export class Book {
  constructor(game) {
    this.game = game; this.mine = {}; this.pics = {};
    for (const r of RARE) { try { const m = JSON.parse(localStorage.getItem(KEY + r.id) || 'null'); if (m) { this.mine[r.id] = m; this.pics[r.id] = localStorage.getItem(`${KEY}${r.id}.pic`) || ''; } } catch (e) { /* no storage: this visit only */ } }
    const css = document.createElement('style');
    css.textContent = '.plate.rare .plate-art img { opacity: 1 } .plate.rare.unmet .plate-art img { opacity: 0.13; max-height: 62px; filter: none } .plate.rare.met .plate-art img { width: 108px; height: 68px; object-fit: cover; border-radius: 7px; filter: drop-shadow(0 6px 9px rgba(0,0,0,0.45)) } .entry-art.rare img { opacity: 1 } .entry-art.rare.met img { width: calc(100% - 26px); height: calc(100% - 26px); max-width: none; max-height: none; object-fit: cover; border-radius: 8px; filter: none } .entry-art.rare.unmet img { opacity: 0.13; filter: none }';
    document.head.appendChild(css);
    const A = game.album; if (!A || !A.pageCreatures) return;
    const page = A.pageCreatures.bind(A); A.pageCreatures = (list, entry) => { page(list, entry); this.write(A, list, entry); };
  }
  // hers, or what the room has kept of it
  get(id) { const H = this.game.home, r = this.mine[id] || (H && H.get(`magic.${id}`)) || null; return r; }
  pic(id) {
    if (this.pics[id]) return this.pics[id]; const H = this.game.home; if (!H || !H.get(`magic.${id}`) || this.asked === id) return '';
    this.asked = id; H.fetch(`pic.magic.${id}`, (v) => { if (typeof v === 'string' && /^data:image\/jpeg;base64,[\w+/=]+$/.test(v)) { this.pics[id] = v; const A = this.game.album; if (A && A.isOpen && A.tab === 'creatures') A.render(); } }); return '';
  }
  // a moment was met just now: { t, s (where, when, what weather), by: [names] }
  met(id, rec) {
    const was = this.mine[id]; const m = (this.mine[id] = was ? { ...was, n: (was.n || 1) + 1 } : { ...rec, n: 1 });
    try { localStorage.setItem(KEY + id, JSON.stringify(m)); } catch (e) { /* full */ }
    const H = this.game.home; if (H && H.inRoom && H.ready && !H.get(`magic.${id}`)) H.set(`magic.${id}`, { ...rec });
  }
  // the print, small. (The first one stays: that was the day)
  print(id, canvas) {
    if (this.pics[id]) return true; const w = 480, h = Math.round((w * canvas.height) / canvas.width), c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(canvas, 0, 0, w, h);
    let q = 0.84, u = c.toDataURL('image/jpeg', q); while (u.length > 38000 && q > 0.3) { q -= 0.09; u = c.toDataURL('image/jpeg', q); }
    if (u.length < 3400) return false; // (nothing on it: this frame was never drawn)
    this.pics[id] = u; try { localStorage.setItem(`${KEY}${id}.pic`, u); } catch (e) { /* full: it is still in the scrapbook */ }
    const H = this.game.home; if (H && H.inRoom && H.ready && u.length < 39000) H.fetch(`pic.magic.${id}`, (v) => { if (!v) H.set(`pic.magic.${id}`, u); });
    return true;
  }

  write(A, list, entry) {
    if (list) {
      const all = RARE.map((r) => ({ r, m: this.get(r.id) })), per = A.per(126); let i = 0;
      const plate = ({ r, m }) => `<button class="plate rare ${m ? 'met' : 'unmet'}${A.sel.creatures === r.id ? ' on' : ''}" data-id="${r.id}"><span class="plate-no">${m ? r.kicker : '&nbsp;'}</span><span class="plate-art"><img alt="" src="${m ? this.pic(r.id) || r.art : r.art}" /></span><span class="plate-name">${m ? r.name : 'Not met yet'}</span></button>`;
      list.insertAdjacentHTML('beforeend', `<section class="album-group"><header><span>Hardly ever</span><i>${all.filter((a) => a.m).length} of ${all.length}</i></header>${balance(all.length, per).map((n) => `<div class="album-row">${all.slice(i, (i += n)).map(plate).join('')}</div>`).join('')}</section>`);
    }
    const r = RARE.find((x) => x.id === A.sel.creatures); if (!r || !entry) return;
    const m = this.get(r.id), by = m && m.by && m.by.length ? m.by.map(esc).join(' and ') : 'She';
    entry.innerHTML = `<div class="entry-art rare ${m ? 'met' : 'unmet'}"><img alt="" src="${m ? this.pic(r.id) || r.art : r.art}" /></div>
      <div class="entry-kicker">${m ? `Hardly ever  ·  ${r.kicker}` : 'Hardly ever'}</div><h3 class="entry-name">${m ? r.name : 'Not met yet'}</h3>${m ? `<div class="entry-latin">${r.latin}</div>` : ''}<div class="entry-rule"></div>
      <p class="entry-line">${m ? r.line : 'Some have swum here for years and never saw it'}</p>${m ? `<div class="entry-met"><span class="label">Met</span><span>${by} met it, ${day(m.t)}</span><span>${esc((m.s || '').replace(/, \d+ [A-Za-z]+/, ''))}</span>${m.n > 1 ? `<span>${m.n} times so far</span>` : ''}</div>` : ''}`;
  }
}
