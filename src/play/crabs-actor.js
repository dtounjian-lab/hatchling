// The two brothers. Coral crabs of the reef, one brick red, one slate blue, both afraid of everything.
//
//   C.nerve 0..1     what he feels: he sinks onto the shell, his eyes creep into their slots, he holds on, he shakes
//   C.cover 0..1     both claws before his eyes
//   C.scream(k)      claws up, mouth open
//   C.mode           'ride' on a back, 'fall' through the water, 'run' in circles, sideways as crabs do, 'walk', 'wave'
//   C.look           a world point his eyes follow, or null (then they go everywhere)
//   C.say(...)       is not here: what he says is the game's affair
//
// A crab is a suit of armor: every piece is stiff and only the joints bend. So he is one mesh of 31 stiff pieces, each moved by
// its own bone, and nothing is ever stretched. All bones lie side by side in his own space: x to his left, y up, z ahead.
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, damp, lerp, smoothstep } from '../core/util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _a = V(), _b = V(), _c = V(), _d = V(), _x = V(), _y = V(), _z = V(), _p = V(), _t = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const BODY = 0, STALK = 1, MOUTH = 5, ARM = 7, LEG = 15, BONES = 31;
const UP1 = 0.21, UP2 = 0.17, LEG1 = 0.32, LEG2 = 0.52; // lengths: the two pieces of an arm, the two of a leg
const HIGH = 0.33; // how high he stands
const sgn = (v, p) => Math.sign(v) * Math.abs(v) ** p;

