// Chapter id 7, Nesting: up the beach, the nest, the eggs, and the finale.
import * as THREE from 'three';
import { Chapter, updateRunner, spawnSibling } from './base.js';
import { groundHeight, beachY, WORLD } from '../world/terrain.js';
import { SITES, clutchOf } from '../lineage.js';
import { rand, clamp, lerp, smoothstep, dampAngle, wrapAngle, TAU } from '../core/util.js';
import { SPECIES } from '../species.js';
import { TUNE } from '../tuning.js';

const NEST = WORLD.nest;
// ============================================================== VIII Nesting
const _site = new THREE.Vector3();
export class Nesting extends Chapter {
  static meta = { title: 'Nesting', sub: 'Back to the sand of Casey Key, where it all began', mood: 'nest' };

  enter() {
    const G = this.game, P = G.player;
    // the 30th of June, two hours after sunset: a golden moon over the dunes, and she crawls up the beach toward it
    G.setLight('nesting');
    G.setSky('moonrise');
    G.sys.food = false; G.sys.shells = 'land'; G.sys.sharks = false; G.sys.currents = false;
    G.boats.setVisible(false); G.nets.setVisible(false);
    G.crowd.clear();
    G.eggs.clear();
    P.growth = 1;
    P.eggs = true;
    P.model.setGlow(0.35);
    P.visible = true;
    P.control = true;
    P.placeAt(new THREE.Vector3(NEST.x + 13, 0, 5), -0.24, 'land');
    P.pos.y = groundHeight(P.pos.x, P.pos.z);
    P.bounds = { minX: -45, maxX: 45, minZ: -2, maxZ: 66 };
    P.health = P.maxHealth;
    G.rig.override = null;
    G.rig.snap(P);
    G.beach.shimmer.visible = true;
    G.beach.shimmerMat.uniforms.uA.value = 0;
    G.beach.pit.visible = false;
    // (nesting season on Casey Key: the porch lights are off for the turtles)
    for (const l of G.beach.lures) G.beach.setLure(l, false);
    // (no stakes yet: the volunteers mark her nest after she has gone)
    if (G.landmarks && G.landmarks.stakes) G.landmarks.stakes.visible = false;
    G.hud({ meters: false, growth: false, diet: false });
    G.ui.compass(null);
    G.ui.setObjective('Return to the sand where you were born');
    G.ui.tips('<b>W A S D</b> or <b>arrows</b> crawl<br>Follow the shimmer');
    this.stage = 'crawl';
    this.prog = 0;
    this.eggCount = 0;
    this.digSound = 0;
    // two places to nest, a few body lengths apart: the dune foot and the open beach. One of them is where
    // she was born. Where she digs decides her daughters' first run (lineage.js).
    const natal = Math.abs(NEST.z - SITES.beach.z) < 1 ? 'beach' : 'dunes', other = natal === 'beach' ? 'dunes' : 'beach';
    this.sites = [{ id: natal, x: NEST.x, z: NEST.z }, { id: other, x: NEST.x + (other === 'beach' ? -11 : 11), z: SITES[other].z }];
    this.shimmer2 = G.cast.shimmer2(); // (made behind the title: flow/cast.js)
    this.shimmer2.position.set(this.sites[1].x, groundHeight(this.sites[1].x, this.sites[1].z), this.sites[1].z);
    this.site = null;
    this.siteTip = 0;
    G.showCard(Nesting.meta);
    G.eggs.mesh.material.color.setHex(0xfff6e4); // (fresh laid, white and wet: in the color they have down in the nest they were bubbles of moonlit sand)
  }

