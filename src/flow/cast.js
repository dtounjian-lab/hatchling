// Whoever comes into her life later: made once behind the title with the rest of the sea, built and drawn there, and only shown when her
// part begins. A chapter borrows them in enter() and gives them back in exit(). Nothing here is a light.
import { TurtleModel } from '../player/turtleModel.js';
import { GhostNet } from '../creatures/hazards.js';
import { SPECIES } from '../species.js';
import { LightRings } from '../creatures/lightRings.js';
import { RiverRun } from '../creatures/riverRun.js';

export class Cast {
  constructor(game) { this.game = game; this.suitors = []; }

  load() {
    const G = this.game;
    for (let i = 0; i < 2; i++) this.home(this.suitor(i));
    this.home(this.ridley());
    this.rescueNet().mesh.visible = false;
    if (!G.ghostNet) { G.ghostNet = new GhostNet(G.scene); G.ghostNet.mesh.visible = false; } // (Growing Up looks for it here)
    this.shimmer2().visible = false;
    // [life] what the gathering and the dance are drawn with: rings of light, the river and its gates, and the nettles that hang in it
    this.rings = new LightRings(G.scene); this.river = new RiverRun(G.scene);
    const n = this.river.nettles; if (G.jellies) G.jellies.addSwarm({ kind: 'nettle', count: 7, center: [n.x, n.z], radius: 3.6, depth: [n.y - 3, n.y + 3], scale: [1.3, 2], seed: 4711 });
  }

  // one of the males who turn toward her: grown, of her own kind, with the long tail the males have
  suitor(i) {
    const G = this.game, sp = G.species;
    let m = this.suitors[i];
    if (!m) { m = this.suitors[i] = new TurtleModel(sp); G.scene.add(m.group); }
    if (m.species !== sp) m.setSpecies(sp);
    m.setMaturity(1);
    m.tail.scale.fromArray(m.rig.tail.s); m.tail.scale.z *= 2.2;
    m.group.visible = true;
    return m;
  }
  // the young Kemp's Ridley in the ghost net, on the way home
  ridley() {
    if (!this.kemps) { const m = (this.kemps = new TurtleModel(SPECIES.find((x) => x.id === 'kemps'))); m.setMaturity(0.35); m.group.scale.setScalar(1.1); this.game.scene.add(m.group); }
    this.kemps.group.visible = true;
    return this.kemps;
  }
  rescueNet() {
    if (!this.net) { this.net = new GhostNet(this.game.scene); this.net.mesh.scale.setScalar(2.2); }
    this.net.mesh.visible = true; this.net.mat.uniforms.uA.value = 1;
    return this.net;
  }
  // the light over the second place to nest
  shimmer2() {
    if (!this.shimmer) { this.shimmer = this.game.beach.shimmer.clone(); this.game.scene.add(this.shimmer); }
    this.shimmer.visible = true;
    return this.shimmer;
  }

  home(m) { if (m) m.group.visible = false; }
}
