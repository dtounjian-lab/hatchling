// Where a bottle may lie, how a place is known again, where a picture of it is taken from, and the sea's own ten.
//
// A clue has to mean the same thing in both windows, and the two of them may not run the same picture quality. The seabed,
// the reef's rock, the arch, the freighter and the garden are the same everywhere; corals, weed and fish are thinned on a
// slower machine. So only the first kind counts as something to know a place by.
import * as THREE from 'three';
import { groundHeight } from '../world/terrain.js';
import { resolve, clearLine } from '../world/colliders.js';
import { WRECK_SITE } from '../world/terrain.js';
import { BOTTLE as T } from './tune.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class BottleSea {
  constructor(game) {
    this.game = game;
    const R = game.reef, places = R.places || {};
    this.marks = [];
    for (const s of R.solids || []) {
      if (s.tag === 'arch') continue;
      const top = s.y + s.r - this.sand(s.x, s.z);
      if (top < T.tall) continue;
      this.marks.push({ x: s.x, y: s.y, z: s.z, r: s.r, top, name: s.tag === 'trench' ? 'the trench wall' : top > 2.4 ? 'the big rock' : 'the rock' });
    }
    if (places.arch) this.marks.push({ x: places.arch.x, y: this.sand(places.arch.x, places.arch.z) + 4, z: places.arch.z, r: 6, top: 9, name: 'the arch', big: true });
    this.wreck = { x: WRECK_SITE.x, y: WRECK_SITE.floor + 5, z: WRECK_SITE.z, r: 9, top: 14, name: 'the wreck', big: true };
    const g = game.garden && game.garden.site;
    this.garden = g ? { x: g.x, y: g.y + 0.4, z: g.z, r: 10.5, top: 1, name: 'your garden', big: true } : null;
    if (this.garden) this.marks.push(this.garden);
  }
  // the seabed as it is drawn
  sand(x, z) { const R = this.game.reef; return R && R.surface ? R.surface(x, z) : groundHeight(x, z); }
  // which way the sand faces
  facing(x, z, out, e = 0.6) { return out.set(this.sand(x - e, z) - this.sand(x + e, z), 2 * e, this.sand(x, z - e) - this.sand(x, z + e)).normalize(); }
  rock(x, z) { const R = this.game.reef; return R && R.rockY ? R.rockY(x, z) : -1e9; }

  // how far from the freighter's plates, and the nearest of them (null when nowhere near)
  hull(p) {
    const W = this.game.wreck;
    if (!W || !W.ready || Math.hypot(p.x - WRECK_SITE.x, p.z - WRECK_SITE.z) > 75) return null;
    const L = W.toLocal(_a.set(p.x, p.y ?? this.sand(p.x, p.z), p.z)), B = W.boxes; let bd = 1e9, k = 0;
    for (let i = 0; i < W.nSolid; i++) {
      const o = i * 6, dx = Math.max(B[o] - L.x, 0, L.x - B[o + 3]), dy = Math.max(B[o + 1] - L.y, 0, L.y - B[o + 4]), dz = Math.max(B[o + 2] - L.z, 0, L.z - B[o + 5]), d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; k = o; }
    }
    if (bd > 1e8) return null;
    _b.set((B[k] + B[k + 3]) / 2, (B[k + 1] + B[k + 4]) / 2, (B[k + 2] + B[k + 5]) / 2);
    return { d: Math.sqrt(bd), at: W.toWorld(_b, _b) };
  }

  // what stands nearest to a spot, by the size of it: { mark, d } (d: to its edge)
  mark(p) {
    let best = null, bd = 1e9;
    for (const m of this.marks) { const d = Math.hypot(m.x - p.x, m.z - p.z) - m.r, s = d - (m.big ? 7 : m.top > 2.4 ? 3 : 0); if (d < T.near && s < bd) { bd = s; best = m; best.d = d; } }
    const h = this.hull(p);
    if (h && h.d < T.near) { this.wreck.x = h.at.x; this.wreck.y = h.at.y; this.wreck.z = h.at.z; this.wreck.r = 5; this.wreck.d = h.d; return this.wreck; }
    return best;
  }

  // may a bottle lie here? -> { ok, word, mark }
  check(p) {
    const y = this.sand(p.x, p.z), O = (this._o ||= { ok: false, word: '', mark: null });
    O.ok = false; O.mark = null;
    if (Math.abs(p.x) > 205 || p.z > -46 || p.z < -1000) { O.word = 'too far out'; return O; }
    if (y < -T.deepest) { O.word = 'too dark down here'; return O; }
    if (this.rock(p.x, p.z) > y - 0.05) { O.word = 'rock, it wants sand'; return O; }
    _c.set(p.x, y + 0.5, p.z);
    if (resolve(_c, 0.45)) { O.word = 'rock, it wants sand'; return O; }
    if (this.garden && Math.hypot(p.x - this.garden.x, p.z - this.garden.z) < 11.6) { O.word = 'not among the cuttings'; return O; }
    const W = this.game.wreck, h = this.hull(p);
    if (h) {
      _c.set(p.x, y + 0.3, p.z);
      if (h.d < 1.6 || (W.inside && W.inside(_c))) { O.word = 'iron, it wants sand'; return O; }
      const L = W.toLocal(_c.set(p.x, y, p.z), _c); if (W.bankAt(L.x, L.z) > L.y - 0.1) { O.word = 'too steep'; return O; }
    }
    const m = this.mark(p);
    if (!m) { O.word = 'nothing here to know it by'; return O; }
    O.ok = true; O.mark = m; O.word = `good spot, by ${m.name}`;
    return O;
  }

  // the part of the sea it is in: said to the one who looks. Never closer than that
  area(x, z) {
    if (Math.hypot(x - WRECK_SITE.x, z - WRECK_SITE.z) < 62) return 'Somewhere round the wreck';
    const y = groundHeight(x, z);
    if (z < -505 && z > -665 && y < -26) return 'Somewhere down in the trench';
    if (z > -84) return x < -50 ? 'In the seagrass, south of the beach' : x > 50 ? 'In the seagrass, north of the beach' : 'In the seagrass, off the beach';
    if (z > -420) return x < -62 ? "Somewhere on the reef's south end" : x > 72 ? "Somewhere on the reef's north end" : z > -215 ? 'Somewhere on the near reef' : 'Somewhere on the far reef';
    if (z > -720) return x < -50 ? 'Under the weed line, to the south' : x > 50 ? 'Under the weed line, to the north' : 'Under the weed line';
    return 'Out past the weed line';
  }

  // can a lens at a see b? (pad: how clear of the rock)
  sees(a, b, pad = 0.2) {
    if (clearLine(a, b, pad) < 1) return false;
    const L = a.distanceTo(b), n = Math.max(4, Math.ceil(L / 1.6));
    for (let i = 1; i < n; i++) { _c.lerpVectors(a, b, i / n); if (_c.y < this.sand(_c.x, _c.z) + 0.12 || this.rock(_c.x, _c.z) > _c.y - 0.05) return false; }
    const W = this.game.wreck; if (W && W.ready) { W.clearCamera(a, b, _c, 0.15); if (_c.distanceToSquared(b) > 0.01) return false; }
    return true;
  }

  // what grows about a place and would stand between it and a lens (sea fans, corals): looked up once, when it is needed
  growth(p, far = 7.5) {
    const out = [], M = new THREE.Matrix4();
    this.game.scene.traverseVisible((m) => {
      if (!m.isInstancedMesh || !m.count) return; const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); const B = g.boundingSphere, A = m.instanceMatrix.array; if (!B || !(B.radius < 6)) return;
      for (let i = 0; i < m.count; i++) { const o = i * 16; if (Math.abs(A[o + 12] - p.x) > far || Math.abs(A[o + 14] - p.z) > far) continue; M.fromArray(A, o); const r = B.radius * M.getMaxScaleOnAxis(); if (r < 0.35 || r > 5) continue; const c = B.center.clone().applyMatrix4(M); if (c.y + r > p.y + 0.3) out.push({ x: c.x, y: c.y, z: c.z, r }); }
    });
    return out;
  }
  // how much of it stands in the way from a to b
  behind(a, b, list) {
    let n = 0; const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = dx * dx + dy * dy + dz * dz;
    for (const o of list) { const k = Math.max(0, Math.min(1, ((o.x - a.x) * dx + (o.y - a.y) * dy + (o.z - a.z) * dz) / L)); if (Math.hypot(a.x + dx * k - o.x, a.y + dy * k - o.y, a.z + dz * k - o.z) < o.r * 0.7) n++; }
    return n;
  }

  // Where to take the picture from: a few good views, the best first. from: the way the one who hides it is looking (a yaw)
  shots(spot, mark, from = null, most = 4) {
    const out = [], S = new THREE.Vector3(spot.x, this.sand(spot.x, spot.z) + 0.5, spot.z), M = new THREE.Vector3(mark.x, mark.y, mark.z), W = this.game.wreck;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      for (const [d, h] of [[9.5, 2.6], [12.5, 3.9], [15.5, 5.4]]) {
        const p = new THREE.Vector3(S.x + Math.sin(a) * d, 0, S.z + Math.cos(a) * d); p.y = Math.min(this.sand(p.x, p.z) + h, -0.9);
        if (p.y < this.sand(p.x, p.z) + 1.3 || this.rock(p.x, p.z) > p.y - 1) continue;
        _a.copy(p); if (resolve(_a, 0.8)) continue;
        if (W && W.ready && W.inside(p)) continue;
        if (!this.sees(p, S)) continue;
        // look past the spot, a little toward what stands beside it
        const look = S.clone().lerp(M, 0.3); look.y = Math.max(look.y, S.y + 0.7);
        const L = _b.subVectors(look, p).normalize().clone(), toM = _b.subVectors(M, p), dm = toM.length(), off = L.angleTo(toM.normalize());
        const seen = clearLine(p, M, 0) * dm >= dm - mark.r - 0.6;
        let s = (seen && off < 0.55 ? 3 : seen && off < 0.8 ? 1 : -2) + (dm > d - 1 ? 0.7 : 0) - Math.max(0, mark.r * 1.4 - dm) * 0.6;
        // (more rock in the frame, more to know it by)
        let n = 0;
        for (const m of this.marks) { if (m === mark || n > 3) continue; const dd = _b.set(m.x - p.x, m.y - p.y, m.z - p.z).length(); if (dd < 48 && dd > 4 && L.angleTo(_b.normalize()) < 0.55) n++; }
        s += n * 0.25;
        if (from != null) s += 0.9 * Math.cos(wrap(a - (from + Math.PI)));
        // (the light behind the lens shows more than the light in it)
        s -= d * 0.02;
        out.push({ pos: p, look, fov: 50, a, s });
      }
    }
    out.sort((p, q) => q.s - p.s);
    const take = [];
    for (const o of out) { if (take.length >= most) break; if (take.every((t) => Math.abs(wrap(t.a - o.a)) > 0.75)) take.push(o); }
    if (!take.length) { const a = from == null ? 0 : from + Math.PI, p = new THREE.Vector3(S.x + Math.sin(a) * 8, 0, S.z + Math.cos(a) * 8); p.y = Math.min(-0.9, Math.max(this.sand(p.x, p.z), this.rock(p.x, p.z)) + 4); take.push({ pos: p, look: S.clone(), fov: 52, a, s: 0 }); }
    return take;
  }

  // Where the one who looks for it is put into the water, and which way they face (r: a random stream)
  start(spot, r) {
    const a0 = r() * Math.PI * 2; let best = null;
    for (let far = T.from; far >= 60 && !best; far -= 12) {
      let bs = -1e9;
      for (let i = 0; i < 30; i++) {
        const a = a0 + (i / 30) * Math.PI * 2, x = spot.x + Math.sin(a) * far, z = spot.z + Math.cos(a) * far;
        if (Math.abs(x) > 195 || z > -50 || z < -760) continue;
        const g = Math.max(this.sand(x, z), this.rock(x, z)); if (g > -5) continue;
        const p = _a.set(x, Math.min(-2.2, g + 5.5), z); if (resolve(p, 2.5)) continue;
        if (Math.hypot(x - WRECK_SITE.x, z - WRECK_SITE.z) < 34) continue;
        if (this.garden && Math.hypot(x - this.garden.x, z - this.garden.z) < 14) continue;
        // (not down a hole with the walls of the trench between)
        const s = r() * 1.2 - Math.abs(g - spot.y) * 0.05;
        if (s > bs) { bs = s; best = { x, y: p.y, z }; }
      }
    }
    if (!best) best = { x: spot.x, y: Math.min(-2, this.sand(spot.x, spot.z) + 6), z: spot.z + 30 };
    const yaw = Math.atan2(spot.x - best.x, spot.z - best.z) + (r() < 0.5 ? -1 : 1) * T.astray * (0.25 + 0.75 * r());
    return { pos: new THREE.Vector3(best.x, best.y, best.z), yaw };
  }
}
