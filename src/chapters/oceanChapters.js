// III Breaking the Surf, IV Growing Up, V The Gathering, VI Finding a Mate, VII The Journey Home.
import * as THREE from 'three';
import { Chapter, spawnSibling, updateRunner } from './base.js';
import { groundHeight, WORLD, ZONES, zoneIndexAt, siteMask, WRECK_SITE, TRENCH } from '../world/terrain.js';
import { brinkZ } from '../world/deepGround.js';
import { surfaceHeight, surfEnvelope, surfPhase } from '../world/water.js';
import { beachInSight } from '../world/sight.js';
import { TurtleModel } from '../player/turtleModel.js';
import { GhostNet } from '../creatures/hazards.js';
import { SPECIES, dietGuide } from '../species.js';
import { rand, clamp, lerp, smoothstep, damp, dampAngle, wrapAngle, TAU } from '../core/util.js';
import { TUNE } from '../tuning.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();

// ---- her brothers and sisters, going before her on the first swim. Each has a place of her own a few lengths ahead and to one
// side, so there is always somebody to swim after; when she falls back or rests they turn small circles until she comes, and
// where the reef begins they are off into it. Told by a sibling's own number and by where the turtles are, both of which the
// two windows of a room share: both see the same ones go the same way (net/world.js eases out what is left).
const WAKE = new THREE.Color(0.22, 1.2, 1.6);
//             ahead, to the side, higher or lower
const PLACE = [[4.4, -1.5, 0.12], [5.6, 1.3, 0.26], [7.0, -0.5, 0.42], [7.8, 2.7, 0.05], [9.2, -2.9, 0.2], [10.6, 0.9, 0.34]];
const placeSeed = (k) => (k + 0.5) / 7.13; // (the seed that stands for a place)
function swimAhead(a, dt, G, L) {
  const sd = a.data.seed ?? 0, k = Math.floor(sd * 7.13) % PLACE.length, e = (sd * 3.77) % 1, Q = PLACE[k], t = G.time;
  a.t += dt; a.mode = 'swim';
  const off = smoothstep(-70, -84, L.z), far = Q[0] * (1 - 0.28 * L.rest) + L.sp * 0.75 + off * (22 + 3 * k);
  // (nearer to the reef they draw together over the channel of sand that leads into it)
  const mid = lerp(L.x, 1 + 1.4 * Math.sin(L.z * 0.09), 0.2 + 0.6 * smoothstep(-20, -70, L.z)), own = 0.35 + 0.95 * L.rest, w = 0.55 + 0.07 * k;
  const x = mid + Q[1] * (1 + 0.25 * Math.sin(t * 0.23 + k)) + (e - 0.5) * 0.9 + own * Math.sin(t * w + k * 2.1), z = L.z - far + own * Math.cos(t * w + k * 2.1);
  const dx = x - a.pos.x, dz = z - a.pos.z, d = Math.hypot(dx, dz);
  const was = a.yaw; a.yaw = dampAngle(a.yaw, Math.atan2(dx, dz), 1.2 + Math.min(2.2, d), dt);
  const rate = dt > 0 ? wrapAngle(a.yaw - was) / dt : 0, want = clamp(0.45 + d * 1.15, 0.45, Math.max(3.6, L.sp + 1.7) + off * 2.5) * (0.4 + 0.6 * Math.max(0, Math.cos(wrapAngle(Math.atan2(dx, dz) - a.yaw))));
  const sp = (a.data.v = damp(a.data.v ?? 1.6, want, 2.6, dt));
  a.pos.x += Math.sin(a.yaw) * sp * dt; a.pos.z += Math.cos(a.yaw) * sp * dt;
  a.vel.set(Math.sin(a.yaw) * sp, 0, Math.cos(a.yaw) * sp);
  const sy = surfaceHeight(a.pos.x, a.pos.z, t), g = groundHeight(a.pos.x, a.pos.z), y0 = a.pos.y;
  const y = Math.min(sy - a.size * 0.5, Math.max(g + a.size * 1.1, Math.min(L.y + Q[2] + 0.14 * Math.sin(t * 0.7 + k * 1.7), sy - 0.3)));
  a.pos.y = damp(a.pos.y, y, 1.6, dt);
  a.pitch = damp(a.pitch, clamp((a.pos.y - y0) / Math.max(dt, 0.004) / Math.max(sp, 0.8), -0.45, 0.45), 4, dt);
  a.roll = damp(a.roll, clamp(-rate * 0.32, -0.5, 0.5), 4, dt); a.turn = clamp(rate * 0.4, -1, 1);
  a.phase += dt * (0.75 + 0.3 * sp); a.amp = 0.8 + 0.2 * Math.min(1, sp / 2.5); a.glide = 0;
  // (in the dark the water lights up where a flipper stirs it: a few sparks behind each, to follow by)
  if (G.day < 0.3 && sp > 0.7 && Math.random() < dt * 9) G.particles.glow.spawn(a.pos.x + rand(-0.12, 0.12), a.pos.y - 0.03, a.pos.z + rand(-0.12, 0.12), rand(-0.12, 0.12), rand(-0.1, 0.1), rand(-0.12, 0.12), rand(1.4, 2.6), rand(0.035, 0.07), WAKE);
  // (gone for good only where they are decided: the other window is told. It used to judge by itself, in the first moment, from where the
  // slower of the two still was up on the beach, and she had none of them to follow)
  if (!a.puppet && (a.pos.z < -118 || a.pos.distanceToSquared(L.p) > 60 * 60)) a.active = false;
}

// ============================================================== III Breaking the Surf
export class Surf extends Chapter {
  static meta = { num: 'Chapter III', title: 'Breaking the Surf', sub: 'First light breaks over the dunes behind you. The sea pushes back. Push harder', mood: 'night' };

  enter() {
    const G = this.game, P = G.player;
    G.begins.sky('surf'); // (on from the sky she left the beach by)
    G.atmos.firstSwim = true;
    P.mode = 'swim';
    P.control = true;
    P.visible = true;
    P.growth = 0;
    if (P.pos.z > 12 || P.pos.z < -10) P.placeAt(new THREE.Vector3(0, 0, -0.5), Math.PI, 'swim');
    P.pos.y = surfaceHeight(P.pos.x, P.pos.z, G.time) - P.size * 0.3;
    P.vel.set(0, 0, -1.5);
    P.aimPitch = -0.05;
    P.bounds = { minX: -60, maxX: 60, minZ: -120, maxZ: 3 };
    P.canBreach = true;
    P.breath = 1;
    P.health = P.maxHealth;
    G.hud({ meters: true, growth: false, diet: false });
    G.ui.setObjective('Swim out past the breaking waves');
    G.ui.tips('<b>Mouse</b> steer<br><b>W</b> or <b>↑</b> swim<br><b>C</b> dive under waves<br><b>Space</b> rise<br><b>Shift</b> dash');
    G.showCard({ ...Surf.meta, sub: G.begins.swimLine() });
    this.lastPh = surfPhase(P.pos.x, P.pos.z, G.time);
    this.ripWarned = false;
    this.revealing = false;
    // a few siblings swim with you
    for (const a of G.crowd.agents) a.active = false;
    this.lead = { x: P.pos.x, y: P.pos.y, z: P.pos.z, sp: 0, rest: 0, p: P.pos };
    for (let i = 0; i < 6; i++) {
      const a = spawnSibling(G.crowd, G.species, new THREE.Vector3(P.pos.x + PLACE[i][1] * 1.2, -0.3, P.pos.z - PLACE[i][0] * 0.75));
      if (a) { a.state = 'swim'; a.t = rand(0, 3); a.data.seed = placeSeed(i); a.yaw = Math.PI + PLACE[i][1] * 0.12; }
    }
  }

