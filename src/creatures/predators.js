// Sharks that hunt turtles smaller than themselves, and deep-sea anglerfish.
// The sharks are the modelled animals of the sea life kit (sealife.js). What they do (patrol, stalk, charge,
// how far they see, how hard they bite) is unchanged from the prototype; only the body and its swimming are new.
// Two players share the sharks: one window decides what each does (`lead`), the other swims it the same way
// and takes every change of mind from the first (pack, apply; net/world.js picks the prey and carries the words).
import { TUNE } from '../tuning.js';
import * as THREE from 'three';
import { groundHeight } from '../world/terrain.js';
import { rand, clamp, lerp, smoothstep, mulberry32, wrapAngle, damp, dampAngle } from '../core/util.js';
import { clearLine } from '../world/colliders.js';
import { brinkZ } from '../world/deepGround.js';
import { deepMaterial, sheet, join, quiet, GLSL_SOFT } from './deepKit.js';
import { M, loadSeaKit, swimSolo, beatHz } from './sealife.js';

const _cv = new THREE.Vector3();

// Is she hidden? Low over the bed anywhere, or up under the weed in the waters that have it (zi: 1 the reef, 2 the weed, 3 the open Gulf)
export const hiding = (P, zi) => (zi === 2 && P.pos.y > -6) || (zi >= 1 && zi <= 3 && P.pos.y < groundHeight(P.pos.x, P.pos.z) + 2.5);

const SHARK_TYPES = {
  reef: { len: 5.5, speed: 5, detect: 20, threshold: 0.38, dmg: 28 },
  tiger: { len: 10, speed: 7.5, detect: 30, threshold: 0.78, dmg: 34 },
  sixgill: { len: 12, speed: 6.5, detect: 26, threshold: 0, dmg: 0 }, // [deep] (it only swims by: down there nothing bites)
};
// Which animal plays each type, and how big (a share of the kit's size: a large adult of each).
// The reef sharks are blacktips, except the one whose beat is the wreck site: a bull shark,
// the same length the prototype's reef shark always was.
const LOOKS = {
  reef: { kind: 'blacktip', scale: 1.15 },
  bull: { kind: 'bull', scale: 1.0 },
  tiger: { kind: 'tiger', scale: 1.1 },
  sixgill: { kind: 'sixgill', scale: 1.25 },
};
const HUNTING = { stalk: 0.55, charge: 1, circle: 0.3 };
// what a shark can be doing, in the order the two windows number them
const STATES = ['patrol', 'stalk', 'charge', 'retreat', 'circle'];

export class Shark {
  constructor(scene, type, home, range) {
    const T = SHARK_TYPES[type];
    this.T = T;
    this.type = type;
    // the body arrives with the sea life kit (Shark.load); until then an empty holder stands in
    this.mesh = new THREE.Group();
    scene.add(this.mesh);
    this.scene = scene;
    const nth = Shark.all.filter((x) => x.type === type).length;
    this.look = LOOKS[type === 'reef' && nth === 4 ? 'bull' : type];
    this.body = null;
    this.hunt = 0; this.bend = 0; this.arch = 0; this.beat = 1;
    Shark.all.push(this);
    this.home = home.clone();
    this.range = range;
    this.pos = home.clone();
    this.yaw = rand(0, 6.28); this.pitch = 0; this.roll = 0;
    this.speed = T.speed * 0.5;
    this.state = 'patrol';
    this.stateT = 0;
    this.target = new THREE.Vector3();
    this.pickWaypoint();
    this.ph = rand(0, 10);
    this.cool = 0;
    // co-op: does this window decide for it, which seat it is after, and what is left to ease in of where the leader has it
    this.lead = true;
    this.prey = 0;
    this.fix = new THREE.Vector3();
    this.fixYaw = 0;
    this.sent = -1;
  }

  pickWaypoint() {
    const a = rand(0, 6.28), d = rand(0.3, 1) * this.range;
    this.target.set(this.home.x + Math.cos(a) * d, 0, this.home.z + Math.sin(a) * d);
    const g = groundHeight(this.target.x, this.target.z);
    this.target.y = clamp(this.home.y + rand(-6, 6), g + 3, -2.5);
  }

