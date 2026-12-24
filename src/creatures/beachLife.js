// The dangers of the run: ghost crabs that wait at their burrows and laughing gulls
// that arrive with first light. Both telegraph: a crab rears and spreads its claws
// before it charges, a gull hovers with its shadow tightening on the sand before it
// drops. Cover (rocks, driftwood, anything with an overhang) defeats a gull; distance,
// a sprint, or the crowd of siblings defeats a crab. Targets are any hatchlings:
// every player (local or remote) and every sibling.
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
        // a ghost crab is the color of the sand it lives on: pale straw-gray, freckled, never glossy
        fragDiffuse: /* glsl */ `
          {
            vec3 c0 = diffuseColor.rgb;
            float lum = dot(c0, vec3(0.3, 0.55, 0.15));
            vec3 sandy = mix(vec3(lum), c0, 0.42) * vec3(0.84, 0.8, 0.72);
            float fr = vnoise(vObj.xz * 820.0) * 0.6 + vnoise(vObj.xy * 390.0 + 3.1) * 0.4;
            float blotch = vnoise(vObj.xz * 95.0 + 7.0);
            sandy *= (0.74 + 0.36 * smoothstep(0.34, 0.66, fr)) * (0.86 + 0.24 * blotch);
            // sand clings to the legs and the underside
            sandy = mix(sandy, vec3(0.62, 0.57, 0.47), smoothstep(0.55, 0.8, vnoise(vObj.xy * 260.0) ) * smoothstep(0.012, 0.0, vObj.y) * 0.6);
            diffuseColor.rgb = sandy;
          }`,
        fragRoughness: 'roughnessFactor = max(roughnessFactor, 0.66);',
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
  update(dt) { this.mixer.update(dt); }
}

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

