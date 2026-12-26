// The reef garden: a sandy clearing on the reef that the two of them plant.
//
//   the site      one clearing between the ledges, a ring of pale stones round it, sixteen plots in two rings,
//                 five places in the middle for what a treasure hunt brings up
//   cuttings      a stamp of the day earns one, a finished treasure hunt two (and a relic for the middle)
//   planting      E at an empty plot sets a coral, a sea fan or a sponge from the reef kit there. It grows by real
//                 days: a sprig at first, full size after a week, with more color as it goes, worms and crust
//                 moving in, and a few small fish once several plots are grown
//   keeping it    alone: localStorage (`hatchling.garden`). In a room: the room's Durable Object keeps it
//                 (worker/index.js), sends it on joining and on every change, and decides who planted first.
//                 The two are separate gardens.
//
// It is simply part of the reef: drawn whenever the lens is near, in Today and in the sea chapters of a life.
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { clamp, lerp, smoothstep, mulberry32, TAU } from '../core/util.js';
import { groundHeight } from '../world/terrain.js';
import { M, pebbleGeometry } from '../world/reefkit.js';
import { relic, RELICS, RELIC_NAMES } from './relics.js';
import { Tags } from './tags.js';
import { hash } from './day.js';

const KEY = 'hatchling.garden';
export const PLOTS = 16;
const DAY = 86400000;
const FULL = 7; // days to full size
const SITE = [-12, -200];
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

