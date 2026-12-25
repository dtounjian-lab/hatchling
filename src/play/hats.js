// Hats. Nobody chooses one: a prank in a bottle or a grumpy octopus puts it on your head, and there it stays until tomorrow,
// in the other window and in every game too. Kept by game.home as "hat.<name>" -> { id, day, why }.
//
//   H = game.hats
//   H.list                      { id, name, tall, round, shiny }: three things that can be true of a hat, no two hats alike in all of them and color
//   H.make(id)                  a THREE.Group, about as wide as a head (1 across), its rim on y = 0
//   H.wear(slot, id, why)       on that player's head until tomorrow (slot as in play; alone: 0). Null takes it off
//   H.on(slot)                  what that one wears now, or null
import * as THREE from 'three';
import { part, weld, lathe, toyMaterial } from './treasures.js';

export const HATS = [
  { id: 'cone', name: 'Traffic cone', tall: 1, round: 0, shiny: 0 },
  { id: 'party', name: 'Party hat', tall: 1, round: 0, shiny: 1 },
  { id: 'lampshade', name: 'Lampshade', tall: 1, round: 1, shiny: 0 },
  { id: 'bucket', name: 'Tin bucket', tall: 1, round: 1, shiny: 1 },
  { id: 'kettle', name: 'Kettle', tall: 0, round: 1, shiny: 1 },
  { id: 'colander', name: 'Colander', tall: 0, round: 1, shiny: 1 },
  { id: 'propeller', name: 'Propeller cap', tall: 0, round: 1, shiny: 0 },
  { id: 'crown', name: 'Paper crown', tall: 0, round: 0, shiny: 1 },
  { id: 'sandwich', name: 'Cheese sandwich', tall: 0, round: 0, shiny: 0 },
  { id: 'plunger', name: 'Plunger', tall: 1, round: 1, shiny: 0 },
];
const BY = Object.fromEntries(HATS.map((h) => [h.id, h]));
const cyl = (a, b, h, seg = 20) => new THREE.CylinderGeometry(b, a, h, seg).translate(0, h / 2, 0);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const ring = (r, t, seg = 24) => new THREE.TorusGeometry(r, t, 7, seg).rotateX(Math.PI / 2);
const STRIPE = ['#e84a5f', '#f7c843', '#3fa7d6', '#59c08a'];

