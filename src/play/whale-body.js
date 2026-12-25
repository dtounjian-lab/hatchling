// The old whale himself: a Rice's whale far past the age anybody has written down. Forty three units of him, scarred and barnacled.
// The skin, the texture and the swimming are the sea life kit's own; what is added is age, an eye that finds you, and an itch.
//
//   place(pos, yaw, pitch, roll)   where he is this frame. update(dt) then moves everything on him along
//   surf(z, a, out, n)             a point of his skin: z meters along him (nose 6, tail -6), a radians round from the top of his back,
//                                  above 0 toward his own left
//   gap(p)                         how far a point is from his skin (below 0: inside him)
//   block(P, dt, pad)              keeps a turtle out of him, lets it slide, and carries it along when it rests on him
//   lens(p, from)                  the same for the lens: never in him, never with him between it and the turtle
//   itch(z, a, k)                  the glow under his skin
// He is made once and shared by the game and by the sea outside it (OldBody.of).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/shared.js';
import { swimSolo, swimMaterial, beatHz } from '../creatures/sealife.js';
import { clamp, damp, lerp, mulberry32, smoothstep, TAU } from '../core/util.js';
import { WHALE as W } from './tune.js';

const LEN = 12, NOSE = 6.1, SPAN = 12.05;
// his cross-section from the nose back, in meters: z, half the width, the middle's height, half the height. (the flukes are the last few)
const SHAPE = [[6.12, 0.03, -0.12, 0.03], [5.87, 0.24, -0.12, 0.23], [5.37, 0.4, -0.135, 0.365], [4.86, 0.52, -0.15, 0.47], [4.36, 0.63, -0.15, 0.57], [3.86, 0.71, -0.115, 0.675], [3.36, 0.76, -0.08, 0.74], [2.85, 0.79, -0.045, 0.795], [2.35, 0.81, -0.03, 0.82], [1.35, 0.81, 0, 0.85], [0.34, 0.77, 0.02, 0.83], [-0.66, 0.66, 0.05, 0.78], [-1.67, 0.51, 0.06, 0.68], [-2.67, 0.35, 0.06, 0.54], [-3.68, 0.2, 0.03, 0.39], [-4.68, 0.14, 0.01, 0.2], [-5.1, 0.42, 0, 0.12], [-5.5, 1.1, 0, 0.09], [-5.85, 1.32, 0, 0.07], [-6.0, 0.9, 0, 0.04]];
const EYE = [0.7, -0.228, 3.42], BALL = 0.1; // his eye, on the left side (the right one is its mirror)
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _s = [0, 0, 0];
const shape = (z) => {
  let i = 0; while (i < SHAPE.length - 2 && z < SHAPE[i + 1][0]) i++;
  const p = SHAPE[i], q = SHAPE[i + 1], k = clamp((p[0] - z) / (p[0] - q[0]), 0, 1);
  _s[0] = p[1] + (q[1] - p[1]) * k; _s[1] = p[2] + (q[2] - p[2]) * k; _s[2] = p[3] + (q[3] - p[3]) * k; return _s;
};