  // returns damage dealt to the player this frame (0 if none)
  // viewer: whose window this is (the prey may be the partner's turtle; what is drawn depends on who is looking)
  update(dt, player, active, viewer = player) {
    const T = this.T;
    // (the gathering leads it by the hand, the same way in both windows, and it bites nobody: chapters/gathering.js)
    if (this.script) { const y = this.yaw; this.stateT += dt; this.script(this, dt); this.animate(dt, wrapAngle(this.yaw - y) / Math.max(dt, 1e-4), viewer); return 0; }
    // L: this window decides. A follower swims the same course and waits to be told of every change of mind.
    const L = this.lead;
    let hit = 0;
    this.stateT += dt;
    this.cool -= dt;
    if (!L) {
      const k = Math.min(1, dt * 6);
      this.pos.addScaledVector(this.fix, k); this.fix.multiplyScalar(1 - k);
      this.yaw += this.fixYaw * k; this.fixYaw *= 1 - k;
    }
    const toP = player.pos.clone().sub(this.pos);
    const dist = toP.length();
    const vulnerable = active && player.growth < T.threshold && player.alive && !player.safe;
    const hidden = player.hidden ? 0.45 : 1;
    // (while it is after her: a rock between the two of them hides her as well)
    const cover = L && (this.state === 'stalk' || this.state === 'charge') && (player.hidden || clearLine(this.pos, player.pos, 0) < 0.94);
    this.blind = cover ? (this.blind || 0) + dt : Math.max(0, (this.blind || 0) - dt);
    const lost = () => { this.state = 'patrol'; this.stateT = 0; this.cool = 9; this.blind = 0; this.pickWaypoint(); };
    let desiredSpeed = T.speed * 0.45;
    let aim = this.target;
    if (this.state === 'circle') {
      // circling above her, waiting for her to rise
      if (!this.circle) this.circle = { t: 45 };
      this.circle.t -= dt;
      this.circleA = (this.circleA || 0) + dt * 0.45;
      aim = _cv.set(player.pos.x + Math.cos(this.circleA) * 15, Math.min(-7, player.pos.y + 17), player.pos.z + Math.sin(this.circleA) * 15);
      desiredSpeed = T.speed * 0.75;
      if (!L) { /* told when it breaks off or goes for her */ }
      else if (vulnerable && player.pos.y > aim.y - 8 && dist < 45) { this.state = 'charge'; this.stateT = 0; this.circle = null; }
      else if (this.circle.t <= 0 || !active) { this.state = 'retreat'; this.stateT = 0; this.circle = null; }
    } else if (this.state === 'patrol') {
      if (!L) { /* its waypoints come from the other window */ }
      else {
        if (this.pos.distanceTo(this.target) < 4 || this.stateT > 20) { this.pickWaypoint(); this.stateT = 0; }
        if (vulnerable && this.cool <= 0 && dist < T.detect * hidden) { this.state = 'stalk'; this.stateT = 0; }
      }
    } else if (this.state === 'stalk') {
      aim = player.pos;
      // (it keeps its distance until the warning is over: too near, it swings round her instead of straight on)
      if (this.stateT < TUNE.shark.warn && dist < T.len * 1.9) { const sd = Math.sin(this.yaw) * toP.z - Math.cos(this.yaw) * toP.x > 0 ? 1 : -1, k = T.len * 2 / Math.max(1, Math.hypot(toP.x, toP.z)); aim = _cv.set(player.pos.x - toP.x * k * 0.7 - sd * toP.z * k, player.pos.y + 1, player.pos.z - toP.z * k * 0.7 + sd * toP.x * k); }
      desiredSpeed = T.speed * (cover ? 0.3 : dist < T.len * 1.1 && this.stateT < TUNE.shark.warn ? 0.35 : 0.7);
      if (!L) { /* told */ }
      else if (!vulnerable || dist > T.detect * 1.8) { this.state = 'patrol'; this.stateT = 0; }
      // (out of its sight for a moment, down on the reef or up in the weed, and it goes its way)
      else if (this.blind > TUNE.shark.lose) lost();
      // (it does not rush at what it cannot see. It used to: she went down as she was told, lay still between the rocks, and was bitten all the same)
      else if (!cover && ((dist < T.len * 1.5 && this.stateT > TUNE.shark.warn) || this.stateT > 5)) { this.state = 'charge'; this.stateT = 0; this.blind = 0; }
    } else if (this.state === 'charge') {
      // (at where it last saw her)
      if (!cover || !L || this.stateT < dt * 2) (this.last ||= new THREE.Vector3()).copy(player.pos).addScaledVector(player.vel, 0.35);
      aim = this.last || player.pos;
      desiredSpeed = Math.max(T.speed * 1.25, player.maxSpeed * 1.08);
      if (!L) { /* told whether it bit */ }
      // (gone to ground while it was coming: it sweeps past above her)
      else if (this.blind > TUNE.shark.slip) lost();
      else if (dist < T.len * 0.38 + player.size * 0.4 && vulnerable) {
        hit = T.dmg;
        this.state = 'retreat'; this.stateT = 0; this.cool = 7;
      } else if (this.stateT > 2.6 || !vulnerable) { this.state = 'retreat'; this.stateT = 0; this.cool = 4; }
    } else if (this.state === 'retreat') {
      aim = this.pos.clone().sub(toP.clone().setY(0).normalize().multiplyScalar(20));
      desiredSpeed = T.speed * 0.8;
      if (L && this.stateT > 4) { this.state = 'patrol'; this.stateT = 0; this.pickWaypoint(); }
    }
    // stay in range
    const hx = this.pos.x - this.home.x, hz = this.pos.z - this.home.z;
    if (hx * hx + hz * hz > (this.range * 1.6) ** 2 && this.state !== 'charge') { aim = this.home; }

    const d = aim.clone().sub(this.pos);
    const wantYaw = Math.atan2(d.x, d.z);
    const wantPitch = clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.6, 0.6);
    const turnRate = this.state === 'charge' ? 2.2 : 1.1;
    const dy = clamp(wrapAngle(wantYaw - this.yaw), -turnRate * dt, turnRate * dt);
    this.yaw += dy;
    this.roll = damp(this.roll, -dy / Math.max(dt, 1e-4) * 0.35, 4, dt);
    this.pitch = damp(this.pitch, wantPitch, 2, dt);
    this.speed = damp(this.speed, desiredSpeed, 2.5, dt);
    const cp = Math.cos(this.pitch);
    this.pos.x += Math.sin(this.yaw) * cp * this.speed * dt;
    this.pos.z += Math.cos(this.yaw) * cp * this.speed * dt;
    this.pos.y += Math.sin(this.pitch) * this.speed * dt;
    const g = groundHeight(this.pos.x, this.pos.z) + T.len * 0.15;
    if (this.pos.y < g) this.pos.y = g;
    if (this.pos.y > -T.len * 0.12) this.pos.y = -T.len * 0.12;
    this.animate(dt, dy / Math.max(dt, 1e-4), viewer);
    return hit;
  }

  // has it changed its mind since the other window was last told?
  get changed() { return STATES.indexOf(this.state) !== this.sent; }
  // Where it is and what it is doing, as plain numbers for the other window (see apply).
  pack(out, i) {
    const r = (v, k) => Math.round(v * k), t = this.target;
    this.sent = STATES.indexOf(this.state);
    out.push(i, STATES.indexOf(this.state), r(this.stateT, 10), r(this.pos.x, 100), r(this.pos.y, 100), r(this.pos.z, 100), r(wrapAngle(this.yaw), 1000), r(this.pitch, 1000), r(this.speed, 100), this.prey, r(t.x, 10), r(t.y, 10), r(t.z, 10));
  }
  // The other window's word, age seconds old, at index k of d: taken at once in what it does, eased in where it is.
  apply(d, k, age) {
    if (this.script) return;
    const st = STATES[d[k + 1]] || 'patrol';
    if (st !== this.state) { this.state = st; if (st !== 'circle') this.circle = null; }
    // (circling is the leader's word here, not this window's own chapter sending the shark up: nothing to report back)
    if (st === 'circle') { this.circle = this.circle || { t: 45 }; this.circle.told = true; }
    this.stateT = d[k + 2] / 10 + age;
    this.speed = d[k + 8] / 100;
    this.prey = d[k + 9];
    this.target.set(d[k + 10] / 10, d[k + 11] / 10, d[k + 12] / 10);
    const yaw = d[k + 6] / 1000, pitch = d[k + 7] / 1000, cp = Math.cos(pitch), go = this.speed * age;
    this.fix.set(d[k + 3] / 100 + Math.sin(yaw) * cp * go, d[k + 4] / 100 + Math.sin(pitch) * go, d[k + 5] / 100 + Math.cos(yaw) * cp * go).sub(this.pos);
    this.fixYaw = wrapAngle(yaw - this.yaw);
    this.pitch += (pitch - this.pitch) * 0.5;
    // (far off: it is somewhere else altogether, as after a long pause. Put it there)
    if (this.fix.lengthSq() > 144) { this.pos.add(this.fix); this.fix.set(0, 0, 0); this.yaw = yaw; this.fixYaw = 0; }
  }

  // Swap the stand-in for the modelled shark. Call once after the sharks are made: await Shark.load(tier).
  static async load(tier) {
    let kit;
    try { kit = await loadSeaKit(tier); } catch (e) { console.warn('shark models did not load', e); return false; }
    for (const s of Shark.all) {
      if (s.body) continue;
      const b = swimSolo(kit, s.look.kind);
      b.mesh.scale.setScalar(M * s.look.scale);
      b.look.set(rand(0, 1), 1, 1, 0);
      b.mesh.position.copy(s.mesh.position);
      s.scene.remove(s.mesh);
      s.scene.add(b.mesh);
      s.mesh = b.mesh;
      s.body = b;
    }
    return true;
  }

  // How the body moves for what the shark is doing. A big shark is heavy: the tail sweeps wide and slow,
  // the head swings a little the other way, the stiff pectorals bank it into a turn. On the hunt
  // the beat quickens and the back arches, the way a shark shows it has made up its mind.
  animate(dt, yawRate, player) {
    const b = this.body;
    this.mesh.position.copy(this.pos);
    if (!b) return;
    // (beyond the haze nothing is drawn)
    const far = player.pos.distanceToSquared(this.pos) > 190 * 190;
    this.mesh.visible = !far;
    if (far) return;
    const hunt = (this.hunt = damp(this.hunt, this.script ? this.fury || 0 : HUNTING[this.state] || 0, 2.5, dt));
    // tail beats follow speed in body lengths; slower and wider when cruising
    const hz = beatHz(b.sp, this.speed, this.look.scale) * (1 + 0.3 * hunt);
    this.ph += dt * hz * Math.PI * 2;
    if (this.ph > 6283.18) this.ph -= 6283.18;
    const cruise = this.T.speed * 0.45;
    this.beat = damp(this.beat, clamp(0.55 + 0.45 * this.speed / cruise, 0.5, 1.15) - 0.12 * hunt, 2, dt);
    // the spine follows the turn, late and smoothly, so a change of course rolls down the body
    this.bend = damp(this.bend, clamp(yawRate * b.sp.bend, -0.5, 0.5), 3, dt);
    this.arch = damp(this.arch, hunt * 0.09, 2, dt);
    b.swim.set(this.ph, this.beat, this.bend, this.arch);
    // a slow weave of the whole animal, opposite to the tail, keeps the path from looking drawn with a ruler
    const weave = Math.sin(this.ph - 0.6) * 0.035 * this.beat;
    this.mesh.rotation.set(-this.pitch, this.yaw + weave, this.roll * 1.15, 'YXZ');
  }
}
Shark.all = [];


