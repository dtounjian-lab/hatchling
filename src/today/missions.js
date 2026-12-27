// The six small missions a day can hold. Each one is a little world object or two, a state small enough to
// share with a partner's window (merge is always "whichever is further along"), one line of words and a place
// for the compass to point. Nothing here can be failed.
//
//   find       one thing lying in the freighter, by the date
//   tune       four notes, rung on the sparkling jellyfish of the trench in order
//   run        six rings of light along the reef (together: a ring counts when both have swum it)
//   ridley     a Kemp's ridley in a ghost net: bite through three strands
//   portrait   photograph the animal of the day
//   breakfast  eat so many of her own food
import * as THREE from 'three';
import { clamp, lerp, smoothstep, mulberry32, TAU } from '../core/util.js';
import { std } from '../core/shared.js';
import { groundHeight, WRECK_SITE, TRENCH, siteMask } from '../world/terrain.js';
import { SPECIES, FOODS, dietGuide } from '../species.js';
import { GhostNet } from '../creatures/hazards.js';
import { MISSIONS, FINDS, FIND_WHERE, SUBJECTS, NOTE_COLORS, dayRandom, shuffled } from './day.js';
import { relic } from './relics.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color(), WHITE = new THREE.Color(1, 1, 1);
const bits = (m) => { let n = 0; for (; m; m >>>= 1) n += m & 1; return n; };
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

