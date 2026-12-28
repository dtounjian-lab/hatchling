// The six pack ring, for two. Now and then one comes drifting and sits round her head like a silly collar. Nothing hurts,
// no clock runs: she swims a little crooked, and only the other one can get it off. She bites the loose end, both back away,
// and it stretches and stretches. A pull on the beat is worth three beside it, and the same beat for both is worth most. In the
// end it snaps, and both go over backward in a cloud of bubbles.
//
//   off -> come (it drifts to her) -> on (she wears it) -> pull -> snap (both tumble)    or    on -> slip (it falls off by itself)
//
// The room's host says when and to whom. The one who bites keeps the count of the pull. The beat hangs on the room's clock, so
// both hear the same one. Each window moves its own turtle and draws the plastic between the two it sees.
// All numbers: TUNE.ring. Alone it never comes.
import * as THREE from 'three';
import { TUNE } from '../tuning.js';
import { Pull, beatAt, beatOf } from './sixpack-pull.js';
import { std } from '../core/shared.js';
import { groundHeight } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { clearLine } from '../world/colliders.js';
import { edgePlace } from '../ui/edge.js';
import { clamp, lerp, damp, smoothstep, mulberry32, TAU } from '../core/util.js';

const T = TUNE.ring, WHERE = [3, 4, 6]; // (Growing Up, the Gathering, the way home)
const V = () => new THREE.Vector3(), _a = V(), _b = V(), _c = V(), _d = V(), _t = V(), _s = V(), _n = V(), _m1 = V(), _m2 = V();