// what a hunter can be doing, in the order the two windows number them
const GULL = ['away', 'loaf', 'flush', 'patrol', 'hover', 'balk', 'dive', 'hold', 'rise'];
const CRAB = ['hidden', 'peek', 'threat', 'charge', 'hold', 'drag', 'retreat'];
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
    this.crabGeo = crabGeo();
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
    for (const c of this.crabs) this.group.remove(c.node);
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
      const shadow = decal(this.group, 1, 0x000000);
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
    const n = Math.min(burrows.length, 14);
    for (let i = 0; i < n; i++) {
      const b = burrows[i];
      let node, actor = null, mat = null;
      if (this.models.crab) {
        // a ghost crab is about as wide as a hatchling is long
        actor = new Actor(this.models.crab, this.scale * 1.0);
        node = actor.root;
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
      const home = new THREE.Vector3(b.x, beachY(b.x, b.z), b.z);
      this.crabs.push({ node, actor, mat, home, pos: home.clone(), yaw: b.yaw || 0, state: 'hidden', t: R() * 3, target: null, carry: null, ph: 0, out: 0, tired: 0, fix: new THREE.Vector3(), tid: 0, sent: -1 });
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
    for (const g of this.gulls) if (g.carry && g.carry.isPlayer && (!only || g === only) && match(g.carry)) { g.carry = null; g.state = 'rise'; g.t = 0; g.freed = until; }
    for (const c of this.crabs) if (c.carry && c.carry.isPlayer && (!only || c === only) && match(c.carry)) { c.carry = null; c.state = 'retreat'; c.t = 0; c.tired = 6; c.freed = until; }
  }
  // the partner's window says her turtle is out of a hunter's grip (she wriggled free, was carried off,
  // or could not be taken by that one hunter at all: then by and i name it)
  releaseSlot(slot, by, i) {
    const only = by === 'gull' ? this.gulls[i] : by === 'crab' ? this.crabs[i] : null;
    if (!by || only) this.letGo((c) => !!c.player && this.slotOf(c.player) === slot, only);
  }
  // a player has left the room: nothing goes on holding or stalking a turtle that is not there
  drop(player) {
    this.letGo((c) => c.player === player);
    for (const g of this.gulls) if (g.target && g.target.player === player && (g.state === 'hover' || g.state === 'dive')) { g.state = 'rise'; g.t = 0; g.target = null; }
    for (const c of this.crabs) if (c.target && c.target.player === player && (c.state === 'threat' || c.state === 'charge')) { c.state = 'retreat'; c.t = 0; c.target = null; }
  }

  reset() {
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
    return this.idOf(s === 'hold' || s === 'rise' || s === 'drag' ? h.carry : s === 'hover' || s === 'dive' || s === 'threat' || s === 'charge' ? h.target : null);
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
      const aim = h.state === 'hover' || h.state === 'dive' || h.state === 'hold';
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
      const turned = st !== h.state && !(st === 'hold' && h.freed > now);
      if (turned) { h.cue = h.cue ?? h.state; h.state = st; }
      if (st !== h.state) continue; // (she just let go here: the other window has not heard yet)
      // (a change of mind is taken as of when it happened: the gull is then moved on for the time the word took. See updateGulls)
      h.t = G[k + 2] / 100 + (turned ? 0 : age);
      if (turned) h.late = age;
      h.tid = G[k + 7];
      const x = G[k + 3] / 100, y = G[k + 4] / 100, z = G[k + 5] / 100, e1 = G[k + 8] / 100, e2 = G[k + 9] / 100;
      if (st === 'hover' || st === 'dive' || st === 'hold') h.strike.set(e1, beachY(e1, e2), e2); else { h.ang = e1; h.cool = e2; }
      h.yaw += wrapAngle(G[k + 6] / 100 - h.yaw) * 0.5;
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
    const chasing = s === 'hover' || s === 'dive' || s === 'threat' || s === 'charge', carrying = s === 'hold' || s === 'rise' || s === 'drag';
    if (chasing && h.tid && this.idOf(h.target) !== h.tid) h.target = find(h.tid);
    const want = carrying ? h.tid : 0;
    if (this.idOf(h.carry) !== want) h.carry = !want ? null : this.idOf(h.target) === want ? h.target : find(want);
    if (h.cue === undefined) return;
    const was = h.cue, t = h.target;
    h.cue = undefined;
    if (by === 'gull') {
      if (s === 'flush' || s === 'hover' || was === 'dive' || (was === 'balk' && s === 'patrol')) ev.onGullCry && ev.onGullCry(h.pos);
      if (s === 'hover' && t) ev.onTelegraph && ev.onTelegraph(t, 'gull', h.pos);
      if (s === 'dive') h.from = h.pos.clone();
      if (t && ((was === 'hover' && s === 'balk') || (was === 'dive' && !h.carry))) ev.onMiss && ev.onMiss(t, 'gull');
      if (was === 'dive' && h.carry && h.carry.agent) ev.onCatch && ev.onCatch(h.carry, 'gull', h.pos);
    } else {
      if (s === 'threat') { ev.onCrab && ev.onCrab(h.pos); if (t) ev.onTelegraph && ev.onTelegraph(t, 'crab', h.pos); }
      if (was === 'charge' && s === 'retreat' && t) ev.onMiss && ev.onMiss(t, 'crab');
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
    const live = targets.filter((t) => t.alive());
    const R = this.rnd;
    if (!this.lead) this.follow(targets, ev);
    this.updateGulls(dt, time, live, ev, R);
    this.updateCrabs(dt, time, live, ev, R);
  }

  updateGulls(frame, time, live, ev, R) {
    // L: this window decides. A follower runs the same motion and waits to be told of every change of mind.
    const L = this.lead;
    for (const g of this.gulls) {
      // (a follower hears of a change of mind a moment late: that gull is moved once for the time it missed, then for the frame.
      // Everywhere else there is the one pass, with the frame's own dt)
      for (let pass = !L && g.late > 0 ? 0 : 1; pass < 2; pass++) {
      const dt = pass ? frame : g.late;
      if (!pass) g.late = 0;
      g.t += dt; g.flap += dt;
      let clip = 'glide', speed = 1, flapAmp = 0.15;
      if (!L) { const k = Math.min(1, dt * 10); g.pos.addScaledVector(g.fix, k); g.fix.multiplyScalar(1 - k); }
      const prev = _v.copy(g.pos);
      if (g.state === 'away') {
        // not yet light enough to hunt: far out over the water
        g.pos.lerp(_v2.set(g.center.x * 3, 40, -160), 1 - Math.exp(-0.5 * dt));
        if (L && this.gullsOn) { g.state = 'patrol'; g.cool = 2 + R() * 5; }
      } else if (g.state === 'loaf') {
        // standing at the waterline; they lift off if a hatchling comes close
        g.pos.set(g.home.x, beachY(g.home.x, g.home.z), g.home.z);
        clip = Math.sin(g.t * 0.3 + g.home.x) > 0.6 ? 'walk' : 'stand';
        if (clip === 'walk') { g.home.x += Math.sin(g.yaw) * dt * 0.5; g.home.z = clamp(g.home.z + Math.cos(g.yaw) * dt * 0.5, 3, 7); }
        g.yaw += Math.sin(g.t * 0.4 + g.home.x * 3) * dt * 0.5;
        g.pitch = 0; g.roll = 0;
        if (!this.gullsOn && this.gullsOn !== null) { /* stay */ }
        if (L) for (const t of live) if (t.pos.distanceToSquared(g.pos) < 9) { g.state = 'flush'; g.t = 0; ev.onGullCry && ev.onGullCry(g.pos); break; }
      } else if (g.state === 'flush') {
        // the takeoff clip drops the body to its flight origin while the game lifts the root
        clip = g.t < 0.6 ? 'takeoff' : 'fly'; speed = 1.3; flapAmp = 0.9;
        const k = smoothstep(0.1, 0.6, g.t);
        g.pos.x += Math.sin(g.yaw) * dt * 6 * k; g.pos.z -= dt * 5 * k; g.pos.y += dt * (g.t < 0.6 ? 1.2 : 3.5);
        if (L && g.t > 6) { g.state = 'loaf'; g.home.x += (R() - 0.5) * 30; g.home.x = clamp(g.home.x, -45, 45); }
      } else if (g.state === 'patrol') {
        g.ang += dt * 0.33;
        const want = _v2.set(g.center.x + Math.cos(g.ang) * g.radius, 13 + Math.sin(g.t * 0.5) * 2.5, g.center.z + Math.sin(g.ang) * g.radius);
        g.pos.lerp(want, 1 - Math.exp(-1.4 * dt));
        clip = Math.sin(g.t * 0.7) > 0.2 ? 'glide' : 'fly'; flapAmp = clip === 'fly' ? 0.6 : 0.12;
        g.cool -= dt;
        if (!L) { /* told when to leave the circle */ }
        else if (!this.gullsOn) g.state = 'away';
        else if (g.cool <= 0 && live.length) {
          // one of the hatchlings near its circle; players are picked now and then, never while they just escaped
          const cand = live.filter((t) => Math.abs(t.pos.z - g.center.z) < 26 && t.pos.z > 3 && !(t.invuln && t.invuln()));
          const players = cand.filter((t) => t.isPlayer);
          const tgt = players.length && R() < 0.3 ? players[Math.floor(R() * players.length)] : cand[Math.floor(R() * cand.length)];
          if (tgt) { g.target = tgt; g.state = 'hover'; g.t = 0; ev.onGullCry && ev.onGullCry(g.pos); ev.onTelegraph && ev.onTelegraph(tgt, 'gull', g.pos); }
          else g.cool = 2;
        }
      } else if (g.state === 'hover') {
        // hanging on the wind above its mark: the warning
        // (a follower that has not found the mark yet keeps the strike point it was given)
        if (g.target) {
          const tp = g.target.pos;
          g.strike.copy(tp);
          if (g.target.vel) g.strike.addScaledVector(g.target.vel, 0.45);
          g.strike.y = beachY(g.strike.x, g.strike.z);
        }
        g.pos.lerp(_v2.set(g.strike.x, g.strike.y + 6.5, g.strike.z + 4.5), 1 - Math.exp(-2.4 * dt));
        clip = 'hover'; flapAmp = 0.9; speed = 1.2;
        if (L && !g.target) { g.state = 'rise'; g.t = 0; }
        else if (L && (g.t > 1.7 || !g.target.alive())) {
          if (!g.target.alive()) { g.state = 'rise'; g.t = 0; }
          else if (this.covered(g.target.pos)) { g.state = 'balk'; g.t = 0; ev.onMiss && ev.onMiss(g.target, 'gull'); }
          else { g.state = 'dive'; g.t = 0; g.from = g.pos.clone(); }
        }
      } else if (g.state === 'balk') {
        // its mark slipped under cover: it sideslips away, complaining
        clip = 'fly'; flapAmp = 0.8;
        g.pos.y += dt * 3; g.pos.z += dt * 2; g.pos.x += Math.sin(g.t * 2) * dt * 3;
        if (L && g.t > 1.6) { g.state = 'patrol'; g.cool = 5 + R() * 4; ev.onGullCry && ev.onGullCry(g.pos); }
      } else if (g.state === 'dive') {
        const k = Math.min(1, g.t / 0.55);
        if (!g.from) g.from = g.pos.clone();
        g.pos.lerpVectors(g.from, _v2.copy(g.strike).setY(g.strike.y + 0.45), k * k);
        clip = 'dive'; flapAmp = 0;
        if (L && k >= 1) {
          const t = g.target, tp = t.pos;
          const dx = tp.x - g.strike.x, dz = tp.z - g.strike.z;
          const lucky = !t.isPlayer && R() < 0.5;
          const hit = t.alive() && !lucky && !this.covered(tp) && dx * dx + dz * dz < (t.isPlayer ? 0.55 : 0.8) ** 2 && !(t.invuln && t.invuln());
          if (hit) { g.carry = t; ev.onCatch && ev.onCatch(t, 'gull', g.pos); } else ev.onMiss && ev.onMiss(t, 'gull');
          // (it has the partner's turtle: her own window runs the grab)
          if (hit && isPartner(t) && this.say) this.say('grab', { by: 'gull', i: this.gulls.indexOf(g) });
          ev.onGullCry && ev.onGullCry(g.pos);
          g.state = hit && t.isPlayer ? 'hold' : 'rise'; g.t = 0;
        }
      } else if (g.state === 'hold') {
        // it has a player pinned and is trying to lift: she has a moment to wriggle free
        clip = 'hover'; flapAmp = 1; speed = 1.5;
        g.pos.lerp(_v2.copy(g.carry ? g.carry.pos : g.pos).add({ x: 0, y: 0.5, z: 0 }), 1 - Math.exp(-8 * dt));
        // (if the partner's window never answers, it does not hold her forever)
        if (L && isPartner(g.carry) && g.t > 14) g.carry = null;
        if (L && !g.carry) { g.state = 'rise'; g.t = 0; }
      } else if (g.state === 'rise') {
        clip = 'fly'; flapAmp = 1; speed = 1.25;
        g.pos.y += dt * 6.5; g.pos.z += dt * 3; g.pos.x += Math.sin(g.yaw) * dt * 2;
        if (g.carry && g.carry.agent) { if (g.actor) g.actor.point('attach_bill', g.carry.agent.pos); else g.carry.agent.pos.copy(g.pos).add(_v2.set(0, -0.35, 0.2)); g.carry.agent.pos.y -= g.carry.agent.size * 0.15; }
        if (L && g.t > 2.4) {
          if (g.carry && g.carry.agent) g.carry.agent.active = false;
          g.carry = null; g.state = 'patrol'; g.cool = 4 + R() * 4;
        }
      }
      // heading and bank from the motion
      g.vel.copy(g.pos).sub(prev).divideScalar(Math.max(dt, 1e-4));
      if (g.state !== 'loaf') {
        const sp = Math.hypot(g.vel.x, g.vel.z);
        let wantYaw = sp > 0.4 ? Math.atan2(g.vel.x, g.vel.z) : g.yaw;
        if (g.state === 'hover' || g.state === 'dive' || g.state === 'hold') wantYaw = Math.atan2(g.strike.x - g.pos.x, g.strike.z - g.pos.z);
        const before = g.yaw;
        g.yaw = dampAngle(g.yaw, wantYaw, 3.5, dt);
        g.roll = damp(g.roll, clamp(-(g.yaw - before) / Math.max(dt, 1e-4) * 0.5, -0.7, 0.7), 4, dt);
        g.pitch = damp(g.pitch, g.state === 'dive' ? 1.0 : g.state === 'rise' || g.state === 'flush' ? -0.35 : g.state === 'hover' ? -0.2 : 0, 5, dt);
      }
      g.node.position.copy(g.pos);
      g.node.rotation.set(g.pitch, g.yaw, g.roll, 'YXZ');
      if (g.actor) { g.actor.play(clip, { speed, once: clip === 'dive' || clip === 'takeoff' }); g.actor.update(dt); }
      else {
        const fl = Math.sin(g.flap * (clip === 'hover' ? 11 : 6)) * flapAmp + 0.1;
        g.wings.wgL.rotation.z = clip === 'dive' ? 0.9 : fl; g.wings.wgR.rotation.z = clip === 'dive' ? -0.9 : -fl;
        g.node.visible = g.state !== 'loaf';
      }
      // its shadow on the sand: faint when high, tightening and darkening as it commits
      const gy = beachY(g.pos.x, g.pos.z);
      const hgt = g.pos.y - gy;
      g.shadow.visible = g.state !== 'away' && g.state !== 'loaf' && hgt < 22;
      if (g.shadow.visible) {
        const warn = g.state === 'hover' ? Math.min(1, g.t / 1.7) : g.state === 'dive' ? 1 : 0;
        const sx = g.state === 'hover' || g.state === 'dive' ? g.strike.x : g.pos.x, sz = g.state === 'hover' || g.state === 'dive' ? g.strike.z : g.pos.z;
        g.shadow.position.set(sx, beachY(sx, sz) + 0.03, sz);
        g.shadow.scale.setScalar(lerp(2.2 + hgt * 0.12, 1.1, warn));
        g.shadow.material.uniforms.uA.value = clamp(0.42 - hgt * 0.016, 0.1, 0.42) + warn * 0.35;
        g.shadow.material.uniforms.uRing.value = warn > 0 ? 1 : 0;
      }
      }
    }
  }

  updateCrabs(dt, time, live, ev, R) {
    const L = this.lead; // (see updateGulls)
    for (const c of this.crabs) {
      c.t += dt;
      c.tired = Math.max(0, c.tired - dt);
      let clip = 'idle', speed = 1, amp = 0, mv = 0;
      if (!L) { const k = Math.min(1, dt * 10); c.pos.x += c.fix.x * k; c.pos.z += c.fix.z * k; c.fix.multiplyScalar(1 - k); }
      const dHome = Math.hypot(c.pos.x - c.home.x, c.pos.z - c.home.z);
      // nearest hatchling
      let best = null, bd = 1e9;
      for (const t of live) {
        if (t.invuln && t.invuln()) continue;
        const d = (t.pos.x - c.pos.x) ** 2 + (t.pos.z - c.pos.z) ** 2;
        if (d < bd) { bd = d; best = t; }
      }
      bd = Math.sqrt(bd);
      if (c.state === 'hidden') {
        c.out = damp(c.out, 0, 6, dt);
        if (L && best && bd < 7 && c.tired <= 0) { c.state = 'peek'; c.t = 0; }
      } else if (c.state === 'peek') {
        // up out of the hole, eye stalks swiveling
        c.out = damp(c.out, 1, 5, dt);
        if (best) c.yaw = dampAngle(c.yaw, Math.atan2(best.pos.x - c.pos.x, best.pos.z - c.pos.z), 4, dt);
        if (!L) { /* told when it rears or goes back down */ }
        else if (!best || bd > 9) { if (c.t > 2) { c.state = 'hidden'; c.t = 0; } }
        else if (bd < (best.isPlayer ? 3.6 : 2.6) && c.t > 0.6) { c.target = best; c.state = 'threat'; c.t = 0; ev.onCrab && ev.onCrab(c.pos); ev.onTelegraph && ev.onTelegraph(best, 'crab', c.pos); }
      } else if (c.state === 'threat') {
        // reared up, claws wide: the warning
        clip = 'threat';
        const tp = c.target ? c.target.pos : c.pos;
        if (c.target) c.yaw = dampAngle(c.yaw, Math.atan2(tp.x - c.pos.x, tp.z - c.pos.z), 6, dt);
        if (L && !c.target) { c.state = 'retreat'; c.t = 0; } // (she took the world over in the middle of its threat, and its mark had left)
        else if (L && c.t > 0.75) { c.state = c.target.alive() ? 'charge' : 'retreat'; c.t = 0; c.lucky = !c.target.isPlayer && R() < 0.45; }
      } else if (c.state === 'charge') {
        // (a follower that has not found the mark yet stands where it is until it has)
        const tp = c.target ? c.target.pos : c.pos;
        const dx = tp.x - c.pos.x, dz = tp.z - c.pos.z, d = Math.hypot(dx, dz);
        mv = c.target && c.target.isPlayer ? 3.3 : 3.6; clip = 'scuttle'; speed = 2.0; amp = 1;
        // crabs run sideways: the body is turned a quarter from the way it goes
        if (c.target) c.yaw = dampAngle(c.yaw, Math.atan2(dx, dz) - Math.PI / 2, 8, dt);
        if (d > 0.01) { c.pos.x += (dx / d) * mv * dt; c.pos.z += (dz / d) * mv * dt; }
        if (!L) { /* told whether it caught her */ }
        else if (!c.target) { c.state = 'retreat'; c.t = 0; c.tired = 5; }
        else if (d < 0.42 && c.target.alive() && !(c.target.invuln && c.target.invuln()) && !c.lucky) {
          c.carry = c.target;
          ev.onCatch && ev.onCatch(c.target, 'crab', c.pos);
          // (it has the partner's turtle: her own window runs the grab)
          if (isPartner(c.target) && this.say) this.say('grab', { by: 'crab', i: this.crabs.indexOf(c) });
          c.state = c.target.isPlayer ? 'hold' : 'drag'; c.t = 0;
        } else if (c.t > 2.1 || dHome > 6.5 || !c.target.alive()) { c.state = 'retreat'; c.t = 0; c.tired = 5; ev.onMiss && ev.onMiss(c.target, 'crab'); }
      } else if (c.state === 'hold') {
        // it has a player by the flipper: she taps to twist free
        clip = 'pinch'; speed = 1.2;
        // (the partner's turtle is seen a moment late and may have stopped a step further on: it stays on her)
        if (L && isPartner(c.carry)) {
          const dx = c.carry.pos.x - c.pos.x, dz = c.carry.pos.z - c.pos.z, d = Math.hypot(dx, dz);
          if (d > 0.5) { const k = Math.min(d - 0.4, 3.3 * dt) / d; c.pos.x += dx * k; c.pos.z += dz * k; }
        }
        if (L && isPartner(c.carry) && c.t > 14) c.carry = null;
        if (L && !c.carry) { c.state = 'retreat'; c.t = 0; c.tired = 6; }
      } else if (c.state === 'drag' || c.state === 'retreat') {
        const dx = c.home.x - c.pos.x, dz = c.home.z - c.pos.z, d = Math.hypot(dx, dz);
        mv = c.state === 'drag' ? 1.9 : 2.6; clip = 'scuttle'; amp = 0.8; speed = c.state === 'drag' ? 1.1 : 1.5;
        c.yaw = dampAngle(c.yaw, Math.atan2(dx, dz) - Math.PI / 2, 6, dt);
        if (d > 0.08) { c.pos.x += (dx / d) * mv * dt; c.pos.z += (dz / d) * mv * dt; }
        if (c.carry && c.carry.agent) c.carry.agent.pos.copy(c.pos).add(_v2.set(0, 0.06, 0));
        if (L && d < 0.15) {
          if (c.carry && c.carry.agent) c.carry.agent.active = false;
          c.carry = null; c.state = 'hidden'; c.t = 0;
        }
      }
      c.ph += dt * (mv * 5 + 1);
      if (c.actor) {
        // the clips do the sinking into and rising out of the burrow
        if (c.state === 'hidden') clip = 'burrow'; else if (c.state === 'peek' && c.t < 0.7) clip = 'emerge';
        c.pos.y = beachY(c.pos.x, c.pos.z);
        c.node.visible = !(c.state === 'hidden' && c.t > 0.75);
        c.actor.play(clip, { speed, once: clip === 'threat' || clip === 'pinch' || clip === 'burrow' || clip === 'emerge', fade: clip === 'burrow' || clip === 'emerge' ? 0.05 : 0.15 });
        c.actor.update(dt);
      } else {
        c.pos.y = beachY(c.pos.x, c.pos.z) - (1 - c.out) * 0.3;
        c.node.visible = c.out > 0.03;
        c.mat.userData.uniforms.uPh.value = c.ph; c.mat.userData.uniforms.uAmp.value = amp;
      }
      c.node.position.copy(c.pos);
      c.node.rotation.set(0, c.yaw, 0);
    }
  }
}