// ---- what the years have written on him: rakes, a propeller, bites, and skin gone pale in patches. (in his own meters)
const AGE = /* glsl */ `
uniform vec4 uItch; uniform vec4 uItch2; uniform float uLid2;
float owSeg(vec3 p, vec3 a, vec3 b, float w){ vec3 d = b - a; float h = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0); float r = length(p - a - d * h); return smoothstep(w, w * 0.35, r) * smoothstep(0.0, 0.12, h) * smoothstep(1.0, 0.8, h); }
float owScars(vec3 p){
  float s = 0.0;
  // teeth, long ago: four lines side by side, on his right shoulder and on his back
  for (int i = 0; i < 4; i++) { float f = float(i) * 0.085; s = max(s, owSeg(p, vec3(-0.62, 0.52 - f, 2.6 + f * 0.6), vec3(-0.78, 0.12 - f * 1.2, 1.35 - f), 0.022)); s = max(s, owSeg(p, vec3(0.5 - f * 1.4, 0.62 + f * 0.6, -0.1), vec3(0.1 - f * 1.2, 0.8, -1.15 + f), 0.02)); }
  // a boat went over him once: seven short cuts in a row on the left
  for (int i = 0; i < 7; i++) { float f = float(i); s = max(s, owSeg(p, vec3(0.62 - f * 0.022, 0.56 - f * 0.018, 0.95 - f * 0.34), vec3(0.74 - f * 0.05, 0.14, 0.72 - f * 0.34), 0.034)); }
  // and one long line, nobody knows from what
  s = max(s, owSeg(p, vec3(0.3, 0.62, 4.0), vec3(0.72, 0.3, 2.2), 0.026)); s = max(s, owSeg(p, vec3(0.72, 0.3, 2.2), vec3(0.8, 0.02, 1.0), 0.02)); s = max(s, owSeg(p, vec3(-0.34, 0.1, 5.3), vec3(-0.6, 0.2, 4.2), 0.02));
  return s;
}
float owBites(vec3 p){ // (the small round scars of cookiecutter sharks)
  vec2 q = vec2(atan(p.x, p.y) * 2.2 + 0.3 * p.z, p.z - 0.4 * p.y) * 1.7 + vec2(p.x > 0.0 ? 7.0 : 0.0, 0.0), i = floor(q), f = fract(q) - 0.5; float r = hash12(i + 3.1); if (r > 0.17) return 0.0;
  f -= (vec2(hash12(i), hash12(i + 9.7)) - 0.5) * 0.66; float an = r * 40.0; f = mat2(cos(an), sin(an), -sin(an), cos(an)) * f; f.y *= 0.7; float d = length(f), R = 0.045 + 0.075 * hash12(i + 4.4); return smoothstep(R, R * 0.72, d) * (0.55 + 0.45 * smoothstep(R * 0.35, R * 0.8, d));
}`;
const AGE_COLOR = /* glsl */ `
  {
    vec3 op = vObj; vec2 oq = vec2(op.z * 1.1, atan(op.x, op.y) * 1.3);
    float worn = fbm2(oq * 1.7 + 3.0), fine = fbm2(oq * vec2(9.0, 6.0) + 11.0);
    float gray = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
    // old skin: the blue gone out of it, a bloom of pale over the back and round the mouth
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(gray) * vec3(1.02, 1.0, 0.95), 0.6);
    float bloom = smoothstep(0.4, 0.72, worn) * 0.5 + smoothstep(0.55, 0.8, fine) * 0.28;
    float lips = smoothstep(3.0, 5.6, op.z) * smoothstep(0.25, -0.2, op.y) * (0.45 + 0.55 * fine);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.315, 0.315), clamp(bloom * 0.55 + lips * 0.7, 0.0, 0.85));
    float sc = max(owScars(op), owBites(op) * 0.8);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.45, 0.43), sc * 0.85);
    diffuseColor.rgb *= 0.82 + 0.36 * fine;
  }`;
const AGE_GLOW = /* glsl */ `
  if (uItch.w > 0.001) {
    // the itch: sore skin that glows a little from within, uneven at the edge, with a slow throb running outward
    float di = length(vObj - uItch.xyz), rag = 0.86 + 0.22 * vnoise(vObj.zx * 5.0 + vObj.y * 3.0) + 0.1 * vnoise(vObj.zx * 15.0 - vObj.y * 9.0), Ri = uItch2.x * rag;
    float core = smoothstep(Ri, 0.0, di), ring = smoothstep(0.2, 0.0, abs(di - Ri * (0.3 + 1.1 * uItch2.y))) * (1.0 - uItch2.y);
    totalEmissiveRadiance += vec3(1.0, 0.56, 0.2) * (core * core * 1.25 + ring * 0.3) * uItch.w;
  }`;
const LIDS = /* glsl */ `
  { float lk = aLid.x; if (lk != 0.0) { float sd = sign(position.x), an = lk > 0.0 ? -uLid : aLid.y; an *= sd; vec3 ec = vec3(sd * ${EYE[0].toFixed(3)}, ${EYE[1].toFixed(3)}, ${EYE[2].toFixed(3)}); vec3 lp = transformed - swimOff - ec; float lc = cos(an), ls = sin(an); lp.xy = mat2(lc, ls, -ls, lc) * lp.xy; transformed = lp + ec + swimOff; } }`;
