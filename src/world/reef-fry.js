// The small ones. A coral head without its cloud of little fish looks dead, but a hundred of them steered one by one are
// dear. So a cloud is one piece of geometry, sixteen fish of seventeen triangles, and it swims in the vertex shader: every fish
// keeps its own station over the head and strays round it in its own time. When a turtle comes close they pour down
// between the branches, the near ones first, and drift up again behind her. One draw for all the clouds of the reef.
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { mulberry32 } from '../core/util.js';
import { REEF_U } from './reefkit.js';

const FISH = 16, LEN = 0.26;
// nose forward along +x: a leaf of a body and a forked tail
const P = [[0.5, -0.01, 0], [0.3, 0.13, 0], [0.02, 0.2, 0], [-0.32, 0.045, 0], [-0.32, -0.03, 0], [0.0, -0.17, 0], [0.3, -0.12, 0], [0.14, 0.01, 0.09], [0.14, 0.01, -0.09], [-0.6, 0.16, 0], [-0.47, 0.01, 0], [-0.6, -0.14, 0]];
const T = [0, 1, 7, 1, 2, 7, 2, 3, 7, 3, 4, 7, 4, 5, 7, 5, 6, 7, 6, 0, 7, 1, 0, 8, 2, 1, 8, 3, 2, 8, 4, 3, 8, 5, 4, 8, 6, 5, 8, 0, 6, 8, 3, 9, 10, 3, 10, 4, 4, 10, 11];

export function fryGeometry(seed = 5) {
  const r = mulberry32(seed), pos = [], nor = [], st = [], wa = [], ix = [];
  for (let i = 0; i < FISH; i++) {
    // stations: a dome over the head, thickest low down
    const a = i * 2.4 + r(), d = 0.35 + 0.95 * Math.sqrt(r()), y = 0.45 + 1.25 * Math.pow(r(), 1.3), s = LEN * (0.72 + 0.5 * r()), base = pos.length / 3;
    for (const p of P) {
      pos.push(p[0] * s, p[1] * s, p[2] * s);
      const l = Math.hypot(p[1], p[2] * 3, 0.12); nor.push(0, 0.55 + p[1] / l * 0.45, p[2] * 3 / l);
      st.push(Math.cos(a) * d, y, Math.sin(a) * d, 0); wa.push(i * 0.391 + 0.1, 0.5 + 0.7 * ((i * 0.618) % 1), p[0], p[1]);
    }
    for (const k of T) ix.push(base + k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aSt', new THREE.Float32BufferAttribute(st, 4));
  g.setAttribute('aWa', new THREE.Float32BufferAttribute(wa, 4));
  g.setIndex(ix);
  g.computeBoundingBox();
  return g;
}

// aInst: rgb = the color of the body, r + 2 * kind (0 one color with a dark back, 1 yellow back and black bars, 2 blue head
// and yellow body), w = how far away it is still drawn
export function fryMaterial() {
  return std({ color: 0xffffff, roughness: 0.42, metalness: 0, side: THREE.DoubleSide }, {
    key: 'reef_fry', caustics: 0.5,
    uniforms: { uTurtle: REEF_U.uTurtle, uTrue: REEF_U.uTrue },
    vertexHead: /* glsl */ `
      attribute vec4 aInst; attribute vec4 aSt; attribute vec4 aWa; uniform vec4 uTurtle[2];
      varying vec3 vFry; varying vec2 vOn;`,
    vertexTransform: /* glsl */ `
      {
        vec3 iP = instanceMatrix[3].xyz; float sc = length(instanceMatrix[1].xyz), h = fract(iP.x * 0.37 + iP.z * 0.71), t = uTime * aWa.y + h * 40.0, ph = aWa.x * 6.2832;
        vec3 st = aSt.xyz;
        // the whole cloud leans a little up the current and breathes
        st.x += 0.22 * sin(uTime * 0.31 + h * 9.0); st *= 1.0 + 0.1 * sin(uTime * 0.23 + h * 6.0);
        vec3 wS = (instanceMatrix * vec4(st, 1.0)).xyz;
        float duck = 0.0;
        for (int i = 0; i < 2; i++) if (uTurtle[i].w > 0.0) duck = max(duck, 1.0 - smoothstep(1.1 + uTurtle[i].w * 0.55, 2.6 + uTurtle[i].w * 0.95, distance(wS, uTurtle[i].xyz) + 0.7 * aWa.x / 6.3));
        st = mix(st, vec3(st.x * 0.32, 0.1 + 0.12 * aWa.y, st.z * 0.32), duck * duck * (3.0 - 2.0 * duck));
        float w = mix(1.0, 0.25, duck);
        vec3 go = vec3(cos(t + ph), 0.35 * cos(t * 1.7 + ph * 2.0), -sin(t * 0.83 + ph));
        st += w * 0.3 * vec3(sin(t + ph), 0.2 * sin(t * 1.7 + ph * 2.0), cos(t * 0.83 + ph));
        vec3 f = normalize(go + vec3(0.9, -1.4 * duck * (1.0 - duck), 0.15)), s = normalize(vec3(-f.z, 0.0, f.x)), u = cross(s, f);
        vec3 p = position;
        p.z += 0.05 * sin(uTime * (7.0 + 5.0 * duck) + ph * 3.0 + aWa.z * 5.0) * (0.35 - aWa.z);
        float keep = 1.0 - smoothstep(aInst.w * 0.75, aInst.w, distance(iP, cameraPosition));
        keep *= smoothstep(1.2, 3.2, distance(wS, cameraPosition)); // (none of them in the lens: this near they are only folded paper)
        transformed = (st + (f * p.x + u * p.y + s * p.z) / max(sc, 0.2)) * keep;
        vFry = aInst.rgb; vOn = aWa.zw;
      }`,
    fragHead: 'varying vec3 vFry; varying vec2 vOn; uniform float uTrue;',
    fragDiffuse: /* glsl */ `
      {
        float kind = floor(vFry.r / 2.0); vec3 c = vec3(vFry.r - 2.0 * kind, vFry.gb);
        float up = vOn.y;
        if (kind < 0.5) c = mix(c, c * 0.25, smoothstep(0.08, 0.2, up));
        else if (kind < 1.5) { c = mix(vec3(0.7, 0.78, 0.74), c, smoothstep(-0.02, 0.1, up)); float b = abs(fract((vOn.x + 0.32) * 5.4) - 0.5); c = mix(vec3(0.02), c, max(smoothstep(0.13, 0.2, b), step(vOn.x, -0.3))); }
        else c = mix(c, vec3(0.03, 0.12, 0.6), smoothstep(0.16, 0.22, vOn.x));
        diffuseColor.rgb = c;
      }`,
    fragEmissive: /* glsl */ `
      {
        float tD = distance(cameraPosition, vWPos);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.6, 0.3, 0.32) * exp(min(tD, 18.0) * uFogExt.rgb * 0.8) * uTrue * (1.0 - smoothstep(14.0, 40.0, tD));
      }`,
  });
}

// how they are painted: [r + 2 * kind, g, b]
export const FRY = {
  chromis: [0.05, 0.24, 1.0], creole: [0.34, 0.1, 0.62], sergeant: [2.95, 0.72, 0.05], wrasse: [4.98, 0.68, 0.04], bluehead: [1.0, 0.72, 0.05],
};
