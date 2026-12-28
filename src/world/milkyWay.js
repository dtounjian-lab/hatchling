// The Milky Way, where it really stands: a band of soft light along the plane of the galaxy, in the frame the stars are kept in (they turn it
// with them). Painted once by the processor into a small picture, so by night it costs one look into a texture, and by day nothing.
import * as THREE from 'three';
import { clamp, mulberry32, smoothstep, TAU } from '../core/util.js';

const RAD = Math.PI / 180, dir = (ra, dec) => new THREE.Vector3(Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD));
const POLE = dir(192.86, 27.13), HEART = dir(266.4, -28.94), SIDE = new THREE.Vector3().crossVectors(POLE, HEART).normalize(), WIDE = 24 * RAD;

function paint(W = 1024, H = 128) {
  const rnd = mulberry32(77), P = 64, V = Float32Array.from({ length: P * P }, rnd), px = new Uint8Array(W * H * 4);
  const noise = (x, y, n) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), at = (p, q) => V[(((q % P) + P) % P) * P + (((p % n) + n) % n)]; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
  const cloud = (l, b, f, up = 0) => { let s = 0, a = 0.5; for (let o = 0, n = f; o < 5; o++, n *= 2) { s += a * noise(l * n + up, b * n * 0.067 + o * 7 + up, Math.min(P, n)); a *= 0.55; } return s / 1.06; }; // (as wide as it is long: the band is 48 degrees across, and 360 round)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const l = x / W, b = (y + 0.5) / H * 2 - 1, toward = Math.cos(l * TAU), w = 0.3 + 0.16 * Math.max(0, toward), bend = 0.3 * (cloud(l, 0, 8, 3) - 0.5);
    const glow = Math.exp(-(((b - bend) / w) ** 2)) * (0.62 + 0.3 * smoothstep(-0.6, 1, toward)), patch = 0.3 + 0.85 * smoothstep(0.24, 0.85, cloud(l, b, 32));
    // the dark lanes of dust down the middle of it
    const dust = smoothstep(0.46, 0.66, cloud(l, b * 1.7, 16, 11)) * Math.exp(-(((b - bend * 1.4) / (w * 0.62)) ** 2)) * (0.35 + 0.5 * smoothstep(-0.7, 0.8, toward));
    const e = clamp(glow * patch * (1 - 0.85 * dust), 0, 1) * smoothstep(1, 0.78, Math.abs(b)), warm = smoothstep(-0.2, 1, toward) * Math.exp(-((b / 0.4) ** 2)), i = (y * W + x) * 4;
    px[i] = 255 * e * (0.8 + 0.18 * warm); px[i + 1] = 255 * e * (0.88 + 0.02 * warm); px[i + 2] = 255 * e * (1 - 0.14 * warm); px[i + 3] = 255;
  }
  const t = new THREE.DataTexture(px, W, H, THREE.RGBAFormat); t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// uniforms: uK and uMoon are the stars' own, uWayK is set by skyfx.js (TUNE.milky)
export function milkyWay(uK, uMoon) {
  const NL = 72, NB = 6, pos = [], uv = [], idx = [], v = new THREE.Vector3();
  for (let j = 0; j <= NB; j++) for (let i = 0; i <= NL; i++) { const l = (i / NL) * TAU, b = (j / NB * 2 - 1) * WIDE; v.copy(HEART).multiplyScalar(Math.cos(l)).addScaledVector(SIDE, Math.sin(l)).multiplyScalar(Math.cos(b)).addScaledVector(POLE, Math.sin(b)); pos.push(v.x, v.y, v.z); uv.push(i / NL, j / NB); }
  for (let j = 0; j < NB; j++) for (let i = 0; i < NL; i++) { const q = j * (NL + 1) + i; idx.push(q, q + 1, q + NL + 1, q + 1, q + NL + 2, q + NL + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    uniforms: { uK, uMoon, uWay: { value: paint() }, uWayK: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform vec3 uMoon; varying vec2 vUv; varying float vA;
      void main(){
        vec3 d = normalize(mat3(modelMatrix) * position); vUv = uv; vA = smoothstep(0.02, 0.42, d.y) * (1.0 - 0.8 * smoothstep(0.55, 0.97, dot(d, uMoon)));
        gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + d * 1000.0, 1.0); gl_Position.z = gl_Position.w * 0.99999;
      }`,
    // (a breath of noise, or so faint a slope stands in steps)
    fragmentShader: 'uniform sampler2D uWay; uniform float uK, uWayK; varying vec2 vUv; varying float vA; void main(){ vec3 c = texture2D(uWay, vUv).rgb; c *= (0.3 + 0.7 * c) * (0.94 + 0.12 * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453)); gl_FragColor = vec4(c * vA * uK * uWayK, 1.0); }',
  }));
}
