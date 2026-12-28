// The volunteer of the turtle patrol: a woman in her late twenties, blonde, in the shirt and shorts of the patrol, with a red lamp, a notebook and
// a camera. This is her body and what it can do; when and why is creatures/patrol.js. Made in tools/blender/volunteer.py the way the people of the
// beach are, nineteen bones that are moved here by where her hands and feet belong. She lives on the clock: the same words at the same time give
// the same picture in both windows.
//   place(pos, yaw) · walkTo(pos, t0, { speed, stoop }) · play(name, t0) · lookAt(pos) · state { pos, dir, action, busy }
import * as THREE from 'three';
import { Assets } from '../core/assets.js';
import { patchMaterial } from '../core/shared.js';
import { beachY } from '../world/terrain.js';
import { clamp, damp, dampAngle, lerp, smoothstep, wrapAngle, TAU } from '../core/util.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TALL = 1.7 / 1.8, WALK = 1.24; // (meters a second)
const dress = (o, cast = true) => { o.frustumCulled = false; o.castShadow = cast; o.receiveShadow = true; o.userData.shadowDone = true; o.userData.shadowCast = cast ? 1 : 0; return o; };

// ---- what she is made of: the colors sit in the mesh, what is finer than it (brows, hems, the patrol's turtle, the strap) is drawn from the place at rest
// (her face, drawn from the place at rest: nothing of it depends on how many triangles she has. Lengths in meters at 1.80 m)
const FACE = `float vtLine(vec3 q) { return mix(1.7600 - 0.030 * smoothstep(0.018, 0.066, abs(q.x)), 1.680, smoothstep(0.050, 0.012, q.z)); }
  vec3 vtSkin(vec3 c, vec3 q, vec3 brow, vec3 hair) {
    float ax = abs(q.x), y = q.y; if (y < 1.6 || q.z < 0.0) return c; float open = clamp(dot(c, vec3(0.8)), 0.35, 1.0);
    vec3 kn = q - vec3(0.0, 1.668, -0.118); float az = atan(kn.x, dot(kn, vec3(0.0, 0.9075, -0.42))), fine = 0.5 + 0.5 * sin(az * 173.0 + 2.0 * sin(az * 37.0));
    c = mix(c, hair * 0.55 * open, 0.45 * smoothstep(-0.0010 - 0.0050 * fine, 0.001, y - vtLine(q)));
    if (q.z < 0.03) return c;
    float br = y - 1.7078 - 0.0030 * smoothstep(0.012, 0.038, ax) + 0.0062 * smoothstep(0.038, 0.058, ax), th = mix(0.0024, 0.0009, smoothstep(0.014, 0.056, ax));
    c = mix(c, brow * 0.55, 0.72 * smoothstep(th + 0.0011, th - 0.0006, abs(br)) * smoothstep(0.0105, 0.0165, ax) * smoothstep(0.058, 0.047, ax));
    vec2 e = vec2(ax - 0.0314, y - 1.6822); e = vec2(0.9945 * e.x + 0.1045 * e.y, -0.1045 * e.x + 0.9945 * e.y); float l = (length(e / vec2(0.0146, 0.0054)) - 1.0) * 0.0054;
    c = mix(c, c * vec3(0.80, 0.66, 0.60), 0.55 * smoothstep(0.0062, 0.0012, l) * step(0.0, e.y));
    c = mix(c, vec3(0.030, 0.017, 0.012), 0.92 * smoothstep(0.0016 + 0.0010 * smoothstep(-0.004, 0.014, e.x), 0.0006, l) * smoothstep(-0.0014, -0.0004, l) * smoothstep(-0.0016, 0.0008, e.y));
    c = mix(c, c * vec3(0.62, 0.48, 0.44), 0.6 * smoothstep(0.0012, 0.0004, l) * smoothstep(0.0006, -0.0012, e.y));
    float m = y - 1.6264 - 0.0032 * smoothstep(0.006, 0.022, ax), s = clamp(1.0 - pow(ax / 0.0222, 2.0), 0.0, 1.0), up = (0.0050 + 0.0011 * smoothstep(0.0, 0.0055, ax)) * pow(s, 0.8), dn = 0.0070 * pow(s, 0.62);
    if (q.z > 0.05) { float k = smoothstep(0.0008, -0.0006, m - up) * smoothstep(-0.0008, 0.0006, m + dn) * step(0.001, s); c = mix(c, vec3(0.50, 0.165, 0.145) * open * (m > 0.0 ? 0.86 : 1.06), 0.62 * k);
      c = mix(c, vec3(0.17, 0.045, 0.040), 0.72 * smoothstep(0.00085, 0.00025, abs(m)) * smoothstep(0.0232, 0.0195, ax)); }
    return c; }
  vec3 vtEye(vec3 q) { float s = sign(q.x); vec2 p = vec2(abs(q.x) - 0.0310, q.y - 1.6830); float d = length(p), g = length(vec2(p.x * s + 0.0020, p.y - 0.0022)); vec3 c = mix(vec3(0.74, 0.70, 0.67), vec3(0.42, 0.36, 0.34), smoothstep(0.0020, 0.0052, p.y));
    float ray = 0.5 + 0.5 * sin(atan(p.y, p.x) * 23.0); c = mix(c, mix(vec3(0.075, 0.17, 0.22), vec3(0.16, 0.31, 0.35), ray * smoothstep(0.0058, 0.0030, d)), smoothstep(0.0067, 0.0060, d)); c = mix(c, vec3(0.03, 0.07, 0.09), 0.8 * smoothstep(0.0050, 0.0060, d) * smoothstep(0.0070, 0.0062, d));
    c = mix(c, vec3(0.006), smoothstep(0.0031, 0.0025, d)); return mix(c, vec3(1.5), smoothstep(0.0012, 0.0005, g)); }
  vec3 vtHair(vec3 c, vec3 q) { vec3 k = q - vec3(0.0, 1.668, -0.118); float a = atan(k.x, dot(k, vec3(0.0, 0.9075, -0.42))), r = length(k), tail = smoothstep(1.655, 1.62, q.y) * step(q.z, -0.09); a = mix(a, atan(q.x, q.z + 0.24) * 3.0, tail);
    float s = sin(a * 47.0 + 1.7 * sin(a * 13.0) + r * 9.0) * 0.5 + sin(a * 113.0 + 2.1 * sin(a * 29.0) - r * 14.0) * 0.3 + sin(a * 251.0 + r * 21.0) * 0.2;
    s *= 1.0 - smoothstep(0.0, 0.02, q.z) * step(q.y, 1.725); c *= 1.0 + 0.22 * s; c *= mix(vec3(0.82, 0.76, 0.66), vec3(1.06, 1.08, 1.16), smoothstep(-0.9, 0.9, s + 0.5 * sin(a * 7.0 + 0.6))); return c; }`;