// ---------------------------------------------------------------- the thing itself: six loops of soft plastic in one sheet
// Every point knows its place in the flat sheet (u along it, v across, n through it, all in loop widths). The first loop is
// the one round her neck; the rest hangs on a little chain of points that trails behind her or runs to the other one's mouth.
const LINKS = 7, FROM = 0.5, TO = 2.5; // (the chain begins at the rim of the first loop)
class Sheet {
  constructor(scene) {
    const P = [], I = [], seg = 30, tube = 6;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
      const base = P.length, neck = r === 0 && c === 0;
      for (let i = 0; i < seg; i++) for (let j = 0; j < tube; j++) {
        const f = (i / seg) * TAU, h = (j / tube) * TAU, rho = 0.05 * Math.cos(h), n = 0.02 * Math.sin(h);
        P.push({ neck, u: r + Math.cos(f) * (0.462 + rho), v: c + Math.sin(f) * (0.462 + rho), n, f, rho });
        const a = i * tube + j, b = i * tube + ((j + 1) % tube), d = ((i + 1) % seg) * tube + j, e = ((i + 1) % seg) * tube + ((j + 1) % tube);
        I.push(base + a, base + d, base + b, base + b, base + d, base + e);
      }
    }
    // (the webs where two loops meet)
    const web = (u, v, du, dv) => { const b = P.length; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.push({ u: u + x * du, v: v + y * dv, n: 0 }); I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    for (let r = 0; r < 3; r++) { web(r, 0.5, 0.14, 0.07); if (r < 2) for (let c = 0; c < 2; c++) web(r + 0.5, c, 0.07, 0.14); }
    this.P = P;
    const g = (this.geo = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(P.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(I); g.boundingSphere = new THREE.Sphere(V(), 1e5);
    this.mat = std({ color: 0xe9f6fa, roughness: 0.16, metalness: 0, transparent: true, opacity: 0.78, side: THREE.DoubleSide, emissive: 0xbfe9f2, emissiveIntensity: 0 }, { key: 'sixpack', caustics: 0.5, rim: 0.7 });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.userData.shadowDone = true; this.mesh.userData.shadowCast = 0; this.mesh.renderOrder = 3;
    scene.add(this.mesh);
    this.at = Array.from({ length: LINKS }, V); this.was = Array.from({ length: LINKS }, V);
    this.side = new THREE.Vector3(1, 0, 0); this.d = 0.3; this.neckK = 0;
    this.C = V(); this.X = V(); this.Y = V(); this.Z = V(); this.rx = this.ry = 0.1;
  }
  show(on) { this.mesh.visible = on; }
  // how thick her head is where it sits, for this species, once
  collar(model) {
    const g = model.head.geometry;
    if (this.of !== g) {
      this.of = g; const p = g.attributes.position; g.computeBoundingBox(); const B = g.boundingBox, z = model.eyeSpec[2] - (model.eyeSpec[2] - B.min.z) * 0.34, w = (B.max.z - B.min.z) * 0.07;
      let x = 0, lo = 9, hi = -9; for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i) - z) < w) { x = Math.max(x, Math.abs(p.getX(i))); lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i)); }
      this.cut = { z, x, y: (lo + hi) / 2, h: (hi - lo) / 2 };
    }
    const m = model.head.matrixWorld, c = this.cut, e = m.elements;
    this.C.set(0, c.y, c.z).applyMatrix4(m);
    this.X.set(e[0], e[1], e[2]); this.Y.set(e[4], e[5], e[6]); this.Z.set(e[8], e[9], e[10]);
    this.rx = c.x * this.X.length() * 1.05; this.ry = c.h * this.Y.length() * 1.05; this.X.normalize(); this.Y.normalize(); this.Z.normalize();
    // (tipped back a little, like a hat that has slid)
    _a.copy(this.Y); this.Y.multiplyScalar(0.94).addScaledVector(this.Z, -0.34).normalize(); this.Z.multiplyScalar(0.94).addScaledVector(_a, 0.34).normalize();
    this.d = (this.rx + this.ry) * 1.06;
  }
  top(out) { return out.copy(this.C).addScaledVector(this.Y, this.ry); }
  // laid flat round a point, for its way through the water
  lay(c, along, side) { for (let i = 0; i < LINKS; i++) { this.at[i].copy(c).addScaledVector(along, (FROM + ((TO - FROM) * i) / (LINKS - 1) - 1) * this.d); this.was[i].copy(this.at[i]); } this.side.copy(side); }
  // trailing behind its first link, soft and light, around a body it must not go through
  trail(dt, first, body, drag, lift) {
    const len = ((TO - FROM) * this.d) / (LINKS - 1), k = Math.exp(-drag * dt);
    for (let i = first ? 1 : 0; i < LINKS; i++) { const p = this.at[i], w = this.was[i]; _a.copy(p).sub(w).multiplyScalar(k); w.copy(p); p.add(_a); p.y += lift * dt; }
    if (first) { this.was[0].copy(this.at[0]); this.at[0].copy(first); }
    for (let r = 0; r < 5; r++) {
      for (let i = 1; i < LINKS; i++) { _a.copy(this.at[i]).sub(this.at[i - 1]); const L = _a.length() || 1e-4, e = (L - len) / L; if (i === 1 && first) this.at[i].addScaledVector(_a, -e); else { this.at[i].addScaledVector(_a, -e * 0.5); this.at[i - 1].addScaledVector(_a, e * 0.5); } }
      if (body) for (let i = 1; i < LINKS; i++) { const p = this.at[i]; _a.copy(p).sub(body.c); const x = _a.dot(body.x) / body.rx, y = _a.dot(body.y) / body.ry, z = _a.dot(body.z) / body.rz, q = Math.hypot(x, y, z); if (q < 1) p.addScaledVector(_a, 1 / Math.max(q, 0.2) - 1); }
    }
  }
  // stretched from the loop to a mouth, singing like a string after every pull
  span(to, hum, up) { this.top(_b); for (let i = 0; i < LINKS; i++) { const f = i / (LINKS - 1); this.was[i].copy(this.at[i]); this.at[i].copy(_b).lerp(to, f).addScaledVector(up, Math.sin(f * Math.PI) * hum); } }
  draw() {
    const p = this.geo.attributes.position.array, A = this.at, d = this.d, k = this.neckK;
    let L = 0; for (let i = 1; i < LINKS; i++) L += A[i].distanceTo(A[i - 1]);
    const st = Math.max(0.6, L / ((TO - FROM) * d)), w = d * Math.pow(st, -0.42), P = this.P;
    // a frame at every link
    if (!this.fr) this.fr = A.map(() => ({ t: V(), s: V(), n: V() }));
    for (let i = 0; i < LINKS; i++) { const F = this.fr[i]; F.t.copy(A[Math.min(LINKS - 1, i + 1)]).sub(A[Math.max(0, i - 1)]).normalize(); F.s.copy(this.side).addScaledVector(F.t, -this.side.dot(F.t)); if (F.s.lengthSq() < 1e-4) F.s.set(F.t.y, -F.t.x, 0.01); F.s.normalize(); F.n.crossVectors(F.t, F.s); }
    for (let i = 0, j = 0; i < P.length; i++, j += 3) {
      const q = P[i], f = ((q.u - FROM) / (TO - FROM)) * (LINKS - 1), a = clamp(Math.floor(f), 0, LINKS - 2), g = clamp(f - a, 0, 1), F = this.fr[a], E = this.fr[a + 1];
      _t.copy(A[a]).lerp(A[a + 1], g);
      if (f < 0) _t.addScaledVector(F.t, (f * (TO - FROM) * d) / (LINKS - 1)); else if (f > LINKS - 1) _t.addScaledVector(E.t, ((f - LINKS + 1) * (TO - FROM) * d * Math.min(st, 1.5)) / (LINKS - 1));
      // (the sheet hangs in the middle behind her, whichever of its loops she has got into)
      const v = (q.v - 0.5 * clamp(q.u, 0, 1)) * w;
      _t.addScaledVector(_s.copy(F.s).lerp(E.s, g), v).addScaledVector(_n.copy(F.n).lerp(E.n, g), q.n * d);
      if (q.neck && k > 0) { const co = Math.cos(q.f), si = Math.sin(q.f); _c.copy(this.C).addScaledVector(this.Y, co * (this.ry + q.rho * d)).addScaledVector(this.X, si * (this.rx + q.rho * d)).addScaledVector(this.Z, q.n * d * 1.6); _t.lerp(_c, k); }
      p[j] = _t.x; p[j + 1] = _t.y; p[j + 2] = _t.z;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals();
  }
}

