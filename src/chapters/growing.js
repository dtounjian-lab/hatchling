// Chapter id 3, Growing Up.
import * as THREE from 'three';
import { Chapter } from './base.js';
import { groundHeight, ZONES, zoneIndexAt, siteMask, WRECK_SITE, TRENCH } from '../world/terrain.js';
import { brinkZ } from '../world/deepGround.js';
import { GhostNet } from '../creatures/hazards.js';
import { dietGuide, FOODS } from '../species.js';
import { rand, clamp } from '../core/util.js';
import { TUNE } from '../tuning.js';
import { Meeting, eggsSoFar } from './meeting.js';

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
const MULTS = [1, 1, 1.15 * TUNE.grow.weed, 1.45 * TUNE.grow.open, 1.45 * TUNE.grow.open];
const ZONE_START = [-80, -80, -420, -720, -1050];

const DROP_WAIT = 24; // [deep] seconds the drop goes on calling while she comes no nearer
const riverY = (x, z) => groundHeight(x, z) + 5; // where the river of jellyfish runs
const EDGE = -1045; // [deep] nobody is sent to a meal farther out than this: beyond it the shelf ends
const FEEDS = { reef: 0.3, kelp: 0.55, open: 1, deep: 1 }; // how large she can grow on what lives there (main.js CAP): beyond that a meal is worth a tenth
const GOAL = { food: 'eat', back: 'eat', on: 'on', rip: 'on', glow: 'trench', river: 'river', drop: 'drop', meet: 'meet' }; // what the compass shows, and what the goal line says to it

export class Growing extends Chapter {
  static meta = { title: 'Growing Up', sub: 'Eat. Grow. Go deeper', mood: 'reef' };