// --------------------------------------------------------------- anglerfish
// A black ball of a fish that is mostly mouth, with a lamp on a rod. It snaps at whatever comes near its light, and
// lets go again: a click of teeth, a flash, no harm done.
function anglerGeo() {
  const gape = (u) => { const a = u * 6.2832; return [Math.cos(a) * 0.62, 0.02 + Math.sin(a) * (Math.sin(a) > 0 ? 0.4 : 0.62), 0.74 - Math.sin(a) * 0.3 - 0.12 * Math.cos(a) ** 2]; }; // (the lips: a wide ring that looks up and forward)
  const is = (k) => ({ aK: [1, () => k] }); // (what a part is: 0 skin, 1 tooth, 2 fin, 3 the rod)
  const body = sheet(26, 26, (u0, v) => {
    const u = 1 - u0, a = u * 6.2832, c = Math.cos(a), s = Math.sin(a), [lx, ly, lz] = gape(u);
    if (v > 0.72) { const k = (v - 0.72) / 0.28, q = 1 - 0.8 * k; return [lx * q * (1 - 0.1 * k), ly * q - 0.05 * k, lz - 0.1 * Math.sin(k * 1.57) - 0.85 * k]; } // (and down the throat)
    const t = v / 0.72, z = lerp(-1.25, 0.35, t), r = t < 0.12 ? 0.16 : 0.16 + 0.72 * Math.sin(Math.min(1, (t - 0.12) / 0.78) * 1.5708) ** 0.75, k = smoothstep(0.66, 1, t), lump = 1 + 0.05 * Math.sin(c * 7 + t * 9) * Math.sin(s * 6 + t * 5);
    return [lerp(c * r * 0.86 * lump, lx, k), lerp(s * r * (s < 0 ? 1.08 : 0.94) * lump, ly, k), lerp(z, lz, k)];
  }, is(0), true);
  const parts = [body];
  for (const up of [0, 1]) for (let i = 0; i < 13; i++) {
    const u = (up ? 0.04 : 0.54) + (i / 12) * 0.42, [x, y, z] = gape(u), h = (0.24 + 0.3 * Math.abs(Math.sin(i * 2.7 + up))) * (up ? 0.8 : 1), d = up ? -1 : 1;
    parts.push(sheet(4, 2, (p, q) => { const a = p * 6.2832 * -d, r = 0.021 * (1 - q * 0.97); return [x * (1 - 0.12 * q * q) + Math.cos(a) * r, y + d * q * h, z + Math.sin(a) * r - 0.1 * q * q]; }, is(1), true));
  }
  // fins with rays, a little ragged at the edge: the tail, a small one before it on the back, and one on each side
  const fan = (n, len, wide, put) => parts.push(sheet(n, 4, (u, v) => { const a = (u - 0.5) * wide, r = v * len * (1 - 0.1 * v * (0.5 + 0.5 * Math.cos(u * n * 3.1416)) - 0.12 * Math.abs(u - 0.5)); return put(Math.cos(a) * r, Math.sin(a) * r, 0.03 * Math.sin(u * 9) * v); }, is(2)));
  fan(14, 0.95, 1.5, (x, y, w) => [w, y + Math.sign(y) * 0.1 * Math.min(1, Math.abs(y) * 8), -1.05 - x]);
  fan(8, 0.5, 1.3, (x, y, w) => [w, 0.36 + x * 0.8 + y * 0.1, -0.7 - x * 0.45 + y * 0.8]);
  for (const sd of [-1, 1]) fan(10, 0.5, 1.9, (x, y, w) => [sd * (0.7 + x * 0.72), -0.12 + y + w, -0.22 - x * 0.62]);
  parts.push(sheet(5, 12, (u, v) => { const a = -u * 6.2832, k = 1 - v, x = 0.7 + 0.75 * Math.sin(k * 2.6), z = 0.2 + 1.35 * k * k + 0.1 * k, r = 0.026; return [Math.cos(a) * r, x + Math.sin(a) * r * 0.8, z + Math.sin(a) * r * 0.6]; }, is(3), true));
  const g = join(parts); g.deleteAttribute('uv'); return g;
}
const LURE = [0, 1.085, 1.65];