// ---------------------------------------------------------------- the story round it
export class SixPack {
  constructor(game) {
    this.game = game; this.sheet = new Sheet(game.scene); this.st = 'off'; this.t = 0; this.side = 0; this.count = 0; this.wait = null; this.together = 0; this.pops = 0;
    this.force = new URLSearchParams(location.search).has('ring');
    this.cam = { pos: V(), look: V(), fov: 40, follow: 7, lambda: 3.2 }; this.lunge = 0; this.lungeV = 0; this.hum = 0; this.humT = 0; this.h = 1; this.spin = 0;
    this.C = V(); this.A = V(); this.body = { c: V(), x: V(), y: V(), z: V(), rx: 1, ry: 1, rz: 1 };
    const el = (this.el = document.createElement('div')); el.id = 'ringbeat'; el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<div class="rb"><i class="rb-in"></i><i class="rb-out"></i><b>Space</b><u></u><u></u></div><p></p>'; document.body.appendChild(el);
    this.out = el.querySelector('.rb-out'); this.core = el.querySelector('.rb-in'); this.dots = el.querySelectorAll('u'); this.line = el.querySelector('p');
    const tag = (this.tag = document.createElement('div')); tag.className = 'ringtag'; tag.innerHTML = '<svg viewBox="0 0 34 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="7" cy="7" r="5"/><circle cx="17" cy="7" r="5"/><circle cx="27" cy="7" r="5"/><circle cx="7" cy="17" r="5"/><circle cx="17" cy="17" r="5"/><circle cx="27" cy="17" r="5"/></g></svg><span></span>'; document.body.appendChild(tag);
  }
  get net() { return this.game.net; }
  get mate() { return this.game.coop.partner; }
  get mine() { return this.net.slot || 0; }
  get iWear() { return this.slot === this.mine; }
  get her() { return this.iWear ? this.game.player : this.mate; } // whoever wears it
  now() { return this.net.joined ? this.net.now() / 1000 : performance.now() / 1000; }
  say(d) { this.net.event('ring', d); this.hear(d, this.mine); }
  tone(type, a, b, sec, v, late = 0) { const S = this.game.audio; if (S && S.ready) S.tone(S.now + late, type, a, b, sec, v); }

  // a new life: how often, and when
  plan() {
    const G = this.game, r = mulberry32(((G.skySeed ?? G.worldSeed ?? 1) ^ 0x51c9ac) >>> 0), first = r() < 0.5 ? 0 : 1;
    this.life = G.skySeed; this.count = 0; this.together = 0;
    this.wait = [r() < T.chance[0] ? { at: lerp(...T.first, r()), slot: first, ch: [3] } : null, r() < T.chance[1] ? { at: lerp(...T.second, r()), slot: 1 - first, ch: [4, 6] } : null].filter(Boolean);
    if (this.force) this.wait = [{ at: 3, slot: +(new URLSearchParams(location.search).get('ring') || 0) & 1, ch: WHERE }, ...this.wait];
  }
  // (in the gathering the shark comes in rounds, with a course of its own: nobody can pull at a ring and turn to face it)
  get hunted() { const G = this.game; return (G.chapter && G.chapterIndex === 4 && G.chapter.phase === 'tiger') || (G.sharks || []).some((s) => (s.state === 'charge' || s.state === 'stalk') && s.pos.distanceTo(G.player.pos) < 55); }
  quiet() { // is this a good moment for something silly?
    const G = this.game, P = G.player, o = this.mate, free = (p) => p.mode === 'swim' && p.alive && !p.grabbed && !p.entangled;
    if (!o || !o.visible || !WHERE.includes(G.chapterIndex) || G.travelTo !== null || G.frozen || (G.play && G.play.on) || (G.today && G.today.inOuting)) return false;
    if (!free(P) || !free(o) || !P.control || !o.ctl || P.breath < 0.3 || P.pos.distanceTo(o.pos) > T.near) return false;
    if (this.hunted) return false;
    return P.pos.y - groundHeight(P.pos.x, P.pos.z) > P.size * 0.6;
  }

