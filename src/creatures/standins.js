// The four wheeler with its rider, and the skimboarders. The bodies come from tools/blender/beachfolk.py (beachfolk.glb, in meters); how they
// move is worked out here, as a pure function of the start words and the shared time, so that two windows always see the same.
//   new FourWheeler(scene, { scale })   load(tier)   start({ seed, t0, from, to, speed })   swerve({ t, side, amount })   update(dt, time, camera)   stop()   dispose()
//       .state { active, pos, dir, speed, hitRadius, wheels: [{ x, z, width, onGround }] } (front left, front right, rear left, rear right)
//   new Skimboarders(scene, { scale })  load(tier)   start({ seed, t0, x, z, dir, count, gap, apart }) (seconds and units between two of them)   swerve(i, { t, side, amount })   update   stop   dispose
//       .state[i] { active, phase, pos, dir, speed, hitRadius }, phase: walk, ready, run, drop, skim, off, lift, leave
// scale: world units in a meter. Everything that comes back is in world units.
import * as THREE from 'three';
import { Assets } from '../core/assets.js';
import { patchMaterial, U } from '../core/shared.js';
import { beachY } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { WB } from '../world/skyfx.js';
import { clamp, lerp, smoothstep, mulberry32 } from '../core/util.js';
import { WALK, RUN, STEP, FROM, travel } from './skimRun.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2, UP = V3(0, 1, 0);

// ------------------------------------------------------------------ what they are made of
// One material for each body: the colors sit in the mesh, sharp lines (stripes, seams, lashes, brows) are drawn from the place at rest
const looks = [], LAMP = { value: new THREE.Color(1, 1, 1) }; // (what makes a lamp's light warm in the picture, whatever the camera does to the dusk: it came out mint green)
function coat(o = {}) {
  const c = (h) => ({ value: new THREE.Color(h) });
  const u = { uCloth: c(o.cloth || 0xffffff), uTrim: c(o.trim || 0xffffff), uSecond: c(o.second || 0x000000), uBrow: c(o.brow || 0x2a1a10), uSkin: c(o.skin || 0xc48d6a), uWear: { value: o.wear || 0 }, uTall: { value: o.tall || 1 }, uFade: { value: 1 }, uLamp: { value: 0 }, uLampCol: LAMP, uBrake: { value: 0 }, uWet: { value: 0 } };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, vertexColors: true, side: o.both ? THREE.DoubleSide : THREE.FrontSide });
  patchMaterial(m, {
    key: 'beachfolk', caustics: 0, rim: 0.03, // (a trace of the sky along their edges: with more they were cut out with a white line)
     uniforms: u, defines: { USE_UV: '' },
    fragHead: 'uniform vec3 uCloth, uTrim, uSecond, uBrow, uSkin; uniform vec3 uLampCol; uniform float uWear, uTall, uFade, uLamp, uBrake, uWet; float bfK = 0.0;',
    fragDiffuse: `{
      diffuseColor.rgb = pow(diffuseColor.rgb, vec3(2.2)); bfK = floor(vUv.y + 0.5);
      if (uFade < 0.999 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > uFade) discard;
      if (bfK < 8.0) {
        vec3 q = vObj / uTall; float ax = abs(q.x), y = q.y, sh = 0.35 + 0.65 * smoothstep(0.0, 0.6, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
        // (the shirt is a skin of its own over the body, and where the two went through each other its collar and its hem were torn, worst on Low: both
        // are a line now. Above the collar all is skin, below it all is shirt, and it ends where the waistband begins)
        if (uWear > 0.5 && uWear < 2.5 && (bfK == 2.0 || bfK == 0.0) && ax < 0.2 && y > 1.2 && y < 1.56) {
          bool out_ = length(vec2(q.x, q.z + 0.03)) < 0.086 && y > mix(1.466, 1.494, smoothstep(0.03, -0.07, q.z));
          if (bfK == 2.0 && out_) { diffuseColor.rgb = uSkin * 0.6; bfK = 0.0; }
          else
if (bfK == 0.0 && !out_) diffuseColor.rgb = (ax > 0.150 + 0.22 * clamp(1.40 - y, 0.0, 0.25)) == (uWear > 1.5) ? uCloth : uSecond;
        }
        if (bfK == 2.0 && uWear > 1.5 && y < 1.03) discard;
        if (bfK == 1.0 && uWear < 2.5) { // swim shorts: a light stripe down the side, a waistband with its cord, a line round the hem
          float st = smoothstep(0.034, 0.031, abs(q.z + 0.004)) * step(0.1, ax) * step(y, 1.03);
          diffuseColor.rgb = mix(diffuseColor.rgb, uTrim * 0.8, max(st, smoothstep(0.004, 0.003, abs(y - 0.632))));
          diffuseColor.rgb = mix(diffuseColor.rgb, uSecond, smoothstep(1.03, 1.032, y));
          diffuseColor.rgb = mix(diffuseColor.rgb, uTrim * 0.85, smoothstep(0.004, 0.003, abs(ax - 0.010 - 0.35 * max(0.0, 1.036 - y) * 0.5)) * step(0.06, q.z) * step(0.985, y) * step(y, 1.05));
        } else if (bfK == 2.0 && uWear < 2.5) { // a rash guard: sleeves of another color, a pale seam between
          // (where a raised arm pulls the skin long under the shoulder the seam stays a seam: it was drawn out there into an orange wedge)
          float e = ax - 0.150 - 0.22 * clamp(1.40 - y, 0.0, 0.25), ew = min(0.001, fwidth(e)), es = clamp(2.2 * length(vec2(dFdx(e), dFdy(e))) * uTall / max(1e-6, max(length(dFdx(vViewPosition)), length(dFdy(vViewPosition)))), 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, (uWear < 1.5 ? uSecond : uCloth) * (0.6 + 0.4 * sh), smoothstep(-ew, ew, e));
          diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, smoothstep(0.0055, 0.0045, abs(e) / max(es, 0.05)));
        } else if (bfK == 0.0 && y > 1.6 && q.z > 0.03) {
          float br = abs(y - 1.7065 - 0.0045 * smoothstep(0.012, 0.034, ax) + 0.006 * smoothstep(0.038, 0.054, ax));
          diffuseColor.rgb = mix(diffuseColor.rgb, uBrow, 0.8 * smoothstep(0.0048, 0.0022, br) * smoothstep(0.010, 0.016, ax) * smoothstep(0.055, 0.047, ax));
          float lid = length(vec2((ax - 0.0312) / 1.45, (y - 1.6805) / 0.62)) - 0.0092;
          diffuseColor.rgb = mix(diffuseColor.rgb, uBrow * 0.35, 0.85 * smoothstep(0.0022, 0.0008, abs(lid)) * step(1.6815, y));
        }
        diffuseColor.rgb *= 1.0 - 0.35 * uWet * smoothstep(0.5, 0.2, y); // (wet to the knee)
      } else if (bfK == 16.0) { // rubber that drives on a beach all day: grey, with sand in the tread
        float r = length(vObj.yz), n = 0.5 + 0.5 * sin(vObj.x * 90.0 + sin(vObj.y * 71.0) * 2.0) * sin(vObj.z * 83.0);
        diffuseColor.rgb = mix(diffuseColor.rgb + 0.022, vec3(0.40, 0.32, 0.23), (0.10 + 0.42 * smoothstep(0.297, 0.285, r) * smoothstep(0.24, 0.285, r)) * (0.45 + 0.55 * n));
      } else if (bfK == 11.0 || bfK == 10.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.34, 0.25), 0.16 * smoothstep(0.75, 0.35, vObj.y)); // (dust, more of it low down)
    }`,
    fragRoughness: 'roughnessFactor = vUv.x; if (uWet > 0.0 && bfK < 8.0) roughnessFactor = mix(roughnessFactor, 0.3, uWet * smoothstep(0.5, 0.2, vObj.y / uTall));',
    // the lamps: the glass of the headlights glows with a hot heart, the red ones a little, and brighter when it brakes
    fragEmissive: `if (bfK == 13.0) { vec2 lc = vec2(abs(vObj.x) - 0.165, vObj.y - 0.735); totalEmissiveRadiance += uLamp * uLampCol * mix(vec3(1.5, 1.2, 0.75), vec3(9.0, 8.2, 6.4), smoothstep(0.055, 0.0, length(lc))); }
      if (bfK == 14.0) totalEmissiveRadiance += vec3(1.5, 0.03, 0.015) * (0.12 + uLamp * 0.9 + uBrake * 2.2);`,
  });
  m.userData.u = u; looks.push(m); return m;
}
const tint = (g) => { const a = g.attributes; if (!a.color && a._tint) { g.setAttribute('color', a._tint); g.deleteAttribute('_tint'); } return g; };
const dress = (o, cast = 1) => { o.frustumCulled = false; o.castShadow = cast > 0; o.receiveShadow = true; o.userData.shadowDone = true; o.userData.shadowCast = cast; return o; };