// a soft ring of light for the reef run: one thin glowing hoop, lit from nowhere, fading into the haze
function hoopMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color('#f4e6bd') }, uA: { value: 1 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying float vD; varying vec2 vP; varying float vRim;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vD = distance(wp.xyz, cameraPosition);
        vP = position.xy;
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vRim = abs(dot(n, normalize(cameraPosition - wp.xyz)));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uA; uniform float uTime;
      varying float vD; varying vec2 vP; varying float vRim;
      void main(){
        // a soft tube of light: brightest along its middle, nothing at its edges, a slow shimmer running round it
        float run = 0.66 + 0.34 * sin(atan(vP.y, vP.x) * 5.0 - uTime * 1.3);
        float a = uA * run * (0.1 + 0.9 * pow(vRim, 2.6)) * (1.0 - smoothstep(50.0, 88.0, vD)) * smoothstep(1.2, 4.0, vD);
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
}

// ====================================================================== the base
export class Mission {
  constructor(today, i, id, date) {
    this.today = today; this.game = today.game; this.i = i; this.id = id; this.date = date;
    this.name = MISSIONS[id].name; this.praise = MISSIONS[id].praise;
    this.state = {};
    this.live = false; // its things are in the world
    this.r = dayRandom(date, 11 + MISSION_SALT[id]);
  }
  get done() { return !!this.state.x; }
  // whose marks are whose: the first seat (and a turtle alone) writes `a`, the second `b`
  get me() { const N = this.game.net; return N.active && N.slot === 1 ? 'b' : 'a'; }
  line() { return ''; }
  readout() { return this.done ? '' : '0 / 1'; }
  target() { return null; }
  hint() { return `${this.name}. The compass knows the way`; }
  begin() { this.live = true; }
  end() { this.live = false; }
  update() {}
  // (state came from the room or from yesterday's page: bring the world in line with it)
  sync() {}
  // work out whether it is finished (sets state.x); true if that is news
  check() { return false; }
  merge(o) { let ch = false; if (o && o.x && !this.state.x) { this.state.x = 1; ch = true; } return ch; }
  // called after any change made here
  changed() { this.check(); this.today.missionChanged(this); }
  motes(p, color, n = 1, spread = 0.5, size = 0.12, life = 1.2, up = 0.15) {
    const G = this.game.particles.glow;
    _c.set(color);
    for (let k = 0; k < n; k++) G.spawn(p.x + (Math.random() - 0.5) * spread, p.y + (Math.random() - 0.5) * spread, p.z + (Math.random() - 0.5) * spread, 0, up, 0, life, size, _c);
  }
}
const MISSION_SALT = { find: 1, tune: 2, run: 3, ridley: 4, portrait: 5, breakfast: 6 };

// ====================================================================== something from the freighter
const FIND_COLOR = '#ffd9ec';
class Find extends Mission {
  constructor(...a) {
    super(...a);
    this.thing = FINDS[Math.floor(this.r() * FINDS.length)];
    this.pick = this.r();
    this.trailT = 0; this.glintT = 0;
  }
  get wreck() { const W = this.game.wreck; return W && W.ready ? W : null; }
  place() {
    const W = this.wreck;
    if (this.spot) return this.spot;
    if (W) {
      const pool = W.treasure.filter((t) => t.room !== 'outside' && t.id !== 'captains_desk' && FIND_WHERE[t.id]);
      if (pool.length) { const t = pool[Math.floor(this.pick * pool.length)]; this.spot = { id: t.id, pos: t.pos.clone(), where: FIND_WHERE[t.id] }; return this.spot; }
    }
    // (no ship today: it lies on the sand where she should be)
    const p = new THREE.Vector3(WRECK_SITE.x - 30, 0, WRECK_SITE.z + 22); p.y = groundHeight(p.x, p.z) + 0.3;
    this.spot = { id: 'sand', pos: p, where: 'on the sand of the basin' };
    return this.spot;
  }
  line() { const s = this.place(); return this.done ? `She brought up ${this.thing.name}` : `Bring up ${this.thing.name}. It lies in the freighter, ${s.where}`; }
  readout() { return this.done ? '' : '0 / 1'; }
  hint() { return `${this.name}. Out past the weed, down the trench of jellyfish`; }
  target(P) {
    const s = this.place();
    const d = Math.hypot(P.pos.x - WRECK_SITE.x, P.pos.z - WRECK_SITE.z);
    if (d > 70) {
      // the way to the ship is down the trench: its mouth first, unless she is already past it
      const m = TRENCH.pts[0], past = P.pos.z < m[1] - 10 || siteMask(P.pos.x, P.pos.z) > 0.3;
      return past ? { pos: _v.set(WRECK_SITE.x, P.pos.y, WRECK_SITE.z), label: 'The freighter' } : { pos: _v.set(m[0], P.pos.y, m[1]), label: 'The trench' };
    }
    return { pos: s.pos, label: 'The find' };
  }
  begin() {
    super.begin();
    if (this.done) return;
    const s = this.place();
    const g = (this.mesh = relic(this.thing.id));
    g.scale.setScalar(1.5);
    g.position.copy(s.pos); g.position.y += 0.5;
    this.game.scene.add(g);
  }
  sync() { if (this.mesh && this.done) this.mesh.visible = false; }
  end() { super.end(); if (this.mesh) { this.game.scene.remove(this.mesh); this.mesh = null; } }
  update(dt) {
    const G = this.game, P = G.player, m = this.mesh;
    if (!m || this.done) return;
    const dSite = Math.hypot(P.pos.x - WRECK_SITE.x, P.pos.z - WRECK_SITE.z);
    m.visible = dSite < 130;
    if (!m.visible) return;
    const t = G.time, s = this.spot;
    m.rotation.y = t * 0.7;
    m.position.y = s.pos.y + 0.5 + Math.sin(t * 1.2) * 0.06;
    // a pale glint now and then, so it can be found by eye, and a slow column of motes over it
    this.glintT -= dt;
    if (this.glintT <= 0 && m.position.distanceToSquared(G.camera.position) < 60 * 60) {
      this.glintT = 0.22;
      this.motes(_v.copy(m.position).setY(m.position.y + 0.3 + Math.random() * 1.6), FIND_COLOR, 1, 0.5, 0.1 + Math.random() * 0.06, 1.5, 0.3);
    }
    // inside the ship (or close under her side) pale lights lead to it: nobody hunts for a marked thing for long
    const W = this.wreck;
    this.trailT -= dt;
    if (W && this.trailT <= 0 && dSite < 60 && P.mode === 'swim') {
      this.trailT = 0.7;
      const inside = W.inside(P.pos);
      if (inside || dSite < 44) {
        let path = null;
        try { const r = W.pathTo(P.pos, s.pos); path = r && r.path; } catch (e) { path = null; }
        this.today.trail(path && path.length > 1 ? path : [P.pos.clone(), s.pos.clone()], FIND_COLOR, inside ? 9 : 6);
      }
    }
    if (m.position.distanceTo(P.pos) < P.size * 0.6 + 1.15) {
      this.state.x = 1;
      m.visible = false;
      G.audio.pickup && G.audio.pickup();
      this.motes(m.position, FIND_COLOR, 16, 1.2, 0.14, 1.6, 0.5);
      G.ui.toast(`Found: ${this.thing.name}`, 'gold');
      this.changed();
    }
  }
}

// ====================================================================== a tune for the trench
class Tune extends Mission {
  constructor(...a) {
    super(...a);
    // four notes of the five, never the same one twice running
    const ph = [];
    while (ph.length < 4) { const n = Math.floor(this.r() * 5); if (ph[ph.length - 1] !== n) ph.push(n); }
    this.phrase = ph;
    this.state = { p: 0, q: 0 };
    this.marked = null; this.markT = 0; this.sayT = 0; this.graceT = 0;
    this.pickSeed = Math.floor(this.r() * 1e9);
  }
  get p() { return this.done ? 4 : clamp(this.state.p || 0, 0, 4); }
  line() { return this.done ? 'The trench knows the tune now' : 'Ring the sparkling jellyfish of the trench in the order of the dots'; }
  hint() { return `${this.name}. The sparkling jellyfish, in the order of the dots`; }
  readout() {
    return `<span class="tl-notes">${this.phrase.map((n, k) => `<i class="${k < this.p ? 'on' : ''}" style="--c:${NOTE_COLORS[n]}; --h:${n}"></i>`).join('')}</span>`;
  }
  // the singers: a few animals of the river for each note, the same ones all day (ids as jellies.nearest gives them)
  mark() {
    const J = this.game.jellies;
    if (this.marked || !J || !J.trench || !J.trench.length) return this.marked;
    const by = [[], [], [], [], []];
    for (const s of J.trench) for (let i = 0; i < s.n; i++) { const n = s.note[i]; if (n >= 0 && n < 5 && s.kind !== 'comb') by[n].push({ s, i, id: s.index * 1024 + i, w: s.scale[i] }); }
    const r = mulberry32(this.pickSeed);
    this.marked = new Map(); this.singers = [];
    by.forEach((l, n) => {
      // (the bigger animals of each voice: easier to see and to steer for)
      const top = l.sort((a, b) => b.w - a.w).slice(0, Math.max(5, Math.ceil(l.length * 0.6)));
      for (const e of shuffled(top, r).slice(0, 5)) { e.note = n; this.marked.set(e.id, e); this.singers.push(e); }
    });
    return this.marked;
  }
  target(P) {
    const m = TRENCH.pts[0];
    const inTrench = siteMask(P.pos.x, P.pos.z) > 0.4 && P.pos.z < m[1] + 6;
    if (!inTrench || !this.marked) return { pos: _v.set(m[0], -22, m[1]), label: 'The trench' };
    const want = this.phrase[this.p];
    let best = null, bd = 1e9;
    for (const e of this.singers) {
      if (e.note !== want || !e.s.fresh || e.s.fade[e.i] < 0.4) continue;
      const o = e.i * 3, d = (e.s.pos[o] - P.pos.x) ** 2 + (e.s.pos[o + 1] - P.pos.y) ** 2 + (e.s.pos[o + 2] - P.pos.z) ** 2;
      if (d < bd) { bd = d; best = e; }
    }
    if (!best) return { pos: _v.set(TRENCH.pts[2][0], -30, TRENCH.pts[2][1]), label: 'The river of light' };
    const o = best.i * 3;
    return { pos: _v.set(best.s.pos[o], best.s.pos[o + 1], best.s.pos[o + 2]), label: 'The next note' };
  }
  update(dt) {
    const G = this.game, P = G.player;
    this.graceT = Math.max(0, this.graceT - dt); this.sayT = Math.max(0, this.sayT - dt);
    // (is she down among them? the card writes the tune large while she is)
    this.near = !this.done && siteMask(P.pos.x, P.pos.z) > 0.4 && P.pos.z < TRENCH.pts[0][1] + 8 && P.pos.y < -14;
    if (this.done) return;
    if (!this.mark()) return;
    // the singers sparkle in the color of their note; the ones that come next, brighter
    this.markT -= dt;
    if (this.markT > 0) return;
    this.markT = 0.12;
    const want = this.phrase[this.p], cam = G.camera.position;
    for (const e of this.singers) {
      if (!e.s.fresh || !e.s.active || e.s.fade[e.i] < 0.4) continue;
      const o = e.i * 3;
      _v.set(e.s.pos[o], e.s.pos[o + 1], e.s.pos[o + 2]);
      const d2 = _v.distanceToSquared(cam);
      if (d2 > 70 * 70) continue;
      const next = e.note === want, sz = e.s.scale[e.i] * 0.42;
      // a halo in her note's color that stays on her, and sparks that rise off her
      _c.set(NOTE_COLORS[e.note]).multiplyScalar(next ? 0.5 : 0.24);
      G.particles.glow.spawn(_v.x, _v.y + sz * 0.3, _v.z, 0, 0, 0, 0.42, sz * (next ? 4.2 + 0.8 * Math.sin(G.time * 5) : 3.0), _c);
      if (Math.random() < (next ? 0.95 : 0.35)) this.motes(_w.copy(_v).setY(_v.y + sz * 0.5), NOTE_COLORS[e.note], next ? 2 : 1, sz * 1.9 + 0.5, next ? 0.24 : 0.15, next ? 1.4 : 1.0, 0.16);
      // the ones that come next send a thin thread of pale sparks up the water, to be seen from along the trench
      if (next) { _c.set(NOTE_COLORS[e.note]).lerp(WHITE, 0.45); G.particles.glow.spawn(_v.x + (Math.random() - 0.5) * 0.3, _v.y + sz + Math.random() * 5.5, _v.z + (Math.random() - 0.5) * 0.3, 0, 0.5, 0, 1.5, 0.12 + Math.random() * 0.08, _c); }
    }
    if (!this.told && siteMask(P.pos.x, P.pos.z) > 0.5 && (G.atmos.gloom || 0) > 0.2) { this.told = true; G.ui.toast('The sparkling ones sing. Ring them in the order of the dots', 'meh'); }
  }
  // a jellyfish rang under her own flipper (play/jelly-ride.js): does it carry the tune on?
  note(n, id) {
    if (this.done || !this.live || !this.mark()) return;
    const e = this.marked.get(id);
    if (!e) return;
    const G = this.game, want = this.phrase[this.p];
    if (n === want) {
      this.state.p = this.p + 1; this.state.q = (this.state.q || 0) + 1;
      this.graceT = 1.6;
      const o = e.i * 3;
      this.motes(_v.set(e.s.pos[o], e.s.pos[o + 1], e.s.pos[o + 2]), NOTE_COLORS[n], 14, 1.4, 0.18, 1.4, 0.4);
      if (this.state.p >= 4) {
        this.state.x = 1;
        // the whole tune, once more, by itself
        this.phrase.forEach((k, j) => G.later(0.5 + j * 0.3, () => G.audio.note && G.audio.note(k, 0.17)));
      }
      this.changed();
    } else if (this.p > 0 && n !== this.phrase[this.p - 1] && this.graceT <= 0) {
      // (a singer brushed in passing right after the right one, or the same voice again, changes nothing)
      this.state.p = n === this.phrase[0] ? 1 : 0; this.state.q = (this.state.q || 0) + 1;
      if (this.sayT <= 0) { this.sayT = 5; G.ui.toast('From the top', 'meh'); }
      this.changed();
    }
  }
  check() { if (!this.state.x && (this.state.p || 0) >= 4) { this.state.x = 1; return true; } return false; }
  merge(o) {
    let ch = super.merge(o);
    // (the later word wins; two said in the same breath, the one further along)
    const oq = o ? o.q | 0 : 0, q = this.state.q | 0, op = o ? clamp(o.p | 0, 0, 4) : 0;
    if (o && (oq > q || (oq === q && op > (this.state.p | 0)))) { this.state.q = oq; this.state.p = op; ch = true; }
    return ch;
  }
}

// ====================================================================== the reef run
const RUN_N = 6;
class Run extends Mission {
  constructor(...a) {
    super(...a);
    this.state = { a: 0, b: 0, dn: 0 };
    this.places = null; this.hoops = [];
    this.seed = Math.floor(this.r() * 1e9);
    this.passT = [[], []]; // when each of the two swam each ring (for the small joy of doing it together)
  }
  get count() { return bits(this.state.dn & 63); }
  get pair() { return this.today.pair; }
  line() {
    if (this.done) return 'All six rings swum';
    return this.pair ? 'Six rings of light along the reef. A ring counts when both of you have swum it' : 'Swim through the six rings of light along the reef, in any order';
  }
  hint() { return `${this.name}. Six rings of light along the reef`; }
  readout() { return `${this.count} / ${RUN_N}`; }
  // Six places from the day's seed: the arch on some days (the ring hangs in its hole), the rest over the
  // reef's formations, well apart, each a little above its rock.
  lay() {
    if (this.places) return this.places;
    const G = this.game, R = G.reef, r = mulberry32(this.seed), out = [];
    const top = (x, z) => { let y = groundHeight(x, z); if (R && R.ready) { y = Math.max(R.surface(x, z), y); const k = R.rockY(x, z); if (k > -1e8) y = Math.max(y, k); } return y; };
    const forms = R && R.forms ? R.forms.filter((f) => f.zone === 'reef' && Math.abs(f.x) < 112 && f.z < -104 && f.z > -400) : [];
    const arch = R && R.places && R.places.arch;
    // (the ring hangs in the arch's hole, clear of the sand that has drifted into it)
    const sand = (x, z) => (R && R.ready ? Math.max(R.surface(x, z), groundHeight(x, z)) : groundHeight(x, z));
    if (arch && r() < 0.6) out.push({ x: arch.x, y: Math.max(arch.y - 0.3, sand(arch.x, arch.z) + 1.55), z: arch.z, R: 1.28, yaw: 0, arch: true });
    for (const f of shuffled(forms, r)) {
      if (out.length >= RUN_N) break;
      if (f.name === 'arch' || out.some((p) => Math.hypot(p.x - f.x, p.z - f.z) < 52)) continue;
      // (a few steps off the middle of the formation, so the ring stands over its busiest rock, never in it)
      const a = r() * TAU, x = f.x + Math.cos(a) * Math.min(4, f.r * 0.2), z = f.z + Math.sin(a) * Math.min(4, f.r * 0.2);
      let y = -1e9;
      for (let k = 0; k < 9; k++) y = Math.max(y, top(x + ((k % 3) - 1) * 2.6, z + (Math.floor(k / 3) - 1) * 2.6));
      out.push({ x, y: Math.min(-3.2, y + 3.4 + r() * 1.2), z, R: 2.7, yaw: (r() - 0.5) * 1.2 });
    }
    // (a sea with no reef in it: a line of rings straight out from the first ledge)
    for (let k = 0; out.length < RUN_N; k++) { const x = (k % 2 ? 1 : -1) * (20 + 12 * k), z = -130 - 44 * k; out.push({ x, y: Math.min(-3.2, groundHeight(x, z) + 4), z, R: 2.7, yaw: 0 }); }
    // in the order a swimmer would take them from the beach
    out.sort((p, q) => q.z - p.z);
    this.places = out;
    return out;
  }
  begin() {
    super.begin();
    const G = this.game, places = this.lay();
    this.mat = this.mat || hoopMaterial();
    places.forEach((p, k) => {
      const g = new THREE.TorusGeometry(p.R, 0.2, 10, 64);
      const m = new THREE.Mesh(g, this.mat.clone());
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = p.yaw;
      m.frustumCulled = true; m.renderOrder = 8;
      G.scene.add(m);
      this.hoops[k] = { m, k: 1, t: Math.random() * 9 };
    });
    this.sync();
  }
  end() { super.end(); for (const h of this.hoops) { this.game.scene.remove(h.m); h.m.geometry.dispose(); h.m.material.dispose(); } this.hoops = []; }
  check() {
    const s = this.state, mine = s[this.me] | 0;
    // together a ring wants both; alone (or once she is alone) her own swim is enough
    const dn = (s.dn | 0) | (this.pair ? (s.a & s.b) : mine);
    let news = false;
    if (dn !== (s.dn | 0)) { s.dn = dn; news = true; }
    if (!s.x && bits(dn & 63) >= RUN_N) { s.x = 1; news = true; }
    return news;
  }
  merge(o) {
    let ch = super.merge(o);
    if (!o) return ch;
    for (const k of ['a', 'b', 'dn']) { const v = (this.state[k] | 0) | (o[k] | 0); if (v !== (this.state[k] | 0)) { this.state[k] = v; ch = true; } }
    return ch;
  }
  target(P) {
    const s = this.state, mine = s[this.me] | 0, places = this.lay();
    let best = null, bd = 1e9, wait = null, wd = 1e9;
    places.forEach((p, k) => {
      if (s.dn & (1 << k)) return;
      const d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z);
      if (mine & (1 << k)) { if (d < wd) { wd = d; wait = p; } } else if (d < bd) { bd = d; best = p; }
    });
    if (best) return { pos: _v.set(best.x, best.y, best.z), label: 'The next ring' };
    if (wait) return { pos: _v.set(wait.x, wait.y, wait.z), label: 'A ring waits for her' };
    return null;
  }
  update(dt) {
    const G = this.game, P = G.player, s = this.state, me = this.me, her = me === 'a' ? 'b' : 'a', places = this.lay();
    const who = G.coop.partner, t = G.time;
    for (let k = 0; k < places.length; k++) {
      const p = places[k], h = this.hoops[k], bit = 1 << k;
      if (!h) continue;
      const counted = !!(s.dn & bit), mine = !!(s[me] & bit), hers = !!(s[her] & bit);
      // the ring: warm and waiting, sea green once one of two has swum it, a quiet ghost once it counts
      const u = h.m.material.uniforms;
      u.uTime.value = t + h.t;
      const want = counted ? 0.16 : mine || hers ? 0.62 + 0.25 * Math.sin(t * 3 + k) : 0.85;
      u.uA.value += (want - u.uA.value) * Math.min(1, dt * 3);
      u.uColor.value.lerp(_c.set(counted ? '#8fe3cf' : mine || hers ? '#b9f3e3' : '#f4e6bd'), Math.min(1, dt * 3));
      h.m.position.y = p.y + Math.sin(t * 0.6 + h.t) * 0.12;
      h.m.scale.setScalar(1 + (counted ? 0 : 0.03 * Math.sin(t * 1.7 + h.t)));
      const d2 = _v.set(p.x, h.m.position.y, p.z).distanceToSquared(G.camera.position);
      // (not drawn beyond where the haze, and its own shader, have already taken it)
      h.m.visible = d2 < 92 * 92;
      if (counted) continue;
      if (d2 < 60 * 60 && Math.random() < dt * 5) { const a = Math.random() * TAU; this.motes(_w.set(p.x + Math.cos(a) * p.R * Math.cos(p.yaw), p.y + Math.sin(a) * p.R, p.z - Math.cos(a) * p.R * Math.sin(p.yaw)), mine || hers ? '#b9f3e3' : '#f4e6bd', 1, 0.2, 0.1, 1.6, 0.12); }
      // her partner, as this window sees her: the ring remembers when she swam it (her own window says so too)
      if (who && who.visible && !hers && this.pair && _v.distanceTo(who.pos) < p.R + 0.9) this.passT[1][k] = t;
      if (mine) continue;
      if (P.mode === 'swim' && _v.distanceTo(P.pos) < p.R + 0.7) {
        s[me] = (s[me] | 0) | bit;
        this.passT[0][k] = t;
        G.audio.note && G.audio.note(k % 5, 0.13);
        this.motes(_v, '#fff4d0', 18, p.R * 1.5, 0.15, 1.5, 0.3);
        const was = this.count;
        this.check();
        this.shown = this.count;
        if (this.count > was) {
          const both = this.pair && Math.abs((this.passT[1][k] ?? -99) - t) < 5;
          if (!this.done) G.ui.toast(both ? `Together  ·  ${this.count} of ${RUN_N}` : `${this.count} of ${RUN_N}`, 'good');
          if (both && who) G.coop.heart(P);
        } else if (this.pair && who && !this.waitSaid) { this.waitSaid = true; G.ui.toast(`This ring waits for ${who.name}`, 'meh'); }
        this.today.missionChanged(this);
      }
    }
    // (her partner went home, or came out to join her: what counts is worked out again)
    if (this.pairWas !== this.pair) { this.pairWas = this.pair; if (this.check()) this.today.missionChanged(this); }
  }
  // (a ring her partner has just made count: this window says so too)
  sync() {
    this.check();
    const c = this.count;
    if (this.live && !this.done && c > (this.shown ?? c)) this.game.ui.toast(`${c} of ${RUN_N}`, 'good');
    this.shown = c;
  }
}

