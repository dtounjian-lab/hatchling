import * as THREE from 'three';
import { U } from '../core/shared.js';
import { rand, clamp } from '../core/util.js';
import { TUNE } from '../tuning.js';

// ------------------------------------------------------------------ currents
export class Currents {
  constructor(scene) {
    const defs = [
      [[-150, -12, -470], [-60, -9, -540], [40, -12, -600], [140, -10, -690]],
      [[120, -20, -760], [40, -26, -850], [-60, -22, -930], [-150, -28, -1010]],
      [[-160, -35, -860], [-50, -40, -800], [70, -32, -760], [160, -30, -720]],
      [[-100, -8, -150], [-20, -6, -230], [60, -7, -300], [120, -9, -380]],
      [[140, -6, -110], [60, -7, -180], [-40, -8, -260], [-130, -7, -330]],
      [[-150, -5, -440], [-40, -4, -500], [70, -5, -560], [160, -6, -640]],
      // a homeward current that helps on the journey back to Casey Key
      [[-40, -14, -690], [-25, -11, -520], [10, -9, -330], [0, -7, -150], [5, -5, -70]],
    ];
    this.list = defs.map((pts, ci) => {
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
      const N = 240;
      const samples = [], tangents = [];
      for (let i = 0; i <= N; i++) { samples.push(curve.getPointAt(i / N)); tangents.push(curve.getTangentAt(i / N)); }
      return { curve, samples, tangents, len: curve.getLength(), radius: 8, strength: 13, home: ci === defs.length - 1 };
    });
    // streak particles flowing along each current
    const per = 300;
    this.per = per;
    const count = per * this.list.length;
    this.params = [];
    const pos = new Float32Array(count * 3);
    for (let c = 0; c < this.list.length; c++) {
      for (let i = 0; i < per; i++) this.params.push({ c, s: Math.random(), off: new THREE.Vector3().randomDirection().multiplyScalar(Math.random() * 6), sp: rand(0.6, 1.2) });
    }
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uDay: U.uDay },
      vertexShader: 'varying float vD; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_PointSize = 150.0 / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vD; void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(c)) * smoothstep(110.0, 30.0, vD) * 0.75; gl_FragColor = vec4(vec3(0.75, 1.0, 1.0) * a, a); }',
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  riding = 0; // 0..1: how far it has taken hold of her
  setVisible(v) { this.points.visible = v; }
  // Fills `out` with the push on the player and says whether she is riding it. busy: something to pick up is close by
  update(dt, player, out, allowHome = false, busy = false) {
    const P = this.posAttr.array;
    for (let i = 0; i < this.params.length; i++) {
      const q = this.params[i];
      const C = this.list[q.c];
      q.s += (dt * C.strength * q.sp) / C.len;
      if (q.s > 1) q.s -= 1;
      const f = q.s * (C.samples.length - 1);
      const i0 = Math.floor(f);
      const a = C.samples[i0], b = C.samples[Math.min(i0 + 1, C.samples.length - 1)];
      const t = f - i0;
      P[i * 3] = a.x + (b.x - a.x) * t + q.off.x;
      P[i * 3 + 1] = C.home && !allowHome ? -99999 : Math.min(-0.5, a.y + (b.y - a.y) * t + q.off.y);
      P[i * 3 + 2] = a.z + (b.z - a.z) * t + q.off.z;
    }
    this.posAttr.needsUpdate = true;
    out.set(0, 0, 0);
    let inside = false, near = false;
    const T = TUNE.current, cp = Math.cos(player.pitch), nx = Math.sin(player.yaw) * cp, ny = Math.sin(player.pitch), nz = Math.cos(player.yaw) * cp;
    for (const C of this.list) {
      if (C.home && !allowHome) continue;
      let best = 1e9, bi = 0;
      for (let i = 0; i < C.samples.length; i += 2) {
        const d = C.samples[i].distanceToSquared(player.pos);
        if (d < best) { best = d; bi = i; }
      }
      const d = Math.sqrt(best);
      if (d < C.radius + player.size) {
        const k = clamp(1 - d / (C.radius + player.size), 0, 1);
        const u = bi / (C.samples.length - 1);
        const ends = Math.min(1, u / 0.06, (1 - u) / 0.12);
        if (ends <= 0.05) continue;
        // It carries whoever swims along with it. Pointed any other way, or stopping, she is let go of: these used to drag her off
        // at twice her own speed, past every shell and tooth that lay in them
        const t = C.tangents[bi], along = nx * t.x + ny * t.y + nz * t.z;
        near = true;
        const with_ = !busy && player.pushing && along > T.along - (this.riding > 0.5 ? 0.2 : 0);
        if (with_) inside = true;
        out.addScaledVector(t, (T.drift + (T.ride - T.drift) * this.riding) * (0.4 + 0.6 * k) * ends);
      }
    }
    this.riding += ((inside ? 1 : 0) - this.riding) * Math.min(1, dt * (inside ? 2.5 : 5));
    if (!near) this.riding = 0;
    return inside;
  }
}
