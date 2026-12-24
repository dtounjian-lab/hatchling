// The field guide's memory: which animals she has met, which shells and teeth she has found, and how many
// photographs she has kept. Kept in localStorage (`hatchling.guide`), small and JSON-safe, so the two players
// of a room can swap notes: `exportState()` hands hers over, `merge(state)` takes her partner's in.
//
// An animal is met when it has been near her and inside the frame for about a second. The look-around runs four
// times a second (never per frame), walks what the sea already keeps (school anchors, swarm positions, the
// hunters' lists) and stops caring about a kind once it is in the book.
import * as THREE from 'three';
import { CREATURES, SHELLS, TEETH, JELLY_ID, FOOD_ID, byId } from './data.js';
import { ZONES, zoneIndexAt } from '../world/terrain.js';

const KEY = 'hatchling.guide';
const STAGES = ['a hatchling', 'a juvenile', 'a subadult', 'an adult'];
const C = byId(CREATURES), S = byId(SHELLS), T = byId(TEETH);
const SECTIONS = { c: C, s: S, t: T };

const _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), _v = new THREE.Vector3();
const str = (v, n = 40) => (typeof v === 'string' ? v.slice(0, n) : '');
const num = (v) => (Number.isFinite(v) ? v : 0);

function blank() { return { v: 1, c: {}, s: {}, t: {}, photos: 0 }; }
// one record: when (real time), where, how old she was, what the sky clock said, how many (teeth), whose notes
function clean(r) {
  if (!r || typeof r !== 'object') return null;
  const o = { t: num(r.t), z: str(r.z), g: str(r.g, 16), k: str(r.k, 12) };
  if (r.n) o.n = Math.max(1, Math.min(9999, Math.round(num(r.n))));
  if (r.p) o.p = 1;
  return o;
}
function sanitize(raw) {
  const st = blank();
  if (!raw || typeof raw !== 'object') return st;
  for (const k of ['c', 's', 't']) {
    const src = raw[k];
    if (!src || typeof src !== 'object') continue;
    for (const id of Object.keys(src)) { if (!SECTIONS[k][id]) continue; const r = clean(src[id]); if (r) st[k][id] = r; }
  }
  st.photos = Math.max(0, Math.min(1e6, Math.round(num(raw.photos))));
  return st;
}