// ====================================================================== free the ridley
const STRANDS = 3, BITE = 2.1;
const EDGE = [[-34, -428], [58, -424], [-112, -430], [104, -420], [12, -432]];
class Ridley extends Mission {
  constructor(...a) {
    super(...a);
    this.state = { s: 0, f: 0 };
    this.at = EDGE[Math.floor(this.r() * EDGE.length)];
    this.turn = this.r() * TAU;
    this.prog = [0, 0, 0]; this.t = 0; this.biteT = 0;
  }
  get freed() { return bits(this.state.s & 7); }
  line() { return this.done ? 'The ridley swims free' : "A young ridley is caught in a ghost net at the reef's edge. Hold E beside each of its three strands"; }
  hint() { return `${this.name}. She waits in a ghost net where the reef gives way to the weed`; }
  readout() { return `${this.freed} / ${STRANDS}`; }
  where() {
    if (this.pos) return this.pos;
    const [x, z] = this.at, g = groundHeight(x, z);
    this.pos = new THREE.Vector3(x, Math.min(-4, g + 3.4), z);
    this.ground = g;
    return this.pos;
  }
  target() { return this.done ? null : { pos: this.where(), label: 'The ridley' }; }
  begin() {
    super.begin();
    const G = this.game, p = this.where();
    if (this.done) return;
    const kemps = SPECIES.find((s) => s.id === 'kemps');
    const a = (this.turtle = G.crowd.spawn(kemps, 0.4, p));
    if (a) { a.size = 1.15; a.mode = 'swim'; a.state = 'tangled'; a.data = { today: 'ridley' }; a.yaw = this.turn; }
    const N = (this.net = new GhostNet(G.scene));
    this.held = null; N.mesh.visible = true; N.mesh.position.copy(p); N.mesh.scale.setScalar(1.15); N.wrap = 1; N.mat.uniforms.uWrap.value = 1; // (round her already)
    // three strands run from the tangle down to where they have snagged on the bottom
    const mat = (this.ropeMat = std({ color: 0x4f5a44, roughness: 0.95, metalness: 0 }, { key: 'todayRope', caustics: 0.5, fragDiffuse: 'diffuseColor.rgb *= 0.7 + 0.5 * step(0.5, fract(vObj.y * 9.0 + vObj.x * 9.0 + vObj.z * 9.0));' }));
    this.strands = [];
    for (let k = 0; k < STRANDS; k++) {
      const ang = this.turn + (k / STRANDS) * TAU + 0.5, len = 4.4 + (k % 2) * 0.8;
      const ex = p.x + Math.cos(ang) * len, ez = p.z + Math.sin(ang) * len, ey = groundHeight(ex, ez) + 0.05;
      const a0 = new THREE.Vector3(p.x + Math.cos(ang) * 0.95, p.y - 0.3, p.z + Math.sin(ang) * 0.95), a1 = new THREE.Vector3(ex, ey, ez);
      const mid = a0.clone().lerp(a1, 0.5); mid.y -= 0.5;
      const curve = new THREE.QuadraticBezierCurve3(a0, mid, a1);
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.05, 5, false), mat);
      m.receiveShadow = true;
      G.scene.add(m);
      // a stone holds the end down
      const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), std({ color: 0x8a8474, roughness: 0.95 }, { key: 'todayStone', caustics: 0.9 }));
      stone.position.set(ex, ey + 0.05, ez); stone.scale.set(1.2, 0.6, 0.9); stone.rotation.y = ang;
      G.scene.add(stone);
      this.strands.push({ m, stone, bite: curve.getPoint(0.42), gone: 0 });
    }
    this.sync();
  }
  sync() {
    if (!this.strands) return;
    this.strands.forEach((s, k) => { if (this.state.s & (1 << k)) { s.m.visible = false; if (!s.gone) s.gone = 0.001; } });
    // (freed by her partner a moment ago: the joy is this window's too)
    if (this.done && !this.freeT) this.release(this.live && !!this.state.f && Math.abs(this.today.now() - this.state.f) < 5000);
  }
  end() {
    super.end();
    const G = this.game;
    for (const s of this.strands || []) { G.scene.remove(s.m); G.scene.remove(s.stone); s.m.geometry.dispose(); }
    this.strands = null;
    if (this.net) { G.scene.remove(this.net.mesh); this.net.mat.dispose(); this.net = null; }
    if (this.turtle && this.turtle.active && this.turtle.data.today === 'ridley') this.turtle.active = false;
    this.turtle = null;
    G.ui.hold(null);
    if (this.prompted) { G.ui.prompt(''); this.prompted = false; }
  }
  check() { if (!this.state.x && this.freed >= STRANDS) { this.state.x = 1; if (!this.state.f) this.state.f = Math.round(this.today.now()); return true; } return false; }
  merge(o) {
    let ch = super.merge(o);
    if (!o) return ch;
    const v = (this.state.s | 0) | (o.s | 0);
    if (v !== (this.state.s | 0)) { this.state.s = v; ch = true; }
    if (o.f && (!this.state.f || o.f < this.state.f)) { this.state.f = o.f; ch = true; }
    return ch;
  }
  // the net lets go: she loops for joy, then the followers take her into their line for a while
  release(fresh) {
    const G = this.game;
    this.freeT = 0.001;
    if (fresh) {
      G.audio.chime && G.audio.chirp();
      G.particles.bubbles.burst(this.where(), 30, 2.2, 1.4, 0.09);
    }
    if (this.turtle && this.turtle.active) G.followers.adopt(this.turtle, this.state.f || this.today.now(), fresh);
    this.turtle = null;
    if (this.prompted) { G.ui.prompt(''); this.prompted = false; }
    G.ui.hold(null);
  }
  update(dt) {
    const G = this.game, P = G.player, I = G.input, p = this.where(), N = this.net;
    this.t += dt;
    // (ropes, stones and net are only drawn within sight of them)
    const seen = G.camera.position.distanceToSquared(p) < 150 * 150;
    if (seen !== this.seen) { this.seen = seen; for (const s of this.strands || []) { s.m.visible = seen && !s.gone; s.stone.visible = seen; } }
    if (N && !seen && !this.freeT) N.mesh.visible = false; else if (N && !this.freeT) N.mesh.visible = true;
    if (N) {
      N.mat.uniforms.uTime.value = G.time;
      N.mat.uniforms.uLit.value = clamp((0.4 + 0.7 * G.day) * Math.exp(Math.min(0, p.y) * 0.015), 0.2, 0.95);
      if (this.freeT) {
        // the torn net drifts up and away
        this.freeT += dt;
        N.mesh.position.y += dt * 0.45; N.mesh.position.x += dt * 0.3;
        N.mat.uniforms.uA.value = Math.max(0, 1 - this.freeT / 7);
        N.pose(dt, { size: 1.5, tear: 1 });
        if (this.freeT > 7) N.mesh.visible = false;
      }
    }
    if (this.done || !this.strands) return;
    // she struggles in the net, a little less with every strand that goes
    const a = this.turtle;
    if (a && a.active) {
      const k = 1 - this.freed / STRANDS * 0.5;
      a.pos.set(p.x + Math.sin(this.t * 1.7) * 0.12 * k, p.y + Math.sin(this.t * 2.3) * 0.1 * k, p.z + Math.cos(this.t * 1.3) * 0.12 * k);
      a.yaw = this.turn + Math.sin(this.t * 1.1) * 0.5 * k; a.pitch = Math.sin(this.t * 2.9) * 0.3 * k; a.roll = Math.sin(this.t * 3.7) * 0.45 * k;
      a.phase += dt * (1.2 + k); a.amp = 0.6 + 0.4 * k; a.glide = 0; a.mode = 'swim';
      if (N) { const o = (this.held ||= { position: a.pos, quaternion: new THREE.Quaternion(), scale: { z: a.size } }); o.quaternion.setFromEuler(_e.set(-a.pitch, a.yaw, a.roll, 'YXZ')); if (Math.sin(this.t * 2.3) > 0.985) N.tug(); N.pose(dt, { on: o, tear: this.freed / STRANDS * 0.6 }); }
    }
    // the nearest strand still holding, if she is beside it
    let best = -1, bd = 1e9;
    const reach = 2.3 + P.size * 0.55;
    this.strands.forEach((s, k) => {
      if (this.state.s & (1 << k)) return;
      const d = s.bite.distanceTo(P.pos);
      if (d < bd) { bd = d; best = k; }
      if (Math.random() < dt * 3 && s.bite.distanceToSquared(G.camera.position) < 45 * 45) this.motes(s.bite, '#f4e6bd', 1, 0.5, 0.1, 1.2, 0.1);
    });
    const near = best >= 0 && bd < reach && P.mode === 'swim';
    if (!near) {
      if (this.prompted) { G.ui.prompt(''); G.ui.hold(null); this.prompted = false; }
      for (let k = 0; k < STRANDS; k++) this.prog[k] = Math.max(0, this.prog[k] - dt * 0.25);
      return;
    }
    G.ui.prompt('Hold E to bite through the strand'); this.prompted = true;
    const held = I.down('KeyE');
    this.prog[best] = clamp(this.prog[best] + (held ? dt / BITE : -dt * 0.25), 0, 1);
    G.ui.hold(this.prog[best] > 0.01 ? this.prog[best] : null);
    if (held) {
      this.biteT -= dt;
      if (this.biteT <= 0) { this.biteT = 0.34; G.audio.dig && G.audio.dig(); G.rig.shake(0.05); G.particles.bubbles.burst(this.strands[best].bite, 4, 1.2, 0.8, 0.06); }
    }
    if (this.prog[best] >= 1) {
      this.state.s = (this.state.s | 0) | (1 << best);
      this.prog[best] = 0;
      const s = this.strands[best];
      s.m.visible = false; s.gone = 0.001;
      G.particles.bubbles.burst(s.bite, 16, 2, 1.1, 0.08);
      this.motes(s.bite, '#f4e6bd', 10, 1.2, 0.13, 1.2, 0.3);
      G.ui.hold(null);
      const was = this.done;
      this.check();
      if (!this.done) G.ui.toast(this.freed === 1 ? 'One strand gone' : 'Two gone. One holds her yet', 'good');
      else if (!was) this.release(true);
      this.today.missionChanged(this);
    }
  }
}