  enter() {
    const G = this.game, P = G.player;
    G.setLight('growing');
    G.setSky('day');
    // (brought along from the egg or the sand while her friend is nowhere to be seen: not left sitting on the beach)
    if (P.pos.z > 0) { P.placeAt(new THREE.Vector3(0, -4, -100), Math.PI, 'swim'); P.vel.set(0, 0, 0); G.rig.snap(P); }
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
    this.goal = 'eat'; this.waters = 1; this.dropOff = this.under = false; // [deep]
    this.meal = this.skip = null; this.weedT = this.weedMeals = 0; this.eaten = G.stats.eaten; this.ship = this.shipDone = false; this.trenchRest = this.riverRest = null; this.inRiver = false; this.ripRest = 0; this.offT = 0; this.ripPath = null; this.ripI = -1; this.rideAt = -99;
    G.food.worth = (zone) => G.chapter !== this || FEEDS[zone] > P.growth + 0.001;
    // (what a meal is worth in the weed and in the open Gulf. On her way to the drop she does not outgrow it: the chapter ended a moment after it was named. Her own and what the other one's meals give her go through here alike)
    G.grow = (gain, cap) => Object.getPrototypeOf(G).grow.call(G, gain * (cap === CAPS[2] ? TUNE.grow.weed : cap === CAPS[3] ? TUNE.grow.open : 1), this.toDrop ? Math.min(cap, Math.max(P.growth, TUNE.grow.drop)) : cap);
    if (!G.ghostNet) G.ghostNet = new GhostNet(G.scene);
    this.grown = false; this.freeT = 0; this.meet = new Meeting(this);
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
      if (this.warnT <= 0) { G.ui.toast(msg, 'meh'); this.warnT = 18; }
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
    // (not on the strip before a border that is still shut to her: beside the old ship she read "The Open Gulf" and was then told to grow first)
    if (!this.visited.has(zk) && !(zk === 3 && g < 0.5)) {
      this.visited.add(zk);
      if (this.t > 8) G.ui.banner(ZONES[zk].name, ZONE_SUBS[zk]);
    }
    // One goal at a time, held until it is met. Here it is only said what there is to swim to: a meal, the next waters, a rip that runs there,
    // and, once each, the trench and the drop. Which of them the compass shows, and when it goes on to another, is decided in way.js
    // (which waters count as hers is settled once she is well inside them, and she is not sent back and forth over the line)
    const inside = P.pos.z < ZONE_START[zk] - 22 ? zk : Math.max(1, zk - 1);
    const Z = (this.waters = Math.max(this.waters || 1, Math.min(3, inside)));
    const cap = CAPS[Z], H = G.hunt, D = G.deep, way = G.parts.way, T = TUNE.way, below = !!(D && D.isDown);
    if (Z === 2 && P.pos.z < -450) this.weedT += dt;
    if (G.stats.eaten > this.eaten && Z === 2) this.weedMeals += G.stats.eaten - this.eaten; this.eaten = G.stats.eaten;
    // The arch full of fish stands on her way out, and she used to pass beside it. Three meals lie on a line through its opening, and
    // while she is on the shore side of it and not far off, the compass leads that way. She may as well go round it, or eat elsewhere
    const A = G.reef && G.reef.places && G.reef.places.window, toArch = A ? Math.hypot(A.x - P.pos.x, A.z - P.pos.z) : 1e9, before = A && P.pos.z > A.z + 5 && P.pos.z < A.z + 110 && Math.abs(P.pos.x - A.x) < 60;
    if (before && !this.archLaid && toArch > 46) { this.archLaid = true; G.food.layWay([[A.x + 0.4, A.floor + 1.9, A.z + 11.5, G.reef.surface(A.x + 0.4, A.z + 11.5)], [A.x - 0.3, A.floor + 1.7, A.z - 0.5, G.reef.surface(A.x - 0.3, A.z - 0.5)], [A.x + 0.8, A.floor + 2.1, A.z - 14, G.reef.surface(A.x + 0.8, A.z - 14)]], dietGuide(G.species, g).full, P.pos); }
    // (whoever has seen the deep is not sent back a long way for the last three meals: she comes up out of it grown)
    const rise = this.sawDeep && !below && g >= this.deepGate && g < 0.999;
    if (this.sawDeep && !below && g >= this.deepGate && g < 1) P.growth = Math.min(1, g + dt * 0.035);

    // ---- the next waters, once these no longer feed her, and the rip that runs there
    // (and the ride goes on to its end: no meal calls her out of it on the last stretch)
    const C = G.currents, riding = !!C.rip && P.pos.z > -462 && way.state('on') === 'lead', outgrown = (g >= cap - 0.001 && g < 0.999) || riding, next = riding ? (this.onTo ||= 2) : (this.onTo = Math.min(3, Z + 1));
    if (C.ripNear) G.rodeAt = G.time; // (a rip has words of its own, main.js need not say "Riding the current")
    if (C.rip) { if (outgrown && Z === 1 && this.t - this.rideAt > 8) { G.ui.toast('The rip has her. Swim with it', 'good'); G.audio.swell(); G.audio.dash(); } this.rideAt = this.t; }
    // (nothing hunts her in a rip: the first ride was cut short by a shark that lives beside it)
    P.safe = !!C.rip || this.t - this.rideAt < TUNE.rips.safe; const mate = G.coop && G.coop.partner; if (mate) mate.safe = C.carries(mate);
    // (the one the other has been told of, if it is near; else the nearest. Let be, it rests a while, and then the nearest is shown again)
    const call = way.called('rip'); this.ripRest = Math.max(0, this.ripRest - dt);
    const rip = outgrown && Z === 1 && !this.ripRest && this.t - this.rideAt > 8 ? (way.state('rip') === 'lead' ? C.ripFor(P.pos, this.ripI) : (call && C.ripFor(P.pos, call.x)) || C.ripFor(P.pos)) : null;
    if (rip) { this.ripI = rip.i; way.offer('rip', { pos: rip, by: rip.on, x: rip.i, label: 'The rip', rank: 2.5, pair: true, patience: TUNE.rips.patience, onLeft: () => { this.ripRest = TUNE.rips.rest; } }); } else way.drop('rip');
    C.asked = rip && way.state('rip') === 'lead' ? rip.i : -1;

    // ---- the trench: something glows beyond the weed. She is told between two meals, once she has fed there a little, and it is held until she is there.
    // Then the river of jellyfish, a way and not a point, down to the ship. At the ship the compass rests, once: there is a list to go by (wreckHunt.js).
    // (what she lets be is not gone for good: after a few more meals she is told of it again)
    const gloom = G.atmos.gloom || 0, toShip = Math.hypot(P.pos.x - WRECK_SITE.x, P.pos.z - WRECK_SITE.z), hunt = H && H.state !== 'idle' && H.state !== 'done';
    const trenchOn = H && H.wreck && H.wreck.ready && g >= 0.28 && (g < 0.999 || way.has('glow') || way.has('river')) && Z === 2 && H.state !== 'done';
    const rested = (r) => !r || this.weedMeals >= r.meals || this.weedT >= r.t, rest = () => ({ meals: this.weedMeals + T.again.meals, t: this.weedT + T.again.time });
    const seen = () => { way.been('glow'); if (!this.trenchSeen) { this.trenchSeen = true; G.ui.banner('The Jellyfish Trench', 'A river of light runs down into the dark'); } };
    if (gloom > 0.35 && way.state('glow') !== 'lead' && zi === 2) seen();
    const glowAt = TRENCH.pts[1], G1 = T.glow;
    if (trenchOn && !hunt && !this.trenchSeen && rested(this.trenchRest) && ((this.weedMeals >= G1.meals && this.weedT > G1.time) || g >= cap - 0.001 || this.weedT > G1.after || way.has('glow') || way.called('glow')))
      way.offer('glow', { pos: { x: glowAt[0], y: groundHeight(glowAt[0], glowAt[1]) + 3, z: glowAt[1] }, label: 'The glow', rank: 2.2, pair: true, patience: T.place, there: (d) => d < G1.there || (d < G1.dark && gloom > 0.35), onThere: seen, onLeft: () => { this.trenchRest = rest(); } });
    else if (way.state('glow') !== 'here') way.drop('glow');
    if (trenchOn && this.trenchSeen && !this.ship && !this.shipDone && rested(this.riverRest))
      way.offer('river', { path: this.riverPath ||= [...TRENCH.pts.slice(1), [WRECK_SITE.x, WRECK_SITE.z]], y: riverY, label: 'The wreck', rank: 2.3, after: 'glow', patience: T.place, onLeft: () => { this.riverRest = rest(); } });
    else way.drop('river');
    // (once in a life, and never for somebody who is only passing on her way to the next waters)
    if (!this.ship && !this.shipDone && hunt && H.hudOn && toShip < T.ship) { this.shipDone = true; way.drop('river'); this.ship = way.state('on') !== 'lead'; this.offT = 0; }
    // (while the open Gulf is still shut to her there is nowhere to swim on to: a little way off she is shown the next meal)
    const shut = g < 0.5; if (this.ship) { this.offT = toShip > (shut ? T.beside : T.off) || !hunt ? this.offT + dt : 0; if (this.offT > T.back) this.ship = false; else way.rest(); }

    // ---- [deep] Once she is large enough for it the drop calls her, once, as the trench did. (She was fully grown long before she had swum far enough
    // to be asked there: nobody saw the animals down there.) She need not go: if she comes no nearer for a while it lets her be, and her life goes on
    const dn = D && D.place.ready && D.seed !== null ? D.notes : null, dropX = dn && dn.x !== null ? dn.x : clamp(P.pos.x, -110, 110), dropZ = brinkZ(dropX) - 17, dropAt = Math.hypot(dropX - P.pos.x, dropZ - P.pos.z);
    if (dn && !dn.been && !this.dropOff && !rise && !below && g >= this.deepGate && (Z === 3 || way.has('drop'))) way.offer('drop', { pos: { x: dropX, y: -138, z: dropZ }, label: 'The drop', rank: 2.4, pair: true, patience: DROP_WAIT, onLead: () => G.audio.swell(), onLeft: () => { this.dropOff = true; } });
    else way.drop('drop');
    this.toDrop = way.state('drop') === 'lead' || way.state('drop') === 'here';
    if (this.grown && way.has('drop')) { if (this.meet.stay(dt, dropAt)) { this.dropOff = true; way.drop('drop'); } } else this.meet.stayT = 0; // (at the meeting place, and staying there)
    // (a hundred meters down is a long way: a trip up for air is not turning away from it)
    this.airT = P.breath < 0.5 ? 12 : Math.max(0, (this.airT || 0) - dt); if (this.airT > 0 && way.state('drop') === 'lead') way.list.get('drop').still = 0;

    // ---- and else a meal. She is led to one at a time: until it is eaten, gone, or she plainly does not care for it
    // (never over the edge and never down to the floor of the shelf, however large she is: whoever came up out of the deep was led down into it again and again)
    const full = dietGuide(G.species, g).full, sea = Math.max(P.bounds.minZ + 4, EDGE), ahead = ['wait', 'lead', 'here'].includes(way.state('glow')) || way.has('river');
    if (way.state('food') === 'left') { // (she has not got it for a long while. But it stands, once, if anything else is a far longer way: from one at 16 meters she was sent to one at 57)
      const m = this.meal, n = m && m.alive && m !== this.kept ? G.food.bestMeal(P, full, 90, ZONE_START[Z] + 6, sea, m, Z === 3, g < this.deepGate) : null; this.kept = m;
      if (n && n !== m && n.pos.distanceTo(P.pos) > 2 * m.pos.distanceTo(P.pos)) way.drop('food'); else { this.skip = m; this.meal = null; }
    }
    if (outgrown || g >= 0.999 || rise || below) { this.meal = null; way.drop('food'); way.drop('back'); }
    else {
      const m = this.meal; if (m && (!m.alive || !full.includes(m.type) || !G.food.feeds(m) || m.pos.z < sea - 2)) this.meal = null;
      this.foodT = (this.foodT || 0) - dt;
      const pick = (r) => G.food.bestMeal(P, full, r, ZONE_START[Z] + 6, sea, this.skip, Z === 3, g < this.deepGate);
      const q = way.now, by = T.by, led = this.meal && q && q.key === this.meal && q.state === 'lead'; if (led) { q.least = Math.min(q.least ?? 1e9, q.d); q.backT = P.pushing && !G.food.ahead(P, this.meal, -0.2) ? (q.backT || 0) + dt : 0; }
      if (led && this.foodT <= 0) {
        this.foodT = by.look;
        // (what lies right before her goes first: she was sent back to one ten meters behind her with a crab at her nose. One that she will swim through on her way
        // to the other needs no word, nor one that is hardly less of a way: then it went to and fro between two of them)
        let n = q.shownT > by.least ? G.food.before(P, full, by.nose * P.size + by.more, by.cone, this.meal, sea) : null; if (n && (n.pos.distanceTo(P.pos) > q.d || G.food.toil(P, n) > by.gain * G.food.toil(P, this.meal) || !G.food.aside(P, n, this.meal, by.aside))) n = null;
        // (one far off: another that lies near and before her takes its place, and one from very far off gives way to any in these parts)
        if (!n && !this.meal.way && q.shownT > 1.5 && q.d > by.far) { n = pick(q.d > by.away ? by.away * 0.7 : by.near); if (n && q.d <= by.away && n.pos.clone().sub(P.pos).normalize().dot(P.forward()) <= 0.4) n = null; }
        // (plainly left behind: she has swum on from it for a good while, and it lies at her back. Then what there is before her, if that is less of a way, and else it stands)
        if (!n && q.backT > by.gone && q.d > q.least + by.left + 2 * P.size) { n = G.food.bestMeal(P, full, Math.max(30, q.d * 1.4), ZONE_START[Z] + 6, sea, this.meal, Z === 3, g < this.deepGate); if (n && (!G.food.ahead(P, n, 0.1) || G.food.toil(P, n) > G.food.toil(P, this.meal))) n = null; }
        if (n) this.meal = n;
      }
      if (!this.meal && (this.foodT <= 0 || m)) {
        this.foodT = 0.4;
        // (the next one of those through the arch, unless there is something right beside her)
        let w = null; if (A && Math.abs(P.pos.x - A.x) < 60 && toArch < 75) for (const it of G.food.items) if (it.way && it.alive && it !== this.skip && full.includes(it.type) && G.food.feeds(it) && it.pos.z < P.pos.z + 3 && (!w || it.way < w.way)) w = it;
        const b = pick(90) || pick(300);
        this.meal = w && !(b && !b.way && b.pos.distanceTo(P.pos) < 9) ? w : b;
      }
      if (this.meal) { this.noneT = 0; way.drop('back'); way.offer('food', { key: this.meal, pos: this.meal.pos, label: 'Food', meal: true, rank: 1, patience: T.meal }); }
      else {
        // (nothing to eat near her for a second: she has strayed out of the waters that feed her. Back to the middle of them)
        way.drop('food'); const st = way.state('back'); if (st === 'there' || st === 'left') way.drop('back');
        if (!way.has('back')) { const z = [0, -215, -560, -860][Z]; this.backAt = { x: clamp(P.pos.x, -90, 90), z: Math.abs(P.pos.z - z) > 30 ? z : z - 90 }; }
        if ((this.noneT = (this.noneT || 0) + dt) > 1) way.offer('back', { pos: this.backAt, label: ZONES[Z].name, rank: 1.1, there: 12, patience: 60 });
      }
    }
    G.food.held = this.meal;
    // (while there is something to see in these waters she is not sent on yet)
    // (in a rip the needle goes along with it, round its bends, and the number is what is left of the way)
    if (C.rip) { this.ripPath = C.rip.way; this.pathT = 1.5; } else if (this.ripPath && (this.pathT -= dt) < 0) this.ripPath = null;
    if (outgrown && !rise && !below && (!ahead || way.state('on') === 'lead')) way.offer('on', { key: next, pos: { x: P.pos.x, z: ZONE_START[next] - 25 }, path: next === 2 ? this.ripPath : null, by: before ? A : null, label: ZONES[next].name, rank: 1.6, patience: 1e9, yields: 'rip' });
    else way.drop('on');

    // ---- the line that goes with what the compass shows
    const N = way.now; let goal = rise ? 'rise' : this.ship ? 'ship' : (N && GOAL[N.id]) || (g >= 0.999 ? 'grown' : outgrown ? 'on' : this.goal in { eat: 1, on: 1 } ? this.goal : 'eat');
    if (goal === 'on' && !outgrown) goal = 'eat'; if (goal === 'eat' && g >= 0.999) goal = 'grown';
    this.goal = goal; this.to = N && !this.ship ? (N.path ? WRECK_SITE : way.at) : null;
    let obj;
    if (below !== this.under) { this.under = below; G.hud({ diet: !below, growth: !below }); G.ui.tips(below ? 'Nothing down here will hurt her<br>Swim up whenever you like' : ''); if (below) G.later(9, () => { if (this.under) G.ui.tips(''); }); }
    if (below) { // (down there nothing is asked of her. The way up is shown for as long as she is there: the first time only once she has had a moment to look, for then it is the dark that counts)
      this.underT = (this.underT || 0) + dt; if (D.enough) this.sawDeep = true;
      if (this.underT > TUNE.way.dark) { obj = D.enough ? 'Swim up to the light when she has seen enough' : 'Look around, and swim up whenever you like'; way.offer('up', { rank: 3, up: true, label: 'The way up', words: `The way up  ·  ${Math.max(1, Math.round((-90 - P.pos.y) * 0.9))} m`, patience: 1e9 }); } else { obj = ''; way.rest(); }
    } else way.drop('up');
    if (below);
    else if (goal === 'drop') { // (over the edge and well down: on the brink itself the compass read nought, and nobody said dive)
      obj = this.meet.stayT > 2.2 ? 'The others are here. Stay with them, or follow the glow' : dropAt < 30 ? 'The sea floor ends here. Dive with C, if you dare' : P.pos.z < -1015 ? 'Follow the lights down, if you dare' : this.grown && this.meet.on ? 'Something glows far below. Go and see, the gathering waits' : 'Something is glowing far below. Follow the compass, if you dare'; // (grown, she was just told of the gathering: this is a side trip, and nothing is missed by it)
    }
    else if (goal === 'rise') { obj = 'Up into the light'; way.rest(); }
    else if (goal === 'grown') { const off = G.coop.mate3; obj = !this.doneFlag && off && G.deep && G.deep.mateDown ? `Fully grown. Waiting for ${off.name || 'her'} to come up from the deep` : 'Fully grown'; if (!this.grown) way.rest(); } // (until it has been said. Then the drop or the meeting place may be shown)
    else if (goal === 'meet') obj = this.meet.line || 'Turtles are gathering. Follow them when you are ready';
    else if (goal === 'ship') obj = shut ? 'Look around the old ship, or eat to grow' : 'Look around the old ship, or swim on';
    else if (goal === 'trench') obj = N && N.state === 'here' ? 'Something glows down there in the dark' : 'Something glows beyond the weed. Follow the compass';
    else if (goal === 'river') { // (down in it she rises and sinks: only once she has been above it for a while is she told to dive again)
      const up = N && N.under; if (!up) this.inRiver = true; this.overT = up ? (this.overT || 0) + dt : 0;
      obj = up && (!this.inRiver || this.overT > 6) ? 'Dive into the river of jellyfish' : 'Follow the river of jellyfish';
    }
    else if (goal === 'on') obj = N && N.id === 'rip' ? 'A rip tide runs out to the weed line. Swim into it' : `She has outgrown these waters. Swim on to ${ZONES[next].name}`;
    else {
      // (counted in the smallest of her own meals: a crab may be worth two shrimps, and then the number falls by two. It used to stand still, and to say "nearly" for three meals on end)
      const stageT = (Math.floor(g * 4) + 1) / 4, to = Math.min(stageT, cap), least = Math.min(...full.map((t) => FOODS[t].base * G.species.diet(t, g))), perMeal = least * 1.6 * MULTS[Z] * (G.coop.mate3 ? TUNE.pair.meal : 1);
      const meals = Math.max(1, Math.ceil((Math.min(to, 0.985) - g) / perMeal - 0.01));
      // (and what they lead to: the number began again at every stage, and looked as if eating had cost her meals)
      const to_ = to < stageT ? '' : stageT >= 1 ? ' to fully grown' : ` to ${STAGES[Math.round(stageT * 4)]}`;
      obj = `Eat and grow  ·  ${meals} ${to_ ? '' : 'more '}${meals > 1 ? 'meals' : 'meal'}${to_}`;
    }
    G.ui.setObjective(obj);
    this.updateGhostNet(dt, zi);
    // ---- fully grown is a state, not a jump: it is said when she has her head free, and never takes her away from what she is on her way to.
    // Then five others come for her, and the next part of her life begins where they lead her, when she is there (meeting.js)
    const busy = goal === 'drop' || goal === 'trench' || goal === 'river' || below || P.entangled || this.ghost.state === 'drift' || (H && (H.inside || (hunt && toShip < T.off))) || (G.passage && G.passage.on);
    this.freeT = busy ? 0 : this.freeT + dt;
    if (g >= 0.999 && !this.grown && this.freeT > TUNE.meet.calm) { this.grown = true; G.ui.toast('Fully grown', 'gold'); G.audio.chime(); this.meet.begin(); }
    // (the drop goes first, if she has not seen it and has not let it be)
    if (this.grown && !below && !way.has('drop')) this.meet.offer(); else way.drop('meet');
    this.meet.tell(below ? 2 : P.entangled || this.ghost.state === 'drift' ? 4 : goal === 'drop' ? 1 : H && (H.inside || (hunt && toShip < T.off)) ? 3 : goal === 'trench' || goal === 'river' ? 5 : 0, dt);
    this.meet.update(dt, !busy && way.has('meet'));
  }