  next() {
    const P = this.game.player, s = this.stage;
    if (s === 'crawl') { let to = this.sites[0]; for (const q of this.sites) if (Math.hypot(q.x - P.pos.x, q.z - P.pos.z) < Math.hypot(to.x - P.pos.x, to.z - P.pos.z)) to = q; return { key: 'to' + to.id, at: to, label: to.id === 'dunes' ? 'By the dunes' : 'The open beach', step: 2, after: 20, say: 'Crawl with <b>W</b> to one of the two lights<br>She digs where she stops' }; }
    return s === 'dig' || s === 'lay' || s === 'cover' ? { key: s, prog: this.prog, grain: 0.05, after: 14, say: 'Hold the <b>Space</b> bar down<br>until the ring is full' } : null;
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player, I = G.input;
    if (this.leaving !== null && this.leaving !== undefined) {
      // she turns and crawls down to the water, and when the nights begin to fly she is as quick as they are
      this.leaving += dt; P.aimYaw = dampAngle(P.aimYaw, Math.PI, 2.4, dt); P.aimPitch = 0;
      if (this.hurry) { P.pos.z -= dt * 9 * this.hurry; P.pos.y = groundHeight(P.pos.x, P.pos.z); }
      if (P.pos.z < 1) this.gone();
    }
    if (this.shot) {
      const Q = this.shot, o = this.lens; Q.t += dt; const k = smoothstep(0, 2.6, Q.t);
      o.pos.copy(Q.far.pos).lerp(Q.near.pos, Q.k); o.look.copy(Q.far.look).lerp(Q.near.look, Q.k); if (k < 1) { o.pos.lerpVectors(Q.a.pos, o.pos, k); o.look.lerpVectors(Q.a.look, o.look, k); } o.fov = lerp(Q.a.fov, 54, k);
      o.pos.y = Math.max(o.pos.y, groundHeight(o.pos.x, o.pos.z) + 0.5); G.rig.pos.copy(o.pos); G.rig.look.copy(o.look);
    }
    const sm = G.beach.shimmerMat.uniforms.uA;
    sm.value = Math.min(1, sm.value + dt * 0.3) * (this.stage === 'crawl' ? 1 : Math.max(0, sm.value - dt));
    let d = 1e9, near = this.sites[0];
    for (const st of this.sites) { const ds = Math.hypot(P.pos.x - st.x, P.pos.z - st.z); if (ds < d) { d = ds; near = st; } }
    const held = I.actionHeld;
    if (this.shimmer2) this.shimmer2.visible = this.stage === 'crawl';
    if (this.stage === 'crawl') this.nameSites(); else if (this.tags && this.tags.length) this.unname();
    if (this.stage === 'crawl') {
      // (two of them, one place: she goes round the other one, not through her while she lays)
      const Q = G.coop && G.coop.partner;
      if (Q && Q.visible && P.mode === 'land') { const dx = P.pos.x - Q.pos.x, dz = P.pos.z - Q.pos.z, l = Math.hypot(dx, dz) || 1, m = P.size * 1.15; if (l < m) { const k = ((m - l) / l) * Math.min(1, dt * 7); P.pos.x += dx * k; P.pos.z += dz * k; } }
      // once she is up the beach, say what the two shimmers mean
      if (!this.siteTip && P.pos.z > 20) {
        this.siteTip = 1;
        G.ui.setObjective('Choose where to nest');
        G.ui.tips('<b>By the dunes</b> every egg stays dry, but her hatchlings crawl far<br><b>On the open beach</b> a short dash to the sea, but the tide may take some');
      }
      if (d < 2.4) {
        this.site = near;
        G.stats.site = near.id;
        this.stage = 'dig';
        // she turns to the dunes as she settles. (And she stays: what had taken her over the last yards of the swim home was
        // still set to "go on", and with the keys out of the player's hands she crawled off, out of the picture, before the nest was begun)
        P.auto = { forward: false }; P.landSpeed *= 0.3;
        const f = new THREE.Vector3(Math.sin(this.faces = clamp(wrapAngle(P.yaw), -0.7, 0.7)), 0, Math.cos(this.faces));
        // (from the side where nothing stands between: a deck chair filled the picture)
        const S = P.size, clear = (s) => { let c = 0; for (const o of G.obstacles) { if (!o.h) continue; const x = P.pos.x + f.z * s * S * 1.5 - f.x * S * 2, z = P.pos.z - f.x * s * S * 1.5 - f.z * S * 2; c += Math.max(0, 3 + o.r - Math.hypot(o.x - x, o.z - z)) + Math.max(0, 3 + o.r - Math.hypot(o.x - (P.pos.x + f.x * S * 2 - f.z * s * S * 2), o.z - (P.pos.z + f.z * S * 2 + f.x * s * S * 2))); } return c; };
        const side = new THREE.Vector3(f.z, 0, -f.x).multiplyScalar(clear(1) <= clear(-1) ? 1 : -1);
        const at = P.pos.clone(); at.y = groundHeight(at.x, at.z) + S * 0.12;
        const pit = at.clone().addScaledVector(f, -S * 0.55);
        // low and close behind her shoulder: the pit, her working flippers, the dunes and the sky beyond
        G.rig.override = { pos: at.clone().addScaledVector(side, S * 1.5).addScaledVector(f, -S * 2.0).add(new THREE.Vector3(0, S * 0.62, 0)), look: pit.clone().add(new THREE.Vector3(0, -S * 0.22, 0)).addScaledVector(f, S * 0.5), fov: 46, follow: 1.5, lambda: 1.2 };
        P.control = false;
        G.ui.setObjective('Dig a nest in the warm sand');
        G.ui.prompt('Hold Space to dig');
        G.ui.tips('');
        G.audio.chime();
      }
    } else if (this.stage === 'dig' || this.stage === 'lay' || this.stage === 'cover') {
      P.digging = held || this.stage === 'lay';
      P.yaw = P.aimYaw = dampAngle(P.yaw, this.faces, 2.2, dt);
      const dur = { dig: 4.5, lay: 6, cover: 3.2 }[this.stage];
      if (held) this.prog = Math.min(1, this.prog + dt / dur);
      G.ui.hold(this.prog);
      const behind = P.pos.clone().addScaledVector(P.forward(), -P.size * 0.55);
      behind.y = groundHeight(behind.x, behind.z);
      if (this.stage === 'dig') {
        // the sand itself gives way: a body pit under her, and behind it the egg chamber her rear flippers scoop
        this.pitT = (this.pitT || 0) - dt;
        if (held && this.pitT <= 0 && G.tracks && G.tracks.pit) {
          this.pitT = 0.25;
          G.tracks.pit(P.pos.x, P.pos.z, P.size * 0.95, 0.12 + 0.2 * this.prog, 0.5);
          G.tracks.pit(behind.x, behind.z, P.size * (0.2 + 0.24 * this.prog), 0.25 + 0.7 * this.prog, 0.7);
        }
      }
      if (held) {
        this.digSound -= dt;
        if (this.digSound <= 0) {
          this.digSound = 0.4;
          if (this.stage !== 'lay') {
            G.audio.dig();
            G.particles.sand.burst(behind.clone().add(new THREE.Vector3(0, 0.2, 0)), 16, 3, 0.9, 0.12, null, 2);
          }
        }
        if (this.stage === 'lay') {
          const target = Math.floor(this.prog * 108);
          while (this.eggCount < target) {
            this.eggCount++;
            if (this.eggCount % 3 === 0) {
              // (they lie in the hole as they fall: a round of them, more on top of those. Strewn about over it they hung in the air)
              const k = this.eggCount / 3 - 1, lay = k < 19 ? 0 : k < 31 ? 1 : 2, j = k - [0, 19, 31][lay], ring = j < 1 ? 0 : j < 7 ? 1 : 2, a = ring === 2 ? ((j - 7) / 12) * TAU * (lay ? 2.4 : 1) : (j / 6) * TAU + lay * 0.5;
              const q = ring * 0.185 * (1 - 0.12 * lay), x = behind.x + Math.cos(a) * q + rand(-0.02, 0.02), z = behind.z + Math.sin(a) * q + rand(-0.02, 0.02);
              G.eggs.add(new THREE.Vector3(x, beachY(behind.x, behind.z) + 0.03 + lay * 0.145 + rand(-0.015, 0.015), z), 0.1);
            }
            if (this.eggCount % 4 === 0) G.audio.egg();
          }
          G.ui.prompt(`Hold Space to lay your eggs  ·  ${this.eggCount}`);
          G.eggs.sync(G.time);
        }
        if (this.stage === 'cover') {
          for (const e of G.eggs.list) if (e.on) e.pos.y -= (dt / dur) * (held ? 1.2 : 0); // (under the sand when the ring is full: they were still in plain view)
          G.eggs.sync(G.time);
        }
      }
      if (this.prog >= 1) {
        this.prog = 0;
        if (this.stage === 'dig') { this.stage = 'lay'; G.ui.setObjective('Lay the next generation'); G.ui.prompt('Hold Space to lay your eggs'); P.model.setGlow(0.9); }
        else if (this.stage === 'lay') { this.stage = 'cover'; G.stats.eggs = this.eggCount; G.ui.setObjective('Cover and hide the nest'); G.ui.prompt('Hold Space to cover the nest'); P.model.setGlow(0); P.eggs = false; }
        else { this.stage = 'closed'; this.waitT = 0; G.ui.prompt(''); G.ui.hold(null); P.digging = false; }
      }
    }
    if (this.stage === 'closed') {
      // (for two: the last wave hatches when both nests are closed. Whoever was first ended the other one's life in the middle of her way up the beach)
      const Q = G.coop && G.coop.world.nestOpen(this.waitT);
      if (!Q) { this.stage = 'done'; G.ui.tips(''); this.finale(); }
      else { if (!this.waitT) { G.ui.setObjective('Her nest is safe'); G.ui.tips(`Waiting for ${Q.name} to finish hers`); } this.waitT += dt; }
    }
    for (const a of G.crowd.agents) if (a.active) updateRunner(a, dt, G.time, G.obstacles);
    if (this.stage === 'finale') {
      // follow the wave of hatchlings to the sea
      const act = G.crowd.agents.filter((a) => a.active);
      if (act.length) {
        const c = new THREE.Vector3();
        for (const a of act) c.add(a.pos);
        c.divideScalar(act.length);
        const o = this.lens;
        o.look.lerp(c.clone().add(new THREE.Vector3(0, 0.3, -2)), 1 - Math.exp(-1.5 * dt));
        o.pos.lerp(new THREE.Vector3(c.x + 2.5, c.y + 1.6, c.z + 3.8), 1 - Math.exp(-0.6 * dt));
      }
      for (const a of act) if (a.state === 'swim' && !a.data.counted) { a.data.counted = true; G.stats.finaleSaved++; }
    }
  }