// The dark where something meets the sand: up to four spots (x, z, radius, how dark) and one long soft one under all of it (half width, half
// length, how dark), laid over the ripples of the beach. The sun's own shadow is only drawn near her, and on Low not at all
class Under {
  constructor(parent, w, l) {
    this.w = w; this.l = l; const g = new THREE.PlaneGeometry(w, l, 12, 14); g.rotateX(-Math.PI / 2); this.u = { uS: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0.1, 0)) }, uB: { value: new THREE.Vector4(1, 1, 0, 0) } };
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: this.u,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec4 uS[4], uB; varying vec2 vP;
        void main(){ float k = 1.0; for (int i = 0; i < 4; i++) { float d = length(vP - uS[i].xy) / uS[i].z; k *= 1.0 - uS[i].w * pow(max(0.0, 1.0 - d), 1.4); }
          vec2 q = max(abs(vP) - uB.xy * 0.55, 0.0) / (uB.xy * 0.75); k *= 1.0 - uB.z * smoothstep(1.0, 0.0, length(q)); gl_FragColor = vec4(0.0, 0.006, 0.014, 1.0 - k); }` });
    m.userData.decal = true; this.mesh = new THREE.Mesh(g, m); this.mesh.renderOrder = 2; this.mesh.frustumCulled = false; this.mesh.userData.shadowDone = true; this.mesh.visible = false; parent.add(this.mesh);
  }
  lay(x, y, z, yaw, S) {
    const m = this.mesh, p = m.geometry.attributes.position, c = Math.cos(yaw), s = Math.sin(yaw); m.position.set(x, y, z); m.rotation.y = yaw; m.scale.setScalar(S); m.visible = true;
    for (let i = 0; i < p.count; i++) { const a = p.getX(i) * S, b = p.getZ(i) * S; p.setY(i, (beachY(x + a * c + b * s, z - a * s + b * c) - y) / S + 0.008); }
    p.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ a body with nineteen bones
// The rest pose stands on y = 0 and looks along +z, her left is +x, the arms 38 degrees out. Every bone is unturned at rest.
// Hands and feet are put where they belong and the limbs follow (two bones and a joint that points somewhere): nothing slides
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _a = V3(), _b = V3(), _c = V3(), _d = V3(), _s = V3(), _t = V3(), _u = V3(), _e = new THREE.Euler();
const frame = (d, s, out) => { _c.copy(s).addScaledVector(d, -s.dot(d)).normalize(); _d.crossVectors(d, _c); return out.setFromRotationMatrix(_m.makeBasis(d, _c, _d)); };

class Folk {
  constructor(gltf, name, low, mat) {
    this.root = new THREE.Group(); this.root.name = 'folk:' + name; this.name = name;
    const S = gltf.scene, mesh = S.getObjectByName(name + (low ? '_low' : '')), hips = S.getObjectByName(name + '_hips');
    this.mesh = dress(mesh); tint(mesh.geometry); mesh.material = mat; this.root.add(hips, mesh);
    this.b = {}; for (const n of ['hips', 'spine', 'chest', 'neck', 'head', 'tail', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'toesL', 'thighR', 'shinR', 'footR', 'toesR']) this.b[n] = S.getObjectByName(name + '_' + n) || hips.getObjectByName(name + '_' + n);
    const B = this.b, at = (n) => B[n].position; this.hip0 = at('hips').clone();
    this.limb = {};
    for (const s of ['L', 'R']) {
      const arm = [at('fore' + s).length(), at('hand' + s).length()], leg = [at('shin' + s).length(), at('foot' + s).length()];
      const rest = (d, side) => frame(d.clone().normalize(), side, new THREE.Quaternion()).invert();
      this.limb['arm' + s] = { up: 'arm' + s, lo: 'fore' + s, end: 'hand' + s, par: 'chest', len: arm, r0: rest(at('fore' + s), V3(0, 0, -1)), r1: rest(at('hand' + s), V3(0, 0, -1)) };
      this.limb['leg' + s] = { up: 'thigh' + s, lo: 'shin' + s, end: 'foot' + s, par: 'hips', len: leg, r0: rest(at('shin' + s), V3(0, 0, 1)), r1: rest(at('foot' + s), V3(0, 0, 1)) };
    }
    this.ankle = at('footL').length() ? hips.position.y + at('thighL').y + at('shinL').y + at('footL').y : 0.085; // (how high the ankle is when the sole is flat)
    this.ball = at('toesL').clone(); // (from the ankle to the ball of the foot)
    this.w = {}; for (const n of ['chest', 'hips']) this.w[n] = { q: new THREE.Quaternion(), p: V3() };
  }
  // place and turn of the hips, and the bend of the back: pitch forward, yaw to her left, roll to her right
  trunk(x, y, z, yaw, pitch, roll, bp, by, br, hy, hp) {
    const B = this.b;
    B.hips.position.set(x, y, z); B.hips.quaternion.setFromEuler(_e.set(pitch, yaw, roll, 'YXZ'));
    B.spine.quaternion.setFromEuler(_e.set(bp * 0.5, by * 0.45, br * 0.5, 'YXZ')); B.chest.quaternion.setFromEuler(_e.set(bp * 0.5, by * 0.55, br * 0.5, 'YXZ'));
    B.neck.quaternion.setFromEuler(_e.set(hp * 0.4, hy * 0.4, 0, 'YXZ')); B.head.quaternion.setFromEuler(_e.set(hp * 0.6, hy * 0.6, 0, 'YXZ'));
    const H = this.w.hips, C = this.w.chest;
    H.p.copy(B.hips.position); H.q.copy(B.hips.quaternion);
    C.p.copy(B.spine.position).applyQuaternion(H.q).add(H.p); C.q.copy(H.q).multiply(B.spine.quaternion);
    C.p.add(_a.copy(B.chest.position).applyQuaternion(C.q)); C.q.multiply(B.chest.quaternion);
  }
  // end: where the wrist or ankle goes, pole: where the elbow or knee points (both as this body sees the world). Gives the turn of the lower bone
  reach(k, end, pole, out) {
    const L = this.limb[k], W = this.w[L.par], B = this.b, [a, b] = L.len;
    const o = _a.copy(B[L.up].position).applyQuaternion(W.q).add(W.p);
    const t = _t.copy(end).sub(o); const D = clamp(t.length(), Math.abs(a - b) + 0.02, (a + b) * 0.9985); t.normalize();
    const s = _s.copy(pole).addScaledVector(t, -pole.dot(t)); if (s.lengthSq() < 1e-6) s.set(0, 0, 1).addScaledVector(t, -t.z); s.normalize();
    const ca = clamp((a * a + D * D - b * b) / (2 * a * D), -1, 1), sa = Math.sqrt(1 - ca * ca);
    const u = _u.copy(t).multiplyScalar(ca).addScaledVector(s, sa).normalize(); const joint = _b.copy(o).addScaledVector(u, a);
    const f = V.f.copy(o).addScaledVector(t, D).sub(joint).normalize();
    // (the joint's side is the same for both bones: across the plane they bend in)
    const hinge = V.h.crossVectors(t, s).normalize();
    frame(u, V.s.crossVectors(hinge, u), _q).multiply(L.r0); frame(f, V.s.crossVectors(hinge, f), _q2).multiply(L.r1);
    B[L.up].quaternion.copy(V.q.copy(W.q).invert()).multiply(_q);
    B[L.lo].quaternion.copy(_q).invert().multiply(_q2);
    return (out || V.g).copy(_q2);
  }
  // a foot with its ball at (x, y, z), heel lifted by pitch, toes turned out by yaw. The toes stay flat as long as the ball is down
  foot(s, x, y, z, pitch, yaw, kneeOut = 0.08, floor = 0) {
    const S = s === 'L' ? 1 : -1, q = V.fq.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ'));
    const an = V.an.set(-this.ball.x * S, -this.ball.y, -this.ball.z).applyQuaternion(q); an.x += x; an.y += y + this.ball.y + this.ankle; an.z += z;
    this.reach('leg' + s, an, V.pole.set(Math.sin(yaw) + kneeOut * S * Math.cos(yaw), 0.15, Math.cos(yaw) - kneeOut * S * Math.sin(yaw)), V.lo);
    this.b['foot' + s].quaternion.copy(V.lo).invert().multiply(q);
    this.b['toes' + s].quaternion.setFromEuler(_e.set(pitch > 0 ? -pitch * (0.85 - 0.6 * floor) : 0, 0, 0));
  }
  hand(s, x, y, z, px, py, pz, turn = 0) { this.reach('arm' + s, V.an.set(x, y, z), V.pole.set(px, py, pz)); this.b['hand' + s].quaternion.setFromEuler(_e.set(turn, 0, 0)); }
}
const V = { f: V3(), h: V3(), s: V3(), q: new THREE.Quaternion(), g: new THREE.Quaternion(), fq: new THREE.Quaternion(), an: V3(), pole: V3(), lo: new THREE.Quaternion() };

// ------------------------------------------------------------------ the four wheeler
const HALF_BASE = 0.64, HALF_TRACK = 0.47, R_ROLL = 0.305, WIDE = 0.25;
const CORNER = [[HALF_TRACK, HALF_BASE], [-HALF_TRACK, HALF_BASE], [HALF_TRACK, -HALF_BASE], [-HALF_TRACK, -HALF_BASE]];
const _w = [0, 0, 0, 0];

// The glare of the two headlights and the light that hangs in the damp air before them: flat pieces that always face the lens
function shine() {
  const P = [], C = [], K = [], T = [];
  for (const kind of [0, 1]) for (const s of [1, -1]) { const b = P.length / 3; for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(s * 0.165, 0.735, 0.99); C.push(x, kind ? y : y * 2 - 1); K.push(kind); } T.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('corner', new THREE.Float32BufferAttribute(C, 2)); g.setAttribute('kind', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(T);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { uK: { value: 0 }, uLampCol: LAMP },
    vertexShader: `attribute vec2 corner; attribute float kind; varying vec2 vC; varying float vKind, vA;
      void main() {
        vC = corner; vKind = kind; vec4 p = modelViewMatrix * vec4(position, 1.0); vec3 ax = normalize((modelViewMatrix * vec4(0.0, -0.05, 1.0, 0.0)).xyz), to = normalize(-p.xyz); float face = dot(ax, to), far = length(p.xyz);
        if (kind < 0.5) { p.xy += corner * (0.55 + far * 0.055) * smoothstep(-0.05, 0.7, face); p.xyz += to * min(0.5, far * 0.2); vA = smoothstep(-0.05, 0.85, face) * (0.55 + 0.45 * smoothstep(4.0, 30.0, far)); }
        else { p.xyz += ax * corner.y * 15.0; // (looked at from in front it is hardly there: it lay over the whole machine and its driver like a fog)
          p.xyz += normalize(cross(ax, normalize(-p.xyz)) + 1e-4) * corner.x * mix(0.2, 2.5, corner.y); vA = (1.0 - abs(face) * 0.94) * smoothstep(1.0, 5.0, length(p.xyz)); }
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `uniform float uK; uniform vec3 uLampCol; varying vec2 vC; varying float vKind, vA;
      void main() { float a; if (vKind < 0.5) { float d = length(vC); a = pow(max(0.0, 1.0 - d), 4.5) * 0.7 + smoothstep(0.16, 0.0, d) * 2.4; } else a = pow(1.0 - vC.y, 1.7) * pow(max(0.0, 1.0 - abs(vC.x)), 1.6) * 0.17 * smoothstep(0.0, 0.03, vC.y);
        gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * uLampCol * a * vA * uK, 1.0); }`,
  }));
  m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.userData.shadowDone = true; m.renderOrder = 6; return m;
}