const TURTLE = `float vtTurtle(vec2 p) { float e = length(p / vec2(0.62, 0.74)) - 1.0, h = length((p - vec2(0.0, 0.94)) / vec2(0.24, 0.27)) - 1.0; vec2 q = vec2(abs(p.x), p.y);
  vec2 f = q - vec2(0.74, 0.52); f = vec2(f.x * 0.82 + f.y * -0.57, f.x * 0.57 + f.y * 0.82); float a = length(f / vec2(0.46, 0.19)) - 1.0; vec2 g = q - vec2(0.52, -0.70); g = vec2(g.x * 0.6 - g.y * 0.8, g.x * 0.8 + g.y * 0.6); float b = length(g / vec2(0.25, 0.14)) - 1.0;
  return min(min(e, h), min(a, b)); }`;
function coat() {
  const c = (h) => ({ value: new THREE.Color(h) }), u = { uCloth: c(0x2f7f86), uTrim: c(0xf3efe2), uBrow: c(0x7a5a34), uHair: c(0xd8b26a), uTall: { value: TALL } };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, vertexColors: true });
  patchMaterial(m, { key: 'volunteer', caustics: 0, rim: 0.14, uniforms: u, defines: { USE_UV: '' },
    fragHead: `uniform vec3 uCloth, uTrim, uBrow, uHair; uniform float uTall; ${TURTLE} ${FACE}`,
    fragDiffuse: `{
      diffuseColor.rgb = pow(diffuseColor.rgb, vec3(2.2)); float k = floor(vUv.y + 0.5); vec3 q = vObj / uTall; float ax = abs(q.x), y = q.y;
      if (k == 0.0) diffuseColor.rgb = vtSkin(diffuseColor.rgb, q, uBrow, uHair); else if (k == 6.0) diffuseColor.rgb = vtHair(diffuseColor.rgb, q); else if (k == 7.0) diffuseColor.rgb = vtEye(q);
      if (k == 2.0) {
        float sh = 0.4 + 0.6 * smoothstep(0.02, 0.22, dot(diffuseColor.rgb, vec3(0.33))), along = dot(vec2(ax, y) - vec2(0.150, 1.455), vec2(0.6157, -0.788)), neck = (y - 1.503 + 0.45 * (q.z + 0.02)) * 0.912 - max(length(q.xz + vec2(0.0, 0.02)) - 0.085, 0.0) * 1.2;
        float t = max(smoothstep(0.150, 0.152, along) * step(0.19, ax) * step(1.2, y), smoothstep(-0.0095, -0.0080, neck)); // (the hems of her sleeves, not her hips)
        vec2 p = (q.xy - vec2(0.0, 1.345)) / 0.066; float r = length(p) - 1.45, back = step(q.z, -0.03); // the turtle in its ring between her shoulders, and a small one at her heart
        t = max(t, back * max(smoothstep(0.03, -0.03, vtTurtle(p)), smoothstep(0.10, 0.06, abs(r))));
        p = (q.xy - vec2(0.068, 1.385)) / 0.021; t = max(t, (1.0 - back) * smoothstep(0.08, -0.08, vtTurtle(p)));
        diffuseColor.rgb = mix(diffuseColor.rgb, uTrim * sh, t);
        if (back < 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), smoothstep(0.0062, 0.0050, abs(ax - 0.062 * clamp((y - 1.20) / 0.30, 0.0, 1.0) - 0.006)) * step(1.2, y)); // (the strap of her camera)
      } }`,
    fragRoughness: 'roughnessFactor = vUv.x;',
    // (cloth does not shine: her dark shorts went grey in the sun, and in bright patches on the inside of the leg, which is seen edge on when she kneels)
    fragAO: `if (vUv.y > 0.5 && vUv.y < 2.5) { float vtS = vUv.y < 1.5 ? 0.3 : 0.7; reflectedLight.directSpecular *= vtS; reflectedLight.indirectSpecular *= vtS;
      if (vUv.y < 1.5) totalEmissiveRadiance *= smoothstep(0.02, 0.2, dot(normalize(vWNrm), normalize(cameraPosition - vWPos))); }` });
  return m;
}