  // who they go before: the turtle that is furthest out, and how fast she is on her way
  follow(dt) {
    const L = this.lead; let w = null;
    for (const q of this.game.players) if (q.visible && q.pos.z < 6 && q.pos.z > -125 && (!w || q.pos.z < w.pos.z)) w = q;
    if (!w) w = this.game.player;
    const v = L.p === w.pos && dt > 0 ? clamp((L.z - w.pos.z) / dt, 0, 6) : L.sp;
    L.sp = damp(L.sp, v, 1.5, dt); L.rest = damp(L.rest, L.sp < 0.7 ? 1 : 0, 0.8, dt);
    L.p = w.pos; L.x = w.pos.x; L.y = w.pos.y; L.z = w.pos.z;
    return L;
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player;
    beachInSight(G);
    const L = this.follow(dt);
    for (const a of G.crowd.agents) if (a.active) { if (a.state === 'swim') swimAhead(a, dt, G, L); else updateRunner(a, dt, G.time, G.obstacles); }
    if (this.revealing) return this.reveal(dt);
    const z = P.pos.z;
    const t = G.time;
    const env = surfEnvelope(z);
    const sy = surfaceHeight(P.pos.x, z, t);
    const below = Math.max(0, sy - P.pos.y);
    if (env > 0.02) {
      const u = surfPhase(P.pos.x, z, t);
      const k = Math.exp(-below / (0.55 + P.size));
      const crest = Math.exp(-u * 9) * 12;
      const back = 2.6 * smoothstep(0.2, 0.45, u) * (1 - smoothstep(0.8, 0.98, u));
      P.ext.z += (crest - back) * env * k;
      P.ext.y -= crest * env * k * 0.15;
      // a crest just passed over us
      if (u < this.lastPh - 0.5 && env > 0.25) {
        G.audio.wave(clamp(env * (0.4 + k), 0.2, 1));
        G.rig.shake(0.12 * env * k);
        if (k > 0.4) {
          P.roll += 0.8 * k;
          G.particles.bubbles.burst(P.pos, 20, 1.5, 1.2, 0.06);
          G.ui.toast(k > 0.7 ? 'Tumbled by a wave. Dive under the next one' : 'The wave rolls over you', 'meh');
        } else G.ui.toast('Under the wave. Nice', 'good');
      }
      this.lastPh = u;
    }
    // riptide
    if (z < WORLD.ripStart && z > WORLD.ripEnd) {
      const band = smoothstep(WORLD.ripStart, WORLD.ripStart - 6, z) * smoothstep(WORLD.ripEnd, WORLD.ripEnd + 6, z);
      const k2 = Math.exp(-below / 2.4) * band;
      // (it used to push sideways with several times this, and back toward the beach as well)
      const R = TUNE.rip;
      if (k2 > 0.15) this.ripT = (this.ripT || 0) + dt;
      const pull = k2 * (0.25 + 0.75 * Math.exp(-Math.max(0, (this.ripT || 0) - R.tired * 0.4) / R.tired));
      P.ext.x += R.side * pull * (0.8 + 0.2 * Math.sin(t * 1.3));
      P.ext.z -= R.out * pull;
      if (!this.ripWarned && k2 > 0.3) {
        this.ripWarned = true;
        G.ui.setObjective('A riptide. Just keep swimming out to sea');
        G.ui.toast('Riptide! It sweeps you sideways', 'meh');
      }
      if (Math.random() < 0.6) {
        const p = P.pos.clone().add(new THREE.Vector3(rand(-6, -2), rand(-0.5, 0.6), rand(-3, 3)));
        G.particles.glow.spawn(p.x, Math.min(p.y, -0.1), p.z, rand(6, 9), 0, rand(-0.5, 0.5), 0.9, rand(0.04, 0.08), new THREE.Color(0.55, 0.75, 0.8));
      }
    }
    if (z < -84 && !this.revealing) this.startReveal();
  }

  next() { return this.revealing ? null : { key: 'out', at: { x: this.game.player.pos.x, z: -92 }, label: 'Open water', step: 3, after: 16, say: '<b>W</b> swim, <b>Shift</b> dash<br><b>C</b> dive under the waves<br>The compass points out to sea' }; }

  startReveal() {
    const G = this.game, P = G.player;
    this.revealing = true;
    this.rt = 0;
    P.control = false;
    P.auto = { forward: true, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false };
    P.aimPitch = -0.12;
    G.ui.setObjective('');
    G.ui.tips('');
    G.audio.swell();
    G.rig.override = { pos: P.pos.clone(), look: P.pos.clone(), fov: 66, follow: 1.0, lambda: 1.2 };
  }

  reveal(dt) {
    const G = this.game, P = G.player;
    this.rt += dt;
    const k = smoothstep(0, 7, this.rt);
    G.audio.intensity = 0.4 + k * 0.5;
    P.aimYaw = Math.PI; P.aimPitch = -0.1;
    const o = G.rig.override;
    const orbit = -0.9 + k * 1.3;
    o.pos.set(P.pos.x + Math.sin(orbit) * (4 + k * 7), P.pos.y + 1 + k * 3, P.pos.z + Math.cos(orbit) * (4 + k * 7));
    o.look.set(P.pos.x, P.pos.y - 2 - k * 3, P.pos.z - 14 - k * 12);
    if (this.rt > 4 && !this.done) {
      this.done = true;
      G.goto(3);
    }
  }

  exit() {
    const G = this.game;
    G.rig.override = null;
    G.player.control = true;
    for (const a of G.crowd.agents) a.active = false;
    beachInSight(G, true);
    G.atmos.firstSwim = false;
  }
}

// ============================================================== IV Growing Up
const STAGES = ['Hatchling', 'Juvenile', 'Subadult', 'Adult'];
export function stageName(g) { return g >= 0.999 ? 'Adult' : STAGES[Math.min(3, Math.floor(g * 4))]; }

const ZONE_SUBS = [
  '',
  'Limestone ledges, soft corals and sponges off Nokomis',
  'Floating golden gardens where young turtles spend their lost years',
  'Blue water, jellyfish blooms and the long horizon',
  'Where the shelf drops into the dark. Only bioluminescence lights the way',
];
// (she can finish growing in the open Gulf. The escarpment is there for whoever wants the dark: it used to be compulsory,
// four minutes of empty blue water)
const CAPS = [0.3, 0.3, 0.55, 1.0, 1.0];
const MULTS = [1, 1, 1.15, 1.45, 1.45];
const ZONE_START = [-80, -80, -420, -720, -1050];

const DROP_WAIT = 24; // [deep] seconds the drop goes on calling while she comes no nearer

export class Growing extends Chapter {
  static meta = { num: 'Chapter IV', title: 'Growing Up', sub: 'Eat. Grow. Go deeper', mood: 'reef' };