  // (for two: the five are the same five in both windows)
  hear(k, d, from) { if (k === 'five') this.meet.hear(d); else if (k === 'busy' && from !== null) this.meet.mateAt = d.b; else if ((k === 'waits' || k === 'went') && from !== null) this.meet.word(k); }
  packLife() { return this.meet.pack(); }
  applyLife(a, age) { this.meet.apply(a, age); }
  get ring() { return this.grown ? `${eggsSoFar(this.game.stats)} eggs` : null; } // (what the ring says once there is nothing left to grow: every meal counts for her clutch now)

  next() {
    const G = this.game, P = G.player, g = this.goal;
    if (this.meet.gone || this.meet.wait || P.entangled || this.under || g === 'grown' || g === 'rise' || g === 'ship') return null; // (down there the deep has words of its own, and the ship a list)
    const say = { eat: 'Swim to what the compass shows<br>She eats what she touches', on: 'Keep the needle pointing up<br>and swim on with <b>W</b>', drop: 'Go and see, or swim on and eat<br>Nothing down there will hurt her', meet: this.meet.seen ? 'Five turtles have come for her<br>Swim after them with <b>W</b>' : 'The others are gathering there<br>Swim on with <b>W</b>' }[g] || 'Keep the needle pointing up<br>Or leave it be and swim on';
    return { key: g, at: this.to, prog: P.growth, grain: 0.004, after: 45, say };
  }