export class FourWheeler {
  constructor(scene, opts = {}) {
    this.scale = opts.scale ?? 6.8; this.object = new THREE.Group(); this.object.name = 'fourwheeler'; this.object.visible = false; this.scene = scene; if (scene) scene.add(this.object);
    this.state = { active: false, pos: V3(), dir: V3(1, 0, 0), speed: 0, hitRadius: 1.1 * this.scale, wheels: CORNER.map(() => ({ x: 0, z: 0, width: WIDE * this.scale, onGround: false })) };
    this.go = null; this.side = null;
  }

  async load(tier = 'high') {
    const g = await Assets.model('beachfolk'), low = tier === 'low' ? '_low' : '', M = (n) => { const o = g.scene.getObjectByName(n + low); return dress(new THREE.Mesh(tint(o.geometry), this.mat)); };
    this.mat = coat({ wear: 0, both: true }); // (a wheel that rolls over the lens is dark inside, not gone)
    this.skin = coat({ wear: 3, tall: 1.79 / 1.8, cloth: 0x274a63 });
    this.body = new THREE.Group(); this.object.add(this.body); this.object.scale.setScalar(this.scale);
    this.body.add(M('machine')); this.shine = shine(); this.body.add(this.shine);
    this.stem = new THREE.Group(); this.stem.position.set(0, 0.88, 0.36); this.stem.rotation.x = -0.26; this.body.add(this.stem);
    this.bars = new THREE.Group(); this.stem.add(this.bars); const b = M('bars'); b.rotation.x = 0.26; this.bars.add(b);
    this.hubs = CORNER.map(([x, z]) => { const h = new THREE.Group(), w = M('wheel'); h.position.set(x, R_ROLL, z); if (x < 0) { const f = new THREE.Group(); f.rotation.y = Math.PI; f.add(w); h.add(f); } else h.add(w); h.userData.w = w; h.userData.s = x < 0 ? -1 : 1; this.object.add(h); return h; });
    this.under = new Under(this.scene, 2.2, 3.2); CORNER.forEach(([x, z], i) => this.under.u.uS.value[i].set(x, z, 0.36, 0.85)); this.under.u.uB.value.set(0.55, 0.95, 0.5, 0);
    this.rider = new Folk(g, 'd', !!low, this.skin); this.body.add(this.rider.root);
    this.grip = [V3(0.335, 1.089, 0.232), V3(-0.335, 1.089, 0.232)].map((p) => p.sub(this.stem.position));
  }

