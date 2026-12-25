// Everything the bottle game draws in the sea: the bottle itself (glass, cork, a roll of paper you can see through the
// glass), the sand it lies in, the holes dug in the wrong places, a glint, a stream of ducks and one very large bubble.
// All of it is made once and hidden; nothing is made while somebody plays.
import * as THREE from 'three';
import { std, U } from '../core/shared.js';
import { part, weld, lathe, toyMaterial } from './treasures.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _x = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0), _t = new THREE.Quaternion();
export const LENGTH = 1.3; // from the foot of the bottle to the top of its cork, in the world

let GLASS = null;
// Old brown glass, a rum bottle's: against all this blue and green it is the one warm thing. Thin where one looks straight
// through it, dark and bright at its edges
const glass = () => (GLASS ||= std({ color: 0xc27a1e, roughness: 0.08, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.3 }, {
  key: 'bottleGlass', caustics: 0.35, rim: 0.7,
  fragDiffuse: '{ float fr = 1.0 - abs(dot(normalize(vWNrm), normalize(cameraPosition - vWPos))); diffuseColor.a = mix(0.5, 0.98, fr); diffuseColor.rgb *= mix(1.0, 0.42, fr); }',
  fragEmissive: 'totalEmissiveRadiance += vec3(0.13, 0.05, 0.005) * (0.25 + 0.75 * uDay);',
}));

export class BottleThing {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.name = 'bottle'; this.group.visible = false;
    const body = lathe([[0, 0.02], [0.09, 0.035], [0.135, 0], [0.15, 0.02], [0.155, 0.07], [0.155, 0.5], [0.15, 0.56], [0.12, 0.635], [0.075, 0.69], [0.058, 0.74], [0.054, 0.86], [0.066, 0.87], [0.07, 0.9], [0.066, 0.925], [0.046, 0.93], [0.042, 0.86]], 26);
    this.glass = new THREE.Mesh(body, glass()); this.glass.renderOrder = 2;
    // the letter, rolled and tied, and the cork
    const scroll = lathe([[0, 0], [0.062, 0], [0.066, 0.01], [0.066, 0.4], [0.062, 0.41], [0.045, 0.405], [0.045, 0.385], [0.02, 0.385], [0, 0.38]], 18);
    this.paper = new THREE.Mesh(weld([part(scroll, '#efe0bd', { rough: 0.95 }), part(new THREE.TorusGeometry(0.069, 0.009, 6, 20).rotateX(Math.PI / 2), '#b8352c', { rough: 0.8, at: [0, 0.2, 0] }), part(new THREE.SphereGeometry(0.017, 8, 6), '#b8352c', { rough: 0.8, at: [0, 0.2, 0.076] })]), toyMaterial());
    this.cork = new THREE.Mesh(weld([part(lathe([[0, -0.07], [0.036, -0.07], [0.046, 0.0], [0.05, 0.07], [0.044, 0.078], [0, 0.078]], 16), (x, y, z) => ((Math.sin(x * 190 + z * 120) + Math.sin(y * 170 + x * 90)) > 1.1 ? '#8a6038' : '#c3965c'), { rough: 0.95 })]), toyMaterial());
    this.group.add(this.paper, this.cork, this.glass);
    for (const m of [this.paper, this.cork]) m.castShadow = true;
    scene.add(this.group);
    this.reset();
  }
  reset(size = 1) {
    this.group.scale.setScalar(LENGTH * size); this.group.rotation.set(0, 0, 0); this.group.visible = false;
    this.paper.visible = this.cork.visible = true; this.paper.position.set(0.02, 0.05, 0.03); this.paper.rotation.set(0.1, 0.4, -0.08); this.paper.scale.setScalar(1);
    this.cork.position.set(0, 0.94, 0); this.cork.rotation.set(0, 0, 0);
    return this;
  }
  // stand it (or lay it) here: lean 0 is upright, yaw the way its neck points when it leans
  put(p, yaw, lean, spin = 0) { this.group.visible = true; this.group.position.copy(p); this.group.quaternion.setFromEuler(_e.set(lean, yaw, 0, 'YXZ')); if (spin) this.group.quaternion.multiply(_q.setFromAxisAngle(_s.set(0, 1, 0), spin)); return this; }
  hide() { this.group.visible = false; }
}

