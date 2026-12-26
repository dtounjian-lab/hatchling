// What the river of the race looks like. The water itself cannot be drawn (it is water in water), so it is told by what
// it carries: bright threads that run with it, most of them along its skin, and thickest in the band where it is quickest;
// small bubbles; two slim ribbons of light on the banks, whose sparks run downstream, with a low wall of light standing
// on the outside of every bend, to be seen from far off; and the weed on the bed, lying over in the flow. The middle is left clear, so
// the next bend is always to be seen. Everything moves in the vertex shaders: nothing here is touched by the processor
// but a few numbers a frame.
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { groundHeight } from '../world/terrain.js';
import { mulberry32, clamp, lerp, smoothstep } from '../core/util.js';

// both streams as a picture the shaders read: for each place [x y z w], [tx ty tz h], [nx nz k q], the short one below the long
export function streamTexture(river) {
  const A = river.main, B = river.cut, W = Math.max(A.N, B.N), d = new Float32Array(W * 6 * 4);
  [A, B].forEach((S, k) => {
    for (let i = 0; i < W; i++) {
      const j = Math.min(i, S.N - 1), put = (row, v) => d.set(v, ((k * 3 + row) * W + i) * 4);
      put(0, [S.x[j], S.y[j], S.z[j], S.w[j]]); put(1, [S.tx[j], S.ty[j], S.tz[j], S.h[j]]); put(2, [S.nx[j], S.nz[j], S.k[j], S.q ? S.q[j] : 0]);
    }
  });
  const t = new THREE.DataTexture(d, W, 6, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}
export const GLSL_STREAM = (river) => /* glsl */ `
  uniform sampler2D uStream;
  const float LA = ${river.main.len.toFixed(4)}, NA = ${river.main.N.toFixed(1)}, LB = ${river.cut.len.toFixed(4)}, NB = ${(river.cut.N - 1).toFixed(1)};
  // the place s along stream way (0 the big one, 1 the short one)
  void place(float s, float way, out vec4 a, out vec4 b, out vec4 c){
    int row = way > 0.5 ? 3 : 0, i0, i1; float f;
    if (way > 0.5) { f = clamp(s / LB * NB, 0.0, NB); i0 = int(f); i1 = min(i0 + 1, int(NB)); }
    else { f = mod(s / LA * NA, NA); i0 = int(f); i1 = i0 + 1 >= int(NA) ? 0 : i0 + 1; }
    float g = fract(f);
    a = mix(texelFetch(uStream, ivec2(i0, row), 0), texelFetch(uStream, ivec2(i1, row), 0), g);
    b = mix(texelFetch(uStream, ivec2(i0, row + 1), 0), texelFetch(uStream, ivec2(i1, row + 1), 0), g);
    c = mix(texelFetch(uStream, ivec2(i0, row + 2), 0), texelFetch(uStream, ivec2(i1, row + 2), 0), g);
  }`;

const BEHIND = 26, SPAN = 118; // how much of the river round the lens is given threads

export class RiverLook {
  constructor(scene, river) {
    this.river = river; this.scene = scene;
    this.time = { value: 0 };
    const tex = { value: streamTexture(river) };
    this.u = { uStream: tex, uT: this.time, uS: { value: 0 }, uK: { value: 1 }, uMe: { value: new THREE.Vector4(0, 0, 0, 0) }, uCheer: { value: 0 }, uQuick: { value: 0 } };
    this.group = new THREE.Group(); this.group.name = 'race'; this.group.visible = false;
    scene.add(this.group);
    this.threads(); this.banks(); this.bubbles(); this.weed(); this.arch();
  }
  add(geo, mat, order) { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; m.userData.shadowDone = true; this.group.add(m); return m; }

  // ---- threads of brighter water, running with it
  threads() {
    const N = 510, CUT = 90, QUICK = 130, SEG = 7, /* (more of them and the turtles were lost in white strokes) */ R = mulberry32(41), g = new THREE.InstancedBufferGeometry(), pos = [], idx = [];
    for (let i = 0; i <= SEG; i++) { pos.push(-1, i / SEG, 0, 1, i / SEG, 0); if (i < SEG) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const A = new Float32Array(N * 4), B = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      // most of them on the skin of the river, low and to the sides; a few inside it, faint; none where the lens rides
      const skin = R() < 0.8, a = R() * Math.PI * 2, q = skin ? 0.9 + R() * 0.14 : 0.35 + R() * 0.45;
      let u = Math.cos(a), v = Math.sin(a); const m = Math.max(Math.abs(u), Math.abs(v)), sq = lerp(1, 1 / m, 0.55); u *= q * sq; v *= q * sq;
      if (v > 0.35 && R() < 0.55) v = -v;
      A.set([R(), u, v, R()], i * 4);
      B.set([lerp(4.5, 7.5, R()), lerp(2.2, skin ? 7 : 4, R() * R()), (skin ? 0.75 + 0.6 * R() : 0.45), i < CUT ? 1 : 0], i * 4);
      // (the quick water: a loose road of them a little below her, so the lens looks down on it)
      if (i >= CUT && i < CUT + QUICK) { const x = R() + R() - 1; A.set([R(), x, lerp(-0.75, -0.2, R()), R()], i * 4); B.set([lerp(9, 13, R()), lerp(3, 8, R()), lerp(1.1, 1.8, R()) * (1 - 0.35 * Math.abs(x)), 2], i * 4); }
    }
    g.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(B, 4));
    g.instanceCount = N;
    this.threadMesh = this.add(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        ${GLSL_STREAM(this.river)}
        uniform float uT, uS, uQuick; attribute vec4 aA, aB; varying vec2 vP; varying float vA, vW;
        const float F0 = ${this.river.forkS.toFixed(2)}, J0 = ${this.river.joinS.toFixed(2)};
        void main(){
          float qk = step(1.5, aB.w), way = aB.w - 2.0 * qk, len = aB.y, s0, s; vW = way + 2.0 * qk;
          if (way > 0.5) s0 = mod(aA.x * LB + uT * aB.x, LB);
          else { float a = uS - ${BEHIND.toFixed(1)}; s0 = a + mod(aA.x * ${SPAN.toFixed(1)} + uT * aB.x - a, ${SPAN.toFixed(1)}); }
          s = s0 + (position.y - 0.5) * len;
          vec4 a, b, c; place(s, way, a, b, c);
          float wob = sin(s * 0.23 + aA.w * 40.0 + uT * 0.6) * 0.06;
          vec3 p = a.xyz + vec3(c.x, 0.0, c.y) * mix(a.w * (aA.y + wob), c.w + aA.y * 1.15, qk) + vec3(0.0, b.w * (aA.z + wob), 0.0);
          p.y = min(p.y, -0.35);
          vec3 toE = cameraPosition - p; float d = length(toE);
          vec3 side = normalize(cross(b.xyz, toE));
          float w = 0.017 * aB.z * (1.0 + d * 0.045), m = mod(s0, LA);
          p += side * position.x * w;
          vP = vec2(position.x, position.y);
          float ends = way > 0.5 ? smoothstep(0.0, 6.0, s) * smoothstep(LB, LB - 6.0, s) : 1.0;
          ends *= 1.0 + qk * ((1.0 + 0.5 * uQuick) * (1.0 - smoothstep(F0 - 16.0, F0 - 4.0, m) * (1.0 - smoothstep(J0, J0 + 12.0, m))) - 1.0);
          vA = aB.z * ends * smoothstep(1.4, mix(4.5, 13.0, qk), d) * (0.2 + 0.8 * exp(-d * mix(0.024, 0.014, qk))) * smoothstep(90.0, 56.0, d);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uK; varying vec2 vP; varying float vA, vW;
        void main(){
          // (bright at its head, thinning out behind, so that even a still picture of it runs)
          float along = smoothstep(0.0, 0.75, vP.y) * smoothstep(1.0, 0.9, vP.y);
          float a = (1.0 - vP.x * vP.x) * along * vA * uK * 0.6;
          vec3 c = vW > 1.5 ? vec3(1.0, 1.0, 0.94) : mix(vec3(0.66, 0.96, 1.0), vec3(1.0, 0.88, 0.62), vW);
          gl_FragColor = vec4(c * a, a);
        }`,
    }), 4);
  }

  // ---- the banks: a slim ribbon on either side, open where the two streams run into each other
  banks() {
    const R = this.river, pos = [], dir = [], inf = [], out = [], idx = [], o = {}, p = new THREE.Vector3();
    [R.main, R.cut].forEach((S, k) => {
      const O = k ? R.main : R.cut, n = S.closed ? S.N : S.N - 1;
      for (const side of [-1, 1]) {
        const base = pos.length / 3, W = 4;
        // how much this bank is the outside of a bend, from a little before it to a little after
        const bend = (i) => { let m = 0; for (let j = -9; j <= 6; j += 3) m += clamp((side * S.read(S.k, (i - j) * S.step) - 0.008) * 19, 0, 1) / 6; return k ? 0 : m; };
        for (let i = 0; i <= n; i++) {
          const j = S.closed ? i % S.N : i, h = -0.42;
          p.set(S.x[j] + S.nx[j] * S.w[j] * side, S.y[j] + S.h[j] * h, S.z[j] + S.nz[j] * S.w[j] * side);
          O.locate(p, null, o);
          const inside = Math.abs(o.across) / o.w, dy = Math.abs(p.y - (O.read(O.y, o.s) + O.read(O.h, o.s) * h));
          let open = o.end > 0.4 ? 1 : smoothstep(0.93, 1.06, inside);
          open = Math.max(open, smoothstep(2.2, 3.4, dy));
          // (-1 and 1: the two edges of the ribbon. 2 and 3: foot and head of the wall)
          const b = bend(i); for (const e of [-1, 1, 2, 3]) { pos.push(p.x, p.y, p.z); dir.push(S.tx[j], S.ty[j], S.tz[j]); inf.push(i * S.step, e, side * (k ? 2 : 1), open); out.push(b); }
          if (i < n) { const a = base + i * W; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); if (!k && (b > 0.02 || bend(i + 1) > 0.02)) idx.push(a + 2, a + 3, a + W + 2, a + 3, a + W + 3, a + W + 2); }
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3)); g.setAttribute('aI', new THREE.Float32BufferAttribute(inf, 4)); g.setAttribute('aO', new THREE.Float32BufferAttribute(out, 1)); g.setIndex(idx);
    this.add(g, new THREE.ShaderMaterial({
      // (light laid over the water, not only added to it: far off the water is as bright as the ribbon, and nothing would show)
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec3 aDir; attribute vec4 aI; attribute float aO; varying vec4 vI; varying float vD, vW, vO, vN; uniform float uS;
        void main(){
          vec3 toE = cameraPosition - position; float d = length(toE);
          // only the stretch that comes next is lit, and what is just behind: the rest of the loop would lie across it
          float ahead = mod(aI.x + (abs(aI.z) > 1.5 ? ${this.river.forkS.toFixed(2)} : 0.0) - uS + 60.0, ${this.river.len.toFixed(4)}) - 60.0;
          vN = smoothstep(104.0, 74.0, ahead) * smoothstep(-46.0, -26.0, ahead);
          vW = 0.13 + d * 0.0062; vO = aO; // (never thinner than a line on the screen, however far)
          vec3 p = position;
          if (aI.y > 1.5) p.y += (aI.y - 2.0) * (1.2 + 2.6 * aO); else p += normalize(cross(aDir, toE)) * aI.y * vW;
          p.y = min(p.y, -0.3);
          vI = aI; vD = d;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uT, uK; uniform vec4 uMe; varying vec4 vI; varying float vD, vW, vO, vN;
        void main(){
          if (vN < 0.004) discard;
          float e = abs(vI.y), way = step(1.5, abs(vI.z)), sd = sign(vI.z);
          float core = smoothstep(0.34, 0.1, e), halo = pow(1.0 - e, 2.4) * 0.3;
          // sparks running downstream: sharp in front, long behind
          float f = fract((vI.x - uT * 11.0) / 7.0);
          float spark = pow(f, 3.0) * smoothstep(1.0, 0.95, f);
          float far = (0.34 + 0.66 * exp(-vD * 0.02) + 0.3 * vO) * vN * smoothstep(0.8, 3.5, vD), haze = smoothstep(12.0, 55.0, vD);
          // where she comes near a bank it lights up beside her, before she is through it
          float me = way == uMe.w ? smoothstep(9.0, 0.0, abs(vI.x - uMe.x)) * (sd < 0.0 ? uMe.y : uMe.z) : 0.0;
          float a = (core * (0.16 + 0.95 * spark + 0.24 * haze) + halo * (0.55 + 0.6 * spark)) * vI.w * far * uK * (1.0 + me * 1.3 + way * 0.5);
          if (vI.y > 1.5) {
            // the wall: brightest at its foot, streaks running along it, thinner close by, where it would be in the way
            float h = vI.y - 2.0, st = 0.5 + 0.5 * sin(vI.x * 0.9 - uT * 7.0 + h * 1.6 + 2.0 * sin(vI.x * 0.31 - uT * 1.7));
            a = pow(1.0 - h, 1.7) * (0.3 + 0.7 * st) * vO * vI.w * far * uK * (0.16 + 0.42 * smoothstep(8.0, 34.0, vD));
          }
          vec3 c = mix(mix(vec3(0.42, 0.95, 0.88), vec3(1.0, 0.86, 0.52), way), vec3(1.0, 0.72, 0.42), me * 0.8);
          c = mix(c, mix(vec3(0.9, 1.0, 0.95), vec3(1.0, 0.92, 0.7), way), max(haze * 0.75, vO * 0.5) * (1.0 - me));
          a = min(a * 0.62, 1.0); gl_FragColor = vec4(c * a, a * (0.12 + 0.5 * haze)); // (light in running water, not paint on a road)
        }`,
    }), 5);
  }

  // ---- small bubbles carried along
  bubbles() {
    const N = 260, R = mulberry32(77), g = new THREE.BufferGeometry(), A = new Float32Array(N * 4), pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const a = R() * 6.283, q = Math.sqrt(R()) * 0.95; A.set([R(), Math.cos(a) * q, Math.sin(a) * q, R()], i * 4); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aA', new THREE.BufferAttribute(A, 4));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.NormalBlending,
      vertexShader: /* glsl */ `
        ${GLSL_STREAM(this.river)}
        uniform float uT, uS; attribute vec4 aA; varying float vA;
        void main(){
          float a0 = uS - 14.0, s = a0 + mod(aA.x * 80.0 + uT * (4.6 + aA.w * 2.0) - a0, 80.0);
          vec4 a, b, c; place(s, 0.0, a, b, c);
          vec3 p = a.xyz + vec3(c.x, 0.0, c.y) * a.w * (aA.y + 0.05 * sin(uT * 1.7 + aA.w * 50.0)) + vec3(0.0, b.w * aA.z + 0.14 * sin(uT * 2.3 + aA.w * 80.0), 0.0);
          p.y = min(p.y, -0.4);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          vA = smoothstep(1.2, 3.5, d) * smoothstep(48.0, 24.0, d) * 0.6;
          gl_PointSize = min(26.0, (26.0 + 46.0 * aA.w * aA.w) / max(d, 0.5));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uK; varying float vA;
        void main(){
          vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;
          float ring = smoothstep(0.5, 0.4, d) * (0.2 + 0.8 * smoothstep(0.2, 0.45, d)), hl = smoothstep(0.16, 0.0, length(c - vec2(-0.13, -0.15)));
          gl_FragColor = vec4(0.8, 0.97, 1.0, (ring * 0.55 + hl) * vA * uK);
        }`,
    }));
    m.frustumCulled = false; m.renderOrder = 6; this.group.add(m);
  }

  // ---- weed on the bed under it, laid over by the flow
  weed() {
    const R = mulberry32(1234), S = this.river.main, C = this.river.cut, N = 460, BL = 5, SEG = 5, pos = [], uv = [], nor = [], idx = [];
    for (let b = 0; b < BL; b++) {
      const a = (b / BL) * 6.283 + R(), cx = Math.cos(a) * 0.16, cz = Math.sin(a) * 0.16, tall = 0.6 + 0.4 * R(), base = pos.length / 3;
      for (let i = 0; i <= SEG; i++) {
        const t = i / SEG, w = 0.05 * (1 - t * t * 0.85) * (0.4 + Math.min(1, t * 4) * 0.6);
        for (const e of [-1, 1]) { pos.push(cx + Math.cos(a + 1.2) * w * e, t * tall, cz + Math.sin(a + 1.2) * w * e); uv.push(b / BL, t); nor.push(0, 1, 0); }
        if (i < SEG) { const q = base + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      }
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    const A = new Float32Array(N * 4), D = new Float32Array(N * 4), p = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < N * 6 && n < N; i++) {
      // in drifts, thickest along the banks
      const cut = R() < 0.1, L = cut ? C : S, s = R() * L.len, drift = Math.sin(s * 0.19) + Math.sin(s * 0.083 + 2) * 0.8;
      if (R() > 0.35 + 0.5 * drift) continue;
      const u = (R() < 0.5 ? -1 : 1) * lerp(0.25, 1.3, Math.pow(R(), 0.6));
      L.at(s, u * L.read(L.w, s), 0, p);
      const y = groundHeight(p.x, p.z), room = p.y - L.read(L.h, s) - y;
      const h = clamp(room + 1.6, 1.6, 4.6) * (0.65 + 0.5 * R());
      L.dir(s, _d); const l = Math.hypot(_d.x, _d.z);
      A.set([p.x, y - 0.12, p.z, h], n * 4); D.set([_d.x / l, _d.z / l, R(), 0.75 + 0.5 * smoothstep(1.4, 0.6, Math.abs(u))], n * 4); n++;
    }
    g.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('aD', new THREE.InstancedBufferAttribute(D, 4));
    g.instanceCount = n;
    const mat = std({ color: 0xffffff, roughness: 0.7, side: THREE.DoubleSide }, {
      key: 'raceweed', caustics: 0.7, translucency: 0.5,
      vertexHead: 'attribute vec4 aA, aD; varying vec2 vWd;',
      vertexNormal: 'objectNormal = normalize(vec3(-aD.x * 0.45, 0.9, -aD.y * 0.45));',
      vertexTransform: /* glsl */ `{
        float t = position.y, h = aA.w, yaw = aD.z * 6.283, cy = cos(yaw), sy = sin(yaw);
        // each strand leans further over the higher it stands, and the gusts in the water run along them
        float gust = sin(uTime * 2.6 - dot(aA.xz, aD.xy) * 0.42 + aD.z * 3.0);
        float th = (1.3 + 0.24 * gust + 0.10 * sin(uTime * 7.0 + aD.z * 60.0 + uv.x * 9.0) * t) * aD.w * (0.84 + 0.3 * uv.x);
        float a0 = 0.3 * th, a = a0 + (th - a0) * t, k = h / max(th - a0, 0.05);
        vec2 off = vec2(position.x * cy - position.z * sy, position.x * sy + position.z * cy) * (0.7 + 0.25 * h);
        float lie = k * (cos(a0) - cos(a));
        transformed = vec3(aA.x + off.x + aD.x * lie, aA.y + k * (sin(a) - sin(a0)), aA.z + off.y + aD.y * lie);
        vWd = vec2(t, aD.z);
      }`,
      fragHead: 'varying vec2 vWd;',
      fragNormal: 'normal = normalize(vNormal);', // (a blade is lit the same from either side: thin things have no dark back)
      fragDiffuse: 'diffuseColor.rgb = mix(vec3(0.07, 0.12, 0.04), vec3(0.34, 0.40, 0.13), vWd.x * 0.9 + 0.1 * vWd.y) * (0.7 + 0.5 * vWd.y);',
    });
    const m = this.add(g, mat, 0); m.receiveShadow = true;
  }

  // ---- the line: an arch of bubbles let out of the sand on either side, meeting over the river
  arch() {
    const S = this.river.main, N = 760, R = mulberry32(9), g = new THREE.BufferGeometry(), A = new Float32Array(N * 4), pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) A.set([R(), R() < 0.5 ? -1 : 1, R(), R()], i * 4);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aA', new THREE.BufferAttribute(A, 4));
    const c = S.at(0), w = S.w[0] + 1.1, nx = S.nx[0], nz = S.nz[0], gl = groundHeight(c.x - nx * w, c.z - nz * w), gr = groundHeight(c.x + nx * w, c.z + nz * w);
    this.gate = new THREE.Vector3().copy(c);
    const u = { ...this.u, uC: { value: new THREE.Vector4(c.x, c.y, c.z, w) }, uN: { value: new THREE.Vector2(nx, nz) }, uG: { value: new THREE.Vector3(gl, gr, -0.75) }, uD: { value: new THREE.Vector2(S.tx[0], S.tz[0]) } };
    const m = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uT, uCheer; uniform vec4 uC; uniform vec2 uN, uD; uniform vec3 uG; attribute vec4 aA; varying float vA;
        void main(){
          float q = fract(aA.x + uT * (0.11 + 0.05 * aA.z + 0.1 * uCheer)), sd = aA.y;
          // up out of the sand, then over: a quarter turn on each side
          float an = q * 1.5708, y0 = sd < 0.0 ? uG.x : uG.y;
          float loose = (0.12 + 0.5 * q * q + uCheer * 0.6 * q) ;
          float jx = (aA.z - 0.5) * 2.0, jy = (aA.w - 0.5) * 2.0, wob = sin(uT * 3.0 + aA.w * 40.0) * 0.1;
          float ac = sd * uC.w * pow(cos(an), 0.42) + (jx * loose + wob), y = mix(y0, uG.z, pow(sin(an), 0.8)) + jy * loose * 0.6;
          vec3 p = vec3(uC.x + uN.x * ac + uD.x * jy * loose * 0.5, min(y, -0.25), uC.z + uN.y * ac + uD.y * jy * loose * 0.5);
          vec4 mv = viewMatrix * vec4(p, 1.0); float d = -mv.z;
          vA = smoothstep(0.0, 0.05, q) * smoothstep(1.0, 0.9, q) * smoothstep(0.8, 3.0, d) * smoothstep(95.0, 45.0, d) * (0.55 + 0.45 * aA.w);
          gl_PointSize = clamp((60.0 + 120.0 * aA.w * aA.w) / max(d, 0.5), 2.2, 34.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uK, uCheer; varying float vA;
        void main(){
          vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;
          float ring = smoothstep(0.5, 0.38, d) * (0.25 + 0.75 * smoothstep(0.15, 0.45, d)), hl = smoothstep(0.17, 0.0, length(c - vec2(-0.12, -0.14)));
          float a = (ring * 0.5 + hl * 0.9) * vA * uK * (0.7 + 0.35 * uCheer);
          gl_FragColor = vec4(mix(vec3(0.75, 0.97, 1.0), vec3(1.0, 0.88, 0.6), 0.45 * uCheer) * a, a);
        }`,
    }));
    m.frustumCulled = false; m.renderOrder = 6; this.group.add(m);
  }

  show(v) { this.group.visible = v; }
  // t: seconds; s: how far round the lens is, never wrapped; me: { s, u, way, quick } her own place, for the light on the banks, and how far she is in the quick water
  update(dt, s, me, k = 1, cheer = 0) {
    this.time.value += dt;
    this.u.uS.value = s; this.u.uK.value = k; this.u.uCheer.value = cheer; this.u.uQuick.value = me.quick || 0;
    const e = (x) => smoothstep(0.62, 0.98, x);
    this.u.uMe.value.set(me.s, e(-me.u), e(me.u), me.way);
  }
}
const _d = new THREE.Vector3();