  enter() {
    const G = this.game, P = G.player;
    G.setLight('growing');
    G.setSky('day');
    P.mode = P.mode === 'air' ? 'air' : 'swim';
    P.control = true;
    P.bounds = { minX: -215, maxX: 215, minZ: -415, maxZ: -40 };
    G.food.layPlastic(G.skySeed ?? G.worldSeed);
    G.sys.food = true; G.sys.shells = 'sea'; G.sys.sharks = true; G.sys.currents = true;
    G.hud({ meters: true, growth: true, diet: true });
    G.ui.tips('Follow the compass to food<br>It sparkles when you are close<br>Avoid plastic<br><b>Space</b> up for air');
    setTimeout(() => G.ui.tips(''), 18000);
    G.showCard(Growing.meta);
    this.lastStage = -1;
    this.warnT = 0;
    this.deepGate = P.species.id === 'leatherback' ? 0.68 : 0.75;
    this.visited = new Set();
    this.ghost = { state: 'none', t: 0, taps: 0 };
    this.goal = 'eat'; this.waters = 1; this.dropT = 0; this.dropD = 1e9; this.dropOff = this.under = false; // [deep]
    if (!G.ghostNet) G.ghostNet = new GhostNet(G.scene);
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player;
    const g = P.growth;
    // size-gated zones
    let minZ = -415, msg = 'Grow to Juvenile to reach the Sargassum Line';
    if (g >= 0.25) { minZ = -715; msg = 'Grow to Subadult to cross into the open Gulf'; }
    if (g >= 0.5) { minZ = -1045; msg = 'Grow larger to survive the Florida Escarpment'; }
    if (g >= this.deepGate) { minZ = -1370; msg = ''; }
    P.bounds.minZ = minZ;
    P.depthLimit = g >= this.deepGate ? -1e9 : -88;
    this.warnT -= dt;
    const nearGate = msg && (P.pos.z < minZ + 12 || (P.pos.y < -80 && g < this.deepGate));
    if (nearGate) {
      if (this.warnT <= 0) { G.ui.toast(msg, 'meh'); this.warnT = 6; }
      if (Math.random() < 0.8) {
        const p = new THREE.Vector3(P.pos.x + rand(-10, 10), Math.min(-0.5, P.pos.y + rand(-4, 4)), (P.pos.y < -80 && g < this.deepGate) ? P.pos.z + rand(-6, 6) : minZ + rand(-2, 2));
        G.particles.glow.spawn(p.x, p.y, p.z, rand(-3, 3), 0, rand(2, 4), 1.2, rand(0.08, 0.16), new THREE.Color(0.6, 0.85, 1.0));
      }
    }
    const st = Math.min(3, Math.floor(g * 4));
    if (st !== this.lastStage) {
      if (this.lastStage >= 0 && st > this.lastStage) {
        G.ui.toast(`${G.turtleName || 'She'} has grown: ${STAGES[st]}`, 'gold');
        G.audio.chime();
        const opened = ['', 'The Sargassum Line is open to you', 'The open Gulf is open to you', ''][st];
        if (opened) setTimeout(() => G.ui.toast(opened, 'gold'), 1400);
      }
      this.lastStage = st;
    }
    // zone title banners the first time she reaches each zone
    const zi = zoneIndexAt(P.pos.z, P.pos.y);
    const zk = Math.max(1, zi);
    if (!this.visited.has(zk)) {
      this.visited.add(zk);
      if (this.t > 8) G.ui.banner(ZONES[zk].name, ZONE_SUBS[zk]);
    }
    // One goal at a time, held until it is met: find food (the compass leads to the nearest), or the next waters, or, once,
    // the trench. The line changes only when the goal does.
    // (which waters count as hers is settled once she is well inside them, and she is not sent back and forth over the line)
    const inside = P.pos.z < ZONE_START[zk] - 22 ? zk : Math.max(1, zk - 1);
    const Z = (this.waters = Math.max(this.waters || 1, Math.min(3, inside)));
    const cap = CAPS[Z], H = G.hunt, D0 = G.deep;
    // (a compass knows no depth: right over a thing it read nought, and there was nothing to see. There it says how far down)
    const point = (x, z, label, y = null, by = null) => { // (by: the way there leads past this place)
      this.to = { x, z };
      const flat = Math.hypot(x - P.pos.x, z - P.pos.z), dy = y === null ? 0 : y - P.pos.y, steep = Math.abs(dy) > 3 + P.size && Math.abs(dy) > flat * 1.3;
      G.ui.compass(-wrapAngle((by ? Math.atan2(by.x - P.pos.x, by.z - P.pos.z) : Math.atan2(x - P.pos.x, z - P.pos.z)) - P.yaw), steep ? `${label}  ·  ${Math.round(Math.abs(dy) * 0.9)} m ${dy < 0 ? 'below' : 'above'} her` : `${label}  ·  ${Math.round(flat * 0.9)} m`);
    };
    // The arch full of fish stands on her way out, and she used to pass beside it. Three meals lie on a line through its opening, and
    // while she is on the shore side of it and not far off, the compass leads that way. She may as well go round it, or eat elsewhere
    const A = G.reef && G.reef.places && G.reef.places.window, toArch = A ? Math.hypot(A.x - P.pos.x, A.z - P.pos.z) : 1e9, before = A && P.pos.z > A.z + 5 && P.pos.z < A.z + 110 && Math.abs(P.pos.x - A.x) < 60;
    if (before && !this.archLaid && toArch > 46) { this.archLaid = true; G.food.layWay([[A.x + 0.4, A.floor + 1.9, A.z + 11.5, G.reef.surface(A.x + 0.4, A.z + 11.5)], [A.x - 0.3, A.floor + 1.7, A.z - 0.5, G.reef.surface(A.x - 0.3, A.z - 0.5)], [A.x + 0.8, A.floor + 2.1, A.z - 14, G.reef.surface(A.x + 0.8, A.z - 14)]], dietGuide(G.species, g).full, P.pos); }
    // (whoever has seen the deep is not sent back a long way for the last three meals: she comes up out of it grown)
    if (this.sawDeep && !(D0 && D0.isDown) && g >= this.deepGate && g < 1) P.growth = Math.min(1, g + dt * 0.035);
    const trenchOn = H && H.wreck && H.wreck.ready && H.state === 'idle' && g >= 0.28 && g < 0.999 && zi === 2;
    if (!this.trenchSeen && (G.atmos.gloom || 0) > 0.35) { this.trenchSeen = true; G.ui.banner('The Jellyfish Trench', 'A river of light runs down into the dark'); }
    let goal = this.goal || 'eat'; this.to = null;
    // [deep] Once she is large enough for it the drop calls her, once, with the compass, as the trench did. (She was fully grown
    // long before she had swum far enough to be asked there: nobody saw the animals down there.) She need not go: if she
    // comes no nearer for a while it lets her be, and her life goes on
    const D = G.deep, dn = D && D.place.ready && D.seed !== null ? D.notes : null, dropX = dn && dn.x !== null ? dn.x : clamp(P.pos.x, -110, 110), dropZ = brinkZ(dropX) - 17, dropAt = Math.hypot(dropX - P.pos.x, dropZ - P.pos.z);
    if (goal === 'drop') {
      if (dropAt < this.dropD - 5) { this.dropD = dropAt; this.dropT = 0; } else if (!D.isDown && !P.entangled) this.dropT += dt;
      if (!dn || dn.been || this.dropT > DROP_WAIT) { this.dropOff = true; goal = 'eat'; }
    }
    if (this.sawDeep && !(D0 && D0.isDown) && g >= this.deepGate && g < 0.999) goal = 'rise';
    else if (goal === 'rise') goal = 'eat';
    if (goal === 'drop' || goal === 'rise');
    else if (dn && !dn.been && !this.dropOff && g >= this.deepGate && P.pos.z < -735 && goal !== 'trench' && goal !== 'river') { goal = 'drop'; this.dropT = 0; this.dropD = dropAt; G.audio.swell(); }
    else if (g >= 0.999) goal = 'grown';
    else if (goal === 'trench' && this.passedBy(dt, TRENCH.pts[1])) goal = 'eat'; // (she need not go there either)
    else if (goal === 'trench') { if (!trenchOn && zi !== 2) goal = 'eat'; else if (this.trenchSeen) { goal = 'river'; this.riverT = 0; } }
    else if (goal === 'river') { this.riverT += dt; if (!trenchOn || (this.riverT > 20 && (G.atmos.gloom || 0) < 0.05) || this.riverT > 150) goal = 'eat'; }
    else if (trenchOn && !this.trenchSeen && !this.trenchOff && P.pos.z < -450) goal = 'trench';
    else if (g >= cap - 0.001) goal = 'on';
    else if (goal !== 'eat' && g < cap - 0.02) goal = 'eat';
    this.goal = goal;
    let obj;
    const below = !!(D && D.isDown);
    if (below !== this.under) { this.under = below; G.hud({ diet: !below, growth: !below }); G.ui.tips(below ? 'Nothing down here will hurt her<br>Swim up whenever you like' : ''); if (below) G.later(9, () => { if (this.under) G.ui.tips(''); }); }
    if (below) { // (down there nothing is asked of her. After a good look around the way up is shown)
      if (D.enough) { this.sawDeep = true; obj = 'Swim up to the light when she has seen enough'; G.ui.compass(0, `The way up  ·  ${Math.max(1, Math.round((-90 - P.pos.y) * 0.9))} m above her`); } else { obj = ''; G.ui.compass(null); }
    }
    else if (goal === 'drop') { // (over the edge and well down: on the brink itself the compass read nought, and nobody said dive)
      obj = dropAt < 30 ? 'The sea floor ends here. Dive with C, if you dare' : P.pos.z < -1015 ? 'Follow the lights down, if you dare' : 'Something is glowing far below. Follow the compass, if you dare'; point(dropX, dropZ, 'The drop', -138);
    }
    else if (goal === 'rise') { obj = 'Up into the light'; G.ui.compass(null); }
    else if (goal === 'grown') { const off = G.coop.mate3; obj = !this.doneFlag && off && G.deep && G.deep.mateDown ? `Fully grown. Waiting for ${off.name || 'her'} to come up from the deep` : 'Fully grown'; G.ui.compass(null); }
    else if (goal === 'trench') { obj = 'Something glows beyond the weed. Follow the compass'; point(TRENCH.pts[1][0], TRENCH.pts[1][1], 'The glow', groundHeight(TRENCH.pts[1][0], TRENCH.pts[1][1]) + 3); /* (inside, where it does glow: the mouth of the trench is a sand slope like any other) */ }
    else if (goal === 'river') { obj = 'Follow the river of jellyfish'; point(WRECK_SITE.x, WRECK_SITE.z, 'The wreck', groundHeight(WRECK_SITE.x, WRECK_SITE.z) + 6); }
    else if (goal === 'on') {
      const next = Math.min(3, Z + 1);
      obj = `She has outgrown these waters. Swim on to ${ZONES[next].name}`;
      point(P.pos.x, ZONE_START[next] - 25, ZONES[next].name, null, before ? A : null);
    } else {
      const stageT = (Math.floor(g * 4) + 1) / 4, to = Math.min(stageT, cap), perMeal = 0.027 * 1.6 * MULTS[Z] * (G.coop.mate3 ? TUNE.pair.meal : 1);
      const meals = Math.max(1, Math.ceil((to - g) / perMeal));
      // (and what they lead to: the number began again at every stage, and looked as if eating had cost her meals)
      const to_ = to < stageT ? '' : stageT >= 1 ? ' to fully grown' : ` to ${STAGES[Math.round(stageT * 4)]}`;
      // (a crab is worth two shrimps: near the end a number would be wrong as often as right)
      obj = meals > 2 ? `Eat and grow  ·  ${meals} ${to_ ? '' : 'more '}meals${to_}` : `Eat and grow  ·  nearly ${to_ ? to_.slice(4) : 'there'}`;
      this.foodT = (this.foodT || 0) - dt;
      if (this.foodT <= 0 || (this.meal && !this.meal.alive)) {
        this.foodT = 1.5; const full = dietGuide(G.species, g).full, near = (r) => G.food.nearestOfTypes(P.pos, full, r, ZONE_START[Z] + 6, P.bounds.minZ + 4), m = near(90) || near(300);
        // (the next one of those through the arch, unless there is something right beside her)
        let w = null; if (A && Math.abs(P.pos.x - A.x) < 60 && toArch < 75) for (const it of G.food.items) if (it.way && it.alive && full.includes(it.type) && it.pos.z < P.pos.z + 3 && (!w || it.way < w.way)) w = it;
        if (w && !(m && !m.way && m.pos.distanceTo(P.pos) < 9)) this.meal = w;
        else if (!this.meal || !this.meal.alive || !m || m.pos.distanceTo(P.pos) < this.meal.pos.distanceTo(P.pos) - 2.5) this.meal = m;
      }
      if (this.meal) point(this.meal.pos.x, this.meal.pos.z, 'Food', this.meal.pos.y);
      // (nothing to eat near her: she has strayed out of the waters that feed her. Back to the middle of them)
      else { const z = [0, -215, -560, -860][Z]; point(clamp(P.pos.x, -90, 90), Math.abs(P.pos.z - z) > 30 ? z : z - 90, ZONES[Z].name); }
    }
    G.ui.setObjective(obj);
    this.updateGhostNet(dt, zi);
    // (nor while the other one is on her way down: she would be fetched back from the brink. But not for ever)
    const off = G.coop.mate3; if (g >= 0.999 && off && off.pos.z < -930) this.brinkT = (this.brinkT || 0) + dt;
    if (g >= 0.999 && !this.doneFlag && !(G.deep && G.deep.holds) && !(off && off.pos.z < -930 && this.brinkT < 45)) { // [deep] (not while she is down there)
      this.doneFlag = true;
      G.ui.compass(null);
      G.ui.toast('Fully grown', 'gold');
      G.later(1.8, () => G.goto(4));
    }
  }

