// The clean-up skiff. It lies on the surface over one of three places; from it a big hoop hangs down into the field with a sack of
// netting under it. Whoever swims through the hoop has everything on her tail stripped off into the sack. Twice in a round the hoop
// is hauled up, the skiff motors on and lets it down somewhere else. Where it is follows from the clock alone, the same in both windows
import * as THREE from 'three';
import { groundHeight } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/shared.js';
import { LightRing } from './kit.js';
import { clamp, damp, dampAngle, lerp, smoothstep } from '../core/util.js';
import { SWEEP as W } from './tune.js';

const _v = new THREE.Vector3(), _c = new THREE.Color();
const easy = (k) => smoothstep(0, 1, k);

function paint(geo, f) { const p = geo.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { _c.set(f(p.getX(i), p.getY(i), p.getZ(i))); c.set([_c.r, _c.g, _c.b], i * 3); } geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); geo.deleteAttribute('uv'); return geo; }

export class Skiff {
  constructor(game) {
    const S = game.scene; this.game = game;
    this.g = new THREE.Group(); this.g.visible = false; this.g.name = 'sweep:skiff'; S.add(this.g);
    // ---- the boat: the same center console that crosses these waters all day
    let src = null; for (const b of game.boats.boats) b.g.traverse((o) => { if (!src && o.isMesh && /center_console/.test(o.name)) src = o; });
    if (src) { this.boat = new THREE.Mesh(src.geometry, src.material); this.boat.scale.setScalar(2.1); }
    else { this.boat = new THREE.Mesh(paint(new THREE.SphereGeometry(1, 16, 8, 0, 6.3, 1.57, 1.57).scale(1.9, 1.2, 5), () => '#e9e6dc'), std({ color: 0xffffff, vertexColors: true }, { key: 'sweepboat' })); }
    this.boat.frustumCulled = false; this.g.add(this.boat);
    // ---- the hoop, two halves of it wound with light, and the lines it hangs by
    const R = W.hoop, parts = [];
    parts.push(paint(new THREE.TorusGeometry(R, 0.1, 8, 60), (x, y) => (Math.floor((Math.atan2(y, x) + 3.1416) / 0.3927) % 2 ? '#ff7a22' : '#fff6df')));
    for (const s of [-1, 1]) { const g = new THREE.CylinderGeometry(0.028, 0.028, 2.4, 5); g.rotateZ(s * 0.62).translate(s * 0.7, R + 0.92, 0); parts.push(paint(g, () => '#d9cda6')); }
    parts.push(paint(new THREE.SphereGeometry(0.34, 14, 10).translate(0, R + 1.9, 0), (x, y) => (y > R + 1.9 ? '#ff7a22' : '#fff6df')));
    this.hoop = new THREE.Mesh(mergeGeometries(parts), std({ color: 0xffffff, vertexColors: true, roughness: 0.45 }, { key: 'sweephoop', caustics: 0.3, uniforms: { uLit: (this.uLit = { value: 0.6 }) }, fragHead: 'uniform float uLit;', fragDiffuse: 'float hoopN = mix(0.42, 1.0, smoothstep(1.2, 8.0, distance(vWPos, cameraPosition))); diffuseColor.rgb *= hoopN;', fragEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * uLit * hoopN;' }));
    this.net = new THREE.Group(); this.net.add(this.hoop); this.g.add(this.net);
    this.line = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 5).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#cfc39c', roughness: 1 })); this.line.frustumCulled = false; this.g.add(this.line);
    // ---- the sack, a web of cord
    const u = 30, v = 12, pos = [], uv = [], idx = [];
    for (let i = 0; i <= v; i++) for (let j = 0; j <= u; j++) { const k = i / v, a = (j / u) * 6.2832, w = Math.cos(k * 1.5) ** 0.55 * (1 + 0.16 * Math.sin(k * 3.1)); pos.push(Math.cos(a) * R * 0.84 * w, -R * (0.66 + 0.2 * Math.abs(Math.sin(a)) * (1 - k)) - k * 2.5, Math.sin(a) * 1.15 * w); uv.push(j / u, k); if (i < v && j < u) { const n = i * (u + 1) + j; idx.push(n, n + 1, n + u + 1, n + 1, n + u + 2, n + u + 1); } }
    const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ng.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); ng.setIndex(idx);
    this.un = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uT: { value: 0 }, uFull: { value: 0 } }]);
    this.sack = new THREE.Mesh(ng, new THREE.ShaderMaterial({
      uniforms: this.un, fog: true, side: THREE.DoubleSide,
      vertexShader: `uniform float uT, uFull; varying vec2 vUv;
        #include <fog_pars_vertex>
        void main(){ vUv = uv; vec3 p = position; p.xz *= 1.0 + uFull * 0.2 * sin(uv.y * 3.0); p.y -= uFull * 0.5 * uv.y; p.x += sin(uT * 1.1 + uv.y * 3.0) * 0.16 * uv.y; p.z += cos(uT * 0.8 + uv.y * 2.0) * 0.2 * uv.y;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `varying vec2 vUv;
        #include <fog_pars_fragment>
        void main(){
          vec2 q = vec2(vUv.x * 34.0 + vUv.y * 9.0, vUv.x * 34.0 - vUv.y * 9.0), f = abs(fract(q) - 0.5), w = fwidth(q) * 0.9 + 0.07;
          float cord = max(1.0 - smoothstep(0.0, w.x, 0.5 - f.x), 1.0 - smoothstep(0.0, w.y, 0.5 - f.y)), ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (cord * 0.95 < ign && vUv.y > 0.03) discard;
          gl_FragColor = vec4(vec3(0.32, 0.62, 0.50) * 0.8, 1.0);
          #include <fog_fragment>
        }`,
    })); this.sack.frustumCulled = false; this.net.add(this.sack);
    // ---- the work light that shines down the line, and the lamp on the float
    const cone = new THREE.CylinderGeometry(0.35, 3.1, 1, 26, 1, true).translate(0, -0.5, 0);
    this.beam = new THREE.Mesh(cone, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: (this.ub = { uK: { value: 1 }, uT: { value: 0 } }),
      vertexShader: 'varying float vY; varying float vA; varying float vN; void main(){ vY = -position.y; vA = atan(position.z, position.x); vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * vec3(position.x, 0.0, position.z)); vN = abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uK, uT; varying float vY; varying float vA; varying float vN; void main(){ float r = 0.75 + 0.25 * sin(vA * 7.0 + uT * 0.4) * sin(vA * 3.0 - uT * 0.3); float a = uK * 0.2 * pow(1.0 - vY, 0.7) * smoothstep(0.0, 0.06, vY) * vN * vN * r; gl_FragColor = vec4(vec3(1.0, 0.92, 0.72) * a, a); }' })); this.beam.frustumCulled = false; this.g.add(this.beam);
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,246,220,1)'); gr.addColorStop(0.18, 'rgba(255,214,140,0.55)'); gr.addColorStop(1, 'rgba(255,170,80,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    this.lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); this.lamp.position.set(0, R + 1.9, 0); this.net.add(this.lamp);
    // ---- on the sand: how far its peace reaches, and where it goes next
    this.zone = new LightRing(S, '#fff0c4', 1.5); this.next = new LightRing(S, '#ffb066', 2.4);
    this.mid = new THREE.Vector3(); this.nextAt = new THREE.Vector3(); this.order = [0, 1, 2]; this.face = 0; this.full = 0; this.zoneK = 0; this.nextK = 0; this.zi = this.ni = -1;
  }
  floor(i) { const q = W.nets[this.order[i]]; return groundHeight(W.at[0] + q[0], W.at[1] + q[1]) + W.netHigh; }
  spot(i, out) { const q = W.nets[this.order[i]]; return out.set(W.at[0] + q[0], 0, W.at[1] + q[1]); }
  reset(rnd) {
    for (let i = 2; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [this.order[i], this.order[j]] = [this.order[j], this.order[i]]; }
    this.zi = this.ni = -1; this.full = 0; this.face = rnd() * 6; this.open = false; this.set(-1, 1 / 60, null); this.zoneK = this.nextK = 0;
  }
  // where everything is at t seconds of the round. want: a point the hoop turns to face
  set(t, dt, want) {
    const L = W.stay, n = clamp(Math.floor(Math.max(0, t) / L), 0, 2), u = t - n * L, moving = n > 0 && u < W.move, end = t >= W.time;
    // ---- the haul: up, across, down
    let from = n, to = n, k = 1, up = 0; this.going = false;
    if (moving) { from = n - 1; const a = W.move * 0.24, b = W.move * 0.76; if (u < a) { k = 0; up = easy(u / a); } else if (u < b) { k = easy((u - a) / (b - a)); up = 1; this.going = true; } else { k = 1; up = 1 - easy((u - b) / (W.move - b)); } }
    if (end) up = easy((t - W.time) / 1.6);
    this.open = t >= -4 && !end && (!moving || u > W.move * 0.93); this.idx = n; this.u = u;
    this.spot(from, _v); const x0 = _v.x, z0 = _v.z; this.spot(to, _v); const x = lerp(x0, _v.x, k), z = lerp(z0, _v.z, k), T = this.game.time, sy = surfaceHeight(x, z, T);
    if (from !== to) this.course = Math.atan2(_v.x - x0, _v.z - z0); else if (this.course === undefined) this.course = 0.6;
    this.boat.position.set(x, sy + 0.05, z); this.boat.rotation.set(0.03 * Math.sin(T * 1.1) - (this.going ? 0.07 : 0), this.course + 0.06 * Math.sin(T * 0.3), 0.04 * Math.sin(T * 0.9 + 1), 'YXZ');
    const deep = lerp(this.floor(from), this.floor(to), k); this.mid.set(x, lerp(deep, -1.2 - W.hoop, up), z);
    if (want) this.face = dampAngle(this.face, Math.atan2(want.x - x, want.z - z), 2.2, dt);
    this.net.position.copy(this.mid); this.net.rotation.set(0.05 * Math.sin(T * 0.8), this.face, 0.05 * Math.sin(T * 0.63 + 2), 'YXZ');
    const top = this.mid.y + W.hoop + 2.2; this.line.position.set(x, top, z); this.line.scale.y = Math.max(0.01, sy - top);
    this.beam.position.set(x, sy - 0.2, z); this.beam.scale.y = Math.max(0.1, sy - this.mid.y + 1.5); this.beam.scale.x = this.beam.scale.z = 1; this.ub.uK.value = 1 - up * 0.7; this.ub.uT.value = this.un.uT.value = T;
    // ---- closing time: it blinks
    const last = W.time - t, blink = last < 10 && last > 0 ? 0.5 + 0.5 * Math.sin(T * (last < 4 ? 14 : 8)) : 0; this.uLit.value = 0.5 + 0.9 * blink; const ls = 2.6 + 1.4 * blink + 0.2 * Math.sin(T * 3); this.lamp.scale.set(ls, ls, 1); this.lamp.material.opacity = smoothstep(4, 17, this.game.camera.position.distanceTo(_v.set(x, top - 0.3, z))); // (right in her face it would be a white wall)
    this.full = moving && u > W.move * 0.5 ? 0 : this.full; this.un.uFull.value = damp(this.un.uFull.value, clamp(this.full / 14, 0, 1), 4, dt);
    // ---- the ring of peace, and the sign of where it will be next
    this.zoneK = damp(this.zoneK, this.open ? 0.62 : 0, 6, dt); if (this.zi !== to && this.zoneK < 0.05) { this.zi = to; this.spot(to, _v); this.zone.place(_v.x, _v.z, W.zone); } this.zone.show(this.zoneK);
    this.soon = n < 2 && !end ? (n + 1) * L - t : 99; const sign = this.soon < W.sign || moving; if (this.soon < W.sign && this.ni !== n + 1) { this.ni = n + 1; this.spot(n + 1, this.nextAt); this.next.place(this.nextAt.x, this.nextAt.z, 3); this.nextAt.y = this.floor(n + 1); }
    this.nextK = damp(this.nextK, sign && this.ni >= 0 ? 0.9 + 0.35 * Math.sin(T * 7) : 0, 6, dt); this.next.show(this.nextK); this.sign = sign && this.ni >= 0 && (this.soon < W.sign);
  }
  // is this place inside the ring where nobody may cut?
  calm(p, k = 1) { return this.open && Math.hypot(p.x - this.mid.x, p.z - this.mid.z) < W.zone * k; }
  show(v) { this.g.visible = v; if (!v) { this.zone.show(0); this.next.show(0); } }
}
