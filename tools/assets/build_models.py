#!/usr/bin/env python3
"""Compress the baked scans (assets_src/models/_baked/<name>.glb) into public/assets/models/<name>.glb.

Run:  python3 tools/assets/build_models.py [name ...]      (no args = every model in tools/assets/models.json)

Per model:
  1. the three baked PNGs (base color, OpenGL normal, occlusion/roughness/metallic) are re-encoded as WebP
     with cwebp (color uses sharp_yuv, the normal map does not) and stored through EXT_texture_webp,
  2. the occlusion texture is wired to the same image as metallic-roughness (R = AO, G = roughness, B = metallic),
  3. geometry is quantized and compressed with meshopt (npx @gltf-transform/cli meshopt).
The game loads these with GLTFLoader + MeshoptDecoder.
"""
import os, sys, json, struct, subprocess, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BAKED = os.path.join(ROOT, 'assets_src', 'models', '_baked')
OUT = os.path.join(ROOT, 'public', 'assets', 'models')
CFG = os.path.join(ROOT, 'tools', 'assets', 'models.json')

# texture budgets per class: (color px, color q, normal px, normal q, orm px, orm q)
CLASSES = {
    'rock':      (1024, 72, 1024, 78, 512, 70),
    'driftwood': (1024, 72, 1024, 78, 512, 70),
    'shell':     (1024, 78, 1024, 78, 512, 70),
    'coral':     (768, 70, 1024, 75, 256, 70),
    'creature':  (1024, 76, 1024, 78, 512, 70),
}


def klass(name):
    for k in ('rock', 'driftwood', 'coral'):
        if name.startswith(k):
            return k
    if name.startswith('shell'):
        return 'shell'
    if name.startswith('sponge'):
        return 'coral'
    return 'creature'


def read_glb(path):
    data = open(path, 'rb').read()
    magic, version, length = struct.unpack_from('<4sII', data, 0)
    assert magic == b'glTF'
    off = 12
    js = None
    binchunk = b''
    while off < length:
        clen, ctype = struct.unpack_from('<II', data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(chunk.decode('utf8'))
        elif ctype == 0x004E4942:
            binchunk = chunk
        off += 8 + clen
    return js, binchunk


def write_glb(path, js, binchunk):
    j = json.dumps(js, separators=(',', ':')).encode('utf8')
    j += b' ' * ((4 - len(j) % 4) % 4)
    binchunk += b'\x00' * ((4 - len(binchunk) % 4) % 4)
    total = 12 + 8 + len(j) + 8 + len(binchunk)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<II', len(j), 0x4E4F534A))
        f.write(j)
        f.write(struct.pack('<II', len(binchunk), 0x004E4942))
        f.write(binchunk)


def webp_bytes(png, size, q, sharp):
    im = Image.open(png).convert('RGB')
    if im.size[0] != size:
        if 'nor' in os.path.basename(png):
            a = np.asarray(im).astype(np.float32) / 127.5 - 1.0
            f = im.size[0] // size
            a = a.reshape(size, f, size, f, 3).mean((1, 3))
            a /= np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-6)
            im = Image.fromarray(np.clip(a * 127.5 + 127.5 + 0.5, 0, 255).astype(np.uint8))
        else:
            im = im.resize((size, size), Image.LANCZOS)
    with tempfile.TemporaryDirectory() as td:
        src = os.path.join(td, 'i.png')
        dst = os.path.join(td, 'o.webp')
        im.save(src, compress_level=1)
        args = ['cwebp', '-quiet', '-q', str(q), '-m', '6']
        args += ['-sharp_yuv'] if sharp else ['-sns', '0']
        subprocess.run(args + [src, '-o', dst], check=True)
        return open(dst, 'rb').read()


def build(name, overrides=None):
    cs, cq, ns, nq, os_, oq = (overrides or {}).get('tex_budget') or CLASSES[klass(name)]
    js, binchunk = read_glb(os.path.join(BAKED, name + '.glb'))
    new_imgs = {}
    for i, img in enumerate(js.get('images', [])):
        nm = img.get('name', '')
        if nm.endswith('_col'):
            new_imgs[i] = webp_bytes(os.path.join(BAKED, name + '_col.png'), cs, cq, True)
        elif nm.endswith('_nor'):
            new_imgs[i] = webp_bytes(os.path.join(BAKED, name + '_nor.png'), ns, nq, False)
        elif nm.endswith('_orm'):
            new_imgs[i] = webp_bytes(os.path.join(BAKED, name + '_orm.png'), os_, oq, True)
        else:
            raise RuntimeError('unexpected image %r in %s' % (nm, name))
    img_views = {img['bufferView']: i for i, img in enumerate(js['images'])}
    out = bytearray()
    for vi, bv in enumerate(js['bufferViews']):
        start = bv.get('byteOffset', 0)
        blob = binchunk[start:start + bv['byteLength']]
        if vi in img_views:
            blob = new_imgs[img_views[vi]]
        while len(out) % 4:
            out.append(0)
        bv['byteOffset'] = len(out)
        bv['byteLength'] = len(blob)
        out += blob
    js['buffers'] = [{'byteLength': len(out)}]
    for img in js['images']:
        img['mimeType'] = 'image/webp'
    for tex in js.get('textures', []):
        src = tex.pop('source')
        tex.setdefault('extensions', {})['EXT_texture_webp'] = {'source': src}
    for key in ('extensionsUsed', 'extensionsRequired'):
        js.setdefault(key, [])
        if 'EXT_texture_webp' not in js[key]:
            js[key].append('EXT_texture_webp')
    for mat in js.get('materials', []):
        mr = mat.get('pbrMetallicRoughness', {}).get('metallicRoughnessTexture')
        if mr is not None and 'occlusionTexture' not in mat:
            mat['occlusionTexture'] = {'index': mr['index']}
        mat['name'] = name
        mat['doubleSided'] = False
    for mesh in js.get('meshes', []):
        mesh['name'] = name
    for node in js.get('nodes', []):
        node['name'] = name
    js['asset']['generator'] = 'Hatchling asset pipeline (Blender bake, cwebp, meshopt)'
    js['asset']['copyright'] = 'CC0 1.0'
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        tmp = os.path.join(td, name + '.glb')
        write_glb(tmp, js, bytes(out))
        dst = os.path.join(OUT, name + '.glb')
        subprocess.run(['npx', '--yes', '@gltf-transform/cli', 'meshopt', tmp, dst, '--level', 'high'],
                       check=True, stdout=subprocess.DEVNULL, cwd=td)
    return os.path.getsize(dst), sum(len(v) for v in new_imgs.values())


def main():
    cfgs = {m['name']: m for m in json.load(open(CFG))['models']}
    names = sys.argv[1:] or [n for n, m in cfgs.items() if not m.get('skip')]
    total = 0
    for n in names:
        size, tex = build(n, cfgs.get(n))
        total += size
        print('%-22s %7.1f KB  (textures %6.1f KB, geometry %6.1f KB)' % (n, size / 1e3, tex / 1e3, (size - tex) / 1e3))
    print('total %.2f MB in %d files' % (total / 1e6, len(names)))


if __name__ == '__main__':
    main()