const BUILD = {
  cone: () => [part(box(1.08, 0.08, 1.08), '#e8621c', { rough: 0.7, at: [0, 0.04, 0] }), part(cyl(0.4, 0.07, 1.25, 24), (x, y) => ((y > 0.42 && y < 0.62) || (y > 0.82 && y < 0.96) ? '#f3f1ea' : '#ee6a1f'), { rough: 0.6, at: [0, 0.08, 0] })],
  party: () => [part(new THREE.ConeGeometry(0.42, 1.1, 24, 12).translate(0, 0.55, 0), (x, y, z) => STRIPE[(((Math.floor((Math.atan2(z, x) / 6.2832) * 8 + y * 5) % 4) + 4) % 4)], { rough: 0.28, metal: 0.25 }), part(new THREE.IcosahedronGeometry(0.13, 1), '#fff4d8', { rough: 0.9, at: [0, 1.13, 0] })],
  lampshade: () => [part(lathe([[0.62, 0], [0.63, 0.02], [0.4, 0.78], [0.385, 0.78], [0.6, 0.02]], 28), '#e8d3a2', { rough: 0.9, glow: 0.22 }), part(ring(0.62, 0.022, 28), '#a8743a', { at: [0, 0.01, 0] }), part(ring(0.39, 0.018), '#a8743a', { at: [0, 0.78, 0] }), ...Array.from({ length: 18 }, (_, i) => part(cyl(0.012, 0.02, 0.1, 5), '#a8743a', { at: [Math.cos(i * 0.349) * 0.62, -0.1, Math.sin(i * 0.349) * 0.62] }))],
  bucket: () => [part(lathe([[0.55, 0], [0.57, 0.02], [0.42, 0.86], [0, 0.88]], 26), '#b9c2c8', { rough: 0.26, metal: 0.75 }), part(ring(0.555, 0.03, 26), '#cfd6da', { rough: 0.22, metal: 0.8, at: [0, 0.02, 0] }), part(new THREE.TorusGeometry(0.53, 0.018, 6, 24, Math.PI), '#8d979d', { rough: 0.35, metal: 0.8, turn: [0.9, 0, 0], scale: [1, 0.75, 1], at: [0, 0.05, 0.02] })],
  kettle: () => [
    part(lathe([[0, 0], [0.42, 0], [0.5, 0.1], [0.5, 0.26], [0.36, 0.48], [0.2, 0.55], [0, 0.56]], 26), '#c4452e', { rough: 0.2, metal: 0.35 }), part(lathe([[0.2, 0.55], [0.17, 0.6], [0, 0.63]], 18), '#d25a41', { rough: 0.2, metal: 0.35 }), part(new THREE.SphereGeometry(0.055, 10, 8), '#1d1d20', { rough: 0.4, at: [0, 0.68, 0] }),
    part(cyl(0.09, 0.05, 0.42, 12), '#c4452e', { rough: 0.2, metal: 0.35, turn: [0, 0, -0.85], at: [0.4, 0.22, 0] }), part(new THREE.TorusGeometry(0.34, 0.035, 7, 20, Math.PI), '#1d1d20', { rough: 0.45, at: [0, 0.52, 0] })],
  colander: () => { const out = [part(new THREE.SphereGeometry(0.56, 26, 12, 0, 6.2832, 0, Math.PI / 2), (x, y, z) => '#cdd3d6', { rough: 0.24, metal: 0.8, scale: [1, 0.86, 1] }), part(ring(0.56, 0.035, 28), '#dfe4e6', { rough: 0.2, metal: 0.8 })]; for (let r = 0; r < 3; r++) for (let i = 0; i < 6 + r * 5; i++) { const a = (i / (6 + r * 5)) * 6.2832 + r, e = 1.18 - r * 0.32; out.push(part(new THREE.CircleGeometry(0.034, 8), '#20262a', { rough: 0.8, turn: [-e, 0, 0], at: [0, 0, 0] }).rotateY(a).translate(Math.sin(a) * Math.cos(e) * 0.566, Math.sin(e) * 0.566 * 0.865, Math.cos(a) * Math.cos(e) * 0.566)); } for (const s of [1, -1]) out.push(part(new THREE.TorusGeometry(0.12, 0.025, 6, 12, Math.PI), '#dfe4e6', { rough: 0.2, metal: 0.8, turn: [Math.PI / 2, 0, (s * -Math.PI) / 2], at: [s * 0.57, 0.01, 0] })); return out; },
  propeller: () => [part(new THREE.SphereGeometry(0.54, 24, 12, 0, 6.2832, 0, Math.PI / 2), (x, y, z) => STRIPE[Math.floor(((Math.atan2(z, x) + Math.PI) / 6.2832) * 7.99) % 4], { rough: 0.85, scale: [1, 0.8, 1] }), part(cyl(0.52, 0.5, 0.05, 24), '#e84a5f', { rough: 0.85, scale: [1, 1, 0.62], at: [0, 0, 0.5] }), part(cyl(0.02, 0.02, 0.16, 8), '#e9e5da', { at: [0, 0.42, 0] }), part(box(0.72, 0.022, 0.12), '#f7c843', { rough: 0.35, turn: [0.3, 0.5, 0], at: [0, 0.57, 0] })],
  crown: () => { const s = [], n = 9; for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832; s.push(part(new THREE.ConeGeometry(0.19, 0.3, 4, 1).scale(1, 1, 0.16), '#f2c230', { rough: 0.22, metal: 0.45, turn: [0, Math.PI / 2 - a, 0], at: [Math.cos(a) * 0.47, 0.4, Math.sin(a) * 0.47] })); s.push(part(new THREE.SphereGeometry(0.045, 8, 6), i % 2 ? '#d8385a' : '#3fa7d6', { rough: 0.15, at: [Math.cos(a) * 0.5, 0.14, Math.sin(a) * 0.5] })); } return [part(new THREE.CylinderGeometry(0.49, 0.47, 0.28, 36, 1, true).translate(0, 0.14, 0), '#f2c230', { rough: 0.22, metal: 0.45 }), part(new THREE.CylinderGeometry(0.45, 0.43, 0.28, 36, 1, true).scale(-1, 1, 1).translate(0, 0.14, 0), '#c9981c', { rough: 0.4 }), ...s]; },
  sandwich: () => { const tri = (h, k = 1) => { const s = new THREE.Shape(); s.moveTo(-0.56 * k, -0.3 * k); s.lineTo(0.56 * k, -0.3 * k); s.lineTo(0, 0.56 * k); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.02, bevelSegments: 2 }).rotateX(-Math.PI / 2); }; return [part(tri(0.12), '#e3bb7a', { rough: 0.95, at: [0, 0.02, 0] }), part(tri(0.03, 1.08), '#5fae46', { rough: 0.7, at: [0, 0.17, 0] }), part(tri(0.05, 1.03), '#f6b52c', { rough: 0.45, at: [0, 0.21, 0] }), part(tri(0.12), '#e8c287', { rough: 0.95, at: [0, 0.29, 0] })]; },
  plunger: () => [part(lathe([[0.5, 0], [0.52, 0.04], [0.42, 0.26], [0.2, 0.36], [0.1, 0.42], [0, 0.43]], 24), '#b5322a', { rough: 0.5 }), part(cyl(0.055, 0.05, 1.15, 12), '#caa06a', { rough: 0.75, at: [0, 0.4, 0] })],
};