// ---- a body with nineteen bones. At rest it stands on y = 0 and looks along +z, her left is +x, the arms 38 degrees out
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _a = V3(), _b = V3(), _c = V3(), _d = V3(), _s = V3(), _t = V3(), _u = V3(), _e = new THREE.Euler();
const V = { f: V3(), h: V3(), s: V3(), q: new THREE.Quaternion(), g: new THREE.Quaternion(), fq: new THREE.Quaternion(), an: V3(), pole: V3(), lo: new THREE.Quaternion(), hq: new THREE.Quaternion(), aim: V3(), fist: V3() };
const frame = (d, s, out) => { _c.copy(s).addScaledVector(d, -s.dot(d)).normalize(); _d.crossVectors(d, _c); return out.setFromRotationMatrix(_m.makeBasis(d, _c, _d)); };
class Body {
  constructor(gltf, low, mat) {
    this.root = new THREE.Group(); this.root.name = 'volunteer'; const S = gltf.scene, mesh = S.getObjectByName('v' + (low ? '_low' : '')), hips = S.getObjectByName('v_hips');
    const g = mesh.geometry; if (!g.attributes.color && g.attributes._tint) { g.setAttribute('color', g.attributes._tint); g.deleteAttribute('_tint'); }
    this.mesh = dress(mesh); mesh.material = mat; this.root.add(hips, mesh); this.b = {};
    for (const n of ['hips', 'spine', 'chest', 'neck', 'head', 'tail', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'toesL', 'thighR', 'shinR', 'footR', 'toesR']) this.b[n] = n === 'hips' ? hips : hips.getObjectByName('v_' + n);
    const at = (n) => this.b[n].position; this.hip0 = hips.position.clone(); this.limb = {};
    for (const s of ['L', 'R']) {
      const arm = [at('fore' + s).length(), at('hand' + s).length()], leg = [at('shin' + s).length(), at('foot' + s).length()], rest = (d, side) => frame(d.clone().normalize(), side, new THREE.Quaternion()).invert();
      this.limb['arm' + s] = { up: 'arm' + s, lo: 'fore' + s, par: 'chest', len: arm, r0: rest(at('fore' + s), V3(0, 0, -1)), r1: rest(at('hand' + s), V3(0, 0, -1)) };
      this.limb['leg' + s] = { up: 'thigh' + s, lo: 'shin' + s, par: 'hips', len: leg, r0: rest(at('shin' + s), V3(0, 0, 1)), r1: rest(at('foot' + s), V3(0, 0, 1)) };
    }
    this.ankle = hips.position.y + at('thighL').y + at('shinL').y + at('footL').y; this.ball = at('toesL').clone(); this.at = { L: V3(), R: V3() }; this.arm = { L: new THREE.Quaternion(), R: new THREE.Quaternion() }; this.w = {}; for (const n of ['chest', 'hips', 'head']) this.w[n] = { q: new THREE.Quaternion(), p: V3() };
  }
  trunk(x, y, z, yaw, pitch, roll, bp, by, br, hy, hp) {
    const B = this.b; B.hips.position.set(x, y, z); B.hips.quaternion.setFromEuler(_e.set(pitch, yaw, roll, 'YXZ'));
    B.spine.quaternion.setFromEuler(_e.set(bp * 0.5, by * 0.45, br * 0.5, 'YXZ')); B.chest.quaternion.setFromEuler(_e.set(bp * 0.5, by * 0.55, br * 0.5, 'YXZ'));
    B.neck.quaternion.setFromEuler(_e.set(hp * 0.4, hy * 0.4, 0, 'YXZ')); B.head.quaternion.setFromEuler(_e.set(hp * 0.6, hy * 0.6, 0, 'YXZ'));
    const H = this.w.hips, C = this.w.chest, K = this.w.head; H.p.copy(B.hips.position); H.q.copy(B.hips.quaternion);
    C.p.copy(B.spine.position).applyQuaternion(H.q).add(H.p); C.q.copy(H.q).multiply(B.spine.quaternion); C.p.add(_a.copy(B.chest.position).applyQuaternion(C.q)); C.q.multiply(B.chest.quaternion);
    K.p.copy(B.neck.position).applyQuaternion(C.q).add(C.p); K.q.copy(C.q).multiply(B.neck.quaternion); K.p.add(_a.copy(B.head.position).applyQuaternion(K.q)); K.q.multiply(B.head.quaternion);
  }
  // end: where the wrist or ankle goes, pole: where the elbow or knee points
  reach(k, end, pole, out) {
    const L = this.limb[k], W = this.w[L.par], B = this.b, [a, b] = L.len, o = _a.copy(B[L.up].position).applyQuaternion(W.q).add(W.p), t = _t.copy(end).sub(o), D = clamp(t.length(), Math.abs(a - b) + 0.02, (a + b) * 0.9985); t.normalize();
    const s = _s.copy(pole).addScaledVector(t, -pole.dot(t)); if (s.lengthSq() < 1e-6) s.set(0, 0, 1).addScaledVector(t, -t.z); s.normalize();
    const ca = clamp((a * a + D * D - b * b) / (2 * a * D), -1, 1), sa = Math.sqrt(1 - ca * ca), u = _u.copy(t).multiplyScalar(ca).addScaledVector(s, sa).normalize(), joint = _b.copy(o).addScaledVector(u, a), f = V.f.copy(o).addScaledVector(t, D).sub(joint).normalize(), hinge = V.h.crossVectors(t, s).normalize();
    frame(u, V.s.crossVectors(hinge, u), _q).multiply(L.r0); frame(f, V.s.crossVectors(hinge, f), _q2).multiply(L.r1);
    B[L.up].quaternion.copy(V.q.copy(W.q).invert()).multiply(_q); B[L.lo].quaternion.copy(_q).invert().multiply(_q2); return (out || V.g).copy(_q2);
  }
  foot(s, x, y, z, pitch, yaw, floor = 0) {
    const S = s === 'L' ? 1 : -1, q = V.fq.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ')), an = V.an.set(-this.ball.x * S, -this.ball.y, -this.ball.z).applyQuaternion(q); an.x += x; an.y += y + this.ball.y + this.ankle; an.z += z;
    this.reach('leg' + s, an, V.pole.set(Math.sin(yaw) + 0.08 * S * Math.cos(yaw), 0.15, Math.cos(yaw) - 0.08 * S * Math.sin(yaw)), V.lo);
    this.b['foot' + s].quaternion.copy(V.lo).invert().multiply(q); this.b['toes' + s].quaternion.setFromEuler(_e.set(pitch > 0 ? -pitch * (0.85 - 0.6 * floor) : 0, 0, 0));
  }
  hand(s, x, y, z, px, py, pz, turn = 0) { const q = this.reach('arm' + s, V.an.set(x, y, z), V.pole.set(px, py, pz), this.arm[s]); this.b['hand' + s].quaternion.setFromEuler(_e.set(turn, 0, 0)); this.at[s].copy(_b).addScaledVector(V.f, this.limb['arm' + s].len[1]); return q; }
  // her right hand is closed: what it holds runs through it, from the little finger to the thumb. The wrist turns as far as it has to, so that this
  // points along `aim`; the middle of the grip goes to out
  grip(aim, out) { const F = this.arm.R, z = _c.set(0, 0, 1).applyQuaternion(F), h = V.hq.setFromUnitVectors(z, aim).multiply(F); this.b.handR.quaternion.copy(F).invert().multiply(h); return out.set(-0.0505, -0.0985, 0.002).applyQuaternion(h).add(this.at.R); }
}