// the kit's own swimming skin with a few lines of ours in it
function aged(mat, uniforms, { lids = false } = {}) {
  const was = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    was(sh, r); Object.assign(sh.uniforms, uniforms);
    const at = 'diffuseColor.rgb *= (0.86 + 0.28 * vLook.x) * (0.2 + 0.8 * vLook.y);', gl = 'if (vMark > 0.75) totalEmissiveRadiance += uEye;';
    sh.fragmentShader = sh.fragmentShader.replace('uniform vec3 uGlow; uniform vec3 uEye;', `uniform vec3 uGlow; uniform vec3 uEye;\n${AGE}`).replace(at, `${at}\n${AGE_COLOR}`).replace(gl, `${gl}\n${AGE_GLOW}`);
    if (lids) sh.vertexShader = sh.vertexShader.replace('vec3 swimOff;', 'vec3 swimOff; attribute vec2 aLid; uniform float uLid;').replace('transformed += swimOff;', `transformed += swimOff;\n${LIDS}`);
  };
  mat.customProgramCacheKey = () => `${key}_old${lids ? 'l' : ''}`;
  return mat;
}

// a barnacle: a small steep crater with a dark mouth, in its own space (y up, one unit wide)
function barnacle(R) {
  const n = 7, g = new THREE.LatheGeometry([[0.5, -0.12], [0.44, 0.12], [0.3, 0.42], [0.2, 0.46], [0.14, 0.34], [0, 0.3]].map(([x, y]) => new THREE.Vector2(x, y * (0.8 + 0.5 * R()))), n), p = g.attributes.position, col = new Float32Array(p.count * 3), shade = 0.8 + 0.3 * R();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z), rib = 1 + 0.12 * Math.sin(a * 5 + shade * 20); p.setXYZ(i, x * rib, y, z * rib);
    const c = r < 0.17 && y > 0.1 ? [0.03, 0.03, 0.027] : [0.29 * shade, 0.275 * shade, 0.24 * shade], d = y < 0 ? 0.55 : 1; col.set(c.map((v) => v * d), i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}

export class OldBody {
  static of(game) { return (game._oldWhale ||= new OldBody(game)); }