const today = () => new Date().toLocaleDateString('en-CA');
const _ray = new THREE.Raycaster(), _o = new THREE.Vector3(), _d = new THREE.Vector3(0, -1, 0);
const SEAT = new Map(); // head shape -> how high the hat sits, in the head's own unit space
const BACK = -0.22, SIZE = 0.98; // how far behind the middle of the head it sits, and how wide it is against the head

export class Hats {
  constructor(game) {
    this.game = game; game.hats = this;
    this.list = HATS;
    this.geo = {};
    for (const h of HATS) this.geo[h.id] = weld(BUILD[h.id]());
    this.bank = new THREE.Group(); this.bank.visible = false; this.bank.name = 'hats'; game.scene.add(this.bank);
    this.bank.add(this.make('cone'));
    this.t = 0; this.worn = new Map(); // model -> { id, node }
  }
  def(id) { return BY[id]; }
  make(id) { const g = new THREE.Group(), m = new THREE.Mesh(this.geo[id] || this.geo.cone, toyMaterial()); m.receiveShadow = true; m.castShadow = true; m.frustumCulled = false; g.add(m); g.name = 'hat:' + id; return g; }

  key(slot) {
    const G = this.game, mine = !G.coop.partner || slot === G.net.slot, el = document.getElementById('turtleName');
    const n = mine ? G.turtleName || (el && el.value) || '' : G.coop.partner.name;
    return 'hat.' + (String(n).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'her');
  }
  on(slot) { const r = this.game.home.get(this.key(slot)); return r && r.day === today() && BY[r.id] ? r : null; }
  wear(slot, id, why = '') { this.game.home.set(this.key(slot), id ? { id, day: today(), why: String(why).slice(0, 60) } : null); }

  // on the crown of the head, wherever that is for this kind of turtle at this age
  seat(M) {
    const geo = M.head.geometry;
    if (!SEAT.has(geo)) {
      const probe = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      probe.updateMatrixWorld(); _ray.set(_o.set(0, 4, BACK), _d); const h = _ray.intersectObject(probe)[0];
      geo.computeBoundingBox(); SEAT.set(geo, { y: h ? h.point.y : 0.8, w: geo.boundingBox.max.x - geo.boundingBox.min.x });
    }
    return SEAT.get(geo);
  }
  dress(model, id) {
    if (!model || !model.headGroup) return;
    let w = this.worn.get(model);
    if ((w ? w.id : null) !== id) {
      if (w) { w.node.removeFromParent(); this.worn.delete(model); w = null; }
      if (id) { w = { id, node: this.make(id) }; model.headGroup.add(w.node); this.worn.set(model, w); }
    }
    if (!w) return;
    const s = this.seat(model), H = model.head, k = s.w * H.scale.x * SIZE;
    w.node.position.set(0, (s.y - 0.1) * H.scale.y + H.position.y, BACK * H.scale.z + H.position.z);
    w.node.scale.setScalar(k);
    // (it was never made for her: it rocks with every stroke)
    w.node.rotation.set(-0.12 + 0.05 * Math.sin(this.t * 2.1), 0, 0.1 + 0.06 * Math.sin(this.t * 1.7 + 1));
  }
  update(dt) {
    this.t += dt;
    const G = this.game, me = G.coop.partner ? G.net.slot : 0, a = this.on(me), o = G.coop.partner, b = o ? this.on(1 - me) : null;
    // (worn out at sea on their days together, not in the story of a life)
    const out = !!(G.today && G.today.inOuting) || G.state === 'title';
    this.dress(G.player.model, out && a ? a.id : null);
    if (o) this.dress(o.model, out && b ? b.id : null);
  }
}