  // ---------------------------------------------------------------- what either window says
  hear(d) {
    const G = this.game, S = this.sheet;
    if (!d || G.state !== 'play') return;
    if (d.a === 'come') {
      if (this.st !== 'off' || !this.mate) return;
      this.slot = d.s; this.st = 'come'; this.t = 0; this.from = new THREE.Vector3(...d.p); this.farT = 0; this.told = false; S.neckK = 0; S.mat.opacity = 0.78; S.show(true);
    } else if (d.a === 'on') { if (this.st === 'come') this.stick(); }
    else if (d.a === 'bite') { if (this.st === 'on') this.begin(d); }
    else if (d.a === 'heave') { if (this.st === 'pull') this.heaved(d); }
    else if (d.a === 'got') { if (this.st === 'pull') this.counted(d); }
    else if (d.a === 'snap') { if (this.st === 'pull') this.snap(d); }
    else if (d.a === 'slip') this.slip();
  }
  stick() {
    const G = this.game, who = this.her, o = this.mate; this.st = 'on'; this.t = 0; this.shakeT = 1.6; if (!who || !o) return;
    this.tone('sine', 220, 900, 0.09, 0.4); this.tone('sine', 900, 300, 0.16, 0.25, 0.1);
    G.particles.bubbles.burst(who.headPos, 14, 0.9 + who.size, 1.1, 0.05 + who.size * 0.03);
    G.ui.toast(this.iWear ? 'A six pack ring, right round your head' : `${o.name} has a six pack ring round the head`, 'good');
    G.later(2.2, () => { if (this.st === 'on') G.ui.toast(this.iWear ? `It does not hurt, but only ${o.name} can get it off` : 'Swim over and bite it off', 'good'); });
  }
  // ---- the bite: both are brought face to face, with room behind them
  bite() {
    const G = this.game, P = G.player, o = this.mate, s = (P.size + o.size) / 2, room = s * 3.4;
    const c = _a.copy(P.pos).lerp(o.pos, 0.5), w = Math.atan2(P.pos.x - o.pos.x, P.pos.z - o.pos.z);
    let best = null;
    for (let i = 0; i < 9; i++) {
      const y = w + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.36, ax = Math.sin(y), az = Math.cos(y), p = _b.set(c.x + ax * room, 0, c.z + az * room), q = _c.set(c.x - ax * room, 0, c.z - az * room);
      let g = -1e9; for (let k = -3; k <= 3; k++) g = Math.max(g, groundHeight(c.x + (ax * room * k) / 3, c.z + (az * room * k) / 3));
      const top = surfaceHeight(c.x, c.z, G.time) - s * 1.1, yy = Math.min(top, Math.max(c.y, g + s * 1.3)); p.y = q.y = yy; c.y = yy;
      const v = Math.min(clearLine(c, p, s * 0.6), clearLine(c, q, s * 0.6)) - i * 0.03 - (yy > c.y + 3 ? 0.3 : 0) - (yy < g + s * 0.7 ? 0.8 : 0);
      if (!best || v > best.v) best = { v, y, h: yy }; if (v > 0.99) break;
    }
    this.say({ a: 'bite', p: [c.x, best.h, c.z], y: best.y, t: this.now() + 1.5 });
  }
  begin(d) {
    const G = this.game, P = G.player, o = this.mate; if (!o) return;
    document.body.classList.add('ringing');
    this.st = 'pull'; this.t = 0; this.t0 = d.t; this.k = -1; this.C.set(...d.p); this.A.set(Math.sin(d.y), 0, Math.cos(d.y)); // (from the middle toward the one who bites)
    this.pull = new Pull(); this.s = 0; this.sAt = 0; this.lunge = this.lungeV = 0; this.hum = 0.5; this.humT = 0; this.h = null; this.mark = [0, 0]; this.pulls = 0; this.jointT = 9;
    this.start = P.pos.clone(); this.yaw0 = P.yaw; this.pitch0 = P.pitch;
    P.control = false; P.mode = 'locked'; P.lockAnim = 'swim'; P.vel.set(0, 0, 0); P.invuln = Math.max(P.invuln, 3); G.ui.prompt('');
    // the lens beside them, whichever side is clear, herself on the left if that is one of them
    const s = (P.size + o.size) / 2, me = this.iWear ? -1 : 1, x = _a.set(this.A.z, 0, -this.A.x).multiplyScalar(me); // (looking along -x, her own end is on the left)
    const free = (k) => clearLine(this.C, _b.copy(this.C).addScaledVector(x, k * s * 7), 0.5) - (groundHeight(this.C.x + x.x * k * s * 7, this.C.z + x.z * k * s * 7) > this.C.y ? 0.5 : 0);
    this.lens = x.clone().multiplyScalar(free(1) >= free(-1) - 0.05 ? 1 : -1); G.rig.override = this.cam; this.cam.follow = 7; this.view(0);
    this.tone('triangle', 300, 420, 0.12, 0.25); this.line.textContent = 'Pull together, on the beat';
  }
  press() {
    const t = this.now() - this.t0; if (t < -0.25 || this.t - (this.pressed || -1) < 0.18) return;
    this.pressed = this.t; this.say({ a: 'heave', s: this.mine, t: Math.round(t * 1000) / 1000 });
  }
  heaved(d) {
    const k = beatOf(d.t), q = Math.abs(d.t - beatAt(k)) <= T.good, own = d.s === this.mine;
    if (own) { this.lungeV += q ? 5.2 : 2.4; this.game.player.amp = 1; if (q) this.flash = 1; }
    this.mark[own ? 0 : 1] = q ? 1 : 0.4; this.hum = Math.min(1, this.hum * 0.4 + (q ? 0.6 : 0.95)); this.humT = 0;
    const s = this.s; this.tone('triangle', 150 + s * 420, 210 + s * 760, 0.2, own ? 0.2 : 0.12); if (!q && own) this.tone('sine', 380, 160, 0.22, 0.2, 0.08);
    // the one who bit keeps the count
    if (!this.iWear) { const r = this.pull.heave(own ? 1 : 0, d.t); if (r.none) return; this.say(r.snap ? { a: 'snap', n: this.pull.n } : { a: 'got', v: Math.round(this.pull.s * 1000) / 1000, b: r.both ? 1 : 0, t: d.t }); }
  }
  counted(d) {
    this.s = d.v; this.sAt = Math.max(0, d.t); this.pulls++;
    if (d.b) { this.jointT = 0; const P = this.game.player; P.chomp = 0.8; this.tone('sawtooth', 90 + d.v * 160, 130 + d.v * 330, 0.34, 0.09); this.game.rig.shake(0.05 + 0.1 * d.v); this.lungeV += 2.4; this.sheet.top(_a); this.game.particles.bubbles.burst(_a, 8, 0.6 + P.size * 0.5, 1, 0.06 + P.size * 0.05); }
  }
  // ---- and then
  snap(d) {
    const G = this.game, P = G.player, o = this.mate, S = this.sheet; this.st = 'snap'; this.t = 0; this.s = 1; this.free();
    this.from0 = P.pos.clone(); this.out0 = _a.copy(P.pos).sub(this.C).setY(0).normalize().clone(); this.yaw0 = P.yaw; this.puffT = 0; this.done = false;
    this.tone('square', 1500, 180, 0.07, 0.16); this.tone('sine', 190, 1500, 0.1, 0.4); this.tone('sine', 1300, 240, 0.75, 0.16, 0.06); if (G.audio.ready) { G.audio.crack(); G.audio.noiseHit(G.audio.now, 0.5, 'bandpass', 1800, 300, 0.4); }
    G.rig.shake(0.5); S.top(_b); _c.copy(this.C); for (let i = 0; i < 5; i++) G.particles.bubbles.burst(_d.copy(_b).lerp(_c, i / 4), 24, 2 + P.size * 2, 1.9, 0.12 + P.size * 0.11);
    // (the two ends fly apart, and the middle goes over and over on its way up)
    for (let i = 0; i < LINKS; i++) { const f = i / (LINKS - 1) - 0.5; S.was[i].copy(S.at[i]).addScaledVector(this.A, f * 0.1).add(_d.set(0, -0.03 * (1 + Math.sin(i * 2.1)), 0.02 * Math.cos(i * 1.7))); }
    G.stats.rings = (G.stats.rings || 0) + 1;
    const n = d.n || this.pulls; G.later(1.9, () => { if (G.state === 'play' && o) G.ui.toast(this.iWear ? `Free! ${o.name} got it off in ${n} pulls` : `${o.name} is free! That took ${n} pulls`, 'good'); });
  }
  slip() {
    if (this.st === 'off' || this.st === 'snap' || this.st === 'slip') return;
    if (this.st === 'pull') this.release(); const was = this.st; this.free(); this.st = 'slip'; this.t = 0;
    if (was !== 'come' && this.iWear) this.game.ui.toast('It has slipped off by itself', 'good'); this.tone('sine', 500, 240, 0.14, 0.25);
  }
  // her own turtle back in her own hands
  release() {
    document.body.classList.remove('ringing'); this.el.classList.remove('show');
    const P = this.game.player; if (P.mode === 'locked' && P.lockAnim === 'swim') { P.mode = 'swim'; P.lockAnim = null; P.control = true; P.chomp = 0; }
    P.pitch = Math.atan2(Math.sin(P.pitch), Math.cos(P.pitch)); if (Math.abs(P.pitch) > 1.35) P.pitch = 0; P.aimYaw = P.yaw; P.aimPitch = P.pitch;
    if (this.game.rig.override === this.cam) this.game.rig.override = null; if (this.mate) this.mate.lockAnim = null;
  }
  free() { this.el.classList.remove('show'); this.tag.style.opacity = 0; this.asked && this.game.ui.prompt(''); this.asked = false; }
  // (a chapter ends, the other one is gone, a life is over: away with it, without a word)
  drop() { if (this.st === 'off') return; if (this.st === 'pull' || (this.st === 'snap' && !this.done)) this.release(); this.free(); this.st = 'off'; this.sheet.show(false); }