  // which light is which: its name over each, once she is up the beach
  nameSites() {
    const G = this.game, on = this.stage === 'crawl' && this.siteTip && G.state === 'play';
    this.tags ||= this.sites.map((s) => { const d = document.createElement('div'); d.className = 'coop-pop key-tag site-tag'; d.textContent = s.id === 'dunes' ? 'By the dunes' : 'On the open beach'; document.body.appendChild(d); return d; });
    this.sites.forEach((s, i) => {
      const v = _site.set(s.x, groundHeight(s.x, s.z) + 2.1, s.z), t = this.tags[i]; v.project(G.camera);
      t.style.opacity = on && v.z < 1 && Math.abs(v.x) < 0.97 ? '1' : '0'; // (behind her: none)
      t.style.transform = `translate(${((v.x + 1) / 2) * innerWidth}px, ${Math.max(90, ((1 - v.y) / 2) * innerHeight)}px) translate(-50%, -100%)`;
    });
  }
  unname() { for (const t of this.tags || []) t.remove(); this.tags = []; }

  // Her nest is closed. She turns round and goes back to the sea, and sixty nights go by over the smooth sand in one picture: the moon goes
  // down, a day passes, and before the next dawn the sand stirs. (There are stakes round the nest when that first night is over)
  async finale() {
    const G = this.game, P = G.player;
    P.control = false; P.digging = false; P.mode = 'land';
    G.stats.nested = true;
    G.ui.tips(''); G.ui.setObjective(''); G.ui.prompt(''); G.ui.hold(null);
    const sx = this.site ? this.site.x : NEST.x, sz = this.site ? this.site.z : NEST.z;
    const c = new THREE.Vector3(sx, groundHeight(sx, sz), sz), S = P.size;
    // the lens draws back to the land side of the nest, low, with the way to the sea before it
    this.lens = G.rig.override = { pos: G.rig.pos.clone(), look: G.rig.look.clone(), fov: 54, follow: 60, lambda: 40 }; G.rig.blend = 1;
    this.shot = { t: 0, a: { pos: G.rig.pos.clone(), look: G.rig.look.clone(), fov: G.rig.fov }, far: { pos: c.clone().add(new THREE.Vector3(S * 1.5, S * 0.95, S * 2.5)), look: c.clone().add(new THREE.Vector3(-S * 0.3, S * 0.1, -S * 2.5)) }, near: { pos: c.clone().add(new THREE.Vector3(2.2, 1.3, 2.8)), look: c.clone().add(new THREE.Vector3(0, 0.2, -1.5)) }, k: 0 };
    this.leaving = 0; P.auto = { forward: true };
    G.skyfx.hold(); G.setSky('dawn'); document.body.classList.add('passing'); G.ui.hush = true; // (what lies on the sand is not told of now)
    const marks = () => {
      G.eggs.clear(); G.beach.pit.visible = false; G.beach.shimmer.visible = false; G.tracks.clear(); G.skyfx.release();
      // (the volunteers stake the nest wherever she left it)
      const L = G.landmarks && G.landmarks.stakes; if (L) { L.position.set(sx - NEST.x, c.y - groundHeight(NEST.x, NEST.z), sz - NEST.z); L.visible = true; }
    };
    G.later(2.4, () => G.ui.line('Sixty nights later', 4200));
    // the 28th of August again: the same setting moon she hatched under. (In a room the leading window's clock goes on from there)
    await new Promise((done) => {
      const R = G.passage.runSky('finale', TUNE.pass.nights, { nights: 2, always: true, delay: 2.4, night: marks, done, each: (k) => { this.shot.k = smoothstep(0.35, 1, k); this.hurry = smoothstep(0, 0.12, k); } });
      if (!R) done();
    });
    if (G.chapter !== this) return;
    this.gone(); this.stage = 'finale'; this.shot = null;
    this.lens.follow = 2; G.rig.override = this.lens;
    G.audio.intensity = 0.8;
    // the sand stirs, then they erupt
    for (let k = 0; k < 14; k++) {
      G.particles.sand.burst(c.clone().add(new THREE.Vector3(rand(-0.6, 0.6), 0.05, rand(-0.6, 0.6))), 6, 1.2, 0.7, 0.05, null, 1);
      await G.sleep(0.12);
    }
    const n = clutchOf((this.site && this.site.id) || G.stats.site || 'dunes', G.stats.plastic);
    for (let i = 0; i < n; i++) {
      const p = c.clone().add(new THREE.Vector3(rand(-0.7, 0.7), 0, rand(-0.7, 0.7)));
      const a = spawnSibling(G.crowd, G.species, p, rand(0, 0.6));
      if (a) { a.data.speed = rand(2.8, 3.8); G.stats.hatchlings = (G.stats.hatchlings || 0) + 1; }
      if (i % 6 === 0) { G.particles.sand.burst(p, 8, 1.5, 0.6, 0.05, null, 1.2); G.audio.chirp(); }
      await G.sleep(0.07);
    }
    G.ui.setObjective('');
    await G.sleep(14);
    G.audio.chime();
    await G.ui.line('And so the ocean begins again', 3600);
    // (no dark before the end either: the lens rises slowly over the water, and her life is told in front of it)
    const o = this.lens; o.pos = o.pos.clone().add(new THREE.Vector3(0, 2.6, 3)); o.look = o.look.clone().add(new THREE.Vector3(0, 0.9, -8)); o.follow = 0.35;
    if (G.chapter === this) { this.stage = 'told'; await G.sleep(1.2); document.body.classList.remove('passing'); G.ui.hush = false; G.finish(); }
  }

  // she is in the water, and not seen again
  gone() { const P = this.game.player; P.visible = false; P.mode = 'locked'; P.auto = { forward: false }; this.leaving = null; }

  exit() {
    const G = this.game;
    document.body.classList.remove('passing'); if (this.lens) G.ui.hush = false; G.skyfx.release(); G.passage.sky = null; G.player.bounds = null; G.eggs.mesh.material.color.setHex(0xb9ad94);
    this.unname();
    if (this.shimmer2) { this.shimmer2.visible = false; this.shimmer2 = null; }
    if (G.landmarks && G.landmarks.stakes) G.landmarks.stakes.position.set(0, 0, 0);
  }
}

export { SPECIES, lerp, smoothstep };
