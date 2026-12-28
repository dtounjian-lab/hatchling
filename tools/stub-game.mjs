// The game's own classes in node, without a browser and without a picture: load('/src/...') gives a module as it is, and game() a game made of stubs,
// where whatever is not named says yes to everything. two() puts two of them on one wire, each with the real passages, chapters and rules for two, so
// that a minute in which the two of them get out of step takes a second to test (tools/apart-test.mjs). What is seen needs a window: see there too.
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const el = () => new Proxy(function () {}, {
  get(t, k) {
    if (k === 'style' || k === 'dataset') return (t['_' + k] ||= {});
    if (k === 'classList') return (t._cl ||= { s: new Set(), add(...a) { a.forEach((x) => this.s.add(x)); }, remove(...a) { a.forEach((x) => this.s.delete(x)); }, toggle(x, on) { on ?? !this.s.has(x) ? this.s.add(x) : this.s.delete(x); }, contains(x) { return this.s.has(x); } });
    if (k === Symbol.toPrimitive) return () => 0;
    if (k in t) return t[k];
    return k === 'getContext' ? () => null : k === 'children' ? [el(), el(), el()] : k === 'then' ? undefined : () => el();
  },
  set(t, k, v) { t[k] = v; return true; },
});
const store = new Map();
globalThis.window ||= globalThis; globalThis.addEventListener ||= () => {}; globalThis.removeEventListener ||= () => {};
globalThis.document = { body: el(), head: el(), hidden: false, documentElement: el(), createElement: () => el(), createElementNS: () => el(), getElementById: () => el(), querySelector: () => el(), querySelectorAll: () => [], addEventListener() {}, exitPointerLock() {} };
globalThis.innerWidth = 1440; globalThis.innerHeight = 900; globalThis.location ||= { search: '', href: 'http://localhost/', hostname: 'localhost', origin: 'http://localhost' };
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.requestAnimationFrame ||= () => 0; globalThis.matchMedia ||= () => ({ matches: false, addEventListener() {} });
export const vite = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', cacheDir: path.join(root, '.shots/stub-vite'), optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
export const load = (p) => vite.ssrLoadModule(p);

export const any = (name = 'any', own = {}) => new Proxy(Object.assign((() => { const f = function () {}; delete f.length; delete f.name; return f; })(), own), {
  get(t, k) { if (k in t && k !== 'name' && k !== 'length') return t[k]; if (k === Symbol.toPrimitive) return () => 0; if (k === 'then' || typeof k === 'symbol') return undefined; return (t[k] = any(`${name}.${k}`)); },
  set(t, k, v) { t[k] = v; return true; }, apply() { return any(`${name}()`); },
});
export function player() {
  return { pos: new THREE.Vector3(0, -12, -900), vel: new THREE.Vector3(), ext: new THREE.Vector3(), prevPos: new THREE.Vector3(), headPos: new THREE.Vector3(), mouth: new THREE.Vector3(), yaw: Math.PI, pitch: 0, roll: 0, aimYaw: Math.PI, aimPitch: 0, mode: 'swim', growth: 1, health: 100, maxHealth: 100, breath: 1, control: true, alive: true, visible: true, size: 2, maxSpeed: 7, mod: 1, invuln: 0, auto: {}, bounds: null, species: { id: 'loggerhead', shape: { head: 1, flipper: 1, shellW: 1, shellL: 1, shellH: 1, snout: 0 }, stats: { size: 1 } }, amp: 0.5, stroke: 0,
    forward(o = new THREE.Vector3()) { return o.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }, aimDir(o) { return this.forward(o); }, placeAt(p, yaw, mode) { this.pos.copy(p); this.yaw = this.aimYaw = yaw; if (mode) this.mode = mode; }, model: any('model'), shore: any('shore') };
}
export function game(over = {}) {
  const P = player(), agents = [];
  return any('G', { player: P, players: [P], state: 'play', time: 100, idle: 0, chapterIndex: 3, chapter: null, travelTo: null, travelOpts: null, carried: null, paused: false, frozen: false, warmed: true, worldSeed: 77, skySeed: 77, stats: { eaten: 10, plastic: 0 }, timers: [], obstacles: [], sharks: [], turtleName: 'Me',
    crowd: { agents, clear() { agents.forEach((a) => (a.active = false)); agents.length = 0; }, spawn(sp, g, p) { const a = { sp, pos: p.clone ? p.clone() : new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, size: 2, active: true, data: {}, phase: 0, amp: 0, glide: 0 }; agents.push(a); return a; } },
    rig: { pos: new THREE.Vector3(), look: new THREE.Vector3(), free0: new THREE.Vector3(), freeLook: new THREE.Vector3(), baseFov: 60, fov: 60, blend: 0, override: null, distScale: 1, view: 'third', snap() {}, shake() {} }, camera: any('camera', { position: new THREE.Vector3(0, -10, -890), aspect: 1.6, fov: 60 }),
    ui: any('ui', { toasts: [], toast(t) { this.toasts.push(t); }, holdNotes() {}, prompt(t) { this.promptText = t; }, setObjective(t) { this.objective = t; }, soft() {}, tips() {}, hold() {}, line: async () => {} }),
    input: any('input', { keys: new Set(), pressed: new Set(), down() { return false; }, tap(...c) { return c.some((k) => this.pressed.has(k)); }, get action() { return false; }, actionHeld: false, forward: false, back: false, left: false, right: false, rise: false, dive: false }),
    photo: null, album: null, school: null, hunt: null, today: null, play: null, caught: any('caught', { on: false }), sleep: async () => {}, later() {}, remember() {}, grow() {},
    ...over });
}

