// The far shape of a turtle in a crowd: one light body in one piece, its flippers beating in the vertex shader, all of them in a
// single draw. A turtle a dozen lengths away is a hundred pixels: what is read there is the outline, the stroke and the color.
// The parts are the same ones the near turtle is put together from, cut down, and they are placed by the same rig, so a turtle
// that crosses from one to the other keeps her size, her stroke and her colors.
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { simplified } from '../core/simplify.js';
import { EYE, HIND } from '../player/turtleModel.js';

// kinds of part, as the shader counts them: 0 shell, 1 soft body, 2 head, 3 right and 4 left front flipper, 5 and 6 the rear ones, 7 tail
const PARTS = (G) => [[G.shells.loggerhead, 0, 420, 0.09], [G.body, 1, 110, 0.16], [G.heads.normal, 2, 190, 0.12], [G.ffR, 3, 104, 0.1], [G.ffL, 4, 104, 0.1], [G.rfR, 5, 46, 0.16], [G.rfL, 6, 46, 0.16], [G.tail, 7, 20, 0.3]];

function merge(G) {
  const pos = [], nor = [], at = [], idx = [];
  for (const [src, kind, want, err] of PARTS(G)) {
    const tris = src.index.count / 3, g = tris > want ? simplified(src, want / tris, err) : src, I = g.index.array, seen = new Map();
    const P = g.attributes.position, N = g.attributes.normal, U1 = g.attributes.uv, U2 = g.attributes.uv1;
    for (let i = 0; i < I.length; i++) {
      let v = seen.get(I[i]);
      if (v === undefined) { v = pos.length / 3; seen.set(I[i], v); const k = I[i]; pos.push(P.getX(k), P.getY(k), P.getZ(k)); nor.push(N.getX(k), N.getY(k), N.getZ(k)); at.push(U1.getX(k), U1.getY(k), kind, U2 ? U2.getX(k) * 3 : 0); }
      idx.push(v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(at, 4));
  g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.2);
  return g;
}

// (the same strokes as flipperPose() in player/turtleModel.js, swimming, and the same places as computeRig() for a grown one)
const rear = (h) => `vec4(${[h.x, h.y, h.z, h.s].map((v) => v.toFixed(4)).join(', ')})`;
const POSE = /* glsl */ `
  attribute vec4 aPart; attribute vec4 aShapeA; attribute vec4 aShapeB; attribute vec4 aBeat;
  attribute vec3 aFarA; attribute vec3 aFarB; attribute vec3 aFarC; attribute vec3 aFarD; attribute vec3 aFarE;
  varying vec3 vColA; varying vec3 vColB; varying vec3 vPale; varying vec4 vPart; varying float vLeather;
  mat3 farR; vec3 farP; vec3 farS;
  void farPose() {
    float k = aPart.z, sw = aShapeA.x, sl = aShapeA.y, hr = 0.105 * aShapeA.w;
    farR = mat3(1.0); farP = vec3(0.0, 0.04, 0.0); farS = vec3(0.4 * sw, 0.158 * aShapeA.z, 0.5 * sl);
    if (k > 6.5) { farP = vec3(0.0, -0.012, -0.44 * sl); farS = vec3(0.035, 0.028, 0.11); return; }
    if (k < 1.5) { if (k > 0.5) farS *= 1.0 - aShapeB.w; return; }
    if (k < 2.5) { farP = vec3(0.0, 0.03 + 0.03 * (aShapeA.w - 1.0), 0.5 * sl + hr * 1.05); farS = vec3(hr * 0.95 * aShapeB.x, hr * 0.88, hr * (1.1 + aShapeB.y)); return; }
    float ph = aBeat.x * 6.2831853, s = sin(ph), c = cos(ph), amp = aBeat.y, g = aBeat.z, turn = aBeat.w, side = (k > 3.5 && k < 4.5) || k > 5.5 ? -1.0 : 1.0;
    vec3 r;
    if (k < 4.5) {
      r = vec3(mix(-0.55 * s * amp, 0.25, g), mix(0.35 + 0.42 * (0.5 - 0.5 * c) * amp - 0.1 * amp, 1.2, g) - side * turn * 0.25, mix(0.85 * c * amp + 0.05, -0.06, g));
      // (the tip trails the stroke: a blade that flexes, not a board)
      r.z += (0.16 * s * amp * (1.0 - g)) * abs(position.x);
      farP = vec3(0.31 * sw * side, -0.005, 0.25 * sl); farS = vec3(0.52 * aShapeB.z);
    } else {
      r = vec3(0.0, 1.2 + side * turn * 0.45, 0.08 * sin(ph + 1.2) * (1.0 - g * 0.6) + side * turn * 0.2);
      vec4 hind = mix(${rear(HIND.own)}, ${rear(HIND.leather)}, aShapeB.w);
      farP = vec3(hind.x * sw * side, hind.y + ${HIND.low.toFixed(4)} * (1.0 - aShapeA.z), hind.z * sl); farS = vec3(hind.w);
    }
    r.y *= side; r.z *= side;
    float cx = cos(r.x), sx = sin(r.x), cy = cos(r.y), sy = sin(r.y), cz = cos(r.z), sz = sin(r.z);
    farR = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy) * mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0) * mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
  }
`;
const E = EYE.normal.map((v) => v.toFixed(4));

export class CrowdFar {
  constructor(scene, G, mats, max) {
    this.max = max;
    const g = merge(G), mk = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.tris = g.index.count / 3;
    this.at = { aShapeA: mk(4), aShapeB: mk(4), aBeat: mk(4), aFarA: mk(3), aFarB: mk(3), aFarC: mk(3), aFarD: mk(3), aFarE: mk(3) };
    for (const k in this.at) g.setAttribute(k, this.at[k]);
    const mat = std({ roughness: 0.62, metalness: 0 }, {
      key: 'crowdfar', rim: 0.05, caustics: 0.9, translucency: 0.2,
      uniforms: { uMskS: mats.shells.loggerhead.userData.uniforms.uMsk, uMskF: mats.ff.userData.uniforms.uMsk },
      vertexHead: POSE,
      vertexNormal: 'farPose(); objectNormal = normalize(farR * (objectNormal / max(farS, vec3(1e-4))));',
      vertexTransform: `transformed = farP + farR * (transformed * farS); vPart = aPart; vLeather = aShapeB.w;
        { float shell = step(aPart.z, 0.5); vColA = mix(aFarD, aFarA, shell); vColB = mix(aFarE, aFarB, shell); vPale = mix(mix(aFarE, aFarD, 0.2), aFarC, shell); }`,
      fragHead: 'uniform sampler2D uMskS; uniform sampler2D uMskF; varying vec3 vColA; varying vec3 vColB; varying vec3 vPale; varying vec4 vPart; varying float vLeather;',
      fragDiffuse: /* glsl */ `
        {
          vec4 ms = texture2D(uMskS, vPart.xy), mf = texture2D(uMskF, vPart.xy);
          vec3 col; float ao = 1.0;
          if (vPart.z < 0.5) {
            float core = smoothstep(0.38, 0.95, ms.r), an = vnoise(vObj.xz * 4.0 + 4.0);
            col = mix(mix(vColA, vColB, ms.g * 0.5), mix(vColA, vColB, smoothstep(0.72, 0.8, vnoise(vObj.xz * 13.0)) * 0.4), vLeather);
            col *= (1.0 - 0.3 * core * (1.0 - vLeather)) * (0.76 + 0.44 * an);
            col = mix(col, vPale, smoothstep(1.03, 1.7, vPart.w)); ao = mix(ms.b, 1.0, vLeather * 0.6);
          } else {
            float fl = step(2.5, vPart.z) * step(vPart.z, 4.5), shade = mix(0.5, mf.g, fl);
            col = vColA * mix(0.74, 1.28, shade);
            float under = 1.0 - smoothstep(-0.55, 0.0, vObj.y);
            col = mix(col, vPale, under * 0.9); col = mix(col, vColB, mf.a * 0.35 * fl);
            if (vPart.z > 1.5 && vPart.z < 2.5) { float de = length(vec3(abs(vObj.x), vObj.y, vObj.z) - vec3(${E[0]}, ${E[1]}, ${E[2]})) / ${E[3]}; col = mix(vec3(0.012, 0.009, 0.007), col, smoothstep(0.98, 1.12, de)); }
          }
          diffuseColor.rgb = col * mix(1.0, ao, 0.5);
        }`,
      fragEmissive: /* glsl */ `
        {
          vec3 Vk = normalize(cameraPosition - vWPos), Nk = normalize(vWNrm), Lk = normalize(uSunDir);
          float skyRim = pow(1.0 - max(dot(Nk, Vk), 0.0), 3.0);
          totalEmissiveRadiance += uRimColor * skyRim * smoothstep(-0.3, 0.4, Nk.y) * 0.1;
          totalEmissiveRadiance += uSunColor * skyRim * pow(max(dot(-Vk, Lk), 0.0), 2.0) * smoothstep(-0.05, 0.02, Lk.y) * (0.085 + 0.24 * uMoonK) * csT * max(dot(Nk, Lk) * 0.5 + 0.5, 0.0);
        }`,
    });
    const m = (this.mesh = new THREE.InstancedMesh(g, mat, max));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.visible = false; m.receiveShadow = true; m.userData.shadowDone = true; // (it throws none: a shadow is drawn without the shader that puts it together)
    this.who = new Int32Array(max).fill(-1); this.seen = 0; this.n = 0;
    scene.add(m);
  }

  begin(changed) { this.n = 0; if (changed) this.who.fill(-1); }
  // one of them, at the place and size of this matrix. `C` holds the colors of everybody, by their own number
  put(a, matrix, C) {
    const j = this.n++, T = this.at;
    this.mesh.setMatrixAt(j, matrix); T.aBeat.setXYZW(j, a.phase, a.amp, a.glide, a.turn);
    if (this.who[j] === a.i) return;
    this.who[j] = a.i; const S = a.sp.shape, i = a.i, copy = (to, from) => to.setXYZ(j, from.getX(i), from.getY(i), from.getZ(i));
    T.aShapeA.setXYZW(j, S.shellW, S.shellL, S.shellH ?? 1, S.head); T.aShapeB.setXYZW(j, S.headW ?? 1, S.snout, S.flipper, a.sp.id === 'leatherback' ? 1 : 0);
    copy(T.aFarA, C.aColA); copy(T.aFarB, C.aColB); copy(T.aFarC, C.aColC); copy(T.aFarD, C.aSkinA); copy(T.aFarE, C.aSkinB);
    this.dirty = true;
  }
  end() {
    const T = this.at, m = this.mesh; m.count = this.n; m.visible = this.n > 0; if (!this.n) return;
    m.instanceMatrix.needsUpdate = true; T.aBeat.needsUpdate = true;
    if (this.dirty) { this.dirty = false; for (const k in T) if (k !== 'aBeat') T[k].needsUpdate = true; }
  }
}
