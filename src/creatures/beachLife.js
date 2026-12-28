// The rascals of the run: ghost crabs at their burrows and laughing gulls that arrive with first light. They are there to
// be outwitted, and to be taken seriously: one that gets her takes her away unless she fights (play/grab.js). A crab rears up, waves its claws and hops before it runs, and a charge that misses ends
// with the crab on its back. A gull's shadow grows on the sand before it drops, and most dives end with its face in the
// beach. Only one of them at a time is ever after a player, with a breather between. The numbers are in tuning.js.
// Targets are any hatchlings: every player (local or remote) and every sibling.
//
// Two players share one set of hunters. One window decides what they do (`lead`); the
// other runs the same motion but takes every change of mind from the first (pack, apply),
// so both see a hunter in the same place doing the same thing. A grab on the partner's
// turtle is decided here and told to her window (`say`), which runs its own grab handling.
import * as THREE from 'three';
import { patchMaterial } from '../core/shared.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/shared.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Assets } from '../core/assets.js';
import { groundHeight, beachY } from '../world/terrain.js';
import { clamp, damp, dampAngle, wrapAngle, TAU, lerp, mulberry32, smoothstep } from '../core/util.js';
import { TUNE } from '../tuning.js';
import { CrabRig } from './crabRig.js';

const NI = (g) => { const n = g.index ? g.toNonIndexed() : g; if (n.attributes.uv) n.deleteAttribute('uv'); return n; };

// ------------------------------------------------------------------ decals
// ground decals render with the world (before the water), not with the overlays
const decalTag = (m) => { m.userData.decal = true; return m; };
function decalMaterial(color, additive = false) {
  return decalTag(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uA: { value: 0 }, uColor: { value: new THREE.Color(color) }, uRing: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */ `uniform float uA; uniform vec3 uColor; uniform float uRing; varying vec2 vUv;
      void main(){ float d = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0, 0.2, d);
        a = mix(a, smoothstep(1.0, 0.85, d) * smoothstep(0.6, 0.8, d) + a * 0.5, uRing);
        gl_FragColor = vec4(uColor * (${additive ? 'a * uA' : '1.0'}), a * uA); }`,
  }));
}
function decal(scene, size, color, additive) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), decalMaterial(color, additive));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 4;
  scene.add(m);
  return m;
}

// the shadow of a gull with its wings spread, soft at the edges
function gullShadow(scene) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6, 16, 16), decalTag(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uA: { value: 0 }, uSoft: { value: 0.3 }, uFlap: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = vec2(-position.x, position.z); vec4 mv = modelViewMatrix * vec4(position,1.0); mv.xyz *= 1.0 - min(0.1, 0.07 / max(0.4, -mv.z)); gl_Position = projectionMatrix * mv; } // (drawn a hand nearer the lens than it lies, so no ripple between two of its points cuts a hole in it)',
    fragmentShader: /* glsl */ `uniform float uA, uSoft, uFlap; varying vec2 vP;
      float el(vec2 p, vec2 r){ float k = length(p / r); return (k - 1.0) * min(r.x, r.y); }
      void main(){
        vec2 p = vP; float ax = abs(p.x), span = 1.12 - 0.16 * uFlap;
        float sweep = 0.1 + 0.2 * sin(min(ax / span, 1.0) * 2.4) - 0.5 * ax * ax;
        float w = max(abs(p.y - sweep) - 0.24 * (1.0 - pow(min(ax / span, 1.0), 2.2)), ax - span);
        float d = min(w, min(el(p, vec2(0.17, 0.52)), min(el(p - vec2(0.0, 0.52), vec2(0.13, 0.17)), el(p + vec2(0.0, 0.56), vec2(0.2, 0.17)))));
        float a = 1.0 - smoothstep(-uSoft * 0.6, uSoft, d);
        gl_FragColor = vec4(vec3(0.004, 0.006, 0.016), a * uA); }`,
  })));
  m.geometry.rotateX(-Math.PI / 2); m.geometry.rotateY(Math.PI);
  m.renderOrder = 4; m.frustumCulled = false; scene.add(m);
  // laid over the bumps of the beach: seen from down at her height, a flat one is hidden by the first ripple
  m.drape = () => {
    const p = m.geometry.attributes.position, c = Math.cos(m.rotation.y), n = Math.sin(m.rotation.y), k = m.scale.x, X = m.position.x, Z = m.position.z, Y = m.position.y;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) * k, z = p.getZ(i) * k; p.setY(i, (beachY(X + x * c + z * n, Z - x * n + z * c) + 0.03 - Y) / k); }
    p.needsUpdate = true;
  };
  return m;
}
// a handful of feathers that come loose when a gull meets the beach, and float down
class Feathers {
  constructor(scene) {
    const g = new THREE.PlaneGeometry(0.05, 0.2, 2, 4), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 0.1, x = p.getX(i); p.setXYZ(i, x * (1 - 0.75 * Math.max(0, y) ** 2) * (y < -0.8 ? 0.3 : 1), p.getY(i), 0.022 * y * y + Math.abs(x) * 0.25); }
    g.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(g, std({ color: 0xf4f4f0, roughness: 0.9, side: THREE.DoubleSide }, { key: 'feather', caustics: 0 }), 18);
    this.mesh.frustumCulled = false; this.list = Array.from({ length: 18 }, () => ({ t: 9, life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: Math.random() * 6 })); this.n = 0;
    scene.add(this.mesh); this.update(0);
  }
  drop(pos, n) { for (let i = 0; i < n; i++) { const f = this.list[this.n++ % 18]; f.t = 0; f.life = 3 + Math.random() * 2; f.p.copy(pos); const a = Math.random() * TAU; f.v.set(Math.cos(a) * 1.3, 1.6 + Math.random() * 1.6, Math.sin(a) * 1.3); } }
  update(dt) {
    for (let i = 0; i < 18; i++) {
      const f = this.list[i]; f.t += dt;
      if (f.t >= f.life) { _fm.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, _fm); continue; }
      // thrown up, then rocking down from side to side
      const k = Math.exp(-3 * dt); f.v.x *= k; f.v.z *= k; f.v.y = f.v.y * k - 0.5 * (1 - k) * 1.6;
      f.p.addScaledVector(f.v, dt); f.p.x += Math.sin(f.t * 3.4 + f.r) * 0.5 * dt;
      const gy = beachY(f.p.x, f.p.z) + 0.015; if (f.p.y < gy) f.p.y = gy;
      const s = smoothstep(0, 0.1, f.t) * (1 - smoothstep(f.life - 0.6, f.life, f.t));
      _fq.setFromEuler(_fe.set(-Math.PI / 2 + Math.sin(f.t * 3.4 + f.r) * 0.6, f.r + f.t * 0.7, Math.cos(f.t * 2.9) * 0.4)); _fm.compose(f.p, _fq, _fs.setScalar(s)); this.mesh.setMatrixAt(i, _fm);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const _fm = new THREE.Matrix4(), _fq = new THREE.Quaternion(), _fe = new THREE.Euler(), _fs = new THREE.Vector3();

// ------------------------------------------------------------------ gull
function makeGull() {
  const white = std({ color: 0xf2f2ee, roughness: 0.8 }, { key: 'gullw', caustics: 0, rim: 0.3 });
  const wingMat = std({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }, {
    key: 'gullwing', caustics: 0, rim: 0.3,
    fragDiffuse: /* glsl */ `
      float tip = smoothstep(2.5, 2.8, abs(vObj.x));
      vec3 top = mix(vec3(0.62, 0.66, 0.7), vec3(0.06), tip);
      diffuseColor.rgb = mix(vec3(0.93), top, step(0.0, vObj.y) * 0.9 + tip * 0.1);
    `,
  });
  const beakMat = std({ color: 0xf2c230, roughness: 0.5 }, { key: 'gullbeak', caustics: 0 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.2 });
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), white);
  body.scale.set(0.34, 0.34, 0.95);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 10), white);
  head.position.set(0, 0.22, 0.85);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.4, 6), beakMat);
  beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.18, 1.18);
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), dark); eyeL.position.set(0.15, 0.3, 0.98);
  const eyeR = eyeL.clone(); eyeR.position.x = -0.15;
  const tail = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), wingMat);
  tail.scale.set(0.26, 0.03, 0.35); tail.position.set(0, 0.05, -0.95);
  const wingGeo = (side) => {
    const g = new THREE.SphereGeometry(1, 24, 8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const t = (x + 1) / 2;
      const w = 0.62 * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.4))) * (1 - Math.pow(t, 3) * 0.92);
      const X = t * 3.3 * side;
      const Z = z * w - t * t * 1.1 + 0.1;
      const Y = y * 0.06 * (1 - t * 0.7) + Math.sin(t * Math.PI) * 0.18 - t * t * 0.25;
      p.setXYZ(i, X, Y, Z);
    }
    if (side < 0) { const idx = g.index.array; for (let i = 0; i < idx.length; i += 3) { const a = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = a; } }
    g.computeVertexNormals();
    return g;
  };
  const wgL = new THREE.Group(), wgR = new THREE.Group();
  const wl = new THREE.Mesh(wingGeo(1), wingMat);
  const wr = new THREE.Mesh(wingGeo(-1), wingMat);
  wgL.add(wl); wgR.add(wr);
  wgL.position.set(0.22, 0.12, 0.1); wgR.position.set(-0.22, 0.12, 0.1);
  g.add(body, head, beak, eyeL, eyeR, tail, wgL, wgR);
  g.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  g.scale.setScalar(1.35);
  return { g, wgL, wgR };
}

