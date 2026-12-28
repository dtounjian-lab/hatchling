import * as THREE from 'three';
import { U } from '../core/shared.js';
import { rand, clamp, wrapAngle } from '../core/util.js';
import { TUNE } from '../tuning.js';

// ------------------------------------------------------------------ currents
// A rip is seen by what it carries: weed torn off the reef, bubbles, sand where it begins, and between them the faint threads of water that runs
const THREADS = 170, WEED = 64, FOAM = 90, SEEN = 110, SAND = 0.09; // of each so many in a rip, how much of it is drawn at a time (units), and how far its cloud of sand reaches (of its length)
const RIP = (pts) => Object.assign(pts, { rip: true });
export class Currents {
  constructor(scene) {
    const defs = [
      [[-150, -12, -470], [-60, -9, -540], [40, -12, -600], [140, -10, -690]],
      [[120, -20, -760], [40, -26, -850], [-60, -22, -930], [-150, -28, -1010]],
      [[-160, -35, -860], [-50, -40, -800], [70, -32, -760], [160, -30, -720]],
      // the three rips: from the reef straight out, all the way to the Sargassum Line (measured: two units of water and more over the rock)
      RIP([[-96, -4, -150], [-112, -6, -215], [-104, -7, -285], [-112, -8, -350], [-84, -7, -410], [-62, -6, -466]]),
      RIP([[46, -4, -150], [60, -5, -180], [66, -6, -215], [60, -7, -290], [70, -8, -360], [44, -7, -415], [26, -6, -468]]),
      RIP([[118, -5, -160], [136, -6, -230], [122, -7, -300], [134, -8, -365], [112, -7, -420], [104, -6, -470]]),
      [[-150, -5, -440], [-40, -4, -500], [70, -5, -560], [160, -6, -640]],
      // a homeward current that helps on the journey back to Casey Key (under the foot of the first standing net, and not through it)
      [[-40, -14, -690], [-27, -15.5, -535], [-14, -11, -470], [10, -9.5, -330], [0, -7, -150], [5, -5, -70]],
    ];
    this.list = defs.map((pts, ci) => {
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
      const N = 240;
      const samples = [], tangents = [];
      for (let i = 0; i <= N; i++) { samples.push(curve.getPointAt(i / N)); tangents.push(curve.getTangentAt(i / N)); }
      return { i: ci, curve, samples, tangents, len: curve.getLength(), radius: 8, strength: pts.rip ? 15 : 13, rip: !!pts.rip, way: pts.rip ? samples.filter((s, i) => i % 6 === 0).map((s) => [s.x, s.z]) : null, home: ci === defs.length - 1 };
    });
    // streak particles flowing along each current
    this.params = []; this.threads = []; const tint = [], kind = [];
    let nth = 0;
    for (let c = 0; c < this.list.length; c++) {
      const C = this.list[c], ball = (r) => new THREE.Vector3().randomDirection().multiplyScalar(Math.cbrt(Math.random()) * r); C.from = this.params.length; C.k = 1;
      // (kind: 0 a river's light, 1 sand, 2 a scrap of weed, 3 a bubble · which rip, for how clearly it shows · a number of its own)
      const add = (p, col, size, k) => { this.params.push({ c, ...p }); tint.push(...col, size); kind.push(k, C.rip ? nth : 3, Math.random()); };
      if (C.rip) {
        C.nth = nth;
        for (let i = 0; i < 70; i++) add({ sand: true, s: Math.random() * SAND, off: ball(4.5), sp: rand(0.6, 1.2) }, [0.86, 0.8, 0.62], rand(9, 18), 1);
        for (let i = 0; i < WEED; i++) { const g = Math.random(); add({ run: true, s: Math.random() * SEEN, off: ball(6.8), sp: rand(0.7, 1.05), tw: rand(0.4, 1.3) }, [0.2 + 0.17 * g, 0.24 + 0.08 * g, 0.07 + 0.03 * g], rand(0.9, 2.3), 2); }
        for (let i = 0; i < FOAM; i++) add({ run: true, s: Math.random() * SEEN, off: ball(7.2), sp: rand(0.8, 1.15), tw: rand(0.5, 1.6) }, [0.8, 0.97, 1.0], rand(0.28, 0.7), 3);
        for (let i = 0; i < THREADS; i++) this.threads.push({ c, s: Math.random() * SEEN, off: ball(7.5), sp: rand(0.8, 1.1), l: rand(5, 11), n: nth });
        nth++;
      } else for (let i = 0; i < 300; i++) add({ sand: false, s: Math.random(), off: new THREE.Vector3().randomDirection().multiplyScalar(Math.random() * 6), sp: rand(0.6, 1.2) }, [0.75, 1.0, 1.0], 1, 0);
      C.to = this.params.length;
    }
    this.uK = { value: new THREE.Vector4(0, 0, 0, 1) };
    const pos = new Float32Array(this.params.length * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 4)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 3));
    this.posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    const mat = new THREE.ShaderMaterial({
      // (light added for a river's streaks, a veil laid over what is behind for the sand, and weed that covers it: all in one draw)
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uDay: U.uDay, uTime: U.uTime, uK: this.uK },
      vertexShader: `attribute vec4 aTint; attribute vec3 aKind; uniform vec4 uK; uniform float uTime; varying float vD; varying vec4 vT; varying vec3 vR;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; vT = vec4(aTint.rgb, aKind.x); float k = aKind.y < 0.5 ? uK.x : aKind.y < 1.5 ? uK.y : aKind.y < 2.5 ? uK.z : uK.w;
          float a = aKind.z * 6.283 + uTime * (aKind.z - 0.5) * 3.0; vR = vec3(cos(a), sin(a), k); gl_PointSize = 150.0 * aTint.a / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uDay; varying float vD; varying vec4 vT; varying vec3 vR; void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c), s = smoothstep(0.5, 0.0, r) * smoothstep(110.0, 30.0, vD); vec3 water = mix(vec3(0.3, 0.85, 1.0), vec3(1.0), exp(-vD * 0.03)); float light = 0.12 + 0.88 * uDay;
        if (vT.a < 0.5) { float a = s * 0.75; gl_FragColor = vec4(vT.rgb * a, a * 0.12); }
        else if (vT.a < 1.5) { float a = s * s * 0.12 * smoothstep(3.0, 14.0, vD) * vR.z; gl_FragColor = vec4(vT.rgb * water * a * light, a); }
        else if (vT.a < 2.5) { // a torn blade, tumbling
          vec2 q = vec2(c.x * vR.x - c.y * vR.y, c.x * vR.y + c.y * vR.x); q.y += 0.3 * q.x * q.x + 0.045 * sin(q.x * 9.0); float a = smoothstep(0.075, 0.035, abs(q.y) + 0.3 * q.x * q.x) * smoothstep(0.46, 0.4, abs(q.x)) * smoothstep(60.0, 25.0, vD) * smoothstep(0.6, 2.0, vD) * vR.z * 0.9;
          gl_FragColor = vec4(vT.rgb * water * a * light, a); }
        else { float rim = smoothstep(0.5, 0.42, r) * (0.18 + 0.82 * smoothstep(0.2, 0.44, r)) + smoothstep(0.12, 0.02, length(c - vec2(0.14, -0.16))), a = rim * 0.42 * smoothstep(45.0, 16.0, vD) * smoothstep(0.6, 2.0, vD) * vR.z; gl_FragColor = vec4(vT.rgb * water * a * light, a * 0.5); } }`,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    // the threads: thin soft ribbons that lie along the water's way and turn their flat side to the lens
    const t = new THREE.InstancedBufferGeometry(), v = [], ix = []; for (let i = 0; i <= 4; i++) { v.push(i / 4, -1, 0, i / 4, 1, 0); if (i < 4) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); }
    t.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); t.setIndex(ix); t.instanceCount = this.threads.length;
    const at = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.threads.length * 3), 3).setUsage(THREE.DynamicDrawUsage); t.setAttribute(n, a); return a; };
    this.tA = at('aA'); this.tB = at('aB'); t.setAttribute('aN', new THREE.InstancedBufferAttribute(new Float32Array(this.threads.map((q) => q.n)), 1));
    this.lines = new THREE.Mesh(t, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uDay: U.uDay, uK: this.uK },
      vertexShader: `attribute vec3 aA, aB; attribute float aN; uniform vec4 uK; varying vec2 vQ; varying float vK; varying float vD; void main(){
        vec3 a = (viewMatrix * vec4(aA, 1.0)).xyz, b = (viewMatrix * vec4(aB, 1.0)).xyz, p = mix(a, b, position.x), d = b - a; float D = max(0.1, -p.z); vD = D;
        vec3 s = cross(d, p); float l = length(s); s = l > 1e-5 ? s / l : vec3(0.0);
        // (broad and soft, never thinner than two pixels or so, only fainter)
        float w = 0.1, m = D * 0.003; vK = min(1.0, w / m) * smoothstep(75.0, 22.0, D) * smoothstep(1.5, 6.0, D) * (aN < 0.5 ? uK.x : aN < 1.5 ? uK.y : uK.z); p += s * position.y * max(w, m);
        vQ = vec2(position.x, position.y); gl_Position = projectionMatrix * vec4(p, 1.0); }`,
      fragmentShader: 'uniform float uDay; varying vec2 vQ; varying float vK; varying float vD; void main(){ float e = 1.0 - vQ.y * vQ.y, a = e * e * smoothstep(0.0, 0.7, vQ.x) * smoothstep(1.0, 0.6, vQ.x) * vK * 0.28; gl_FragColor = vec4(mix(vec3(0.3, 0.85, 0.95), vec3(0.62, 1.0, 0.97), exp(-vD * 0.05)) * a * (0.15 + 0.85 * uDay), a); }',
    }));
    this.lines.frustumCulled = false; scene.add(this.lines);
  }
  riding = 0; // 0..1: how far it has taken hold of her
  rip = null; // the rip she is in, if it has hold of her
  ripNear = false; // there is one beside her
  drawn = null; // the one she was told of and has just swum into, until she is well in it
  own = 0; held = 0; // seconds until a rip may turn her again after she has steered herself, and where it left her aim
  asked = -1; // the one the compass names (its place in the list)

  // The nearest rip she could swim into on her way out: { i, x, y, z, on }, or null. (i: one in particular. on: a spot farther down it, for the needle: whoever swam
  // straight at the nearest one crossed it at right angles, and it took hold of nobody who only crosses it)
  ripFor(p, i = -1) {
    const T = TUNE.rips; let best = null, bd = T.find;
    for (const C of this.list) {
      if (!C.rip || (i >= 0 && C.i !== i)) continue;
      let last = 6; for (let k = 6; k < C.samples.length * 0.72; k += 4) { const s = C.samples[k], dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz); last = k; if (d < bd && (i >= 0 || -dz > d * Math.cos(T.wide / 57.3))) { bd = d; best = { k, i: C.i, x: s.x, y: s.y, z: s.z, on: C.samples[Math.min(C.samples.length - 1, k + Math.round((T.lead / C.len) * (C.samples.length - 1)))] }; } }
      if (i >= 0 && best && best.k === last && best.z > p.z) best = null; // (she is past the last place to swim into it: what lies behind her is no way on)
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
      // (a rip shows fully beside her and once the compass names it. Else it is only a hint of moving water: the reef is there to be looked at)
      if (C.rip) { const T = TUNE.rips, want = this.asked === C.i ? 1 + (T.show - 1) * clamp((Math.sqrt(near) - C.radius) / 10, 0, 1) : T.far + (1 - T.far) * clamp(1 - (Math.sqrt(near) - 8) / T.see, 0, 1); C.k += (want - C.k) * Math.min(1, dt * 1.2); this.uK.value.setComponent(C.nth, C.k); }
      if (near > 150 * 150) { if (C.shown !== false) { C.shown = false; for (let i = C.from; i < C.to; i++) P[i * 3 + 1] = -99999; } continue; }
      C.shown = true; const n = C.samples.length - 1; C.lo = C.lo === undefined ? (at / n) * C.len - SEEN * 0.45 : C.lo + ((at / n) * C.len - SEEN * 0.45 - C.lo) * Math.min(1, dt * 3);
      for (let i = C.from; i < C.to; i++) {
        const q = this.params[i];
        if (q.run) { // (what drifts in a rip fills the stretch she can see, as the threads do)
          q.s = (q.s + dt * 15 * q.sp) % SEEN; const u = C.lo + ((((q.s - C.lo) % SEEN) + SEEN) % SEEN); if (u < 0 || u > C.len) { P[i * 3 + 1] = -99999; continue; }
          const f = (u / C.len) * n, i0 = Math.min(n - 1, Math.floor(f)), a = C.samples[i0], b = C.samples[i0 + 1], t = f - i0, w = u * 0.4 * q.tw + q.off.x;
          P[i * 3] = a.x + (b.x - a.x) * t + q.off.x + Math.sin(w) * 0.35; P[i * 3 + 1] = Math.min(-0.3, a.y + (b.y - a.y) * t + q.off.y * 0.7 + Math.cos(w * 1.3) * 0.3); P[i * 3 + 2] = a.z + (b.z - a.z) * t + q.off.z; continue;
        }
        const end = q.sand ? SAND : 1; q.s += (dt * (q.sand ? 5 : C.strength) * q.sp) / C.len; if (q.s > end) q.s -= end;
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
    let inside = false, near = false, rip = null, spot = 0; this.ripNear = false;
    const T = TUNE.current, cp = Math.cos(player.pitch), nx = Math.sin(player.yaw) * cp, ny = Math.sin(player.pitch), nz = Math.cos(player.yaw) * cp;
    for (const C of this.list) {
      if ((C.home && !allowHome) || (C.rip && allowHome)) continue; // (the rips would run against her on the way home)
      let best = 1e9, bi = 0;
      for (let i = 0; i < C.samples.length; i += 2) {
        const d = C.samples[i].distanceToSquared(player.pos);
        if (d < best) { best = d; bi = i; }
      }
      // (the one she has been told to swim into has a wide door: as far off to the side again, however deep she comes, and it takes whoever swims into it, unless she is plainly on her way back)
      const told = C.rip && (this.asked === C.i || this.drawn === C), R = C.radius + player.size + (told ? TUNE.rips.door : 0), m = C.samples[bi];
      const d = told ? Math.hypot(m.x - player.pos.x, m.z - player.pos.z, (m.y - player.pos.y) * TUNE.rips.tall) : Math.sqrt(best); if (C.rip && d < R + 4) this.ripNear = true;
      if (d < R) {
        const k = clamp(1 - d / R, 0, 1);
        const u = bi / (C.samples.length - 1);
        // (a rip lets go of whoever is too small for the waters it leads to, well before their edge)
        const ends = Math.min(1, u / 0.06, (1 - u) / 0.12, C.rip && player.bounds ? (C.samples[bi].z - player.bounds.minZ - 12) / 25 : 1);
        if (ends <= 0.05) continue;
        // It carries whoever swims along with it. Pointed any other way, or stopping, she is let go of: these used to drag her off
        // at twice her own speed, past every shell and tooth that lay in them
        const t = C.tangents[bi], along = nx * t.x + ny * t.y + nz * t.z;
        near = true;
        // (what lies beside a river holds her back. Not once a rip has her: it dropped her again for every piece of glass on its way)
        const with_ = !(busy && !(C.rip && this.riding > 0.5)) && player.pushing && along > (told ? TUNE.rips.any : T.along - (this.riding > 0.5 ? 0.2 : 0));
        if (with_) { inside = true; if (C.rip) { rip = C; spot = bi; } }
        // (it goes on drawing her in, from as far and as quickly, until she is in the middle of it and swims its way)
        if (told) this.drawn = with_ && !(along > 0.75 && Math.sqrt(best) < C.radius * 0.6) ? C : null;
        out.addScaledVector(t, (T.drift + ((C.rip ? TUNE.rips.ride : T.ride) - T.drift) * this.riding) * (0.4 + 0.6 * k) * ends);
      }
    }
    this.riding += ((inside ? 1 : 0) - this.riding) * Math.min(1, dt * (inside ? 2.5 : 5));
    if (!near) { this.riding = 0; this.drawn = null; }
    this.rip = this.riding > 0.4 ? rip : null;
    if (this.rip) this.keep(dt, player, this.rip, spot, out); else { this.own = 0; this.held = player.aimYaw; }
    return inside;
  }
  // She need only swim. While she steers nothing herself a rip turns her with its bends and draws her to its middle: whoever held W and
  // nothing else slid out of it at the first bend, halfway to the weed
  keep(dt, P, C, i, out) {
    const T = TUNE.rips, S = C.samples, m = S[i], a = S[Math.min(S.length - 1, i + Math.round((T.ahead / C.len) * (S.length - 1)))], p = P.pos;
    if (P.keyTurn || Math.abs(wrapAngle(P.aimYaw - this.held)) > 0.002) this.own = T.own; else this.own = Math.max(0, this.own - dt);
    if (!this.own && P.control && !P.fair) {
      const off = wrapAngle(Math.atan2(a.x - p.x, a.z - p.z) - P.yaw), by = clamp(off * 2.5, -1, 1) * ((this.drawn === C ? T.take : T.turn) / 57.3) * dt; P.yaw += by; P.aimYaw += by;
      out.x += (m.x - p.x) * T.middle; out.y += (m.y - p.y) * T.middle; out.z += (m.z - p.z) * T.middle;
    }
    this.held = P.aimYaw;
  }
  // is somebody being carried by one of them? (The other turtle: how it feels from inside only her own window knows)
  carries(q) {
    for (const C of this.list) if (C.rip) { let bd = 1e9, bi = 0; for (let i = 0; i < C.samples.length; i += 4) { const d = C.samples[i].distanceToSquared(q.pos); if (d < bd) { bd = d; bi = i; } } if (Math.sqrt(bd) < C.radius + q.size && C.tangents[bi].dot(q.vel) > 6) return true; }
    return false;
  }
}
