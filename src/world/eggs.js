import * as THREE from 'three';
import { std } from '../core/shared.js';
import { rand, TAU } from '../core/util.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _eT = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// ------------------------------------------------------------------ eggs
export class Eggs {
  constructor(scene, max = 140) {
    const geo = new THREE.SphereGeometry(1, 20, 14);
    geo.scale(1, 1.08, 1);
    this.crack = new Float32Array(max);
    geo.setAttribute('aCrack', new THREE.InstancedBufferAttribute(this.crack, 1));
    const mat = std({ color: 0xb9ad94, roughness: 0.9 }, {
      key: 'egg', caustics: 0, rim: 0.2,
      vertexHead: 'attribute float aCrack; varying float vCrack;',
      vertexTransform: 'vCrack = aCrack;',
      fragHead: 'varying float vCrack;',
      fragDiffuse: /* glsl */ `
        // slit from within: five jagged rays from the top down, the way hers goes. Past 1 it stands open, dark inside with pale torn lips
        float down = acos(clamp(vObj.y / 1.08, -1.0, 1.0)), far = 1.3 * min(vCrack, 1.0), turn = atan(vObj.x, vObj.z) + 3.1416, nr = floor(turn / 1.25664);
        float stray = (vnoise(vec2(down * 6.0, nr * 5.3 + 1.0)) - 0.5) * 0.42 * smoothstep(0.0, 0.25, down) + (vnoise(vec2(down * 24.0, nr * 3.7)) - 0.5) * 0.07;
        float ray = abs((turn - (nr + 0.5) * 1.25664) * sin(down) - stray) + (vnoise(vObj.xz * 40.0 + vObj.y * 31.0) - 0.5) * 0.012;
        float wide = max(1.0 - down / max(far, 0.001), 0.0) * (0.03 + 0.035 * min(vCrack, 1.0) + 0.2 * max(vCrack - 1.0, 0.0)), open = step(0.01, vCrack) * smoothstep(0.0, 0.02, wide);
        float crack = (1.0 - smoothstep(wide * 0.6, wide, ray)) * open, lip = (1.0 - smoothstep(wide, wide + 0.05, ray)) * open;
        vec3 base = diffuseColor.rgb * (0.88 + 0.12 * vnoise(vObj.xy * 20.0));
        base = mix(base, vec3(0.55, 0.48, 0.38), smoothstep(-0.1, -0.8, vObj.y) * 0.8);
        base = mix(base, vec3(0.6, 0.53, 0.42), step(0.7, vnoise(vObj.xz * 26.0 + vObj.y * 9.0)) * 0.6);
        diffuseColor.rgb = mix(mix(base, vec3(0.72, 0.65, 0.53), lip * 0.7), vec3(0.03, 0.02, 0.014), crack);
      `,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.max = max;
    this.list = [];
    for (let i = 0; i < max; i++) { this.mesh.setMatrixAt(i, ZERO); this.list.push({ i, on: false, pos: new THREE.Vector3(), r: 0.16, wob: 0, crack: 0, rot: new THREE.Euler() }); }
    this.mesh.count = 0; this.mesh.visible = false;
    scene.add(this.mesh);
  }
  clear() { for (const e of this.list) e.on = false; this.sync(); }
  add(pos, r = 0.16) {
    const e = this.list.find((x) => !x.on);
    if (!e) return null;
    e.on = true; e.pos.copy(pos); e.r = r; e.wob = 0; e.crack = 0; e.sq = 0;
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