// ---- poses: lists of numbers in her own meters, seen the way she faces (+z ahead, +x to her left): they mix by simple weights
//  0 hips x y z | 3 yaw pitch roll | 6 back pitch yaw roll | 9 head yaw pitch | 11 left foot x y z pitch yaw | 16 right foot | 21 left wrist x y z, elbow x y z | 27 right wrist, elbow | 33 camera at her eye, 34 notebook open, 35 which way the lamp shines (pitch), 36 what the right hand holds: 0 the lamp, more than half: the lamp lies in the sand beside her, 1 the mallet
const N = 37, pose = () => new Float32Array(N);
const put = (p, i, ...v) => { for (let k = 0; k < v.length; k++) p[i + k] = v[k]; return p; };
const _f = [0, 0, 0];
function stride(c, duty, half, lift, out) { // one foot: c 0..1 from touching down, on the ground for `duty`, `half` a stride to the front and behind
  if (c < duty) { const k = c / duty; out[1] = lerp(half, -half, k); out[2] = smoothstep(0.6, 1, k) * 0.62 - (1 - smoothstep(0, 0.16, k)) * 0.24; out[0] = out[2] < 0 ? -out[2] * 0.09 : 0; return; }
  const k = (c - duty) / (1 - duty), e = k * k * (3 - 2 * k); out[1] = lerp(-half, half, e) - 0.03 * Math.sin(k * Math.PI); out[0] = lift * Math.pow(Math.sin(Math.PI * Math.pow(k, 0.55)), 1.2); out[2] = lerp(0.62, -0.24, smoothstep(0.1, 0.95, k));
}
// (the pace of the feet goes with the way, never with the clock: a foot on the ground stays where it is)
function gait(p, dist, k) {
  const long = 1.3, duty = 0.62, half = (long * duty) / 2, c = ((dist / long) % 1 + 1) % 1, w = Math.cos(c * TAU - duty * Math.PI), w2 = Math.cos(c * TAU * 2 - duty * TAU);
  put(p, 0, 0.024 * w * k, 0.962 - 0.017 * w2, 0, -0.14 * w * k, 0.02, 0.055 * Math.sin(c * TAU) * k, 0.03, 0.24 * w * k, 0, -0.1 * w * k, 0.10);
  for (let i = 0; i < 2; i++) { const s = i ? -1 : 1; stride((c + i * 0.5) % 1, duty, half * k, 0.085 * k, _f); put(p, 11 + i * 5, s * 0.075, _f[0], _f[1] + 0.03, _f[2] * k, s * 0.06); }
  const a = -w * k; // (the left arm goes forward with the right foot; the right hand holds the lamp and swings less)
  put(p, 21, 0.25, 0.90 + 0.03 * a * a, 0.05 + 0.22 * a, 0.35, 0, -1); put(p, 27, -0.27, 0.93, 0.16 - 0.10 * a, -0.45, 0, -0.9); return put(p, 33, 0, 0, 0.75 + 0.1 * a, 0);
}
const POSES = {
  // the weight on one leg, and a look round
  stand(p, t) { const w = Math.sin(t * 0.5), b = Math.sin(t * 1.6) * 0.004; put(p, 0, 0.03 * w, 0.957 + b, 0, 0.06, 0.01, 0.05 * w, 0.02, 0.04, -0.04 * w, 0.12 * Math.sin(t * 0.37), 0.05, 0.13, 0, 0.09, 0, 0.16, -0.125, 0, -0.01, 0, -0.22); put(p, 21, 0.24, 0.90, 0.05, 0.4, 0, -1); put(p, 27, -0.25, 0.92, 0.12, -0.45, 0, -0.9); return put(p, 33, 0, 0, 0.9, 0); },
  // she has seen her: dead still, a hand to her mouth, the lamp turned to her own leg
  notice(p, t) { POSES.stand(p, 0); put(p, 0, 0, 0.945, -0.03, 0, -0.02, 0, -0.05, 0, 0, 0, 0.06); put(p, 21, 0.105, 1.435 + 0.003 * Math.sin(t * 2), 0.155, 0.55, -1, 0.1); put(p, 27, -0.20, 0.90, 0.02, -0.45, 0, -0.9); return put(p, 33, 0, 0, 1.5, 0); },
  // one knee in the sand
  kneel(p, t) { const b = Math.sin(t * 1.5) * 0.004; put(p, 0, 0.0, 0.50 + b, -0.06, 0.04, 0.04, 0, 0.10, 0, 0, 0, 0.02, 0.11, 0, 0.36, 0, 0.10, -0.12, 0.0, -0.36, 1.15, -0.05); put(p, 21, 0.10, 0.60, 0.27, 0.7, -0.1, -0.5); put(p, 27, -0.20, 0.52, 0.16, -0.7, 0, -0.6); return put(p, 33, 0, 0, 1.45, 0); },
  look(p, t) { POSES.kneel(p, t); p[6] += 0.05; return p; },
  // the notebook on her knee: a line, a look, another line
  write(p, t) { POSES.kneel(p, t); const up = smoothstep(0.55, 0.75, Math.sin(t * 0.9)), k = 1 - up; p[6] += 0.12 * k; p[10] = lerp(0.02, 0.52, k); p[9] = -0.06 * k; put(p, 21, 0.075, 0.70, 0.27, 0.7, -0.25, -0.5); put(p, 27, -0.066 + 0.030 * Math.sin(t * 2.2) * k + 0.006 * Math.sin(t * 17) * k, 0.828 + 0.004 * Math.sin(t * 21) * k + 0.02 * up, 0.236, -0.75, -0.2, -0.45); return put(p, 33, 0, 1, 1.45, 0); },
  // the camera at her eye, both elbows down, a breath held
  photo(p, t) { POSES.kneel(p, 0); p[10] = 0; p[6] = 0.06; put(p, 21, 0.095, 1.040, 0.170, 0.5, -0.9, 0.05); put(p, 27, -0.156, 1.080, 0.150, -0.5, -0.9, 0.05); return put(p, 33, 1, 0, 1.45, 0); },
  // a stake: the left hand holds it, the right one knocks once
  knock(p, t) { POSES.kneel(p, 0); const k = clamp(t / 1.1, 0, 1), up = smoothstep(0, 0.45, k) * (1 - smoothstep(0.62, 0.72, k)); p[6] = 0.30 - 0.1 * up; p[10] = 0.30; put(p, 21, 0.05, 0.42, 0.52, 0.8, 0, -0.4); put(p, 27, -0.05, 0.62 + 0.42 * up, 0.46 - 0.10 * up, -0.8, 0.1, -0.3); return put(p, 33, 0, 0, 1.2, 1); },
  tie(p, t) { POSES.kneel(p, 0); p[6] = 0.32; p[10] = 0.32; put(p, 21, 0.05 + 0.03 * Math.sin(t * 5), 0.52, 0.48, 0.8, 0, -0.4); put(p, 27, -0.05 - 0.03 * Math.sin(t * 5 + 1), 0.52, 0.48, -0.8, 0, -0.4); return put(p, 33, 0, 0, 1.2, 0.6); },
  // her hand flat on the sand over them, once
  pat(p, t) { POSES.kneel(p, 0); const k = 0.5 - 0.5 * Math.cos(clamp(t / 2.2, 0, 1) * TAU); p[1] -= 0.05 * k; p[2] += 0.05 * k; p[4] = 0.04 + 0.44 * k; p[6] = 0.14 + 0.66 * k; p[10] = 0.32 - 0.2 * k; put(p, 27, -0.05, lerp(0.42, 0.10, k), lerp(0.30, 0.60, k), -0.8, 0.3, -0.3); put(p, 21, 0.17, 0.52, 0.30, 0.8, 0.1, -0.4); return put(p, 33, 0, 0, 1.2, 0.6); },
  // bent low, the lamp before them close over the sand: this way, little ones
  guide(p, t) { POSES.stand(p, t); put(p, 0, 0, 0.86, -0.09, 0, 0.20, 0, 0.46, 0, 0, 0.1 * Math.sin(t * 0.8), 0.02, 0.12, 0, 0.17, 0, 0.12, -0.11, 0, -0.12, 0.25, -0.12); put(p, 21, 0.24, 0.62, 0.42, 0.7, 0.1, -0.5); put(p, 27, -0.16 + 0.07 * Math.sin(t * 1.4), 0.50, 0.56, -0.7, 0.2, -0.4); return put(p, 33, 0, 0, 0.75, 0); },
  // the lamp high, swung from side to side: stop. (Round her shoulder and beside her head: straight across, the hand went through her hair)
  halt(p, t) { const w = 0.46 + 0.28 * Math.sin(t * 7); POSES.stand(p, t * 2); p[6] = -0.08; p[10] = -0.05; put(p, 21, 0.38, 1.38, 0.26, 0.5, -0.8, 0); put(p, 27, -0.17 - 0.51 * Math.sin(w), 1.42 + 0.49 * Math.cos(w), 0.16, -1, -0.1, -0.2); return put(p, 33, 0, 0, 0.1, 0); },
};
export const DOES = Object.keys(POSES);