  start({ seed = 1, t0 = 0, from, to, speed } = {}) {
    const p = (v, d) => (Array.isArray(v) ? { x: v[0], z: v[v.length - 1] } : v || d), a = p(from, { x: -78, z: 28 }), b = p(to, { x: 78, z: 28 }), r = mulberry32((seed ^ 0x51ab3) >>> 0);
    const L = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / L, dz = (b.z - a.z) / L;
    this.go = { t0, a, L, dx, dz, v: speed || 3 * this.scale, w: [0.10 + 0.10 * r(), 0.4 + 0.25 * r(), r() * TAU, 0.05 + 0.05 * r(), 1.1 + 0.5 * r(), r() * TAU], look: r() * TAU };
    this.side = null; this.state.active = true; return this;
  }
  swerve({ t = 0, side = 1, amount = 1 } = {}) { this.side = { t, k: (side < 0 ? -1 : 1) * amount * 1.6 }; return this; }
  stop() { this.go = null; this.state.active = false; this.state.speed = 0; this.object.visible = false; if (this.under) this.under.mesh.visible = false; for (const w of this.state.wheels) w.onGround = false; return this; }

  // where it is at a time: along the line, and beside it (+ is to its right)
  path(time, o) {
    const g = this.go, t = time - g.t0, s = g.v * t, e = smoothstep(0, 0.12, s / g.L) * smoothstep(1, 0.88, s / g.L), w = g.w; o.s = s;
    let lat = (w[0] * Math.sin(t * w[1] + w[2]) + w[3] * Math.sin(t * w[4] + w[5])) * this.scale * e;
    if (this.side) { const q = time - this.side.t; lat += this.side.k * this.scale * smoothstep(0, 0.85, q) * smoothstep(3.1, 1.3, q); }
    o.x = g.a.x + g.dx * s - g.dz * lat; o.z = g.a.z + g.dz * s + g.dx * lat; return o;
  }