  // A ghost net drifts in; she must break free before her air runs out.
  // she was shown something she need not see. If she comes no nearer to it for a while, it lets her be
  passedBy(dt, [x, z]) {
    const P = this.game.player, d = Math.hypot(x - P.pos.x, z - P.pos.z);
    if (this.byD === undefined || d < this.byD - 6) { this.byD = d; this.byT = 0; } else this.byT += dt;
    return (this.trenchOff = this.byT > 50);
  }

  next() {
    const G = this.game, P = G.player, g = this.goal;
    if (this.doneFlag || P.entangled || this.under || g === 'grown' || g === 'rise') return null; // (down there the deep has words of its own)
    const say = { eat: 'Swim to what the compass shows<br>She eats what she touches', on: 'Keep the needle pointing up<br>and swim on with <b>W</b>', drop: 'Go and see, or swim on and eat<br>Nothing down there will hurt her' }[g] || 'Keep the needle pointing up<br>Or leave it be and swim on';
    return { key: g, at: this.to, prog: P.growth, grain: 0.004, after: 45, say };
  }

  updateGhostNet(dt, zi) {
    const G = this.game, P = G.player, gh = this.ghost, N = G.ghostNet;
    gh.t += dt;
    N.mat.uniforms.uTime.value = G.time;
    N.mat.uniforms.uLit.value = Math.max(0.1, Math.min(0.55, (0.35 + 0.65 * G.day) * Math.exp(-Math.max(0, -P.pos.y) * 0.02) * (1 - 0.85 * (G.atmos.gloom || 0)) * 0.8));
    if (gh.state === 'none') {
      // (never in the trench or around the wreck: that stretch belongs to the jellyfish and the ship. Nor over the drop [deep])
      // (nor on the way there: she would be let off it before she was out of the net)
      if (zi >= 2 && zi < 4 && this.goal !== 'drop' && P.growth >= 0.3 && this.t > 25 && P.mode === 'swim' && P.pos.y < -3 && siteMask(P.pos.x, P.pos.z) < 0.05 && Math.hypot(P.pos.x - WRECK_SITE.x, P.pos.z - WRECK_SITE.z) > 80) {
        const f = P.forward(new THREE.Vector3()); f.y = 0; f.normalize();
        const side = new THREE.Vector3(f.z, 0, -f.x);
        gh.pos = P.pos.clone().addScaledVector(f, 14).addScaledVector(side, 6);
        gh.pos.y = Math.min(-2, P.pos.y + 1);
        gh.size = P.size * 2.4;
        gh.state = 'drift'; gh.t = 0;
        N.mesh.visible = true;
        N.mat.uniforms.uA.value = 1;
        G.ui.banner('A ghost net', 'Abandoned fishing gear drifts toward you. Get away, or break free');
        G.audio.swell();
      }
      return;
    }
    if (gh.state === 'drift') {
      const to = P.pos.clone().sub(gh.pos);
      const d = to.length();
      gh.pos.addScaledVector(to.normalize(), Math.min(d, 4.2 * dt));
      if (d < P.size * 0.7 + gh.size * 0.55 && P.alive) {
        gh.state = 'caught'; gh.taps = 0; gh.t = 0;
        P.entangled = { ghost: true };
        G.stats.nets++;
        G.audio.hurt();
        G.ui.toast('Tangled in a ghost net! Break free before your air runs out', 'bad');
      } else if (gh.t > 28 || d > 90) {
        gh.state = 'leaving'; gh.t = 0;
        G.ui.toast('You slipped past the ghost net', 'good');
      }
    } else if (gh.state === 'caught') {
      gh.pos.lerp(P.pos, 1 - Math.exp(-6 * dt));
      gh.size += (P.size * 1.15 - gh.size) * Math.min(1, dt * 3);
      P.breath = Math.max(0, P.breath - dt * 0.07);
      G.ui.prompt('Tap Space to break free');
      const freedG = G.coop.takeRescue();
      if (G.input.action || freedG) {
        gh.taps += freedG ? 10 : 1;
        G.rig.shake(0.12);
        G.particles.bubbles.burst(P.pos, 6, 1.5, 0.8, 0.08);
        G.audio.dig();
        if (gh.taps >= 10) {
          P.entangled = null;
          P.invuln = 2.5;
          P.vel.copy(P.forward(new THREE.Vector3()).multiplyScalar(P.maxSpeed));
          gh.state = 'leaving'; gh.t = 0;
          G.ui.prompt('');
          G.ui.toast('Free. Ghost nets drift for years, catching everything they touch', 'good');
        }
      }
    } else if (gh.state === 'leaving') {
      gh.pos.y += dt * 0.6;
      gh.pos.z += dt * 1.5;
      N.mat.uniforms.uA.value = Math.max(0, 1 - gh.t / 8);
      if (gh.t > 8) { gh.state = 'done'; N.mesh.visible = false; }
    }
    if (gh.state !== 'done') {
      N.mesh.position.copy(gh.pos);
      N.mesh.scale.setScalar(gh.size);
      N.mesh.rotation.set(G.time * 0.2, G.time * 0.13, 0);
    }
  }

  onDeath() {
    const G = this.game, P = G.player;
    if (P.entangled) { P.entangled = null; G.ui.prompt(''); }
    if (this.ghost.state === 'caught') { this.ghost.state = 'leaving'; this.ghost.t = 0; }
    const zi = zoneIndexAt(P.pos.z, P.pos.y);
    const spots = [[0, -5, -95], [0, -5, -110], [0, -10, -440], [0, -18, -740], [0, -40, -1070]];
    const sp = spots[zi];
    G.respawnAt(new THREE.Vector3(sp[0], Math.max(sp[1], groundHeight(sp[0], sp[2]) + 3), sp[2]), Math.PI);
  }

