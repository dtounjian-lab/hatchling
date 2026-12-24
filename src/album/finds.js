// What she can find on the sand for the field guide.
//
// Fossil shark teeth: a few small dark teeth scattered along the wrack line each life, placed from the life's
// seed (the room's seed in co-op, so both players see the same ones). Five kinds, each its own outline; the
// megalodon fragment is the rare one. Crawling over a tooth collects it.
// Shells: the whole shells already lying on the beach (the scattered kit shells of debris.js and the scanned
// landmark shells). Walking over one, or nosing it, adds its kind to the book.
//
// Nothing here runs per frame: the checks are made a few times a second, and only on the beach.
import * as THREE from 'three';
import { std, U } from '../core/shared.js';
import { beachY, groundHeight, groundNormal } from '../world/terrain.js';
import { wrackMask } from '../world/sand.js';
import { mulberry32, clamp } from '../core/util.js';
import { SHELLS, TEETH, byId } from './data.js';

const T = byId(TEETH);
const COMMON = TEETH.filter((t) => !t.rare);
const SHELL_OF = {};
for (const s of SHELLS) for (const f of s.from) SHELL_OF[f] = s.id;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- tooth shapes
// Outlines in a unit square: the root along the bottom (y = 0), the tip near y = 1. Serrated edges are cut in
// as the outline is walked.
function edge(sh, pts, saw = 0, n = 10) {
  // a smooth run through pts; with `saw`, small teeth along it
  const c = new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const N = saw ? n * 2 : 12;
  for (let i = 1; i <= N; i++) {
    const u = i / N, p = c.getPoint(u);
    if (saw && i % 2 && i < N) { const t = c.getTangent(u); p.x += t.y * saw; p.y -= t.x * saw; }
    sh.lineTo(p.x, p.y);
  }
}
const OUTLINE = {
  // a long narrow dagger, a little bent, on a forked root, with a small cusp at each shoulder
  sand_tiger(sh) {
    sh.moveTo(-0.3, 0.0);
    edge(sh, [[-0.3, 0.0], [-0.37, 0.12], [-0.3, 0.3], [-0.2, 0.36]]);
    sh.lineTo(-0.19, 0.5); sh.lineTo(-0.13, 0.38);
    edge(sh, [[-0.13, 0.38], [-0.1, 0.6], [-0.03, 0.85], [0.04, 1.0]]);
    edge(sh, [[0.04, 1.0], [0.09, 0.8], [0.12, 0.58], [0.13, 0.38]]);
    sh.lineTo(0.2, 0.5); sh.lineTo(0.21, 0.36);
    edge(sh, [[0.21, 0.36], [0.31, 0.3], [0.37, 0.12], [0.29, 0.0]]);
    edge(sh, [[0.29, 0.0], [0.16, 0.1], [0.0, 0.2], [-0.16, 0.1], [-0.3, 0.0]]);
  },
  // a narrow smooth blade standing on a wide flat root
  lemon(sh) {
    sh.moveTo(-0.5, 0.02);
    edge(sh, [[-0.5, 0.02], [-0.52, 0.12], [-0.4, 0.21], [-0.14, 0.25]]);
    edge(sh, [[-0.14, 0.25], [-0.09, 0.5], [-0.04, 0.8], [0.01, 1.0]]);
    edge(sh, [[0.01, 1.0], [0.06, 0.8], [0.1, 0.5], [0.15, 0.25]]);
    edge(sh, [[0.15, 0.25], [0.4, 0.21], [0.52, 0.12], [0.5, 0.02]]);
    edge(sh, [[0.5, 0.02], [0.25, 0.0], [0.0, 0.06], [-0.25, 0.0], [-0.5, 0.02]]);
  },
  // a broad saw edged triangle, leaning a little
  bull(sh) {
    sh.moveTo(-0.5, 0.02);
    edge(sh, [[-0.5, 0.02], [-0.53, 0.16], [-0.46, 0.3]]);
    edge(sh, [[-0.46, 0.3], [-0.26, 0.52], [-0.08, 0.78], [0.06, 1.0]], 0.014, 12);
    edge(sh, [[0.06, 1.0], [0.22, 0.76], [0.36, 0.52], [0.47, 0.3]], 0.014, 12);
    edge(sh, [[0.47, 0.3], [0.53, 0.16], [0.5, 0.02]]);
    edge(sh, [[0.5, 0.02], [0.24, 0.07], [0.0, 0.12], [-0.24, 0.07], [-0.5, 0.02]]);
  },
  // the cockscomb: the blade sweeps hard to one side over a deep notch, saw edged all round
  tiger(sh) {
    sh.moveTo(-0.5, 0.03);
    edge(sh, [[-0.5, 0.03], [-0.54, 0.16], [-0.5, 0.28]]);
    edge(sh, [[-0.5, 0.28], [-0.3, 0.55], [-0.02, 0.76], [0.26, 0.8], [0.46, 0.7]], 0.016, 14);
    edge(sh, [[0.46, 0.7], [0.3, 0.6], [0.2, 0.48], [0.19, 0.4]], 0.012, 6);
    edge(sh, [[0.19, 0.4], [0.3, 0.42], [0.42, 0.38], [0.52, 0.28]], 0.02, 5);
    edge(sh, [[0.52, 0.28], [0.55, 0.15], [0.5, 0.03]]);
    edge(sh, [[0.5, 0.03], [0.24, 0.07], [0.0, 0.11], [-0.24, 0.07], [-0.5, 0.03]]);
  },
  // a piece of a great broad tooth: one shoulder and half the blade, snapped off across
  megalodon(sh) {
    sh.moveTo(-0.52, 0.04);
    edge(sh, [[-0.52, 0.04], [-0.56, 0.2], [-0.5, 0.36]]);
    edge(sh, [[-0.5, 0.36], [-0.38, 0.56], [-0.26, 0.76], [-0.17, 0.92]], 0.01, 14);
    // the break: it runs down across the blade from near the tip to the other shoulder, uneven as snapped stone
    for (const [x, y] of [[-0.1, 0.9], [-0.03, 0.83], [0.02, 0.8], [0.07, 0.69], [0.16, 0.65], [0.2, 0.55], [0.3, 0.5], [0.34, 0.41], [0.43, 0.36], [0.5, 0.31]]) sh.lineTo(x, y);
    edge(sh, [[0.5, 0.31], [0.55, 0.17], [0.5, 0.04]]);
    edge(sh, [[0.5, 0.04], [0.25, 0.1], [0.0, 0.15], [-0.26, 0.1], [-0.52, 0.04]]);
  },
};
const GEO = {};
export function toothGeometry(kind) {
  if (GEO[kind]) return GEO[kind];
  const sh = new THREE.Shape();
  (OUTLINE[kind] || OUTLINE.bull)(sh);
  const thick = kind === 'megalodon' ? 0.07 : kind === 'sand_tiger' ? 0.05 : 0.04;
  const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.8, bevelSize: 0.028, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, -0.45, -thick / 2);
  g.rotateX(-Math.PI / 2); // lying flat: the tip toward -Z, the thickness up
  g.computeVertexNormals();
  return (GEO[kind] = g);
}
// (fossil colors: whatever minerals the seabed had. Blue-black, brown-black, slate, tan)
export const TOOTH_COLOR = { sand_tiger: 0x33373d, lemon: 0x4a3f35, bull: 0x2a2c30, tiger: 0x54463a, megalodon: 0x3d4148 };