  // ---------------------------------------------------------------- every frame, before the turtles are moved
  update(dt) {
    const G = this.game, P = G.player, o = this.mate;
    if (G.travelTo !== null || G.frozen || (G.play && G.play.on)) { this.drop(); return; }
    this.t += dt;
    if (this.st === 'off') {
      if (!G.coop.on || !o) return;
      if (!this.wait || this.life !== G.skySeed) this.plan();
      if (!this.net.isHost || !this.wait.length) return;
      const w = this.wait.find((x) => x.ch.includes(G.chapterIndex)); if (!w || !this.quiet()) return;
      this.together += dt; if (this.together < w.at) return;
      this.together = 0; this.wait.splice(this.wait.indexOf(w), 1); this.count++;
      const who = w.slot === this.mine ? P : o, f = who.aimDir(_a); f.y = clamp(f.y, -0.3, 0.3);
      _b.copy(who.pos).addScaledVector(f, who.size * 5 + 3).add(_c.set(0, who.size * 1.2 + 0.4, 0)); this.say({ a: 'come', s: w.slot, p: [_b.x, _b.y, _b.z] });
      return;
    }
    if (this.st === 'snap') { this.tumble(dt); return; }
    if (this.st === 'slip') return;
    // (a line that is down for longer than a moment: it slips off, in both windows, and whoever wears it is never left in it)
    if (!o || o.stale > 4 || this.net.down > 3) { if (this.net.joined) this.say({ a: 'slip' }); else this.slip(); return; }
    if (this.st === 'come') { if (this.iWear && this.t > 1.7) this.say({ a: 'on' }); else if (this.t > 5) this.drop(); return; }
    if (this.st === 'on') {
      const d = P.pos.distanceTo(o.pos); this.farT = d > T.far ? this.farT + dt : 0;
      if (this.iWear) {
        // a little crooked, and now and then she tries to shake it off
        if (P.mode === 'swim' && P.control) { const a = Math.min(1, this.t); P.yaw += Math.sin(this.t * 1.9) * 0.34 * a * dt; P.aimYaw += Math.sin(this.t * 1.9) * 0.2 * a * dt; P.roll += Math.sin(this.t * 2.7) * 1.5 * a * dt; }
        this.shakeT -= dt; if (this.shakeT < -5) { this.shakeT = 0.9; this.tone('triangle', 520, 380, 0.08, 0.1); }
        if (this.farT > T.farFor || this.t > T.most) this.say({ a: 'slip' });
      } else {
        const near = d < (P.size + o.size) * 1.25 + 1.5 && P.mode === 'swim' && o.mode === 'swim' && P.control && !o.grabbed && !o.entangled && !P.grabbed && !P.entangled && !this.hunted;
        if (near && !this.asked) { G.ui.prompt('Tap Space to bite the ring'); this.asked = true; } else if (!near && this.asked) { G.ui.prompt(''); this.asked = false; }
        if (near && this.t > 0.8 && G.input.action) this.bite();
      }
      return;
    }
    if (this.st === 'pull') {
      if (G.input.action || G.input.tap('KeyS', 'ArrowDown')) this.press();
      if (this.st !== 'pull') return; // (her own pull was the last one: it has just snapped. The button was put away and, a few lines on, brought back for the rest of her life)
      const s = (P.size + o.size) / 2, t = this.now() - this.t0, on = clamp(this.s - T.back * Math.max(0, t - this.sAt), 0, 1), k = this.iWear ? -1 : 1;
      this.lungeV += (-this.lunge * 60 - this.lungeV * 6.5) * dt; this.lunge += this.lungeV * dt;
      const want = s * lerp(0.98, 2.75, Math.pow(on, 0.85)); this.h = this.h === null ? want : damp(this.h, want, 5, dt);
      const a = smoothstep(0, 0.9, this.t), r = this.h + this.lunge * s * 0.32;
      _a.copy(this.C).addScaledVector(this.A, k * r); _a.y += Math.sin(this.t * 1.7 + k) * s * 0.05; P.pos.copy(this.start).lerp(_a, a);
      const yaw = Math.atan2(-this.A.x * k, -this.A.z * k), dy = Math.atan2(Math.sin(yaw - this.yaw0), Math.cos(yaw - this.yaw0)), strain = 0.1 + 0.16 * on;
      P.yaw = this.yaw0 + dy * a; P.pitch = lerp(this.pitch0, strain + clamp(this.lunge, -0.6, 0.8) * 0.4, a); P.roll = Math.sin(this.t * 21) * 0.03 * on * a; P.aimYaw = P.yaw; P.aimPitch = P.pitch; P.vel.set(0, 0, 0); P.yawRate = 0;
      P.stroke += dt * (0.7 + 1.1 * on + Math.max(0, this.lungeV) * 0.35); P.amp = damp(P.amp, 0.55 + 0.45 * on, 4, dt); P.glide = 0; P.chomp = Math.max(this.iWear ? 0.3 + 0.7 * on : 0.55, (P.chomp || 0) - dt * 4); P.invuln = Math.max(P.invuln, 1.5);
      o.lockAnim = 'swim'; o.chomp = this.iWear ? 0.55 : 0.3 + 0.7 * on;
      this.view(on); this.beat(dt, t, on); this.jointT += dt;
      if ((this.t > 75 || (G.chapterIndex === 4 && G.chapter.phase === 'tiger' && G.time > G.chapter.t0 + 2)) && !this.iWear) this.say({ a: 'snap', n: this.pull.n }); else if (this.t > 85) this.say({ a: 'slip' });
    }
  }
  // the lens: beside them, further off the longer it gets, and closing in when it is about to go
  view(on) {
    const G = this.game, P = G.player, o = this.mate, s = (P.size + (o ? o.size : P.size)) / 2, c = this.cam, tan = Math.tan((c.fov * Math.PI) / 360), asp = G.camera.aspect;
    // (after it has torn: wide enough for both of them, wherever they are flying)
    if (this.st === 'snap') { const w = P.pos.distanceTo(o ? o.pos : P.pos) / 2; this.h = damp(this.h, Math.max(this.h, w), 9, G.dt || 0.016); }
    const half = (this.h || s) + s * 1.05, D = Math.max((half / (tan * Math.min(asp, 2))) * (on > 0.9 ? 0.94 : 1), s * 3.4);
    // (the middle between the two of them as they are now: one may be twice as big as the other)
    const mid = this.mid || (this.mid = V()); if (o && this.t > 0.3) mid.lerp(_m1.copy(P.pos).addScaledVector(this.A, (this.iWear ? -1 : 1) * P.size * 0.5).lerp(_m2.copy(o.pos).addScaledVector(this.A, (this.iWear ? 1 : -1) * o.size * 0.5), 0.5), 0.12); else mid.copy(this.C);
    c.look.copy(mid); c.look.y -= s * 0.12; c.pos.copy(mid).addScaledVector(this.lens, D).addScaledVector(this.A, Math.sin(this.t * 0.25) * D * 0.1); c.pos.y += D * 0.2;
    c.pos.y = Math.max(c.pos.y, groundHeight(c.pos.x, c.pos.z) + 0.6); const sy = surfaceHeight(c.pos.x, c.pos.z, G.time) - 0.45; if (this.C.y < sy) c.pos.y = Math.min(c.pos.y, sy);
  }
  // the beat: a circle that closes on another one, a soft knock, and the plastic lights up with it
  beat(dt, t, on) {
    this.el.classList.toggle('show', t > -0.9); let k = 0; while (beatAt(k) <= t) k++;
    const next = beatAt(k), was = k ? beatAt(k - 1) : next - T.beat[0], f = clamp((t - was) / (next - was), 0, 1), since = k ? t - was : 9;
    if (k !== this.k) { if (this.k >= 0 && k > 0) { this.tone('sine', 128, 74, 0.13, 0.34); this.tone('sine', 660, 660, 0.05, 0.05); } this.k = k; }
    this.out.style.transform = `scale(${(2.5 - 1.5 * f).toFixed(3)})`; this.out.style.opacity = (0.15 + 0.85 * f).toFixed(2);
    this.flash = Math.max(0, (this.flash || 0) - dt * 3.2); this.core.style.transform = `scale(${(1 + 0.16 * Math.max(0, 1 - since * 5) + 0.12 * this.flash).toFixed(3)})`; this.core.style.background = `rgba(244,230,189,${(0.1 + 0.55 * this.flash + 0.2 * Math.max(0, 1 - since * 6)).toFixed(2)})`;
    this.mark.forEach((m, i) => { const v = Math.max(0, m - dt * 1.5); this.mark[i] = v; this.dots[i].style.opacity = (0.28 + 0.72 * Math.min(1, v * 1.6)).toFixed(2); this.dots[i].style.transform = `scale(${(1 + 0.5 * v).toFixed(2)})`; });
    const say = on > 0.93 ? 'Once more, both together' : this.jointT < 0.9 ? 'Together!' : on > 0.6 ? 'It is giving way' : this.pulls > 5 && on < 0.2 ? 'Wait for the circle to close' : 'Pull together, on the beat'; if (this.line.textContent !== say) this.line.textContent = say;
    const m = this.sheet.mat; m.emissiveIntensity = (0.05 + 0.3 * Math.max(0, 1 - since * 4) * (0.4 + on)) * (0.2 + 0.8 * (this.game.day ?? 1)); m.opacity = 0.78 + 0.16 * on;
  }
  // over backward, twice round, and a moment to find out which way is up
  tumble(dt) {
    const G = this.game, P = G.player, o = this.mate, t = this.t, s = P.size;
    if (!this.done) {
      const e = 1 - Math.exp(-t * 2.6), far = s * 1.5 + 0.3; P.pos.copy(this.from0).addScaledVector(this.out0, far * e); P.pos.y += Math.sin(Math.min(1, t / 1.5) * Math.PI) * s * 0.5;
      const g = groundHeight(P.pos.x, P.pos.z) + s * 0.6; P.pos.y = Math.min(Math.max(P.pos.y, g), surfaceHeight(P.pos.x, P.pos.z, G.time) - s * 0.2);
      const r = 1 - Math.pow(1 - clamp(t / 1.55, 0, 1), 2.2); P.pitch = 0.26 + (TAU * 2 - 0.26) * r; P.yaw = this.yaw0; P.roll = Math.sin(t * 6) * 0.5 * (1 - r); P.stroke += dt * 2.6; P.amp = 1; P.chomp = Math.max(0, P.chomp - dt * 3); P.invuln = Math.max(P.invuln, 3); if (o) { o.lockAnim = 'swim'; o.chomp = 0; }
      this.puffT -= dt; if (this.puffT < 0 && t < 1.1) { this.puffT = 0.05; for (const p of [P, o]) if (p) G.particles.bubbles.burst(p.pos, 6, 0.8 + s, 1.7, 0.1 + s * 0.09); }
      this.view(0);
      if (t > 1.6) { this.done = true; P.pitch = 0; this.release(); P.vel.copy(this.out0).multiplyScalar(0.4); G.coop.heart(P); if (o) G.coop.heart(o); }
    } else if (P.mode === 'swim' && t < 3.4) P.roll += Math.sin(t * 5) * 2.4 * (3.4 - t) * dt; // (dizzy)
  }