// What a cutting can be. soft: scale times true size. coral: longest side in meters when grown.
// Colors are a shade livelier than the wild reef's: it is a garden, and it is close to the light.
export const CUTTINGS = [
  { kind: 'coral_brain', name: 'Brain coral', coral: 0.95, sink: 0.3, pal: ['#d2b25c', '#c0b064'] },
  { kind: 'sea_fan_purple', name: 'Purple sea fan', soft: 1.55, sat: 0, pal: ['#d2bce2', '#c4aede'] },
  { kind: 'sponge_tube_yellow', name: 'Yellow tube sponge', soft: 1.6, sat: 0, pal: ['#ead078', '#e0c268'] },
  { kind: 'coral_star', name: 'Star coral', coral: 0.8, sink: 0.3, pal: ['#c8b468', '#b2be72'] },
  { kind: 'sea_plume', name: 'Sea plume', soft: 2.0, sat: 1, pal: ['#f4e2ea', '#f6e6c4'] },
  { kind: 'sponge_barrel', name: 'Barrel sponge', soft: 1.05, sat: 0, pal: ['#c8a68c', '#b89a82'] },
  { kind: 'coral_maze', name: 'Maze coral', coral: 0.85, sink: 0.2, pal: ['#dcb870', '#c8ac6c'] },
  { kind: 'sea_whip_a', name: 'Sea whip', soft: 1.7, sat: 0, pal: ['#ecd098', '#e2b87c'] },
  { kind: 'sponge_vase_azure', name: 'Azure vase sponge', soft: 1.5, sat: 0, pal: ['#ccd6ea', '#d6cce0'] },
  { kind: 'coral_staghorn', name: 'Staghorn coral', coral: 0.95, sink: 0.1, pal: ['#e0bc74', '#d2b06c'] },
  { kind: 'sponge_rope_red', name: 'Red rope sponge', soft: 1.45, sat: 0, pal: ['#e0a88e', '#d49a88'] },
  { kind: 'coral_lettuce', name: 'Lettuce coral', coral: 0.55, sink: 0.12, pal: ['#b4a864', '#a4b06c'] },
  { kind: 'coral_pencil', name: 'Pencil coral', coral: 0.45, sink: 0.12, pal: ['#d6c070', '#c8b672'], tall: true },
  { kind: 'coral_elkhorn', name: 'Elkhorn coral', coral: 1.1, sink: 0.08, pal: ['#e2c074', '#d4b26a'] },
];
for (const c of CUTTINGS) c.tints = c.pal.map(lin);

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const int = (v, a, b) => (Number.isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : a);
export function blankGarden() { return { v: 1, plots: new Array(PLOTS).fill(null), relics: [], cut: 0, earned: 0, ids: [], seed: 0 }; }
// (the same cleaning the room does: whatever arrives, from storage or from the net, is made safe to draw)
export function cleanGarden(raw) {
  const g = blankGarden();
  if (!raw || typeof raw !== 'object') return g;
  if (Array.isArray(raw.plots)) for (let i = 0; i < PLOTS; i++) {
    const p = raw.plots[i];
    if (p && typeof p === 'object' && Number.isFinite(p.t)) g.plots[i] = { k: int(p.k, 0, CUTTINGS.length - 1), s: int(p.s, 0, 1e9), t: p.t, by: str(p.by, 16) || 'A turtle', sp: str(p.sp, 20) };
  }
  if (Array.isArray(raw.relics)) for (const r of raw.relics.slice(0, RELICS.length)) if (r && typeof r === 'object') g.relics.push({ k: int(r.k, 0, RELICS.length - 1), t: Number.isFinite(r.t) ? r.t : 0, by: str(r.by, 16) });
  g.cut = int(raw.cut, 0, 99); g.earned = int(raw.earned, 0, 99999); g.seed = int(raw.seed, 0, 0x7fffffff);
  if (Array.isArray(raw.ids)) g.ids = raw.ids.filter((s) => typeof s === 'string').slice(-80).map((s) => s.slice(0, 40));
  return g;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _c = new THREE.Color();

export class Garden {
  constructor(game, today) {
    this.game = game; this.today = today;
    this.local = blankGarden();
    try { this.local = cleanGarden(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { /* storage unavailable: the garden lasts for this visit */ }
    if (!this.local.seed) { this.local.seed = (Math.random() * 0x7fffffff) | 0; this.saveLocal(); }
    this.roomState = null; // the room's garden, once it has been told
    this.built = false; this.dirty = true; this.shown = false;
    this.site = null;
    this.tags = new Tags(2, 'plot');
    this.refreshT = 0; this.scanT = 0;
    this.near = -1; this.prompted = false;
    this.fishA = null; this.fishB = null;
    this.onChange = null; // (ev) => void: the title card and the day card read the count of cuttings
    this.owed = []; // cuttings earned in a room that the room has not yet confirmed
  }

  // ---------------------------------------------------------------- whose garden
  // (the room's garden for as long as she is in a room's session, a dropped connection included)
  get inRoom() { const N = this.game.net; return N.status !== 'off' && !!N.code; }
  get state() { return this.inRoom ? (this.roomState || (this._blank ||= blankGarden())) : this.local; }
  now() { return this.inRoom ? this.game.net.now() : Date.now(); }
  get cuttings() { return this.state.cut; }
  get earned() { return this.state.earned; }
  // one seed per garden: its hatchlings are the same ones every day (followers.js)
  get seed() { const N = this.game.net; return this.inRoom && N.seed !== null ? (N.seed >>> 0) : this.local.seed >>> 0; }
  saveLocal() { try { localStorage.setItem(KEY, JSON.stringify(this.local)); } catch (e) { /* storage unavailable */ } }
  ageDays(p) { return Math.max(0, (this.now() - p.t) / DAY); }
  growth(p) { return smoothstep(0, FULL, this.ageDays(p)); }
  get grown() { let n = 0; for (const p of this.state.plots) if (p && this.ageDays(p) >= 4) n++; return n; }
  get planted() { let n = 0; for (const p of this.state.plots) if (p) n++; return n; }

  // ---------------------------------------------------------------- the room (coop.js hands these on)
  // the room's garden arrived: on joining (ev null) and after every change (ev says what changed, and who did it)
  onRoom(g, ev) {
    const was = this.roomState;
    this.roomState = cleanGarden(g);
    this.dirty = true;
    // (what was earned while the connection was down is said again; the room takes each id once)
    this.owed = this.owed.filter((o) => !this.roomState.ids.includes(o.id));
    if (!ev) for (const o of this.owed) this.game.net.garden(o);
    if (ev && was) this.announce(ev, was);
    if (this.onChange) this.onChange(ev);
  }
  // (the room is gone: alone again, the garden shown is her own)
  onStatus() { this.dirty = true; if (!this.inRoom) { this.roomState = null; this.owed = []; } if (this.onChange) this.onChange(null); }
  announce(ev, was) {
    const G = this.game, mine = ev.from === G.net.slot, who = G.coop.partner;
    if (ev.op === 'plant' && Number.isFinite(ev.i)) {
      const p = this.roomState.plots[ev.i];
      if (!p || was.plots[ev.i]) return;
      this.sprout(ev.i);
      if (G.state === 'play') G.ui.toast(mine ? `Planted: ${CUTTINGS[p.k].name}` : `${who ? who.name : p.by} planted a ${CUTTINGS[p.k].name.toLowerCase()}`, 'good');
    } else if (ev.op === 'taken' && mine) { if (G.state === 'play') G.ui.toast('That plot was planted a moment ago', 'meh'); }
    else if (ev.op === 'earn' && ev.relic && this.roomState.relics.length > was.relics.length && G.state === 'play') G.ui.toast('Two cuttings and a relic for the reef garden', 'gold');
  }

  // ---------------------------------------------------------------- earning and planting
  // id makes it happen once, whoever says it and however often (a stamp of a day, a hunt)
  earn(id, n = 1, { stamp = false, relic: rel = false } = {}) {
    const G = this.game, by = G.turtleName || 'A turtle';
    if (this.inRoom) {
      const op = { op: 'earn', id, n, stamp: stamp ? 1 : 0, relic: rel ? 1 : 0, by };
      if (!this.owed.some((o) => o.id === id)) this.owed.push(op);
      G.net.garden(op);
      return;
    }
    const g = this.local;
    if (g.ids.includes(id)) return;
    g.ids.push(id); if (g.ids.length > 80) g.ids.shift();
    g.cut = Math.min(99, g.cut + clamp(n | 0, 1, 2));
    if (stamp) g.earned++;
    if (rel && g.relics.length < RELICS.length) { g.relics.push({ k: g.relics.length, t: Date.now(), by }); if (G.state === 'play') G.ui.toast('Two cuttings and a relic for the reef garden', 'gold'); }
    this.saveLocal();
    this.dirty = true;
    if (this.onChange) this.onChange({ op: 'earn' });
  }
  // (wreckHunt.js, when the ship's log is found)
  onHunt(seed) { this.earn(`hunt:${(seed >>> 0).toString(36)}`, 2, { relic: true }); }

  // which cutting goes into a plot: the kind the garden has least of, by the garden's seed
  pickKind(i) {
    const st = this.state, n = new Array(CUTTINGS.length).fill(0);
    for (const p of st.plots) if (p) n[p.k]++;
    const least = Math.min(...n), pool = [];
    n.forEach((c, k) => { if (c === least) pool.push(k); });
    const r = mulberry32(hash(this.seed ^ (i * 7919 + this.planted * 104729)));
    return pool[Math.floor(r() * pool.length)];
  }
  plant(i) {
    const G = this.game, st = this.state;
    if (i < 0 || i >= PLOTS || st.plots[i] || st.cut < 1) return false;
    const k = this.pickKind(i), s = hash(this.seed + i * 31 + (Date.now() & 0xffff)) % 1000000;
    const by = G.turtleName || 'A turtle', sp = G.species.id;
    if (this.inRoom) { G.net.garden({ op: 'plant', plot: i, k, s, by, sp }); return true; }
    st.plots[i] = { k, s, t: Date.now(), by, sp };
    st.cut--;
    this.saveLocal();
    this.dirty = true;
    this.sprout(i);
    G.ui.toast(`Planted: ${CUTTINGS[k].name}`, 'good');
    if (this.onChange) this.onChange({ op: 'plant', i });
    return true;
  }
  // a little ceremony where something has just been set in the sand
  sprout(i) {
    const G = this.game, p = this.plots && this.plots[i];
    if (!p || G.state !== 'play') return;
    _v.set(p.x, p.y + 0.3, p.z);
    if (_v.distanceToSquared(G.camera.position) > 60 * 60) return;
    G.audio.pickup && G.audio.pickup();
    G.particles.sand.burst(_v, 14, 0.9, 1.1, 0.07, null, 0.5);
    G.particles.bubbles.burst(_v, 8, 0.8, 1.6, 0.05);
    for (let k = 0; k < 10; k++) G.particles.glow.spawn(_v.x + (Math.random() - 0.5), _v.y + Math.random() * 0.8, _v.z + (Math.random() - 0.5), 0, 0.3, 0, 1.6, 0.12, _c.set('#b9f3e3'));
  }

  // ---------------------------------------------------------------- the place
  // a clearing: flat sand with the reef's formations standing well back from it
  findSite(R) {
    const clear = (x, z) => { let c = 1e9; for (const f of R.forms || []) c = Math.min(c, Math.hypot(f.x - x, f.z - z) - f.r); for (const s of R.solids || []) c = Math.min(c, Math.hypot(s.x - x, s.z - z) - s.r); return c; };
    const slope = (x, z) => { const g = groundHeight(x, z); let s = 0; for (let a = 0; a < 8; a++) s = Math.max(s, Math.abs(groundHeight(x + Math.cos(a * 0.785) * 10, z + Math.sin(a * 0.785) * 10) - g)); return s; };
    let best = { x: SITE[0], z: SITE[1] }, bs = clear(SITE[0], SITE[1]) - slope(SITE[0], SITE[1]) * 4;
    if (clear(SITE[0], SITE[1]) < 12) {
      for (let dz = -60; dz <= 60; dz += 4) for (let dx = -60; dx <= 60; dx += 4) {
        const x = SITE[0] + dx, z = SITE[1] + dz;
        if (z > -108) continue;
        const sc = Math.min(clear(x, z), 16) - slope(x, z) * 4 - Math.hypot(dx, dz) * 0.03;
        if (sc > bs) { bs = sc; best = { x, z }; }
      }
    }
    return best;
  }

  build() {
    const G = this.game, R = G.reef;
    if (this.built || !R || !R.ready) return false;
    const surf = typeof R.surface === 'function' ? (x, z) => R.surface(x, z) : groundHeight;
    const c = this.findSite(R);
    this.site = new THREE.Vector3(c.x, surf(c.x, c.z), c.z);
    this.surf = surf;
    const S = this.site, r = mulberry32(977);
    const group = (this.group = new THREE.Group());
    group.name = 'garden';
    G.scene.add(group);
    // sixteen plots: six round the middle, ten round those
    this.plots = [];
    for (let i = 0; i < PLOTS; i++) {
      const inner = i < 6, n = inner ? 6 : 10, k = inner ? i : i - 6;
      const a = (k / n) * TAU + (inner ? 0.26 : 0) + (r() - 0.5) * 0.12, d = (inner ? 4.5 : 7.7) + (r() - 0.5) * 0.5;
      const x = S.x + Math.cos(a) * d, z = S.z + Math.sin(a) * d;
      this.plots.push(new THREE.Vector3(x, surf(x, z), z));
    }
    this.relicAt = [];
    for (let k = 0; k < RELICS.length; k++) {
      const a = (k / RELICS.length) * TAU + 0.9, x = S.x + Math.cos(a) * 1.9, z = S.z + Math.sin(a) * 1.9;
      this.relicAt.push(new THREE.Vector3(x, surf(x, z), z));
    }
    // pale stones: a low broken border round the clearing, a few round each plot, a small ring in the middle
    const stones = [];
    for (let k = 0; k < 84; k++) {
      if (r() < 0.14) continue; // (gaps: a border, not a wall)
      const a = (k / 84) * TAU + (r() - 0.5) * 0.04, d = 10.5 + (r() - 0.5) * 0.8;
      stones.push([S.x + Math.cos(a) * d, S.z + Math.sin(a) * d, 0.5 + r() * 0.55, r() * TAU, 0.82 + r() * 0.22]);
      if (r() < 0.45) stones.push([S.x + Math.cos(a + 0.02) * (d + 0.7 * (r() < 0.5 ? 1 : -1)), S.z + Math.sin(a + 0.02) * (d + 0.7), 0.24 + r() * 0.28, r() * TAU, 0.8 + r() * 0.2]);
    }
    for (const p of this.plots) for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + r() * 0.4; stones.push([p.x + Math.cos(a) * 0.92, p.z + Math.sin(a) * 0.92, 0.2 + r() * 0.14, r() * TAU, 0.86 + r() * 0.2]); }
    for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU + r() * 0.2; stones.push([S.x + Math.cos(a) * 3.05, S.z + Math.sin(a) * 3.05, 0.2 + r() * 0.14, r() * TAU, 0.84 + r() * 0.2]); }
    const stoneMat = std({ color: 0xffffff, roughness: 0.94, metalness: 0 }, { key: 'gardenStone', caustics: 0.95, fragDiffuse: 'diffuseColor.rgb *= 0.86 + 0.24 * vnoise(vWPos.xz * 7.0 + vWPos.y * 5.0); diffuseColor.rgb *= 0.7 + 0.3 * smoothstep(0.0, 0.12, vObj.y);' });
    const sm = (this.stones = new THREE.InstancedMesh(pebbleGeometry(5), stoneMat, stones.length));
    stones.forEach(([x, z, s, yaw, tone], i) => {
      _m.compose(_p.set(x, surf(x, z) - s * 0.09, z), _q.setFromEuler(_e.set(0, yaw, 0)), _s.set(s * 1.15, s * 0.8, s));
      sm.setMatrixAt(i, _m);
      sm.setColorAt(i, _c.setRGB(0.83 * tone, 0.8 * tone, 0.7 * tone));
    });
    sm.receiveShadow = true;
    sm.boundingSphere = new THREE.Sphere(new THREE.Vector3(S.x, S.y, S.z), 13);
    group.add(sm);
    // the plants: one instanced mesh for each kind of cutting, filled from the garden as it stands
    this.kinds = [];
    const kit = R.kit;
    const inst = (geo, mat, n) => {
      const g = new THREE.BufferGeometry();
      for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
      g.setIndex(geo.index);
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      g.setAttribute('aInst', a);
      const m = new THREE.InstancedMesh(g, mat, n);
      // (everything it can hold stands inside the ring of stones: one sphere to cull it by)
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(S.x, S.y + 2, S.z), 13);
      m.count = 0; m.visible = false; m.receiveShadow = true;
      m.userData.shadowDone = true; m.userData.shadowCast = 0;
      group.add(m);
      return { m, a };
    };
    if (kit && kit.geo) {
      CUTTINGS.forEach((c, k) => {
        const geo = kit.geo[c.kind], mat = c.coral ? kit.mat[c.kind] : kit.mat.soft;
        this.kinds[k] = geo && mat ? { ...inst(geo, mat, PLOTS), size: kit.size[c.kind] } : null;
      });
      // what moves in as a plot grows: worms on a coral head, crust at the foot of a sponge
      this.worms = kit.geo.worms_tree ? inst(kit.geo.worms_tree, kit.mat.soft, PLOTS) : null;
      this.crust = kit.geo.sponge_encrusting_orange ? inst(kit.geo.sponge_encrusting_orange, kit.mat.soft, PLOTS) : null;
    }
    this.relics = new THREE.Group();
    group.add(this.relics);
    this.built = true; this.dirty = true;
    return true;
  }

  // write the garden as it stands into the instance buffers
  refresh() {
    const st = this.state, S = this.site;
    this.dirty = false; this.refreshT = 20;
    const n = this.kinds.map(() => 0);
    let nw = 0, nc = 0;
    const put = (h, i, x, y, z, yaw, sx, sy, sz, tint, sat, lean = 0) => {
      _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(lean, yaw, lean * 0.6, 'YXZ')), _s.set(sx, sy, sz));
      h.m.setMatrixAt(i, _m);
      // (drawn as models out to 66: beyond that the haze has them, and the wild reef has long since gone to pictures)
      h.a.setXYZW(i, tint[0], tint[1] + 4 * sat, tint[2], 66);
    };
    for (let i = 0; i < PLOTS; i++) {
      const p = st.plots[i], at = this.plots[i];
      if (!p) continue;
      const c = CUTTINGS[p.k], h = this.kinds[p.k];
      if (!h) continue;
      const r = mulberry32(p.s * 7 + i * 131 + 5), g = this.growth(p);
      const k = lerp(0.2, 1, g), yaw = r() * TAU, tone = lerp(0.72, 1.16, g) * (0.92 + 0.16 * r());
      const base = c.tints[Math.floor(r() * c.tints.length)], tint = [Math.min(base[0] * tone, 1.45), base[1] * tone, base[2] * tone];
      if (c.coral) {
        const size = c.coral * M * k * (0.9 + 0.2 * r()), sc = size / Math.max(h.size.x, h.size.z), sq = c.tall ? 1 : 0.85 + 0.25 * r();
        put(h, n[p.k]++, at.x, at.y - h.size.y * sc * sq * c.sink, at.z, yaw, sc, sc * sq, sc, tint, 0, (r() - 0.5) * 0.12);
        // christmas tree worms bore into a head that has had its week
        if (this.worms && g > 0.55 && /brain|star|maze/.test(c.kind)) {
          const ws = 1.25 * M * (0.8 + 0.4 * r()), a = r() * TAU, d = 0.22 * size;
          put(this.worms, nw++, at.x + Math.cos(a) * d, at.y + h.size.y * sc * sq * (1 - c.sink) * 0.86 - 0.02 * ws, at.z + Math.sin(a) * d, r() * TAU, ws, ws, ws, lin(['#f0c8a0', '#e0b8d8', '#f4e2a8'][Math.floor(r() * 3)]), 0);
        }
      } else {
        const sc = c.soft * M * k * (0.88 + 0.24 * r()), fyaw = c.kind === 'sea_fan_purple' ? Math.PI / 2 + (yaw - Math.PI) * 0.14 : yaw;
        // (a sprig is pale and dull; a grown stand has its whole color)
        put(h, n[p.k]++, at.x, at.y - 0.025 * sc, at.z, fyaw, sc, sc * (0.92 + 0.2 * r()), sc, tint, g < 0.3 ? 2 : g < 0.7 ? 1 : c.sat, (r() - 0.5) * 0.14);
        if (this.crust && g > 0.6) {
          const cs = 1.3 * M * (0.7 + 0.5 * r()), a = r() * TAU;
          put(this.crust, nc++, at.x + Math.cos(a) * 0.5, at.y - 0.02, at.z + Math.sin(a) * 0.5, r() * TAU, cs, cs, cs, lin('#d89858'), 1);
        }
      }
    }
    const done = (h, cnt) => { if (!h) return; h.m.count = cnt; h.m.visible = cnt > 0 && this.plantsOn !== false; h.m.instanceMatrix.needsUpdate = true; h.a.needsUpdate = true; };
    this.kinds.forEach((h, k) => done(h, n[k]));
    done(this.worms, nw); done(this.crust, nc);
    // what the hunts brought up, in the middle
    while (this.relics.children.length > st.relics.length) this.relics.remove(this.relics.children[this.relics.children.length - 1]);
    for (let k = this.relics.children.length; k < st.relics.length; k++) {
      const id = RELICS[st.relics[k].k] || RELICS[k % RELICS.length], g = relic(id), at = this.relicAt[k], r = mulberry32(k * 97 + 3);
      g.scale.setScalar(1.5);
      g.position.set(at.x, at.y - 0.06, at.z);
      g.rotation.set(0, r() * TAU, 0);
      // (things settle as the sand takes them: a bottle on its side, a bell and a lantern leaning)
      if (id === 'bottle') { g.rotation.z = 1.42; g.position.y += 0.13; } else if (id === 'fluke') { g.position.y -= 0.16; g.rotation.z = 0.12; } else { g.rotation.z = (r() - 0.5) * 0.36; g.rotation.x = (r() - 0.5) * 0.3; g.position.y -= 0.05; }
      g.userData.relic = id;
      this.relics.add(g);
    }
    this.residents();
    void S;
  }

  // a few small fish take up residence once several plots are grown
  residents() {
    const F = this.game.fish, S = this.site, grown = this.grown;
    if (!F || !F.addSchool || !F.kit) return;
    const wantA = grown >= 3 ? Math.min(14, 4 + grown) : 0, wantB = grown >= 8 ? 2 : 0;
    const set = (key, kind, want, opts) => {
      const cur = this[key];
      if (cur && cur.n === want) return;
      if (cur) { F.removeSchool(cur); this[key] = null; }
      if (want) { try { this[key] = F.addSchool({ kind, count: want, center: new THREE.Vector3(S.x, S.y + 1.6, S.z), seed: 4711, ...opts }); } catch (e) { this[key] = null; } }
    };
    set('fishA', 'sergeant_major', wantA, { radius: 4.6, bottom: [0.7, 2.6] });
    set('fishB', 'queen_angelfish', wantB, { radius: 3.4, bottom: [0.6, 1.8] });
  }

  // ---------------------------------------------------------------- every frame
  update(dt) {
    const G = this.game, P = G.player, cam = G.camera;
    if (!this.built) { if (G.seaLoaded) { try { this.build(); } catch (e) { if (!this.failed) { this.failed = true; console.warn('the reef garden could not be laid out', e); } } } if (!this.built) return; }
    const S = this.site, dCam = Math.hypot(cam.position.x - S.x, cam.position.z - S.z);
    // (in a life it is only there once something grows in it: an empty ring of stones on the reef means nothing to anyone)
    const show = dCam < 150 && cam.position.z < -60 && (G.chapterIndex === 8 || this.planted > 0);
    if (show !== this.shown || this.group.visible !== show) { this.shown = show; this.group.visible = show; }
    // (things a hand across are not drawn from across the reef)
    if (show) {
      this.relics.visible = dCam < 55;
      const plants = dCam < 82;
      if (plants !== this.plantsOn) { this.plantsOn = plants; for (const h of [...this.kinds, this.worms, this.crust]) if (h) h.m.visible = plants && h.m.count > 0; }
    }
    this.refreshT -= dt;
    if (show && (this.dirty || this.refreshT <= 0)) this.refresh();
    const tags = this.tags;
    tags.begin();
    const playing = G.state === 'play' && P.mode === 'swim' && !(G.photo && G.photo.on) && !G.paused;
    let near = -1;
    if (show && playing && P.pos.distanceToSquared(S) < 20 * 20) {
      // the plot she is beside, if any
      let bd = (2.4 + P.size * 0.45) ** 2;
      for (let i = 0; i < PLOTS; i++) { const d = _v.copy(this.plots[i]).setY(this.plots[i].y + 0.7).distanceToSquared(P.pos); if (d < bd) { bd = d; near = i; } }
      const st = this.state;
      if (near >= 0) {
        const p = st.plots[near], at = this.plots[near];
        if (p) {
          const d = Math.floor(this.ageDays(p)), who = escapeHtml(p.by);
          const age = d < 1 ? `planted today by ${who}` : `${d === 1 ? 'one day old' : `${d} days old`} · planted by ${who}`;
          tags.show(0, at, `<b>${CUTTINGS[p.k].name}</b><span>${age}</span>`, cam, 1, 1.1 + 2.2 * this.growth(p));
        } else tags.show(0, at, st.cut > 0 ? `<b>An empty plot</b><span>${st.cut} ${st.cut === 1 ? 'cutting' : 'cuttings'} to plant</span>` : '<b>An empty plot</b><span>A stamp of the day brings a cutting</span>', cam, 1, 0.9);
        if (!p && st.cut > 0) {
          G.ui.prompt('Press E to plant a cutting'); this.prompted = true;
          if (G.input.tap('KeyE')) this.plant(near);
        } else if (this.prompted) { G.ui.prompt(''); this.prompted = false; }
      } else {
        // the middle: what the hunts brought up
        let rb = (1.7 + P.size * 0.4) ** 2, rk = -1;
        this.relics.children.forEach((g, k) => { const d = g.position.distanceToSquared(P.pos); if (d < rb) { rb = d; rk = k; } });
        if (rk >= 0) { const rr = st.relics[rk]; tags.show(1, this.relics.children[rk].position, `<b>${RELIC_NAMES[this.relics.children[rk].userData.relic] || 'From the freighter'}</b><span>brought up from the freighter${rr && rr.by ? ' by ' + escapeHtml(rr.by) : ''}</span>`, cam, 1, 1.5); }
      }
    }
    if (near < 0 && this.prompted) { G.ui.prompt(''); this.prompted = false; }
    this.near = near;
    tags.end();
  }
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
