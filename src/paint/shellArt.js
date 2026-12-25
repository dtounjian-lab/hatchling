// Her shell, her way: eleven patterns painted by hand (well, by a brush of code), a main color, a second color
// and a finish. A design is a short text, "waves.4.10.pearl", so it fits in a save, a message and an address.
// A pattern is painted once, in no color at all: red is where the second color goes, green where the pale accent
// goes, blue is how thick the paint lies. The shell's shader mixes the colors in (turtleModel.js), so changing
// a color costs nothing, and the same picture serves the title, the sea, the photographs and the other player's screen.
import * as THREE from 'three';
import { paintMask } from './brush.js';

export const COLORS = [
  ['Coral', '#ff5f4d'], ['Tangerine', '#ff9130'], ['Sunflower', '#ffcf33'], ['Seagrass', '#74c447'], ['Lagoon', '#16c4ae'], ['Sky', '#38a6f7'],
  ['Deep blue', '#2546dc'], ['Violet', '#7a45e6'], ['Orchid', '#d94bcb'], ['Rose', '#ff7ba6'], ['Pearl white', '#f8f0df'], ['Midnight', '#131d3b'],
].map(([name, hex]) => ({ name, hex }));
// (each comes with two colors that suit it: they are used until she picks her own)
export const PATTERNS = [
  { id: 'natural', name: 'Natural' },
  { id: 'waves', name: 'Waves', c: [6, 10] },
  { id: 'hibiscus', name: 'Hibiscus', c: [4, 0] },
  { id: 'sunburst', name: 'Sunburst', c: [0, 2] },
  { id: 'starry', name: 'Starry night', c: [6, 5] },
  { id: 'coral', name: 'Coral garden', c: [5, 9] },
  { id: 'mandala', name: 'Mandala', c: [7, 4] },
  { id: 'koi', name: 'Koi', c: [4, 1] },
  { id: 'peacock', name: 'Peacock', c: [4, 7] },
  { id: 'tiger', name: 'Tiger', c: [1, 11] },
  { id: 'quilt', name: 'Star quilt', c: [8, 2] },
  { id: 'splash', name: 'Paint splash', c: [10, 8] },
];
export const FINISHES = [
  { id: 'natural', name: 'Natural', line: 'Horn, as nature made it' },
  { id: 'pearl', name: 'Pearl', line: 'Its color turns with the light' },
  { id: 'glow', name: 'Soft glow', line: 'A quiet light in the dark' },
  { id: 'gold', name: 'Gold seams', line: 'Gold in every groove' },
];
const P_IDS = PATTERNS.map((p) => p.id), F_IDS = FINISHES.map((f) => f.id);
export const patternOf = (id) => PATTERNS[Math.max(0, P_IDS.indexOf(id))];
export const NATURAL = { p: 'natural', a: 4, b: 10, f: 'natural' };

export const code = (d) => `${d.p}.${d.a}.${d.b}.${d.f}`;
export function decode(s) {
  const [p, a, b, f] = String(s || '').slice(0, 40).split('.'), n = COLORS.length;
  if (!P_IDS.includes(p) || !F_IDS.includes(f) || !(+a >= 0 && +a < n) || !(+b >= 0 && +b < n)) return null;
  return { p, a: +a | 0, b: +b | 0, f };
}
const KEY = 'hatchling.shell';
export function loadDesign() { try { return decode(localStorage.getItem(KEY)) || { ...NATURAL }; } catch (e) { return { ...NATURAL }; } }
export function saveDesign(d) { try { localStorage.setItem(KEY, code(d)); } catch (e) { /* storage unavailable */ } }

const pick = (list, r) => list[Math.floor(r() * list.length) % list.length];
const near = (i, r) => (i + pick([-2, -1, 1, 2], r) + 10) % 10; // (a neighbor on the rainbow: white and midnight stay out of it)
// two colors that can be told apart
const lum = (i) => { const c = new THREE.Color(COLORS[i].hex); return c.r * 0.3 + c.g * 0.59 + c.b * 0.11; };
export const clash = (a, b) => a === b || (a < 10 && b < 10 && Math.min(Math.abs(a - b), 10 - Math.abs(a - b)) < 2 && Math.abs(lum(a) - lum(b)) < 0.25);
export function surprise(not, r = Math.random) {
  for (let i = 0; i < 40; i++) {
    const d = { p: pick(P_IDS.slice(1), r), a: Math.floor(r() * COLORS.length), b: Math.floor(r() * COLORS.length), f: r() < 0.34 ? 'natural' : pick(F_IDS.slice(1), r) };
    if (!clash(d.a, d.b) && (!not || (d.p !== not.p && d.a !== not.a))) return d;
  }
  return { p: 'waves', a: 6, b: 10, f: 'pearl' };
}
// What a daughter has of her mother: the pattern and one color, or both colors in a pattern of her own
export function inherit(m, r = Math.random) {
  if (!m || m.p === 'natural') return { d: { ...NATURAL }, note: '' };
  const d = { ...m }, name = patternOf(m.p).name.toLowerCase();
  if (r() < 0.55) {
    const k = r() < 0.5 ? 'a' : 'b';
    for (let i = 0; i < 20; i++) { d[k] = m[k] > 9 ? Math.floor(r() * 10) : near(m[k], r); if (!clash(d.a, d.b)) break; }
    if (clash(d.a, d.b)) d[k] = m[k];
    return { d, note: `her mother's ${name} in a color of her own` };
  }
  d.p = pick(P_IDS.slice(1).filter((p) => p !== m.p), r);
  return { d, note: "her mother's colors in a pattern of her own" };
}

