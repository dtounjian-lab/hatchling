// Whole seashells along the tide line: ten kinds a collector on Venice beach knows by name.
//
// They lie as the sea leaves them, in drifts: a handful of kinds together, on the edge of the wash (wet, shining, deep
// in color) and up on the wrack line (dry, paler), some half in the sand, some showing their inside. Placed from the
// life's seed, so both players see the same ones; each keeps what she picks up herself, as with the teeth.
// Walking into one picks it up: it lifts, turns once close to the lens, its name beside it, and goes to the count.
//
// One file (tools/blender/shorekit.py makes it), one material, one draw call for all of them (a BatchedMesh), and one
// more in the shadow map. Every shell has a near and a far shape and is not drawn where it would be a few pixels.
import * as THREE from 'three';
import { U, std } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { mulberry32, clamp, lerp, smoothstep, damp } from '../core/util.js';
import { beachY, groundHeight, groundNormal } from './terrain.js';
import { swashFront } from './water.js';
import { SHELLS } from '../album/data.js';
import { TUNE } from '../tuning.js';

export const SHORE = SHELLS.filter((s) => s.shore); // { id, name, shore: 'common' | 'uncommon' | 'rare', cm, w }
const BY = Object.fromEntries(SHORE.map((s) => [s.id, s]));
const FILE = 'shore_shells';
const PER_LIFE = [60, 90]; // never fewer, never more
const GIFTS = 4, WEARERS = 2; // (and room for what the big waves leave on the sand, and for one on either turtle's back: play/beachcomb.js)

// how one can lie: [weight, turn about its own axes, how much of its height is in the sand (from, to)]. As modeled each lies
// on its side with its best face up (with a hollow up hardly any of it is sunk: the sand would stand level in there)
const LIE = {
  snail: [[0.42, [0, 0, 0], 0.02, 0.06], [0.33, [2.7, 0, 0.05], 0.1, 0.25], [0.25, [0.9, 0, 0.55], 0.38, 0.55]],
  moon: [[0.6, [0, 0, 0], 0.08, 0.2], [0.4, [1.5, 0, 0.3], 0.15, 0.4]],
  valve: [[0.58, [0, 0, 0], 0.05, 0.2], [0.27, [Math.PI, 0, 0], 0.04, 0.12], [0.15, [-0.75, 0, 0.35], 0.35, 0.5]],
  pair: [[0.7, [0, 0, 0], 0.08, 0.2], [0.3, [Math.PI, 0, 0], 0.05, 0.14]],
};
const FAMILY = { lace_murex: 'snail', banded_tulip: 'snail', horse_conch: 'snail', alphabet_cone: 'snail', shark_eye: 'moon', sunray_venus: 'valve', kittens_paw: 'valve', lions_paw: 'valve', angel_wing: 'pair', rose_petal_tellin: 'pair' };

