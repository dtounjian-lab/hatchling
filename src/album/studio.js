// The book's studio: photographs one animal, shell, tooth or hitchhiker on its own, against nothing, for a
// plate in the field guide. It uses the game's renderer and the game's own models (no pictures are shipped),
// draws into a small off-screen target while the book is open, and hands back a PNG with a clear background.
// A plate for something not yet met is the same picture shown as a soft silhouette (the page does that).
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Assets } from '../core/assets.js';
import { CS } from '../world/skyfx.js';
import { TurtleModel, turtleGeos, computeRig, flipperPose, newPose, loadTurtleSpecies } from '../player/turtleModel.js';
import { SPECIES as TURTLES } from '../species.js';
import { JELLY_KINDS } from '../creatures/jellies.js';
import { toothGeometry, toothLook } from './tooth.js';
import { shoreKit } from '../world/shells.js'; // [shells]
import { wearSubject } from './accessories.js';

// which way the lens looks at each kind of subject: `dir` from the subject toward the lens, `up` on the page
const VIEWS = {
  side: { dir: [1, 0.1, 0.24], up: [0, 1, 0] }, // fish, sharks, whales: in profile, nose to the left
  top: { dir: [0.12, 1, -0.42], up: [0, 0, 1] }, // rays: from above, nose up the page
  three: { dir: [0.7, 0.6, 0.62], up: [0, 1, 0] }, // shells, crabs, turtles: over the shoulder
  low: { dir: [0.85, 0.28, 0.6], up: [0, 1, 0] }, // things that stand up from the ground
  flat: { dir: [0.0, 1, 0.08], up: [0, 0, -1] }, // a tooth lying on the table, tip up the page
  jelly: { dir: [0.9, 0.16, 0.42], up: [0, 1, 0] },
  shell: { dir: [0.22, 0.62, 0.78], up: [0, 1, 0] }, // [shells] its face, from a little above
  behind: { dir: [-0.62, 0.6, -0.7], up: [0, 1, 0] }, // her, from over her tail: what rides on her back
  under: { dir: [0.66, -0.55, 0.42], up: [0, 1, 0] }, // and from below: what rides under her
};
const SS = 2; // drawn at twice the size and scaled down: that is the antialiasing

// linear light to the screen's curve, through a table (a power per pixel would be felt)
const LUT = new Uint8Array(4097);
for (let i = 0; i <= 4096; i++) { const v = i / 4096; LUT[i] = Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); }

const _box = new THREE.Box3(), _c = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _v = new THREE.Vector3(), _col = new THREE.Color();

