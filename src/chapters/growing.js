// Chapter id 3, Growing Up.
import * as THREE from 'three';
import { Chapter } from './base.js';
import { groundHeight, ZONES, zoneIndexAt, siteMask, WRECK_SITE, TRENCH } from '../world/terrain.js';
import { brinkZ } from '../world/deepGround.js';
import { GhostNet } from '../creatures/hazards.js';
import { dietGuide } from '../species.js';
import { rand, clamp, wrapAngle } from '../core/util.js';
import { TUNE } from '../tuning.js';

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
  static meta = { title: 'Growing Up', sub: 'Eat. Grow. Go deeper', mood: 'reef' };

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