export class Anglers {
  constructor(scene, count = 6) {
    const mat = deepMaterial({ color: 0xffffff, roughness: 0.4, side: THREE.DoubleSide }, {
      key: 'angler', rim: 0.22, vertexHead: 'varying float vFlash; attribute float aFlash; attribute float aK; varying float vK;', vertexTransform: 'vFlash = aFlash; vK = aK;', fragHead: `varying float vFlash; varying float vK; ${GLSL_SOFT}`,
      fragDiffuse: `{ vec3 o = vObj; float n = vnoise(o.xy * 5.0 + o.z * 3.0) * 0.6 + vnoise(o.yz * 13.0) * 0.4; vec3 c = mix(vec3(0.075, 0.055, 0.05), vec3(0.15, 0.115, 0.1), n);
        vec2 e = vec2(o.z - 0.12, o.y - 0.52); float r = length(e); float on = step(0.3, abs(o.x)); c = mix(c, vec3(0.35, 0.4, 0.36), on * smoothstep(0.06, 0.05, r)); c = mix(c, vec3(0.0), on * smoothstep(0.036, 0.028, r)); if (vK > 0.5 && vK < 1.5) c = vec3(0.52, 0.56, 0.5); else if (vK > 1.5 && vK < 2.5) { float ra = o.z < -1.0 ? atan(o.y, -(o.z + 1.05)) * 9.3 : length(o.xy) * 16.0; c = mix(vec3(0.05, 0.036, 0.034), vec3(0.2, 0.15, 0.13), smoothstep(0.25, 0.5, abs(fract(ra) - 0.5))); } diffuseColor.rgb = c; }`,
      // (its own lamp shines on its teeth and into its mouth)
      fragEmissive: `{ float d = distance(vObj, vec3(${LURE.map((x) => x.toFixed(3)).join(', ')})); vec3 l = normalize(vec3(${LURE.map((x) => x.toFixed(3)).join(', ')}) - vObj); totalEmissiveRadiance += (vec3(0.1, 0.75, 0.62) * (diffuseColor.rgb + 0.06) * (vK > 1.5 && vK < 2.5 ? 0.35 : 1.5) / (0.35 + d * d * 1.6) + vec3(0.02, 0.07, 0.08) * softEdge(vWNrm, vWPos, 2.0) * (vK > 1.5 && vK < 2.5 ? 0.3 : 1.0)) * (1.0 + 2.5 * vFlash); }`,
    });
    const geo = anglerGeo(), bulbGeo = new THREE.SphereGeometry(0.1, 12, 8), bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.7, 1.45) });
    this.flash = new THREE.InstancedBufferAttribute(new Float32Array(count), 1); geo.setAttribute('aFlash', this.flash);
    this.bodies = quiet(new THREE.InstancedMesh(geo, mat, count)); this.bulbs = quiet(new THREE.InstancedMesh(bulbGeo, bulbMat, count));
    this.bodies.frustumCulled = this.bulbs.frustumCulled = false; this.bodies.name = 'anglerfish'; scene.add(this.bodies, this.bulbs);
    this.list = [];
    const R = mulberry32(90210), r = (a, b) => a + R() * (b - a); // (the same places in both windows)
    for (let i = 0; i < count; i++) {
      const x = r(-120, 120), z = brinkZ(x) - r(68, 210), y = groundHeight(x, z) + r(3, 12), s = r(0.75, 1.35);
      const grp = new THREE.Group(), bulb = new THREE.Mesh(bulbGeo, bulbMat); bulb.position.set(...LURE); grp.add(new THREE.Mesh(geo, mat), bulb); // (kept by itself: the field guide takes its picture)
      grp.scale.setScalar(s); grp.position.set(x, y, z);
      this.list.push({ grp, bulb, home: grp.position.clone(), s, yaw: r(0, 6.28), ph: r(0, 10), snap: 0, cool: 0 });
    }
  }
  // gives back the one that has just snapped, if any
  update(dt, time, player) {
    let snapped = null; this.bodies.visible = this.bulbs.visible = player.pos.z < -985 && player.pos.y < -88;
    if (!this.bodies.visible) return null;
    for (let i = 0; i < this.list.length; i++) {
      const a = this.list[i], t = time + a.ph, g = a.grp, dx = player.pos.x - g.position.x, dy = player.pos.y - g.position.y, dz = player.pos.z - g.position.z, d = Math.hypot(dx, dy, dz);
      a.cool -= dt;
      if (d < 18) a.yaw = dampAngle(a.yaw, Math.atan2(dx, dz), 1.2, dt); else a.yaw += dt * 0.1;
      g.position.set(a.home.x + Math.sin(t * 0.2) * 2, a.home.y + Math.sin(t * 0.5) * 0.6, a.home.z + Math.cos(t * 0.17) * 2);
      if (d < a.s * 1.4 + player.size * 0.6 && a.cool <= 0 && player.alive) { a.snap = 1; a.cool = 5; snapped = a; }
      a.snap = Math.max(0, a.snap - dt * 2.2);
      g.rotation.set(Math.sin(t * 0.7) * 0.05 - a.snap * 0.3, a.yaw, Math.sin(t * 0.5) * 0.06);
      a.bulb.scale.setScalar(1 + Math.sin(t * 3) * 0.12 + a.snap * 1.2); g.updateMatrixWorld(true);
      this.bodies.setMatrixAt(i, g.matrixWorld); this.bulbs.setMatrixAt(i, a.bulb.matrixWorld); this.flash.array[i] = a.snap;
    }
    this.bodies.instanceMatrix.needsUpdate = this.bulbs.instanceMatrix.needsUpdate = this.flash.needsUpdate = true;
    return snapped;
  }
}
