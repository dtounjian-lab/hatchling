// The sign over the stretch that can be seen from far off: a pillar of small silver fish, turning. A loose cloud when the small fish
// have moved in, the whole pillar when everybody is home. It opens for a turtle who swims through. One draw call, all of it in the shader
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { damp, mulberry32 } from '../core/util.js';

export class Shoal {
  constructor(scene, at, n, seed = 5) {
    // a fish of sixteen triangles: from forty units off it is a glint and a direction
    const R = [[0.5, 0, 0], [0.3, 0.075, 0.05], [0, 0.135, 0.07], [-0.3, 0.05, 0.022]], pos = [], idx = [];
    for (const [z, h, w] of R) pos.push(0, h, z, w, 0, z, 0, -h * 1.05, z, -w, 0, z);
    for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < 4; j++) { const a = i * 4 + j, b = i * 4 + ((j + 1) % 4), c = a + 4, d = b + 4; if (i) idx.push(a, c, b); idx.push(b, c, d); }
    const t = pos.length / 3; pos.push(0, 0, -0.27, 0, 0.17, -0.52, 0, -0.17, -0.52); idx.push(t, t + 1, t + 2);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const r = mulberry32(seed), P = new Float32Array(n * 4); for (let i = 0; i < n; i++) P.set([r() * 6.2832, Math.sqrt(r()), r(), (i + 0.5) / n], i * 4);
    geo.setAttribute('aP', new THREE.InstancedBufferAttribute(P, 4));
    this.u = { uT: { value: 0 }, uN: { value: 0 }, uAt: { value: at.clone() }, uShe: { value: new THREE.Vector3(0, -99, 0) }, uUp: { value: 0 } };
    const mat = std({ color: 0xffffff, roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide }, {
      key: 'sweepshoal', caustics: 0.4, uniforms: this.u, vertexHead: 'attribute vec4 aP; uniform float uT, uN, uUp; uniform vec3 uAt, uShe; varying float vBack, vGlint;',
      vertexTransform: `{
        float k = clamp((uN - aP.w) * 7.0, 0.0, 1.0), h = aP.z, full = smoothstep(0.35, 0.9, uN), a = aP.x + uT * 0.46 + 0.22 * sin(uT * 0.31 + aP.w * 40.0);
        float tall = mix(3.0, 6.0, full) * (1.0 - 0.5 * uUp), rad = mix(6.0, 5.0, full) * (0.45 + 0.55 * aP.y) * (0.8 + 0.3 * sin(h * 5.0 + uT * 0.35)), s = (1.0 + 0.45 * fract(aP.w * 91.0)) * k;
        vec3 c = uAt + vec3(sin(a) * rad + 1.3 * sin(uT * 0.17 + h * 2.4), h * tall + 0.35 * sin(uT * 0.8 + aP.w * 60.0), cos(a) * rad + 1.1 * cos(uT * 0.14 + h * 2.0)); c.y += 3.0 * uUp;
        vec3 o = c - uShe; float l = length(o); c += o / max(l, 0.1) * 2.6 * smoothstep(5.0, 0.8, l);
        s *= smoothstep(3.5, 8.0, distance(c, cameraPosition)); // (they are made to be seen from afar: right before the lens there are none)
        vec3 p = transformed; p.x += sin(uT * 11.0 + aP.w * 80.0 - p.z * 6.0) * 0.07 * smoothstep(0.3, -0.5, p.z);
        vBack = p.y; vGlint = pow(0.5 + 0.5 * sin(a * 2.0 + aP.w * 25.0 + uT * 1.7), 9.0);
        transformed = c + s * (vec3(cos(a), 0.0, -sin(a)) * p.z + vec3(sin(a), 0.0, cos(a)) * p.x + vec3(0.0, p.y, 0.0));
      }`,
      fragHead: 'varying float vBack, vGlint;', fragDiffuse: 'diffuseColor.rgb = mix(vec3(0.5, 0.62, 0.64), vec3(0.03, 0.08, 0.11), smoothstep(-0.09, 0.01, vBack));',
      fragEmissive: 'totalEmissiveRadiance += vec3(0.95, 1.02, 0.95) * vGlint * smoothstep(0.1, 0.0, vBack);',
    });
    const mesh = (this.mesh = new THREE.InstancedMesh(geo, mat, n)); const m = new THREE.Matrix4(); for (let i = 0; i < n; i++) mesh.setMatrixAt(i, m);
    mesh.name = 'sweep:shoal'; mesh.frustumCulled = false; mesh.visible = false; mesh.userData.shadowDone = true; scene.add(mesh);
  }
  // share: how many of them are here, 0 to 1. she: whoever may swim through. up: out of the way, close under the surface (while a round is on)
  update(dt, t, share, she, slowly, up) { this.u.uUp.value = damp(this.u.uUp.value, up ? 1 : 0, 3, dt); this.u.uN.value = slowly ? damp(this.u.uN.value, share, 2.8, dt) : share; this.u.uT.value = t; this.u.uShe.value.copy(she); this.mesh.visible = this.u.uN.value > 0.01; }
}