// ---------------------------------------------------------------- the armor
let GEO = null;
function crabGeometry() {
  if (GEO) return GEO; const parts = [];
  // kind: 0 back, 1 limb, 2 belly and joints, 3 eye. tip: 0..1, how dark (the ends of claws and feet)
  const add = (g, bone, kind, tip = () => 0) => {
    g = g.index ? g : g; const n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), k = new Float32Array(n * 2), p = g.attributes.position;
    for (let i = 0; i < n; i++) { si[i * 4] = bone; sw[i * 4] = 1; k[i * 2] = typeof kind === 'function' ? kind(p.getX(i), p.getY(i), p.getZ(i)) : kind; k[i * 2 + 1] = tip(p.getX(i), p.getY(i), p.getZ(i)); }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setAttribute('aKind', new THREE.BufferAttribute(k, 2)); g.deleteAttribute('uv'); parts.push(g);
  };
  const shape = (g, fn) => { const p = g.attributes.position, v = V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; };
  // a limb: along +z, its thickness given at places along it, bent a little and flatter than it is wide
  const limb = (len, prof, seg, flat = 0.75, bow = 0) => shape(new THREE.CylinderGeometry(1, 1, 1, seg, 14, false).rotateX(Math.PI / 2), (v) => {
    const s = v.z + 0.5; let i = 0; while (i < prof.length - 2 && s > prof[i + 1][0]) i++; const [a, ra] = prof[i], [b, rb] = prof[i + 1], u = clamp((s - a) / (b - a), 0, 1), r = lerp(ra, rb, u * u * (3 - 2 * u)); const c = Math.hypot(v.x, v.y) < 0.01 ? 0 : 1;
    v.x *= r * flat * c; v.y = v.y * r * c + Math.sin(s * Math.PI) * bow; v.z = s * len;
  });
  // ---- the back: wider than long, domed, narrower behind, with grooves
  add(shape(new THREE.SphereGeometry(1, 52, 34), (v) => {
    const { x, y, z } = v, back = smoothstep(0.1, -1, z), front = smoothstep(0.55, 0.95, z);
    v.x = 0.5 * sgn(x, 0.86) * (1 - 0.2 * back); v.z = 0.37 * sgn(z, 0.84); v.y = y > 0 ? 0.215 * sgn(y, 0.82) * (1 - 0.18 * front) : 0.13 * y;
    if (y > 0) { const ax = Math.abs(v.x); v.y -= 0.016 * Math.exp(-(((ax - 0.15 - 0.05 * Math.sin(v.z * 9)) / 0.022) ** 2)) * smoothstep(0.34, 0.2, Math.abs(v.z)) + 0.013 * Math.exp(-(((v.z + 0.03 - ax * ax * 0.5) / 0.02) ** 2)) * smoothstep(0.42, 0.25, ax); }
    // (the slots his eyes fold into)
    for (const q of [1, -1]) { const d = Math.hypot((v.x - q * 0.16) / 1.5, v.y - 0.1, v.z - 0.34); if (d < 0.09) v.z -= 0.05 * (1 - d / 0.09); }
  }), BODY, (x, y) => (y < -0.012 ? 2 : 0));
  // teeth along the edge
  for (const q of [1, -1]) for (let i = 0; i < 6; i++) { const a = 0.42 + i * 0.2, x = Math.sin(a) ** 0.86 * 0.5, z = Math.cos(a) ** 0.84 * 0.37; add(new THREE.ConeGeometry(0.03, 0.085, 7).rotateX(Math.PI / 2).rotateY(a).translate(q * 0, 0, 0).applyMatrix4(new THREE.Matrix4().makeScale(q, 1, 1)).translate(q * x, 0.03, z), BODY, 0, () => 0.25); }
  // ---- eyes on stalks
  for (const i of [0, 1]) {
    add(new THREE.CylinderGeometry(0.036, 0.046, 1, 12, 3).translate(0, 0.5, 0), STALK + i * 2, 1);
    add(shape(new THREE.SphereGeometry(0.092, 26, 18), (v) => { v.y *= 1.12; }), STALK + 1 + i * 2, 3);
  }
  // ---- the two plates before his mouth
  for (const i of [0, 1]) add(shape(new THREE.SphereGeometry(1, 14, 10), (v) => { v.x = v.x * 0.045 + (i ? -0.045 : 0.045); v.y = v.y * 0.085 - 0.08; v.z = v.z * 0.03; }), MOUTH + i, 2);
  // ---- arms: two short pieces and a claw. The one on his right is the big one
  for (const i of [0, 1]) {
    const k = i ? 1.22 : 1, b = ARM + i * 4;
    add(limb(UP1, [[0, 0.045], [0.3, 0.07], [0.8, 0.078], [1, 0.055]], 12, 0.85), b, 1); add(limb(UP2, [[0, 0.05], [0.4, 0.088], [0.8, 0.088], [1, 0.05]], 12, 0.9), b + 1, 1);
    add(new THREE.SphereGeometry(0.052, 10, 8), b + 1, 2); add(new THREE.SphereGeometry(0.05, 10, 8), b + 2, 2);
    add(shape(new THREE.SphereGeometry(1, 26, 18), (v) => { const s = v.z; v.x *= 0.082 * k * (1 + 0.1 * s); v.y = v.y * 0.125 * k * (1 - 0.12 * s) - 0.008; v.z = 0.17 * k + s * 0.185 * k; }), b + 2, 1);
    const finger = (len, r, up) => shape(new THREE.CylinderGeometry(1, 1, 1, 10, 12, false).rotateX(Math.PI / 2), (v) => { const s = v.z + 0.5, t = r * (1 - s) ** 0.6 + 0.006, c = Math.hypot(v.x, v.y) < 0.01 ? 0 : 1; v.x *= t * 0.8 * c; v.y = v.y * t * c + up * (Math.sin(s * Math.PI * 0.9) * 0.045 - s * s * 0.045); v.z = s * len; });
    add(finger(0.24 * k, 0.066 * k, -1).translate(0, -0.05 * k, 0.29 * k), b + 2, 1, (x, y, z) => smoothstep(0.36 * k, 0.43 * k, z));
    add(finger(0.235 * k, 0.056 * k, 1), b + 3, 1, (x, y, z) => smoothstep(0.08 * k, 0.15 * k, z));
  }
  // ---- eight legs, two pieces each
  for (let l = 0; l < 8; l++) {
    add(limb(LEG1, [[0, 0.04], [0.35, 0.066], [0.85, 0.058], [1, 0.036]], 10, 0.6), LEG + l * 2, 1);
    add(limb(LEG2, [[0, 0.042], [0.16, 0.052], [0.5, 0.04], [0.6, 0.026], [0.72, 0.03], [0.94, 0.008], [1, 0.003]], 10, 0.62, 0.02), LEG + l * 2 + 1, 1, (x, y, z) => smoothstep(0.38, 0.5, z));
    add(new THREE.SphereGeometry(0.04, 8, 6), LEG + l * 2 + 1, 2);
  }
  GEO = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))); GEO.computeBoundingSphere(); return GEO;
}
const COATS = [ // back, limbs, belly and joints, speckles, what grows on him
  ['#7c2316', '#93371f', '#b08259', '#d9ab7c', '#4e2a1c'],
  ['#333e40', '#4d5f60', '#a39a80', '#a9b6ae', '#23302f'],
];
function coat(i) {
  const c = COATS[i].map((h) => new THREE.Color(h));
  return std({ color: 0xffffff, roughness: 0.6, envMapIntensity: 0.55 }, {
    key: 'playCrab', caustics: 0.35, rim: 0.2, uniforms: { uBack: { value: c[0] }, uLimb: { value: c[1] }, uSoft: { value: c[2] }, uDot: { value: c[3] }, uOld: { value: c[4] } },
    vertexHead: 'attribute vec2 aKind; varying vec2 vKind; varying vec3 vP;', vertexTransform: 'vKind = aKind; vP = position + vec3(skinIndex.x * 1.7, 0.0, 0.0);',
    // an old shell: blotched, grown over in the hollows, grainy like orange peel, worn pale where it rubs
    fragHead: /* glsl */ `uniform vec3 uBack; uniform vec3 uLimb; uniform vec3 uSoft; uniform vec3 uDot; uniform vec3 uOld; varying vec2 vKind; varying vec3 vP; float cEye, cPup, cGr;
      float crabGrain(vec3 q){ return (vnoise(q.xy * 74.0) + vnoise(q.yz * 74.0 + 5.3) + vnoise(q.zx * 74.0 + 9.1)) * 0.3333; }`,
    fragDiffuse: /* glsl */ `{
      cEye = step(2.5, vKind.x); cPup = 0.0; vec3 q = vP; float n = fbm2(q.xz * 7.0 + q.y * 5.0), n2 = fbm2(q.xz * 19.0 - q.y * 14.0 + 3.7), m = vnoise(q.xz * 26.0 + q.y * 31.0); vec2 vo = voronoi3(q * 24.0);
      cGr = cEye > 0.5 ? 0.0 : crabGrain(q); float hard = smoothstep(1.8, 1.2, vKind.x);
      vec3 c = mix(uBack, uLimb, clamp(vKind.x, 0.0, 1.0)); c = mix(c, uOld, smoothstep(0.42, 0.7, n2) * 0.7); c *= 0.62 + 0.75 * n; c = mix(c, uDot, smoothstep(0.2, 0.1, vo.x) * smoothstep(0.46, 0.62, n) * 0.6);
      c = mix(c, uDot * 0.8, smoothstep(0.62, 0.8, n) * smoothstep(0.5, 0.7, cGr) * 0.35); c *= 0.8 + 0.4 * cGr;
      c = mix(c, uSoft * (0.66 + 0.45 * m), 1.0 - hard); c = mix(c, vec3(0.035, 0.022, 0.02), clamp(vKind.y, 0.0, 1.0) * 0.9);
      if (cEye > 0.5) { vec3 d = normalize(vec3(q.x - floor(q.x / 1.7 + 0.5) * 1.7, q.y / 1.12, q.z)); float a = acos(clamp(d.z, -1.0, 1.0)); cPup = smoothstep(0.66, 0.6, a); vec3 e = mix(vec3(0.72, 0.5, 0.2), vec3(0.2, 0.13, 0.08), smoothstep(0.85, 1.3, a)); e *= 0.8 + 0.4 * vnoise(vec2(atan(d.y, d.x) * 9.0, a * 14.0)); c = mix(e, vec3(0.004), cPup); }
      diffuseColor.rgb = c;
    }`,
    fragRoughness: 'roughnessFactor = mix(0.5 + 0.22 * cGr - 0.12 * vKind.y, 0.08, cEye);',
    fragNormal: 'if (cEye < 0.5) { vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); float h = cGr * 0.012; vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1); vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); normal = normalize(abs(det) * normal - g * smoothstep(9.0, 3.0, length(vViewPosition))); }',
    fragEmissive: '{ vec3 Ve = normalize(cameraPosition - vWPos), Hl = normalize(Ve + vec3(0.2, 0.8, 0.0)); totalEmissiveRadiance += diffuseColor.rgb * (0.07 + 0.16 * cEye) * (0.25 + 0.75 * uDay) + cEye * vec3(0.9, 0.95, 0.95) * smoothstep(0.978, 0.99, dot(normalize(vWNrm), Hl)) * 0.7; }',
  });
}

