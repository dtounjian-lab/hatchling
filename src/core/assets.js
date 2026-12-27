// Asset loading: scanned textures (WebP) and models (meshopt GLB) from /assets.
// Everything is fetched once and cached; `Assets.progress` feeds the loading bar.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const BASE = (import.meta.env.BASE_URL || '/') + 'assets/';
const cache = new Map();
let total = 0, done = 0;
const listeners = [];

function track(p) {
  total++;
  const tick = () => { done++; for (const fn of listeners) fn(done / total); };
  p.then(tick, tick);
  return p;
}

async function bitmap(url) {
  const res = await fetch(BASE + url);
  if (!res.ok) throw new Error(`asset ${url}: ${res.status}`);
  const blob = await res.blob();
  return createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

// Raw RGBA pixels of an opaque image at the given size (canvas round trip, so not for images with alpha).
function pixels(bmp, size) {
  const c = new OffscreenCanvas(size, size);
  const ctx = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size).data;
}

const gltf = new GLTFLoader();
gltf.setMeshoptDecoder(MeshoptDecoder);

export const Assets = {
  onProgress(fn) { listeners.push(fn); },
  get progress() { return total ? done / total : 1; },

  // A plain 2D texture. opts: { srgb, repeat, aniso, flipY, mips }
  texture(url, opts = {}) {
    const key = 't:' + url;
    if (cache.has(key)) return cache.get(key);
    const p = track(bitmap(url).then((bmp) => {
      const t = new THREE.Texture(bmp);
      t.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = t.wrapT = opts.repeat === false ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      t.flipY = false; // ImageBitmaps upload as they are; UVs in our assets follow glTF (top-left origin)
      t.generateMipmaps = opts.mips !== false;
      t.minFilter = opts.mips === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
      t.anisotropy = opts.aniso ?? 8;
      t.needsUpdate = true;
      return t;
    }));
    cache.set(key, p);
    return p;
  },

  // PBR sets packed into two array textures (one layer per set):
  //   colH: rgb = base color (sRGB), a = height
  //   norAR: rg = normal xy, b = AO, a = roughness
  // names: ['sand_fine', ...] -> <name>_col.webp, <name>_nor.webp, <name>_arh.webp (R AO, G roughness, B height)
  pbrArray(names, size = 2048, aniso = 16) {
    const key = 'a:' + names.join(',') + size;
    if (cache.has(key)) return cache.get(key);
    const p = track((async () => {
      const n = names.length, px = size * size;
      const colH = new Uint8Array(px * 4 * n), norAR = new Uint8Array(px * 4 * n);
      await Promise.all(names.map(async (name, li) => {
        const [c, nr, a] = await Promise.all(['col', 'nor', 'arh'].map((m) => bitmap(`tex/${name}_${m}.webp`)));
        const pc = pixels(c, size), pn = pixels(nr, size), pa = pixels(a, size);
        const o = li * px * 4;
        for (let i = 0; i < px * 4; i += 4) {
          colH[o + i] = pc[i]; colH[o + i + 1] = pc[i + 1]; colH[o + i + 2] = pc[i + 2]; colH[o + i + 3] = pa[i + 2];
          norAR[o + i] = pn[i]; norAR[o + i + 1] = pn[i + 1]; norAR[o + i + 2] = pa[i]; norAR[o + i + 3] = pa[i + 1];
        }
        c.close(); nr.close(); a.close();
      }));
      const mk = (data, srgb) => {
        const t = new THREE.DataArrayTexture(data, size, size, n);
        t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
        t.anisotropy = aniso;
        t.needsUpdate = true;
        return t;
      };
      // CPU copy of the heights (layer-major, one byte per texel) for gameplay queries
      const heights = new Uint8Array(px * n);
      for (let i = 0; i < px * n; i++) heights[i] = colH[i * 4 + 3];
      return { colH: mk(colH, true), norAR: mk(norAR, false), heights, size, layers: n, names };
    })());
    cache.set(key, p);
    return p;
  },

  // A GLB scene. Returns the parsed glTF ({ scene, animations }).
  model(name) {
    const key = 'm:' + name;
    if (cache.has(key)) return cache.get(key);
    // (the reader is let go once it has read: with it hung the whole raw file of every model, 60 MB that nobody looks at again, and 50000 small things
    // the browser had to walk past each time it tidied its memory)
    const p = track(gltf.loadAsync(BASE + 'models/' + name + '.glb').then((g) => { g.parser = null; return g; }));
    cache.set(key, p);
    return p;
  },

  // Named meshes of a GLB, as { name: Mesh } (geometries stay in their own unit spaces).
  async meshes(name) {
    const g = await this.model(name);
    const out = {};
    g.scene.traverse((o) => { if (o.isMesh) out[o.name] = o; });
    return out;
  },

  async exists(url) {
    try { const r = await fetch(BASE + url, { method: 'HEAD' }); return r.ok && !/text\/html/.test(r.headers.get('content-type') || ''); } catch (e) { return false; }
  },
};