// ---- two of them. `at`: the part each is in, Ann's first (she sits in seat 0), room: the part the room remembers. full: parts that are played with everything
// they do every frame, and whose word from the leader (packLife) goes over five times a second
const M = {}; for (const [k, p] of Object.entries({ Passage: 'flow/passage', Coop: 'net/coop', World: 'net/world', Chapter: 'chapters/base', Growing: 'chapters/growing', Gathering: 'chapters/gathering', Mate: 'chapters/mate', Journey: 'chapters/journey', Nesting: 'chapters/nesting', Surf: 'chapters/surf', Run: 'chapters/run', Hatching: 'chapters/hatching' })) M[k] = (await load(`/src/${p}.js`))[k];
export const real = M;
const PARTS = () => [M.Hatching, M.Run, M.Surf, M.Growing, M.Gathering, M.Mate, M.Journey, M.Nesting], PLAYED = new Set([4]), ENTERED = new Set([4, 5]);
export function two({ at: [annAt, beaAt], room = Math.max(annAt, beaAt), lag = 60, full = [] }) {
  const T = { clock: 5000, wire: [], sec: 0, life: 0 }, names = ['Ann', 'Bea'];
  T.sides = [annAt, beaAt].map((ch, slot) => {
    const G = game(), Q = Object.assign(player(), { remote: true, slot: 1 - slot, out: true, name: names[1 - slot] }); G.players.push(Q); G.turtleName = names[slot]; G.log = []; G.did = [];
    const tell = (k, d) => T.wire.push({ to: 1 - slot, at: T.clock + lag, k, d: JSON.parse(JSON.stringify(d || {})), from: slot });
    G.net = any('net', { slot, active: true, peers: new Map([[1 - slot, {}]]), shared: { ch: room }, now: () => T.clock, event: tell, setShared(p) { Object.assign(G.net.shared, p); tell('shared', p); } });
    G.world = any('world', { leads: slot === 0, follows: slot !== 0, peerCh: -1, inFinale: false, near: () => false, peerSky: () => null });
    G.skyClock = any('sky', { ms: Date.UTC(2026, 7, 30, 15), now: { sunEl: 30, moon: new THREE.Vector3(0, 1, 0) }, hold: true }); G.quality = any('q', { judge: () => null, poor: () => false, mode: 'fixed' });
    G.atmos = any('atmos', { grade: {}, noShafts: true }); G.cast = any('cast', { river: any('river', { gates: [], near: () => ({ s: 0, d: 99, t: new THREE.Vector3(0, 0, -1), c: new THREE.Vector3() }) }) });
    const C = (G.coop = Object.create(M.Coop.prototype)); Object.assign(C, { game: G, net: G.net, world: G.world, refreshPanel() {} }); Object.defineProperties(C, { here: { value: true }, on: { value: true }, partner: { get: () => (Q.out ? Q : null) } });
    const P = (G.passage = new M.Passage(G)); P.covers = any('covers', { shut: true, on: false, close: () => true }); P.skyStep = () => {}; P.runSky = function () { this.sky = null; return {}; }; P.leaveSky = () => {};
    G.goto = (i, o = {}) => { if (G.travelTo !== null) { G.travelTo = i; G.travelOpts = o; return; } return P.go(i, o); }; // (main.js, goto)
    // (the gathering is played, the dance is set up, of the others only the clock and the keys run)
    G.change = (i, o = {}) => {
      if (G.chapter) G.chapter.exit(!!o.soft); G.chapterIndex = i; G.log.push([i, +((T.clock - 5000) / 1000).toFixed(1)]);
      const c = (G.chapter = new (PARTS()[i])(G)); if (!ENTERED.has(i) && !full.includes(i)) c.enter = c.exit = () => {}; if (!PLAYED.has(i) && !full.includes(i)) c.update = M.Chapter.prototype.update; c.enter();
      C.following = !!o.follow; C.onGoto(i, true); if (o.then) o.then(); C.following = false;
    };
    return G;
  });
  T.sides.forEach((G, i) => { G.change([annAt, beaAt][i], { follow: true }); G.log.length = 0; G.passage.mateAt = [beaAt, annAt][i]; }); T.wire.length = 0;
  T.sides.forEach((G) => { G.net.shared.ch = room; });
  const hear = (m) => {
    const G = T.sides[m.to]; if (m.k === 'shared') { Object.assign(G.net.shared, m.d); if (m.d.ch !== undefined) G.coop.follow(m.d.ch); } else if (m.k === 'pass') G.passage.onEvent(m.d); else if (m.k === 'gate') G.passage.onGate(m.d); else if (m.k === 'stream') { if (m.d.c === G.chapterIndex && G.chapter.applyLife) G.chapter.applyLife(m.d.l, lag / 1000); }
    else if (m.k === 'life' && m.d.c === G.chapterIndex && G.chapter.hear) G.chapter.hear(m.d.k, m.d, m.from);
  };
  // so many seconds. each(T, seconds gone by): what somebody does meanwhile
  T.run = async (seconds, each) => {
    const dt = 1 / 30; for (let t = 0; t < seconds; t += dt) {
      T.clock += dt * 1000; if (each) each(T, t);
      for (const G of T.sides) { G.time += dt; if (!G.paused) G.chapter.update(dt); if (G.paused) G.passage.hurry(); G.passage.update(dt); G.input.pressed.clear(); }
      if (full.includes(T.ann.chapterIndex) && (T.life += dt) > 0.2) { T.life = 0; T.wire.push({ to: 1, at: T.clock + lag, k: 'stream', d: JSON.parse(JSON.stringify({ c: T.ann.chapterIndex, l: T.ann.chapter.packLife(true) })), from: 0 }); }
      for (let i = 0; i < T.wire.length; i++) if (T.wire[i].at <= T.clock) hear(T.wire.splice(i--, 1)[0]);
      if ((T.sec += dt) >= 1) { T.sec = 0; for (const G of T.sides) { try { G.coop.lineWord(); } catch (e) { /* (the words at the edge of the picture have no page here) */ } } }
      await null;
    }
    return T;
  };
  [T.ann, T.bea] = T.sides; return T;
}