  // ---------------------------------------------------------------- and after they are moved: the plastic itself
  late(dt) {
    const S = this.sheet, G = this.game, who = this.her, st = this.st;
    if (st === 'off') return;
    if (st === 'come' || st === 'on' || st === 'pull') { if (!who) return; S.collar(who.model); }
    if (st === 'come') {
      const k = clamp(this.t / 1.7, 0, 1), e = k * k; S.top(_b); _d.copy(this.from).lerp(_b, e); _d.y += Math.sin(this.t * 3) * 0.12 * (1 - k); _d.x += Math.cos(this.t * 2.3) * 0.15 * (1 - k);
      _t.copy(this.from).sub(_b).normalize(); _s.crossVectors(_t, _n.set(0, 1, 0)).normalize(); _t.multiplyScalar(Math.cos(this.t * 1.4 * (1 - k))).addScaledVector(_n, Math.sin(this.t * 2.2) * 0.5 * (1 - k)).normalize(); S.lay(_d, _t, _s); S.neckK = 0;
    } else if (st === 'on') {
      S.neckK = Math.min(1, S.neckK + dt * 7); const m = who.model.group.matrixWorld.elements, B = this.body, s = who.size, r = who.model.rig;
      B.x.set(m[0], m[1], m[2]).normalize(); B.y.set(m[4], m[5], m[6]).normalize(); B.z.set(m[8], m[9], m[10]).normalize(); B.c.copy(who.pos).addScaledVector(B.y, s * 0.02); B.rx = s * 0.46; B.ry = s * 0.27; B.rz = s * 0.56;
      // she shakes her head
      if (this.iWear ? this.shakeT > 0 : Math.sin(this.t * 1.05) > 0.94) { const w = who.model.headPivot; w.rotation.y += Math.sin(this.t * 30) * 0.3; w.updateMatrixWorld(true); S.collar(who.model); }
      S.top(_b); S.side.lerp(B.x, 1 - Math.exp(-9 * dt)); S.trail(dt, _b, B, 2.4, 0.25); void r;
      this.mark2(who);
    } else if (st === 'pull') {
      const o = this.mate, biter = this.iWear ? o : G.player, a = smoothstep(0.15, 0.9, this.t); this.humT += dt; this.hum *= Math.exp(-3.2 * dt);
      _d.copy(biter.pos).addScaledVector(biter.forward(_a), biter.size * 0.66); S.top(_b);
      if (a < 1) { S.trail(dt, _b, null, 4, 0); for (let i = 1; i < LINKS; i++) S.at[i].lerp(_c.copy(_b).lerp(_d, i / (LINKS - 1)), 1 - Math.exp(-(2 + 22 * a) * dt)); } else S.span(_d, Math.sin(this.humT * 46) * this.hum * who.size * 0.07, _n.set(0, 1, 0));
      if (this.jointT < 0.34) for (const p of [G.player, o]) p.model.blink = 0.56; // (eyes shut tight)
      S.side.lerp(_n.set(0, 1, 0), 1 - Math.exp(-6 * dt)); S.neckK = 1; this.tag.style.opacity = 0;
    } else {
      S.neckK = Math.max(0, S.neckK - dt * 9); S.trail(dt, null, null, st === 'snap' ? 1.5 : 3, 0.16); S.side.applyAxisAngle(_n.set(0.3, 0.9, 0.1).normalize(), dt * (st === 'snap' ? 4 : 1)); S.mat.opacity = 0.8 * (1 - smoothstep(1.4, 3.2, this.t)); S.mat.emissiveIntensity = 0;
      if (this.t > 3.5) { S.show(false); this.st = 'off'; return; }
    }
    S.draw();
  }
  // where the other one is, for whoever has to get there: over her head, or at the edge of the picture
  mark2(who) {
    const E = this.tag; if (this.iWear) { E.style.opacity = 0; return; }
    const d = this.game.player.pos.distanceTo(who.pos), at = edgePlace(this.game.camera, who.headPos, who.size * 0.75, (this.tagAt ||= {}));
    E.style.opacity = this.t > 1 ? (d < who.size * 3 + 2 ? 0.35 : 0.95) : 0; E.lastChild.textContent = d > 12 ? `${Math.round(d)} m` : ''; E.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%)`;
  }
}