// ---------------------------------------------------------------- who is out there
// Calls cb(id, x, y, z) for animals within about `reach` of `o` (a Vector3). `want(id)` may veto a kind before
// its positions are walked. Reads only what each system already keeps; a missing system is skipped.
export function eachAnimal(G, o, reach, want, cb) {
  const near = (x, y, z, r) => { const dx = x - o.x, dy = y - o.y, dz = z - o.z; return dx * dx + dy * dy + dz * dz < r * r; };
  // fish, rays and the harmless sharks: a few of each school that is awake and close
  const F = G.fish;
  if (F && F.schools && G.seaLoaded) {
    for (const s of F.schools) {
      if (!s.f || s.asleep || !s.anchor || !want(s.kind)) continue;
      if (!near(s.anchor.x, s.anchor.y, s.anchor.z, reach + (s.ext || 0))) continue;
      const f = s.f, stride = Math.round(f.length / s.n), step = Math.max(1, Math.floor(s.n / 8)) * stride;
      for (let k = 0; k < f.length; k += step) cb(s.kind, f[k], f[k + 1], f[k + 2]);
    }
  }
  if (G.seaLoaded) {
    for (const s of G.sharks || []) if (s.body && s.look && want(s.look.kind)) cb(s.look.kind, s.pos.x, s.pos.y, s.pos.z);
    const D = G.dolphins;
    if (D && D.batch) {
      if (D.active && want('dolphin')) for (const d of D.list) cb('dolphin', d.pos.x, d.pos.y, d.pos.z);
      if (D.manatees && want('manatee')) for (const m of D.manatees.list) cb('manatee', m.pos.x, m.pos.y, m.pos.z);
    }
    const W = G.whale;
    if (W && W.body && want('rices_whale')) cb('rices_whale', W.pos.x, W.pos.y, W.pos.z);
    if (G.anglers && o.z < -1040 && want('anglerfish')) for (const a of G.anglers.list) cb('anglerfish', a.grp.position.x, a.grp.position.y, a.grp.position.z);
    // jellyfish and their kin
    const J = G.jellies;
    if (J && J.ready) {
      for (const s of J.swarms) {
        const id = JELLY_ID[s.kind];
        if (!id || !s.fresh || !s.active || !want(id) || !near(s.center.x, s.center.y, s.center.z, s.radius + reach)) continue;
        const p = s.pos;
        for (let i = 0; i < s.n; i++) { if (s.fade[i] < 0.3) continue; const k = i * 3; if (near(p[k], p[k + 1], p[k + 2], reach)) cb(id, p[k], p[k + 1], p[k + 2]); }
      }
    }
    // what she eats is alive too
    const K = G.food;
    if (K && K.kit && K.visible) {
      const r = Math.min(reach, 12);
      for (const it of K.items) {
        if (!it.alive || !near(it.pos.x, it.pos.y, it.pos.z, r)) continue;
        const list = K.kit[it.type];
        if (!list || !list.pick) continue;
        const v = list[list.pick(it)], id = v && v.src && FOOD_ID[v.src.name];
        if (id && want(id)) cb(id, it.pos.x, it.pos.y, it.pos.z);
      }
    }
  }
  // the beach
  const B = G.beachLife;
  if (B && B.group.visible) {
    if (want('gull')) for (const g of B.gulls) if (g.state !== 'away' && g.node.visible !== false) cb('gull', g.pos.x, g.pos.y, g.pos.z);
    if (want('ghost_crab')) for (const c of B.crabs) if (c.state !== 'hidden') cb('ghost_crab', c.pos.x, c.pos.y, c.pos.z);
  }
  // her own kind: the clutch, the gathering, her partner
  const Cr = G.crowd;
  if (Cr && Cr.visible !== false) for (const a of Cr.agents) { if (!a.active || !a.sp) continue; const id = 'turtle_' + a.sp.id; if (want(id)) cb(id, a.pos.x, a.pos.y, a.pos.z); }
  for (let i = 1; i < (G.players ? G.players.length : 0); i++) { const q = G.players[i]; if (q.visible && q.species) { const id = 'turtle_' + q.species.id; if (want(id)) cb(id, q.pos.x, q.pos.y, q.pos.z); } }
}