// a plain copy of a kit material: the studio has its own lights and none of the sea's shader work
const PLAIN = new Map();
function plain(src, o = {}) {
  const key = src.uuid + (o.key || '');
  let m = PLAIN.get(key);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ color: src.color ? src.color.clone() : new THREE.Color(0xffffff), roughness: src.roughness ?? 0.7, metalness: Math.min(src.metalness ?? 0, 0.3) });
  for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (src[k]) m[k] = src[k];
  if (src.normalScale) m.normalScale.copy(src.normalScale);
  if (src.alphaTest > 0 || o.cut) { m.alphaTest = 0.5; m.side = THREE.DoubleSide; }
  if (src.side === THREE.DoubleSide) m.side = THREE.DoubleSide;
  m.vertexColors = false;
  if (o.tint) m.color.multiply(_col.set(o.tint));
  PLAIN.set(key, m);
  return m;
}
// glass animals: what pigment the atlas has, plus the rim a real bell shows against dark water
function glass(src) {
  const key = src.uuid + 'glass';
  let m = PLAIN.get(key);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ map: src.map || null, color: 0xffffff, roughness: 0.35, metalness: 0, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  m.vertexColors = false;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', /* glsl */ `#include <dithering_fragment>
      {
        float fr = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 1.6);
        gl_FragColor.rgb = gl_FragColor.rgb * (0.55 + 0.45 * gl_FragColor.a) + vec3(0.62, 0.82, 0.95) * (fr * 0.5 + 0.06);
        gl_FragColor.a = clamp(gl_FragColor.a * 0.9 + fr * 0.6 + 0.16, 0.0, 1.0);
      }`);
  };
  m.customProgramCacheKey = () => 'album_glass';
  PLAIN.set(key, m);
  return m;
}

export class Studio {
  constructor(game) {
    this.game = game;
    this.r = game.renderer;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(15, 1.5, 0.01, 500);
    this.stage = new THREE.Group();
    this.stage.position.set(0, 400, 0); // well clear of the sea and its caustics
    this.scene.add(this.stage);
    // lights ride with the lens: a warm key from over its left shoulder, cool sky all round, a rim from behind
    this.rig = new THREE.Group();
    this.scene.add(this.rig);
    this.key = new THREE.DirectionalLight(0xfff0dc, 3.0);
    this.rim = new THREE.DirectionalLight(0xa8d6ff, 2.2);
    this.low = new THREE.DirectionalLight(0x9fc4d6, 0.7);
    for (const l of [this.key, this.rim, this.low]) { this.rig.add(l); this.rig.add(l.target); l.target.position.set(0, 0, 0); }
    this.key.position.set(-0.55, 0.8, 0.9); this.rim.position.set(0.8, 0.45, -0.9); this.low.position.set(0.2, -1, 0.5);
    this.hemi = new THREE.HemisphereLight(0xd4e6ff, 0x34424c, 2.0);
    this.scene.add(this.hemi);
    this.targets = new Map();
    this.cache = new Map(); // art key -> subject
    this.landmarks = new Map();
    this.turtleReady = new Set();
    this.failed = false;
  }

  target(w, h) {
    const k = w + 'x' + h;
    let t = this.targets.get(k);
    if (!t) {
      t = { rt: new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: true, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), buf: new Float32Array(w * h * 4), big: document.createElement('canvas') };
      t.big.width = w; t.big.height = h;
      this.targets.set(k, t);
    }
    return t;
  }

  // Photograph `obj` (an Object3D). Returns a data URL, or null if the renderer would not give the pixels back.
  // top, front: frame only that share of the subject, from its top down or from its nose back (long trailing
  // tentacles and whip tails would otherwise shrink the animal to a speck)
  shoot(obj, { view = 'side', w = 272, h = 180, pad = 1.14, yaw = 0, top = 1, front = 1 } = {}) {
    if (this.failed) return null;
    const V = VIEWS[view] || VIEWS.side, cam = this.cam, r = this.r;
    this.stage.add(obj);
    this.stage.rotation.y = yaw;
    this.scene.updateMatrixWorld(true);
    obj.traverse((o) => { if (o.isSkinnedMesh) { o.skeleton.update(); o.computeBoundingBox(); } });
    _box.setFromObject(obj);
    if (_box.isEmpty()) { this.stage.remove(obj); return null; }
    if (top < 1) _box.min.y = _box.max.y - (_box.max.y - _box.min.y) * top;
    if (front < 1) _box.min.z = _box.max.z - (_box.max.z - _box.min.z) * front;
    _box.getCenter(_c);
    const dir = _v.set(V.dir[0], V.dir[1], V.dir[2]).normalize();
    _f.copy(dir).negate();
    _r.crossVectors(_f, _u.set(V.up[0], V.up[1], V.up[2])).normalize();
    _u.crossVectors(_r, _f).normalize();
    let ex = 0, ey = 0, ez = 0;
    for (let i = 0; i < 8; i++) {
      const px = (i & 1 ? _box.max.x : _box.min.x) - _c.x, py = (i & 2 ? _box.max.y : _box.min.y) - _c.y, pz = (i & 4 ? _box.max.z : _box.min.z) - _c.z;
      ex = Math.max(ex, Math.abs(px * _r.x + py * _r.y + pz * _r.z)); ey = Math.max(ey, Math.abs(px * _u.x + py * _u.y + pz * _u.z)); ez = Math.max(ez, Math.abs(px * _f.x + py * _f.y + pz * _f.z));
    }
    cam.aspect = w / h;
    const tv = Math.tan((cam.fov * Math.PI) / 360), d = Math.max(ey / tv, ex / (tv * cam.aspect)) * pad + ez;
    cam.near = Math.max(d - ez * 2 - 0.01, d * 0.02); cam.far = d + ez * 2 + 1;
    cam.up.set(V.up[0], V.up[1], V.up[2]);
    cam.position.copy(_c).addScaledVector(dir, d);
    cam.lookAt(_c);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    this.rig.position.copy(_c);
    this.rig.quaternion.copy(cam.quaternion);
    this.rig.updateMatrixWorld(true);

    const W = w * SS, Hh = h * SS, T = this.target(W, Hh);
    // (the game's own materials shade themselves by the clouds over the beach: not in here)
    const csN = CS.uCsCount.value, skyW = CS.uSkylineP.value.w;
    const prevRT = r.getRenderTarget(), prevAuto = r.autoClear, prevAlpha = r.getClearAlpha();
    r.getClearColor(_col);
    let ok = true;
    try {
      CS.uCsCount.value = 0; CS.uSkylineP.value.w = 0;
      r.setRenderTarget(T.rt);
      r.autoClear = true;
      r.setClearColor(0x000000, 0);
      r.clear(true, true, false);
      r.render(this.scene, cam);
      r.readRenderTargetPixels(T.rt, 0, 0, W, Hh, T.buf);
    } catch (e) { ok = false; this.failed = true; console.warn('field guide: the studio could not take a picture', e); }
    CS.uCsCount.value = csN; CS.uSkylineP.value.w = skyW;
    r.setRenderTarget(prevRT);
    r.setClearColor(_col, prevAlpha);
    r.autoClear = prevAuto;
    this.stage.remove(obj);
    this.stage.rotation.y = 0;
    if (!ok) return null;

    const ctx = T.big.getContext('2d'), img = ctx.createImageData(W, Hh), dst = img.data, src = T.buf;
    for (let y = 0; y < Hh; y++) {
      let s = (Hh - 1 - y) * W * 4, o = y * W * 4;
      for (let x = 0; x < W; x++, s += 4, o += 4) {
        const a = src[s + 3];
        if (!(a > 0.004)) continue;
        const k = a < 0.999 ? 4096 / a : 4096; // (colors under a part-clear pixel come back multiplied by its cover)
        const R = src[s] * k, G = src[s + 1] * k, B = src[s + 2] * k;
        dst[o] = LUT[R > 4096 ? 4096 : R > 0 ? R | 0 : 0]; dst[o + 1] = LUT[G > 4096 ? 4096 : G > 0 ? G | 0 : 0]; dst[o + 2] = LUT[B > 4096 ? 4096 : B > 0 ? B | 0 : 0];
        dst[o + 3] = a >= 1 ? 255 : (a * 255) | 0;
      }
    }
    ctx.putImageData(img, 0, 0);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const c2 = out.getContext('2d');
    c2.imageSmoothingQuality = 'high';
    c2.drawImage(T.big, 0, 0, w, h);
    return out.toDataURL('image/png');
  }

  // ---------------------------------------------------------------- subjects
  // What to photograph for an `art` entry of data.js: { obj, view, pad } or null while its model has not arrived.
  // `met` only matters for her own kind: a turtle not yet met is shown from her bare shape alone, so opening the
  // book never fetches the maps of a species nobody has seen.
  subject(art, met = true) {
    const G = this.game, kind = art[0];
    const key = art.join(':') + (kind === 'turtle' ? (met ? ':met' : ':shape') : '');
    if (this.cache.has(key)) return this.cache.get(key);
    let s = null;
    try {
      if (kind === 'sea') {
        const kit = G.fish && G.fish.kit;
        if (!kit || !kit.geo[art[1]] || !kit.mat[art[2]]) return null;
        s = { obj: new THREE.Mesh(kit.geo[art[1]], plain(kit.mat[art[2]])), view: art[3] || 'side', pad: art[3] === 'top' ? 1.1 : 1.16, front: art[4] ? +art[4] : 1 };
      } else if (kind === 'food') {
        const list = G.food && G.food.kit && G.food.kit[art[1]];
        const v = list && list.find((x) => x.src && x.src.name === art[2]);
        if (!v) return G.seaLoaded && list ? this.miss(key) : null;
        s = { obj: new THREE.Mesh(v.src.geometry, v.glass ? glass(v.src.material) : plain(v.src.material)), view: 'three', pad: 1.2 };
      } else if (kind === 'jelly') {
        const kit = G.jellies && G.jellies.kit, K = JELLY_KINDS[art[1]];
        if (!kit || !K || !kit[K.mesh]) return null;
        s = { obj: new THREE.Mesh(kit[K.mesh].geometry, glass(kit[K.mesh].material)), view: 'jelly', pad: 1.14, top: art[2] ? +art[2] : 1 };
      } else if (kind === 'actor') {
        const gltf = G.beachLife && G.beachLife.models && G.beachLife.models[art[1]];
        if (!gltf) return null;
        const root = SkeletonUtils.clone(gltf.scene);
        root.traverse((o) => { if (o.isMesh) { o.material = plain(o.material); o.frustumCulled = false; } });
        const mixer = new THREE.AnimationMixer(root), clip = gltf.animations.find((c) => c.name === art[2]) || gltf.animations[0];
        if (clip) { mixer.clipAction(clip).play(); mixer.setTime(art[1] === 'gull' ? 1.6 : 0.1); }
        s = { obj: root, view: art[1] === 'gull' ? 'side' : 'low', pad: 1.16, yaw: art[1] === 'gull' ? 0 : 0.5 };
      } else if (kind === 'turtle') {
        const sp = TURTLES.find((x) => x.id === art[1]);
        if (!sp) return this.miss(key);
        if (met) {
          // the real model, once its maps are in (they nearly always are: she has just met one)
          if (!this.turtleReady.has(sp.id)) {
            if (!this.turtleAsked) this.turtleAsked = new Set();
            if (!this.turtleAsked.has(sp.id)) { this.turtleAsked.add(sp.id); loadTurtleSpecies(sp).then(() => this.turtleReady.add(sp.id)); }
            return null;
          }
          const m = new TurtleModel(sp);
          m.setMaturity(1); m.setWet(0.5);
          m.animate(0, { mode: 'swim', phase: 0.32, amp: 0.75, glide: 0.25, turn: 0.15, headYaw: 0.2, headPitch: 0.05 });
          s = { obj: m.group, view: 'three', pad: 1.1 };
        } else s = { obj: bareTurtle(sp), view: 'three', pad: 1.1 };
      } else if (kind === 'angler') {
        const a = G.anglers && G.anglers.list && G.anglers.list[0];
        if (!a) return null;
        const g = new THREE.Group();
        a.grp.children.forEach((c, i) => { const m = new THREE.Mesh(c.geometry, i === 0 ? new THREE.MeshStandardMaterial({ color: 0x3a3440, roughness: 0.45 }) : new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 1.0, 0.95) })); m.position.copy(c.position); g.add(m); });
        s = { obj: g, view: 'side', pad: 1.16 };
      } else if (kind === 'deep') { // [deep]
        s = G.deep && G.deep.portrait(art[1]); if (!s) return null;
      } else if (kind === 'prop') {
        const kit = G.debris && G.debris.kit, src = kit && kit[art[1]];
        if (!src) return kit ? this.miss(key) : null;
        s = { obj: new THREE.Mesh(src.geometry, plain(src.material, { key: 'shell', tint: 0xe6dfd2 })), view: 'three', pad: 1.2 };
      } else if (kind === 'landmark') {
        const got = this.landmarks.get(art[1]);
        if (got === undefined) {
          this.landmarks.set(art[1], null);
          Assets.model(art[1]).then((g) => {
            let src = null;
            g.scene.updateMatrixWorld(true);
            g.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
            this.landmarks.set(art[1], src || false);
          }).catch(() => this.landmarks.set(art[1], false));
          return null;
        }
        if (got === null) return null;
        if (got === false) return this.miss(key);
        const m = new THREE.Mesh(got.geometry, plain(got.material, { key: 'shell', tint: 0xf0ebe2 }));
        got.matrixWorld.decompose(m.position, m.quaternion, m.scale);
        const g = new THREE.Group(); g.add(m);
        s = { obj: g, view: 'three', pad: 1.2 };
      } else if (kind === 'shore') { // [shells] the ten of the tide line
        if (this.shore === undefined) { this.shore = null; shoreKit().then((k) => { this.shore = k; }).catch(() => { this.shore = false; }); }
        if (!this.shore) return this.shore === false ? this.miss(key) : null;
        const m = new THREE.Mesh(this.shore.geo[art[1]], plain(this.shore.mat, { key: 'shore' }));
        m.rotation.x = 0.35; // (tipped a little toward the lens, as one holds a shell to look at it)
        const g = new THREE.Group(); g.add(m);
        s = { obj: g, view: 'shell', pad: 0.98 };
      } else if (kind === 'tooth') {
        s = { obj: new THREE.Mesh(toothGeometry(art[1]), toothLook(art[1])), view: 'flat', pad: 1.3 };
      } else if (kind === 'ride') {
        // her, with a rider on: ['ride', species, rider or 'none', how grown]. One model, set up afresh each time
        const sp = TURTLES.find((x) => x.id === art[1]);
        if (!sp) return this.miss(key);
        if (!this.turtleReady.has(sp.id)) {
          if (!this.turtleAsked) this.turtleAsked = new Set();
          if (!this.turtleAsked.has(sp.id)) { this.turtleAsked.add(sp.id); loadTurtleSpecies(sp).then(() => this.turtleReady.add(sp.id)); }
          return null;
        }
        const m = this.rideModel || (this.rideModel = new TurtleModel(sp));
        if (m.species !== sp) m.setSpecies(sp);
        m.setMaturity(Math.min(1, Math.max(0, +art[3] || 0)));
        m.setWet(0.6);
        const id = art[2] === 'none' ? null : art[2];
        if ((m.accessoryId || null) !== id) m.setAccessory(id);
        const pose = { mode: 'swim', phase: 0.3, amp: 0.7, glide: 0.3, turn: 0.1, headYaw: 0.15, headPitch: 0.05 };
        for (let i = 0; i < 40; i++) m.animate(1 / 30, pose); // (the rider settles into place)
        return { obj: m.group, view: id === 'remora' ? 'under' : 'behind', pad: 1.04 };
      } else if (kind === 'wear') {
        s = { obj: wearSubject(art[1]), view: art[1] === 'remora' ? 'side' : art[1] === 'sprig' ? 'three' : 'low', pad: 1.18, yaw: art[1] === 'crab' ? 2.6 : art[1] === 'barnacles' ? 0.9 : 0 };
      }
    } catch (e) { console.warn('field guide: no picture for ' + key, e); return this.miss(key); }
    if (s) this.cache.set(key, s);
    return s;
  }
  // there will never be a picture of this one: remember that, and let the plate stay blank
  miss(key) { const s = { obj: null }; this.cache.set(key, s); return s; }
}

// Her kind by shape alone, from the lighter set of parts and no maps at all.
function bareTurtle(sp) {
  const G = turtleGeos(true), r = computeRig(1, sp.shape), g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x8a8f8c, roughness: 0.7 });
  const add = (geo, p, s, rot) => { const m = new THREE.Mesh(geo, mat); m.position.set(p[0], p[1], p[2]); if (Array.isArray(s)) m.scale.set(s[0], s[1], s[2]); else m.scale.setScalar(s); if (rot) { m.rotation.order = 'YZX'; m.rotation.set(rot[0], rot[1], rot[2]); } g.add(m); return m; };
  const sid = G.shells[sp.id] ? sp.id : 'loggerhead';
  add(G.shells[sid], r.shell.p, r.shell.s);
  if (sp.id !== 'leatherback') add(G.body, r.shell.p, r.shell.s);
  add(G.heads[sp.headType === 'hooked' ? 'hooked' : 'normal'], r.head.p, r.head.s);
  const P = flipperPose('swim', 0.32, 0.75, 0.25, 0.15, sp.gaitSync, newPose());
  const fs = [r.ff.s, r.ff.s * r.ff.thick, r.ff.s], rs = [r.rf.s, r.rf.s * r.rf.thick, r.rf.s];
  add(G.ffR, r.ff.p, fs, [P.fR.x, P.fR.y, P.fR.z]);
  add(G.ffL, [-r.ff.p[0], r.ff.p[1], r.ff.p[2]], fs, [P.fL.x, -P.fL.y, -P.fL.z]);
  add(G.rfR, r.rf.p, rs, [P.rR.x, P.rR.y, P.rR.z]);
  add(G.rfL, [-r.rf.p[0], r.rf.p[1], r.rf.p[2]], rs, [P.rL.x, -P.rL.y, -P.rL.z]);
  add(G.tail, r.tail.p, r.tail.s);
  return g;
}