  constructor(game) {
    this.game = game;
    const kit = game.fish.kit, S = this.S = W.size;
    this.pos = new THREE.Vector3(0, -30, -900); this.vel = new THREE.Vector3(); this.was = new THREE.Vector3(); this.yaw = this.pitch = this.roll = 0; this.yawV = 0; this.ph = 0; this.speed = 2; this.bend = this.arch = 0; this.stroke = 1;
    this.inv = new THREE.Matrix4(); this.vis = false; this.lidK = 0.3; this.lidWant = 0.3; this.seen = [0, 0]; this.gaze = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0)];
    const G = this.group = new THREE.Group(); G.name = 'old-whale'; G.scale.setScalar(S); G.visible = false; game.scene.add(G);
    const u = this.u = { uItch: { value: new THREE.Vector4(0, 0, 0, 0) }, uItch2: { value: new THREE.Vector4(0.5, 0, 0, 0) }, uLid: { value: 0.4 } };
    // ---- the skin
    const b = swimSolo(kit, 'rices_whale'); this.sp = b.sp; this.swim = b.swim; b.look.set(0.5, 1, 0, 0); aged(b.mat, u); G.add(b.mesh); this.skin = b.mesh; b.mesh.frustumCulled = false;
    const share = (mat) => { mat.userData.uniforms.uSwim.value = b.swim; mat.userData.uniforms.uLook.value = b.look; return mat; };
    // ---- round his eyes: a swelling of old skin, and two heavy lids. (painted with the skin beside the eye)
    const src = b.mesh.geometry, P = src.attributes.position, N = src.attributes.normal, UV = src.attributes.uv, D = src.attributes.aData;
    const near = (x, y, z) => { let j = 0, bd = 1e9; for (let i = 0; i < P.count; i++) { if (D.getZ(i) > 0.75) continue; const d = (P.getX(i) - x) ** 2 + (P.getY(i) - y) ** 2 + (P.getZ(i) - z) ** 2; if (d < bd) { bd = d; j = i; } } return j; };
    const rEye = D.getX(near(...EYE)); this.rEye = rEye;
    // (the fin on his back stands out of the simple shape: where it is, for the lens and for whoever swims into it)
    { let z0 = 9, z1 = -9, top = 0; const over = (i) => { const z = P.getZ(i); if (z > -1 || z < -4.6 || Math.abs(P.getX(i)) > 0.14) return 0; const s = shape(z); return P.getY(i) - s[1] - s[2]; }; for (let i = 0; i < P.count; i++) top = Math.max(top, over(i)); for (let i = 0; i < P.count; i++) if (over(i) > top * 0.3) { z0 = Math.min(z0, P.getZ(i)); z1 = Math.max(z1, P.getZ(i)); } const zc = z1 > z0 ? (z0 + z1) / 2 : -2.8, s = shape(zc); this.fin = { z: zc, l: Math.max(0.2, (z1 - z0) / 2 + 0.08), y: s[1] + s[2], h: Math.max(0.1, top + 0.05) }; }
    // (the skin beside an eye, straight in from the side: how far out it lies there, and what is painted on it)
    const sx = src.index, sideAt = (s, y, z, out) => {
      for (let i = 0; i < sx.count; i += 3) {
        const a = sx.getX(i), b = sx.getX(i + 1), c = sx.getX(i + 2); if (D.getZ(a) > 0.75 || P.getX(a) * s < 0.3 || Math.abs(P.getZ(a) - z) > 1 || Math.abs(P.getY(a) - y) > 1) continue;
        const ay = P.getY(a), az = P.getZ(a), by = P.getY(b) - ay, bz = P.getZ(b) - az, cy = P.getY(c) - ay, cz = P.getZ(c) - az, den = by * cz - cy * bz; if (Math.abs(den) < 1e-9) continue;
        const u = ((y - ay) * cz - cy * (z - az)) / den, v = (by * (z - az) - (y - ay) * bz) / den; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue; const w = 1 - u - v;
        out[0] = P.getX(a) * w + P.getX(b) * u + P.getX(c) * v; out[1] = UV.getX(a) * w + UV.getX(b) * u + UV.getX(c) * v; out[2] = UV.getY(a) * w + UV.getY(b) * u + UV.getY(c) * v; for (const [i, k] of [[3, 'getX'], [4, 'getY'], [5, 'getZ']]) out[i] = N[k](a) * w + N[k](b) * u + N[k](c) * v; return true;
      } return false;
    };
    const bits = [], hit = [0, 0, 0, 0, 0, 0];
    for (const s of [1, -1]) {
      // (rings of skin laid on him from well outside the eye to its edge: flush at the outside, swollen and folded near the lids)
      const RING = [0.31, 0.27, 0.235, 0.205, 0.18, 0.16, 0.144, 0.13, 0.119, 0.111, 0.105], UPS = [-0.02, 0.0, 0.008, 0.018, 0.024, 0.036, 0.04, 0.05, 0.05, 0.036, 0.0], SEG = 44, pos = [], ix = [];
      for (let j = 0; j < RING.length; j++) for (let i = 0; i < SEG; i++) {
        const a = (i / SEG) * TAU, up = Math.sin(a), rr = RING[j], y = EYE[1] + up * rr * (up > 0 ? 1 : 0.92), z = EYE[2] + Math.cos(a) * rr * 1.22, x = sideAt(s, y, z, hit) ? hit[0] : s * EYE[0], k = smoothstep(0.1, 0.2, rr), out = UPS[j] * (1 + 0.5 * up) + (j < 9 ? 0.006 * Math.sin(j * 2.4) * smoothstep(0.31, 0.2, rr) : 0);
        pos.push(lerp(s * EYE[0], x, k) + s * out, y, z); if (j < RING.length - 1) { const p = j * SEG + i, q = j * SEG + (i + 1) % SEG; ix.push(...(s > 0 ? [p, p + SEG, q, q, p + SEG, q + SEG] : [p, q, p + SEG, q, q + SEG, p + SEG])); }
      }
      const rim = new THREE.BufferGeometry(); rim.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); rim.setIndex(ix);
      const parts = [[rim, 0, 0]];
      for (const up of [1, -1]) { const l = new THREE.SphereGeometry(BALL * (up > 0 ? 1.13 : 1.08), 28, 12, 0, TAU, up > 0 ? 0 : Math.PI / 2, Math.PI / 2); l.translate(s * EYE[0], EYE[1], EYE[2]); parts.push([l, up, up > 0 ? 0 : -0.62]); }
      for (const [g, k, an] of parts) {
        g.computeVertexNormals(); const n = g.attributes.position.count, d = new Float32Array(n * 4), uv = new Float32Array(n * 2), lid = new Float32Array(n * 2), q = g.attributes.position;
        for (let i = 0; i < n; i++) { const dy = q.getY(i) - EYE[1], dz = q.getZ(i) - EYE[2], f = Math.max(1, 0.2 / Math.max(0.02, Math.hypot(dy, dz))); if (sideAt(s, EYE[1] + dy * f, EYE[2] + dz * f, hit)) { if (g === rim) { const N1 = g.attributes.normal, e = smoothstep(0.17, 0.29, Math.hypot(dy, dz / 1.22)); _n.fromBufferAttribute(N1, i).lerp(_a.set(hit[3], hit[4], hit[5]).normalize(), e).normalize(); N1.setXYZ(i, _n.x, _n.y, _n.z); } } else { const j = near(s * 0.74, EYE[1] + dy * f, EYE[2] + dz * f); hit[1] = UV.getX(j); hit[2] = UV.getY(j); } d.set([rEye, 0, 0, D.getW(near(s * 0.74, EYE[1] + dy * f, EYE[2] + dz * f))], i * 4); uv.set([hit[1], hit[2]], i * 2); lid.set([k, an], i * 2); }
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aData', new THREE.BufferAttribute(d, 4)); g.setAttribute('aLid', new THREE.BufferAttribute(lid, 2)); if (!g.attributes.normal) g.computeVertexNormals(); bits.push(g.toNonIndexed());
      }
    }
    const lids = new THREE.Mesh(mergeGeometries(bits), aged(share(swimMaterial(kit, b.sp, { instanced: false })), u, { lids: true })); lids.frustumCulled = false; lids.userData.shadowDone = true; lids.receiveShadow = true; G.add(lids);
    // ---- the eyes: a brown so dark it is nearly black, and a long low pupil
    const ball = new THREE.SphereGeometry(BALL, 40, 40); ball.rotateY(Math.PI / 2); // (looks along +z)
    { const p = ball.attributes.position, col = new Float32Array(p.count * 3), mix3 = (a, b, k) => a.map((v, i) => lerp(v, b[i], k)); for (let i = 0; i < p.count; i++) { const x = p.getX(i) / BALL, y = p.getY(i) / BALL, z = p.getZ(i), r = z < 0 ? 1 : Math.hypot(x, y), pu = Math.hypot(x * 0.78, y * 1.4); let c = mix3([0.05, 0.026, 0.012], [0.17, 0.09, 0.04], smoothstep(0.3, 0.72, r)); c = mix3(c, [0.012, 0.009, 0.008], smoothstep(0.7, 0.8, r)); c = mix3(c, [0.085, 0.066, 0.055], smoothstep(0.86, 0.95, r)); c = mix3([0.002, 0.002, 0.003], c, smoothstep(0.3, 0.42, pu)); col.set(c, i * 3); } ball.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
    const em = std({ color: 0xffffff, vertexColors: true, roughness: 0.12, metalness: 0 }, { key: 'oldWhaleEye', caustics: 0, rim: 0.1, fragEmissive: '{ vec3 hv = normalize(normalize(cameraPosition - vWPos) + vec3(0.15, 1.05, 0.2)); float hl = smoothstep(0.972, 0.99, dot(normalize(vWNrm), hv)); totalEmissiveRadiance += vec3(0.7, 0.85, 0.92) * hl * (0.25 + 0.75 * uDay) + diffuseColor.rgb * 0.3 * uDay; }' });
    this.balls = [1, -1].map((s) => { const m = new THREE.Mesh(ball, em); m.position.set(s * EYE[0], EYE[1], EYE[2]); G.add(m); return m; });
    // ---- barnacles, in crowds: where the water breaks on him, round the blowhole, on the fin and along the tail
    const R = mulberry32(77), crowds = [[0.2, 0.2, 5.5, 0.55, 26], [-0.45, -0.1, 4.9, 0.5, 20], [0.3, 0.6, 3.5, 0.45, 20], [-0.42, 0.6, 2.7, 0.5, 18], [0.7, -0.4, 4.0, 0.45, 18], [-0.72, 0.25, 0.9, 0.5, 14], [1.1, -0.85, 1.7, 0.5, 18], [-1.1, -0.85, 1.7, 0.5, 18], [0, 0.6, -2.3, 0.45, 16], [0.2, 0.35, -3.9, 0.5, 14], [-0.15, 0.4, -4.5, 0.4, 10], [0.9, 0, -5.5, 0.6, 14], [-0.9, 0, -5.6, 0.6, 14]], crust = [], up = new THREE.Vector3(0, 1, 0);
    const ix = src.index, tri = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], mids = []; for (let i = 0; i < ix.count; i += 3) { const m = [0, 0, 0]; let r = 0; for (let k = 0; k < 3; k++) { const j = ix.getX(i + k); m[0] += P.getX(j) / 3; m[1] += P.getY(j) / 3; m[2] += P.getZ(j) / 3; r = Math.max(r, D.getZ(j)); } mids.push(r > 0.75 ? null : m); }
    for (const [cx, cy, cz, cr, many] of crowds) {
      const near = []; mids.forEach((m, i) => { if (m && Math.hypot(m[0] - cx, m[1] - cy, m[2] - cz) < cr) near.push(i); }); if (!near.length) continue;
      for (let k = 0; k < many * W.crust; k++) {
        const i = near[Math.floor(R() * near.length)], m = mids[i], d = Math.hypot(m[0] - cx, m[1] - cy, m[2] - cz) / cr; if (R() < d * 0.75) continue;
        for (let c = 0; c < 3; c++) tri[c].fromBufferAttribute(P, ix.getX(i * 3 + c)); let u = R(), v = R(); if (u + v > 1) { u = 1 - u; v = 1 - v; } _a.copy(tri[0]).multiplyScalar(1 - u - v).addScaledVector(tri[1], u).addScaledVector(tri[2], v); _n.set(0, 0, 0); for (let c = 0; c < 3; c++) _n.add(_b.fromBufferAttribute(N, ix.getX(i * 3 + c))); _n.normalize();
        const g = barnacle(R), big = (0.022 + 0.062 * R() ** 2.2) * (1.3 - 0.6 * d), rr = D.getX(ix.getX(i * 3)) * (1 - u - v) + D.getX(ix.getX(i * 3 + 1)) * u + D.getX(ix.getX(i * 3 + 2)) * v; _q.setFromUnitVectors(up, _n).multiply(new THREE.Quaternion().setFromAxisAngle(up, R() * TAU));
        g.applyMatrix4(_m.compose(_a, _q, _b.set(big, big * (0.7 + 0.6 * R()), big))); const n = g.attributes.position.count, dd = new Float32Array(n * 4); for (let j = 0; j < n; j++) dd.set([rr, 0, 0, 1], j * 4); g.setAttribute('aData', new THREE.BufferAttribute(dd, 4)); crust.push(g);
      }
    }
    const cm = share(swimMaterial(kit, b.sp, { instanced: false })); for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) cm[k] = null;
    cm.vertexColors = true; cm.roughness = 0.95; cm.metalness = 0; cm.side = THREE.FrontSide; const ck = cm.customProgramCacheKey(); cm.customProgramCacheKey = () => ck + '_crust';
    const cr = new THREE.Mesh(mergeGeometries(crust), cm); cr.frustumCulled = false; cr.userData.shadowDone = true; cr.receiveShadow = true; G.add(cr);
    // ---- the glow of the itch as it hangs in the water round him: seen before anything else of him is
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 }, uP: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); float s = length(modelMatrix[0].xyz); c.xy += position.xy * s; c.z += 1.4; gl_Position = projectionMatrix * c; }',
      fragmentShader: 'uniform float uK, uP; varying vec2 vUv; void main(){ float d = length(vUv); if (d > 1.0) discard; float a = pow(1.0 - d, 2.4) * (0.3 + 0.1 * sin(uP * 6.2832)); gl_FragColor = vec4(vec3(1.0, 0.68, 0.3) * a * uK, a); }',
    })); this.halo.renderOrder = 7; this.halo.frustumCulled = false; this.halo.visible = false; game.scene.add(this.halo);
    this.spot = { z: 0, a: 0, k: 0, want: 0, zW: 0, aW: 0, slide: 1, z0: 0, a0: 0, p: new THREE.Vector3(), n: new THREE.Vector3(0, 1, 0) }; this.t = 0;
    this.keep = (p) => this.lens(p, this.game.player.pos);
  }

  show(v) { if (this.vis === v) return; this.vis = v; this.group.visible = v; if (!v) { this.halo.visible = false; this.u.uItch.value.w = 0; this.spot.k = this.spot.want = 0; } }
  place(pos, yaw, pitch = 0, roll = 0) { this.pos.copy(pos); this.yaw = yaw; this.pitch = pitch; this.roll = roll; }
  // he has been put somewhere else: nothing on him or beside him should feel a rush of speed
  jump() { this.fresh = true; }

  // the same swing the shader gives him, in meters (sealife.js, swimPose)
  offY(r) { const s = this.sp, k = this.swim, e = s.head + (1 - s.head) * Math.pow(r, s.pw), q = r - 0.45; return (Math.sin(k.x - s.k * r) * e * s.sweep * k.y - k.w * (q * q - 0.07)) * LEN; }
  offX(r) { const q = r - 0.32; return this.swim.z * q * q * LEN; }

  update(dt) {
    this.t += dt; const G = this.group, S = this.S, dy = this.fresh ? 0 : this.yaw - (this.yawWas ?? this.yaw);
    if (this.fresh) { this.vel.set(0, 0, 0); this.fresh = false; } else if (dt > 0) this.vel.copy(this.pos).sub(this.was).divideScalar(dt);
    this.was.copy(this.pos); this.yawWas = this.yaw; const yr = clamp(dy / Math.max(dt, 1e-4), -1.5, 1.5); this.yawV = yr;
    G.position.copy(this.pos); G.rotation.set(-this.pitch, this.yaw, this.roll, 'YXZ'); G.updateMatrixWorld(true); this.inv.copy(G.matrixWorld).invert();
    this.ph += dt * TAU * beatHz(this.sp, Math.max(1.4, this.speed), S / 2.1) * this.stroke; if (this.ph > 6283.18) this.ph -= 6283.18;
    this.bend = damp(this.bend, clamp(yr * 2.4, -0.45, 0.45), 1.2, dt);
    this.swim.set(this.ph, this.stroke, this.bend, this.arch);
    // ---- the itch: it slides over his skin rather than jumps
    const I = this.spot; I.k = damp(I.k, I.want, I.want > I.k ? 5 : 9, dt); if (I.slide < 1) { I.slide = Math.min(1, I.slide + dt / W.slideFor); const q = I.slide * I.slide * (3 - 2 * I.slide); I.z = lerp(I.z0, I.zW, q); I.a = lerp(I.a0, I.aW, q); }
    const u = this.u.uItch.value, beat = (this.t * 0.62) % 1; this.rest(I.z, I.a, _a); u.set(_a.x, _a.y, _a.z, I.k * (0.85 + 0.15 * Math.sin(this.t * 7))); this.u.uItch2.value.set(W.sore / S, beat, 0, 0);
    this.surf(I.z, I.a, I.p, I.n); this.halo.visible = this.vis && I.k > 0.01; this.halo.position.copy(I.p).addScaledVector(I.n, 0.5); this.halo.scale.setScalar(W.sore * 4.6); this.halo.material.uniforms.uK.value = I.k; this.halo.material.uniforms.uP.value = beat;
    // ---- his eyes
    this.lidK = damp(this.lidK, this.lidWant, 3.2, dt); this.blinkT = (this.blinkT ?? 4) - dt; if (this.blinkT < -0.5) this.blinkT = 3.5 + 4 * Math.abs(Math.sin(this.t * 3.7)); const bl = this.blinkT < 0 ? Math.sin(Math.min(1, -this.blinkT / 0.5) * Math.PI) : 0;
    this.u.uLid.value = lerp(-0.62, 0.62, clamp(Math.max(this.lidK, bl), 0, 1));
    const ey = this.offY(this.rEye), ex = this.offX(this.rEye);
    for (let i = 0; i < 2; i++) { const m = this.balls[i], s = i ? -1 : 1; m.position.set(s * EYE[0] + ex, EYE[1] + ey, EYE[2]); const g = this.gaze[i]; m.rotation.set(-g.y, s * Math.PI / 2 - s * g.x, 0, 'YXZ'); }
  }
  // he looks at the nearest of these (each eye at its own side), slowly: he has seen everything once
  look(list, dt) {
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, g = this.gaze[i]; let bx = 0.12, by = -0.05, bd = 60;
      for (const p of list) { if (!p) continue; _a.copy(p).applyMatrix4(this.inv); _a.x = (_a.x - s * EYE[0]) * s; _a.y -= EYE[1]; _a.z -= EYE[2]; const d = _a.length() * this.S; if (d < bd && _a.x > -0.3) { bd = d; bx = clamp(Math.atan2(_a.z, Math.max(0.05, _a.x)), -0.62, 0.62); by = clamp(Math.atan2(_a.y, Math.hypot(_a.x, _a.z)), -0.4, 0.55); } }
      g.x = damp(g.x, bx, 2.2, dt); g.y = damp(g.y, by, 2.2, dt); this.seen[i] = bd;
    }
  }
  eye(i, out) { const s = i ? -1 : 1; return out.set(s * (EYE[0] + 0.1), EYE[1] + this.offY(this.rEye), EYE[2]).applyMatrix4(this.group.matrixWorld); }

  // ---------------------------------------------------------------- where his skin is
  // at rest, in meters
  rest(z, a, out) { const s = shape(z); return out.set(Math.sin(a) * s[0], s[1] + Math.cos(a) * s[2], z); }
  surf(z, a, out, n = null) {
    const r = clamp((NOSE - z) / SPAN, 0, 1); this.rest(z, a, out); out.x += this.offX(r); out.y += this.offY(r);
    if (n) { const s = shape(z); n.set(Math.sin(a) / s[0], Math.cos(a) / s[2], 0).normalize().transformDirection(this.group.matrixWorld); }
    return out.applyMatrix4(this.group.matrixWorld);
  }
  // the blowhole, and which way it blows
  hole(out, n = null) { return this.surf(W.holeZ, 0, out, n); }
  near(x, y, z) {
    const r = clamp((NOSE - z) / SPAN, 0, 1); y -= this.offY(r); x -= this.offX(r); const s = shape(z), dy = y - s[1], q = Math.hypot(x / s[0], dy / s[2]), d = Math.hypot(x, dy);
    const g = q > 1e-3 ? d - d / q : -Math.min(s[0], s[2]), over = z > NOSE ? z - NOSE : z < -6 ? -6 - z : 0, f = this.fin;
    if (over > 0) return Math.hypot(Math.max(g, 0), over); if (Math.abs(z - f.z) > f.l + 1.2) return g;
    const fy = y - f.y, fz = z - f.z, fq = Math.hypot(x / 0.09, fy / f.h, fz / f.l), fd = Math.hypot(x, fy, fz); return fq > 1e-3 ? Math.min(g, fd - fd / fq) : -0.09;
  }
  gap(p) { _c.copy(p).applyMatrix4(this.inv); return this.near(_c.x, _c.y, _c.z) * this.S; }
  normal(p, out) {
    _c.copy(p).applyMatrix4(this.inv); const e = 0.05, g = this.near(_c.x, _c.y, _c.z);
    out.set(this.near(_c.x + e, _c.y, _c.z) - g, this.near(_c.x, _c.y + e, _c.z) - g, this.near(_c.x, _c.y, _c.z + e) - g);
    if (out.lengthSq() < 1e-9) out.set(0, 1, 0); return out.normalize().transformDirection(this.group.matrixWorld);
  }
  // how fast the piece of him beside a point is moving
  drift(p, out) { out.copy(this.vel); out.x += this.yawV * (p.z - this.pos.z); out.z -= this.yawV * (p.x - this.pos.x); return out; }

  // Keep a turtle out of him. Returns how hard it ran into him (units a second along his skin's normal), 0 if it does not touch him
  block(P, dt, pad = W.pad) {
    if (P.pos.distanceToSquared(this.pos) > (this.S * 7.5) ** 2) return 0;
    let hit = 0; const v = this.drift(P.pos, _b);
    for (let k = 0; k < 2; k++) {
      const g = this.gap(P.pos); if (g > pad + 0.5) return 0;
      const n = this.normal(P.pos, _n);
      if (k === 0 && g < pad + 0.25) { // (resting on him she goes where he goes)
        const c = Math.min(1, dt * 60) * smoothstep(pad + 0.25, pad + 0.05, g); P.pos.addScaledVector(v, dt * c); }
      const vn = (P.vel.x - 0) * n.x + P.vel.y * n.y + P.vel.z * n.z;
      if (g < pad) { if (vn < 0) { hit = Math.max(hit, -vn); P.vel.addScaledVector(n, -vn); } P.pos.addScaledVector(n, (pad - g) * (g < pad * 0.5 ? 1 : Math.min(1, dt * 22))); } else return hit;
    }
    return hit;
  }
  // The lens: along its line from the turtle until he is in the way, and up over him for what it lost
  lens(p, from) {
    if (!this.vis || p.distanceToSquared(this.pos) > (this.S * 8) ** 2) return p;
    const full = p.distanceTo(from); if (full < 0.05) return p;
    const clear = this.trace(from, p, full); if (clear < full) {
      const lost = full - clear; p.lerpVectors(from, p, clear / full); p.y += Math.min(lost * 0.55, 3.2); const f2 = p.distanceTo(from), c2 = this.trace(from, p, f2); if (c2 < f2) p.lerpVectors(from, p, c2 / f2); }
    const g = this.gap(p); if (g < W.lensPad) p.addScaledVector(this.normal(p, _n), W.lensPad - g);
    return p;
  }
  trace(from, to, full) {
    let s = 0.5; for (let i = 0; i < 14 && s < full; i++) { _a.lerpVectors(from, to, s / full); const g = this.gap(_a); if (g < W.lensPad * 0.6) return Math.max(0.4, s - 0.15); s += Math.max(0.25, g * 0.8); }
    return full;
  }
}
