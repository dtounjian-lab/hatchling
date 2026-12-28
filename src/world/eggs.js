import * as THREE from 'three';
import { std } from '../core/shared.js';
import { rand, TAU } from '../core/util.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _eT = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// The mouth of an open nest: x, y (its rim), z, and how wide it is (0: there is none). What lies below the rim is seen only by looking through the
// mouth, and it is given the depth of the mouth, a little nearer to the lens than the sand (and among itself in the right order): so nothing has to
// be cut out of the beach, and whoever stands before the hole hides it (world/nestKit.js)
export const NEST = { value: new THREE.Vector4(0, 0, 0, 0) };
export const GLSL_NEST = /* glsl */ `
  uniform vec4 uNest; uniform mat4 projectionMatrix;
  // (cut: what lies outside of the mouth is not there at all. Not for something of a creature that only reaches in: her hind flippers while she digs)
  // (gMouth: 0 right under the edge of the mouth, 1 a hand inside of it, as the lens sees it)
  float gMouth = 1.0;
  void nestAt(vec3 p, bool cut){
    gl_FragDepth = gl_FragCoord.z;
    if (uNest.w <= 0.0 || cameraPosition.y <= uNest.y || p.y >= cameraPosition.y || distance(p.xz, uNest.xz) > 1.2) return;
    vec3 d = p - cameraPosition; float s = (cameraPosition.y - uNest.y) / max(cameraPosition.y - p.y, 1e-4), L = length(d), over = L * (s - 1.0);
    vec3 q = cameraPosition + d * s;
    // (nobody cuts a hole in sand with a compass)
    float edge = uNest.w - 0.05 * vnoise(q.xz * 4.6 + 3.0) - 0.022 * vnoise(mat2(0.8, 0.6, -0.6, 0.8) * q.xz * 12.7) - 0.012 * vnoise(q.xz * 31.0 + 7.0) - 0.008 * vnoise(q.zx * 83.0) - distance(q.xz, uNest.xz);
    gMouth = smoothstep(0.0, 0.08, edge); if (edge < 0.0) { if (!cut || p.y > uNest.y) return; discard; }
    // (what stands a finger's breadth out of the hole keeps its place before what lies in it: with its own depth it was behind it, and the
    // sand that closes the nest had the dark of the hole and the eggs all over it, wherever it rose past the rim)
    // (and no nearer than that: whatever stands far before the sand darkens the rim round it, core/ao.js)
    q -= d / L * (over > 0.0 ? max(over, 0.026 + 0.01 * over) : 0.026 + 0.016 * max(-1.0, over * 0.5));
    vec4 c = projectionMatrix * viewMatrix * vec4(q, 1.0); gl_FragDepth = c.z / c.w * 0.5 + 0.5;
  }
  void nestDepth(vec3 p){ nestAt(p, true); }`;