// ====================================================================== a portrait
class Portrait extends Mission {
  constructor(...a) {
    super(...a);
    this.order = shuffled(SUBJECTS, this.r);
    this.subject = this.order[0];
    this.seekT = 0; this.near = new THREE.Vector3(); this.has = false;
  }
  line() { const s = this.subject; return this.done ? `A portrait of ${s.name}, kept` : `Photograph ${s.name}, large in the picture. ${s.where}`; }
  hint() { return `${this.name}. ${this.subject.where}`; }
  readout() { return this.done ? '' : '0 / 1'; }
  // every one of today's animal within reach of a point: cb(x, y, z)
  each(o, reach, cb) {
    const G = this.game, id = this.subject.id;
    const near = (x, y, z, r) => (x - o.x) ** 2 + (y - o.y) ** 2 + (z - o.z) ** 2 < r * r;
    if (id === 'manatee') {
      const M = G.dolphins && G.dolphins.manatees;
      if (M && M.list) for (const m of M.list) if (near(m.pos.x, m.pos.y, m.pos.z, reach)) cb(m.pos.x, m.pos.y, m.pos.z);
    } else if (id === 'cannonball') {
      if (G.food) for (const it of G.food.items) if (it.type === 'jelly' && it.alive && near(it.pos.x, it.pos.y, it.pos.z, reach)) cb(it.pos.x, it.pos.y, it.pos.z, it.size * 4.1);
    } else if (id === 'moon') {
      const J = G.jellies;
      if (J && J.swarms) for (const s of J.swarms) {
        if (s.kind !== id || !J.trench.includes(s)) continue;
        if (!s.fresh || !near(s.center.x, s.center.y, s.center.z, s.radius + reach)) continue;
        const p = s.pos;
        for (let i = 0; i < s.n; i++) { if (s.fade[i] < 0.4) continue; const k = i * 3; if (near(p[k], p[k + 1], p[k + 2], reach)) cb(p[k], p[k + 1], p[k + 2], s.scale[i]); }
      }
    } else {
      const F = G.fish;
      if (F && F.schools) for (const s of F.schools) {
        if (s.kind !== id || !s.f || !s.anchor) continue;
        if (!near(s.anchor.x, s.anchor.y, s.anchor.z, reach + (s.ext || 0) + 4)) continue;
        if (s.asleep) { cb(s.anchor.x, s.anchor.y, s.anchor.z, 1, true); continue; }
        const f = s.f, stride = Math.max(1, Math.round(f.length / s.n));
        for (let k = 0; k + 2 < f.length; k += stride) if (near(f[k], f[k + 1], f[k + 2], reach)) cb(f[k], f[k + 1], f[k + 2]);
      }
    }
  }
  // where the nearest one is, wherever it is (for the compass): the homes of its kind, not only those awake
  seek(P) {
    const G = this.game, id = this.subject.id;
    let bd = 1e18, has = false;
    const take = (x, y, z) => { const d = (x - P.pos.x) ** 2 + (z - P.pos.z) ** 2; if (d < bd) { bd = d; this.near.set(x, y, z); has = true; } };
    if (id === 'manatee') { const M = G.dolphins && G.dolphins.manatees; if (M && M.list) for (const m of M.list) take(m.pos.x, m.pos.y, m.pos.z); }
    else if (id === 'cannonball') { if (G.food) for (const it of G.food.items) if (it.type === 'jelly' && it.alive && it.zone === 'reef') take(it.pos.x, it.pos.y, it.pos.z); } else if (id === 'moon') {
      const J = G.jellies;
      if (J && J.swarms) for (const s of J.swarms) { if (s.kind !== id || !(J.trench || []).includes(s)) continue; take(s.center.x, s.center.y, s.center.z); }
      if (has && bd < 60 * 60) this.each(P.pos, 60, take);
    } else {
      const F = G.fish;
      if (F && F.schools) for (const s of F.schools) if (s.kind === id && s.anchor) take(s.anchor.x, s.anchor.y, s.anchor.z);
    }
    this.has = has;
    return has;
  }
  begin() {
    super.begin();
    // (an animal this sea does not hold today, on this machine: the next on the day's list)
    for (const s of this.order) { this.subject = s; if (this.seek(this.game.player)) break; }
    if (!this.has) this.subject = this.order[0];
  }
  target(P) { return this.done || !this.has ? null : { pos: this.near, label: this.subject.name.replace(/^an? /, '').replace(/^./, (c) => c.toUpperCase()) }; }
  update(dt) {
    if (this.done) return;
    this.seekT -= dt;
    if (this.seekT <= 0) { this.seekT = 0.6; this.seek(this.game.player); }
  }
  // Is one of them in the picture, and large enough in it? (the frame as the lens has it now)
  framed(cam) {
    const s = this.subject, tan = Math.tan((cam.fov * Math.PI) / 360);
    let ok = false, seen = false;
    this.each(cam.position, 70, (x, y, z, scale = 1, asleep = false) => {
      if (ok || asleep) return;
      _v.set(x, y, z).project(cam);
      if (_v.z > 1 || _v.z < -1 || Math.abs(_v.x) > 0.86 || Math.abs(_v.y) > 0.84) return;
      seen = true;
      const d = _w.set(x, y, z).distanceTo(cam.position);
      // how much of the picture's height she takes up
      if ((s.r * scale) / (d * tan) >= s.fill) ok = true;
    });
    return ok ? 2 : seen ? 1 : 0;
  }
  // (photo.js, when a picture is kept)
  photo(cam) {
    if (this.done || !this.live) return false;
    if (this.framed(cam) < 2) return false;
    this.state.x = 1;
    this.changed();
    return true;
  }
}