// A little heap of sand, and the dents of the holes dug in the wrong places
export class SandWork {
  // sand: the seabed's own material, so a heap has the same grain, ripples and light as what it lies on
  constructor(scene, sand, holes = 14) {
    const bump = (seed) => {
      const R = 9, S = 34, pos = [], idx = [], uv = [];
      for (let r = 0; r <= R; r++) for (let i = 0; i < S; i++) {
        const k = r / R, a = (i / S) * Math.PI * 2, w = 1 + 0.12 * Math.sin(a * 3 + seed) + 0.07 * Math.sin(a * 5 + seed * 2.1);
        const y = seed ? 0.17 * Math.exp(-((k - 0.62) ** 2) / 0.025) * (1 + 0.35 * Math.sin(a * 4 + seed)) + 0.035 * (1 - k) - 0.06 * k * k : 0.36 * (0.5 + 0.5 * Math.cos(Math.PI * k)) * (1 + 0.12 * Math.sin(a * 3)) - 0.05 * k;
        pos.push(Math.cos(a) * k * w, y, Math.sin(a) * k * w);
        uv.push(0, 0);
        if (r < R) { const p = r * S + i, q = r * S + ((i + 1) % S); idx.push(p, q, p + S, q, q + S, p + S); }
      }
      const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setIndex(idx); o.computeVertexNormals();
      // (the seabed turns to rock where it is steep, and this heap is only sand: so its sides say they are nearly flat)
      const N = o.attributes.normal; for (let i = 0; i < N.count; i++) { _s.set(N.getX(i) * 0.34, N.getY(i) * 0.34 + 0.66, N.getZ(i) * 0.34).normalize(); N.setXYZ(i, _s.x, _s.y, _s.z); }
      return o;
    };
    this.heap = new THREE.Mesh(bump(0), sand); this.heap.receiveShadow = true; this.heap.visible = false;
    this.holes = new THREE.InstancedMesh(bump(1.7), sand, holes); this.holes.receiveShadow = true; this.holes.frustumCulled = false; this.holes.visible = false; this.most = holes; this.n = 0;
    // (and the dark at the bottom of a hole)
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 3, 32, 32, 31); g.addColorStop(0, '#fff'); g.addColorStop(0.45, '#bbb'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    this.dark = new THREE.InstancedMesh(new THREE.CircleGeometry(0.56, 26).rotateX(-Math.PI / 2).translate(0, 0.075, 0), new THREE.MeshBasicMaterial({ color: 0x2b2a1e, alphaMap: new THREE.CanvasTexture(c), transparent: true, opacity: 0.62, depthWrite: false }), holes); this.dark.frustumCulled = false; this.dark.visible = false;
    scene.add(this.heap, this.holes, this.dark);
  }
  // k: 0 flat, 1 a full heap
  // n: which way the sand faces there, so nothing sticks out of a slope
  pile(p, k, n, wide = 0.95) { this.heap.visible = k > 0.01; this.heap.quaternion.setFromUnitVectors(UP, n); this.heap.position.copy(p); this.heap.scale.set(wide * (0.6 + 0.4 * k), Math.max(0.01, k) * wide, wide * (0.6 + 0.4 * k)); }
  hole(p, size, yaw, n) { const i = this.n++ % this.most; this.holes.count = Math.min(this.n, this.most); this.holes.visible = true; _m.compose(_p.copy(p), _q.setFromUnitVectors(UP, n).multiply(_t.setFromAxisAngle(UP, yaw)), _s.set(size, size, size)); for (const h of [this.holes, this.dark]) { h.count = this.holes.count; h.visible = true; h.setMatrixAt(i, _m); h.instanceMatrix.needsUpdate = true; } }
  clear() { this.heap.visible = false; this.holes.visible = this.dark.visible = false; this.n = 0; this.holes.count = this.dark.count = 0; }
}

// The mark on the sand while somebody looks for a place: a whole ring where a bottle may lie, a broken one where not
export class SpotRing {
  constructor(scene) {
    const mat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
    const arc = (a, b) => new THREE.RingGeometry(0.86, 1, Math.max(6, Math.round((b - a) * 12)), 1, a, b - a).rotateX(-Math.PI / 2);
    this.good = new THREE.Mesh(new THREE.RingGeometry(0.84, 1, 56).rotateX(-Math.PI / 2), mat('#ffe3a0')); this.dot = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24).rotateX(-Math.PI / 2), mat('#ffe3a0'));
    const g = []; for (let i = 0; i < 9; i++) { const q = arc((i / 9) * Math.PI * 2, ((i + 0.45) / 9) * Math.PI * 2).toNonIndexed(); g.push(...q.attributes.position.array); }
    const bad = new THREE.BufferGeometry(); bad.setAttribute('position', new THREE.Float32BufferAttribute(g, 3));
    this.bad = new THREE.Mesh(bad, mat('#cfe2e4')); this.bad.material.opacity = 0.5;
    this.group = new THREE.Group(); this.group.add(this.good, this.dot, this.bad); this.group.visible = false; this.t = 0;
    this.group.traverse((o) => { o.renderOrder = 4; });
    scene.add(this.group);
  }
  show(p, ok, normal, dt) {
    this.t += dt; this.group.visible = true; this.group.position.copy(p); this.group.quaternion.setFromUnitVectors(_s.set(0, 1, 0), normal);
    this.good.visible = this.dot.visible = ok; this.bad.visible = !ok;
    const k = 0.72 + (ok ? 0.05 * Math.sin(this.t * 5) : 0); this.group.scale.setScalar(k); this.bad.rotation.y = this.t * 0.5;
  }
  hide() { this.group.visible = false; }
}