// ---------------------------------------------------------------- him
export class NervousCrab {
  constructor(i) {
    this.i = i; this.node = new THREE.Group(); this.node.name = `crabs:${i}`; this.node.rotation.order = 'YXZ';
    this.bones = Array.from({ length: BONES }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; this.node.add(b); return b; });
    const m = this.mesh = new THREE.SkinnedMesh(crabGeometry(), coat(i)); this.node.add(m);
    m.bind(new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    m.frustumCulled = false; m.userData.shadowDone = true; m.userData.shadowCast = 0; m.castShadow = false; m.receiveShadow = true;
    this.t = i * 3.3; this.mode = 'ride'; this.nerve = 0; this.cover = 0; this.look = null; this.scr = 0; this.scrT = 0; this.speed = 0; this.blink = 0; this.blinkT = 1 + i; this.peep = 0; this.ph = 0; this.hug = 0; this.dome = 0;
    this.n = 0; this.cov = 0; this.gaze = V(0, 0.2, 1); this.lift = 0; this.tilt = V(); this.tv = V(); this.push = V(); // (tilt: how far he is thrown about by his mount, a spring)
    this.wr = [V(), V()]; this.cd = [V(0, 0, 1), V(0, 0, 1)]; this.open = [0.2, 0.2]; this.sd = [V(0, 1, 0), V(0, 1, 0)]; this.sl = [0.2, 0.2]; this.feet = Array.from({ length: 8 }, () => V());
    this.bones.forEach((b) => b.updateMatrix()); this.update(1 / 60);
  }
  scream(sec = 0.7) { this.scr = 1; this.scrT = sec; }