  exit() {
    const G = this.game;
    G.player.depthLimit = -1e9;
    G.ui.compass(null);
    if (G.ghostNet) G.ghostNet.mesh.visible = false;
    G.player.entangled = null;
  }
}

// ============================================================== V The Gathering
export class Gathering extends Chapter {
  static meta = { num: 'Chapter V', title: 'The Gathering', sub: 'You are not alone out here', mood: 'gathering' };

  enter() {
    const G = this.game, P = G.player;
    // a June afternoon, years later
    G.setLight('gathering');
    G.setSky('dusk');
    P.control = true;
    P.growth = 1;
    P.depthLimit = -1e9;
    P.bounds = { minX: -215, maxX: 215, minZ: -1370, maxZ: -60 };
    G.sys.food = true; G.sys.sharks = false;
    G.crowd.clear();
    // (years later, in clear sunlit water over the open Gulf, wherever it was that she finished growing: left where she was,
    // the gathering and all that follows played out in the black of the deep)
    P.placeAt(new THREE.Vector3(0, -13, -840), Math.PI, 'swim');
    P.breath = 1; P.health = P.maxHealth;
    G.rig.override = null; G.rig.snap(P);
    const fwd = P.forward(new THREE.Vector3()); fwd.y = 0; fwd.normalize();
    const center = P.pos.clone().addScaledVector(fwd, 70);
    center.x = clamp(center.x, -150, 150);
    center.z = clamp(center.z, -1300, -120);
    center.y = clamp(P.pos.y, -20, -8);
    const gh = groundHeight(center.x, center.z);
    if (center.y < gh + 8) center.y = Math.min(-6, gh + 8);
    this.center = center;
    this.boids = [];
    const N = 60;
    for (let i = 0; i < N; i++) {
      const sp = SPECIES[i % SPECIES.length];
      const p = center.clone().add(new THREE.Vector3(rand(-14, 14), rand(-5, 5), rand(-14, 14)));
      const a = G.crowd.spawn(sp, 1, p);
      if (!a) break;
      a.size = 2.0 * sp.stats.size * rand(0.85, 1.02);
      a.mode = 'swim';
      a.vel.set(rand(-1, 1), 0, rand(-1, 1)).normalize().multiplyScalar(3);
      a.phase = rand(0, 1);
      a.data = { slot: new THREE.Vector3(((i % 7) - 3) * 4.2, (Math.floor(i / 7) % 3 - 1) * 3.2, -7 - Math.floor(i / 21) * 6.5), prevYaw: 0 };
      this.boids.push(a);
    }
    this.harmony = 0;
    G.hud({ meters: true, growth: false, diet: false });
    G.ui.harmony(0);
    G.ui.setObjective('A gathering of turtles. Swim to them');
    G.ui.tips('Swim into the school<br>Lead them in long, gentle turns<br>They will follow you');
    G.showCard(Gathering.meta);
    G.audio.intensity = 0.55;
    this.joined = false;
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player;
    const pf = P.forward(new THREE.Vector3());
    // (they follow where she was heading a moment ago: measured against her nose of this instant, every turn and dive she was asked for counted against her)
    const lead = (this.lead ||= pf.clone()); lead.lerp(pf, 1 - Math.exp(-1.6 * dt)); _u.copy(lead).normalize();
    const pSpeed = P.vel.length();
    let aligned = 0, near = 0;
    const cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
    for (const a of this.boids) {
      if (!a.active) continue;
      const acc = _v.set(0, 0, 0);
      let sep = new THREE.Vector3(), ali = new THREE.Vector3(), coh = new THREE.Vector3(), n = 0;
      for (const b of this.boids) {
        if (b === a || !b.active) continue;
        const dx = a.pos.x - b.pos.x, dy = a.pos.y - b.pos.y, dz = a.pos.z - b.pos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 100) {
          n++;
          ali.add(b.vel); coh.add(b.pos);
          if (d2 < 12) { const d = Math.sqrt(d2) + 1e-3; sep.x += dx / d / d; sep.y += dy / d / d; sep.z += dz / d / d; }
        }
      }
      if (n) {
        ali.divideScalar(n).sub(a.vel).multiplyScalar(0.6);
        coh.divideScalar(n).sub(a.pos).multiplyScalar(0.25);
        acc.add(ali).add(coh);
      }
      acc.addScaledVector(sep, 9);
      const toP = _w.copy(P.pos).sub(a.pos);
      const dP = toP.length();
      if (dP < 45) {
        // formation slot around the leader, rotated with her heading
        const s = a.data.slot;
        const tx = P.pos.x + s.x * cy + s.z * sy;
        const tz = P.pos.z - s.x * sy + s.z * cy;
        const ty = P.pos.y + s.y + pf.y * s.z;
        const slot = new THREE.Vector3(tx - a.pos.x, ty - a.pos.y, tz - a.pos.z);
        acc.addScaledVector(slot, 0.9);
        acc.addScaledVector(P.vel.clone().sub(a.vel), 1.3); // mirror her turns and dives
        if (dP < 3.2) acc.addScaledVector(toP, -3 / Math.max(dP, 0.5));
        near++;
        if (a.vel.lengthSq() > 1 && a.vel.clone().normalize().dot(_u) > 0.68) aligned++;
      } else {
        acc.addScaledVector(toP.normalize(), 2.5);
      }
      a.vel.addScaledVector(acc, dt);
      const maxS = Math.max(3, P.maxSpeed * 1.2);
      const sp = a.vel.length();
      if (sp > maxS) a.vel.multiplyScalar(maxS / sp);
      if (sp < 1.8) a.vel.multiplyScalar(1.8 / Math.max(sp, 0.01));
      a.pos.addScaledVector(a.vel, dt);
      const gh = groundHeight(a.pos.x, a.pos.z) + a.size * 0.6;
      if (a.pos.y < gh) { a.pos.y = gh; a.vel.y = Math.abs(a.vel.y); }
      if (a.pos.y > -a.size * 0.4) { a.pos.y = -a.size * 0.4; a.vel.y = -Math.abs(a.vel.y) * 0.5; }
      const v = a.vel;
      const yaw = Math.atan2(v.x, v.z);
      const turn = wrapAngle(yaw - a.yaw) / Math.max(dt, 1e-4);
      a.yaw = dampAngle(a.yaw, yaw, 5, dt);
      a.pitch = damp(a.pitch, Math.asin(clamp(v.y / Math.max(v.length(), 1e-3), -0.9, 0.9)), 4, dt);
      a.roll = damp(a.roll, clamp(-turn * 0.3, -0.8, 0.8), 3, dt);
      const accel = acc.dot(v) > 0;
      a.amp = damp(a.amp, accel ? 1 : 0.4, 2, dt);
      a.glide = damp(a.glide, accel ? 0 : 0.6, 2, dt);
      a.phase += dt * (0.35 + v.length() * 0.08);
      a.turn = clamp(turn * 0.2, -1, 1);
    }
    const N = this.boids.length;
    if (near > N * 0.3 && !this.joined) {
      this.joined = true;
      G.ui.setObjective('Lead them in long, gentle turns');
      G.audio.swell();
    }
    const frac = aligned / N;
    this.dbg = { aligned, near, pSpeed, frac };
    // (after a while they fall in with her more readily, and what is won stays won: nobody has to lead them for ever)
    const kind = smoothstep(60, 130, this.t); this.frac = frac;
    if (frac > 0.45 - 0.2 * kind && pSpeed > P.maxSpeed * (0.3 - 0.12 * kind)) this.harmony = Math.min(1, this.harmony + dt / 20);
    else this.harmony = Math.max(0, this.harmony - (dt / 70) * (1 - kind));
    G.ui.harmony(this.harmony);
    G.audio.intensity = 0.5 + this.harmony * 0.5;
    if (this.harmony >= 1 && !this.doneFlag) {
      this.doneFlag = true;
      G.ui.toast('In perfect harmony', 'gold');
      G.audio.chime();
      G.later(1.5, () => G.goto(5));
    }
  }

  next() {
    if (this.doneFlag) return null; const P = this.game.player; let n = 0; const c = (this._mid ||= new THREE.Vector3()).set(0, 0, 0);
    for (const a of this.boids) if (a.active) { c.add(a.pos); n++; } if (n) c.divideScalar(n);
    const far = c.distanceTo(P.pos) > 40;
    return far ? { key: 'to', at: c, label: 'The gathering', prog: this.harmony, after: 18, say: 'Swim to the school with <b>W</b><br>They will follow her' }
      : { key: 'lead', prog: this.harmony, grain: 0.04, after: 18, say: 'Keep swimming with <b>W</b> and turn gently<br>The line fills while they swim as one' };
  }

  exit() { this.game.ui.harmony(null); }
}

