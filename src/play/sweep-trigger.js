// Triggerfish. Anybody who has swum near a nest knows them: a plate with a small mouth, both eyes on you, one spine that goes up when
// it has made up its mind, and then it comes. They want the tail. Each lives in a hollow in the sand, takes one piece home at a time,
// and does not like it at all when somebody dashes back. Only for one alone (with two, the other one is the triggerfish)
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, damp, dampAngle, lerp, smoothstep, wrapAngle } from '../core/util.js';
import { SWEEP as W } from './tune.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _c = new THREE.Color(), _d = new THREE.Color();
const T = W.trigger;

function body() {
  const H = [[0, 0.075, 0.035], [0.1, 0.09, 0.045], [0.28, 0.25, 0.1], [0.46, 0.41, 0.15], [0.6, 0.46, 0.17], [0.74, 0.41, 0.16], [0.86, 0.27, 0.12], [0.95, 0.13, 0.07], [1, 0.05, 0.035]];
  const prof = (u, c) => { let i = 0; while (i < H.length - 2 && u > H[i + 1][0]) i++; const k = smoothstep(0, 1, (u - H[i][0]) / (H[i + 1][0] - H[i][0])); return lerp(H[i][c], H[i + 1][c], k); };
  const N = 26, S = 16, pos = [], idx = [];
  for (let i = 0; i <= N; i++) { const u = i / N, h = prof(u, 1), w = prof(u, 2), z = -0.62 + u * 1.25; for (let j = 0; j <= S; j++) { const a = (j / S) * 6.2832; pos.push(Math.sin(a) * w * (1 - 0.25 * Math.abs(Math.cos(a))), Math.cos(a) * h - 0.05 * smoothstep(0.7, 1, u), z); if (i < N && j < S) { const k = i * (S + 1) + j; idx.push(k, k + 1, k + S + 1, k + 1, k + S + 2, k + S + 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const skin = (x, y, z) => {
    _c.set('#b89b34').lerp(_d.set('#3d7f8c'), smoothstep(0.02, -0.4, y)).lerp(_d.set('#4a5a38'), smoothstep(0.1, 0.44, y) * 0.75);
    _c.lerp(_d.set('#e2bf4a'), smoothstep(0.22, 0.5, z) * smoothstep(0.05, -0.12, y)); // (the yellow chin)
    // two blue lines from the mouth back over the cheek, a dark one through the eye, a blue band round the tail
    for (const [b, k] of [[-0.06, 0.1], [-0.17, 0.1]]) { const l = b + (0.6 - z) * -0.18; if (z > 0.12 && Math.abs(y - l) < 0.026) _c.set('#2aa3e6'); }
    if (z > 0.2 && z < 0.36 && Math.abs(y - 0.24 + (z - 0.28) * 0.9) < 0.016) _c.set('#24333a');
    if (z < -0.5 && z > -0.575) _c.set('#2a86d6');
    const net = Math.sin(y * 34 + z * 30) * Math.sin(y * 34 - z * 30); return net > 0.55 && z < 0.25 ? _c.multiplyScalar(0.72) : _c;
  };
  const dress = (geo, color, fin = () => [0, 0, 0]) => { const q = geo.index ? geo.toNonIndexed() : geo, p = q.attributes.position, c = new Float32Array(p.count * 3), f = new Float32Array(p.count * 3); q.deleteAttribute('uv'); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), o = typeof color === 'function' ? color(x, y, z) : _c.set(color); c.set([o.r, o.g, o.b], i * 3); f.set(fin(x, y, z), i * 3); } q.setAttribute('color', new THREE.BufferAttribute(c, 3)); q.setAttribute('aFin', new THREE.BufferAttribute(f, 3)); return q; };
  const sheet = (n, m, f) => { const P = [], I = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { P.push(...f(i / n, j / m)); if (i < n && j < m) { const k = i * (m + 1) + j; I.push(k, k + 1, k + m + 1, k + 1, k + m + 2, k + m + 1); } } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setIndex(I); q.computeVertexNormals(); return q; };
  const parts = [dress(g, skin, (x, y, z) => [0, clamp((-0.3 - z) * 1.6, 0, 0.5), 0])];
  // the two long fins it swims with: they ripple from front to back, the body stays stiff
  for (const s of [1, -1]) parts.push(dress(sheet(14, 4, (u, v) => { const z = 0.12 - u * 0.62, base = s * (prof((z + 0.62) / 1.25, 1) - 0.03), h = 0.34 * (1 - u) ** 0.8 * (0.55 + 0.45 * Math.min(1, u * 7)) + 0.05; return [0, base + s * h * v, z - v * 0.2 * (1 - u * 0.4)]; }), (x, y) => _c.set('#c9a83c').lerp(_d.set('#2d93d8'), smoothstep(0.42, 0.72, Math.abs(y))), (x, y) => [clamp((Math.abs(y) - 0.2) * 1.6, 0, 1), 0, 0]));
  // the tail: a moon with two streamers
  parts.push(dress(sheet(3, 12, (u, v) => { const y = (v - 0.5) * 2; return [0, y * (0.09 + 0.3 * u + 0.1 * u * Math.abs(y)), -0.6 - u * (0.2 + 0.26 * Math.abs(y) ** 2.4)]; }), (x, y, z) => _c.set('#c2a03a').lerp(_d.set('#2d93d8'), smoothstep(0.24, 0.42, Math.abs(y))), (x, y, z) => [0, clamp(0.5 + (-0.6 - z) * 1.6, 0, 1.2), 0]));
  for (const s of [1, -1]) parts.push(dress(sheet(4, 4, (u, v) => [s * (0.15 + u * 0.2), -0.03 + (v - 0.5) * 0.17 * (0.4 + u), 0.24 - u * 0.12]), '#d8b84a', (x) => [clamp((Math.abs(x) - 0.15) * 3, 0, 0.7), 0, 0]));
  // THE spine
  parts.push(dress(sheet(1, 2, (u, v) => [0, 0.38 + v * 0.36 * (1 - u * 0.55), 0.26 - u * 0.22 - v * 0.1]), '#3b3a24', (x, y) => [0, 0, clamp((y - 0.38) * 3, 0, 1)]));
  for (const s of [1, -1]) { parts.push(dress(new THREE.SphereGeometry(0.066, 12, 10).scale(0.6, 1, 1).translate(s * 0.108, 0.235, 0.27), '#f3dc8c')); parts.push(dress(new THREE.SphereGeometry(0.036, 10, 8).scale(0.6, 1, 1).translate(s * 0.142, 0.232, 0.285), '#0d0f12')); }
  parts.push(dress(new THREE.SphereGeometry(0.05, 8, 6).scale(0.8, 0.9, 0.7).translate(0, -0.052, 0.63), '#f0ead2')); // (teeth like a small child's)
  return mergeGeometries(parts);
}

export class Triggers {
  constructor(game) {
    this.game = game;
    const n = (this.n = T.homes.length), geo = body(); this.st = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aState', this.st);
    const mat = std({ color: 0xbababa, vertexColors: true, roughness: 0.62, side: THREE.DoubleSide }, {
      key: 'sweeptrigger', caustics: 0.5, rim: 0.15, vertexHead: 'attribute vec3 aFin; attribute vec4 aState; varying float vPale;',
      vertexTransform: `transformed.x += sin(aState.x * 1.6 + position.z * 13.0) * aFin.x * 0.085; transformed.x += sin(aState.x) * aFin.y * 0.16;
        transformed.y -= aFin.z * (1.0 - aState.y) * 0.33; transformed.z -= aFin.z * (1.0 - aState.y) * 0.2; vPale = aState.z;`,
      fragHead: 'varying float vPale;', fragDiffuse: '{ float g = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.56, 0.5) * (0.5 + g), vPale * 0.8); }',
      fragEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.06;',
    });
    const mesh = (this.mesh = new THREE.InstancedMesh(geo, mat, n)); mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.userData.shadowDone = true; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.name = 'sweep:trigger'; game.scene.add(mesh);
    this.list = T.homes.map((h, i) => ({ i, home: new THREE.Vector3(), pos: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, ph: i * 2, spine: 0, pale: 0, state: 'home', t: 0, next: 0, sp: 0, has: -1, aim: 3, spin: 0 }));
    this.on = false;
  }
  start(t, floor) {
    this.on = true; this.mesh.count = this.n; this.mesh.visible = true;
    this.list.forEach((f, i) => { const h = T.homes[i], x = W.at[0] + h[0], z = W.at[1] + h[1]; f.home.set(x, floor(x, z) + 0.75, z); f.pos.copy(f.home); f.yaw = i * 2; f.pitch = f.roll = f.spin = f.pale = f.spine = f.sp = 0; f.state = 'home'; f.t = 0; f.has = -1; f.next = t + T.first[i]; });
  }
  stop() { this.on = false; this.mesh.count = 0; this.mesh.visible = false; }
  steer(f, to, speed, turn, dt) {
    _v.copy(to).sub(f.pos); const l = Math.max(0.01, _v.length()), yaw = Math.atan2(_v.x, _v.z), e = wrapAngle(yaw - f.yaw);
    f.yaw += clamp(e * 5, -turn, turn) * dt; f.pitch = damp(f.pitch, clamp(Math.asin(clamp(_v.y / l, -1, 1)), -0.9, 0.9), 6, dt); f.roll = damp(f.roll, clamp(-e * 0.8, -0.7, 0.7), 6, dt);
    f.sp = damp(f.sp, speed * (1 - 0.5 * Math.min(1, Math.abs(e) / 1.8)), 5, dt);
    const c = Math.cos(f.pitch); f.pos.x += Math.sin(f.yaw) * c * f.sp * dt; f.pos.z += Math.cos(f.yaw) * c * f.sp * dt; f.pos.y += Math.sin(f.pitch) * f.sp * dt;
    return l;
  }
  // S: { t, P, n: pieces on her tail, at: their places, calm(p), dash: is she dashing, bite(f, i): it has reached piece i, drop(f), floor(x, z), play }
  update(dt, S) {
    const { t, P } = S, hard = clamp(t / W.time, 0, 1);
    for (const f of this.list) {
      f.t += dt; const was = f.state, go = (s) => { f.state = s; f.t = 0; };
      const near = f.pos.distanceTo(P.pos);
      // she dashes at it: it had not thought of that
      if (S.dash && near < T.boop && f.state !== 'tumble' && f.state !== 'home') { if (f.has >= 0) S.drop(f); go('tumble'); f.spin = 1; f.next = t + T.sulk; S.booped(f); _w.copy(f.pos).sub(P.pos).setLength(9); f.kick = f.kick || new THREE.Vector3(); f.kick.copy(_w); }
      if (f.state === 'home') { // in its hollow, turning to look at whoever goes by
        f.pos.lerp(_w.copy(f.home).setY(f.home.y + 0.14 * Math.sin(t * 1.7 + f.i)), 1 - Math.exp(-3 * dt)); f.sp = damp(f.sp, 0, 4, dt); f.pitch = damp(f.pitch, 0.12, 3, dt); f.roll = damp(f.roll, 0, 4, dt); f.yaw = dampAngle(f.yaw, Math.atan2(P.pos.x - f.pos.x, P.pos.z - f.pos.z), 4, dt);
        if (t > f.next && S.n > W.safe && !this.list.some((q) => q !== f && (q.state === 'look' || q.state === 'go')) && !S.quiet) { go('look'); f.aim = Math.min(S.n - 1, W.safe + Math.floor(Math.random() * (S.n - W.safe) * 0.7)); S.warn(f); }
      } else if (f.state === 'look') { // out it comes, up goes the spine. This is all the warning there is
        _w.copy(f.home); _w.y += 1.7 * smoothstep(0, 0.5, f.t); f.pos.lerp(_w, 1 - Math.exp(-6 * dt)); const a = S.at[Math.min(S.n - 1, f.aim)] || P.pos; f.yaw = dampAngle(f.yaw, Math.atan2(a.x - f.pos.x, a.z - f.pos.z) + 0.25 * Math.sin(f.t * 30) * (f.t > 0.5 ? 1 : 0), 9, dt);
        if (f.t > lerp(T.warn[0], T.warn[1], hard)) { if (S.n > W.safe) { go('go'); f.sp = 3; } else { go('back'); f.next = t + 3; } }
      } else if (f.state === 'go') {
        if (S.n <= W.safe) { go('back'); f.next = t + 4; } else {
          const i = Math.min(S.n - 1, f.aim), a = S.at[i], l = f.pos.distanceTo(a);
          // (it swims to where the piece will be, not to where it is)
          _w.copy(a); if (i > 0 && l > 1.4) { _v.copy(S.at[Math.max(0, i - 1)]).sub(a).normalize(); _w.addScaledVector(_v, Math.min(5, (l / 12) * P.vel.length())); }
          this.steer(f, _w, lerp(T.pace[0], T.pace[1], hard), 4.6, dt);
          if (S.calm(f.pos)) { go('sulk'); f.next = t + 5; S.balked(f); } else if (l < 0.95) { S.bite(f, i); go(f.has >= 0 ? 'carry' : 'back'); f.next = t + lerp(T.gap[0], T.gap[1], hard) * (0.8 + 0.5 * Math.random()); } else if (f.t > T.tire) { go('sulk'); f.next = t + 3.5; }
        }
      } else if (f.state === 'carry' || f.state === 'back') {
        const l = this.steer(f, _w.copy(f.home).setY(f.home.y + (f.pos.distanceTo(f.home) > 4 ? 1.6 : 0)), f.state === 'carry' ? T.carry : 6, 3.6, dt);
        if (l < 1.1) { if (f.has >= 0) S.keep(f); go('home'); }
      } else if (f.state === 'sulk') { // it stands on its head for a while and thinks about what happened
        f.sp = damp(f.sp, 0, 5, dt); f.pitch = damp(f.pitch, -1.05, 4, dt); f.roll = damp(f.roll, 0.5 * Math.sin(f.t * 3), 4, dt); if (f.t > 1.6) go('back');
      } else if (f.state === 'tumble') {
        f.pos.addScaledVector(f.kick, dt); f.kick.multiplyScalar(Math.exp(-2.6 * dt)); f.roll += 11 * dt * (1 - f.t / 1.1); f.pitch += 5 * dt * (1 - f.t / 1.1); if (f.t > 1.1) { f.roll = wrapAngle(f.roll); f.pitch = wrapAngle(f.pitch); go('back'); }
      }
      const lo = S.floor(f.pos.x, f.pos.z) + 0.6; if (f.pos.y < lo) f.pos.y = damp(f.pos.y, lo, 10, dt); f.pos.y = Math.min(f.pos.y, -2);
      f.spine = damp(f.spine, f.state === 'look' || f.state === 'go' ? 1 : 0, 12, dt); f.pale = damp(f.pale, f.state === 'tumble' || (f.state === 'back' && f.next - t > 5) ? 1 : 0, 5, dt);
      f.ph += dt * (5 + f.sp * 1.7 + (f.state === 'go' ? 8 : 0)); if (was !== f.state && f.state === 'home') f.pitch = wrapAngle(f.pitch);
    }
    this.draw();
  }
  mouth(f, out) { const c = Math.cos(f.pitch); return out.set(Math.sin(f.yaw) * c, Math.sin(f.pitch), Math.cos(f.yaw) * c).multiplyScalar(0.95 * T.size).add(f.pos); }
  draw() {
    for (const f of this.list) { _q.setFromEuler(_e.set(-f.pitch, f.yaw, f.roll, 'YXZ')); _m.compose(f.pos, _q, _s.set(T.size, T.size, T.size)).toArray(this.mesh.instanceMatrix.array, f.i * 16); this.st.array.set([f.ph, f.spine, f.pale, 0], f.i * 4); }
    this.mesh.instanceMatrix.needsUpdate = true; this.st.needsUpdate = true;
  }
}