  update(dt, time) {
    const g = this.go, S = this.scale, st = this.state; if (!g || time < g.t0 || time > g.t0 + g.L / g.v) { if (st.active && g && time > g.t0) this.stop(); this.object.visible = false; if (this.under) this.under.mesh.visible = false; return; }
    const p = this.path(time, (this._p ||= {})), q = this.path(time - 0.12, (this._o ||= {})), n = this.path(time + 0.12, (this._n ||= {}));
    const vx = (n.x - q.x) / 0.24, vz = (n.z - q.z) / 0.24, v = Math.hypot(vx, vz) || 1, dx = vx / v, dz = vz / v;
    const y0 = Math.atan2(p.x - q.x, p.z - q.z), y1 = Math.atan2(n.x - p.x, n.z - p.z), bend = Math.atan2(Math.sin(y1 - y0), Math.cos(y1 - y0)) / 0.12; // (how fast it turns, + to its left)
    let mean = 0; CORNER.forEach(([cx, cz], i) => { const W = st.wheels[i]; W.x = p.x + (dz * cx + dx * cz) * S; W.z = p.z + (-dx * cx + dz * cz) * S; _w[i] = beachY(W.x, W.z); W.onGround = true; mean += _w[i] / 4; });
    st.active = true; st.pos.set(p.x, mean, p.z); st.dir.set(dx, 0, dz); st.speed = v;
    const o = this.object; o.visible = !!this.body; if (!this.body) return;
    o.position.set(p.x, mean - 0.035 * S, p.z); o.rotation.y = Math.atan2(dx, dz); // (the tires stand a little way in the sand)
    this.under.lay(p.x, mean, p.z, o.rotation.y, S);
    // the wheels follow the sand, the machine floats on them, leans out of a bend and trembles with its engine
    const h = _w.map((y) => clamp((y - mean) / S, -0.12, 0.12)), pitch = Math.atan2(h[2] + h[3] - h[0] - h[1], 4 * HALF_BASE), roll = Math.atan2(h[0] + h[2] - h[1] - h[3], 4 * HALF_TRACK);
    const bob = 0.012 * Math.sin(p.s * 1.7 / S * 2.1 + g.look) + 0.008 * Math.sin(p.s * 4.3 / S * 2.1), side = clamp(-bend * v / S * 0.02, -0.09, 0.09);
    this.body.position.y = bob + 0.0016 * Math.sin(time * 61); this.body.rotation.set(pitch * 0.85 + 0.012 * Math.sin(p.s * 2.9 / S + 1), 0, roll * 0.8 + side);
    // (by day the lamps are on too, but only the glass shows it)
    const dark = clamp(1 - U.uDay.value + U.uRain.value * 0.35, 0, 1); this.mat.userData.u.uLamp.value = 0.25 + 0.75 * dark; this.shine.material.uniforms.uK.value = dark; this.shine.visible = dark > 0.01; { const c = LAMP.value.setRGB(1 / WB.x, 1 / WB.y, 1 / WB.z), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; if (l > 0) c.multiplyScalar(1 / l); }
    const steer = clamp(bend * 1.28 * S / v * 1.4, -0.45, 0.45), spin = p.s / (R_ROLL * S);
    this.hubs.forEach((H, i) => { H.position.y = R_ROLL + h[i]; H.rotation.y = i < 2 ? steer : 0; H.userData.w.rotation.x = spin * H.userData.s; });
    this.bars.rotation.y = steer * 0.8;
    this.ride(time, steer, bob, side);
  }

  // seated, the knees round the tank, the hands on the grips. He sways against the bumps and looks along the tide line
  ride(time, steer, bob, side) {
    const R = this.rider, w = Math.sin(time * 0.43 + this.go.look), k = 1.8 / 1.79, sk = R.hip0.y - 0.985;
    R.trunk(side * 0.25, 0.952 + sk * 0 - bob * 0.8, -0.27, 0, -0.05, -side * 0.7, 0.30 - bob * 1.5, steer * 0.22, -side * 0.8, steer * 0.5 + 0.38 * w * Math.abs(w), -0.16 + 0.03 * Math.sin(time * 1.1));
    R.foot('L', 0.31 * k, 0.327, 0.17, 0.05, 0.22, 0.55); R.foot('R', -0.31 * k, 0.327, 0.17, 0.05, -0.22, 0.55);
    this.grip.forEach((g, i) => { // (the wrist sits behind and a little over the grip)
      const s = i ? 'R' : 'L', S = i ? -1 : 1, p = V.gp ||= V3(); p.copy(g); p.y += 0.045; p.z -= 0.062; _q.setFromEuler(_e.set(-0.26, steer * 0.8, 0, 'XYZ')); p.applyAxisAngle(V.ax ||= V3(1, 0, 0), 0.26).applyQuaternion(_q).add(this.stem.position);
      R.hand(s, p.x + S * 0.012, p.y, p.z, S * 0.75, -0.55, -0.35, 0.2);
    });
  }
  dispose() { this.stop(); this.object.removeFromParent(); }
}

// ------------------------------------------------------------------ the skimboarders
// One run, from the walk in to the walk away: skimRun.js. 0 on x is where he begins to run
export const SKIM = { from: FROM, walk: WALK, run: RUN };
const _go = [0, 0];

// Poses are lists of numbers in his own meters, seen along his way (+z ahead, +x to his left): they mix by simple weights
//  0 hips x y z | 3 yaw pitch roll | 6 back pitch yaw roll | 9 head yaw pitch | 11 left foot x y z pitch yaw | 16 right foot | 21 left wrist x y z, elbow x y z | 27 right wrist, elbow | 33 board x y z yaw pitch roll
const N = 39, pose = () => new Float32Array(N);
const P0 = pose(), P1 = pose();
const put = (p, i, ...v) => { for (let k = 0; k < v.length; k++) p[i + k] = v[k]; };
const mixp = (a, b, k) => { if (k <= 0) return a; for (let i = 0; i < N; i++) a[i] += (b[i] - a[i]) * k; return a; };
const CARRY = [-0.262, 1.035, 0.06, 0, 0.05, Math.PI / 2 - 0.07]; // (the board under the right arm, on its edge)

// one foot through a stride: c 0..1 from touching down, on the ground for `duty`, `half` a stride to the front and behind
function stride(c, duty, half, lift, run, out) {
  if (c < duty) { const k = c / duty; out[1] = lerp(half, -half, k); const up = smoothstep(run ? 0.45 : 0.6, 1, k); out[2] = up * (run ? 0.95 : 0.62) - (1 - smoothstep(0, 0.16, k)) * (run ? 0.05 : 0.24); out[0] = out[2] < 0 ? -out[2] * 0.09 : 0; return; }
  const k = (c - duty) / (1 - duty), e = k * k * (3 - 2 * k); out[1] = lerp(-half, half, e) - (run ? 0.10 : 0.03) * Math.sin(k * Math.PI);
  out[0] = lift * Math.pow(Math.sin(Math.PI * Math.pow(k, run ? 0.62 : 0.55)), 1.2); out[2] = run ? lerp(0.95, -0.05, smoothstep(0.35, 1, k)) + 0.35 * Math.sin(Math.min(1, k * 2.2) * Math.PI) : lerp(0.62, -0.24, smoothstep(0.1, 0.95, k));
}
const _f = [0, 0, 0];