  // one piece: where its joint is, which way it lies, which way is up for it
  put(b, at, dir, up, sx = 1, sy = 1, sz = 1) {
    _z.copy(dir).normalize(); _x.crossVectors(up, _z); if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0); _x.normalize(); _y.crossVectors(_z, _x);
    this.bones[b].matrix.makeBasis(_x.multiplyScalar(sx), _y.multiplyScalar(sy), _z.multiplyScalar(sz)).setPosition(at); this.bones[b].matrixWorldNeedsUpdate = true;
  }
  // the joint between two pieces, bent toward `pole`. Moves `to` in if it is out of reach
  knee(a, to, l1, l2, pole, out) {
    _c.subVectors(to, a); let d = _c.length(); const most = (l1 + l2) * 0.985; if (d > most) { to.copy(a).addScaledVector(_c, most / d); d = most; } _c.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); _d.copy(pole).addScaledVector(_c, -pole.dot(_c)).normalize();
    return out.copy(a).addScaledVector(_c, x).addScaledVector(_d, h);
  }

  update(dt) {
    dt = Math.min(dt, 0.05); this.t += dt; const t = this.t, M = this.mode, loose = M === 'fall' || M === 'run';
    this.n = damp(this.n, this.nerve, 7, dt); this.cov = damp(this.cov, this.cover, 13, dt); this.scrT -= dt; this.scr = damp(this.scr, this.scrT > 0 ? 1 : 0, 14, dt);
    const n = this.n, c = this.cov, sc = loose ? 1 : this.scr, low = loose ? 0 : smoothstep(0.25, 0.95, n), shake = smoothstep(0.45, 1, n) * (loose ? 0.3 : 1) + sc * 0.5;
    // thrown about: a spring toward where his mount has pushed him
    for (const k of ['x', 'y', 'z']) { this.tv[k] += ((this.push[k] - this.tilt[k]) * 120 - this.tv[k] * 13) * dt; this.tilt[k] += this.tv[k] * dt; }
    const jx = Math.sin(t * 61) * 0.012 * shake, jy = Math.sin(t * 53 + 1) * 0.01 * shake, jz = Math.sin(t * 47 + 2) * 0.01 * shake;
    const walk = M === 'run' || M === 'walk' ? 1 : 0; this.ph += dt * (M === 'run' ? 5.4 : clamp(this.speed * 2.6, 0, 5));
    // ---- the body
    const h = lerp(HIGH, 0.19, low) + (loose ? 0.06 : 0) + Math.sin(t * 1.9) * 0.008 * (1 - low) + walk * Math.abs(Math.sin(this.ph * Math.PI * 2)) * 0.03 + this.lift; _p.set(jx + this.tilt.x * 0.1, h + jy, jz + this.tilt.z * 0.08);
    _e.set(-0.06 + 0.12 * sc + this.tilt.z * 0.35 - c * 0.12, 0, -this.tilt.x * 0.4 + walk * Math.sin(this.ph * Math.PI * 2) * 0.09 + (M === 'wave' ? 0.06 * Math.sin(t * 8) : 0)); _q.setFromEuler(_e); _m.compose(_p, _q, _a.set(1, 1, 1)); this.bones[BODY].matrix.copy(_m); this.bones[BODY].matrixWorldNeedsUpdate = true;
    const B = _m.clone ? (this.bm ||= new THREE.Matrix4()).copy(_m) : _m, on = (x, y, z, v) => v.set(x, y, z).applyMatrix4(B);
    // ---- eyes: out on their stalks when he is alarmed, down in their slots when he would rather not know
    this.blinkT -= dt; if (this.blinkT < 0) { this.blinkT = 0.8 + Math.random() * (3.2 - 2 * n); this.blink = 1; } this.blink = Math.max(0, this.blink - dt * 6); const wink = Math.sin(this.blink * Math.PI);
    if (this.look) { _a.copy(this.look); this.node.worldToLocal(_a).sub(_p).normalize(); } else _a.set(Math.sin(t * (0.9 + n * 2)) * 0.8 + Math.sin(t * 2.3) * 0.3, 0.12 + 0.2 * Math.sin(t * 0.7), 1).normalize();
    this.gaze.lerp(_a, 1 - Math.exp(-12 * dt)).normalize();
    for (const i of [0, 1]) {
      const q = i ? -1 : 1, one = n > 0.55 ? Math.sin(t * 5 + i * 2.4) * 0.5 + 0.5 : 0; // (each eye has its own opinion)
      let len = loose ? 0.36 : lerp(lerp(0.2, 0.27, smoothstep(0.1, 0.4, n)), 0.09, smoothstep(0.55, 0.95, n) * (0.7 + 0.3 * one)); len = lerp(len, 0.05, Math.max(c * (1 - 0.7 * this.peep * i), wink * 0.8)); len = lerp(len, 0.3, sc * (1 - c)); this.sl[i] = damp(this.sl[i], len, 14, dt);
      _b.set(q * (0.2 + 0.16 * sc) + this.gaze.x * 0.42, 1, 0.18 + this.gaze.z * 0.3 + (loose ? Math.sin(t * 17 + i * 2) * 0.35 : 0)); if (loose) _b.x += Math.sin(t * 14 + i * 3) * 0.35; _b.z += c * 0.6 + wink * 0.8; this.sd[i].lerp(_b.normalize(), 1 - Math.exp(-15 * dt)).normalize();
      on(q * 0.155, 0.12, 0.3, _a); _b.copy(this.sd[i]).applyQuaternion(_q);
      // (the stalk is drawn along y: y is its long way)
      _z.set(0, 0, 1).applyQuaternion(_q); _y.copy(_b); _x.crossVectors(_y, _z).normalize(); _z.crossVectors(_x, _y); this.bones[STALK + i * 2].matrix.makeBasis(_x, _y.multiplyScalar(this.sl[i]), _z).setPosition(_a); this.bones[STALK + i * 2].matrixWorldNeedsUpdate = true;
      _t.copy(_a).addScaledVector(_b, this.sl[i] + 0.045); const roll = loose ? Math.sin(t * 19 + i) * 0.6 : 0; _a.copy(this.gaze); _a.x += roll + q * 0.12; _a.y += roll * 0.5; this.put(STALK + 1 + i * 2, _t, _a, _b);
      // mouth: open when he screams, muttering when he is worried
      const o = Math.max(sc, smoothstep(0.35, 0.7, n) * 0.25 * Math.max(0, Math.sin(t * 13))); on(0, 0, 0.352, _a); _b.set(q * o * 0.9, -o * 0.3, 1).applyQuaternion(_q); this.put(MOUTH + i, _a, _b, _y.set(q * o * 0.6, 1, 0).applyQuaternion(_q));
    }
    // ---- claws
    const flail = loose ? 1 : 0;
    for (const i of [0, 1]) {
      const q = i ? -1 : 1, W = this.wr[i], D = this.cd[i], grip = smoothstep(0.15, 0.5, n) * (1 - flail);
      // folded before him, then holding on, then before his eyes, then up in the air
      _a.set(q * 0.25, -0.03 + 0.012 * Math.sin(t * 2.2 + i * 2), 0.51); _b.set(-q * 0.75, -0.1, 0.55); let op = 0.16 + 0.1 * Math.max(0, Math.sin(t * 1.3 + i * 2));
      _a.lerp(_c.set(q * 0.5, -0.17 + 0.05 * low, 0.42), grip); _b.lerp(_c.set(q * 0.35, -0.85, 0.35), grip); op = lerp(op, 0.5 - 0.35 * low, grip);
      const cc = c * (1 - (i ? this.peep : 0) * 0.55); _a.lerp(_c.set(q * 0.2, 0.17, 0.52), cc); _b.lerp(_c.set(-q * 0.3, 1, -0.3), cc); op = lerp(op, 0.1, cc);
      const up = Math.max(sc * (1 - c) * (flail || i || n > 0.8 ? 1 : 0.25), M === 'wave' && i ? 1 : 0); _a.lerp(_c.set(q * 0.5 + Math.sin(t * 21 + i * 2.2) * 0.05 * sc, 0.2 + Math.sin(t * 17 + i * 3) * 0.05 * sc, 0.33), up); _b.lerp(_c.set(q * 0.35 + Math.sin(t * (M === 'wave' ? 8 : 19) + i * 2) * (M === 'wave' ? 0.7 : 0.45), 1, 0.15), up); op = lerp(op, 0.35 + 0.35 * Math.sin(t * 26 + i * 2), up * sc);
      if (this.hug > 0.01) { _a.lerp(_c.set(q * 0.42, -0.2, 0.4), this.hug); _b.lerp(_c.set(q * 0.1, -1, 0.1), this.hug); }
      const quick = 1 - Math.exp(-(c > 0.1 || sc > 0.1 ? 20 : 9) * dt); W.lerp(_a, quick); D.lerp(_b.normalize(), quick).normalize(); this.open[i] = damp(this.open[i], op, 18, dt);
      const S = on(q * 0.3, -0.03, 0.27, (this.sh ||= [V(), V()])[i]), w = _t.copy(W).applyMatrix4(B), pole = (this.pl ||= V()).set(q * 1, 0.25, -0.1).applyQuaternion(_q), K = this.knee(S, w, UP1, UP2, pole, (this.kn ||= V())), b = ARM + i * 4;
      this.put(b, S, _a.subVectors(K, S), pole); this.put(b + 1, K, _a.subVectors(w, K), pole);
      const dir = (this.cdw ||= V()).copy(D).applyQuaternion(_q), top = (this.ctw ||= V()).set(0, 0.35, 1).applyQuaternion(_q); if (Math.abs(dir.y) < 0.6) top.set(0, 1, 0).applyQuaternion(_q); this.put(b + 2, w, dir, top);
      // the finger that moves is hinged at the end of the palm
      const kk = i ? 1.22 : 1; _m.copy(this.bones[b + 2].matrix); _a.set(0, 0.052 * kk, 0.285 * kk).applyMatrix4(_m); _b.set(0, Math.sin(this.open[i]), Math.cos(this.open[i])).transformDirection(_m); _c.set(0, 1, 0).transformDirection(_m); (this.tp ||= V()).copy(_a); (this.td ||= V()).copy(_b); this.put(b + 3, this.tp, this.td, _c);
    }
    // ---- legs
    for (let l = 0; l < 8; l++) {
      const q = l < 4 ? 1 : -1, k = l % 4, F = this.feet[l], fan = 0.5 - k * 0.42, r = 0.62 + low * 0.1 + (k === 0 || k === 3 ? 0 : 0.05); let y = 0, sx = 0, sz = 0;
      if (M === 'fall') { y = 0.2 + 0.2 * Math.sin(t * 23 + l * 1.7); sx = 0.12 * Math.sin(t * 19 + l * 2.1); sz = 0.14 * Math.sin(t * 21 + l); }
      else if (walk) { const f = this.ph + (((k + (q > 0 ? 0 : 1)) % 2) * 0.5 + k * 0.06), u = ((f % 1) + 1) % 1; y = u < 0.45 ? Math.sin((u / 0.45) * Math.PI) * 0.11 : 0; const st = u < 0.45 ? lerp(-1, 1, u / 0.45) : lerp(1, -1, (u - 0.45) / 0.55); sx = st * 0.13; } // (sideways, as it should be)
      else if (l === ((Math.floor(t * 0.7) * 3) % 8) && n < 0.5) y = 0.05 * Math.max(0, Math.sin(t * 6)); // (a foot that cannot keep still)
      _a.set(q * (0.3 + Math.cos(fan) * r * 0.78) + sx + jx * 2, y + 0.004, 0.02 + Math.sin(fan) * r * 0.95 + sz); _a.y -= this.dome * (_a.x * _a.x + _a.z * _a.z); if (dt < 0.049) F.lerp(_a, 1 - Math.exp(-26 * dt)); else F.copy(_a);
      const S = on(q * 0.36, -0.05, 0.17 - k * 0.125, (this.lr ||= V())), to = (this.lt ||= V()).copy(F), pole = (this.lp ||= V()).set(q * 0.35, 1, 0), K = this.knee(S, to, LEG1, LEG2, pole, (this.lk ||= V())), b = LEG + l * 2;
      this.put(b, S, _a.subVectors(K, S), pole); this.put(b + 1, K, _a.subVectors(to, K), pole);
    }
  }
}