// Light caught on the glass: a small star that turns up now and then
export class Glint {
  constructor(scene) {
    this.u = { uK: { value: 0 } };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv - 0.5; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * length(modelMatrix[0].xyz); mv.z += 0.25; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uK; varying vec2 vUv; void main(){ vec2 p = abs(vUv) * 2.0; float s = max(0.0, 1.0 - p.x) * exp(-p.y * 26.0) + max(0.0, 1.0 - p.y) * exp(-p.x * 26.0); float c = exp(-dot(p, p) * 26.0); float a = (s * s * 0.7 + c) * uK; gl_FragColor = vec4(vec3(1.0, 0.96, 0.82) * a, a); }',
    }));
    this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; scene.add(this.mesh);
  }
  show(p, k, size = 0.9) { this.mesh.visible = k > 0.01; this.u.uK.value = k; this.mesh.position.copy(p); this.mesh.scale.setScalar(size); }
  hide() { this.mesh.visible = false; }
}

// Rubber ducks out of a bottle: far more than can have been in there
export class Ducks {
  constructor(scene, shape, n) {
    this.n = n; const [geo, mat] = shape;
    this.mesh = new THREE.InstancedMesh(geo, mat, n); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.receiveShadow = true;
    this.d = Array.from({ length: n }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), a: 0, w: 0, s: 1, t: 0, b: 0 }));
    scene.add(this.mesh); this.next = 0;
  }
  start() { this.next = 0; for (const o of this.d) o.on = false; this.mesh.visible = true; this.draw(); }
  // one more, out of the neck
  out(p, r) {
    const o = this.d[this.next++]; if (!o) return false;
    const a = r() * 6.283, k = 0.9 + r() * 2.1; o.on = true; o.t = 0; o.p.copy(p); o.v.set(Math.cos(a) * k, 3.2 + r() * 2.4, Math.sin(a) * k); o.a = r() * 6.283; o.w = (r() - 0.5) * 5; o.s = 0.42 + r() * 0.26; o.b = r() * 6.283; if (this.next === this.n) o.s = 1.05;
    return true;
  }
  update(dt, time, head, headR, onBonk) {
    for (const o of this.d) {
      if (!o.on) continue; o.t += dt;
      // air inside, so up they go, in no hurry
      o.v.y += (0.85 - o.v.y) * Math.min(1, dt * 1.7); o.v.x *= Math.exp(-1.1 * dt); o.v.z *= Math.exp(-1.1 * dt);
      o.p.addScaledVector(o.v, dt); o.p.x += Math.sin(time * 1.9 + o.b) * 0.25 * dt; o.a += o.w * dt; o.w *= Math.exp(-0.6 * dt);
      if (head && o.t > 0.25) { _p.subVectors(o.p, head); const L = _p.length(), R = headR + o.s * 0.4; if (L < R && L > 1e-3) { _p.multiplyScalar(1 / L); o.p.copy(head).addScaledVector(_p, R); const k = o.v.dot(_p); if (k < 0) { o.v.addScaledVector(_p, -1.7 * k); o.w += 3; onBonk(o); } } }
      if (o.p.y > -0.12) { o.p.y = -0.12; o.v.y = 0; }
    }
    this.draw(time);
  }
  draw(time = 0) {
    this.d.forEach((o, i) => { const k = o.on ? o.s * Math.min(1, 0.35 + o.t * 2.6) : 0; _m.compose(o.p, _q.setFromEuler(_e.set(Math.sin(time * 2.3 + o.b) * 0.25, o.a, Math.sin(time * 1.7 + o.b * 2) * 0.3)), _s.set(k, k, k)); this.mesh.setMatrixAt(i, _m); });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  hide() { this.mesh.visible = false; for (const o of this.d) o.on = false; }
}

// One bubble, larger than whoever is looking at it
export class BigBubble {
  constructor(scene) {
    this.u = { uTime: U.uTime, uK: { value: 0 } };
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.NormalBlending,
      vertexShader: 'uniform float uTime; varying vec3 vN, vV; varying float vY; void main(){ vec3 n = normal; float w = 0.035 * sin(position.y * 3.1 + uTime * 6.0) + 0.028 * sin(position.x * 3.7 - uTime * 5.0) + 0.015 * sin(position.z * 6.0 + uTime * 8.0); vec4 mv = modelViewMatrix * vec4(position * (1.0 + w), 1.0); vN = normalize(normalMatrix * n); vV = normalize(-mv.xyz); vY = n.y; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uK; varying vec3 vN, vV; varying float vY; void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float a = 0.04 + 0.7 * f * f * f * f; float hl = smoothstep(0.93, 0.985, dot(normalize(vN), normalize(vec3(-0.35, 0.72, 0.6)))); vec3 c = mix(vec3(0.55, 0.85, 0.9), vec3(0.95, 1.0, 1.0), f * 0.6 + 0.3 * vY); a = max(a, hl * 0.8); gl_FragColor = vec4(mix(c, vec3(1.0), hl), a * uK); }',
    }));
    this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; scene.add(this.mesh);
  }
  show(p, r, k) { this.mesh.visible = k > 0.01; this.mesh.position.copy(p); this.mesh.scale.setScalar(Math.max(0.001, r)); this.u.uK.value = k; }
  hide() { this.mesh.visible = false; }
}