export class Guide {
  constructor(game) {
    this.game = game;
    this.state = blank();
    try { this.state = sanitize(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { /* storage unavailable: the book lasts for this visit */ }
    this.seen = new Map(); // id -> seconds in view so far
    this.onNew = null; // (section, entry, record) => void
    this.left = { c: 0 };
    this.recount();
  }

  save() { try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch (e) { /* storage unavailable */ } }
  recount() { this.left.c = CREATURES.length - Object.keys(this.state.c).length; }

  // how far along she is: { creatures, shells, kinds (of teeth), teeth (all found), photos }
  get progress() {
    const st = this.state;
    let teeth = 0;
    for (const id in st.t) teeth += st.t[id].n || 1;
    return { creatures: Object.keys(st.c).length, shells: Object.keys(st.s).length, kinds: Object.keys(st.t).length, teeth, photos: st.photos };
  }
  has(section, id) { return !!this.state[section][id]; }
  record(section, id) { return this.state[section][id] || null; }

  // where and when, for a new record
  stamp() {
    const G = this.game, P = G.player;
    let z = 'Casey Key Beach';
    if (!(P.mode === 'land' || P.mode === 'locked' || G.chapterIndex <= 1 || G.chapterIndex === 7)) z = ZONES[zoneIndexAt(P.pos.z, P.pos.y)].name;
    const g = P.growth >= 0.999 ? STAGES[3] : STAGES[Math.min(3, Math.floor(P.growth * 4))];
    return { t: Date.now(), z, g, k: G.skyClock && G.skyClock.on ? G.skyClock.label() : '' };
  }

  // add an entry (or one more tooth). Returns the record when it is new to the book.
  earn(section, id, count = false) {
    const st = this.state[section], def = SECTIONS[section][id];
    if (!def) return null;
    if (st[id]) {
      if (!count) return null;
      st[id].n = (st[id].n || 1) + 1;
      this.save();
      return null;
    }
    const r = (st[id] = this.stamp());
    if (count) r.n = 1;
    this.recount();
    this.save();
    if (this.onNew) this.onNew(section, def, r);
    return r;
  }
  addPhoto() { this.state.photos++; this.save(); }

  // ---------------------------------------------------------------- co-op
  exportState() { return JSON.parse(JSON.stringify(this.state)); }
  // Take in the other player's notes: every entry either of them has, the earlier meeting when both have it,
  // the larger count of teeth. Returns how many entries were new to this book. (Photographs stay her own.)
  merge(other) {
    const o = sanitize(other);
    let added = 0;
    for (const k of ['c', 's', 't']) {
      for (const id of Object.keys(o[k])) {
        const theirs = o[k][id], mine = this.state[k][id];
        if (!mine) { this.state[k][id] = { ...theirs, p: 1 }; added++; continue; }
        if (theirs.n && theirs.n > (mine.n || 1)) mine.n = theirs.n;
        if (theirs.t && theirs.t < mine.t) { mine.t = theirs.t; mine.z = theirs.z; mine.g = theirs.g; mine.k = theirs.k; mine.p = 1; }
      }
    }
    this.recount();
    this.save();
    if (added && this.onMerge) this.onMerge(added);
    return added;
  }

  // ---------------------------------------------------------------- meeting the world
  // dt: seconds since the last look
  scan(dt) {
    const G = this.game, P = G.player;
    if (G.state !== 'play' || !this.left.c || !P || !P.visible || (G.ui && G.ui.fadeValue > 0.5)) return;
    const cam = G.camera;
    _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pm);
    const met = this.state.c, hit = (this._hit ||= new Set());
    hit.clear();
    const size = P.size * 2;
    try {
      eachAnimal(G, P.pos, 60, (id) => !!C[id] && !met[id] && !hit.has(id), (id, x, y, z) => {
        if (hit.has(id)) return;
        const r = C[id].r + size, dx = x - P.pos.x, dy = y - P.pos.y, dz = z - P.pos.z;
        if (dx * dx + dy * dy + dz * dz > r * r) return;
        if (_frustum.containsPoint(_v.set(x, y, z))) hit.add(id);
      });
    } catch (e) { if (!this._warned) { this._warned = true; console.warn('field guide: could not look around', e); } }
    for (const id of hit) {
      const t = (this.seen.get(id) || 0) + dt;
      if (t >= 1) { this.seen.delete(id); this.earn('c', id); } else this.seen.set(id, t);
    }
    for (const id of this.seen.keys()) if (!hit.has(id)) this.seen.delete(id);
  }

  // the named animal nearest the lens and inside the frame (for a photograph's caption), or null
  nearestInFrame(cam, reach = 40) {
    const G = this.game;
    _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pm);
    let best = null, bs = 0;
    const o = cam.position;
    try {
      eachAnimal(G, o, reach, (id) => !!C[id], (id, x, y, z) => {
        const dx = x - o.x, dy = y - o.y, dz = z - o.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        // the one that fills the most of the picture: big animals read from further off than small ones
        const r = C[id].r, lim = Math.min(reach, r * 2.2 + 6), score = Math.pow(r, 1.5) / Math.max(d, 1);
        if (d > lim || score <= bs) return;
        if (_frustum.containsPoint(_v.set(x, y, z))) { bs = score; best = C[id]; }
      });
    } catch (e) { /* no caption is better than no photograph */ }
    return best;
  }
}
