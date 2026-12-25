// The post: which bottles are out there, whose they are, how the last one went, and the tally between the two of them.
// All of it in game.home (the room's, when they have a room), by the name of the one who hid it:
//
//   bottle.b.<name>      a bottle that is out there: { id, by, tok, line, put, item, at, area, mark, bet, t }
//   pic.bottle.<name>    its picture, the only clue
//   bottle.r.<name>      how it went, for the one who hid it: { id, by, sec, over, holes, put, item, bet, right, t, heard }
//   bottle.pt.<name>     points. A bet that was right: the hider's. Wrong: the finder's
//   bottle.sea.<name>    the sea's own bottle of the day: { day, sec }
//   bottle.who.<name>    { n, t }: the two of them, so the one who is away has a name too
import { dayKey, dayNumber, hash, shuffled } from '../today/day.js';
import { mulberry32 } from '../core/util.js';
import { BOTTLE as T } from './tune.js';

const KEY = 'hatchling.bottle';
export const slug = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'her';
export const clock = (s) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
export const BETS = ['Under a minute', 'One to three minutes', 'Over three minutes'];
export const betOf = (sec) => (sec < T.bet[0] ? 0 : sec <= T.bet[1] ? 1 : 2);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export class BottlePost {
  constructor(game) {
    this.game = game;
    let s = null; try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* storage unavailable: it lasts for this visit */ }
    this.own = { tok: newId(), hid: [], tries: {}, ...(s || {}) };
    this.save();
  }
  static of(play) { return (play.game.bottlePost ||= new BottlePost(play.game)); }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.own)); } catch (e) { /* storage unavailable */ } }
  get home() { return this.game.home; }

  // ---------------------------------------------------------------- the two of them
  get me() { const G = this.game, el = document.getElementById('turtleName'); return (G.state === 'play' ? G.turtleName : (el && el.value.trim()) || G.turtleName) || 'Nokomis'; }
  get key() { return slug(this.me); }
  partner() { const o = this.game.coop && this.game.coop.partner, N = this.game.net; if (o) return o.name; for (const p of N.peers.values()) if (p && p.name) return p.name; return null; }
  // the other one's name, also when nobody is there ('' if there never was one)
  other() {
    const p = this.partner(); if (p && slug(p) !== this.key) return p;
    let best = null; for (const k of this.home.keys('bottle.who.')) { const w = this.home.get(k); if (w && slug(w.n) !== this.key && (!best || w.t > best.t)) best = w; }
    if (best) return best.n;
    const b = this.waiting(); return b ? b.by : p || '';
  }
  // (once a day at most, and only with a name that is really in use: out at sea)
  sign() {
    const H = this.home, k = 'bottle.who.' + this.key, d = dayNumber(dayKey()), w = H.get(k);
    if (H.inRoom && H.ready && this.game.state === 'play' && (!w || w.t !== d)) H.set(k, { n: this.me.slice(0, 16), t: d });
  }
  // Is this one of her own? By name if there are two names; a name both of them use, or one changed since, is told by this browser's own list
  mine(b) {
    const p = this.partner(), hid = this.own.hid.includes(b.id), named = slug(b.by) === this.key;
    if (p && slug(p) === slug(b.by) && !named) return false;
    if (hid || b.tok === this.own.tok) return true;
    return named && (!!p || this.home.keys('bottle.who.').some((k) => k !== 'bottle.who.' + this.key)) && !(p && slug(p) === this.key);
  }

  // ---------------------------------------------------------------- what is out there
  all() { return this.home.keys('bottle.b.').map((k) => ({ k, ...this.home.get(k) })).filter((b) => b.id && Array.isArray(b.at)).sort((a, b) => a.t - b.t); }
  waiting() { return this.all().find((b) => !this.mine(b)) || null; }
  out() { return this.all().find((b) => this.mine(b)) || null; }
  bottle(k) { const b = this.home.get(k); return b && b.id && Array.isArray(b.at) ? { k, ...b } : null; }
  picture(b, got) { this.home.fetch('pic.' + b.k.replace('.b.', '.'), (v) => got(typeof v === 'string' && v.startsWith('data:image/') ? v : null)); }
  // how the last one went, for the one who hid it, until it has been read
  news() { for (const k of this.home.keys('bottle.r.')) { const r = this.home.get(k); if (r && !r.heard && (this.own.hid.includes(r.id) || (k === 'bottle.r.' + this.key && slug(r.by) !== this.key))) return { k, ...r }; } return null; }
  heard(r) { const { k, ...v } = r; this.home.set(k, { ...v, heard: 1 }); }
  points(name) { return +this.home.get('bottle.pt.' + slug(name)) || 0; }
  tally() { const o = this.other(); return o ? `${this.me} ${this.points(this.me)}  ·  ${o} ${this.points(o)}` : ''; }

  // ---------------------------------------------------------------- hiding, finding, calling back
  hide(b, pic) {
    const H = this.home, rec = { id: newId(), by: this.me.slice(0, 16), tok: this.own.tok, t: Date.now(), ...b }, k = 'bottle.b.' + this.key;
    if (rec.put === 'gift' && rec.item && !this.game.treasures.spend(rec.item)) rec.item = null; // (gone from the chest meanwhile: then a surprise from the sea)
    this.own.hid = [...this.own.hid, rec.id].slice(-40); this.save();
    if (pic) H.set('pic.bottle.' + this.key, pic); // (first, so that no bottle is ever out there without its picture)
    H.set(k, rec);
    return { k, ...rec };
  }
  // it is open: gone from the sea, its story written for the one who hid it, and a point to whoever the bet says
  found(b, how) {
    const right = betOf(how.sec) === b.bet, win = right ? b.by : this.me, own = slug(b.by) === this.key ? b.by + ' 2' : b.by;
    this.home.once('bottle.' + b.id, (h) => {
      h.set(b.k, null); h.set('pic.' + b.k.replace('.b.', '.'), null);
      h.set('bottle.r.' + slug(own), { id: b.id, by: this.me.slice(0, 16), sec: Math.round(how.sec), over: how.over, holes: how.holes, put: b.put, item: b.item || null, bet: b.bet, right: right ? 1 : 0, t: Date.now() });
      h.add('bottle.pt.' + slug(win), 1);
    });
    delete this.own.tries[b.id]; this.save();
    return { right, win };
  }
  // changed her mind: it comes back up, and what was in it goes back into the chest
  recall(b, done) {
    this.home.take(b.k, (got) => { if (got) { this.home.set('pic.' + b.k.replace('.b.', '.'), null); if (got.put === 'gift' && got.item) this.game.treasures.give(got.item, { once: 'back.' + got.id, quiet: true }); } done(!!got); });
  }
  // the clock of a search goes on where it stopped, if they come back to it later
  tried(id) { return +this.own.tries[id] || 0; }
  try(id, sec) { this.own.tries[id] = Math.round(sec); const ks = Object.keys(this.own.tries); while (ks.length > 12) delete this.own.tries[ks.shift()]; this.save(); }

  // ---------------------------------------------------------------- the sea's own, one a day
  today() { return dayKey(); }
  // (ten places in ten days, and then in another order)
  daily(n, day = this.today()) { const d = dayNumber(day), deck = Math.floor(d / n); return shuffled(Array.from({ length: n }, (_, i) => i), mulberry32(hash(deck * 7349 + 5)))[((d % n) + n) % n]; }
  seaTime(name = this.me) { const r = this.home.get('bottle.sea.' + slug(name)); return r && r.day === this.today() ? r.sec : null; }
  seaFound(sec) { const w = this.seaTime(); if (w == null || sec < w) this.home.set('bottle.sea.' + this.key, { day: this.today(), sec: Math.round(sec) }); }

  // ---------------------------------------------------------------- the line for a phone
  async copyLine() {
    const N = this.game.net, link = N.code ? N.link() : location.origin + location.pathname, text = `Something is waiting for you in the sea\n${link}`;
    this.lastCopy = text;
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* no clipboard without a click in some browsers */ }
    const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) { /* then not */ } t.remove(); return ok;
  }
}