// ------------------------------------------------------------------ crab
function crabGeo() {
  const parts = [];
  const leg = [];
  const push = (geo, legIdx) => { const n = NI(geo); const c = n.attributes.position.count; parts.push(n); leg.push(...new Array(c).fill(legIdx)); };
  const body = new THREE.SphereGeometry(1, 16, 10);
  body.scale(0.48, 0.2, 0.36);
  body.translate(0, 0.32, 0);
  push(body, -1);
  for (let s = -1; s <= 1; s += 2) {
    for (let k = 0; k < 4; k++) {
      const l1 = new THREE.CylinderGeometry(0.035, 0.045, 0.5, 5);
      l1.translate(0, -0.25, 0);
      l1.rotateZ(s * 1.05);
      l1.translate(s * 0.35, 0.34, -0.24 + k * 0.16);
      push(l1, k + (s > 0 ? 4 : 0));
      const l2 = new THREE.CylinderGeometry(0.02, 0.035, 0.55, 5);
      l2.translate(0, -0.27, 0);
      l2.rotateZ(s * 0.25);
      l2.translate(s * 0.78, 0.13, -0.24 + k * 0.16);
      push(l2, k + (s > 0 ? 4 : 0));
    }
    const claw = new THREE.SphereGeometry(s > 0 ? 0.17 : 0.11, 10, 8);
    claw.scale(1.1, 0.8, 1.4);
    claw.translate(s * 0.28, 0.3, 0.46);
    push(claw, -1);
    const stalk = new THREE.CylinderGeometry(0.02, 0.025, 0.28, 5);
    stalk.translate(s * 0.13, 0.55, 0.26);
    push(stalk, -1);
    const eye = new THREE.SphereGeometry(0.06, 8, 6);
    eye.translate(s * 0.13, 0.72, 0.26);
    push(eye, -2);
  }
  const g = mergeGeometries(parts);
  g.setAttribute('aLeg', new THREE.Float32BufferAttribute(leg, 1));
  g.computeVertexNormals();
  return g;
}

// The creature models join the world's lighting (cloud shadows, shared sun) and get the last of their look in the shader.
function dress(gltf, kind) {
  gltf.scene.traverse((o) => {
    if (!o.isMesh || o.material.userData.dressed) return;
    const m = o.material;
    m.userData.dressed = true;
    if (kind === 'crab') {
      patchMaterial(m, {
        key: 'ghostcrab', caustics: 0,
        // a ghost crab is the color of the sand it lives on: pale straw-gray, freckled, never glossy but for its eyes
        vertexHead: 'varying float vUpN;', vertexTransform: 'vUpN = normal.y;', fragHead: 'varying float vUpN;',
        fragDiffuse: /* glsl */ `
          float crabEye = 0.0;
          {
            vec3 c0 = diffuseColor.rgb;
            float lum = dot(c0, vec3(0.3, 0.55, 0.15));
            crabEye = 1.0 - smoothstep(0.03, 0.09, lum);
            // pale straw, freckled like the beach it hides on: olive-brown marbling over the back, clean cream legs and
            // claws, honey at the joints
            float back = smoothstep(0.1, 0.7, vUpN);
            float fr = vnoise(vObj.xz * 900.0) * 0.55 + vnoise(vObj.xy * 430.0 + 3.1) * 0.45, marb = vnoise(vObj.xz * 120.0 + 7.0) * 0.6 + vnoise(vObj.xz * 270.0) * 0.4;
            vec3 cream = vec3(0.86, 0.76, 0.56) * (0.55 + 0.75 * lum), olive = vec3(0.42, 0.35, 0.2);
            vec3 col = mix(cream, olive, smoothstep(0.42, 0.62, marb) * 0.62 * back);
            col = mix(col, vec3(0.8, 0.5, 0.24) * (0.5 + 0.7 * lum), (1.0 - smoothstep(0.2, 0.42, lum)) * 0.55);
            col *= 0.72 + 0.42 * smoothstep(0.3, 0.7, fr);
            col = mix(col, vec3(0.66, 0.6, 0.48), smoothstep(0.55, 0.8, vnoise(vObj.xy * 260.0)) * smoothstep(0.012, 0.0, vObj.y) * 0.6);
            diffuseColor.rgb = mix(col, vec3(0.012, 0.01, 0.012), crabEye);
          }`,
        fragRoughness: 'roughnessFactor = mix(max(roughnessFactor, 0.6), 0.08, crabEye);',
        // (a wet catchlight, always: an eye without one is a hole)
        fragEmissive: `{ vec3 nE = normalize(vWNrm), rE = reflect(normalize(vWPos - cameraPosition), nE);
          totalEmissiveRadiance += crabEye * (uSunColor * 0.25 + vec3(0.32, 0.36, 0.42)) * (smoothstep(0.965, 0.985, dot(rE, normalize(vec3(0.35, 0.8, -0.3)))) + 0.1 * pow(1.0 - max(dot(nE, normalize(cameraPosition - vWPos)), 0.0), 3.0)); }`,
      });
    } else {
      // feathers: soft, and the spread wing glows a little when the sun is behind it
      patchMaterial(m, { key: 'gull', caustics: 0, translucency: 0.3, fragRoughness: 'roughnessFactor = max(roughnessFactor, 0.72);' });
    }
    m.needsUpdate = true;
  });
  return gltf;
}

// ------------------------------------------------------------------ rigged actors
// One instance of a rigged GLB with named clips. Falls back to nothing if the model is missing.
class Actor {
  constructor(gltf, scale) {
    this.root = SkeletonUtils.clone(gltf.scene);
    this.root.scale.setScalar(scale);
    this.root.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; o.userData.shadowDone = true; } });
    this.mixer = new THREE.AnimationMixer(this.root);
    this.clips = {};
    for (const c of gltf.animations) this.clips[c.name] = this.mixer.clipAction(c);
    this.cur = null;
  }
  // play a clip (cross-faded); once: hold the last frame
  play(name, { fade = 0.18, once = false, speed = 1, restart = false } = {}) {
    const a = this.clips[name];
    if (!a) return 0;
    a.timeScale = speed;
    if (this.cur === a && !restart) return a.getClip().duration;
    // the gull has separate folded and spread wings: never blend a ground pose with a flight pose
    const ground = (n) => n === 'stand' || n === 'walk' || n === 'peck';
    if (this.name && ground(this.name) !== ground(name) && this.name !== 'takeoff') fade = 0;
    a.reset();
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = once;
    if (this.cur) { if (fade > 0) a.crossFadeFrom(this.cur, fade, false); else this.cur.stop(); }
    a.play();
    this.cur = a; this.name = name;
    return a.getClip().duration;
  }
  // world position of a named bone or attach point
  point(name, out) { const o = (this._pts ||= {})[name] ||= this.root.getObjectByName(name); return o ? o.getWorldPosition(out) : out.copy(this.root.position); }
  // grip: how much of the legs is stretched down as they are when it hovers, and not trailing behind (what it carries hung a hand's breadth under it in
  // the air). shiver: seconds of a dive so far: air in the feathers, or the folded bird came down like something cut out of paper
  update(dt, grip = 0, shiver = -1) {
    const W = (this.was ||= []); for (const [b, q] of W) b.quaternion.copy(q); W.length = 0; // (the mixer writes only what has changed: what was laid over it is taken back first)
    this.mixer.update(dt);
    if (grip > 0.01) for (const [b, q] of (this.down ||= this.legs())) { W.push([b, b.quaternion.clone()]); b.quaternion.slerp(q, grip); }
    if (shiver >= 0) for (const [b, s, k] of (this.wings ||= ['wing_foreL', 'wing_handL', 'wing_foreR', 'wing_handR'].map((n, i) => [this.root.getObjectByName(n), i < 2 ? 1 : -1, i & 1 ? 1 : 0.6]).filter((w) => w[0]))) { W.push([b, b.quaternion.clone()]); b.quaternion.multiply(_wq.setFromEuler(_we.set(0.1 * k * Math.sin(shiver * 37 + s), 0, s * k * (0.07 * Math.sin(shiver * 23 + 2 * s) - 0.1)))); }
  }
  legs() {
    const c = this.clips.hover, out = []; if (!c) return out;
    for (const t of c.getClip().tracks) { const m = /^(leg_\w+|foot[LR])\.quaternion$/.exec(t.name), b = m && this.root.getObjectByName(m[1]); if (b) out.push([b, new THREE.Quaternion().fromArray(t.createInterpolant().evaluate(0.2))]); }
    return out;
  }
}
const _wq = new THREE.Quaternion(), _we = new THREE.Euler();

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