const TOOTH_FRAG_HEAD = 'float gBlade = 0.0;';
// the blade is enamel, dark and glossy; the root is porous, paler and dull; a band of darker enamel sits between
const TOOTH_DIFFUSE = /* glsl */ `
  {
    float h = -vObj.z + 0.45;
    mat2 tr = mat2(0.8, -0.6, 0.6, 0.8);
    gBlade = smoothstep(0.24, 0.36, h + 0.05 * vnoise(vObj.xz * 9.0));
    // (the root of a fossil tooth is bone, not enamel: it takes the color of the sand and silt it lay in)
    vec3 root = mix(diffuseColor.rgb * 1.5, vec3(0.34, 0.28, 0.22), 0.6);
    root *= 0.72 + 0.3 * vnoise(tr * vObj.xz * 17.0) + 0.24 * vnoise(tr * tr * vObj.xz * 41.0 + 5.0);
    vec3 blade = diffuseColor.rgb * (0.8 + 0.35 * vnoise(tr * vObj.xz * 5.0 + 3.0));
    blade *= 1.0 - 0.25 * (smoothstep(0.3, 0.38, h) - smoothstep(0.42, 0.5, h));
    diffuseColor.rgb = mix(root, blade, gBlade);
  }`;
export function toothMaterial(plain = false) {
  if (plain) return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.05 });
  return std({ color: 0xffffff, roughness: 0.3, metalness: 0.05 }, {
    key: 'tooth_fossil', caustics: 0.4, rim: 0.12,
    fragHead: TOOTH_FRAG_HEAD, fragDiffuse: TOOTH_DIFFUSE,
    fragRoughness: 'roughnessFactor = mix(0.9, 0.3, gBlade);',
  });
}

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
    this.onShell = null; // (def) => void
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
    // one life in three, a piece of megalodon lies somewhere out toward the ends of the beach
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
      mine.forEach((x, i) => { x.mesh = m; x.i = i; m.setColorAt(i, c.set(TOOTH_COLOR[t.id]).offsetHSL(0, 0, (((i * 37) % 7) - 3) * 0.008)); });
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
    if (Object.keys(this.guide.state.s).length >= SHELLS.length) return;
    if (G.debris.key !== this.debrisKey) this.readDebris();
    if (!this.landShells) this.landShells = G.landmarks.items.filter((it) => SHELL_OF[it.file]).map((it) => ({ id: SHELL_OF[it.file], x: it.x, z: it.z, r: it.r }));
    for (const list of [this.near, this.landShells]) {
      for (const s of list) {
        const dx = s.x - px, dz = s.z - pz, r = reach + s.r;
        if (dx * dx + dz * dz > r * r || this.guide.has('s', s.id)) continue;
        if (this.guide.earn('s', s.id) && this.onShell) this.onShell(s);
      }
    }
  }
}
