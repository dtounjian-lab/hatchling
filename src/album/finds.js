// What she can find on the sand for the field guide.
//
// Fossil shark teeth: a few small dark teeth scattered along the wrack line each life, placed from the life's
// seed (the room's seed in co-op, so both players see the same ones). Five kinds, each its own outline; the
// megalodon tooth is the rare one. Crawling over a tooth collects it.
// Shells: the whole shells already lying on the beach (the scattered kit shells of debris.js and the scanned
// landmark shells). Walking over one, or nosing it, adds its kind to the book. The ten whole shells of the tide line
// look after themselves (world/shells.js); they are laid from here, around the teeth, so neither covers the other.
//
// Nothing here runs per frame: the checks are made a few times a second, and only on the beach.
import * as THREE from 'three';
import { U } from '../core/shared.js';
import { beachY, groundHeight, groundNormal } from '../world/terrain.js';
import { wrackMask } from '../world/sand.js';
import { mulberry32, clamp } from '../core/util.js';
import { join } from '../core/prewarm.js';
import { SHELLS, TEETH, byId } from './data.js';
import { toothGeometry, toothMaterial, toothTint, TOOTH_COLOR } from './tooth.js';

const T = byId(TEETH);
const COMMON = TEETH.filter((t) => !t.rare);
const SHELL_OF = {};
for (const s of SHELLS) for (const f of s.from) SHELL_OF[f] = s.id;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

// (the teeth themselves, their colors and their material are made in tooth.js)
export { toothGeometry, toothMaterial, TOOTH_COLOR };

export class Finds {
  constructor(game, guide) {
    this.game = game; this.guide = guide;
    this.group = new THREE.Group();
    this.group.visible = false;
    game.scene.add(this.group);
    this.teeth = []; // { kind, x, y, z, yaw, tilt, got }
    this.seed = null;
    this.scale = 0;
    this.meshes = {};
    this.mat = null;
    this.glint = null;
    this.near = []; // whole shells around her: { id, x, z, r }
    this.debrisKey = null;
    this.landShells = null;
    this.onTooth = null; // (def, tooth, isNew) => void
    this.onShell = null; // (shell lying there) => true if there was room to say its name
    this.said = { life: null, ids: new Set() };
  }

  // ---------------------------------------------------------------- teeth
  lifeSeed() { const G = this.game; return ((G.skySeed ?? G.worldSeed) >>> 0); }

