// What the old whale's blow needs round it, and what his groan shakes. All of it made once, hidden, and used again every round.
//   blow      a column of spray out of his blowhole
//   ring      a wreath of golden weed adrift on the water, a pool of foam in the middle of it: that is where to land
//   shade     each turtle's shadow on the sea: the one honest word on how high up you are
//   far       more sea. (the water round the lens ends 900 units out, and from up there you see that far)
//   stones    small things on the bottom that hop when he groans
//   crown, splash   water thrown up. (the breach contest has the same two for itself: breachSet.js)
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { surfaceHeight } from '../world/water.js';
import { seabedY } from '../creatures/sealife.js';
import { mulberry32, clamp, TAU } from '../core/util.js';
import { WHALE as W } from './tune.js';

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
const NOISE = 'float h2(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); } float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }';

export class WhaleSet {
  constructor(game) {
    this.game = game; const S = game.scene, lit = this.lit = { value: new THREE.Color(1, 1, 1) };
    this.all = []; const add = (m, order = 8) => { m.visible = false; m.frustumCulled = false; m.renderOrder = order; S.add(m); this.all.push(m); return m; };
    // ---- the blow: two skins of streaming spray, one inside the other
    {
      const mk = (r) => { const g = new THREE.CylinderGeometry(r, r, 1, 40, 26, true); g.translate(0, 0.5, 0); return g; }, a = mk(1), b = mk(0.55), n = a.attributes.position.count, g = new THREE.BufferGeometry();
      for (const [k, w] of [['position', 3], ['uv', 2]]) { const o = new Float32Array(n * 2 * w); o.set(a.attributes[k].array); o.set(b.attributes[k].array, n * w); g.setAttribute(k, new THREE.BufferAttribute(o, w)); }
      g.setIndex([...a.index.array, ...Array.from(b.index.array, (i) => i + n)]);
      this.blowU = { uAge: { value: 9 }, uHigh: { value: 1 }, uFade: { value: 0 }, uLit: lit };
      this.blowM = add(new THREE.Mesh(g, new THREE.ShaderMaterial({
        uniforms: this.blowU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `uniform float uAge, uHigh; varying vec2 vUv; varying float vIn; ${NOISE}
          void main(){ vUv = uv; float y = position.y, r0 = length(position.xz), a = uv.x * 6.2832; vIn = step(r0, 0.8);
            float n = vn(vec2(cos(a) * 1.7 + 4.0, y * 5.0 - uAge * 7.0) + sin(a) * 1.3), flare = mix(0.62, 2.5, pow(y, 0.8)) + 1.9 * smoothstep(0.78, 1.0, y);
            float r = r0 * flare * (0.72 + 0.6 * n), h = uHigh * (0.94 + 0.1 * vn(vec2(a * 3.0, uAge * 2.0)));
            gl_Position = projectionMatrix * modelViewMatrix * vec4(cos(a) * r, y * h, sin(a) * r, 1.0); }`,
        fragmentShader: `uniform float uAge, uFade; uniform vec3 uLit; varying vec2 vUv; varying float vIn; ${NOISE}
          void main(){ float y = vUv.y, sw = vUv.x * 14.0 + y * 1.6;
            float s = vn(vec2(sw * 2.0, y * 7.0 - uAge * 6.5)) * 0.4 + vn(vec2(sw * 5.0 + 3.0, y * 19.0 - uAge * 15.0)) * 0.34 + vn(vec2(sw * 13.0, y * 52.0 - uAge * 34.0)) * 0.26;
            float a = smoothstep(0.24 + 0.2 * y, 0.6 + 0.14 * y, s) * mix(0.9, 0.42, y) * smoothstep(1.0, 0.86, y) * uFade * (0.7 + 0.3 * vIn);
            gl_FragColor = vec4(uLit * mix(vec3(0.62, 0.75, 0.82), vec3(1.0), smoothstep(0.3, 0.68, s)), a); }`,
      })));
    }
    // ---- the wreath. (the drifting weed's own shape and material: it rides the same swell)
    {
      const src = game.kelp && game.kelp.group.children.find((m) => m.isInstancedMesh && m.count !== undefined && m.instanceMatrix.count >= 20 && m.geometry.index), N = W.wreath;
      this.wreath = null;
      if (src) {
        const m = new THREE.InstancedMesh(src.geometry, src.material, N), R = mulberry32(5), [x, z] = W.ring, r = W.ringR + 0.6, c = new THREE.Color();
        for (let i = 0; i < N; i++) { const a = (i / N) * TAU * 2 + (R() - 0.5) * 0.3, out = i % 2, k = r * (out ? 1.12 + 0.22 * R() : 0.97 + 0.08 * R()), sc = out ? 0.4 + 0.45 * R() : 0.75 + 0.3 * R(); m.setMatrixAt(i, _m.compose(_p.set(x + Math.sin(a) * k, out ? 0.02 - 0.2 * R() : 0.06, z + Math.cos(a) * k), _q.setFromEuler(_e.set(0, R() * TAU, 0)), _s.set(sc, sc * 1.3, sc))); const v = 0.7 + 0.65 * R(); m.setColorAt(i, c.setRGB(0.25 * v, (0.3 + 0.05 * R()) * v, 0.26 * v)); } // (from above, in the sun, the weed's own gold is a cartoon's: browner)
        m.matrixAutoUpdate = false; this.wreath = add(m, 0);
      }
    }
    // ---- the foam in the middle of it, and the shadows: thin skins laid on the water, vertex by vertex
    const skin = (r, rings, seg, mat, order) => { const pos = [], uv = [], ix = []; for (let j = 0; j <= rings; j++) for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU, k = j / rings; pos.push(Math.cos(a) * k * r, 0, Math.sin(a) * k * r); uv.push(Math.cos(a) * k, Math.sin(a) * k); if (j < rings) { const p = j * seg + i, q = j * seg + (i + 1) % seg; ix.push(p, q, p + seg, q, q + seg, p + seg); } } const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3).setUsage(THREE.DynamicDrawUsage)); b.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); b.setIndex(ix); return add(new THREE.Mesh(b, mat), order); };
    this.poolU = { uT: { value: 0 }, uK: { value: 1 }, uLit: lit, uPop: { value: 0 } };
    this.pool = skin(W.ringR, 7, 40, new THREE.ShaderMaterial({
      uniforms: this.poolU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uT, uK, uPop; uniform vec3 uLit; varying vec2 vUv; ${NOISE}
        float band(float d, float r, float w){ return smoothstep(w, 0.0, abs(d - r)); }
        void main(){ float d = length(vUv), a = atan(vUv.y, vUv.x), w = vn(vec2(a * 2.2 + 9.0, d * 4.0 + uT * 0.25)) - 0.5, e = d + w * 0.07;
          float lace = vn(vUv * 9.0 + uT * 0.12) * 0.4 + vn(vUv * 21.0 - uT * 0.2) * 0.34 + vn(vUv * 47.0 + uT * 0.3) * 0.26;
          float sw = a + d * 2.6 - uT * 0.12, arm = vn(vec2(cos(sw) * 2.4 + 7.0, sin(sw) * 2.4 + d * 3.0)); // (a slow turn of foam round the middle, thickest where it matters)
          float f = (smoothstep(0.34, 0.1, e) * 0.9 + smoothstep(0.95, 0.25, d) * smoothstep(0.42, 0.72, arm) * 0.62) * smoothstep(0.34, 0.66, lace + 0.1 * smoothstep(0.4, 0.0, d)) + band(d, uPop, 0.12) * step(0.001, uPop) * (1.0 - uPop);
          gl_FragColor = vec4(uLit * vec3(0.98, 1.0, 0.97), clamp(f, 0.0, 0.8) * uK); }`,
    }), 5);
    const shadeMat = () => new THREE.ShaderMaterial({ uniforms: { uK: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float uK; varying vec2 vUv; void main(){ float d = length(vUv); gl_FragColor = vec4(0.0, 0.05, 0.08, smoothstep(1.0, 0.35, d) * uK); }' });
    this.shades = [0, 1].map(() => skin(1, 3, 20, shadeMat(), 6));
    // ---- more sea, out to where the lens stops seeing. (a frame round the water's own square, in the water's own material. its
    // outer edge is lifted to where the sky begins: from up there a dark band showed between the two. see horizon())
    {
      const N = 40, M = 6, pos = [], ix = [];
      const edge = (i) => { const u = (i / N) * 4, s = Math.floor(u) % 4, f = (u % 1) * 2 - 1; return s === 0 ? [f, -1] : s === 1 ? [1, f] : s === 2 ? [-f, 1] : [-1, -f]; };
      for (let j = 0; j <= M; j++) for (let i = 0; i < N; i++) { const [x, z] = edge(i), r = 885 + (1790 - 885) * (j / M) ** 1.4; pos.push(x * r, -0.12, z * r); if (j < M) { const a = j * N + i, b = j * N + (i + 1) % N; ix.push(a, b, a + N, b, b + N, a + N); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(ix);
      this.far = add(new THREE.Mesh(g, game.water.mesh.material), 0); this.far.layers.set(1); this.far.userData.layerDone = true; // (1: the water's own pass)
      this.far.onBeforeRender = () => { if (game.post && game.post.dof) game.post.dof.bokehScale = 0; }; // (from up there everything is far away, and sharp)
    }
    // ---- stones and shells on the slope under him
    {
      const N = W.stones, g = new THREE.IcosahedronGeometry(0.5, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.16 * Math.sin(x * 9 + y * 5) + 0.12 * Math.sin(z * 11 + 2); p.setXYZ(i, x * k, y * k * 0.66, z * k * 0.85); } g.computeVertexNormals();
      this.hopU = { uHop: { value: 99 }, uAt: { value: new THREE.Vector3() }, uPow: { value: 1 } };
      const mat = std({ color: 0xffffff, roughness: 0.9 }, { key: 'whaleStones', caustics: 0.6, rim: 0.1, uniforms: this.hopU, vertexHead: 'uniform float uHop, uPow; uniform vec3 uAt;',
        vertexTransform: `{ vec3 ip = instanceMatrix[3].xyz; float sd = fract(ip.x * 0.37 + ip.z * 0.73), t = uHop - length(ip.xz - uAt.xz) * 0.012 - sd * 0.12, T = 0.42 + 0.34 * sd, u = t / T, v = (t - T) / (T * 0.55);
          float h = (u > 0.0 && u < 1.0 ? 4.0 * u * (1.0 - u) : 0.0) + (v > 0.0 && v < 1.0 ? 1.1 * v * (1.0 - v) : 0.0); transformed.y += h * (0.5 + 1.3 * sd) * uPow / length(instanceMatrix[1].xyz); }` });
      const m = this.stones = add(new THREE.InstancedMesh(g, mat, N), 0), c = new THREE.Color(); for (let i = 0; i < N; i++) m.setColorAt(i, c.setHSL(0.07 + 0.05 * Math.sin(i * 7), 0.18 + 0.1 * Math.sin(i * 3), 0.34 + 0.16 * Math.sin(i * 5.3)));
    }
    // ---- a crown of water round whatever comes down into it
    const cg = new THREE.CylinderGeometry(1, 1, 1, 64, 12, true); cg.translate(0, 0.5, 0);
    this.crowns = Array.from({ length: 4 }, () => add(new THREE.Mesh(cg, new THREE.ShaderMaterial({
      uniforms: { uAge: { value: 9 }, uPow: { value: 1 }, uSeed: { value: 0 }, uLit: lit }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `uniform float uAge, uPow, uSeed; varying vec2 vUv; varying float vH;
        float h(float n){ return fract(sin(n) * 43758.5453); } float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h(i), h(i + 1.0), f); }
        void main(){ vUv = uv; float a = uv.x * 6.2832, v = position.y, jag = 0.45 + 0.75 * n1(uv.x * 38.0 + uSeed * 31.0) * (0.45 + 0.55 * n1(uv.x * 97.0 + uSeed * 7.0));
          float t = uAge, up = (6.4 * t - 5.4 * t * t) * uPow * jag, r = (0.55 + 2.3 * sqrt(t) * (0.55 + 0.45 * v)) * mix(0.75, 1.25, clamp(uPow - 0.4, 0.0, 1.0));
          vec3 p = vec3(cos(a) * r, max(-0.15, v * up) - 0.05, sin(a) * r); vH = v; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform float uAge, uSeed; uniform vec3 uLit; varying vec2 vUv; varying float vH; ${NOISE}
        void main(){ float s = vn(vec2(vUv.x * 90.0 + uSeed, vH * 3.0 - uAge * 5.0)) * 0.42 + vn(vec2(vUv.x * 210.0, vH * 11.0 - uAge * 9.0)) * 0.34 + vn(vec2(vUv.x * 430.0, vH * 30.0 - uAge * 16.0)) * 0.24;
          float a = smoothstep(0.12 + 0.36 * vH + uAge * 0.34, 0.5 + 0.3 * vH + uAge * 0.3, s) * smoothstep(1.0, 0.6, vH) * smoothstep(1.2, 0.5, uAge) * 0.92;
          gl_FragColor = vec4(uLit * mix(vec3(0.5, 0.64, 0.72), vec3(1.0), smoothstep(0.3, 0.68, s)), a); }`,
    }))));
    this.nc = 0; this.t = 0; this.blowT = 9; this.hopT = 99; this.scale = [1, 1];
  }

  // the slope under the stretch he swims: strewn once a round. path(k): where he is, k from 0 to 1
  strew(r, path) {
    const m = this.stones, N = W.stones;
    for (let i = 0; i < N; i++) { path(r(), _p); const x = _p.x + (r() - 0.5) * 46, z = _p.z + (r() - 0.35) * 44, sc = 0.35 + 0.75 * r() ** 2; m.setMatrixAt(i, _m.compose(_p.set(x, seabedY(x, z) + sc * 0.12, z), _q.setFromEuler(_e.set(r() * 0.6, r() * TAU, r() * 0.6)), _s.setScalar(sc))); }
    m.instanceMatrix.needsUpdate = true;
  }
  // which of it is out: 'deep' (the itches), 'sky' (the flight), or nothing
  show(what) {
    for (const m of this.all) m.visible = false;
    if (what === 'deep') this.stones.visible = true;
    if (what === 'sky') { if (this.wreath) this.wreath.visible = true; this.pool.visible = this.far.visible = true; this.poolU.uK.value = 1; }
    this.blowT = 9; this.hopT = 99; this.hopU.uHop.value = 99; this.poolU.uPop.value = 0;
  }
  hop(at, pow) { this.hopT = 0; this.hopU.uAt.value.copy(at); this.hopU.uPow.value = pow; }
  blow(p, high) { this.blowT = 0; this.high = high; this.blowM.position.copy(p); this.blowM.visible = true; }
  pop() { this.poolU.uPop.value = 0.01; }
  crown(x, z, pow) { const c = this.crowns[this.nc++ % this.crowns.length], u = c.material.uniforms; c.position.set(x, surfaceHeight(x, z, this.game.time), z); u.uAge.value = 0; u.uPow.value = pow; u.uSeed.value = Math.random() * 10; c.visible = true; }
  // pow 0 (slipped in) to 1.8 (flat, from up there)
  splash(x, z, pow) {
    const G = this.game, y = surfaceHeight(x, z, G.time), S = G.particles.splash, n = Math.round(14 + pow * 70);
    if (pow > 0.2) this.crown(x, z, pow);
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, r = 0.3 + Math.random() * (0.5 + pow * 0.7), v = (0.6 + pow * 3.2) * (0.3 + Math.random()); S.spawn(x + Math.cos(a) * r, y + 0.05, z + Math.sin(a) * r, Math.cos(a) * v, (2.2 + pow * 6.5) * (0.35 + 0.75 * Math.random()), Math.sin(a) * v, 0.7 + pow * 0.6, (0.045 + 0.05 * pow) * (0.45 + 1.1 * Math.random() ** 2)); }
    _p.set(x, y - 0.6, z); G.particles.bubbles.burst(_p, Math.round(12 + pow * 22), 1 + pow * 1.6, 1.5, 0.12);
  }
  // a turtle's shadow: tight and dark when it is low
  shade(i, P, k) {
    const m = this.shades[i]; m.visible = k > 0.01; if (!m.visible) return;
    const h = Math.max(0, P.pos.y), r = 1.0 + h * 0.022; m.position.set(P.pos.x, 0, P.pos.z); m.material.uniforms.uK.value = k * (0.62 - 0.3 * clamp(h / 34, 0, 1)); this.scale[i] = r; this.lay(m, r, 0.14);
  }
  // How far down the sky reaches depends on which sky it is: the live one a degree and a bit below the level, the old dome not at all
  horizon() {
    const G = this.game, y = G.camera.position.y, live = G.skyClock && G.skyClock.on && G.skyfx && G.skyfx.ready && G.skyfx.live, h = Math.max(0, live ? y - 34 : y - 1.5); if (Math.abs(h - (this.lip ?? -9)) < 0.15) return;
    this.lip = h; const p = this.far.geometry.attributes.position, n = 40, M = p.count / n - 1; for (let j = 0; j <= M; j++) for (let i = 0; i < n; i++) p.setY(j * n + i, -0.12 + h * (j / M) ** 1.6); p.needsUpdate = true;
  }
  // lay a skin on the swell
  lay(m, r, up) {
    const g = m.geometry, p = g.attributes.position, uv = g.attributes.uv, t = this.game.time; for (let i = 0; i < p.count; i++) { const x = uv.getX(i) * r, z = uv.getY(i) * r; p.setXYZ(i, x, surfaceHeight(m.position.x + x, m.position.z + z, t) + up, z); } p.needsUpdate = true;
  }
  update(dt) {
    this.t += dt; const G = this.game; this.lit.value.copy(G.particles.splash.lit);
    if (this.stones.visible) { this.hopT += dt; this.hopU.uHop.value = this.hopT; }
    if (this.far.visible) { this.horizon(); this.poolU.uT.value = this.t; this.pool.position.set(W.ring[0], 0, W.ring[1]); this.lay(this.pool, W.ringR, 0.1); const u = this.poolU.uPop; if (u.value > 0) u.value = u.value >= 1 ? 0 : Math.min(1, u.value + dt * 1.5); }
    if (this.blowM.visible) {
      this.blowT += dt; const t = this.blowT, u = this.blowU, T = W.climb; u.uAge.value = t; const k = Math.min(1, t / T);
      u.uHigh.value = Math.max(0.5, this.high * (1 - (1 - k) ** W.rush) - 1.2 - Math.max(0, t - T - 0.25) * 11); u.uFade.value = Math.min(1, t * 8) * clamp(1 - (t - T - 0.1) / 1.5, 0, 1); if (t > T + 1.7) this.blowM.visible = false;
    }
    for (const c of this.crowns) { if (!c.visible) continue; const u = c.material.uniforms; u.uAge.value += dt; if (u.uAge.value > 1.2) c.visible = false; }
  }
}