  // A ghost net drifts in; she must break free before her air runs out.
  updateGhostNet(dt, zi) {
    const G = this.game, P = G.player, gh = this.ghost, N = G.ghostNet;
    gh.t += dt;
    N.light(G, P.pos.y);
    if (gh.state === 'none') {
      // (never in the trench or around the wreck: that stretch belongs to the jellyfish and the ship. Nor over the drop [deep])
      // (nor on the way there: she would be let off it before she was out of the net. Nor in a river: at that speed it would be on her in a second. Nor when she is grown: then the others come for her)
      if (!P.inCurrent && !G.currents.riding && this.t - this.rideAt > TUNE.rips.calm && zi >= 2 && zi < 4 && this.goal !== 'drop' && P.growth < 0.999 && P.growth >= 0.3 && this.t > 25 && P.mode === 'swim' && P.pos.y < -3 && siteMask(P.pos.x, P.pos.z) < 0.05 && Math.hypot(P.pos.x - WRECK_SITE.x, P.pos.z - WRECK_SITE.z) > 80) {
        const f = P.forward(new THREE.Vector3()); f.y = 0; f.normalize();
        const side = new THREE.Vector3(f.z, 0, -f.x);
        gh.pos = P.pos.clone().addScaledVector(f, 14).addScaledVector(side, 6);
        gh.pos.y = Math.min(-2, P.pos.y + 1);
        gh.size = P.size * 2.4;
        gh.state = 'drift'; gh.t = 0;
        N.clear(); N.mesh.visible = true; N.mesh.position.copy(gh.pos); N.mesh.scale.setScalar(gh.size);
        G.ui.banner('A ghost net', 'Abandoned fishing gear drifts toward you. Get away, or break free');
        G.audio.swell();
      }
      return;
    }
    if (gh.state === 'drift') {
      G.parts.way.hush(); // (while it comes at her no new place is named: that would be the first thing she sees when she is free again)
      const to = P.pos.clone().sub(gh.pos);
      const d = to.length();
      gh.pos.addScaledVector(to.normalize(), Math.min(d, 4.2 * dt));
      const has = d < P.size * 0.7 + gh.size * 0.55 && P.alive;
      if (has && G.parts.comb.shield('net')) { gh.state = 'leaving'; gh.t = 0; G.audio.dash(); } // (it closes round her shell, or round nothing: whatever grabs her, she was told)
      else if (has) {
        gh.state = 'caught'; gh.taps = 0; gh.t = 0; N.tug();
        P.entangled = { ghost: true };
        G.stats.nets++;
        G.audio.hurt();
        G.ui.toast('Tangled in a ghost net! Break free before your air runs out', 'bad');
      } else if (gh.t > 28 || d > 90) {
        gh.state = 'leaving'; gh.t = 0;
        G.ui.toast('You slipped past the ghost net', 'good');
      }
    } else if (gh.state === 'caught' && !P.alive) {
      gh.state = 'leaving'; gh.t = 0; P.entangled = null; G.ui.prompt(''); // (she is lost: it sinks away empty, and nobody is asked to tap any more)
    } else if (gh.state === 'caught') {
      gh.pos.lerp(P.pos, 1 - Math.exp(-6 * dt));
      gh.size = P.size * 1.15; // (what it is once it has let go of her)
      P.breath = Math.max(0, P.breath - dt * 0.07);
      G.ui.prompt('Tap Space to break free');
      const freedG = G.coop.takeRescue();
      if (G.input.action || freedG) {
        gh.taps += freedG ? 10 : 1; const snap = gh.taps === 4 || gh.taps === 7; // (twice a strand gives: heard, seen, and felt)
        G.rig.shake(snap ? 0.22 : 0.12); N.tug();
        G.particles.bubbles.burst(P.pos, snap ? 14 : 6, snap ? 2.2 : 1.5, 0.8, 0.08);
        G.audio.dig(); if (snap && G.audio.ctx) G.audio.tone(G.audio.now, 'triangle', 420, 130, 0.12, 0.16);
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
      N.adrift(dt, G);
      N.mat.uniforms.uA.value = Math.max(0, 1 - gh.t / 8);
      if (gh.t > 8) { gh.state = 'done'; N.mesh.visible = false; }
    }
    if (gh.state !== 'done') {
      N.pose(dt, { pos: gh.state === 'drift' ? gh.pos : null, size: gh.size, on: gh.state === 'caught' ? P.model.group : null, tear: Math.min(1, gh.taps / 10) });
    }
  }

  onDeath() {
    const G = this.game, P = G.player;
    P.entangled = null; G.ui.prompt(''); // ("Stuck?" in the menu has let go of her already, and the words are still there)
    if (this.ghost.state === 'caught') { this.ghost.state = 'leaving'; this.ghost.t = 0; }
    const zi = zoneIndexAt(P.pos.z, P.pos.y);
    const spots = [[0, -5, -95], [0, -5, -110], [0, -10, -440], [0, -18, -740], [0, -40, -1070]];
    const sp = spots[zi];
    G.respawnAt(new THREE.Vector3(sp[0], Math.max(sp[1], groundHeight(sp[0], sp[2]) + 3), sp[2]), Math.PI);
  }

  exit() {
    const G = this.game;
    G.player.depthLimit = -1e9; G.food.worth = G.food.held = null; delete G.grow; G.currents.asked = -1; G.player.safe = false; if (G.coop && G.coop.partner) G.coop.partner.safe = false;
    G.ui.compass(null);
    if (G.ghostNet) G.ghostNet.mesh.visible = false;
    G.player.entangled = null; this.meet.exit();
  }
}