// ============================================================== VI Finding a Mate
export class Mate extends Chapter {
  static meta = { num: 'Chapter VI', title: 'Finding a Mate', sub: 'One turns from the gathering toward you', mood: 'gathering' };

  enter() {
    const G = this.game, P = G.player;
    G.hud({ meters: false, growth: false, diet: false });
    G.ui.tips('');
    G.ui.setObjective('');
    G.showCard(Mate.meta);
    P.control = false;
    P.auto = { forward: false, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false };
    this.male = new TurtleModel(G.species);
    this.male.setMaturity(1);
    this.male.tail.scale.z *= 2.2;
    G.scene.add(this.male.group);
    this.msize = P.size * 1.04;
    this.male.group.scale.setScalar(this.msize);
    // he breaks from the nearest part of the school
    let best = null, bd = 1e9;
    for (const a of G.crowd.agents) if (a.active && a.sp.id === G.species.id) { const d = a.pos.distanceToSquared(P.pos); if (d < bd) { bd = d; best = a; } }
    this.mpos = best ? best.pos.clone() : P.pos.clone().add(new THREE.Vector3(12, 2, -12));
    if (best) best.active = false;
    this.myaw = 0; this.mpitch = 0; this.mroll = 0; this.mph = 0;
    // two suitors: a swift young male and a big old one. Her choice is her daughters' inheritance (lineage.js).
    this.rival = new TurtleModel(G.species);
    this.rival.setMaturity(1);
    this.rival.tail.scale.z *= 2.2;
    G.scene.add(this.rival.group);
    this.sizes = { swift: P.size * 0.95, strong: P.size * 1.18 };
    this.msize = this.sizes.swift;
    this.male.group.scale.setScalar(this.sizes.swift);
    this.rival.group.scale.setScalar(this.sizes.strong);
    this.rpos = this.mpos.clone().add(new THREE.Vector3(-7, -1.5, 5));
    this.ryaw = 0; this.rph = 0.4;
    this.tags = ['A', 'D'].map((k) => { const d = document.createElement('div'); d.className = 'coop-pop key-tag'; d.textContent = k; document.body.appendChild(d); return d; });
    G.ui.setObjective('Choose her mate');
    this.stage = 'choose';
    this.t = 0;
    this.center = P.pos.clone();
    this.startY = P.pos.y;
    G.rig.override = { pos: G.rig.pos.clone(), look: P.pos.clone(), fov: 58, follow: 1.2, lambda: 1.5 };
    G.audio.intensity = 0.75;
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player;
    const S = P.size;
    const o = G.rig.override;
    this.mph += dt * 0.55;
    let mTarget;
    if (this.stage === 'choose') {
      // (asked once the title is out of the way, and the choice is hers: it was made for her while she was still reading)
      const ask = this.t > 4.6; if (ask && !this.asked) { this.asked = true; G.ui.prompt('Two males turn toward you  ·  A the swift young one  ·  D the big old one'); }
      // she waits; they show themselves: the young one cannot keep still, the old one glides
      P.vel.multiplyScalar(1 - dt * 1.5);
      const f = P.forward(new THREE.Vector3()); f.y = 0; f.normalize();
      const side = new THREE.Vector3(f.z, 0, -f.x);
      const tA = P.pos.clone().addScaledVector(f, S * 3.2).addScaledVector(side, S * (2.3 + Math.sin(this.t * 1.7) * 0.8)).add(new THREE.Vector3(0, 0.3 + Math.sin(this.t * 2.3) * 0.5, 0));
      const tD = P.pos.clone().addScaledVector(f, S * 3.6).addScaledVector(side, -S * 2.7).add(new THREE.Vector3(0, -0.2 + Math.sin(this.t * 0.6) * 0.2, 0));
      this.mpos.lerp(tA, 1 - Math.exp(-1.6 * dt));
      this.rpos.lerp(tD, 1 - Math.exp(-0.8 * dt));
      this.myaw = dampAngle(this.myaw, Math.atan2(P.pos.x - this.mpos.x, P.pos.z - this.mpos.z) + Math.sin(this.t * 1.7) * 0.6, 3, dt);
      this.ryaw = dampAngle(this.ryaw, Math.atan2(P.pos.x - this.rpos.x, P.pos.z - this.rpos.z), 1.5, dt);
      this.center.copy(P.pos).addScaledVector(f, S * 2.0);
      o.pos.lerp(P.pos.clone().addScaledVector(f, -S * 4.2).add(new THREE.Vector3(0, S * 1.5, 0)), 1 - Math.exp(-1.5 * dt));
      o.look.lerp(this.center, 1 - Math.exp(-2 * dt));
      [this.mpos, this.rpos].forEach((p, i) => {
        const v = p.clone(); v.y += S * 0.9; v.project(G.camera);
        const el = this.tags[i];
        el.style.opacity = v.z < 1 && ask ? '1' : '0';
        el.style.transform = `translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight}px) translate(-50%, -100%)`;
      });
      const I = G.input;
      let pick = this.t > 1.2 && I.tap('KeyA', 'ArrowLeft') ? 'swift' : this.t > 1.2 && I.tap('KeyD', 'ArrowRight') ? 'strong' : null;
      if (!pick && this.t > 60) pick = 'swift'; // (whoever has left the room: her life goes on)
      if (pick) this.choose(pick);
    } else if (this.stage === 'approach') {
      // she slows and waits, he comes to her
      P.vel.multiplyScalar(1 - dt * 1.5);
      mTarget = P.pos.clone().add(new THREE.Vector3(Math.sin(P.yaw + 1.2) * S * 2.2, 0.3, Math.cos(P.yaw + 1.2) * S * 2.2));
      this.mpos.lerp(mTarget, 1 - Math.exp(-0.7 * dt));
      const d = mTarget.clone().sub(this.mpos);
      this.myaw = dampAngle(this.myaw, Math.atan2(P.pos.x - this.mpos.x, P.pos.z - this.mpos.z), 2, dt);
      this.center.copy(P.pos).lerp(this.mpos, 0.5);
      o.pos.lerp(this.center.clone().add(new THREE.Vector3(S * 7, S * 2, S * 5)), 1 - Math.exp(-1 * dt));
      o.look.lerp(this.center, 1 - Math.exp(-2 * dt));
      if (this.t > 4.5 || d.length() < S * 0.4) { this.stage = 'dance'; this.t = 0; this.center.copy(P.pos).lerp(this.mpos, 0.5); this.ang = Math.atan2(P.pos.x - this.center.x, P.pos.z - this.center.z); P.mode = 'locked'; P.lockAnim = 'swim'; G.audio.swell(); }
    } else if (this.stage === 'dance') {
      // circling and rising together toward the light
      const R = S * 1.5;
      const w = 0.85;
      this.ang += w * dt;
      const riseTo = -3.5;
      this.center.y = Math.min(riseTo, this.center.y + dt * 1.25);
      const a1 = this.ang, a2 = this.ang + Math.PI;
      const bob = Math.sin(this.t * 1.4) * 0.3;
      P.pos.set(this.center.x + Math.sin(a1) * R, this.center.y + bob, this.center.z + Math.cos(a1) * R);
      this.mpos.set(this.center.x + Math.sin(a2) * R, this.center.y - bob + 0.2, this.center.z + Math.cos(a2) * R);
      const tyaw = a1 + Math.PI / 2, myaw = a2 + Math.PI / 2;
      P.yaw = dampAngle(P.yaw, tyaw, 3, dt); P.aimYaw = P.yaw;
      P.pitch = damp(P.pitch, 0.22, 2, dt);
      P.roll = damp(P.roll, -0.45, 2, dt);
      P.stroke += dt * 0.55; P.amp = 0.8; P.glide = 0.2;
      this.myaw = dampAngle(this.myaw, myaw, 3, dt);
      this.mpitch = damp(this.mpitch, 0.22, 2, dt);
      this.mroll = damp(this.mroll, -0.45, 2, dt);
      const ca = this.t * 0.18 + 0.6;
      o.pos.lerp(new THREE.Vector3(this.center.x + Math.sin(ca) * S * 8, this.center.y - S * 1.5, this.center.z + Math.cos(ca) * S * 8), 1 - Math.exp(-1.2 * dt));
      o.look.lerp(this.center.clone().add(new THREE.Vector3(0, S * 0.8, 0)), 1 - Math.exp(-2 * dt));
      o.fov = 54;
      G.godrayBoost = smoothstep(2, 10, this.t) * 1.5;
      this.ringSchool(dt, this.center);
      if (this.t > 13 && !this.ending) this.end();
    }
    // (while the suitors show themselves the school already draws back into its ring: nothing between her and them)
    if (this.stage !== 'dance') this.ringSchool(dt, P.pos);
    if (this.rival) {
      if (this.leaveT !== undefined) {
        // the one she did not choose turns for open water
        this.leaveT += dt;
        this.ryaw = dampAngle(this.ryaw, Math.atan2(this.rpos.x - P.pos.x, this.rpos.z - P.pos.z), 1.2, dt);
        this.rpos.x += Math.sin(this.ryaw) * dt * 3.2; this.rpos.z += Math.cos(this.ryaw) * dt * 3.2; this.rpos.y -= dt * 0.5;
        if (this.leaveT > 7) { G.scene.remove(this.rival.group); this.rival = null; }
      }
      if (this.rival) {
        this.rph += dt * (this.leaveT !== undefined ? 0.8 : 0.45);
        this.rival.group.position.copy(this.rpos);
        this.rival.group.rotation.set(0, this.ryaw, 0, 'YXZ');
        this.rival.animate(dt, { mode: 'swim', phase: this.rph % 1, amp: 0.8, glide: 0.15, turn: 0, headYaw: 0, headPitch: 0 });
      }
    }
    this.male.group.position.copy(this.mpos);
    this.male.group.rotation.set(-this.mpitch, this.myaw, this.mroll, 'YXZ');
    this.male.animate(dt, { mode: 'swim', phase: this.mph % 1, amp: 0.85, glide: this.stage === 'dance' ? 0.2 : 0.1, turn: 0, headYaw: 0, headPitch: 0 });
  }