function gait(p, dist, v, run, carry) {
  // (the pace of the feet goes with the way, never with the clock: a foot on the ground stays where it is)
  const long = run ? 1.62 : 1.36, duty = run ? 0.38 : 0.62, half = long * duty / 2, c = ((dist / long) % 1 + 1) % 1, k = clamp(v / (run ? RUN : WALK), 0, 1), w = Math.cos(c * TAU - duty * Math.PI), w2 = Math.cos(c * TAU * 2 - duty * TAU);
  put(p, 0, 0.018 * w * k, run ? 0.925 - 0.028 * w2 : 0.962 - 0.017 * w2, 0, -0.13 * w * k, run ? 0.14 : 0.03, 0.045 * Math.sin(c * TAU) * k, run ? 0.10 : 0.02, 0.26 * w * k * (carry ? 0.7 : 1), 0, -0.1 * w * k, run ? -0.12 : -0.02);
  for (let i = 0; i < 2; i++) { const s = i ? -1 : 1; stride((c + i * 0.5) % 1, duty, half * k, (run ? 0.27 : 0.085) * k, run, _f); put(p, 11 + i * 5, s * (run ? 0.075 : 0.095), _f[0], _f[1] + 0.03, _f[2] * k, s * 0.10); }
  const a = -w * k; // (the left arm goes forward with the right foot)
  if (run) put(p, 21, 0.26, 1.10 + 0.10 * a, 0.12 + 0.25 * a, 0.5, -0.35, -0.8); else put(p, 21, 0.27, 0.88 + 0.03 * a * a, 0.05 + 0.24 * a, 0.35, 0, -1);
  put(p, 27, -0.315, 0.845 + (run ? 0.02 * w2 : 0.006 * w2), 0.07 - 0.02 * a, -0.5, 0.1, -0.85); put(p, 33, ...CARRY); p[34] += (run ? 0.022 : 0.007) * w2; p[37] += 0.05 * w * k;
  return p;
}

function stand(p, t, seed) { // one hand on the board, the weight on one leg, looking along the water
  const w = Math.sin(t * 0.7 + seed), b = Math.sin(t * 1.7 + seed) * 0.004;
  put(p, 0, 0.035 * w, 0.957 + b, 0, 0.12, 0.02, 0.05 * w, 0.03, 0.05, -0.04 * w, 0.15 + 0.35 * Math.sin(t * 0.5 + seed * 2), 0.02, 0.125, 0, 0.09, 0, 0.18, -0.115, 0, -0.02, 0, -0.28);
  put(p, 21, 0.275, 0.86, 0.06, 0.4, 0, -1, -0.315, 0.845, 0.07, -0.5, 0.1, -0.85, ...CARRY); return p;
}
function hold(p) { // both hands on the board before him, about to go
  put(p, 0, 0, 0.90, -0.04, -0.05, 0.2, 0, 0.18, -0.12, 0, 0.1, -0.3, 0.09, 0, 0.30, 0, 0.08, -0.10, 0.02, -0.28, 0.35, -0.12);
  put(p, 21, 0.03, 0.93, 0.44, 0.8, -0.2, -0.4, -0.31, 0.87, 0.18, -0.6, 0.1, -0.8, -0.23, 0.985, 0.18, 0.1, 0.1, Math.PI / 2 - 0.16); return p;
}
function skim(p, t, v, seed) { // sideways on the board, low, the arms out for balance. It gets quieter and taller as the board slows down
  const s1 = Math.sin(t * 5.1 + seed), s2 = Math.sin(t * 3.3 + seed * 1.7), low = clamp(v / RUN, 0, 1), y = lerp(0.80, 0.70, low) + 0.012 * s1;
  put(p, 0, 0.055 + 0.015 * s2, y, -0.015 + 0.02 * s1, -1.18, 0.26 + 0.03 * s1, 0.03 * s2, 0.34 - 0.05 * s1, 0.42 + 0.06 * s2, 0.05 * s1, 0.72, -0.28);
  put(p, 11, -0.055, 0.03, 0.265, 0, -1.25, -0.075, 0.03, -0.27, 0, -1.72);
  put(p, 21, -0.06 + 0.05 * s2, 1.05 + 0.07 * s1, 0.66, 0.6, -0.5, 0.1, 0.16 - 0.04 * s2, 1.18 - 0.08 * s1, -0.60, 0.5, -0.75, -0.2, 0, 0.012, 0, 0, 0, 0); return p;
}
function pick(p) { // bent down to the board that lies at his feet
  put(p, 0, 0.05, 0.66, -0.13, -0.05, 0.62, 0, 0.55, -0.12, 0, 0, -0.25, 0.10, 0, 0.12, 0, 0.12, -0.10, 0, -0.10, 0.42, -0.1);
  put(p, 21, 0.16, 0.44, 0.24, 0.8, 0.3, -0.5, -0.20, 0.13, 0.27, -0.7, 0.5, -0.5, -0.34, 0.02, 0.30, 0, 0, 0.12); return p;
}

function boardGeo() { // 1.22 by 0.52 m, both ends lifted, a hand's breadth of rail; its flat side up at rest
  const NZ = 26, NX = 8, P = [], C = [], U = [], T = [], out = (u) => 0.26 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.6)), 0.52) * (1 + 0.05 * u);
  for (const side of [1, -1]) {
    const b = P.length / 3;
    for (let i = 0; i <= NZ; i++) { const u = -Math.cos(i / NZ * Math.PI), w = out(u), rise = 0.055 * Math.pow(Math.max(0, u), 3) + 0.02 * Math.pow(Math.max(0, -u), 3);
      for (let j = 0; j <= NX; j++) { const e = -Math.cos(j / NX * Math.PI); P.push(e * w, rise + side * 0.0085 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(e), 8))), u * 0.61); C.push(1, 1, 1); U.push(0.22, 20); } }
    for (let i = 0; i < NZ; i++) for (let j = 0; j < NX; j++) { const a = b + i * (NX + 1) + j, c = a + NX + 1; if (side > 0) T.push(a, c, a + 1, a + 1, c, c + 1); else T.push(a, a + 1, c, a + 1, c + 1, c); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(T); g.computeVertexNormals(); return g;
}
function boardMat(o) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0 }), c = (h) => ({ value: new THREE.Color(h) });
  patchMaterial(m, { key: 'skimboard', caustics: 0, rim: 0.2, uniforms: { uA: c(o.a), uB: c(o.b), uC: c(o.c), uFade: o.fade }, fragHead: 'uniform vec3 uA, uB, uC; uniform float uFade;',
    fragDiffuse: `{ if (uFade < 0.999 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > uFade) discard;
      float z = vObj.z, x = vObj.x, e = 0.26 * pow(max(0.0, 1.0 - pow(abs(z / 0.61), 2.6)), 0.52) - abs(x), w = z - 0.16 * cos(x * 9.0);
      vec3 col = uA; col = mix(col, uB, smoothstep(0.0, 0.004, w - 0.10)); col = mix(col, uC, smoothstep(0.004, 0.0, abs(w - 0.085) - 0.016)); col = mix(col, uC, smoothstep(0.004, 0.0, abs(w + 0.02) - 0.007));
      col = mix(col, uC * 0.9, smoothstep(0.012, 0.009, e)); diffuseColor.rgb = col; }` });
  return m;
}