// ---- the dark under her feet and the red of her lamp, one soft picture that lies on the ripples of the sand. No light: only this glows
function floor(scene) {
  const g = new THREE.PlaneGeometry(6, 6, 16, 16); g.rotateX(-Math.PI / 2); const u = { uS: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 0.2, 0)) }, uL: { value: new THREE.Vector4(0, 1, 0.8, 0) } };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: u, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec4 uS[3], uL; varying vec2 vP; void main(){ float k = 1.0; for (int i = 0; i < 3; i++) { float d = length(vP - uS[i].xy) / uS[i].z; k *= 1.0 - uS[i].w * pow(max(0.0, 1.0 - d), 1.4); }
      float l = length((vP - uL.xy) / vec2(1.0, 1.25)) / uL.z, a = uL.w * (pow(max(0.0, 1.0 - l), 1.6) * 0.75 + 0.35 * smoothstep(0.55, 0.0, l)); vec2 q = smoothstep(vec2(3.0), vec2(1.7), abs(vP)); a *= q.x * q.y; gl_FragColor = vec4(vec3(0.62, 0.055, 0.025) * a, (1.0 - k) * (1.0 - 0.6 * a)); }` });
  m.userData.decal = true; const o = new THREE.Mesh(g, m); o.renderOrder = 2; o.frustumCulled = false; o.userData.shadowDone = true; o.visible = false; scene.add(o); return { mesh: o, u, p: g.attributes.position };
}
// a soft red point that always looks at the lens: the lamp seen from across the beach
function spark() {
  const g = new THREE.PlaneGeometry(1, 1), u = { uK: { value: 1 } };
  const o = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u,
    vertexShader: 'varying vec2 vC; void main(){ vC = position.xy * 2.0; vec4 p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); p.xy += position.xy * (0.5 + 0.018 * -p.z); p.z += 0.12; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform float uK; varying vec2 vC; void main(){ float d = length(vC), a = pow(max(0.0, 1.0 - d), 3.2) * 0.55 + smoothstep(0.17, 0.0, d) * 0.9; gl_FragColor = vec4(vec3(1.0, 0.13, 0.05) * a * uK, 1.0); }' }));
  o.frustumCulled = false; o.userData.shadowDone = true; o.renderOrder = 6; o.userData.u = u; return o;
}
// lamp, notebook with its pen, camera: small things in one plain material
function things() {
  const M = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0, vertexColors: true, emissive: 0xffffff, emissiveIntensity: 1 }); patchMaterial(M, { key: 'volthings', caustics: 0, rim: 0.1, fragEmissive: 'totalEmissiveRadiance = vColor.r > 1.5 ? vec3(2.6, 0.16, 0.06) : vec3(0.0);', fragDiffuse: 'if (vColor.r > 1.5) diffuseColor.rgb = vec3(0.3, 0.02, 0.01);' });
  const one = (list) => { // [geometry, color, x, y, z, rx]
    const P = [], Nn = [], C = []; for (const [g0, c, x = 0, y = 0, z = 0, rx = 0] of list) { const g = g0.toNonIndexed(); g.rotateX(rx); g.translate(x, y, z); P.push(...g.attributes.position.array); Nn.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) C.push(...c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return dress(new THREE.Mesh(g, M), false);
  };
  const box = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, l) => new THREE.CylinderGeometry(a, b, l, 12), dark = [0.02, 0.022, 0.025], pale = [0.80, 0.77, 0.68], H = Math.PI / 2;
  return {
    lamp: one([[cyl(0.015, 0.015, 0.13), dark, 0, 0, 0, H], [cyl(0.026, 0.017, 0.045), dark, 0, 0, 0.082, H], [cyl(0.022, 0.022, 0.004), [2, 0, 0], 0, 0, 0.106, H]]), // (its glass looks along +z)
    book: one([[box(0.135, 0.012, 0.19), [0.05, 0.12, 0.13]], [box(0.126, 0.006, 0.18), pale, 0, 0.008, 0]]),
    mallet: one([[cyl(0.011, 0.012, 0.24), [0.34, 0.22, 0.12]], [cyl(0.032, 0.032, 0.10), [0.26, 0.16, 0.08], 0, 0.115, 0, H]]),
    pen: one([[cyl(0.004, 0.004, 0.13), [0.03, 0.05, 0.16]]]),
    camera: one([[box(0.13, 0.082, 0.05), dark], [box(0.05, 0.022, 0.04), dark, 0, 0.05, 0], [cyl(0.034, 0.036, 0.07), dark, 0, -0.004, 0.055, H], [cyl(0.028, 0.028, 0.003), [0.05, 0.07, 0.11], 0, -0.004, 0.091, H], [box(0.008, 0.008, 0.004), [2, 0, 0], 0.045, 0.028, 0.026]]),
  };
}

export class Volunteer {
  constructor(scene, opts = {}) { this.scale = opts.scale ?? 2.1; this.scene = scene; this.state = { pos: V3(), dir: V3(0, 0, 1), action: 'stand', busy: false }; this.yaw = 0; this.on = false; this.go = null; this.act = { name: 'stand', t0: 0 }; this.eye = null; this.way = 0; this.w = 0; this.p = pose(); this.g = pose(); this.q = pose(); this.lampK = 1; }
  async load(tier = 'high') {
    const g = await Assets.model('volunteer'); this.body = new Body(g, tier === 'low', coat()); this.body.root.scale.setScalar(this.scale); this.body.root.visible = false; this.scene.add(this.body.root);
    this.floor = floor(this.scene); this.things = things(); for (const k in this.things) this.body.root.add(this.things[k]); this.spark = spark(); this.body.root.add(this.spark); POSES.stand(this.p, 0);
  }
  show(on) { this.on = on; if (this.body) { this.body.root.visible = on; this.floor.mesh.visible = on; } return this; }
  place(pos, yaw = 0) { this.state.pos.set(pos.x, beachY(pos.x, pos.z), pos.z); this.yaw = yaw; this.go = null; this.w = 0; POSES[this.act.name](this.p, 0); return this.show(true); }
  // straight there from where she stands, a little slower at both ends. stoop: bent low with the lamp before her
  walkTo(pos, t0, { speed = WALK * this.scale, stoop = false } = {}) { const a = this.state.pos, dx = pos.x - a.x, dz = pos.z - a.z, L = Math.hypot(dx, dz); if (L < 0.05) return 0; this.go = { x: a.x, z: a.z, dx: dx / L, dz: dz / L, L, v: speed, t0, T: L / speed + 0.8, stoop }; return this.go.T; }
  // (how far along she is: 0.8 seconds more than at full pace, for setting off and for standing still)
  static along(go, t) { const q = clamp(t - go.t0, 0, go.T), v = go.v, r = 0.8, T = go.T; if (T <= 2 * r) return go.L * smoothstep(0, T, q); return q < r ? (v * q * q) / (2 * r) : q > T - r ? go.L - (v * (T - q) ** 2) / (2 * r) : v * (q - r / 2); }
  play(name, t0) { if (POSES[name]) this.act = { name, t0 }; return this; }
  lookAt(pos) { this.eye = pos ? { x: pos.x, y: pos.y || 0, z: pos.z } : null; return this; }

  update(dt, time) {
    if (!this.on) return; const S = this.scale, st = this.state, B = this.body, go = this.go; let v = 0;
    if (go) {
      const s = Volunteer.along(go, time); v = clamp((Volunteer.along(go, time + 0.05) - Volunteer.along(go, time - 0.05)) / 0.1 / go.v, 0, 1); st.pos.set(go.x + go.dx * s, 0, go.z + go.dz * s); this.way = s / S; st.dir.set(go.dx, 0, go.dz); this.yaw = dampAngle(this.yaw, Math.atan2(go.dx, go.dz), 7, dt);
      if (time >= go.t0 + go.T) this.go = null;
    } else if (this.eye) this.yaw = dampAngle(this.yaw, Math.atan2(this.eye.x - st.pos.x, this.eye.z - st.pos.z), 2.6, dt);
    const { x, z } = st.pos, y = (st.pos.y = beachY(x, z)); st.action = this.go ? 'walk' : this.act.name; st.busy = !!this.go; if (!B) return;
    // what she does, and her legs while she walks
    const want = this.go && !this.go.stoop ? null : this.act.name, q = this.q, p = this.p, t = time - this.act.t0; this.w = damp(this.w, this.go ? 1 : 0, 6, dt);
    if (want) POSES[this.go ? 'guide' : want](q, t); else POSES.stand(q, time);
    const e = 1 - Math.exp(-5.5 * dt); for (let i = 0; i < N; i++) p[i] += (q[i] - p[i]) * e;
    const G = gait(this.g, this.way, Math.max(v, 0.15)), o = (this._o ||= pose()), stoop = go && go.stoop; for (let i = 0; i < N; i++) o[i] = lerp(p[i], G[i], (i < 6 || (i > 10 && i < 21) || !stoop ? 1 : 0) * this.w); if (stoop) { o[1] -= 0.07 * this.w; o[4] += 0.14 * this.w; }
    // her head turns to what she looks at
    if (this.eye) { const a = wrapAngle(Math.atan2(this.eye.x - x, this.eye.z - z) - this.yaw - o[3] - o[7]), k = this.act.name === 'write' ? 1 - smoothstep(0.1, 0.4, q[10]) : 1; o[9] += clamp(a, -0.9, 0.9) * k * (1 - 0.5 * this.w); }
    const R = B.root, k = TALL, c = Math.cos(this.yaw), s = Math.sin(this.yaw), up = (fx, fz) => (beachY(x + (c * fx + s * fz) * S, z + (c * fz - s * fx) * S) - y) / S; R.position.set(x, y, z); R.rotation.y = this.yaw;
    B.trunk(o[0] * k, (o[1] - 0.985) * k + B.hip0.y, o[2] * k, o[3], o[4], o[5], o[6], o[7], o[8], o[9], o[10]);
    for (let i = 0; i < 2; i++) { const j = 11 + i * 5; B.foot(i ? 'R' : 'L', o[j] * k, o[j + 1] * k + up(o[j] * k, o[j + 2] * k), o[j + 2] * k, o[j + 3], o[j + 4], o[j + 1] < 0.02 ? 1 : 0); }
    B.hand('L', o[21] * k, o[22] * k, o[23] * k, o[24], o[25], o[26]); B.hand('R', o[27] * k, o[28] * k, o[29] * k, o[30], o[31], o[32], -0.1);
    B.b.tail.quaternion.setFromEuler(_e.set(-0.7 * o[4] - 0.55 * o[6] - 0.5 * o[10] + 0.05 * Math.sin(this.way * 9.6) * this.w + 0.02 * Math.sin(time * 1.3), 0, -0.3 * o[9]));
    this.hold(o);
    // the dark where she touches the sand, and the red of the lamp before her
    const F = this.floor, u = F.u; for (let i = 0; i < 2; i++) { const j = 11 + i * 5; u.uS.value[i].set(o[j] * k * S, (o[j + 2] - 0.04) * k * S, 0.42, 0.55 * smoothstep(0.2, 0, o[j + 1])); }
    const low = smoothstep(0.75, 0.5, o[1]); u.uS.value[2].set(o[0] * S, (o[2] + 0.05) * S, lerp(0.9, 1.25, low), lerp(0.3, 0.5, low));
    const L = this.things.lamp, reachZ = L.position.z + (L.position.y / Math.max(0.35, Math.sin(o[35]))) * Math.cos(o[35]); u.uL.value.set(L.position.x * S, clamp(reachZ, -0.2, 1.3) * S, lerp(0.75, 1.5, clamp(L.position.y, 0, 1)), 0.55 * this.lampK * smoothstep(0.2, 0.7, o[35]) * (L.visible ? 1 : 0.35));
    const A = F.p; F.mesh.position.set(x, y, z); F.mesh.rotation.y = this.yaw; for (let i = 0; i < A.count; i++) { const a = A.getX(i), b = A.getZ(i); A.setY(i, beachY(x + c * a + s * b, z + c * b - s * a) - y + 0.02); } A.needsUpdate = true;
  }
  // the things in her hands: the lamp in the right one, in the left one the notebook, the camera on its strap or at her eye
  hold(o) {
    const T = this.things, B = this.body, wL = V.an, H = B.w.head, C = B.w.chest;
    // (the lamp in her closed hand, or beside her knee in the sand, shining on her work)
    const l = B.at.L, down = smoothstep(0.25, 0.5, o[36]), cam = smoothstep(0.3, 0.9, o[33]), book = smoothstep(0.3, 0.9, o[34]), a = lerp(o[35], 0.12, down), hid = cam > 0.5 || book > 0.5, knock = o[36] > 0.8, A = V.aim, fist = V.fist;
    if (cam > 0.5) A.set(0.34, 0.0, -0.94); else if (book > 0.5) A.set(0.20, 0.80, -0.55); else if (knock) A.set(0, 0.70, 0.71); else A.set(0, -Math.sin(lerp(o[35], 0.35, down)), Math.cos(lerp(o[35], 0.35, down))); B.grip(A.normalize(), fist);
    T.lamp.position.copy(fist).addScaledVector(A, 0.012); if (down > 0) T.lamp.position.lerp(_a.set(-0.34, 0.035, 0.22), down); T.lamp.rotation.set(a, 0.5 * down, 0, 'YXZ'); T.lamp.visible = this.spark.visible = !hid;
    this.spark.position.copy(T.lamp.position); this.spark.position.y -= 0.1 * Math.sin(a); this.spark.position.z += 0.1 * Math.cos(a); this.spark.userData.u.uK.value = this.lampK * (a > 1.3 ? 0.35 : 0.9);
    T.mallet.visible = knock; T.mallet.position.copy(fist).addScaledVector(A, 0.055); T.mallet.quaternion.setFromUnitVectors(_b.set(0, 1, 0), A);
    wL.set(l.x - 0.045, l.y + 0.035, l.z + 0.075); T.book.visible = T.pen.visible = book > 0.5; T.book.position.copy(wL); T.book.rotation.set(0.55, 0.15, 0); T.pen.position.copy(fist).addScaledVector(A, -0.035); T.pen.quaternion.setFromUnitVectors(_b.set(0, 1, 0), A);
    const at = _a.set(0, -0.10, 0.155).applyQuaternion(C.q).add(C.p), eye = _b.set(0, 0.095, 0.155).applyQuaternion(H.q).add(H.p); T.camera.position.lerpVectors(at, eye, cam); T.camera.quaternion.copy(C.q).slerp(H.q, cam);
  }
}
void _u;
