import * as THREE from 'three';
import { U } from '../core/shared.js';
import { rand, clamp } from '../core/util.js';
import { TUNE } from '../tuning.js';

// ------------------------------------------------------------------ currents
const THREADS = 260, SEEN = 130, SAND = 0.09; // the threads of water in a rip, how much of it is drawn at a time (units), and how far its cloud of sand reaches (of its length)
const RIP = (pts) => Object.assign(pts, { rip: true });
export class Currents {
  constructor(scene) {
    const defs = [
      [[-150, -12, -470], [-60, -9, -540], [40, -12, -600], [140, -10, -690]],
      [[120, -20, -760], [40, -26, -850], [-60, -22, -930], [-150, -28, -1010]],
      [[-160, -35, -860], [-50, -40, -800], [70, -32, -760], [160, -30, -720]],
      // the three rips: from the reef straight out, all the way to the Sargassum Line (measured: two units of water and more over the rock)
      RIP([[-96, -4, -150], [-112, -6, -215], [-104, -7, -285], [-112, -8, -350], [-84, -7, -410], [-62, -6, -466]]),
      RIP([[14, -3.5, -124], [48, -4, -152], [66, -6, -215], [60, -7, -290], [70, -8, -360], [44, -7, -415], [26, -6, -468]]),
      RIP([[118, -5, -160], [136, -6, -230], [122, -7, -300], [134, -8, -365], [112, -7, -420], [104, -6, -470]]),
      [[-150, -5, -440], [-40, -4, -500], [70, -5, -560], [160, -6, -640]],
      // a homeward current that helps on the journey back to Casey Key
      [[-40, -14, -690], [-25, -11, -520], [10, -9, -330], [0, -7, -150], [5, -5, -70]],
    ];
    this.list = defs.map((pts, ci) => {
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
      const N = 240;
      const samples = [], tangents = [];
      for (let i = 0; i <= N; i++) { samples.push(curve.getPointAt(i / N)); tangents.push(curve.getTangentAt(i / N)); }
      return { i: ci, curve, samples, tangents, len: curve.getLength(), radius: 8, strength: pts.rip ? 15 : 13, rip: !!pts.rip, way: pts.rip ? samples.filter((s, i) => i % 6 === 0).map((s) => [s.x, s.z]) : null, home: ci === defs.length - 1 };
    });
    // streak particles flowing along each current
    // (a rip shows from afar: its water runs in long threads, and where it begins it carries sand off the bottom, a pale cloud to swim into)
    this.params = []; this.threads = []; const tint = [];
    for (let c = 0; c < this.list.length; c++) {
      const rip = this.list[c].rip, ball = (r) => new THREE.Vector3().randomDirection().multiplyScalar(Math.cbrt(Math.random()) * r); this.list[c].from = this.params.length;
      if (rip) {
        for (let i = 0; i < 90; i++) { this.params.push({ c, sand: true, s: Math.random() * SAND, off: ball(4.5), sp: rand(0.6, 1.2) }); tint.push(0.93, 0.84, 0.64, rand(10, 20)); }
        for (let i = 0; i < THREADS; i++) this.threads.push({ c, s: Math.random() * SEEN, off: ball(7.5), sp: rand(0.75, 1.15), l: rand(2.5, 6.5) });
      } else for (let i = 0; i < 300; i++) { this.params.push({ c, sand: false, s: Math.random(), off: new THREE.Vector3().randomDirection().multiplyScalar(Math.random() * 6), sp: rand(0.6, 1.2) }); tint.push(0.75, 1.0, 1.0, 1); }
      this.list[c].to = this.params.length;
    }
    const pos = new Float32Array(this.params.length * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 4));
    this.posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    const mat = new THREE.ShaderMaterial({
      // (light added for the threads, a veil laid over what is behind for the sand: both in one draw)
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uDay: U.uDay },
      vertexShader: 'attribute vec4 aTint; varying float vD; varying vec4 vT; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; float sand = step(4.0, aTint.a); vT = vec4(aTint.rgb, sand); gl_PointSize = 150.0 * aTint.a / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform float uDay; varying float vD; varying vec4 vT; void main(){ vec2 c = gl_PointCoord - 0.5; float s = smoothstep(0.5, 0.0, length(c)) * smoothstep(110.0, 30.0, vD);
        if (vT.a > 0.5) { float a = s * s * 0.13 * smoothstep(3.0, 14.0, vD); gl_FragColor = vec4(vT.rgb * mix(vec3(0.3, 0.85, 1.0), vec3(1.0), exp(-vD * 0.03)) * a * (0.12 + 0.88 * uDay), a); }
        else { float a = s * 0.75; gl_FragColor = vec4(vT.rgb * a, a * 0.12); } }`,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    // the threads: thin soft ribbons that lie along the water's way and turn their flat side to the lens
    const t = new THREE.InstancedBufferGeometry(), v = [], ix = []; for (let i = 0; i <= 4; i++) { v.push(i / 4, -1, 0, i / 4, 1, 0); if (i < 4) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); }
    t.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); t.setIndex(ix); t.instanceCount = this.threads.length;
    const at = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.threads.length * 3), 3).setUsage(THREE.DynamicDrawUsage); t.setAttribute(n, a); return a; };
    this.tA = at('aA'); this.tB = at('aB');
    this.lines = new THREE.Mesh(t, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uDay: U.uDay },
      vertexShader: `attribute vec3 aA, aB; varying vec2 vQ; varying float vK; void main(){
        vec3 a = (viewMatrix * vec4(aA, 1.0)).xyz, b = (viewMatrix * vec4(aB, 1.0)).xyz, p = mix(a, b, position.x), d = b - a; float D = max(0.1, -p.z);
        vec3 s = cross(d, p); float l = length(s); s = l > 1e-5 ? s / l : vec3(0.0);
        // (never thinner than a pixel or so, only fainter)
        float w = 0.045, m = D * 0.0013; vK = min(1.0, w / m) * smoothstep(105.0, 35.0, D) * smoothstep(1.5, 7.0, D); p += s * position.y * max(w, m);
        vQ = vec2(position.x, position.y); gl_Position = projectionMatrix * vec4(p, 1.0); }`,
      fragmentShader: 'uniform float uDay; varying vec2 vQ; varying float vK; void main(){ float a = (1.0 - vQ.y * vQ.y) * smoothstep(0.0, 0.75, vQ.x) * smoothstep(1.0, 0.86, vQ.x) * vK * 0.85; gl_FragColor = vec4(vec3(0.72, 1.0, 0.97) * a * (0.25 + 0.75 * uDay), a); }',
    }));
    this.lines.frustumCulled = false; scene.add(this.lines);
  }
  riding = 0; // 0..1: how far it has taken hold of her
  rip = null; // the rip she is in, if it has hold of her
  ripNear = false; // there is one beside her

  // The nearest rip she could swim into on her way out: { i, x, y, z }, or null. (i: one in particular)
  ripFor(p, i = -1) {
    const T = TUNE.rips; let best = null, bd = T.find;
    for (const C of this.list) {
      if (!C.rip || (i >= 0 && C.i !== i)) continue;
      for (let k = 6; k < C.samples.length * 0.72; k += 4) { const s = C.samples[k], dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz); if (d < bd && (i >= 0 || -dz > d * Math.cos(T.wide / 57.3))) { bd = d; best = { i: C.i, x: s.x, y: s.y, z: s.z }; } }
    }
    return best;
  }
  setVisible(v) { this.points.visible = this.lines.visible = v; }
  // Fills `out` with the push on the player and says whether she is riding it. busy: something to pick up is close by
  update(dt, player, out, allowHome = false, busy = false) {
    const P = this.posAttr.array;
    for (const C of this.list) {
      // (nothing of it can be seen from beyond 110: whatever is farther off is put away and costs nothing)
      let near = 1e9, at = 0; if (!((C.home && !allowHome) || (C.rip && allowHome))) for (let i = 0; i < C.samples.length; i += 8) { const d = C.samples[i].distanceToSquared(player.pos); if (d < near) { near = d; at = i; } }
      if (near > 150 * 150) { if (C.shown !== false) { C.shown = false; for (let i = C.from; i < C.to; i++) P[i * 3 + 1] = -99999; } continue; }
      C.shown = true; const n = C.samples.length - 1; C.lo = C.lo === undefined ? (at / n) * C.len - SEEN * 0.45 : C.lo + ((at / n) * C.len - SEEN * 0.45 - C.lo) * Math.min(1, dt * 3);
      for (let i = C.from; i < C.to; i++) {
        const q = this.params[i], end = q.sand ? SAND : 1; q.s += (dt * (q.sand ? 5 : C.strength) * q.sp) / C.len; if (q.s > end) q.s -= end;
        const f = q.s * n, i0 = Math.floor(f), a = C.samples[i0], b = C.samples[Math.min(i0 + 1, n)], t = f - i0, w = q.sand ? 0.3 + (q.s / SAND) * 1.6 : 1; // (the sand: a jet off the bottom that opens out and is gone)
        P[i * 3] = a.x + (b.x - a.x) * t + q.off.x * w;
        P[i * 3 + 1] = Math.min(-0.5, a.y + (b.y - a.y) * t + q.off.y * w * (C.rip ? 0.7 : 1) - (q.sand ? 2.6 * (1 - q.s / SAND) : 0));
        P[i * 3 + 2] = a.z + (b.z - a.z) * t + q.off.z * w;
      }
    }
    this.posAttr.needsUpdate = true;
    // (the threads fill the stretch she can see, wherever she is on it, and not the whole length of it thinly)
    const A = this.tA.array, B = this.tB.array, put = (O, j, C, u, off) => { const n = C.samples.length - 1, f = clamp(u / C.len, 0, 1) * n, i0 = Math.min(n - 1, Math.floor(f)), a = C.samples[i0], b = C.samples[i0 + 1], t = f - i0; O[j] = a.x + (b.x - a.x) * t + off.x; O[j + 1] = Math.min(-0.4, a.y + (b.y - a.y) * t + off.y * 0.7); O[j + 2] = a.z + (b.z - a.z) * t + off.z; };
    for (let i = 0; i < this.threads.length; i++) {
      const q = this.threads[i], C = this.list[q.c], j = i * 3; q.s = (q.s + dt * 17 * q.sp) % SEEN;
      const u = C.shown ? C.lo + ((((q.s - C.lo) % SEEN) + SEEN) % SEEN) : -1;
      if (u < 0 || u > C.len) { A[j + 1] = B[j + 1] = -99999; A[j] = B[j]; A[j + 2] = B[j + 2]; continue; }
      put(A, j, C, u - q.l, q.off); put(B, j, C, u, q.off);
    }
    this.tA.needsUpdate = this.tB.needsUpdate = true;
    out.set(0, 0, 0);
    // (held fast in a net it cannot take her, and does not save itself up for when she is free)
    if (player.entangled) { this.riding = 0; this.rip = null; return false; }
    let inside = false, near = false, rip = null; this.ripNear = false;
    const T = TUNE.current, cp = Math.cos(player.pitch), nx = Math.sin(player.yaw) * cp, ny = Math.sin(player.pitch), nz = Math.cos(player.yaw) * cp;
    for (const C of this.list) {
      if ((C.home && !allowHome) || (C.rip && allowHome)) continue; // (the rips would run against her on the way home)
      let best = 1e9, bi = 0;
      for (let i = 0; i < C.samples.length; i += 2) {
        const d = C.samples[i].distanceToSquared(player.pos);
        if (d < best) { best = d; bi = i; }
      }
      const d = Math.sqrt(best); if (C.rip && d < C.radius + player.size + 4) this.ripNear = true;
      if (d < C.radius + player.size) {
        const k = clamp(1 - d / (C.radius + player.size), 0, 1);
        const u = bi / (C.samples.length - 1);
        // (a rip lets go of whoever is too small for the waters it leads to, well before their edge)
        const ends = Math.min(1, u / 0.06, (1 - u) / 0.12, C.rip && player.bounds ? (C.samples[bi].z - player.bounds.minZ - 12) / 25 : 1);
        if (ends <= 0.05) continue;
        // It carries whoever swims along with it. Pointed any other way, or stopping, she is let go of: these used to drag her off
        // at twice her own speed, past every shell and tooth that lay in them
        const t = C.tangents[bi], along = nx * t.x + ny * t.y + nz * t.z;
        near = true;
        const with_ = !busy && player.pushing && along > T.along - (this.riding > 0.5 ? 0.2 : 0);
        if (with_) { inside = true; if (C.rip) rip = C; }
        out.addScaledVector(t, (T.drift + ((C.rip ? TUNE.rips.ride : T.ride) - T.drift) * this.riding) * (0.4 + 0.6 * k) * ends);
      }
    }
    this.riding += ((inside ? 1 : 0) - this.riding) * Math.min(1, dt * (inside ? 2.5 : 5));
    if (!near) this.riding = 0;
    this.rip = this.riding > 0.4 ? rip : null;
    return inside;
  }
}