  // the school rings around them
  ringSchool(dt, c) {
    for (const a of this.game.crowd.agents) {
      if (!a.active) continue;
      const ang = Math.atan2(a.pos.x - c.x, a.pos.z - c.z) + dt * 0.25;
      const rr = 20 + (a.i % 5) * 3;
      const tgt = new THREE.Vector3(c.x + Math.sin(ang) * rr, c.y - 4 + (a.i % 7) * 1.2, c.z + Math.cos(ang) * rr);
      const nv = tgt.sub(a.pos);
      a.vel.lerp(nv.multiplyScalar(0.8), 1 - Math.exp(-1.5 * dt));
      a.pos.addScaledVector(a.vel, dt);
      a.yaw = dampAngle(a.yaw, Math.atan2(a.vel.x, a.vel.z), 3, dt);
      a.pitch = damp(a.pitch, 0, 2, dt);
      a.phase += dt * 0.5;
    }
  }

  choose(pick) {
    this.game.ui.setObjective(''); // (she has chosen: the goal has nothing more to say)
    const G = this.game;
    G.stats.sire = pick;
    if (pick === 'strong') {
      // the big one stays: swap who is "the male" for the rest of the scene
      [this.male, this.rival] = [this.rival, this.male];
      const p = this.mpos; this.mpos = this.rpos; this.rpos = p;
      const y = this.myaw; this.myaw = this.ryaw; this.ryaw = y;
    }
    this.msize = this.sizes[pick];
    this.leaveT = 0;
    for (const e of this.tags) e.remove();
    this.tags = [];
    G.ui.prompt('');
    G.ui.toast(pick === 'strong' ? 'The big old male. Her daughters will be hard to hold' : 'The swift young male. Her daughters will be quick', 'good');
    G.audio.chirp();
    this.stage = 'approach';
    this.t = 0;
  }

  async end() {
    const G = this.game, P = G.player;
    this.ending = true;
    G.audio.chime();
    await G.ui.fade(1, 2200);
    P.eggs = true;
    P.model.setGlow(0.45);
    G.scene.remove(this.male.group);
    G.godrayBoost = 0;
    await G.ui.line('She carries the next generation', 3000);
    G.goto(6);
  }

  exit() {
    const G = this.game;
    G.rig.override = null;
    G.player.lockAnim = null;
    G.crowd.clear();
    for (const e of this.tags || []) e.remove();
    if (this.rival) G.scene.remove(this.rival.group);
    if (this.male) G.scene.remove(this.male.group);
    if (!G.stats.sire) G.stats.sire = 'swift';
    G.ui.prompt('');
  }
}

// ============================================================== VII The Journey Home
export const LANES = [{ z: -600, count: 2 }, { z: -470, count: 2 }, { z: -340, count: 2 }, { z: -210, count: 2 }];
export const NETS = [{ x: 0, z: -535, w: 110, h: 13 }, { x: 40, z: -405, w: 90, h: 8.5 }, { x: -30, z: -310, w: 100, h: 7 }] /* (five units of water under each, or "dive under nets" is a lie: two of them hung down to the sand) */ /* [reef] (the last was at -275 and hung like a curtain before the arch) */;

const HOME_LINE = 'Swim home to Casey Key, the beach where you were born';

export class Journey extends Chapter {
  static meta = { num: 'Chapter VII', title: 'The Journey Home', sub: 'The earth itself remembers the way back to Casey Key', mood: 'journey' };

  enter() {
    const G = this.game, P = G.player;
    this.ready = false;
    this.startZ = -700;
    {
      G.setLight('journey');
      G.setSky('dusk');
      P.growth = 1;
      P.eggs = true;
      P.model.setGlow(0.45);
      P.visible = true;
      P.lockAnim = null;
      P.placeAt(new THREE.Vector3(WORLD.nest.x, -14, this.startZ), 0, 'swim');
      P.control = true;
      P.health = P.maxHealth;
      P.breath = 1;
      P.bounds = { minX: -200, maxX: 200, minZ: -740, maxZ: 8 };
      G.crowd.clear();
      G.sys.food = true; G.sys.shells = 'sea'; G.sys.sharks = true; G.sys.currents = true;
      G.boats.setVisible(true);
      G.nets.setVisible(true);
      G.rig.override = null;
      G.rig.snap(P);
      G.hud({ meters: true, growth: false, diet: true });
      G.ui.setObjective(HOME_LINE);
      G.ui.tips('Follow the shimmer and the compass<br>Dive under boats and nets<br>Red glow means a boat is coming');
      setTimeout(() => G.ui.tips(''), 15000);
      G.atmos.sunset = true;
      // a young Kemp's Ridley caught in a ghost net, waiting for help
      this.rescue = { state: 'waiting', taps: 0, t: 0 };
      const R = this.rescue;
      R.pos = new THREE.Vector3(WORLD.nest.x - 12, -9, -505);
      R.model = new TurtleModel(SPECIES.find((x) => x.id === 'kemps'));
      R.model.setMaturity(0.35);
      R.model.group.scale.setScalar(1.1);
      R.model.group.position.copy(R.pos);
      G.scene.add(R.model.group);
      R.net = new GhostNet(G.scene);
      R.net.mesh.visible = true;
      R.net.mesh.position.copy(R.pos);
      R.net.mesh.scale.setScalar(2.2);
      this.checkpoint = P.pos.clone();
      this.netTaps = 0;
      this.shimmerT = 0;
      this.ready = true;
      G.showCard(Journey.meta);
    }
  }