// the four paints a design is mixed from: main, second, the pale accent, and what the main color drifts to at the rim
const _h1 = {}, _h2 = {};
export function paints(d) {
  const A = new THREE.Color(COLORS[d.a].hex), B = new THREE.Color(COLORS[d.b].hex), C = new THREE.Color(), D = new THREE.Color();
  A.getHSL(_h1); B.getHSL(_h2);
  let dh = _h2.h - _h1.h; dh -= Math.round(dh);
  const na = d.a > 9, nb = d.b > 9;
  const h = na && nb ? 0.11 : na ? _h2.h : nb ? _h1.h + 0.06 : _h1.h + dh * 0.5;
  C.setHSL((h + 1) % 1, 0.95, lum(d.b) > 0.75 || lum(d.a) > 0.75 ? 0.62 : 0.84);
  D.setHSL((_h1.h + (na ? 0 : 0.07 * (dh < 0 ? -1 : 1)) + 1) % 1, _h1.s, _h1.l * (d.a === 11 ? 1.9 : 0.86));
  return { A, B, C, D };
}

const masks = new Map(), arts = new Map();
const maskOf = (id, size) => { const k = id + size; if (!masks.has(k)) masks.set(k, paintMask(id, size)); return masks.get(k); };
// the picture as a texture (made once, kept for good: the two of them wear at most two)
function hang(id, picture) {
  const t = new THREE.Texture(picture);
  t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.generateMipmaps = true; t.needsUpdate = true;
  arts.set(id, t); return t;
}
export const artTexture = (id) => arts.get(id) || hang(id, paintMask(id, 1024));
// the same, painted in a worker: resolves when it can be worn without a hitch
let painter = null; const asked = new Map();
export function prepareArt(id) {
  if (id === 'natural' || arts.has(id)) return Promise.resolve();
  if (asked.has(id)) return asked.get(id);
  const p = new Promise((done) => {
    const plain = () => { if (!arts.has(id)) artTexture(id); done(); };
    try {
      if (typeof OffscreenCanvas === 'undefined') { plain(); return; }
      painter = painter || new Worker(new URL('./painter.worker.js', import.meta.url), { type: 'module' });
      painter.addEventListener('message', (e) => { if (e.data.id === id) { if (!arts.has(id)) hang(id, e.data.b); done(); } });
      painter.addEventListener('error', plain, { once: true });
      painter.postMessage({ id, size: 1024 });
    } catch (e) { plain(); }
  });
  asked.set(id, p); return p;
}
let none = null;
export const noArt = () => { if (!none) { none = new THREE.DataTexture(new Uint8Array([0, 0, 128, 255]), 1, 1); none.needsUpdate = true; } return none; };

// a small picture of a design, for the tiles (a canvas, painted into)
export function drawPreview(canvas, d, size = 132) {
  canvas.width = canvas.height = size;
  const x = canvas.getContext('2d');
  if (d.p === 'natural') return canvas;
  const m = maskOf(d.p, 264), w = document.createElement('canvas'); w.width = w.height = size;
  const wx = w.getContext('2d'); wx.imageSmoothingQuality = 'high'; wx.drawImage(m, 264 * 0.03, 264 * 0.03, 264 * 0.94, 264 * 0.94, 0, 0, size, size);
  const im = wx.getImageData(0, 0, size, size), q = im.data, P = paints(d), S = (c) => { const o = c.clone().convertLinearToSRGB(); return [o.r * 255, o.g * 255, o.b * 255]; }, A = S(P.A), Bc = S(P.B), C = S(P.C), D = S(P.D);
  for (let i = 0; i < q.length; i += 4) {
    const px = ((i / 4) % size) / size - 0.5, py = Math.floor(i / 4 / size) / size - 0.5, rr = Math.min(1, Math.hypot(px, py) * 2), r = q[i] / 255, g = q[i + 1] / 255, t = 0.74 + 0.52 * (q[i + 2] / 255);
    for (let k = 0; k < 3; k++) { let v = A[k] + (D[k] - A[k]) * rr * rr; v += (Bc[k] - v) * r; v += (C[k] - v) * g; q[i + k] = v * t; }
    q[i + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  return canvas;
}