// ------------------------------------------------------------------ eggs
export class Eggs {
  constructor(scene, max = 170) {
    const geo = new THREE.SphereGeometry(1, 20, 14);
    geo.scale(1, 1.08, 1);
    this.crack = new Float32Array(max);
    geo.setAttribute('aCrack', new THREE.InstancedBufferAttribute(this.crack, 1));
    const mat = std({ color: 0xb9ad94, roughness: 0.9 }, {
      key: 'egg', caustics: 0, rim: 0.2,
      vertexHead: 'attribute float aCrack; varying float vCrack;',
      vertexTransform: 'vCrack = aCrack;',
      fragHead: 'varying float vCrack;' + GLSL_NEST, uniforms: { uNest: NEST },
      fragDiffuse: /* glsl */ `
        // slit from within: five torn lines from the top down, the way hers goes, each in its own fifth of the egg, together at the top and
        // run out to nothing at their ends. Past 1 it stands open, brown dark inside with pale lips
        float down = acos(clamp(vObj.y / 1.08, -1.0, 1.0)), far = 1.3 * min(vCrack, 1.0), turn = atan(vObj.x, vObj.z) + 3.1416, nr = floor(turn / 1.25664), arc = sin(down);
        float stray = ((vnoise(vec2(down * 4.0, nr * 5.3 + 1.0)) - 0.5) * 0.36 + (vnoise(vec2(down * 13.0, nr * 3.7 + 2.0)) - 0.5) * 0.09) * smoothstep(0.02, 0.4, down); stray = clamp(stray, -0.36 * arc, 0.36 * arc);
        float ray = abs((turn - (nr + 0.5) * 1.25664) * arc - stray) + (vnoise(vObj.xz * 52.0 + vObj.y * 37.0) - 0.5) * 0.008;
        float left = max(1.0 - down / max(far, 0.001), 0.0), wide = pow(left, 0.7) * (0.012 + 0.022 * min(vCrack, 1.0) + 0.17 * max(vCrack - 1.0, 0.0)), open = step(0.01, vCrack) * smoothstep(0.0, 0.12, left);
        float crack = (1.0 - smoothstep(wide * 0.55, wide, ray)) * open, lip = (1.0 - smoothstep(wide, wide + 0.035, ray)) * open;
        vec3 base = diffuseColor.rgb * (0.88 + 0.12 * vnoise(vObj.xy * 20.0));
        base = mix(base, vec3(0.55, 0.48, 0.38), smoothstep(-0.1, -0.8, vObj.y) * 0.8);
        base = mix(base, vec3(0.6, 0.53, 0.42), step(0.7, vnoise(vObj.xz * 26.0 + vObj.y * 9.0)) * 0.6);
        diffuseColor.rgb = mix(mix(base, vec3(0.74, 0.66, 0.53), lip * 0.6), vec3(0.105, 0.062, 0.036) * (1.0 - 0.6 * clamp(vCrack - 1.0, 0.0, 1.0)), crack);
        nestDepth(vWPos);
        if (uNest.w > 0.0) diffuseColor.rgb *= mix(1.0, 0.6, smoothstep(0.1, 1.0, uNest.y - vWPos.y)) * mix(1.0, 0.4 + 0.6 * gMouth, smoothstep(0.08, 0.3, uNest.y - vWPos.y)); // (and those under the edge lie in its shade: they looked cut off there)
      `,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.max = max;
    this.list = [];
    for (let i = 0; i < max; i++) { this.mesh.setMatrixAt(i, ZERO); this.list.push({ i, on: false, deep: false, pos: new THREE.Vector3(), r: 0.16, wob: 0, crack: 0, rot: new THREE.Euler() }); }
    this.mesh.count = 0; this.mesh.visible = false;
    scene.add(this.mesh);
  }
  clear() { for (const e of this.list) e.on = false; this.sync(); }
  add(pos, r = 0.16) {
    const e = this.list.find((x) => !x.on);
    if (!e) return null;
    e.on = true; e.deep = false; e.pos.copy(pos); e.r = r; e.wob = 0; e.crack = 0; e.sq = 0;
    e.rot.set(rand(-0.3, 0.3), rand(0, TAU), rand(-0.3, 0.3));
    return e;
  }
  sync(time = 0) {
    for (const e of this.list) {
      if (!e.on) { this.mesh.setMatrixAt(e.i, ZERO); continue; }
      _q.setFromEuler(_e.set(e.rot.x + Math.sin(time * 30) * 0.12 * e.wob, e.rot.y, e.rot.z + Math.cos(time * 27) * 0.12 * e.wob));
      // a hatched egg deflates: leathery shells crumple rather than shatter
      const sq = e.sq || 0;
      _p.copy(e.pos); _p.y -= e.r * 0.62 * sq;
      _m.compose(_p, _q, _s.set(e.r * (1 + 0.3 * sq), e.r * (1 - 0.62 * sq), e.r * (1 + 0.24 * sq)));
      this.mesh.setMatrixAt(e.i, _m);
      this.crack[e.i] = e.crack + sq;
    }
    // (draw only as far as the last egg in use, and nothing at all when there are none)
    let hi = -1;
    for (const e of this.list) if (e.on) hi = e.i;
    this.mesh.count = hi + 1;
    this.mesh.visible = hi >= 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.geometry.attributes.aCrack.needsUpdate = true;
  }
}
