// Rings of light in the water: what a call looks like, and what the dance is read by. A handful of soft circles that face the lens, all in one
// draw, made once with the sea. Whoever wants one says so every frame: put(); what nobody asked for is not there.
import * as THREE from 'three';
import { U } from '../core/shared.js';

const MAX = 14;
export class LightRings {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry(), at = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1.3, -1.3, 0, 1.3, -1.3, 0, 1.3, 1.3, 0, -1.3, 1.3, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.aAt = at('aAt'); this.aCol = at('aCol'); this.aHow = at('aHow'); g.instanceCount = 0; this.n = 0; this.live = [];
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uFogExt: U.uFogExt, uTime: U.uTime },
      vertexShader: `attribute vec4 aAt, aCol, aHow; uniform vec4 uFogExt; varying vec2 vQ; varying vec4 vC; varying vec4 vH; varying vec2 vUp;
        void main(){ vec4 mv = viewMatrix * vec4(aAt.xyz, 1.0); float d = length(mv.xyz); mv.xy += position.xy * aAt.w; vQ = position.xy; vH = aHow; vH.x = max(aHow.x, d * 0.0022 / max(aAt.w, 0.01));
          vC = vec4(aCol.rgb * (uFogExt.w > 0.5 ? exp(-uFogExt.rgb * d * 0.32) : vec3(1.0)), aCol.a * min(1.0, aHow.x / vH.x + 0.35)); 
          vUp = vec2(cameraPosition.y + dot(viewMatrix[1].xyz, mv.xyz), uFogExt.w > 0.5 ? clamp(aAt.w * 0.4, 0.3, 4.0) : 0.0); gl_Position = projectionMatrix * mv; }`,
      // (seen from under water it fades out toward the surface: a wide one round the school stood out of the sea, and the ceiling of water cut it off in a straight line)
      // (how: how thick, how much light lies inside it, how much of the way round it goes, and its turn)
      fragmentShader: `uniform float uTime; varying vec2 vQ; varying vec4 vC; varying vec4 vH; varying vec2 vUp;
        void main(){ float r = length(vQ), a = atan(vQ.x, vQ.y), e = (r - 1.0) / vH.x, line = exp(-e * e), veil = exp(-abs(e) * 0.32) * 0.16, w = 0.82 + 0.18 * sin(a * 5.0 + vH.w + uTime * 1.3) * sin(a * 3.0 - uTime * 0.7);
          float round_ = smoothstep(vH.z + 0.004, vH.z - 0.004, fract(a / 6.2831853 + 1.0)) + step(0.999, vH.z), inside = (1.0 - smoothstep(0.0, 1.0, r)) * 0.0 + smoothstep(0.35, 1.0, r) * (1.0 - smoothstep(0.98, 1.02, r)) * vH.y;
          float o = vC.a * (1.0 - smoothstep(1.16, 1.3, r)) * (vUp.y > 0.0 ? smoothstep(-0.35, -0.35 - vUp.y, vUp.x) : 1.0), s = line * w * min(1.0, round_) * o, k = s + (veil * w * min(1.0, round_) + inside) * o * 0.7; if (k < 0.002) discard; gl_FragColor = vec4(vC.rgb * k, min(1.0, s * 0.82)); } // (light laid over the blue, not only added to it: gold and blue made white)`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6.6; this.mesh.visible = false; scene.add(this.mesh);
  }
  put(p, radius, color, alpha, { thick = 0.05, fill = 0.1, round = 1, turn = 0 } = {}) {
    if (this.n >= MAX || alpha <= 0.003) return; const i = this.n++;
    this.aAt.setXYZW(i, p.x, p.y, p.z, radius); this.aCol.setXYZW(i, color[0], color[1], color[2], alpha); this.aHow.setXYZW(i, thick, fill, round, turn);
  }
  // one that opens by itself: from so wide to so wide in so many seconds, thinning as it goes. (follow: a thing it stays with)
  open(p, from, to, secs, color, alpha = 0.8, { thick = 0.07, delay = 0, follow = null } = {}) { if (this.live.length > 9) this.live.shift(); this.live.push({ p: follow || p.clone(), from, to, secs, color, alpha, thick, t: -delay }); }
  update(dt) {
    for (const r of this.live) { r.t += dt; if (r.t < 0) continue; const k = r.t / r.secs, e = 1 - (1 - k) * (1 - k); this.put(r.p, r.from + (r.to - r.from) * e, r.color, r.alpha * (1 - k) * (1 - k * 0.4), { thick: r.thick * (0.5 + 0.9 * (1 - k)), fill: 0.04 }); }
    this.live = this.live.filter((r) => r.t < r.secs);
    const m = this.mesh; m.geometry.instanceCount = this.n; m.visible = this.n > 0; if (this.n) this.aAt.needsUpdate = this.aCol.needsUpdate = this.aHow.needsUpdate = true; this.n = 0;
  }
  rest() { this.live.length = 0; this.n = 0; this.mesh.visible = false; }
}