const WHO = {
  a: { wear: 0, tall: 1, cloth: 0x1d6f8c, trim: 0xf0ede2, second: 0x16323f, brow: 0x3a2412, board: { a: 0xe9e2cf, b: 0x1f7f8f, c: 0xe2694a } },
  b: { wear: 1, skin: 0xd39c79, tall: 1.68 / 1.8, cloth: 0xe8e4da, trim: 0xe2694a, second: 0x1c2a44, brow: 0x4a2c14, board: { a: 0xf2c14e, b: 0xd6503a, c: 0xf7f1e3 } },
  c: { wear: 2, skin: 0x8a5a3c, tall: 1.76 / 1.8, cloth: 0xd8572f, trim: 0xf3efe4, second: 0x1d2430, brow: 0x0c0806, board: { a: 0x22384f, b: 0x3fa39a, c: 0xf0e6cf } },
};

export class Skimboarders {
  constructor(scene, opts = {}) {
    this.scale = opts.scale ?? 6.8; this.object = new THREE.Group(); this.object.name = 'skimboarders'; this.scene = scene; if (scene) scene.add(this.object);
    this.state = [0, 1].map(() => ({ active: false, phase: '', pos: V3(), dir: V3(1, 0, 0), speed: 0, hitRadius: 0.24 * this.scale })); this.go = null; this.sides = [null, null]; this.cast = {};
  }
  async load(tier = 'high') {
    const g = await Assets.model('beachfolk'), geo = boardGeo();
    for (const k of Object.keys(WHO)) {
      const w = WHO[k], mat = coat(w), F = new Folk(g, k, tier === 'low', mat); F.root.scale.setScalar(this.scale); F.root.visible = false; this.object.add(F.root);
      F.board = dress(new THREE.Mesh(geo, boardMat({ ...w.board, fade: mat.userData.u.uFade }))); F.root.add(F.board); F.u = mat.userData.u; F.tall = w.tall; F.under = new Under(this.scene, 1.9, 2.2); this.cast[k] = F;
    }
  }
  start({ seed = 1, t0 = 0, x = 0, z = 0, dir = 1, count = 1, gap, apart = 1.7 } = {}) {
    const r = mulberry32((seed ^ 0x2f6e1) >>> 0), ks = Object.keys(WHO), i = Math.floor(r() * 3), j = (i + 1 + Math.floor(r() * 2)) % 3;
    this.go = { t0, x, z, dir: dir < 0 ? -1 : 1, count: Math.min(2, count), who: [ks[i], ks[j]], seed: r() * 9, gap: 2.4 + r() * 0.8, apart }; if (gap) this.go.gap = gap; this.sides = [null, null];
    for (const k in this.cast) this.hide(this.cast[k]); return this;
  }
  hide(F) { F.root.visible = false; F.under.mesh.visible = false; }
  swerve(i, { t = 0, side = 1, amount = 1 } = {}) { this.sides[i] = { t, k: (side < 0 ? -1 : 1) * amount * 0.9 }; return this; }
  stop() { this.go = null; for (const s of this.state) { s.active = false; s.speed = 0; s.phase = ''; } for (const k in this.cast) this.hide(this.cast[k]); return this; }
  get lasts() { return FROM.end; }

  update(dt, time) {
    const g = this.go; if (!g) return;
    let any = false;
    for (let i = 0; i < 2; i++) {
      const st = this.state[i], F = this.cast[g.who[i]], t = time - g.t0 - i * g.gap, on = i < g.count && t >= 0 && t < FROM.end; st.active = on;
      if (!on) { st.speed = 0; st.phase = ''; if (F && i < g.count) this.hide(F); if (i < g.count && t < 0) any = true; continue; }
      any = true; this.one(i, st, F, t, time);
    }
    if (!any) this.stop();
  }