// what a hunter can be doing, in the order the two windows number them
const HANG = 0.42, AIR = 0.56; // (how far under a gull she hangs: while it stands over her, and once its legs are stretched by her weight)
const FACE = 0.44; // (how high it hangs with its bill in the sand. Any lower and the whole head was under: from behind it was a gull without one)
const GULL = ['away', 'loaf', 'flush', 'patrol', 'hover', 'balk', 'dive', 'hold', 'rise', 'plant', 'skim', 'lift']; // (new ones at the end: the numbers go over the wire)
const CRAB = ['hidden', 'peek', 'threat', 'charge', 'hold', 'drag', 'retreat', 'tumble', 'huff'];
// the same hatchling, whichever list of targets the object came from
const same = (a, b) => a === b || (!!a.player && a.player === b.player) || (!!a.agent && a.agent === b.agent);
const isPartner = (t) => !!(t && t.isPlayer && t.player && t.player.remote);

export class BeachLife {
  // burrows: [{x, z, yaw}] (from the sand's static stamps); cover: [{x, z, r}] things a hatchling can shelter beside
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.seed = opts.seed ?? 1;
    this.rnd = mulberry32(this.seed);
    this.cover = opts.cover || [];
    this.scale = 6.8; // world units per real meter at hatchling scale
    this.gulls = [];
    this.crabs = [];
    this.models = { gull: null, crab: null };
    this.gullsOn = false; // gulls arrive with first light
    // co-op (net/world.js sets these): does this window decide what the hunters do, who to tell about
    // the partner's turtle, which seat the local turtle has, and how to find a sibling by the leader's number
    this.lead = true;
    this.say = null;
    this.mySlot = 0;
    this.agentOf = null;
    // the chapter is over for the clutch and she is alone on the sand: hunters come seldom (creatures/beachTraffic.js says when, and who may be hunted then)
    this.calm = false; this.calmT = 20; this.awake = null;
    this.crabGeo = crabGeo();
    this.feathers = new Feathers(this.group);
    this.rest = new Map(); // player -> when a hunter may next be after them (this.now)
    this.now = 0;
    this.build(opts.burrows || []);
    this.setVisible(false);
  }

  async loadModels() {
    for (const [k, f] of [['gull', 'gull'], ['crab', 'ghost_crab']]) {
      if (await Assets.exists(`models/${f}.glb`)) { try { this.models[k] = dress(await Assets.model(f), k); } catch (e) { console.warn('model failed', f, e); } }
    }
    this.build(this.burrowList);
    return this.models;
  }

  build(burrows) {
    this.burrowList = burrows;
    for (const g of this.gulls) { this.group.remove(g.node); this.group.remove(g.shadow); }
    for (const c of this.crabs) { this.group.remove(c.node); this.group.remove(c.under); }
    this.gulls = []; this.crabs = [];
    const R = this.rnd;
    // ---- gulls: three hunters over the run, a few more loafing at the waterline
    for (let i = 0; i < 7; i++) {
      const hunter = i < 3;
      let node, actor = null, wings = null;
      if (this.models.gull) {
        // a laughing gull is 0.4 m long; next to a 5 cm hatchling drawn at 0.34 it would tower, so it is scaled between the two worlds
        actor = new Actor(this.models.gull, this.scale * 0.55);
        node = actor.root;
        actor.play(hunter ? 'glide' : 'stand');
      } else { const m = makeGull(); node = m.g; wings = m; }
      this.group.add(node);
      const shadow = gullShadow(this.group);
      this.gulls.push({
        node, actor, wings, shadow, hunter,
        pos: new THREE.Vector3((R() - 0.5) * 30, 15, 15 + R() * 35), vel: new THREE.Vector3(),
        state: hunter ? 'away' : 'loaf', t: R() * 10, cool: 4 + R() * 5, ang: R() * TAU,
        center: new THREE.Vector3((R() - 0.5) * 16, 0, 18 + R() * 26), radius: 9 + R() * 5,
        target: null, strike: new THREE.Vector3(), carry: null, yaw: 0, pitch: 0, roll: 0, flap: R() * 10,
        home: new THREE.Vector3((R() - 0.5) * 50, 0, 3.5 + R() * 2.5),
        fix: new THREE.Vector3(), tid: 0, sent: -1,
      });
    }
    // ---- ghost crabs, each at its burrow
    const n = Math.min(burrows.length, 14), rigs = [];
    for (let i = 0; i < n; i++) {
      const b = burrows[i];
      let node, actor = null, mat = null;
      if (this.models.crab) {
        // a ghost crab is about as wide as a hatchling is long
        actor = new Actor(this.models.crab, this.scale * 1.0);
        node = actor.root;
        const rig = new CrabRig(actor, (x, z) => beachY(x, z)); rigs.push(rig.ok ? rig : null);
        actor.play('burrow', { once: true });
        actor.update(1);
      } else {
        mat = std({ color: 0xdccfb2, roughness: 0.55 }, {
          key: 'ghostcrab', caustics: 0, rim: 0.2,
          uniforms: { uPh: { value: 0 }, uAmp: { value: 0 } },
          vertexHead: 'attribute float aLeg; uniform float uPh; uniform float uAmp; varying float vLeg;',
          vertexTransform: /* glsl */ `
            vLeg = aLeg;
            if (aLeg >= 0.0) { float lp = uPh + aLeg * 1.7; transformed.y += max(0.0, sin(lp)) * 0.14 * uAmp * max(0.0, 0.4 - position.y) * 2.0; transformed.z += cos(lp) * 0.06 * uAmp; }`,
          fragHead: 'varying float vLeg;',
          fragDiffuse: 'if (vLeg < -1.5) diffuseColor.rgb = vec3(0.02);',
        });
        node = new THREE.Mesh(this.crabGeo, mat);
        node.frustumCulled = false;
        node.scale.setScalar(0.5);
      }
      this.group.add(node);
      const home = new THREE.Vector3(b.x, beachY(b.x, b.z), b.z), under = decal(this.group, 1.15, 0x05060c); // (the dark under its belly: what makes it stand on the sand)
      this.crabs.push({ node, actor, mat, under, home, pos: home.clone(), yaw: b.yaw || 0, state: 'hidden', t: R() * 3, target: null, carry: null, ph: 0, out: 0, tired: 0, rig: null, dir: new THREE.Vector3(), sp: 0, side: R() < 0.5 ? -1 : 1, fix: new THREE.Vector3(), tid: 0, sent: -1 });
      this.crabs[i].rig = rigs[i] || null;
    }
  }

  setVisible(v) { this.group.visible = v; }

  // let go of a player (she wriggled free)
  release(t) {
    // (where the hunters are moved from the other window, that window is told; here it lets go at once)
    if (!this.lead && this.say) this.say('free');
    this.letGo((c) => !t || same(c, t));
  }
  // (only: just that hunter)
  letGo(match, only) {
    // (for a moment after, a follower does not believe an older word that the hunter still holds her)
    const until = performance.now() + 600;
    for (const g of this.gulls) if (g.carry && g.carry.isPlayer && (!only || g === only) && match(g.carry)) {
      this.breather(g.carry.player, TUNE.grab.peace);
      // (up in the air it is thrown off upward, a few feathers short; down on the sand it ends with its face in it)
      const up = g.state === 'lift' && g.pos.y - beachY(g.pos.x, g.pos.z) > 1.4;
      g.carry = null; g.state = up ? 'rise' : 'plant'; g.t = 0; g.freed = until;
      if (up) this.feathers.drop(g.pos, 5);
    }
    for (const c of this.crabs) if (c.carry && c.carry.isPlayer && (!only || c === only) && match(c.carry)) { this.breather(c.carry.player, TUNE.grab.peace); c.carry = null; c.state = 'tumble'; c.t = 0; c.tired = 20; c.freed = until; c.dir.set(Math.sin(c.yaw), 0, Math.cos(c.yaw)).multiplyScalar(-1); c.sp = 1.6; }
  }
  // the partner's window says her turtle is out of a hunter's grip (she wriggled free, was carried off,
  // or could not be taken by that one hunter at all: then by and i name it)
  releaseSlot(slot, by, i) {
    const only = by === 'gull' ? this.gulls[i] : by === 'crab' ? this.crabs[i] : null;
    if (!by || only) this.letGo((c) => !!c.player && this.slotOf(c.player) === slot, only);
  }
  // which hunter has this player at the moment
  holding(player) {
    for (const h of this.gulls) if ((h.state === 'hold' || h.state === 'lift') && h.carry && h.carry.player === player) return h;
    for (const h of this.crabs) if (h.state === 'hold' && h.carry && h.carry.player === player) return h;
    return null;
  }
  // It has won: the gull is up and away with her, the crab is down its hole. What it carries from here on is only a place (carryAt), her body
  // goes there for as long as somebody asks (game.caught)
  leave(h) {
    if (!h) return;
    const gull = this.gulls.includes(h);
    if (h.carry && h.carry.player) this.breather(h.carry.player, TUNE.grab.peace);
    h.carry = null; h.state = gull ? 'rise' : 'retreat'; h.t = 0; h.freed = performance.now() + 600; if (!gull) h.tired = 20;
  }
  leaveSlot(by, i) { const h = (by === 'gull' ? this.gulls : this.crabs)[i]; if (h && isPartner(h.carry)) this.leave(h); }
  carryAt(h, pos, dt = 1 / 60) {
    if (this.gulls.includes(h)) { h.has = 0.2; pos.set(h.pos.x, h.pos.y - (h.hang || HANG), h.pos.z); }
    else { pos.x += (h.home.x - pos.x) * Math.min(1, dt * 3); pos.z += (h.home.z - pos.z) * Math.min(1, dt * 3); pos.y -= dt * 0.35; }
  }
  // a player has left the room: nothing goes on holding or stalking a turtle that is not there
  drop(player) {
    this.letGo((c) => c.player === player);
    for (const g of this.gulls) if (g.target && g.target.player === player && (g.state === 'hover' || g.state === 'dive')) { g.state = 'rise'; g.t = 0; g.target = null; }
    for (const c of this.crabs) if (c.target && c.target.player === player && (c.state === 'threat' || c.state === 'charge')) { c.state = 'retreat'; c.t = 0; c.target = null; }
  }

  reset() {
    this.rest.clear(); this.had = new Map();
    // (a follower's hunters are not hers to send home: she can only say that the one on her has lost her)
    if (!this.lead) { if (this.say) this.say('free'); this.letGo((c) => !isPartner(c)); return; }
    // (one that has the partner's turtle keeps it: her own window decides when she is free)
    for (const g of this.gulls) { if (isPartner(g.carry)) continue; g.state = g.hunter ? (this.gullsOn ? 'patrol' : 'away') : 'loaf'; g.cool = 3 + this.rnd() * 4; g.target = null; g.carry = null; }
    for (const c of this.crabs) { if (isPartner(c.carry)) continue; c.state = 'hidden'; c.pos.copy(c.home); c.target = null; c.carry = null; c.out = 0; c.tired = 0; }
  }

  // ---------------------------------------------------------------- one set of hunters for two windows
  slotOf(player) { return player.remote ? player.slot : this.mySlot; }
  // a number for a hatchling that means the same in both windows: 1 and 2 are the players' seats, 3 and up the siblings
  idOf(t) { return !t ? 0 : t.isPlayer ? 1 + this.slotOf(t.player) : t.agent ? 3 + (t.agent.data.li ?? t.agent.i) : 0; }
  tidOf(h) {
    const s = h.state;
    return this.idOf(s === 'hold' || s === 'lift' || s === 'rise' || s === 'drag' ? h.carry : s === 'hover' || s === 'dive' || s === 'threat' || s === 'charge' ? h.target : null);
  }
  // has any hunter changed its mind since the other window was last told?
  get changed() {
    for (const h of this.gulls) if (GULL.indexOf(h.state) !== h.sent) return true;
    for (const h of this.crabs) if (CRAB.indexOf(h.state) !== h.sent) return true;
    return false;
  }
  forgetSent() { for (const h of this.gulls) h.sent = -1; for (const h of this.crabs) h.sent = -1; this.sentMask = -1; }

  // What the hunters are doing, as plain numbers (hundredths) written into d for the other window.
  // all: every one of them; due: the regular round (otherwise only those that changed their mind).
  pack(d, all, due, tick) {
    const r = (v) => Math.round(v * 100);
    const g = [], b = [];
    let mask = 0;
    this.gulls.forEach((h, i) => {
      const s = GULL.indexOf(h.state);
      // the ones on the hunt go out every round; the ones standing at the waterline or far out over the water, once a second
      const slow = h.state === 'loaf' || h.state === 'away';
      if (!(all || s !== h.sent || (due && (!slow || (tick + i) % 5 === 0)))) return;
      h.sent = s;
      const aim = h.state === 'hover' || h.state === 'dive' || h.state === 'hold' || h.state === 'plant' || h.state === 'skim';
      g.push(i, s, r(h.t), r(h.pos.x), r(h.pos.y), r(h.pos.z), r(wrapAngle(h.yaw)), this.tidOf(h), aim ? r(h.strike.x) : r(h.ang % TAU), aim ? r(h.strike.z) : r(h.cool));
    });
    this.crabs.forEach((h, i) => {
      const s = CRAB.indexOf(h.state);
      if (s) mask |= 1 << i;
      // (a crab down its hole is the rule: only the ones that are out are spoken of, and the one that just went in)
      if (!(s !== h.sent || ((all || due) && s))) return;
      h.sent = s;
      b.push(i, s, r(h.t), r(h.pos.x), r(h.pos.z), r(wrapAngle(h.yaw)), this.tidOf(h));
    });
    if (g.length) d.g = g;
    if (b.length) d.b = b;
    if (all || due || mask !== this.sentMask) { d.bm = mask; this.sentMask = mask; }
  }

  // The other window's word (see pack), age seconds old. What a hunter is doing is taken at once;
  // where it is, is eased in over the next frames so nothing jumps.
  apply(d, age) {
    const now = performance.now(), G = d.g, B = d.b;
    if (G) for (let k = 0; k + 9 < G.length; k += 10) {
      const h = this.gulls[G[k]];
      if (!h) continue;
      const st = GULL[G[k + 1]] || 'away';
      const turned = st !== h.state && !((st === 'hold' || st === 'lift') && h.freed > now);
      if (turned) { h.cue = h.cue ?? h.state; h.state = st; }
      if (st !== h.state) continue; // (she just let go here: the other window has not heard yet)
      // (a change of mind is taken as of when it happened: the gull is then moved on for the time the word took. See updateGulls)
      h.t = G[k + 2] / 100 + (turned ? 0 : age);
      if (turned) h.late = age;
      h.tid = G[k + 7];
      const x = G[k + 3] / 100, y = G[k + 4] / 100, z = G[k + 5] / 100, e1 = G[k + 8] / 100, e2 = G[k + 9] / 100;
      if (st === 'hover' || st === 'dive' || st === 'hold' || st === 'plant' || st === 'skim') h.strike.set(e1, beachY(e1, e2), e2); else { h.ang = e1; h.cool = e2; }
      h.yaw += wrapAngle(G[k + 6] / 100 - h.yaw) * 0.5;
      if (st === 'hold' || st === 'lift') { h.fix.set(0, 0, 0); continue; } // (it hangs on her, and where she is this window knows better)
      if (st === 'loaf') { h.home.x = x; h.home.z = z; h.fix.set(0, 0, 0); }
      else if (st === 'dive') h.fix.set(0, 0, 0); // (a dive is a set path from where it began to where it strikes)
      else {
        h.fix.set(x, y, z).addScaledVector(h.vel, turned ? 0 : age).sub(h.pos);
        if (h.fix.lengthSq() > 36) { h.pos.add(h.fix); h.fix.set(0, 0, 0); }
      }
    }
    if (B) for (let k = 0; k + 6 < B.length; k += 7) {
      const h = this.crabs[B[k]];
      if (!h) continue;
      const st = CRAB[B[k + 1]] || 'hidden';
      if (st !== h.state && !(st === 'hold' && h.freed > now)) { h.cue = h.cue ?? h.state; h.state = st; if (st !== 'hidden' && st !== 'peek') h.out = 1; }
      if (st !== h.state) continue;
      h.t = B[k + 2] / 100 + age;
      h.tid = B[k + 6];
      h.yaw += wrapAngle(B[k + 5] / 100 - h.yaw) * 0.5;
      h.fix.set(B[k + 3] / 100 - h.pos.x, 0, B[k + 4] / 100 - h.pos.z);
      if (h.fix.lengthSq() > 9) { h.pos.add(h.fix); h.fix.set(0, 0, 0); }
    }
    // any crab not named as out is down its hole
    if (d.bm !== undefined) this.crabs.forEach((h, i) => {
      if ((d.bm & (1 << i)) || h.state === 'hidden') return;
      h.state = 'hidden'; h.t = Math.max(h.t, 1); h.pos.copy(h.home); h.target = null; h.carry = null; h.tid = 0; h.fix.set(0, 0, 0); h.cue = undefined;
    });
  }

  // A follower's frame: find who each hunter is after (the other window names them by number), and play
  // what goes with a change of mind: the cry, the warning, a sibling taken.
  follow(targets, ev) {
    const find = (id) => {
      if (!id) return null;
      for (const t of targets) if (this.idOf(t) === id) return t;
      const a = id >= 3 && this.agentOf ? this.agentOf(id - 3) : null;
      return a ? { pos: a.pos, vel: a.vel, agent: a, alive: () => a.active && a.state === 'run' } : null;
    };
    for (const h of this.gulls) this.followOne(h, 'gull', find, ev);
    for (const h of this.crabs) this.followOne(h, 'crab', find, ev);
  }
  followOne(h, by, find, ev) {
    const s = h.state;
    const chasing = s === 'hover' || s === 'dive' || s === 'threat' || s === 'charge', carrying = s === 'hold' || s === 'lift' || s === 'rise' || s === 'drag';
    if (chasing && h.tid && this.idOf(h.target) !== h.tid) h.target = find(h.tid);
    const want = carrying ? h.tid : 0;
    if (this.idOf(h.carry) !== want) h.carry = !want ? null : this.idOf(h.target) === want ? h.target : find(want);
    if (h.cue === undefined) return;
    const was = h.cue, t = h.target;
    h.cue = undefined;
    if (by === 'gull') {
      if (s === 'flush' || s === 'hover' || (was === 'dive' && s === 'hold') || (was === 'balk' && s === 'patrol')) ev.onGullCry && ev.onGullCry(h.pos);
      if (s === 'hover' && t) ev.onTelegraph && ev.onTelegraph(t, 'gull', h.pos);
      if (s === 'dive') h.from = h.pos.clone();
      if (t && ((was === 'hover' && s === 'balk') || (was === 'dive' && !h.carry))) ev.onMiss && ev.onMiss(t, 'gull', Math.hypot(t.pos.x - h.strike.x, t.pos.z - h.strike.z));
      if (was === 'dive' && h.carry && h.carry.agent) ev.onCatch && ev.onCatch(h.carry, 'gull', h.pos);
    } else {
      if (s === 'threat') { ev.onCrab && ev.onCrab(h.pos); if (t) ev.onTelegraph && ev.onTelegraph(t, 'crab', h.pos); }
      if (was === 'charge' && (s === 'retreat' || s === 'tumble') && t) ev.onMiss && ev.onMiss(t, 'crab', t.pos.distanceTo(h.pos));
      if (s === 'charge') h.sp = 0;
      if (was === 'charge' && s === 'drag' && h.carry && h.carry.agent) ev.onCatch && ev.onCatch(h.carry, 'crab', h.pos);
    }
  }

  // Is this point sheltered from the air?
  covered(p) {
    for (const c of this.cover) { const dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz < c.r * c.r) return true; }
    return false;
  }

  // targets: [{ pos, vel, isPlayer, agent, alive(), invuln() }]
  // ev: { onCatch(target, by, pos), onTelegraph(target, by, pos), onGullCry(pos), onCrab(pos), onMiss(target, by) }
  update(dt, time, targets, ev) {
    if (!this.group.visible) return;
    // (the clutch is in the water and she is still on the sand: the beach is nearly asleep, but only nearly)
    if (this.calm && this.awake) targets = targets.map((t) => (t.isPlayer ? { ...t, alive: () => this.awake(t.player) } : t));
    this.calmT -= dt;
    const live = targets.filter((t) => t.alive());
    const R = this.rnd;
    this.now += dt;
    if (!this.lead) this.follow(targets, ev);
    this.updateGulls(dt, time, live, ev, R);
    this.updateCrabs(dt, time, live, ev, R);
    this.feathers.update(dt);
  }

  // is anything after this player at the moment?
  after(player) {
    for (const h of this.gulls) if (h.target && h.target.player === player && (h.state === 'hover' || h.state === 'dive')) return h;
    for (const h of this.crabs) if (h.target && h.target.player === player && (h.state === 'threat' || h.state === 'charge')) return h;
    return null;
  }

  // Only one hunter at a time is after a player, and there is a breather after each.
  free(t) {
    if (!t.isPlayer) return true;
    if (this.now < (this.rest.get(t.player) || 0)) return false; // (each is let go of for a while after)
    for (const h of this.gulls) if ((h.state === 'hover' || h.state === 'dive' || h.state === 'hold' || h.state === 'lift') && ((h.target && same(h.target, t)) || (h.carry && same(h.carry, t)))) return false;
    for (const h of this.crabs) if ((h.state === 'threat' || h.state === 'charge' || h.state === 'hold') && ((h.target && same(h.target, t)) || (h.carry && same(h.carry, t)))) return false;
    return true;
  }
  breather(player, sec) { this.rest.set(player, Math.max(this.rest.get(player) || 0, this.now + sec)); }
  // she wrenches at whatever has her: it is jerked about (h.jolt fades by itself)
  jolt(player) { const h = this.holding(player); if (!h) return; h.jolt = 1; if (h.state === 'lift' && Math.random() < 0.6) this.feathers.drop(h.pos, 1); }
  // How long this player is warned: more after every time she was taken, a little less while nothing can touch her (told between the windows by
  // creatures/beachTraffic.js)
  warnFor(t, base) { const p = t && t.isPlayer && t.player, M = TUNE.mercy; return p ? base * (1 + M.warn * (p.mercy || 0)) * (p.sharp ? 1 - M.sharp : 1) : base; }

  updateGulls(frame, time, live, ev, R) {
    // L: this window decides. A follower runs the same motion and waits to be told of every change of mind.
    const L = this.lead, T = TUNE.gull;
    for (const g of this.gulls) {
      // (a follower hears of a change of mind a moment late: that gull is moved once for the time it missed, then for the frame.
      // Everywhere else there is the one pass, with the frame's own dt)
      for (let pass = !L && g.late > 0 ? 0 : 1; pass < 2; pass++) {
      const dt = pass ? frame : g.late;
      if (!pass) g.late = 0;
      if (L && g.target && g.target.player && g.target.player.scary && (g.state === 'hover' || g.state === 'dive')) { ev.onMiss && ev.onMiss(g.target, 'gull', 9); g.state = 'balk'; g.t = 0; this.breather(g.target.player, 2); } // (it thinks she is a shark)
      g.t += dt; g.flap += dt; g.jolt = Math.max(0, (g.jolt || 0) - dt * 3.5);
      let clip = 'glide', speed = 1, flapAmp = 0.15, wantPitch = 0, pitchRate = 5;
      if (!L) { const k = Math.min(1, dt * 10); g.pos.addScaledVector(g.fix, k); g.fix.multiplyScalar(1 - k); }
      const prev = _v.copy(g.pos);
      if (g.state === 'away') {
        // not yet light enough to hunt: far out over the water
        g.pos.lerp(_v2.set(g.center.x * 3, 40, -160), 1 - Math.exp(-0.5 * dt));
        if (L && this.gullsOn) { g.state = 'patrol'; g.cool = 1 + R() * 4; }
      } else if (g.state === 'loaf') {
        // standing at the waterline; they lift off if a hatchling comes close
        g.pos.set(g.home.x, beachY(g.home.x, g.home.z), g.home.z);
        clip = Math.sin(g.t * 0.3 + g.home.x) > 0.6 ? 'walk' : 'stand';
        if (clip === 'walk') { g.home.x += Math.sin(g.yaw) * dt * 0.5; g.home.z = clamp(g.home.z + Math.cos(g.yaw) * dt * 0.5, 3, 7); }
        g.yaw += Math.sin(g.t * 0.4 + g.home.x * 3) * dt * 0.5;
        g.pitch = 0; g.roll = 0;
        if (L) for (const t of live) if (t.pos.distanceToSquared(g.pos) < 9) { g.state = 'flush'; g.t = 0; ev.onGullCry && ev.onGullCry(g.pos); break; }
      } else if (g.state === 'flush') {
        // the takeoff clip drops the body to its flight origin while the game lifts the root
        clip = g.t < 0.6 ? 'takeoff' : 'fly'; speed = 1.3; flapAmp = 0.9; wantPitch = -0.35;
        const k = smoothstep(0.1, 0.6, g.t);
        g.pos.x += Math.sin(g.yaw) * dt * 6 * k; g.pos.z -= dt * 5 * k; g.pos.y += dt * (g.t < 0.6 ? 1.2 : 3.5);
        if (L && g.t > 6) { g.state = g.hunter ? 'patrol' : 'loaf'; if (g.hunter) g.cool = 3 + R() * 3; g.home.x += (R() - 0.5) * 30; g.home.x = clamp(g.home.x, -45, 45); }
      } else if (g.state === 'patrol') {
        g.ang += dt * 0.33;
        const want = _v2.set(g.center.x + Math.cos(g.ang) * g.radius, 13 + Math.sin(g.t * 0.5) * 2.5, g.center.z + Math.sin(g.ang) * g.radius);
        g.pos.lerp(want, 1 - Math.exp(-1.4 * dt));
        clip = Math.sin(g.t * 0.7) > 0.2 ? 'glide' : 'fly'; flapAmp = clip === 'fly' ? 0.6 : 0.12;
        g.cool -= dt;
        if (!L) { /* told when to leave the circle */ }
        else if (!this.gullsOn) g.state = 'away';
        else if (this.calm && this.calmT > 0) g.cool = Math.max(g.cool, 0.5);
        else if (g.cool <= 0 && live.length) {
          // one of the hatchlings near its circle; players are picked now and then, never while they just escaped
          const cand = live.filter((t) => Math.abs(t.pos.z - g.center.z) < 26 && t.pos.z > 5 && !(t.invuln && t.invuln()) && !(t.player && t.player.scary) && this.free(t));
          const players = cand.filter((t) => t.isPlayer);
          const tgt = players.length && R() < T.pick ? players[Math.floor(R() * players.length)] : cand[Math.floor(R() * cand.length)];
          if (tgt) {
            g.target = tgt; g.state = 'hover'; g.t = 0; if (this.calm) this.calmT = lerp(T.calm[0], T.calm[1], R());
            ev.onGullCry && ev.onGullCry(g.pos); ev.onTelegraph && ev.onTelegraph(tgt, 'gull', g.pos);
          } else g.cool = 1.5;
        }
      } else if (g.state === 'hover') {
        // hanging on the wind above its mark while its shadow grows there: the warning. The shadow stays with her
        // (a follower that has not found the mark yet keeps the strike point it was given)
        // (a player's hangs in front of her, where she is looking: its shadow runs along the sand just ahead of her)
        const pl = g.target && g.target.isPlayer ? g.target.player : null;
        if (pl) { const y = pl.yaw; if (g.t < 0.05) g.head = y; g.head = dampAngle(g.head ?? y, y, 2.5, dt); }
        const hx = pl ? Math.sin(g.head) : 0, hz = pl ? Math.cos(g.head) : 0;
        if (g.target) {
          const tp = _v2.copy(g.target.pos); if (pl) { const sway = Math.sin(g.t * 3.1) * 0.35; tp.x += hx * 1.15 - hz * sway; tp.z += hz * 1.15 + hx * sway; }
          if (g.t < 0.05 || g.strike.distanceToSquared(tp) > 9) g.strike.copy(tp); else g.strike.lerp(tp, 1 - Math.exp(-7 * dt));
          g.strike.y = beachY(g.strike.x, g.strike.z);
        }
        g.pos.lerp(pl ? _v2.set(g.strike.x + hx * 7, g.strike.y + 4.4, g.strike.z + hz * 7) : _v2.set(g.strike.x, g.strike.y + 6.5, g.strike.z + 4.5), 1 - Math.exp(-(pl ? 3.4 : 2.4) * dt));
        clip = 'hover'; flapAmp = 0.9; speed = 1.2; wantPitch = -0.2;
        if (L && !g.target) { g.state = 'rise'; g.t = 0; }
        else if (L && (g.t > this.warnFor(g.target, T.warn) || !g.target.alive())) {
          if (!g.target.alive()) { g.state = 'rise'; g.t = 0; }
          else if (this.covered(g.target.pos)) { g.state = 'balk'; g.t = 0; ev.onMiss && ev.onMiss(g.target, 'gull', 9); if (g.target.isPlayer) this.breather(g.target.player, TUNE.grab.gap); }
          else {
            // it commits: the shadow stops where it means to hit. Sometimes that is right where she will be if she only keeps
            // going; mostly it has misjudged her, and lands close enough to see
            const t = g.target, v = t.vel || _z, had = t.isPlayer && (this.had ||= new Map()).get(t.player);
            g.strike.copy(t.pos).addScaledVector(v, t.isPlayer ? T.dive : 0.45);
            if (t.isPlayer && R() > (had ? T.aimAfter : T.aim)) {
              // (too far, and to one side: always ahead of her, so she sees what becomes of it)
const on = 1.5 + R() * 0.8, off = (R() < 0.5 ? -1 : 1) * (0.3 + R() * 0.55), y = t.player.yaw;
              g.strike.x += Math.sin(y) * on - Math.cos(y) * off; g.strike.z += Math.cos(y) * on + Math.sin(y) * off;
            }
            g.strike.y = beachY(g.strike.x, g.strike.z);
            g.state = 'dive'; g.t = 0; g.from = g.pos.clone(); g.spin = R() < 0.5 ? -1 : 1;
          }
        }
      } else if (g.state === 'balk') {
        // its mark slipped under cover: it sideslips away, complaining
        clip = 'fly'; flapAmp = 0.8;
        g.pos.y += dt * 3; g.pos.z += dt * 2; g.pos.x += Math.sin(g.t * 2) * dt * 3;
        if (L && g.t > 1.6) { g.state = 'patrol'; g.cool = 5 + R() * 4; ev.onGullCry && ev.onGullCry(g.pos); }
      } else if (g.state === 'dive') {
        const long = g.target && g.target.isPlayer ? T.dive : 0.55, k = Math.min(1, g.t / long);
        if (!g.from) g.from = g.pos.clone();
        g.pos.lerpVectors(g.from, _v2.copy(g.strike).setY(g.strike.y + 0.3), k * k);
        clip = 'dive'; flapAmp = 0; wantPitch = 1.0;
        if (L && !g.target) { g.state = 'rise'; g.t = 0; } // (she took the world over in the middle of its dive: nobody had told her whom it was after, and the whole beach stood still)
        else if (L && k >= 1) {
          const t = g.target, tp = t.pos;
          const dx = tp.x - g.strike.x, dz = tp.z - g.strike.z, d2 = dx * dx + dz * dz;
          const lucky = !t.isPlayer && R() < 0.55;
          const hit = t.alive() && !lucky && !this.covered(tp) && d2 < (t.isPlayer ? T.reach : 0.8) ** 2 && !(t.invuln && t.invuln());
          if (hit) { g.carry = t; ev.onCatch && ev.onCatch(t, 'gull', g.pos); if (t.isPlayer) (this.had ||= new Map()).set(t.player, true); } else ev.onMiss && ev.onMiss(t, 'gull', Math.sqrt(d2));
          if (t.isPlayer && !hit) this.breather(t.player, TUNE.grab.gap);
          // (it has the partner's turtle: her own window runs the grab)
          if (hit && isPartner(t) && this.say) this.say('grab', { by: 'gull', i: this.gulls.indexOf(g) });
          ev.onGullCry && hit && ev.onGullCry(g.pos);
          // a miss is a face full of sand, or a scramble to pull out of it
          const show = live.some((q) => q.isPlayer && q.pos.distanceToSquared(g.strike) < 120);
          g.state = hit ? (t.isPlayer ? 'hold' : 'rise') : show && R() < (t.isPlayer ? 0.7 : 0.45) ? 'plant' : 'skim'; g.t = 0;
        }
      } else if (g.state === 'plant') {
        // nose first into the beach. It sticks there, tail up, legs going; works itself loose; sits down in a heap; says
        // exactly what it thinks; and walks off as if it had meant to
        const t = g.t, gy = beachY(g.pos.x, g.pos.z);
        g.fix.set(0, 0, 0);
        if (t < 1.15) { clip = t < 0.12 ? 'dive' : 'hover'; speed = 2.4; g.pos.y = gy + FACE + Math.abs(Math.sin(t * 15)) * 0.04; g.pitch = damp(g.pitch, 1.62 + Math.sin(t * 19) * 0.13, 20, dt); g.roll = Math.sin(t * 25) * 0.2; g.yaw += Math.sin(t * 9) * dt * 1.2; }
        else if (t < 1.45) { clip = 'hover'; speed = 2; const k = (t - 1.15) / 0.3; g.pos.y = gy + FACE * (1 - k) + Math.sin(k * Math.PI) * 0.5; g.pitch = lerp(1.6, 0, smoothstep(0, 1, k)); g.roll = 0; }
        else if (t < 2.7) { clip = 'stand'; g.pos.y = gy; g.pitch = 0; g.yaw += Math.sin(t * 34) * dt * 9 * (1 - smoothstep(2.0, 2.3, t)); g.roll = Math.sin(t * 34) * 0.1 * (1 - smoothstep(2.0, 2.3, t)); }
        else { clip = 'walk'; speed = 1.5; g.pos.y = gy; g.pos.x += Math.sin(g.yaw) * dt * 0.9; g.pos.z += Math.cos(g.yaw) * dt * 0.9; g.roll = Math.sin(t * 12) * 0.08; }
        if (t >= 1.5 && t - dt < 1.5) ev.onScene && ev.onScene('squawk', g.pos, g);
        if (L && t > 3.7) { g.state = 'flush'; g.t = 0; g.target = null; }
      } else if (g.state === 'skim') {
        // it sees the sand coming and hauls out of it, feet dragging a furrow
        clip = g.t < 0.1 ? 'dive' : 'fly'; speed = 2; flapAmp = 1; wantPitch = -0.5; pitchRate = 9;
        const v = 6.5 - g.t * 1.5; g.pos.x += Math.sin(g.yaw) * v * dt; g.pos.z += Math.cos(g.yaw) * v * dt;
        g.pos.y = Math.max(beachY(g.pos.x, g.pos.z) + 0.22, g.pos.y + dt * (g.t < 0.35 ? 0 : 5.5));
        if (L && g.t > 1.5) { g.state = 'rise'; g.t = 0.8; g.target = null; }
      } else if (g.state === 'hold') {
        // it has a player by the shell and is trying to lift: every wriggle jerks it down again
        clip = 'hover'; flapAmp = 1; speed = 1.7 + g.jolt;
        const c = g.carry ? g.carry.pos : g.pos;
        g.pos.lerp(_v2.set(c.x + Math.sin(g.t * 23) * 0.12 * g.jolt, c.y + (g.hang || HANG) - 0.16 * g.jolt, c.z), 1 - Math.exp(-12 * dt));
        g.roll = Math.sin(g.t * 27) * 0.5 * g.jolt;
        if (L && g.carry && g.t > TUNE.grab.pin) { g.state = 'lift'; g.t = 0; }
        // (if the partner's window never answers, it does not hold her forever)
        if (L && isPartner(g.carry) && g.t > 14) g.carry = null;
        if (L && !g.carry) { g.state = 'rise'; g.t = 0; }
      } else if (g.state === 'lift') {
        // off with her, along the beach and out toward the sea, working hard. Where she is, her own window says: it hangs on her, not she on it (its place is set
        // once more after she has moved: stick)
        clip = 'fly'; flapAmp = 1; speed = 1.9 + g.jolt * 0.8;
        this.stick(g);
        if (L && isPartner(g.carry) && g.t > 14) g.carry = null;
        if (L && !g.carry) { g.state = 'rise'; g.t = 0; }
      } else if (g.state === 'rise') {
        clip = 'fly'; flapAmp = 1; speed = 1.25; wantPitch = -0.35;
        g.pos.y += dt * 6.5; g.pos.z += dt * 3; g.pos.x += Math.sin(g.yaw) * dt * 2;
        if (g.carry && g.carry.agent) { if (g.actor) g.actor.point('attach_bill', g.carry.agent.pos); else g.carry.agent.pos.copy(g.pos).add(_v2.set(0, -0.35, 0.2)); g.carry.agent.pos.y -= g.carry.agent.size * 0.15; }
        if (L && g.t > 2.4) {
          if (g.carry && g.carry.agent) g.carry.agent.active = false;
          g.carry = null; g.state = 'patrol'; g.cool = 4 + R() * 4;
        }
      }
      if (g.seen !== g.state) { if (pass) { const was = g.seen; g.seen = g.state; if (was !== undefined && ev.onScene) this.scene1(g, was, ev); } }
      // heading and bank from the motion
      g.vel.copy(g.pos).sub(prev).divideScalar(Math.max(dt, 1e-4));
      if (g.state !== 'loaf' && g.state !== 'plant') {
        const sp = Math.hypot(g.vel.x, g.vel.z);
        let wantYaw = sp > 0.4 ? Math.atan2(g.vel.x, g.vel.z) : g.yaw;
        if (g.state === 'hover' || g.state === 'dive') wantYaw = Math.atan2(g.strike.x - g.pos.x, g.strike.z - g.pos.z);
        if (g.state === 'hold') wantYaw = g.yaw;
        if (g.state === 'lift') { wantYaw = (g.carry && g.carry.player ? g.carry.player.yaw : Math.PI) + Math.sin(g.t * 1.7) * 0.25; wantPitch = -0.28 + g.jolt * 0.3; }
        const before = g.yaw;
        g.yaw = dampAngle(g.yaw, wantYaw, 3.5, dt);
        if (g.state === 'lift') g.roll = Math.sin(g.t * 5) * 0.08 + Math.sin(g.t * 29) * 0.35 * g.jolt;
        else if (g.state !== 'hold') g.roll = damp(g.roll, clamp(-(g.yaw - before) / Math.max(dt, 1e-4) * 0.5, -0.7, 0.7), 4, dt);
        g.pitch = damp(g.pitch, wantPitch, pitchRate, dt);
      }
      g.node.position.copy(g.pos);
      g.node.rotation.set(g.pitch, g.yaw, g.roll, 'YXZ');
      if (g.actor) { g.actor.play(clip, { speed, once: clip === 'dive' || clip === 'takeoff' }); const has = g.state === 'lift' || (g.has = Math.max(0, (g.has || 0) - dt)) > 0; g.grip = damp(g.grip || 0, has ? 1 : 0, 9, dt); g.hang = damp(g.hang || HANG, has && g.state !== 'hold' ? AIR : HANG, 4, dt); g.actor.update(dt, g.grip, g.state === 'dive' ? g.t : -1); }
      else {
        const fl = Math.sin(g.flap * (clip === 'hover' ? 11 : 6)) * flapAmp + 0.1;
        g.wings.wgL.rotation.z = clip === 'dive' ? 0.9 : fl; g.wings.wgR.rotation.z = clip === 'dive' ? -0.9 : -fl;
        g.node.visible = g.state !== 'loaf';
      }
      // its shadow on the sand: a faint smudge while it is high; over a mark it is the bird itself, small and pale at
      // first, growing and hardening until it stops: that is the moment to be somewhere else
      const gy = beachY(g.pos.x, g.pos.z), hgt = g.pos.y - gy, aiming = g.state === 'hover' || g.state === 'dive';
      g.shadow.visible = g.state !== 'away' && g.state !== 'loaf' && g.state !== 'plant' && hgt < 22;
      if (g.shadow.visible) {
        const warn = this.warnFor(g.target, T.warn), long = warn + (g.target && g.target.isPlayer ? T.dive : 0.55), grow = Math.min(1, g.state === 'hover' ? g.t / long : g.state === 'dive' ? (warn + g.t) / long : 0);
        const sx = aiming ? g.strike.x : g.pos.x, sz = aiming ? g.strike.z : g.pos.z;
        g.shadow.position.set(sx, beachY(sx, sz) + 0.035, sz);
        g.shadow.rotation.y = g.yaw;
        const u = g.shadow.material.uniforms, me = !!(g.target && g.target.isPlayer);
        g.shadow.scale.setScalar(aiming ? lerp(0.25, me ? 1.25 : 0.7, grow * grow * (3 - 2 * grow)) : 0.8 + hgt * 0.05);
        u.uA.value = aiming ? lerp(0.35, me ? 0.93 : 0.55, grow) : clamp(0.3 - hgt * 0.014, 0.06, 0.3);
        u.uSoft.value = aiming ? lerp(0.5, 0.05, grow) : 0.35 + hgt * 0.02;
        u.uFlap.value = 0.5 + 0.5 * Math.sin(g.flap * 14);
        if (aiming) g.shadow.drape();
      }
      }
    }
  }

  // a gull that has somebody hangs over her, exactly (called again once she has moved in this frame)
  stick(g) {
    const c = g.carry && g.carry.pos; if (!c) return;
    const j = g.jolt || 0; g.pos.set(c.x + Math.sin(g.t * 23) * 0.1 * j, c.y + (g.hang || HANG) + Math.sin(g.t * 11) * 0.03 - 0.1 * j, c.z); g.node.position.copy(g.pos);
  }

  // what a change of mind looks and sounds like, in either window
  scene1(h, was, ev) {
    if (h.state === 'plant') { this.feathers.drop(_v2.copy(h.pos).setY(h.pos.y + 0.2), 7); ev.onScene('plant', h.pos, h); }
    else if (h.state === 'skim') { this.feathers.drop(h.pos, 2); ev.onScene('skim', h.pos, h); }
    else if (h.state === 'dive') ev.onScene('dive', h.pos, h);
    else if (h.state === 'tumble') ev.onScene('tumble', h.pos, h);
    else if (h.state === 'huff') ev.onScene('huff', h.pos, h);
    else if (h.state === 'flush' && was === 'plant') ev.onScene('leave', h.pos, h);
  }

  updateCrabs(dt, time, live, ev, R) {
    const L = this.lead, T = TUNE.crab; // (see updateGulls)
    for (const c of this.crabs) {
      c.t += dt; c.jolt = Math.max(0, (c.jolt || 0) - dt * 3.5);
      c.tired = Math.max(0, c.tired - dt);
      if (L && c.state !== 'hidden' && c.state !== 'hold' && c.state !== 'drag' && c.state !== 'tumble') for (const t of live) if (t.player && t.player.scary && t.pos.distanceToSquared(c.pos) < 49) { if (c.state !== 'retreat') { c.state = 'retreat'; c.t = 0; c.target = null; } c.tired = Math.max(c.tired, 6); } // (a shark on the beach!)
      let clip = 'idle', speed = 1, amp = 0, mv = 0;
      if (!L) { const k = Math.min(1, dt * 10); c.pos.x += c.fix.x * k; c.pos.z += c.fix.z * k; c.fix.multiplyScalar(1 - k); }
      const dHome = Math.hypot(c.pos.x - c.home.x, c.pos.z - c.home.z);
      // nearest hatchling, and the nearest player: the one its eyes follow
      let best = null, bd = 1e9, look = null, ld = 90;
      for (const t of live) {
        const d = (t.pos.x - c.pos.x) ** 2 + (t.pos.z - c.pos.z) ** 2;
        if (t.isPlayer && d < ld) { ld = d; look = t.pos; }
        if (t.invuln && t.invuln()) continue;
        if (d < bd) { bd = d; best = t; }
      }
      bd = Math.sqrt(bd);
      if (c.state === 'hidden') {
        c.out = damp(c.out, 0, 6, dt);
        if (L && best && bd < (this.calm ? T.calm : T.see) && c.tired <= 0 && !(best.player && best.player.scary)) { c.state = 'peek'; c.t = 0; }
      } else if (c.state === 'peek') {
        // up out of the hole: the eyes first, then the rest of it, turning to see who that is
        c.out = damp(c.out, 1, 5, dt);
        if (look || best) { const q = look || best.pos; c.yaw = dampAngle(c.yaw, Math.atan2(q.x - c.pos.x, q.z - c.pos.z), 4, dt); }
        if (!L) { /* told when it rears or goes back down */ }
        else if (!best || bd > T.see + 2) { if (c.t > 2) { c.state = 'hidden'; c.t = 0; } }
        else if (c.t > 0.6) {
          // a player it can warn from a fair distance comes first, if nothing else is after her; a sibling will do
          const mark = live.find((t) => t.isPlayer && !(t.invuln && t.invuln()) && this.free(t) && Math.hypot(t.pos.x - c.pos.x, t.pos.z - c.pos.z) < T.range && Math.hypot(t.pos.x - c.pos.x, t.pos.z - c.pos.z) > 1.2) || (best && !best.isPlayer && bd < 2.6 ? best : null);
          if (mark) {
            c.target = mark; c.state = 'threat'; c.t = 0;
            ev.onCrab && ev.onCrab(c.pos); ev.onTelegraph && ev.onTelegraph(mark, 'crab', c.pos);
          } else if (look && ld < 0.7) { c.state = 'hidden'; c.t = 0; c.tired = 4; } // (somebody all but trod on it: down it goes)
        }
      } else if (c.state === 'threat') {
        // reared up, claws wide, hopping on the spot: the warning
        clip = 'threat';
        const tp = c.target ? c.target.pos : c.pos;
        if (c.target) c.yaw = dampAngle(c.yaw, Math.atan2(tp.x - c.pos.x, tp.z - c.pos.z), 6, dt);
        if (L && !c.target) { c.state = 'retreat'; c.t = 0; } // (she took the world over in the middle of its threat, and its mark had left)
        else if (L && c.t > (c.target.isPlayer ? this.warnFor(c.target, T.warn) : 0.8)) {
          // (most of them only want her to go round)
          if (c.target.isPlayer && c.target.alive() && R() < T.bluff) { this.breather(c.target.player, 2.5); c.state = 'huff'; c.t = 0; c.tired = 14; c.target = null; continue; }
          c.state = c.target.alive() ? 'charge' : 'retreat'; c.t = 0; c.lucky = !c.target.isPlayer && R() < 0.5; c.sp = 0;
          // where it means to meet her: it runs at that, and can only bend its run a little
          const v = c.target.vel || _z, ax = tp.x - c.pos.x, az = tp.z - c.pos.z; let ahead = 0.35;
          if (c.target.isPlayer) { const run = T.speed * 0.93 * (c.target.player.landMax || 2); for (let i = 0, t = 0; i < 4; i++) { t = Math.min(2, Math.hypot(ax + v.x * t, az + v.z * t) / run + 0.1); ahead = t * T.lead; } }
          c.dir.set(ax + v.x * ahead, 0, az + v.z * ahead).normalize();
        }
      } else if (c.state === 'charge') {
        // (a follower that has not found the mark yet stands where it is until it has)
        const me = !!(c.target && c.target.isPlayer), tp = c.target ? c.target.pos : c.pos;
        const dx = tp.x - c.pos.x, dz = tp.z - c.pos.z, d = Math.hypot(dx, dz);
        if (!L && c.sp === 0) c.dir.set(dx, 0, dz).normalize();
        const top = me ? T.speed * (c.t < T.burst ? 1 : T.tired) * (c.target.player.landMax || 2) : 3.4;
        c.sp = damp(c.sp, top, 7, dt); mv = c.sp; clip = 'scuttle'; speed = 2.0; amp = 1;
        const a = Math.atan2(c.dir.x, c.dir.z), want = Math.atan2(dx, dz), a2 = a + clamp(wrapAngle(want - a), -(me ? T.turn : 5) * dt, (me ? T.turn : 5) * dt);
        c.dir.set(Math.sin(a2), 0, Math.cos(a2));
        // crabs run sideways: the body is turned a quarter from the way it goes
        if (c.target) c.yaw = dampAngle(c.yaw, a2 - (Math.PI / 2) * c.side, 9, dt);
        c.pos.x += c.dir.x * mv * dt; c.pos.z += c.dir.z * mv * dt;
        const past = d < 1.6 && dx * c.dir.x + dz * c.dir.z < -0.15;
        if (!L) { /* told whether it caught her */ }
        else if (!c.target) { c.state = 'retreat'; c.t = 0; c.tired = 5; }
        else if (d < (me ? T.reach : 0.42) && c.target.alive() && !(c.target.invuln && c.target.invuln()) && !c.lucky) {
          c.carry = c.target;
          ev.onCatch && ev.onCatch(c.target, 'crab', c.pos);
          // (it has the partner's turtle: her own window runs the grab)
          if (isPartner(c.target) && this.say) this.say('grab', { by: 'crab', i: this.crabs.indexOf(c) });
          c.state = me ? 'hold' : 'drag'; c.t = 0;
        } else if (past || c.t > (me ? T.run : 2.1) || dHome > 6.5 || !c.target.alive()) {
          // it has run out of puff, or past her: its legs get ahead of it and over it goes
          if (me) this.breather(c.target.player, TUNE.grab.gap);
          c.state = c.target.alive() && (me || R() < 0.4) ? 'tumble' : 'retreat'; c.t = 0; c.tired = me ? 25 : 8; ev.onMiss && ev.onMiss(c.target, 'crab', d);
        }
      } else if (c.state === 'tumble') {
        // carried on by its own speed, over onto its back, legs going; then up, and round to see if anybody saw
        clip = 'idle'; if (!L && c.t < dt * 2 && c.sp === 0) c.sp = 1.6;
        c.sp = damp(c.sp, 0, c.t < 0.4 ? 1.5 : 9, dt); c.pos.x += c.dir.x * c.sp * dt; c.pos.z += c.dir.z * c.sp * dt;
        if (L && c.t > 2.1) { c.state = 'huff'; c.t = 0; }
      } else if (c.state === 'huff') {
        // it shakes its big claw at her and stamps
        clip = 'threat'; if (look) c.yaw = dampAngle(c.yaw, Math.atan2(look.x - c.pos.x, look.z - c.pos.z), 9, dt);
        if (L && c.t > 1.25) { c.state = 'retreat'; c.t = 0; c.target = null; }
      } else if (c.state === 'hold') {
        // it has a player by the tail and hauls her to its hole, walking backward: every wriggle jerks it about
        clip = c.t < TUNE.grab.pin ? 'pinch' : 'scuttle'; speed = 1.2;
        const h = c.carry;
        if (h) {
          const hy = h.player ? h.player.yaw : 0, off = 0.36, near = Math.hypot(h.pos.x - c.home.x, h.pos.z - c.home.z);
          // (behind her, where her tail is, and never farther than its hole)
          const o2 = Math.min(off, near), wx = h.pos.x - Math.sin(hy) * o2 + Math.sin(c.t * 26) * 0.07 * c.jolt, wz = h.pos.z - Math.cos(hy) * o2 + Math.cos(c.t * 31) * 0.05 * c.jolt;
          const dx = wx - c.pos.x, dz = wz - c.pos.z, d = Math.hypot(dx, dz), k = d > 1e-3 ? Math.min(d, 3.4 * dt) / d : 0; amp = 0.7;
          c.pos.x += dx * k; c.pos.z += dz * k;
          look = h.pos; c.yaw = dampAngle(c.yaw, Math.atan2(h.pos.x - c.pos.x, h.pos.z - c.pos.z) + Math.sin(c.t * 5) * 0.16 + Math.sin(c.t * 30) * 0.4 * c.jolt, 12, dt);
        }
        if (L && isPartner(c.carry) && c.t > 14) c.carry = null;
        if (L && !c.carry) { c.state = 'retreat'; c.t = 0; c.tired = 12; }
      } else if (c.state === 'drag' || c.state === 'retreat') {
        const dx = c.home.x - c.pos.x, dz = c.home.z - c.pos.z, d = Math.hypot(dx, dz);
        mv = c.state === 'drag' ? 1.9 : 2.3; clip = 'scuttle'; amp = 0.8; speed = c.state === 'drag' ? 1.1 : 1.5;
        c.yaw = dampAngle(c.yaw, Math.atan2(dx, dz) - (Math.PI / 2) * c.side, 6, dt);
        if (d > 0.08) { c.pos.x += (dx / d) * mv * dt; c.pos.z += (dz / d) * mv * dt; }
        if (c.carry && c.carry.agent) c.carry.agent.pos.copy(c.pos).add(_v2.set(0, 0.06, 0));
        if (L && d < 0.15) {
          if (c.carry && c.carry.agent) c.carry.agent.active = false;
          c.carry = null; c.state = 'hidden'; c.t = 0; c.tired = Math.max(c.tired, 3);
        }
      }
      if (c.seen !== c.state) { const was = c.seen; c.seen = c.state; if (was !== undefined && ev.onScene) this.scene1(c, was, ev); }
      c.ph += dt * (mv * 5 + 1);
      c.node.rotation.set(0, c.yaw, 0);
      if (c.actor) {
        // the clips do the sinking into and rising out of the burrow
        if (c.state === 'hidden') clip = 'burrow'; else if (c.state === 'peek' && c.t < 0.7) clip = 'emerge';
        c.pos.y = beachY(c.pos.x, c.pos.z);
        c.node.position.copy(c.pos);
        c.node.visible = !(c.state === 'hidden' && c.t > 0.75);
        c.under.visible = c.node.visible && c.state !== 'hidden';
        if (c.node.visible) {
          c.actor.play(clip, { speed, once: clip === 'threat' || clip === 'pinch' || clip === 'burrow' || clip === 'emerge', fade: clip === 'burrow' || clip === 'emerge' ? 0.05 : 0.15 });
          c.actor.update(dt);
          if (c.rig) c.rig.update(dt, c, look, time);
          const up = Math.max(0, c.node.position.y - c.pos.y);
          c.under.position.set(c.pos.x, c.pos.y + 0.02, c.pos.z); c.under.scale.setScalar(1 + up * 1.4);
          c.under.material.uniforms.uA.value = 0.62 * (c.state === 'peek' ? smoothstep(0.2, 0.8, c.t) : 1) / (1 + up * 4);
        }
      } else {
        c.pos.y = beachY(c.pos.x, c.pos.z) - (1 - c.out) * 0.3;
        c.node.position.copy(c.pos);
        c.node.visible = c.out > 0.03; c.under.visible = false;
        c.mat.userData.uniforms.uPh.value = c.ph; c.mat.userData.uniforms.uAmp.value = amp;
      }
    }
  }
}
const _z = new THREE.Vector3();