// where the sea leaves things (the same lines the sand draws its shell hash along: sand.js)
const washLine = (x) => 5.5 - 0.6 * (1.6 * Math.sin(x * 0.053 + 2.9) + 0.8 * Math.sin(x * 0.211 + 0.7));
const wrackLine = (x) => 12.5 - (2.2 * Math.sin(x * 0.071 + 1.3) + 1.1 * Math.sin(x * 0.173 + 4.1));

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _e = new THREE.Euler(), _v4 = new THREE.Vector4(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- the file and the material (the chest uses both as well)
let KIT = null, MAT = null;
export function shoreKit() {
  return (KIT ||= Assets.model(FILE).then((g) => {
    const geo = {}; let src = null;
    g.scene.traverse((o) => { if (o.isMesh) { geo[o.name] = o.geometry; src ||= o.material; } });
    return { geo, mat: shoreMaterial(src) };
  }));
}
// vShell, one per shell: how wet it is, how high the sand stands it lies in, how high it stands itself, how much light it is held in
function shoreMaterial(src) {
  if (MAT) return MAT;
  const o = { color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 1 };
  for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap']) if (src[k]) o[k] = src[k];
  if (src.normalScale) o.normalScale = src.normalScale.clone();
  MAT = std(o, {
    key: 'seashell', caustics: 0.55, rim: 0.1,
    vertexHead: 'varying vec4 vShell;',
    vertexBody: /* glsl */ `
      #ifdef USE_BATCHING
        vWPos = (modelMatrix * batchingMatrix * vec4(transformed, 1.0)).xyz;
        vWNrm = normalize(mat3(modelMatrix) * mat3(batchingMatrix) * objectNormal);
        vShell = vColor; vColor = vec4(1.0);
      #else
        vShell = vec4(0.7, -9999.0, 1.0, 0.0);
      #endif`,
    fragHead: 'varying vec4 vShell; float gSand = 0.0; float gRose = 0.0;',
    fragDiffuse: /* glsl */ `
      {
        vec3 c = diffuseColor.rgb; float g = dot(c, vec3(0.3, 0.59, 0.11));
        // sun and salt make a dry one chalky; water brings the color back
        vec3 dry = mix(c, vec3(0.86, 0.82, 0.74) * (0.35 + 0.72 * g), 0.24);
        vec3 wet = max(vec3(0.0), mix(vec3(g), c, 1.12)) * 0.88;
        c = mix(dry, wet, vShell.x);
        // (the camera leans every rose toward orange, for the sky's sake: a shell that is pink of its own asks to be
        // left alone, see core/exposure.js)
        gRose = smoothstep(0.03, 0.2, max(0.0, min(c.r, c.b) - c.g) / max(c.r, 0.02));
        // grains of sand cling to the foot of it
        float up = (vWPos.y - vShell.y) / vShell.z;
        gSand = smoothstep(0.12, 0.0, up + 0.16 * (vnoise(vWPos.xz * 70.0 + vWPos.y * 50.0) - 0.35));
        c = mix(c, vec3(0.60, 0.53, 0.42) * mix(vec3(1.0), vec3(0.62, 0.58, 0.53), vShell.x), gSand * 0.8);
        diffuseColor.rgb = c;
      }`,
    fragRoughness: 'roughnessFactor = mix(clamp(mix(roughnessFactor * 1.35 + 0.1, roughnessFactor * 0.42, vShell.x), 0.055, 1.0), 0.9, gSand);',
    fragAO: '{ float f = mix(0.5, 1.0, smoothstep(0.0, 0.32, (vWPos.y - vShell.y) / vShell.z)); reflectedLight.indirectDiffuse *= f; reflectedLight.indirectSpecular *= f; }',
    fragEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * vShell.w;',
  });
  const patch = MAT.onBeforeCompile;
  MAT.onBeforeCompile = (sh, r) => { patch(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = 1.0 - 0.75 * gRose * (1.0 - gSand);'); };
  return MAT;
}

// What fills a third of the picture for a hatchling is a small thing to her when she comes back. (Held as large as then, a shell stood taller than the volunteer)
export const grownUp = (P) => lerp(1, 0.28, smoothstep(0.5, 1.8, P.size)); // (at half the size a tooth still stood as high as the houses behind the dunes: the lens is wide on her way up the beach)

export class Seashells {
  constructor(game) {
    this.game = game; game.seashells = this;
    this.items = []; // { kind, x, z, y, yaw, lie, grow, bury, rank, got, len, wet, i }
    this.near = [];
    this.held = []; // the one being shown, and at most one waiting behind it; the rest go straight to the count
    this.mesh = null; this.seed = null; this.scale = 0; this.lookT = 0;
    this.tier = { near: 90, gone: 5, part: 1 };
    this.name = el('shell-name', '<b></b><small></small>');
    this.count = el('shell-count', '<span>Seashells</span> <b>0</b>');
    (document.getElementById('hud') || document.body).append(this.name);
    (document.querySelector('.hud-tr') || document.body).append(this.count);
  }

  // called while the title loads
  async load() {
    const kit = await shoreKit(), max = PER_LIFE[1] + 4 + GIFTS + WEARERS;
    let verts = 0, idx = 0;
    for (const k in kit.geo) { verts += kit.geo[k].attributes.position.count; idx += kit.geo[k].index.count; }
    const m = (this.mesh = new THREE.BatchedMesh(max, verts, idx, kit.mat));
    m.name = 'seashells'; m.frustumCulled = false; m.sortObjects = false; m.castShadow = m.receiveShadow = true; m.userData.shadowDone = true;
    this.shape = {};
    for (const s of SHORE) {
      const far = kit.geo[s.id + '_far'];
      this.shape[s.id] = { near: m.addGeometry(kit.geo[s.id]), far: m.addGeometry(far), pts: far.attributes.position };
    }
    for (let i = 0; i < max; i++) { m.addInstance(this.shape[SHORE[0].id].far); m.setVisibleAt(i, false); m.setColorAt(i, _v4.set(0.5, 0, 1, 0)); }
    m.visible = false;
    this.game.scene.add(m);
    this.gifts = Array.from({ length: GIFTS }, (_, k) => ({ kind: SHORE[0].id, x: 0, z: 0, yaw: 0, lie: 0, sway: 0, grow: 1, bury: 0.05, rank: 0, got: true, wet: 1, i: PER_LIFE[1] + 4 + k, gift: true }));
    this.worn = Array.from({ length: WEARERS }, (_, k) => ({ i: PER_LIFE[1] + 4 + GIFTS + k, kind: null, t: 0, bird: null }));
    this.setTier(this.game.quality.tier);
  }
  setTier(t) {
    // (the same shells on every tier, in the same places; the smaller machines leave some of the common ones out)
    this.tier = t.id === 'low' ? { near: 170, gone: 9, part: 0.62 } : t.id === 'medium' ? { near: 130, gone: 6, part: 0.82 } : { near: 85, gone: 4, part: 1 };
    this.lookT = 0;
  }

  // Does this one lie there for her? What is left out is neither drawn nor to be had: nobody may be sent to it, either (play/beachcomb.js)
  lies(it) { return !it.got && (it.rank < this.tier.part || BY[it.kind].shore !== 'common'); }

  // ---------------------------------------------------------------- where they lie, this life
  // others: things of the same life already lying there ({ x, z }: the teeth)
  scatter(seed, others = []) {
    this.seed = seed; this.scale = 0; this.held.length = 0; this.near.length = 0;
    const G = this.game, R = mulberry32((seed ^ 0x5ea5e11) >>> 0), r = (a, b) => a + (b - a) * R(), bell = () => (R() + R() + R()) / 1.5 - 1;
    const solid = G.obstacles || [], lying = (G.landmarks ? G.landmarks.items : []);
    const list = [];
    const free = (x, z, d) => Math.abs(x) < 41 && z > 2.6 && z < 24
      && !solid.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.35) && !lying.some((it) => Math.hypot(it.x - x, it.z - z) < it.r * 1.05 + 0.15)
      && !others.some((o) => Math.hypot(o.x - x, o.z - z) < 0.6) && !list.some((o) => Math.hypot(o.x - x, o.z - z) < d + BY[o.kind].cm * 0.028);
    // (her way from the nest to the water stays open: she should meet a few, not sweep the beach)
    const aside = (x, z) => Math.abs(x) > 1.9 || R() < 0.12;
    const pick = (kinds) => { let k = R() * kinds.reduce((a, s) => a + s.w, 0); for (const s of kinds) { k -= s.w; if (k <= 0) return s; } return kinds[0]; };
    const lay = (s, x, z, rank) => {
      const F = LIE[FAMILY[s.id]]; let k = R(), lie = F.length - 1;
      for (let i = 0; i < F.length; i++) { k -= F[i][0]; if (k <= 0) { lie = i; break; } }
      if (s.shore === 'rare') lie = 0; // (the one worth a walk shows itself)
      const L = F[lie];
      list.push({ kind: s.id, x, z, yaw: r(0, 6.283), lie, sway: r(-0.22, 0.22), grow: r(0.82, 1.16), bury: r(L[2], L[3]), rank, got: false, wet: 0, i: list.length });
    };
    const common = SHORE.filter((s) => s.shore === 'common'), odd = SHORE.filter((s) => s.shore === 'uncommon'), rare = SHORE.filter((s) => s.shore === 'rare');
    // the drifts: two not far from her way down, the others all along the beach, denser toward the middle
    const drifts = [];
    const sides = R() < 0.5 ? 1 : -1;
    drifts.push([sides * r(3.6, 6.5), 'wrack'], [-sides * r(4, 8), 'wash']);
    for (let i = 0; i < 12; i++) { const u = (Math.floor(i / 2) + r(0.1, 0.9)) / 6, x = (i % 2 ? 1 : -1) * lerp(8, 39, Math.pow(u, 1.15)); drifts.push([x, i % 5 === 4 ? 'high' : (i >> 1) % 2 ? 'wash' : 'wrack']); }
    let oddLeft = 13, turn = Math.floor(R() * odd.length); // (by turns: every life has some of each)
    for (const [cx, where] of drifts) {
      const mine = []; while (mine.length < 3) { const s = pick(common); if (!mine.includes(s)) mine.push(s); }
      const n = Math.round(r(5, 8)), long = r(0.75, 1.5), off = where === 'high' ? r(3, 7) : 0, tilt = r(-0.12, 0.12);
      const special = oddLeft > 0 && R() < 0.85 ? odd[turn++ % odd.length] : null;
      for (let i = 0; i < n; i++) {
        const s = special && (i === 1 || (i === 4 && R() < 0.3)) ? special : pick(mine);
        for (let t = 0; t < 14; t++) {
          const dx = bell() * long * (1 + t * 0.12), x = cx + dx;
          const z = (where === 'wash' ? washLine(x) : wrackLine(x)) + off + bell() * (0.42 + t * 0.06) + dx * tilt;
          if (!free(x, z, 0.16) || !aside(x, z)) continue;
          lay(s, x, z, i / n); if (s === special) oddLeft--;
          break;
        }
        if (list.length >= PER_LIFE[1] - 6) break;
      }
    }
    // a few on their own, for whoever walks
    for (let i = 0, t = 0; (i < 8 || list.length < PER_LIFE[0]) && t < 400 && list.length < PER_LIFE[1] - 2; t++) {
      const x = r(-39, 39), z = R() < 0.5 ? washLine(x) + bell() * 1.4 : wrackLine(x) + bell() * 1.8;
      if (free(x, z, 0.5) && aside(x, z)) { lay(pick(common), x, z, 0.3); i++; }
    }
    // one rare one a life, in one life out of three a second, each well away from the way down
    const two = R() < 1 / 3, first = R() < 0.5 ? 0 : 1, side = R() < 0.5 ? -1 : 1;
    for (let k = 0; k < (two ? 2 : 1); k++) for (let t = 0; t < 200; t++) {
      const x = (k ? -side : side) * r(17, 38), z = R() < 0.6 ? wrackLine(x) + r(-0.8, 0.8) : washLine(x) + r(0, 1.2);
      if (!free(x, z, 0.7)) continue;
      lay(rare[(first + k) % 2], x, z, 0); break;
    }
    this.items = list.concat(this.gifts || []); for (const g of this.gifts || []) g.got = true;
    // (after a reload the ones she has are gone from the sand)
    const had = G.stats && G.stats.shore;
    if (had && had.seed === seed) for (const i of had.got) if (list[i]) list[i].got = true;
    for (let i = 0; i < this.mesh.instanceCount; i++) this.mesh.setVisibleAt(i, false);
  }

  // Put every one on the sand at the size the beach is drawn at (things on the sand are scaled to her).
  lay(scale) {
    this.scale = scale;
    // (to a grown turtle they are specks at their true size: drawn larger for her, so the beach still has shells on it)
    const k = lerp(1.15, 2.1, smoothstep(6, 2.2, scale));
    this.k = k;
    for (const it of this.items) if (!it.air && !(it.gift && it.got)) this.settle(it);
    this.lookT = 0;
  }
  // one of them, where it lies
  settle(it) {
    const s = BY[it.kind], L = LIE[FAMILY[it.kind]][it.lie], P = this.shape[it.kind].pts;
    it.len = (s.cm / 100) * this.scale * this.k * it.grow;
    if (it.q === undefined) {
      // how it lies, and from that how deep its lowest point is and how high it stands
      it.q = new THREE.Quaternion().setFromEuler(_e.set(0, it.yaw, 0)).multiply(_q2.setFromEuler(_e.set(L[1][0] + it.sway, L[1][1], L[1][2] + it.sway * 0.6, 'XYZ')));
      let lo = 1e9, hi = -1e9;
      for (let i = 0; i < P.count; i++) { _p.fromBufferAttribute(P, i).applyQuaternion(it.q); if (_p.y < lo) lo = _p.y; if (_p.y > hi) hi = _p.y; }
      it.lo = lo; it.hi = hi; it.quat = new THREE.Quaternion(); it.pos = new THREE.Vector3();
    }
    const ground = Math.max(beachY(it.x, it.z), groundHeight(it.x, it.z));
    groundNormal(it.x, it.z, _n);
    it.ground = ground;
    it.quat.setFromUnitVectors(UP, _n).multiply(it.q);
    it.pos.set(it.x, ground - (it.lo + (it.hi - it.lo) * it.bury) * it.len, it.z);
    it.damp = Math.max(smoothstep(9.5, 4.5, it.z) * 0.5, 0.06); // (the tide was here this morning)
    it.wet = Math.max(it.wet, it.damp);
    this.put(it);
  }
  // a big wave sets one down (k: which of the few there is room for), and another takes it away again
  bring(k, kind, x, z, yaw, len = 1) { const g = this.gifts && this.gifts[k]; if (!g || !this.scale || g.air) return null; Object.assign(g, { kind, x, z, yaw, wet: 1, got: false, fine: null, shown: null, q: undefined, grow: len }); this.settle(g); return g; }
  fetch(k) { const g = this.gifts && this.gifts[k]; if (g && !g.air) g.got = true; }

  // ---------------------------------------------------------------- one on her back (who: 0 hers, 1 her partner's)
  wear(who, kind) { const w = this.worn && this.worn[who]; if (!w || !this.shape[kind]) return; w.kind = kind; w.t = 0; w.bird = null; w.fly = 0; this.mesh.setGeometryIdAt(w.i, this.shape[kind].near); this.mesh.setVisibleAt(w.i, true); w.q = null; }
  // (it is gone from there: with whoever took it, or up and away)
  shed(who, taker) { const w = this.worn && this.worn[who]; if (!w || !w.kind) return; w.bird = taker || { pos: null }; w.fly = 1e-6; w.from = (w.at || this.game.player.pos).clone(); w.up = 0; }
  // (one that has just come off, in the light between two parts of her life: nobody sees it go)
  forget() { for (const w of this.worn || []) if (w.fly) w.fly = 9; }
  backs(dt) {
    for (let who = 0; who < (this.worn ? this.worn.length : 0); who++) {
      const w = this.worn[who], P = who ? this.game.players.find((q) => q.remote) : this.game.player; if (!w.kind) continue;
      const M = P && P.model, L = TUNE.shore.finds.worn * (P ? P.size : 0.34); w.t += dt; w.at ||= new THREE.Vector3(); w.turn ||= new THREE.Quaternion();
      if (!w.q) { // how it sits: its mouth down, as low as it goes
        w.q = new THREE.Quaternion().setFromEuler(_e.set(0, 0.5, 0)); let lo = 1e9; const pts = this.shape[w.kind].pts; for (let i = 0; i < pts.count; i++) { _p.fromBufferAttribute(pts, i).applyQuaternion(w.q); if (_p.y < lo) lo = _p.y; } w.lo = lo;
      }
      if (w.fly) {
        // carried off: under the feet of the one that has it, or tumbling away over the sand
        w.fly += dt; if (w.fly > 2.6) { w.kind = null; this.mesh.setVisibleAt(w.i, false); continue; }
        const T = w.bird.pos; if (T) { _p.copy(T).y -= 0.24; w.at.lerp(_p, 1 - Math.exp(-14 * dt)); } else { const k = w.fly; w.at.set(w.from.x + (w.i % 2 ? 1 : -1) * k * 1.3, w.from.y + k * 2.4 - k * k * 2.6, w.from.z + k * 0.7); w.at.y = Math.max(w.at.y, groundHeight(w.at.x, w.at.z) - 0.1); }
        w.turn.premultiply(_q.setFromAxisAngle(UP, dt * (T ? 1.5 : 7)));
        _s.setScalar(L * smoothstep(2.6, 2.1, w.fly));
      } else {
        // (where she turns to glass before the lens, it goes with her)
        if (!M || !P.visible || !M.group.visible) { this.mesh.setVisibleAt(w.i, false); w.off = true; continue; } if (w.off) { w.off = false; this.mesh.setVisibleAt(w.i, true); }
        const g = M.shell.geometry; if (!g.boundingBox) g.computeBoundingBox(); M.group.updateWorldMatrix(true, false);
        const land = Math.min(1, w.t / 0.28), hop = 1 + 0.5 * Math.sin(land * Math.PI) * (1 - land); // (it sets itself down)
        _p.set(0, M.shell.position.y + g.boundingBox.max.y * M.shell.scale.y - 0.012, -0.05).applyMatrix4(M.group.matrixWorld); M.group.getWorldQuaternion(_q);
        w.at.copy(_p); w.turn.copy(_q).multiply(w.q); w.k = damp(w.k ?? 1, P.seen < 0.55 ? 0 : 1, 14, dt); _s.setScalar(L * hop * Math.max(0.001, w.k)); _p.set(0, -w.lo * L * 0.9, 0).applyQuaternion(_q); w.at.add(_p);
      }
      this.mesh.setMatrixAt(w.i, _m.compose(w.at, w.turn, _s)); this.mesh.setColorAt(w.i, _v4.set(P && P.mode === 'swim' ? 1 : 0.55, -9999, 1, 0));
    }
  }
  put(it) { this.mesh.setMatrixAt(it.i, _m.compose(it.pos, it.quat, _s.setScalar(it.len))); this.dress(it, 0); }
  dress(it, light) { this.mesh.setColorAt(it.i, _v4.set(it.wet, it.ground, Math.max(0.004, (it.hi - it.lo) * it.len), light)); }

  // ---------------------------------------------------------------- every frame, after the lens has moved
  update(dt) {
    const G = this.game, P = G.player, cam = G.camera, M = this.mesh;
    if (!M || this.seed === null || !G.debris) return;
    const on = G.smallShown !== false && G.shoreSeen !== false && cam.position.z > -40 && cam.position.y > -1 && (G.state === 'play' || G.state === 'title');
    this.backs(dt);
    M.visible = on || !!(this.worn && this.worn.some((w) => w.kind));
    if (!on) { if (this.metT > 0) { this.metT = 0; this.name.classList.remove('show'); } if (this.held.length) this.drop(); this.tally(false); return; }
    const scale = G.debris.scale;
    if (Math.abs(scale - this.scale) > 1e-3) this.lay(scale);
    this.lookT -= dt;
    if (this.lookT <= 0) { this.look(0.12 - this.lookT); this.lookT = 0.12; }
    const walking = G.state === 'play' && !G.frozen && P.mode === 'land' && P.alive && P.visible && G.chapterIndex > 0;
    this.tally(walking);
    const wading = G.state === 'play' && !G.frozen && P.mode === 'swim' && P.alive && P.visible && G.chapterIndex > 0 && P.pos.z > -1; // (a hand of water over it is no reason to miss it)
    if (walking || wading) for (const it of this.near) {
      if (it.got || (wading && P.pos.y - it.pos.y > P.size * 1.1)) continue;
      const dx = it.x - P.pos.x, dz = it.z - P.pos.z, r = P.size * 0.46 + it.len * 0.36 + (it.gift ? 0.16 : 0);
      if (dx * dx + dz * dz < r * r) { if (it.gift && this.onGift) this.onGift(it); else this.take(it); }
    }
    if (this.held.length) { if (G.state !== 'play' || G.frozen) this.drop(); else this.carry(dt); }
    if (this.showing) this.metT = 0; else if (this.metT > 0 && (this.metT -= dt) <= 0) this.name.classList.remove('show');
  }
  // which shape each needs from here, which are too small to see, and which the last wave has run over
  look(dt) {
    const G = this.game, cam = G.camera, c = cam.position, M = this.mesh, T = this.tier, P = G.player.pos;
    const px = window.innerHeight / (2 * Math.tan((cam.fov * Math.PI) / 360));
    this.near.length = 0;
    for (const it of this.items) {
      if (it.got && !it.air) { if (it.shown !== false) { M.setVisibleAt(it.i, false); it.shown = false; } continue; }
      const size = it.len * px / Math.max(0.05, Math.hypot(c.x - it.pos.x, c.y - it.pos.y, c.z - it.pos.z));
      const show = it.air || (size > T.gone && this.lies(it)), fine = it.air || size > T.near * (it.fine ? 0.85 : 1);
      if (show !== it.shown) { M.setVisibleAt(it.i, show); it.shown = show; }
      if (fine !== it.fine) { M.setGeometryIdAt(it.i, this.shape[it.kind][fine ? 'near' : 'far']); it.fine = fine; }
      if (it.air || !show) continue;
      if (Math.abs(it.x - P.x) < 3 && Math.abs(it.z - P.z) < 3) this.near.push(it);
      if (it.z < 12) {
        const over = swashFront(it.x, G.time).f > it.z, w = over ? 1 : it.damp + (it.wet - it.damp) * Math.exp(-dt / 22);
        if (Math.abs(w - it.wet) > 0.004) { it.wet = w; this.dress(it, 0); }
      }
    }
  }

  // ---------------------------------------------------------------- picking up
  take(it) {
    const G = this.game, S = G.stats, s = BY[it.kind];
    it.got = true;
    if (!this.held.length) this.arrived = S.seashells || 0; // (the small ones count at once: without this the number went back by one while a shell was in the air)
    S.seashells = (S.seashells || 0) + 1;
    if (!S.shore || S.shore.seed !== this.seed) S.shore = { seed: this.seed, got: [] };
    if (!it.gift) S.shore.got.push(it.i);
    // the book, and one of a kind a life for the chest
    const book = G.album && G.album.guide;
    if (book) { book.quiet = true; book.earn('s', it.kind, true); book.quiet = false; }
    if (G.treasures && G.home) G.treasures.give(it.kind, { once: `shore.${this.seed}.${it.kind}`, quiet: true });
    if (G.album && G.album.finds) G.album.finds.scale = 0; // (its glint goes out)
    // one is shown, one may wait; more than that go straight to the count. (One at a time, whatever it is: the teeth and the glass are held up
    // in the same place by play/findShow.js, which says when it is busy)
    const waits = this.held.some((h) => h.phase === 'wait'), free = !this.showing && !(this.busy && this.busy());
    it.air = true; it.fine = null; it.shown = null; this.lookT = 0;
    const h = { it, phase: waits ? 'off' : 'wait', t: 0, n: S.seashells, from: it.pos.clone(), q: it.quat.clone(), len: it.len, wet: it.wet };
    this.held.push(h); this.sound(s, waits ? 0.5 : 1);
    if (free && !waits) this.hold(h);
  }
  get showing() { return this.held.some((h) => h.phase === 'show'); }
  // now it is held up, with its name. (One of them she wears: play/beachcomb.js says which)
  hold(h) { h.phase = 'show'; h.t = 0; this.say(BY[h.it.kind]); h.back = !!(this.wants && this.wants(h.it.kind)); }
  // somebody else has something to name (a tooth, a piece of glass: play/findShow.js)
  tell(name, rare, sec) { if (this.showing) return; this.say({ name, shore: rare ? 'rare' : 'common' }); this.metT = sec; }
  // the smaller shells that lie about everywhere (finds.js): the first of each kind says its name, and counts
  met(s, counts) {
    if (this.game.player.size > 1.2) return false; // (she is grown, and home for one thing: a name with nothing to be seen beside it only stood in the way)
    if (this.held.length || this.metT > 0 || (this.busy && this.busy()) || !this.mesh || !this.mesh.visible) return false; // (one name at a time: the next of its kind will do)
    if (counts) this.game.stats.seashells = (this.game.stats.seashells || 0) + 1;
    this.say({ name: s.name, shore: 'common' }); this.metT = 1.7; this.sound(SHORE[Math.abs(s.name.length) % SHORE.length], 0.6); this.tickSound(); return true;
  }
  say(s) {
    const n = this.name;
    n.querySelector('b').textContent = s.name;
    n.querySelector('small').textContent = s.shore === 'rare' ? 'A rare one' : s.shore === 'uncommon' ? 'Uncommon' : '';
    n.classList.toggle('rare', s.shore === 'rare'); n.classList.add('show');
  }
  carry(dt) {
    const G = this.game, cam = G.camera, H = this.held, P = G.player;
    const waiting = H.some((h) => h.phase === 'wait'), showing = H.find((h) => h.phase === 'show');
    const tan = Math.tan((cam.fov * Math.PI) / 360), D = clamp(cam.position.distanceTo(P.pos) * 0.5, 0.35, 3);
    // a place on the screen (-1..1 both ways), as far from the lens as they are held
    const at = (x, y, out) => out.set(x * tan * cam.aspect * D, y * tan * D, -D).applyQuaternion(cam.quaternion).add(cam.position);
    const big = 2 * tan * D * grownUp(P); // (the height of the screen, out there)
    for (let k = H.length - 1; k >= 0; k--) {
      const h = H[k], it = h.it, rare = BY[it.kind].shore === 'rare';
      h.t += dt * (h.phase === 'show' && waiting ? 1.45 : 1);
      if (h.phase === 'wait') {
        // it goes along over her back until the one before it is on its way
        const u = smoothstep(0, 0.3, h.t);
        it.pos.copy(h.from); it.pos.y += u * P.size * 1.1 + Math.sin(h.t * 4) * 0.01; _b.copy(P.pos).y += P.size * 1.3; it.pos.lerp(_b, smoothstep(0.25, 0.9, h.t));
        it.quat.copy(h.q).premultiply(_q.setFromAxisAngle(UP, h.t * 2.2)); it.len = lerp(h.len, Math.min(h.len, P.size * 0.5), smoothstep(0.1, 0.6, h.t)); // (small up there: as large as it lay it hung before the lens and the words)
        if (!showing && !(this.busy && this.busy())) { h.from.copy(it.pos); h.q.copy(it.quat); h.len = it.len; this.hold(h); }
      } else if (h.phase === 'show') {
        const up = 0.38, stay = rare ? 1.9 : 1.2, end = up + stay, off = 0.42;
        const u = smoothstep(0, up, h.t), v = smoothstep(end, end + off, h.t), size = big * (rare ? 0.34 : 0.28);
        at(HOLD[0], HOLD[1], _a);
        it.pos.lerpVectors(h.from, _a, u); it.pos.y += Math.sin(u * Math.PI) * 0.06 * D;
        // one turn, easing out as it comes round to its best side
        const w = clamp(h.t / (end + 0.1), 0, 1), turn = (1 - Math.pow(1 - w, 1.7)) * Math.PI * 2;
        _q.copy(cam.quaternion).multiply(_q2.setFromEuler(_e.set(0, turn - 0.35, 0))).multiply(_q2.setFromEuler(_e.set(0.72, 0, 0.12)));
        it.quat.copy(h.q).slerp(_q, u);
        it.len = lerp(h.len, size, u);
        it.wet = lerp(h.wet, 1, u * 0.7);
        if (v > 0 && h.back) { const l = TUNE.shore.finds.worn * P.size; _b.copy(P.pos).y += P.size * 0.3; it.pos.lerp(_b, v); it.pos.y += Math.sin(v * Math.PI) * 0.09 * D; it.len = lerp(it.len, l, v); this.name.classList.remove('show'); }
        else if (v > 0) { if (!h.corner) h.corner = this.corner(); at(h.corner[0], h.corner[1], _b); it.pos.lerp(_b, v); it.len *= 1 - 0.86 * v; this.name.classList.remove('show'); }
        if (h.t >= end + off) { this.done(h, k); if (h.back && this.onBack) this.onBack(it.kind); continue; }
        this.shine = u * (1 - v);
      } else {
        const v = smoothstep(0, 0.6, h.t);
        if (!h.corner) h.corner = this.corner();
        at(h.corner[0], h.corner[1], _b);
        it.pos.lerpVectors(h.from, _b, v); it.pos.y += Math.sin(v * Math.PI) * 0.12 * D;
        it.quat.copy(h.q).premultiply(_q.setFromAxisAngle(UP, v * 5)); it.len = lerp(h.len, big * 0.035, v);
        if (h.t >= 0.6) { this.done(h, k); continue; }
      }
      this.mesh.setMatrixAt(it.i, _m.compose(it.pos, it.quat, _s.setScalar(it.len)));
      // (held up to the light: by day the sun is enough, at night it carries a little of its own)
      this.dress(it, h.phase === 'show' ? this.shine * lerp(0.34, 0.08, U.uDay.value) : 0);
    }
  }
  corner() {
    const b = this.count.getBoundingClientRect();
    if (!b.width) return [0.9, 0.86];
    return [((b.left + b.width * 0.5) / window.innerWidth) * 2 - 1, 1 - ((b.top + b.height * 0.5) / window.innerHeight) * 2];
  }
  done(h, k) {
    this.held.splice(k, 1);
    h.it.air = false; this.mesh.setVisibleAt(h.it.i, false); h.it.shown = false;
    this.arrived = Math.max(this.arrived || 0, h.n);
    this.count.classList.remove('bump'); void this.count.offsetWidth; this.count.classList.add('bump');
    this.tickSound();
  }
  // the chapter ends with one still in the air: it is hers all the same
  drop() {
    for (const h of this.held) { h.it.air = false; this.mesh.setVisibleAt(h.it.i, false); h.it.shown = false; if (h.back && this.onBack) this.onBack(h.it.kind); }
    this.held.length = 0; this.name.classList.remove('show'); this.arrived = this.game.stats.seashells || 0;
  }
  tally(show) {
    const n = this.held.length ? this.arrived || 0 : this.game.stats.seashells || 0;
    show &&= n > 0; // (nothing in the corner until the first one is there)
    if (show !== this.tallyOn) { this.count.classList.toggle('show', show); this.tallyOn = show; }
    if (n !== this.tallyN) { this.count.lastElementChild.textContent = n; this.tallyN = n; }
  }
  // the ones a careful eye is helped to (finds.js draws a small glint over them)
  rares() { return this.items.filter((it) => !it.got && it.pos && BY[it.kind].shore === 'rare'); }

  // a small clink, shell on shell, and one breath of a chord. Rarer ones breathe longer
  sound(s, v) {
    const A = this.game.audio;
    if (!A || !A.ready) return;
    const t = A.now, k = SHORE.indexOf(s), f = 2350 + k * 130, note = (n) => 440 * 2 ** ((n - 69) / 12);
    A.noiseHit(t, 0.05, 'bandpass', 5200, 3000, 0.05 * v, 2.5);
    A.tone(t, 'sine', f, f * 0.985, 0.16, 0.05 * v); A.tone(t + 0.055, 'sine', f * 1.51, f * 1.5, 0.1, 0.022 * v);
    if (v < 1) return;
    const root = [62, 64, 66, 69, 71][k % 5], chord = s.shore === 'rare' ? [0, 7, 12, 16, 19, 24] : s.shore === 'uncommon' ? [0, 7, 12, 16] : [0, 7, 12];
    chord.forEach((n, i) => A.pluck(t + 0.09 + i * (s.shore === 'rare' ? 0.11 : 0.05), note(root + n), 0.055));
  }
  tickSound() { const A = this.game.audio; if (A && A.ready) A.tone(A.now, 'sine', 3300, 3260, 0.07, 0.018); }
}
const HOLD = [0.26, 0.3]; // where on the screen it is held (the name stands under it: .shell-name in style.css)
function el(cls, html) { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; }