// ====================================================================== breakfast
class Breakfast extends Mission {
  constructor(...a) {
    super(...a);
    this.need = 5 + Math.floor(this.r() * 3);
    this.state = { a: 0, b: 0 };
    this.seekT = 0; this.near = new THREE.Vector3(); this.has = false;
  }
  get eaten() { return Math.min(this.need, (this.state.a | 0) + (this.state.b | 0)); }
  diet() { const G = this.game; return dietGuide(G.species, 1).full; }
  line() {
    if (this.done) return 'Breakfast is eaten';
    const names = this.diet().map((t) => FOODS[t].name.toLowerCase());
    return `Eat ${WORDS[this.need] || this.need} helpings of her own food: ${list(names)}`;
  }
  hint() { return `${this.name}. Her own food sparkles, and it is never far`; }
  readout() { return `${this.eaten} / ${this.need}`; }
  check() { if (!this.state.x && (this.state.a | 0) + (this.state.b | 0) >= this.need) { this.state.x = 1; return true; } return false; }
  merge(o) {
    let ch = super.merge(o);
    if (!o) return ch;
    for (const k of ['a', 'b']) if ((o[k] | 0) > (this.state[k] | 0)) { this.state[k] = o[k] | 0; ch = true; }
    return ch;
  }
  target() { return this.done || !this.has ? null : { pos: this.near, label: 'Breakfast', meal: this.it }; }
  update(dt) {
    if (this.done) return;
    // (one helping at a time, until it is eaten, far behind, or she plainly does not care for it)
    const G = this.game, P = G.player, way = G.parts.way, D = this.diet(); let it = this.it;
    if (it && way.state('day') === 'left' && way.at) { this.not = it; way.drop('day'); it = null; }
    if (it && (!it.alive || !D.includes(it.type) || it.pos.distanceTo(P.pos) > 110)) it = null;
    this.seekT -= dt;
    if (!it && G.food && (this.seekT <= 0 || this.it)) { this.seekT = 0.5; it = G.food.bestMeal(P, D, 90, 1e9, -1e9, this.not); }
    this.it = it; this.has = !!it;
    if (it) this.near.copy(it.pos);
  }
  // (main.js handleEat: something of her own diet went down)
  eat(match) {
    if (this.done || !this.live || match < 0.75) return;
    this.state[this.me] = (this.state[this.me] | 0) + 1;
    this.changed();
  }
}

const KINDS = { find: Find, tune: Tune, run: Run, ridley: Ridley, portrait: Portrait, breakfast: Breakfast };
export function makeMission(today, i, id, date) { return new (KINDS[id] || Mission)(today, i, id, date); }
export { lerp, smoothstep };
