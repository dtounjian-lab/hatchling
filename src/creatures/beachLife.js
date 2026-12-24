// The dangers of the run: ghost crabs that wait at their burrows and laughing gulls
// that arrive with first light. Both telegraph: a crab rears and spreads its claws
// before it charges, a gull hovers with its shadow tightening on the sand before it
// drops. Cover (rocks, driftwood, anything with an overhang) defeats a gull; distance,
// a sprint, or the crowd of siblings defeats a crab. Targets are any hatchlings:
// every player (local or remote) and every sibling.
import * as THREE from 'three';
import { patchMaterial } from '../core/shared.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/shared.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Assets } from '../core/assets.js';
import { groundHeight, beachY } from '../world/terrain.js';
import { clamp, damp, dampAngle, TAU, lerp, mulberry32, smoothstep } from '../core/util.js';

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
      this.crabs.push({ node, actor, mat, home, pos: home.clone(), yaw: b.yaw || 0, state: 'hidden', t: R() * 3, target: null, carry: null, ph: 0, out: 0, tired: 0 });
    }
  }

  setVisible(v) { this.group.visible = v; }

  // let go of a player (she wriggled free)
  release(t) {
    for (const g of this.gulls) if (g.carry && g.carry.isPlayer && (!t || g.carry === t)) { g.carry = null; g.state = 'rise'; g.t = 0; }
    for (const c of this.crabs) if (c.carry && c.carry.isPlayer && (!t || c.carry === t)) { c.carry = null; c.state = 'retreat'; c.t = 0; c.tired = 6; }
  }

  reset() {
    for (const g of this.gulls) { g.state = g.hunter ? (this.gullsOn ? 'patrol' : 'away') : 'loaf'; g.cool = 3 + this.rnd() * 4; g.target = null; g.carry = null; }
    for (const c of this.crabs) { c.state = 'hidden'; c.pos.copy(c.home); c.target = null; c.carry = null; c.out = 0; c.tired = 0; }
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
    this.updateGulls(dt, time, live, ev, R);
    this.updateCrabs(dt, time, live, ev, R);
  }

  updateGulls(dt, time, live, ev, R) {
    for (const g of this.gulls) {
      g.t += dt; g.flap += dt;
      let clip = 'glide', speed = 1, flapAmp = 0.15;
      const prev = _v.copy(g.pos);
      if (g.state === 'away') {
        // not yet light enough to hunt: far out over the water
        g.pos.lerp(_v2.set(g.center.x * 3, 40, -160), 1 - Math.exp(-0.5 * dt));
        if (this.gullsOn) { g.state = 'patrol'; g.cool = 2 + R() * 5; }
      } else if (g.state === 'loaf') {
        // standing at the waterline; they lift off if a hatchling comes close
        g.pos.set(g.home.x, beachY(g.home.x, g.home.z), g.home.z);
        clip = Math.sin(g.t * 0.3 + g.home.x) > 0.6 ? 'walk' : 'stand';
        if (clip === 'walk') { g.home.x += Math.sin(g.yaw) * dt * 0.5; g.home.z = clamp(g.home.z + Math.cos(g.yaw) * dt * 0.5, 3, 7); }
        g.yaw += Math.sin(g.t * 0.4 + g.home.x * 3) * dt * 0.5;
        g.pitch = 0; g.roll = 0;
        if (!this.gullsOn && this.gullsOn !== null) { /* stay */ }
        for (const t of live) if (t.pos.distanceToSquared(g.pos) < 9) { g.state = 'flush'; g.t = 0; ev.onGullCry && ev.onGullCry(g.pos); break; }
      } else if (g.state === 'flush') {
        // the takeoff clip drops the body to its flight origin while the game lifts the root
        clip = g.t < 0.6 ? 'takeoff' : 'fly'; speed = 1.3; flapAmp = 0.9;
        const k = smoothstep(0.1, 0.6, g.t);
        g.pos.x += Math.sin(g.yaw) * dt * 6 * k; g.pos.z -= dt * 5 * k; g.pos.y += dt * (g.t < 0.6 ? 1.2 : 3.5);
        if (g.t > 6) { g.state = 'loaf'; g.home.x += (R() - 0.5) * 30; g.home.x = clamp(g.home.x, -45, 45); }
      } else if (g.state === 'patrol') {
        g.ang += dt * 0.33;
        const want = _v2.set(g.center.x + Math.cos(g.ang) * g.radius, 13 + Math.sin(g.t * 0.5) * 2.5, g.center.z + Math.sin(g.ang) * g.radius);
        g.pos.lerp(want, 1 - Math.exp(-1.4 * dt));
        clip = Math.sin(g.t * 0.7) > 0.2 ? 'glide' : 'fly'; flapAmp = clip === 'fly' ? 0.6 : 0.12;
        g.cool -= dt;
        if (!this.gullsOn) g.state = 'away';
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
        const tp = g.target.pos;
        g.strike.copy(tp);
        if (g.target.vel) g.strike.addScaledVector(g.target.vel, 0.45);
        g.strike.y = beachY(g.strike.x, g.strike.z);
        g.pos.lerp(_v2.set(g.strike.x, g.strike.y + 6.5, g.strike.z + 4.5), 1 - Math.exp(-2.4 * dt));
        clip = 'hover'; flapAmp = 0.9; speed = 1.2;
        if (g.t > 1.7 || !g.target.alive()) {
          if (!g.target.alive()) { g.state = 'rise'; g.t = 0; }
          else if (this.covered(g.target.pos)) { g.state = 'balk'; g.t = 0; ev.onMiss && ev.onMiss(g.target, 'gull'); }
          else { g.state = 'dive'; g.t = 0; g.from = g.pos.clone(); }
        }
      } else if (g.state === 'balk') {
        // its mark slipped under cover: it sideslips away, complaining
        clip = 'fly'; flapAmp = 0.8;
        g.pos.y += dt * 3; g.pos.z += dt * 2; g.pos.x += Math.sin(g.t * 2) * dt * 3;
        if (g.t > 1.6) { g.state = 'patrol'; g.cool = 5 + R() * 4; ev.onGullCry && ev.onGullCry(g.pos); }
      } else if (g.state === 'dive') {
        const k = Math.min(1, g.t / 0.55);
        g.pos.lerpVectors(g.from, _v2.copy(g.strike).setY(g.strike.y + 0.45), k * k);
        clip = 'dive'; flapAmp = 0;
        if (k >= 1) {
          const t = g.target, tp = t.pos;
          const dx = tp.x - g.strike.x, dz = tp.z - g.strike.z;
          const lucky = !t.isPlayer && R() < 0.5;
          const hit = t.alive() && !lucky && !this.covered(tp) && dx * dx + dz * dz < (t.isPlayer ? 0.55 : 0.8) ** 2 && !(t.invuln && t.invuln());
          if (hit) { g.carry = t; ev.onCatch && ev.onCatch(t, 'gull', g.pos); } else ev.onMiss && ev.onMiss(t, 'gull');
          ev.onGullCry && ev.onGullCry(g.pos);
          g.state = hit && t.isPlayer ? 'hold' : 'rise'; g.t = 0;
        }
      } else if (g.state === 'hold') {
        // it has a player pinned and is trying to lift: she has a moment to wriggle free
        clip = 'hover'; flapAmp = 1; speed = 1.5;
        g.pos.lerp(_v2.copy(g.carry ? g.carry.pos : g.pos).add({ x: 0, y: 0.5, z: 0 }), 1 - Math.exp(-8 * dt));
        if (!g.carry) { g.state = 'rise'; g.t = 0; }
      } else if (g.state === 'rise') {
        clip = 'fly'; flapAmp = 1; speed = 1.25;
        g.pos.y += dt * 6.5; g.pos.z += dt * 3; g.pos.x += Math.sin(g.yaw) * dt * 2;
        if (g.carry && g.carry.agent) { if (g.actor) g.actor.point('attach_bill', g.carry.agent.pos); else g.carry.agent.pos.copy(g.pos).add(_v2.set(0, -0.35, 0.2)); g.carry.agent.pos.y -= g.carry.agent.size * 0.15; }
        if (g.t > 2.4) {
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

  updateCrabs(dt, time, live, ev, R) {
    for (const c of this.crabs) {
      c.t += dt;
      c.tired = Math.max(0, c.tired - dt);
      let clip = 'idle', speed = 1, amp = 0, mv = 0;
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
        if (best && bd < 7 && c.tired <= 0) { c.state = 'peek'; c.t = 0; }
      } else if (c.state === 'peek') {
        // up out of the hole, eye stalks swiveling
        c.out = damp(c.out, 1, 5, dt);
        if (best) c.yaw = dampAngle(c.yaw, Math.atan2(best.pos.x - c.pos.x, best.pos.z - c.pos.z), 4, dt);
        if (!best || bd > 9) { if (c.t > 2) { c.state = 'hidden'; c.t = 0; } }
        else if (bd < (best.isPlayer ? 3.6 : 2.6) && c.t > 0.6) { c.target = best; c.state = 'threat'; c.t = 0; ev.onCrab && ev.onCrab(c.pos); ev.onTelegraph && ev.onTelegraph(best, 'crab', c.pos); }
      } else if (c.state === 'threat') {
        // reared up, claws wide: the warning
        clip = 'threat';
        const tp = c.target.pos;
        c.yaw = dampAngle(c.yaw, Math.atan2(tp.x - c.pos.x, tp.z - c.pos.z), 6, dt);
        if (c.t > 0.75) { c.state = c.target.alive() ? 'charge' : 'retreat'; c.t = 0; c.lucky = !c.target.isPlayer && R() < 0.45; }
      } else if (c.state === 'charge') {
        const tp = c.target.pos;
        const dx = tp.x - c.pos.x, dz = tp.z - c.pos.z, d = Math.hypot(dx, dz);
        mv = c.target.isPlayer ? 3.3 : 3.6; clip = 'scuttle'; speed = 2.0; amp = 1;
        // crabs run sideways: the body is turned a quarter from the way it goes
        c.yaw = dampAngle(c.yaw, Math.atan2(dx, dz) - Math.PI / 2, 8, dt);
        if (d > 0.01) { c.pos.x += (dx / d) * mv * dt; c.pos.z += (dz / d) * mv * dt; }
        if (d < 0.42 && c.target.alive() && !(c.target.invuln && c.target.invuln()) && !c.lucky) {
          c.carry = c.target;
          ev.onCatch && ev.onCatch(c.target, 'crab', c.pos);
          c.state = c.target.isPlayer ? 'hold' : 'drag'; c.t = 0;
        } else if (c.t > 2.1 || dHome > 6.5 || !c.target.alive()) { c.state = 'retreat'; c.t = 0; c.tired = 5; ev.onMiss && ev.onMiss(c.target, 'crab'); }
      } else if (c.state === 'hold') {
        // it has a player by the flipper: she taps to twist free
        clip = 'pinch'; speed = 1.2;
        if (!c.carry) { c.state = 'retreat'; c.t = 0; c.tired = 6; }
      } else if (c.state === 'drag' || c.state === 'retreat') {
        const dx = c.home.x - c.pos.x, dz = c.home.z - c.pos.z, d = Math.hypot(dx, dz);
        mv = c.state === 'drag' ? 1.9 : 2.6; clip = 'scuttle'; amp = 0.8; speed = c.state === 'drag' ? 1.1 : 1.5;
        c.yaw = dampAngle(c.yaw, Math.atan2(dx, dz) - Math.PI / 2, 6, dt);
        if (d > 0.08) { c.pos.x += (dx / d) * mv * dt; c.pos.z += (dz / d) * mv * dt; }
        if (c.carry && c.carry.agent) c.carry.agent.pos.copy(c.pos).add(_v2.set(0, 0.06, 0));
        if (d < 0.15) {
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