  update(dt) {
    super.update(dt);
    if (!this.ready) return;
    const G = this.game, P = G.player, I = G.input;
    // compass
    const nx = WORLD.nest.x - P.pos.x, nz = WORLD.nest.z - P.pos.z;
    const ang = Math.atan2(nx, nz);
    const rel = wrapAngle(ang - P.yaw);
    this.updateRescue(dt);
    const R = this.rescue;
    if (R.state === 'seen' && !R.left) {
      const rx = R.pos.x - P.pos.x, rz = R.pos.z - P.pos.z;
      G.ui.compass(-wrapAngle(Math.atan2(rx, rz) - P.yaw), `Help  ·  ${Math.round(Math.hypot(rx, rz) * 0.9)} m`);
    } else G.ui.compass(-rel, `Home  ·  ${Math.round(Math.hypot(nx, nz) * 0.9)} m`);
    // warn when a boat is bearing down on her lane
    let warnSide = 0;
    if (P.pos.y > -7) {
      for (const b of G.boats.boats) {
        const dx = b.x - P.pos.x;
        if (Math.abs(b.lane - P.pos.z) < 22 && Math.abs(dx) < 110 && Math.sign(-dx) === b.dir) {
          const rightX = -Math.cos(P.yaw), rightZ = Math.sin(P.yaw);
          warnSide = Math.sign(dx * rightX + (b.lane - P.pos.z) * rightZ) || 1;
          if (!b.warned) { b.warned = true; G.ui.toast('Boat coming. Dive!', 'bad'); }
        } else if (Math.abs(dx) > 140) b.warned = false;
      }
    }
    G.ui.warn(warnSide);
    // magnetic shimmer leading home
    this.shimmerT -= dt;
    if (this.shimmerT <= 0) {
      this.shimmerT = 0.05;
      const dir = new THREE.Vector3(nx, 0, nz).normalize();
      const p = P.pos.clone().addScaledVector(dir, P.size * rand(2, 9)).add(new THREE.Vector3(rand(-1.5, 1.5), rand(-1, 1.5), rand(-1.5, 1.5)));
      G.particles.glow.spawn(p.x, Math.min(-0.3, p.y), p.z, dir.x * 3, rand(-0.2, 0.2), dir.z * 3, 1.6, rand(0.07, 0.13), new THREE.Color(1.0, 0.82, 0.5));
    }
    // checkpoints at each lane cleared
    for (const L of LANES) if (P.pos.z > L.z + 25 && this.checkpoint.z < L.z + 25) { this.checkpoint.set(P.pos.x, Math.min(P.pos.y, -6), L.z + 25); }
    // boats
    const B = G.boats.update(dt, G.time, P, G.particles);
    G.engineLevel = B.drone;
    G.enginePitch = B.pitch;
    if (B.damage > 0 && P.invuln <= 0) {
      P.hurt(B.damage, new THREE.Vector3(P.pos.x, P.pos.y + 3, P.pos.z));
      G.rig.shake(0.6);
      G.ui.toast('Propeller strike!', 'bad');
      G.particles.bubbles.burst(P.pos, 40, 3, 1.5, 0.12);
      G.stats.boatHits++;
    }
    if (B.hullHit) { P.vel.y -= 20 * dt; P.ext.y -= 10; }
    // nets
    const net = G.nets.update(dt, G.time, P);
    if (net && !P.entangled && P.invuln <= 0) {
      P.entangled = net;
      this.netTaps = 0;
      this.netSide = Math.sign(P.pos.z - net.z) || -1;
      G.ui.toast('Tangled in a net!', 'bad');
      G.audio.hurt();
      G.stats.nets++;
    }
    if (P.entangled) {
      G.ui.prompt('Tap Space to break free');
      P.health -= 5 * dt;
      if (P.health <= 0 && P.alive) { P.health = 0; P.alive = false; G.onPlayerHurt(0); }
      const freed = G.coop.takeRescue();
      if (I.action || freed) {
        this.netTaps += freed ? 8 : 1;
        G.rig.shake(0.12);
        G.particles.bubbles.burst(P.pos, 6, 1.5, 0.8, 0.08);
        G.audio.dig();
        if (this.netTaps >= 8) {
          const n = P.entangled;
          P.entangled = null;
          P.invuln = 2.2;
          P.pos.z = n.z + this.netSide * (P.size * 0.6 + 1.2);
          P.vel.set(0, -2, this.netSide * 3);
          G.ui.prompt('');
          G.ui.toast('Free', 'good');
        }
      }
    }
    if (P.pos.z > -24 && !this.doneFlag) {
      this.doneFlag = true;
      (async () => {
        P.control = false;
        P.auto = { forward: true };
        G.ui.compass(null);
        await G.ui.fade(1, 1600);
        G.goto(7);
      })();
    }
  }

  // (seen and left alone: after a while the way home is hers again)
  letBe(dt, d) { if (this.nearD === undefined || d < this.nearD - 5) { this.nearD = d; this.nearT = 0; } else this.nearT += dt; return d > 25 && this.nearT > 45; }

  next() {
    const G = this.game, P = G.player, R = this.rescue; if (!this.ready || this.doneFlag || P.entangled) return null;
    if (R.state === 'seen' && !R.left) return { key: 'help', at: R.pos, prog: R.taps / 8, after: 35, say: 'Swim close and tap <b>Space</b><br>to tear the net' };
    return { key: 'home', at: { x: WORLD.nest.x, z: WORLD.nest.z }, step: 6, after: 40, say: 'Keep the needle pointing up<br>and swim home with <b>W</b>' };
  }

  updateRescue(dt) {
    const G = this.game, P = G.player, R = this.rescue;
    if (!R || R.state === 'gone') return;
    R.t += dt;
    R.net.mat.uniforms.uTime.value = G.time;
    const d = P.pos.distanceTo(R.pos);
    if (R.state === 'waiting' || R.state === 'seen') {
      // struggling in the net
      R.model.group.rotation.set(Math.sin(R.t * 3) * 0.3, R.t * 0.4, Math.sin(R.t * 4) * 0.4);
      R.model.animate(dt, { mode: 'swim', phase: (R.t * 2.2) % 1, amp: 1, glide: 0, turn: 0 });
      R.net.mesh.rotation.set(R.t * 0.1, R.t * 0.07, 0);
      if (R.state === 'waiting' && d < 80) {
        R.state = 'seen';
        G.ui.banner('Caught in a ghost net', 'A young Kemp\'s Ridley is trapped. Swim over and tear her free');
        G.ui.setObjective('Free the trapped turtle');
      }
      // (she may swim on: then the way home is hers again, and not an arrow behind her all the way to the beach)
      const left = R.state === 'seen' && (R.left ? d > 55 : (P.pos.z > R.pos.z + 70 || d > 125 || this.letBe(dt, d)));
      if (left !== !!R.left) { R.left = left; G.ui.setObjective(left ? HOME_LINE : 'Free the trapped turtle'); }
      const by = d < P.size * 2.2 + 4.5; G.sys.currents = !(d < 26 && !left); // (no river carries her past the one she wants to help)
      if (by) {
        P.vel.multiplyScalar(Math.exp(-1.4 * dt)); G.ui.prompt('Tap Space to tear the net');
        if (G.input.action) {
          R.taps++;
          G.rig.shake(0.1);
          G.particles.bubbles.burst(R.pos, 8, 1.5, 0.8, 0.08);
          G.audio.dig();
          if (R.taps >= 8) {
            R.state = 'free'; R.t = 0;
            G.ui.prompt('');
            G.audio.chime();
            G.stats.rescued = true;
            G.ui.toast("You freed a young Kemp's Ridley", 'gold');
            G.ui.setObjective(HOME_LINE);
          }
        }
      } else if (G.ui.promptText === 'Tap Space to tear the net') G.ui.prompt('');
    } else if (R.state === 'free') {
      // she swims ahead, the way they are both going, and off to one side, while the torn net drifts away (behind her nobody saw it)
      const go = Math.min(1, R.t / 1.2) * 11, way = -0.6 * Math.max(0, Math.min(1, (R.t - 3) / 5)); G.sys.currents = true;
      R.pos.x += Math.sin(way) * go * dt; R.pos.z += Math.cos(way) * go * dt; R.pos.y = Math.max(groundHeight(R.pos.x, R.pos.z) + 1.5, R.pos.y + dt * 0.25);
      R.model.group.rotation.set(-0.04, way, 0);
      R.model.animate(dt, { mode: 'swim', phase: (R.t * 1.4) % 1, amp: 1, glide: 0, turn: 0 });
      R.net.mesh.position.y += dt * 0.5;
      R.net.mat.uniforms.uA.value = Math.max(0, 1 - R.t / 6);
      if (R.t > 13) { R.state = 'gone'; G.scene.remove(R.model.group); R.net.mesh.visible = false; }
    }
    R.model.group.position.copy(R.pos);
  }

  onDeath() {
    const G = this.game, P = G.player;
    P.entangled = null;
    G.ui.prompt('');
    G.respawnAt(this.checkpoint.clone(), 0);
  }

  exit() {
    const G = this.game;
    G.boats.setVisible(false);
    G.nets.setVisible(false); G.sys.currents = true;
    G.engineLevel = 0;
    G.atmos.sunset = false;
    G.ui.warn(0);
    if (this.rescue && this.rescue.model) { G.scene.remove(this.rescue.model.group); this.rescue.net.mesh.visible = false; }
    G.ui.compass(null);
    G.player.entangled = null;
    G.player.bounds = null;
  }
}

export { ZONES };
