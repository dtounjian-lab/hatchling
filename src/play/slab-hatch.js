// The cargo hatch of the old freighter, rolled this far by some storm: a steel frame standing in the sand, planks for a floor,
// and over it a lid of rusted bars that turns on its back edge. Through the bars one sees who is in there.
//
//   its own space   the middle of the floor is (0, 0, 0), the way in is +z, the hinge is at the back (-z), x runs along it
//   lift            0 closed .. 1 open. kick() makes it jump: somebody is pushing from below
//   keep(P, key)    makes it solid for one turtle: over the lid, along the frame, in and out where the gap is wide enough
//   inside          key -> true: that one is under the lid
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/shared.js';
import { clamp, damp, mulberry32 } from '../core/util.js';
import { groundHeight } from '../world/terrain.js';
import { SLAB as K } from './tune.js';

const _c = new THREE.Color(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const paint = (g, f) => { const p = g.attributes.position, a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { _c.set(f(p.getX(i), p.getY(i), p.getZ(i), i)); a.set([_c.r, _c.g, _c.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d, Math.max(1, Math.round(w / 0.7)), 1, Math.max(1, Math.round(d / 0.7))).translate(x, y, z);

// old iron in the sea: rust in patches, a pale crust along what is up, and nothing shines
const RUST = {
  fragHead: 'float slabK; uniform vec4 uPeek;',
  // (while somebody is under the bars, a window opens in them between her and the lens)
  fragDiffuse: `if (uPeek.w > 0.01) { vec3 pa = cameraPosition, pd = uPeek.xyz - pa; float pt = dot(vWPos - pa, pd) / dot(pd, pd); if (pt < 1.0) { float pq = distance(vWPos, pa + pd * pt) / max(0.3, pt); if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < uPeek.w * smoothstep(2.9, 2.2, pq)) discard; } }
  {
    vec3 q = vObj * 1.0; float a = vnoise(q.xz * 2.6 + q.y * 3.1), b = vnoise(q.xz * 11.0 + q.yy * vec2(9.0, -7.0)), c = vnoise(q.zx * 0.8 + q.y * 1.9 + 9.0);
    slabK = smoothstep(0.15, 0.6, a * 0.55 + b * 0.45);
    vec3 iron = vec3(0.12, 0.07, 0.052), rust = mix(vec3(0.3, 0.1, 0.036), vec3(0.46, 0.185, 0.06), b), crust = vec3(0.44, 0.4, 0.31);
    vec3 k = mix(iron, rust, 0.35 + 0.65 * slabK);
    k = mix(k, crust, smoothstep(0.56, 0.78, c * 0.55 + b * 0.45) * (0.25 + 0.75 * smoothstep(0.2, 0.9, normalize(vWNrm).y)) * 0.7);
    diffuseColor.rgb *= k * 1.15;
  }`,
  fragRoughness: 'roughnessFactor = mix(0.62, 0.95, slabK);',
};

export class Hatch {
  constructor(game, treasures) {
    this.game = game;
    const W = K.wide, D = K.deep, R = K.rim, x = K.at[0], z = K.at[1], reef = game.reef;
    let hi = -1e9; const S = (a, b) => (reef ? Math.max(reef.surface(a, b), groundHeight(a, b)) : groundHeight(a, b)), cs = Math.cos(K.yaw), sn = Math.sin(K.yaw);
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const a = (i / 4) * W / 2, b = (j / 4) * D / 2; hi = Math.max(hi, S(x + a * cs + b * sn, z - a * sn + b * cs)); }
    this.y = hi + 0.05; this.S = S; this.cs = cs; this.sn = sn;
    this.root = new THREE.Group(); this.root.position.set(x, this.y, z); this.root.rotation.y = K.yaw; this.root.name = 'slab'; game.scene.add(this.root);
    const iron = std({ color: 0xffffff, roughness: 0.85, metalness: 0.15 }, { key: 'slabiron', caustics: 0.16, uniforms: { uPeek: { value: this.peek = new THREE.Vector4(0, 0, 0, 0) } }, ...RUST });
    // ---- the frame, down into the sand
    const deep = 1.9, h = R + deep, y = R - h / 2, t = 0.2, parts = [box(W + 0.4, h, t, 0, y, -D / 2 - t / 2), box(W + 0.4, h, t, 0, y, D / 2 + t / 2), box(t, h, D, -W / 2 - t / 2, y, 0), box(t, h, D, W / 2 + t / 2, y, 0)];
    for (const s of [-1, 1]) { parts.push(box(W + 0.8, 0.14, 0.42, 0, R - 0.5, s * (D / 2 + 0.3)), box(0.42, 0.14, D + 0.8, s * (W / 2 + 0.3), R - 0.5, 0)); for (let i = -3; i <= 3; i++) { parts.push(box(0.1, R + 0.5, 0.36, i * (W / 7.2), R / 2 - 0.75, s * (D / 2 + 0.32))); if (Math.abs(i) < 3) parts.push(box(0.36, R + 0.5, 0.1, s * (W / 2 + 0.32), R / 2 - 0.75, i * (D / 5.6))); } }
    this.frame = new THREE.Mesh(mergeGeometries(parts), iron); this.frame.castShadow = this.frame.receiveShadow = true; this.root.add(this.frame);
    // ---- old planks for a floor, with sand blown into the corners
    const r = mulberry32(5), planks = []; const n = 12; for (let i = 0; i < n; i++) { const w = W / n, k = 0.75 + 0.5 * r(); const hue = new THREE.Color(0.17 * k, 0.125 * k, 0.085 * k); planks.push(paint(box(w - 0.05, 0.16, D, -W / 2 + (i + 0.5) * w, -0.08 - 0.03 * r(), 0), () => hue)); }
    this.floor = new THREE.Mesh(mergeGeometries(planks), std({ color: 0xffffff, vertexColors: true, roughness: 0.95 }, { key: 'slabwood', caustics: 0.55,
      fragDiffuse: `{ float g = vnoise(vec2(vObj.x * 22.0, vObj.z * 1.3)); diffuseColor.rgb *= 0.7 + 0.6 * g; float e = max(abs(vObj.x) / ${(W / 2).toFixed(2)}, abs(vObj.z) / ${(D / 2).toFixed(2)}); float s = smoothstep(0.72, 1.02, e + 0.3 * (vnoise(vObj.xz * 1.6) - 0.5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.58, 0.46), s * 0.85); }` }));
    this.floor.receiveShadow = true; this.root.add(this.floor);
    // ---- the lid: bars both ways in a heavy frame, a ring at the corner to take hold of
    const L = [], b = 0.24; L.push(box(W + 0.3, b, 0.34, 0, 0, 0.1), box(W + 0.3, b, 0.34, 0, 0, D - 0.05), box(0.34, b, D, -W / 2, 0, D / 2), box(0.34, b, D, W / 2, 0, D / 2));
    const nx = Math.round(W / K.mesh), nz = Math.round(D / K.mesh); for (let i = 1; i < nx; i++) L.push(box(0.1, 0.17, D, -W / 2 + (i / nx) * W, 0.01, D / 2)); for (let i = 1; i < nz; i++) L.push(box(W, 0.11, 0.1, 0, -0.03, (i / nz) * D));
    for (const s of [-1, 1]) L.push(new THREE.TorusGeometry(0.34, 0.07, 8, 20).rotateY(0.5 * s).translate(s * (W / 2 - 0.15), 0.32, D + 0.02), new THREE.CylinderGeometry(0.15, 0.15, 0.9, 10).rotateZ(Math.PI / 2).translate(s * W * 0.3, 0, 0));
    // (a hundred years of small lodgers on it)
    for (let i = 0; i < 46; i++) { const e = r() < 0.5, px = e ? (r() < 0.5 ? -1 : 1) * W / 2 + (r() - 0.5) * 0.3 : (r() - 0.5) * W, pz = e ? r() * D : r() < 0.5 ? 0.1 + (r() - 0.5) * 0.3 : D - 0.05 + (r() - 0.5) * 0.3, q = 0.05 + 0.07 * r(); L.push(new THREE.CylinderGeometry(q * 0.45, q, q * 1.5, 7).rotateX((r() - 0.5) * 0.5).translate(px, 0.12 + q * 0.6, pz)); }
    this.lid = new THREE.Group(); this.lid.position.set(0, R + 0.1, -D / 2); this.root.add(this.lid);
    this.bars = new THREE.Mesh(mergeGeometries(L.map((g) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; })), iron); this.bars.castShadow = this.bars.receiveShadow = true; this.lid.add(this.bars);
    // ---- the gold: small heaps of coins, and one good thing a turn
    const heap = [], cr = mulberry32(11); for (let i = 0; i < 15; i++) { const lay = i < 9 ? 0 : i < 13 ? 1 : 2, a = i * 2.4, d = lay === 0 ? 0.16 + 0.3 * cr() : lay === 1 ? 0.13 + 0.06 * cr() : 0.05, g = new THREE.CylinderGeometry(0.155, 0.155, 0.036, 18, 1); g.rotateX((cr() - 0.5) * (lay ? 0.5 : 0.25)).rotateY(cr() * 6).translate(Math.cos(a) * d, 0.03 + lay * 0.05 + 0.02 * cr(), Math.sin(a) * d); heap.push(g.toNonIndexed()); }
    this.gold = std({ color: 0xffb83a, roughness: 0.28, metalness: 0.55, emissive: 0xa05c08, emissiveIntensity: 0.7 }, { key: 'slabgold', caustics: 1.2, rim: 0.3 });
    const hg = mergeGeometries(heap); this.coins = [];
    for (let i = 0; i < K.coins; i++) { const m = new THREE.Mesh(hg, this.gold); m.castShadow = true; m.scale.setScalar(K.coinSize); game.scene.add(m); this.coins.push(m); }
    this.prizes = ['lantern', 'compass', 'bell', 'cup'].map((id) => { const g = treasures.make(id); g.scale.setScalar(1.15); g.visible = false; game.scene.add(g); return g; });
    // ---- what holds it for one alone, from trusty to very much not
    this.props = [this.stone(), this.barrel(), this.sponge(), this.urchin()]; for (const p of this.props) { p.visible = false; this.root.add(p); }
    this.lift = 0; this.jump = 0; this.shake = 0; this.inside = {}; this.was = {};
  }
  stone() { const g = new THREE.IcosahedronGeometry(0.6, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); const k = 1 + 0.16 * Math.sin(_v.x * 5 + _v.y * 3) * Math.sin(_v.z * 4 + 1); p.setXYZ(i, _v.x * k * 0.95, _v.y * k, _v.z * k); } g.computeVertexNormals(); const m = new THREE.Mesh(g, std({ color: 0x8c8672, roughness: 0.95 }, { key: 'slabstone', caustics: 0.7, detail: { scale: 5, strength: 0.4 } })); return this.prop(m, 0.6); }
  barrel() { const pts = []; for (let i = 0; i <= 12; i++) { const u = i / 12; pts.push(new THREE.Vector2(0.42 + 0.15 * Math.sin(u * Math.PI), u * 1.2 - 0.6)); } const g = new THREE.LatheGeometry(pts, 22), m = new THREE.Mesh(paint(g, (x, y) => (Math.abs(Math.abs(y) - 0.42) < 0.07 ? '#3a2a20' : '#7d5531')), std({ color: 0xffffff, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }, { key: 'slabbarrel', caustics: 0.7 })); return this.prop(m, 0.6); }
  sponge() { const g = new THREE.SphereGeometry(0.6, 34, 24), p = g.attributes.position; for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); const k = 1 - 0.07 * Math.abs(Math.sin(_v.x * 13) * Math.sin(_v.y * 12 + 1) * Math.sin(_v.z * 13 + 2)) * 3; p.setXYZ(i, _v.x * k * 1.05, _v.y * k, _v.z * k); } g.computeVertexNormals(); const m = new THREE.Mesh(g, std({ color: 0xe0a02c, roughness: 1 }, { key: 'slabsponge', caustics: 0.7, detail: { scale: 14, strength: 0.7 } })); return this.prop(m, 0.6); }
  // (a sea biscuit would crack. This one minds, and says so)
  urchin() { const L = [new THREE.SphereGeometry(0.34, 20, 14).toNonIndexed()], r = mulberry32(3); for (let i = 0; i < 120; i++) { const y = 1 - (2 * (i + 0.5)) / 120, a = i * 2.39996, q = Math.sqrt(1 - y * y), g = new THREE.ConeGeometry(0.022, 0.36 + 0.1 * r(), 4).translate(0, 0.45, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), _v.set(q * Math.cos(a), y, q * Math.sin(a)))); L.push(g.toNonIndexed()); } const m = new THREE.Mesh(mergeGeometries(L), std({ color: 0x4a2350, roughness: 0.6 }, { key: 'slaburchin', caustics: 0.6, rim: 0.3 })); return this.prop(m, 0.62); }
  prop(m, h) { m.castShadow = true; m.position.y = h; const g = new THREE.Group(); g.add(m); g.userData.h = h; g.position.set(K.wide / 2 - 0.12, K.rim, (2 * h) / Math.tan(K.open) - K.deep / 2 + 0.1); return g; }

  // ---------------------------------------------------------------- where things are
  toWorld(x, y, z, out = _v) { return out.set(K.at[0] + x * this.cs + z * this.sn, this.y + y, K.at[1] - x * this.sn + z * this.cs); }
  toLocal(p, out = _w) { const dx = p.x - K.at[0], dz = p.z - K.at[1]; return out.set(dx * this.cs - dz * this.sn, p.y - this.y, dx * this.sn + dz * this.cs); }
  get angle() { return this.lift * K.open + this.jump; }
  // how high the lid is over the floor, so far from the hinge
  over(z) { return K.rim + 0.1 + (z + K.deep / 2) * Math.tan(this.angle); }
  gap(z) { return this.over(z) - K.rim - 0.1; }
  handle(side = 1, out = _v) { const a = this.angle, D = K.deep; return this.toWorld(side * (K.wide / 2 + K.stand), K.rim + 0.1 + Math.sin(a) * D + 0.15, -K.deep / 2 + Math.cos(a) * D * 0.96, out); }

  // Solid for one turtle. key: who (each has a memory of which side of the lid it is on)
  keep(P, key, dt, shut = false) {
    const l = this.toLocal(P.pos), hw = K.wide / 2, hd = K.deep / 2, foot = Math.abs(l.x) < hw && Math.abs(l.z) < hd, zz = clamp(l.z, -hd, hd), top = this.over(zz), open = this.gap(zz) > K.squeeze && !shut;
    if (Math.abs(l.x) > hw + 6 || Math.abs(l.z) > hd + 6) { this.inside[key] = false; return; }
    let x = l.x, y = l.y, z = l.z, hit = false;
    if (this.inside[key]) {
      if (!foot) { if (open) this.inside[key] = false; else { x = clamp(x, -hw + 0.7, hw - 0.7); z = clamp(z, -hd + 0.7, hd - 0.7); hit = true; } }
      else if (!open || (Math.abs(x) < hw - 1.3 && z < hd - 1.3)) { const a = hw - 0.75, b = hd - 0.75; if (Math.abs(x) > a || Math.abs(z) > b) { x = damp(x, clamp(x, -a, a), 12, dt); z = damp(z, clamp(z, -b, b), 12, dt); } }
      else y = Math.max(y, damp(y, K.rim + 0.5, 9, dt)); // (over the frame, on the way out)
      y = clamp(y, 0.42, Math.max(0.5, top - 0.42));
    } else if (foot) {
      if (y > top - 0.15) { if (y < top + 0.55) { y = damp(y, top + 0.55, 16, dt); if (P.vel && P.vel.y < 0) P.vel.y *= 0.5; } }
      else if (open) this.inside[key] = true;
      else { const a = hw - Math.abs(x), b = hd - Math.abs(z); if (a < b) x = Math.sign(x) * (hw + 0.35); else z = Math.sign(z) * (hd + 0.35); hit = true; }
    } else if (y < K.rim + 0.5 && y > -2 && Math.abs(x) < hw + 1.3 && Math.abs(z) < hd + 1.3) {
      if (open) y = damp(y, K.rim + 0.55, 8, dt); else { const a = Math.abs(x) - hw, b = Math.abs(z) - hd; if (a > b) x = Math.sign(x) * Math.max(Math.abs(x), hw + 0.9); else z = Math.sign(z) * Math.max(Math.abs(z), hd + 0.9); }
    }
    if (x !== l.x || y !== l.y || z !== l.z) this.toWorld(x, y, z, P.pos);
    if (hit && P.vel) P.vel.multiplyScalar(0.4);
  }

  kick(k = 0.09) { this.jump = Math.max(this.jump, k); }
  update(dt, t) {
    this.jump = damp(this.jump, 0, 9, dt);
    this.lid.rotation.x = -(this.angle + this.shake * 0.012 * Math.sin(t * 47) * (0.6 + 0.4 * Math.sin(t * 13)));
  }
  show(v) { this.root.visible = v; if (!v) { for (const c of this.coins) c.visible = false; for (const p of this.prizes) p.visible = false; } }
}
