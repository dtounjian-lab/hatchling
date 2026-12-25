// Today's outing: a free day at sea as a grown turtle. It sits after the eight chapters of a life
// (index TODAY) so the room, the shared world and the camera treat it as a place like any other, but it
// is not one of them: no growth gates, nothing that can end it, and nothing of a life is changed by it
// (the life's tally is put back as it was on the way out).
import * as THREE from 'three';
import { Chapter } from '../chapters/base.js';
import { groundHeight, zoneIndexAt } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { dietGuide } from '../species.js';
import { dateLabel, dayNumber, hash } from './day.js';

const START = [6, -128]; // over the first ledge, looking out to sea
const MOODS = ['reef', 'reef', 'kelp', 'open', 'deep'];

export class Outing extends Chapter {
  static meta = { num: 'Today', title: 'A day at sea', sub: 'Three small things to do, in any order. No hurry', mood: 'reef' };

  enter() {
    const G = this.game, P = G.player, T = G.today, who = G.coop.partner;
    const day = T.outingDay || T.day;
    this.ready = false;
    // a life's tally is not this outing's to change
    this.stats = { ...G.stats };
    G.crowd.clear(); G.eggs.clear();
    G.boats.setVisible(false); G.nets.setVisible(false);
    G.atmos.interior = 0; G.atmos.sunset = false; G.godrayBoost = 0;
    G.rig.noClip = false; G.rig.view = 'third'; G.rig.override = null; G.lookFree = false;
    if (G.hunt && G.hunt.state !== 'idle') G.hunt.reset();
    // the hour, the clouds and the moon there really are over Casey Key (florida.js). For a game, or with ?old: a good hour of a
    // summer's day, a different one each date, and the sky that date drew
    const n = dayNumber(day), F = T.florida, N = G.net, seed = hash(n * 31 + 7);
    if (T.inRoom && T.partnerIn && N.shared.fl) F.adopt(N.shared.fl); // (the one who was here first has the sky: the other comes under it)
    else if (N.active) N.setShared({ fl: F.say() });
    if (T.playNext) T.goodLight(n); else F.set(seed);
    // a grown turtle of her species, at the surface over the reef
    P.growth = 1; P.eggs = false; P.visible = true; P.lockAnim = null; P.displayScale = 1; P.digging = false;
    P.model.setGlow && P.model.setGlow(0);
    P.alive = true; P.health = P.maxHealth; P.breath = 1; P.entangled = null; P.grabbed = false; P.slowT = 0; P.invuln = 2;
    P.control = true; P.auto = { forward: false };
    P.canBreach = true;
    P.depthLimit = -96;
    // (the whole shelf, out to where it drops away: the escarpment and its anglerfish are another story)
    P.bounds = { minX: -215, maxX: 215, minZ: -1035, maxZ: -40 };
    let x = START[0], z = START[1], yaw = Math.PI;
    if (who && who.visible && T.partnerIn && who.mode === 'swim' && who.pos.z < -40) { x = who.pos.x + (G.net.slot ? 1 : -1) * (P.size * 1.2); z = who.pos.z; yaw = who.yaw; }
    P.placeAt(new THREE.Vector3(x, surfaceHeight(x, z, G.time) - P.size * 0.14, z), yaw, 'swim');
    if (who && who.visible && T.partnerIn && who.mode === 'swim' && who.pos.z < -40) P.pos.y = Math.min(P.pos.y, who.pos.y);
    P.aimPitch = 0.02;
    G.rig.snap(P);
    G.food.layPlastic(seed); // (another set of places every day)
    Object.assign(G.sys, { food: true, shells: false, sharks: false, currents: true });
    G.hud({ meters: true, growth: false, diet: false });
    G.ui.setChapter(`${F.night ? 'Tonight' : 'Today'}  ·  ${dateLabel(day)}`);
    G.ui.prompt(''); G.ui.hold(null); G.ui.compass(null); G.ui.harmony(null); G.ui.warn(0);
    G.ui.tips(`${F.night ? '' : '<b>Tab</b> the next thing to do<br><b>E</b> bite a strand, plant a cutting<br>'}<b>T</b> play a game<br><b>P</b> the camera<br><b>Esc</b> pause, and the way back to the beach`);
    this.tipT = 22;
    this.foodT = 0;
    T.beginOuting();
    if (T.magic) T.magic.enter({ night: F.night, ms: F.at, day }); // [magic]
    this.ready = true;
    // [play] a game picked on the title screen: everything is dark already, so it is set out here and now
    const next = T.playNext; T.playNext = null;
    if (next && G.play) { G.play.prepare({ ...next, wait: true }); return; }
    (async () => {
      G.showCard({ num: `${F.night ? 'Tonight' : 'Today'}  ·  ${dateLabel(day)}`, title: F.night ? 'A night at sea' : Outing.meta.title, sub: F.line() || Outing.meta.sub });
      await G.sleep(0.5);
      if (T.ledBy && G.chapter === this) { G.ui.toast(`${T.ledBy} leads the way`, 'good'); T.ledBy = null; }
    })();
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player, T = G.today;
    if (!this.ready) return;
    T.florida.update(dt);
    // nothing out here can end the day: a bump or a mouthful of plastic costs a moment, never a life
    if (P.health < P.maxHealth * 0.35) P.health = P.maxHealth * 0.35;
    if (!P.alive) { P.alive = true; P.control = true; }
    if (P.breath < 0.06 && !(G.hunt && G.hunt.inside)) P.breath = 0.06;
    G.mood = MOODS[zoneIndexAt(P.pos.z, P.pos.y)] || 'reef';
    if (this.tipT > 0) { this.tipT -= dt; if (this.tipT <= 0) G.ui.tips(''); }
    // her own food keeps turning up near her, as it does while she grows up
    this.foodT -= dt;
    if (this.foodT <= 0 && P.mode === 'swim') {
      this.foodT = 0.6;
      const zid = ['reef', 'reef', 'kelp', 'open', 'deep'][zoneIndexAt(P.pos.z, P.pos.y)];
      G.food.ensureNear(P, dietGuide(G.species, 1).full, zid, 6);
    }
    if (G.play && G.play.on) { if (this.tipT > 0) { this.tipT = 0; } G.play.update(dt); return; } // [play]
    T.updateOuting(dt);
    if (T.magic) T.magic.update(dt); // [magic]
  }

  // (it cannot happen; if it ever does, she is simply at the surface again)
  onDeath() {
    const G = this.game, P = G.player;
    G.respawnAt(new THREE.Vector3(P.pos.x, Math.min(-1.5, Math.max(groundHeight(P.pos.x, P.pos.z) + 3, P.pos.y + 4)), P.pos.z), P.yaw);
  }

  exit() {
    const G = this.game, P = G.player;
    if (G.play) { G.play.leaving = true; G.play.leave(true); G.play.leaving = false; } // [play]
    if (G.today.magic) G.today.magic.leave(); // [magic]
    G.today.endOuting(); G.today.florida.leave();
    G.ui.compass(null); G.ui.prompt(''); G.ui.hold(null); G.ui.tips('');
    P.bounds = null; P.depthLimit = -1e9; P.entangled = null;
    G.crowd.clear();
    if (G.hunt && G.hunt.state !== 'idle') G.hunt.reset();
    // the life's own numbers, exactly as they were
    for (const k of Object.keys(G.stats)) delete G.stats[k];
    Object.assign(G.stats, this.stats);
  }
}