  one(i, st, F, t, time) {
    const g = this.go, S = this.scale, [s, v] = travel(t), dir = g.dir; let ph = 'walk'; for (const [n] of STEP) if (t >= FROM[n]) ph = n;
    let z = g.z - i * g.apart; const Q = this.sides[i]; if (Q) z += Q.k * S * smoothstep(0, 0.6, time - Q.t) * smoothstep(3, 1.6, time - Q.t) * dir;
    const x = g.x + dir * s * S - dir * i * 2.2; let y = beachY(x, z); st.phase = ph; st.pos.set(x, y, z); st.dir.set(dir, 0, 0); st.speed = v * S; st.hitRadius = (ph === 'skim' ? 0.2 : 0.24) * S;
    if (!F) return;
    // (the board lies on the sheet of water, its rails in it, and goes up and down with it; where there is none it lies on the sand)
    const on = ph === 'drop' ? smoothstep(0.35, 0.55, t - FROM.drop) : ph === 'skim' ? 1 : ph === 'off' ? smoothstep(0.7, 0.1, t - FROM.off) : 0; F.ride = on; F.tilt = 0;
    if (on) { const top = (a) => Math.max(beachY(a, z), surfaceHeight(a, z, time) - 0.012 * S), e = 0.45 * S, a = top(x + dir * e), b = top(x - dir * e), c = top(x); F.tilt = (a - b) / (2 * e); y += (Math.max(c, (a + b) / 2) - y) * on; st.pos.y = y; }
    F.root.visible = true; F.root.position.set(x, y, z); F.root.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    F.u.uFade.value = smoothstep(0, 1.6, t) * smoothstep(FROM.end, FROM.end - 1.6, t); F.u.uWet.value = smoothstep(FROM.run, FROM.skim, t);
    // what he does now, and what he is about to do
    const sd = g.seed + i * 3, p = P0, lt = t - FROM[ph];
    if (ph === 'walk') { gait(p, s, WALK, false, true); mixp(p, stand(P1, t, sd), smoothstep(9.75, 10, t)); }
    else if (ph === 'ready') { stand(p, t, sd); mixp(p, hold(P1), smoothstep(0.75, 1.45, lt)); }
    else if (ph === 'run' || ph === 'drop') {
      hold(p); mixp(p, gait(P1, s, v, true, true), smoothstep(0, 0.45, t - FROM.run));
      if (ph === 'drop') { // the board flies flat out of his hand and slides before him, and he is on it with two steps
        const k = lt / 0.55, b = smoothstep(0, 0.62, k);
        p[33] = lerp(p[33], 0, b); p[34] = Math.max(0.012, lerp(p[34], 0.012, smoothstep(0, 0.7, k) ** 1.4)); p[35] = lerp(p[35], 0.42, smoothstep(0, 0.6, k)) * (1 - smoothstep(0.62, 1, k)); p[36] *= 1 - b; p[37] = 0; p[38] *= 1 - smoothstep(0, 0.5, k);
        p[27] = lerp(p[27], -0.33, b); p[28] = lerp(p[28], 0.62, Math.sin(Math.min(1, k * 1.5) * Math.PI)); p[29] = lerp(p[29], 0.38, b); p[6] += 0.3 * Math.sin(k * Math.PI); p[1] -= 0.05 * Math.sin(k * Math.PI);
        const bz = p[35], by = p[34], keep = [p[33], by, bz, p[36], p[37], p[38]]; mixp(p, skim(P1, t, v, sd), smoothstep(0.45, 1, k)); for (let q = 0; q < 6; q++) p[33 + q] = keep[q];
        for (const f of [11, 16]) p[f + 1] = Math.max(p[f + 1], 0.10 * Math.sin(smoothstep(0.45, 1, k) * Math.PI));
      }
    } else if (ph === 'skim') { skim(p, t, v, sd); p[1] += 0.05 * Math.sin(Math.min(1, lt / 0.35) * Math.PI); }
    else { // off: a step to the beach side, a look at the board, down, up with it, and on
      const b = smoothstep(0, 0.6, lt);
      if (ph === 'off') { skim(p, t, v, sd); stand(P1, t, sd); P1[33] = -0.02; P1[34] = 0.012; P1[35] = 0.10; P1[36] = P1[37] = P1[38] = 0; P1[27] = -0.33; P1[28] = 0.92; P1[29] = 0.12; P1[0] += 0.34; P1[11] += 0.34; P1[16] += 0.34; P1[21] += 0.34; mixp(p, P1, smoothstep(0, 0.8, lt)); const m = Math.sin(clamp(lt / 0.8, 0, 1) * Math.PI); p[12] = Math.max(p[12], 0.16 * m * (lt < 0.4 ? 1 : 0.6)); p[17] = Math.max(p[17], 0.12 * m * (lt > 0.4 ? 1 : 0.5)); }
      else if (ph === 'lift') { const d = lt < 0.65 ? smoothstep(0, 0.6, lt) : 1 - smoothstep(0.75, 1.4, lt); stand(p, t, sd); const e = 0.34 * (1 - smoothstep(0.7, 1.4, lt)); for (const q of [0, 11, 16, 21, 27]) p[q] += e; pick(P1); for (const q of [0, 11, 16, 21, 27, 33]) P1[q] += 0.34; mixp(p, P1, d); if (lt < 0.68) { put(p, 33, -0.02 + 0.02 * d, 0.012, 0.10 + 0.2 * d, 0, 0, 0.12 * d); if (lt < 0.3) { p[27] = lerp(0.01, p[27], d); } } }
      else { stand(p, t, sd); mixp(p, gait(P1, s, v, false, true), b); }
    }
    this.lay(F, p, x, y, z, dir);
    // (two feet, or the board under both)
    const U4 = F.under.u, flat = p[34] < 0.05 ? 1 : 0, fade = F.u.uFade.value, k2 = F.tall;
    for (let q = 0; q < 2; q++) { const o = 11 + q * 5; U4.uS.value[q].set(p[o] * k2, (p[o + 2] - 0.05) * k2, 0.2, 0.7 * fade * smoothstep(0.25, 0.0, p[o + 1]) * (1 - 0.8 * flat * (ph === 'skim' ? 1 : 0))); }
    const near = 1 - F.ride * smoothstep(0.02, 0.09, y - beachY(x, z)); // (on the water it touches the water: a dark spot down on the sand under it made it hang in the air)
    U4.uS.value[2].set(p[33], p[35] - 0.25, 0.42, 0.5 * flat * fade * near); U4.uS.value[3].set(p[33], p[35] + 0.25, 0.42, 0.5 * flat * fade * near); U4.uB.value.set(0.4, 0.45, 0.22 * fade * near, 0);
    F.under.lay(x, beachY(x, z), z, F.root.rotation.y, S);
  }

  // the numbers onto the bones: feet on the sand where they stand, hands where they hold
  lay(F, p, x, y, z, dir) {
    const S = this.scale, k = F.tall, lx = -dir, ground = (fx, fz) => lerp((beachY(x + dir * fz * S, z + lx * fx * S) - y) / S, F.tilt * fz, F.ride); // (his left is lx along z)
    F.trunk(p[0] * k, (p[1] - 0.985) * k + F.hip0.y, p[2] * k, p[3], p[4], p[5], p[6], p[7], p[8], p[9], p[10]);
    for (let i = 0; i < 2; i++) { const o = 11 + i * 5, up = p[o + 1]; F.foot(i ? 'R' : 'L', p[o] * k, up * k + ground(p[o], p[o + 2]), p[o + 2] * k, p[o + 3], p[o + 4], 0.08, up < 0.02 ? 1 : 0); }
    F.hand('L', p[21] * k, p[22] * k, p[23] * k, p[24], p[25], p[26]); F.hand('R', p[27] * k, p[28] * k, p[29] * k, p[30], p[31], p[32]);
    F.b.tail.quaternion.setFromEuler(_e.set(0.12 * Math.sin(p[1] * 90) + p[4] * -0.8 - p[6] * 0.5, 0, 0.1 * p[7]));
    const B = F.board; B.position.set(p[33] * k, p[34] * k + (p[34] < 0.1 ? ground(p[33], p[35]) : 0), p[35] * k); B.rotation.set(p[37] - Math.atan(F.tilt) * F.ride, p[36], p[38], 'YXZ');
  }
  dispose() { this.stop(); this.object.removeFromParent(); }
}
void UP;
