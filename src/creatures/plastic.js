// The plastic she must not eat, made to be told from a jellyfish in time to steer away: a printed shopping bag with its two
// handles, and with it the bottle, the crisp packet and the cup of the big sweep (play/sweep-rubbish.js). Nothing of it beats
// like a bell. The white bag is pale enough to pass for a jelly from far away; within a few turtle lengths its red print shows.
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { mulberry32, lerp, smoothstep } from '../core/util.js';

const SIDES = 30, UP = 22;

// A thin shopping bag, one unit high, its mouth up: a shut seam below, a belly that the water has filled, creases, and the
// rim drawn up into two handles. u runs once round (the print is there twice, front and back), v from the seam to the mouth.
// which: the half of the picture it is printed with
export function bagGeometry(which = 0, seed = 3) {
  const R = mulberry32(seed), wave = Array.from({ length: 9 }, () => [2 + Math.floor(R() * 6), R() * 6.28, 3 + R() * 9, R() * 6.28, 0.35 + R() * 0.65]);
  // (creases are sharp on one side: the fold of a sine)
  const crease = (a, v) => { let s = 0; for (const [n, p, k, q, w] of wave) s += w * (Math.abs(Math.sin(a * n * 0.5 + p + Math.sin(v * k + q) * 1.3)) - 0.6); return s * 0.02; };
  const pos = [], uv = [], soft = [], idx = [];
  const put = (x, y, z, u, v, s) => { pos.push(x, y - 0.5, z); uv.push(which * 0.5 + u * 0.5, v); soft.push(s); return pos.length / 3 - 1; };
  const at = (a, v) => {
    const c = Math.cos(a), s = Math.sin(a), belly = Math.sin(Math.min(1, v * 1.25) * 1.75), w = lerp(0.3, 0.36, belly) - 0.05 * smoothstep(0.7, 1, v), d = 0.015 + 0.23 * belly - 0.07 * smoothstep(0.65, 1, v), k = 1 + crease(a, v) * 2.2 * (0.4 + v);
    const sq = (q) => Math.sign(q) * Math.pow(Math.abs(q), 0.72); // (fuller than an ellipse: it was cut flat)
    return [sq(c) * w * k, v * 0.68 + 0.02 * Math.sin(a * 3 + 1) * v, sq(s) * d * k + 0.05 * Math.sin(v * 3 + 0.6)];
  };
  for (let j = 0; j <= UP; j++) for (let i = 0; i <= SIDES; i++) { const a = (i / SIDES) * 6.28319, v = j / UP, p = at(a, v); put(p[0], p[1], p[2], 1 - i / SIDES, v * 0.72, v * v * 0.6); }
  for (let j = 0; j < UP; j++) for (let i = 0; i < SIDES; i++) { const a = j * (SIDES + 1) + i, b = a + SIDES + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  // the handles: at either side a loop of the same film from the front of the mouth over to the back, wide where it is cut out of the bag
  for (const side of [0, Math.PI]) {
    const N = 14, W = 3, first = pos.length / 3;
    for (let k = 0; k <= N; k++) {
      const t = k / N, a0 = side - 0.95 + 1.9 * t, m = at(a0, 1), lift = Math.pow(Math.sin(t * Math.PI), 0.6) * 0.32, thin = 0.05 + 0.07 * Math.pow(Math.abs(t - 0.5) * 2, 2.5);
      for (let q = 0; q <= W; q++) { const o = (q / W - 0.5) * 2 * thin, x = m[0] * (1 - 0.1 * Math.sin(t * Math.PI)) - Math.cos(side) * (o * 0.9 + 0.02), y = m[1] + lift - (1 - Math.abs(o) / thin) * 0.012 - 0.01, z = m[2] * (1 - 0.35 * Math.sin(t * Math.PI)); put(x, y, z, 0.02 + 0.04 * (q / W), 0.76 + 0.2 * t, 0.5 + lift * 1.6); }
    }
    for (let k = 0; k < N; k++) for (let q = 0; q < W; q++) { const a = first + k * (W + 1) + q, b = a + W + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aSoft', new THREE.Float32BufferAttribute(soft, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// what is printed on them: the one with the thanks on it, red on white, and a striped one from a market
function print() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d');
  // two bags side by side, each with its print twice (front and back)
  x.fillStyle = '#f4f3ee'; x.fillRect(0, 0, 512, 512); x.fillStyle = '#f7c62f'; x.fillRect(512, 0, 512, 512);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const cx of [128, 384]) {
    x.fillStyle = '#d81f26';
    x.font = '900 33px Arial, sans-serif'; for (let k = 0; k < 4; k++) x.fillText('THANK YOU', cx, 214 + k * 44, 190);
    x.font = '700 19px Arial, sans-serif'; x.fillText('HAVE A NICE DAY', cx, 392, 180);
    x.fillRect(cx - 104, 420, 208, 12); x.fillRect(cx - 104, 440, 208, 5); x.fillRect(cx - 104, 178, 208, 6);
    // the market's: broad bands, and a sun in the middle
    const m = cx + 512; x.fillStyle = '#0f8f8a'; for (const [y, h] of [[150, 34], [204, 16], [396, 16], [432, 60]]) x.fillRect(m - 128, y, 256, h);
    x.fillStyle = '#e8472b'; x.beginPath(); x.arc(m, 308, 46, 0, 7); x.fill(); x.save(); x.translate(m, 308); for (let k = 0; k < 14; k++) { x.rotate(0.4488); x.fillRect(-5, 54, 10, 20); } x.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

let mat = null;
export function bagMaterial() {
  if (mat) return mat;
  mat = std({ map: print(), color: 0xffffff, roughness: 0.34, metalness: 0, side: THREE.DoubleSide }, {
    key: 'shopbag', caustics: 0.5, rim: 0.12,
    vertexHead: 'attribute float aSoft;',
    // it hangs in the water and its loose parts stir, slowly and never in time: nothing about it beats
    vertexTransform: /* glsl */ `{ vec3 ip = instanceMatrix[3].xyz; float a = uTime * 0.61 + ip.x * 0.7, b = uTime * 0.43 + ip.z * 0.9;
      transformed.x += (sin(a + position.y * 4.0) + 0.5 * sin(a * 1.7 + position.z * 9.0)) * aSoft * 0.05; transformed.z += (cos(b + position.y * 5.0) + 0.5 * sin(b * 2.1 + position.x * 8.0)) * aSoft * 0.06;
      transformed.xz *= 1.0 + 0.05 * aSoft * sin(b * 0.7 + position.y * 7.0); }`,
    // (the film lets the light through and keeps its colours: what is printed on it has to be read against blue water)
    fragDiffuse: 'diffuseColor.rgb *= mix(0.9, 0.74, smoothstep(0.0, -3.0, vWPos.y));',
    fragEmissive: '{ float tr = 1.0 - abs(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += diffuseColor.rgb * (0.17 + 0.2 * tr * tr) * (0.12 + 0.88 * uDay); }',
  });
  return mat;
}