  scatter(seed) {
    const G = this.game;
    this.seed = seed;
    const R = mulberry32((seed ^ 0x7007a11) >>> 0), r = (a, b) => a + (b - a) * R();
    const nx = 0; // she comes down the beach near the middle
    const list = [];
    const total = COMMON.reduce((a, t) => a + t.w, 0);
    // on the wrack line, and on open sand: where she can crawl (clear of everything solid) and where it can be
    // seen (not inside a pile of weed, not under a small log or a big shell)
    const solid = G.obstacles || [];
    const soft = (G.landmarks ? G.landmarks.items : []).filter((it) => /sargassum_clump|seagrass_wrack|driftwood_small|horseshoe|^shell_/.test(it.file || ''));
    const open = (x, z) => !solid.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.5) && !soft.some((it) => Math.hypot(it.x - x, it.z - z) < it.r * 1.15 + 0.25);
    const place = (x0) => {
      for (let k = 0; k < 160; k++) {
        const x = clamp(x0 + (k ? (R() * 2 - 1) * Math.min(14, 0.6 + k * 0.2) : 0), -40, 40), z = r(8.5, 17);
        if (wrackMask(x, z) > 0.6 && open(x, z) && !list.some((t) => Math.hypot(t.x - x, t.z - z) < 1.5)) return { x, z }; // (and no two in one spot)
      }
      return null; // (nowhere clear: this life has one tooth fewer rather than one nobody can reach)
    };
    // nine a life: four not far from her way down, five for whoever walks the tide line
    for (let i = 0; i < 9; i++) {
      const x = i < 4 ? nx + r(-10, 10) : r(-38, 38);
      let pick = R() * total, kind = COMMON[0].id;
      for (const t of COMMON) { pick -= t.w; if (pick <= 0) { kind = t.id; break; } }
      const at = place(x);
      if (at) list.push({ kind, x: at.x, z: at.z, yaw: r(0, 6.283), tilt: r(-0.16, 0.16), roll: r(-0.2, 0.2), got: false });
    }
    // one life in three, a megalodon tooth lies somewhere out toward the ends of the beach
    if (R() < 1 / 3) { const at = place((R() < 0.5 ? -1 : 1) * r(16, 36)); if (at) list.push({ kind: 'megalodon', x: at.x, z: at.z, yaw: r(0, 6.283), tilt: r(-0.1, 0.1), roll: r(-0.1, 0.1), got: false }); }
    this.teeth = list;
    this.build();
  }

  build() {
    if (!this.mat) this.mat = toothMaterial();
    const c = new THREE.Color();
    for (const t of TEETH) {
      const mine = this.teeth.filter((x) => x.kind === t.id);
      let m = this.meshes[t.id];
      if (!m || m.instanceMatrix.count < mine.length) {
        if (m) { this.group.remove(m); m.dispose(); }
        m = this.meshes[t.id] = new THREE.InstancedMesh(toothGeometry(t.id), this.mat, Math.max(4, mine.length));
        m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.userData.shadowDone = true;
        this.group.add(m);
      }
      // (every tooth its own mineral: the same kind turns up black, blue-grey, brown or tan)
      mine.forEach((x, i) => { x.mesh = m; x.i = i; m.setColorAt(i, toothTint(i * 7 + TEETH.indexOf(t) * 2, c)); });
      m.count = mine.length;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    // a small cold glint over each, so a careful eye finds them in poor light
    if (!this.glint) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(16 * 3).fill(-99999), 3));
      this.glint = new THREE.Points(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTime: U.uTime, uK: { value: 1 } },
        vertexShader: 'uniform float uTime; uniform float uK; varying float vT; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float s = sin(uTime * 2.3 + position.x * 3.1 + position.z * 1.7); vT = smoothstep(0.55, 1.0, s); gl_PointSize = uK * (44.0 + 30.0 * vT) / max(0.4, -mv.z); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'varying float vT; void main(){ vec2 c = gl_PointCoord - 0.5; float s = max(0.0, 1.0 - abs(c.x) * 9.0) * max(0.0, 1.0 - abs(c.y) * 2.2) + max(0.0, 1.0 - abs(c.y) * 9.0) * max(0.0, 1.0 - abs(c.x) * 2.2); s = s * 0.7 + smoothstep(0.26, 0.0, length(c)); gl_FragColor = vec4(vec3(0.82, 0.92, 1.0) * s * vT * 0.85, s * vT); }',
      }));
      this.glint.frustumCulled = false;
      this.group.add(this.glint);
    }
    this.scale = 0; // lay them out at the next look
    join(this.game, this.group.children);
  }

  // Lay every tooth on the sand at the size the beach is drawn at (things on the sand are scaled to her).
  lay(scale) {
    this.scale = scale;
    const gp = this.glint.geometry.attributes.position;
    let gi = 0;
    for (let k = 0; k < gp.count; k++) gp.setXYZ(k, 0, -99999, 0);
    for (const t of this.teeth) {
      const len = (T[t.kind].cm / 100) * scale * 1.15;
      if (t.got) { t.mesh.setMatrixAt(t.i, _m.makeScale(0, 0, 0)); continue; }
      // (the sand she walks on stands a little proud of the smooth beach under it: lie on that, pressed in a touch)
      const y = Math.max(beachY(t.x, t.z), groundHeight(t.x, t.z));
      groundNormal(t.x, t.z, _n);
      _q.setFromUnitVectors(UP, _n).multiply(_q2.setFromEuler(_e.set(t.tilt, t.yaw, t.roll, 'YXZ')));
      t.y = y + len * 0.04;
      _m.compose(_p.set(t.x, t.y, t.z), _q, _s.setScalar(len));
      t.mesh.setMatrixAt(t.i, _m);
      t.r = len * 0.5;
      if (gi < gp.count) gp.setXYZ(gi++, t.x, t.y + len * 0.25, t.z);
    }
    // (and over the one or two rare shells of this life, as soon as they lie where they lie)
    if (this.game.seashells) for (const it of this.game.seashells.rares()) if (gi < gp.count) gp.setXYZ(gi++, it.x, it.pos.y + it.hi * it.len * 0.8, it.z);
    gp.needsUpdate = true;
    this.glint.material.uniforms.uK.value = clamp(scale / 6.8, 0.45, 1) * (window.innerHeight / 900);
    for (const id in this.meshes) this.meshes[id].instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- shells
  // the whole shells the beach has drawn around her just now (it restreams them as she moves)
  readDebris() {
    const D = this.game.debris;
    this.debrisKey = D.key;
    const out = this.near;
    out.length = 0;
    for (const t of D.types) {
      const id = SHELL_OF[t.name];
      if (!id || !t.mesh.count) continue;
      const a = t.mesh.instanceMatrix.array, real = t.real || 0.03;
      for (let i = 0; i < t.mesh.count; i++) {
        const o = i * 16, sc = Math.hypot(a[o], a[o + 1], a[o + 2]);
        out.push({ id, x: a[o + 12], z: a[o + 14], r: real * sc * 0.5 });
      }
    }
  }

  // dt: seconds since the last look (about a quarter of a second)
  update(dt) {
    const G = this.game, P = G.player, cam = G.camera.position;
    if (!G.landmarks || !G.debris) return;
    const seed = this.lifeSeed();
    if (seed !== this.seed) this.scatter(seed);
    if (G.seashells && G.seashells.mesh && G.seashells.seed !== seed) G.seashells.scatter(seed, this.teeth);
    // teeth picked up through the game's older scatter (beach and seabed) count for the book as well, each as
    // one of the common kinds
    const old = G.shells;
    if (old && old.teeth !== this.oldTeeth) {
      this.oldTeeth = old.teeth;
      old.items.forEach((it, i) => {
        if (it.kind !== 'tooth' || !it.got || it.inBook) return;
        it.inBook = true;
        this.guide.earn('t', COMMON[(i * 7 + 3) % COMMON.length].id, true);
      });
    }
    const onBeach = G.landShown !== false && cam.z > -30 && cam.y > -1;
    this.group.visible = onBeach && (G.state === 'play' || G.state === 'title');
    if (!onBeach) return;
    const scale = G.debris.scale;
    if (Math.abs(scale - this.scale) > 1e-3) this.lay(scale);
    if (G.state !== 'play' || P.mode !== 'land' || !P.alive || !P.visible) return;
    const px = P.pos.x, pz = P.pos.z, reach = P.size * 0.5;
    // teeth
    for (const t of this.teeth) {
      if (t.got) continue;
      const dx = t.x - px, dz = t.z - pz, r = reach + t.r + 0.04;
      if (dx * dx + dz * dz > r * r) continue;
      t.got = true;
      this.lay(this.scale);
      const isNew = !this.guide.has('t', t.kind);
      this.guide.quiet = true; // (the line below is this tooth's own: the book need not announce it as well)
      this.guide.earn('t', t.kind, true);
      this.guide.quiet = false;
      if (this.onTooth) this.onTooth(T[t.kind], t, isNew);
      break;
    }
    // shells
    if (G.debris.key !== this.debrisKey) this.readDebris();
    if (!this.landShells) this.landShells = G.landmarks.items.filter((it) => SHELL_OF[it.file]).map((it) => ({ id: SHELL_OF[it.file], x: it.x, z: it.z, r: it.r }));
    for (const list of [this.near, this.landShells]) {
      for (const s of list) {
        const dx = s.x - px, dz = s.z - pz, r = reach + s.r;
        if (dx * dx + dz * dz > r * r) continue;
        // (the first of each kind in a life says its name: only the book took note of it, and she walked on none the wiser)
        if (!this.guide.has('s', s.id)) this.guide.earn('s', s.id);
        if (this.said.life !== this.lifeSeed()) this.said = { life: this.lifeSeed(), ids: new Set() };
        if (!this.said.ids.has(s.id) && this.onShell && this.onShell(s)) this.said.ids.add(s.id);
      }
    }
  }
}
