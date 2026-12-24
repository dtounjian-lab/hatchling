# Sea turtle parts for Hatchling: game meshes (LOD0 + LOD1), baked normal and mask maps, check renders.
#
#   blender -b --python tools/blender/turtle_parts.py                      # everything
#   blender -b --python tools/blender/turtle_parts.py -- --stages tex,ao --only head_normal,flipper_front
#   blender -b --python tools/blender/turtle_parts.py -- --stages render
#   stages: tex (patterns -> normal maps and mask caches), ao (Cycles occlusion of the assembled turtle, then
#           the final mask files), verify (decode the WebPs and compare), export (GLB + meshopt),
#           render (turntables; --subject hatch|green|cmp|others|qa, --views front34,side,top,rear34,face),
#           preview (single part in clay, dev only: --part head_normal)
#   --ver v2 builds a trial set beside the shipped one (turtle_parts_v2.glb, tex/turtle_v2, its own caches).
#   --glb <raw glb> --texdir <maps> --tag _x renders the turntables from a shipped set instead of the freshly built
#           meshes, so an old set and a new one go through the same light, camera and materials
#           (the first sculpt is kept in assets_src/turtle/v1: add --thick 2.1,2.4 --knob 0.075 for it).
#
# Needs: Blender 5.x (its glTF exporter writes EXT_meshopt_compression itself) and cwebp/dwebp (libwebp) on PATH.
# Writes: public/assets/models/turtle_parts.glb, public/assets/tex/turtle/*.webp, tools/blender/out/turtle/*.png.
# Sources and caches (PNG masters of every map) go to assets_src/turtle/.
import json
import os
import struct
import sys
import time

import numpy as np

sys.dont_write_bytecode = True      # keep tools/blender free of __pycache__
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
ROOT = os.path.dirname(os.path.dirname(HERE))

import bpy  # noqa: E402

import turtle_bake as tb  # noqa: E402
import turtle_rig as rig  # noqa: E402
import turtle_scene as ts  # noqa: E402
from turtle_head import HEAD_SCALE, Head  # noqa: E402
from turtle_limbs import TAIL_SCALE, Body, Flipper, build_eye, build_tail, tail_pattern  # noqa: E402
from turtle_mesh import MeshData  # noqa: E402
from turtle_shell import SHELL_SCALE, make_shell  # noqa: E402
from turtle_util import cwebp, write_png  # noqa: E402

OUT_TEX = os.path.join(ROOT, 'public/assets/tex/turtle')
OUT_GLB = os.path.join(ROOT, 'public/assets/models/turtle_parts.glb')
SRC = os.path.join(ROOT, 'assets_src/turtle')
CACHE = os.path.join(SRC, 'cache')
OUT_R = os.path.join(HERE, 'out/turtle')


def set_version(ver):
    """--ver v2 builds a trial set beside the shipped one (turtle_parts_v2.glb, tex/turtle_v2, own caches)."""
    global OUT_TEX, OUT_GLB, SRC, CACHE
    if not ver:
        return
    OUT_TEX = os.path.join(ROOT, 'public/assets/tex/turtle_' + ver)
    OUT_GLB = os.path.join(ROOT, 'public/assets/models/turtle_parts_%s.glb' % ver)
    SRC = os.path.join(ROOT, 'assets_src/turtle', ver)
    CACHE = os.path.join(SRC, 'cache')
SHELLS = ['loggerhead', 'green', 'hawksbill', 'kemps', 'leatherback']
KNOB_UNIT = 0.04     # hatchling keel knob height in shell unit space for mask alpha = 1 (along the normal)


def args():
    av = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = dict(stages='tex,ao,verify,export,render', only='', res=1.0, part='', samples=96, views='', subject='',
               ver='', glb='', texdir='', tag='', thick='', knob='')
    i = 0
    while i < len(av):
        k = av[i].lstrip('-')
        out[k] = av[i + 1]
        i += 2
    out['stages'] = out['stages'].split(',')
    out['only'] = [s for s in out['only'].split(',') if s]
    out['res'] = float(out['res'])
    out['samples'] = int(out['samples'])
    return out


# ---------------------------------------------------------------- part table
class Part:
    def __init__(self, name, build, scale=None, res=0, pattern=None, tex=None, sharp=180.0, uv1=None, kind='skin'):
        self.name, self.build, self.scale, self.res, self.pattern = name, build, scale, res, pattern
        self.tex = tex or name       # texture set this part's UVs live in
        self.sharp, self.uv1, self.kind = sharp, uv1, kind
        self._md = {}

    def mesh(self, level=0):
        if level not in self._md:
            md = self.build(level)
            md.name = self.name + ('_lod1' if level else '')
            self._md[level] = md
        return self._md[level]


def make_parts():
    parts = {}
    for sp in SHELLS:
        sh = make_shell(sp)
        if sp == 'leatherback':
            build = (lambda lv, sh=sh: sh.build(rows=68, sub=4, nb=14) if lv == 0 else sh.build(rows=34, sub=2, nb=8))
        else:
            build = (lambda lv, sh=sh: sh.build(n=25 if lv == 0 else 12, level=lv))
        parts['shell_' + sp] = Part('shell_' + sp, build, SHELL_SCALE, 2048, sh.pattern, uv1='prm', kind='shell')
        parts['shell_' + sp].src = sh
    body = Body()
    parts['body'] = Part('body', body.build, SHELL_SCALE, 1024, body.pattern)
    parts['body'].src = body
    for v in ('normal', 'hooked'):
        hd = Head(v)
        parts['head_' + v] = Part('head_' + v, hd.build, HEAD_SCALE, 2048, hd.pattern)
        parts['head_' + v].src = hd
    parts['eye'] = Part('eye', build_eye)
    for front in (True, False):
        fl = Flipper(front)
        parts[fl.name] = Part(fl.name, fl.build, np.ones(3) * fl.unit, 1024, fl.pattern)
        parts[fl.name].src = fl
    parts['tail'] = Part('tail', build_tail, TAIL_SCALE, 1024, tail_pattern, tex='body')
    return parts


def read_glb(path):
    """Meshes of an uncompressed GLB by node name: dict name -> MeshData (positions welded, glTF space)."""
    with open(path, 'rb') as f:
        data = f.read()
    off, chunks = 12, []
    while off < len(data):
        n, typ = struct.unpack('<II', data[off:off + 8])
        chunks.append(data[off + 8:off + 8 + n])
        off += 8 + n
    js, blob = json.loads(chunks[0]), chunks[1]

    def acc(i):
        a = js['accessors'][i]
        bv = js['bufferViews'][a['bufferView']]
        dt = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[a['componentType']]
        k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(blob, dt, a['count'] * k, start).reshape(a['count'], k).astype(np.float64 if dt == np.float32 else np.int64)

    out = {}
    for node in js['nodes']:
        if 'mesh' not in node:
            continue
        pr = js['meshes'][node['mesh']]['primitives'][0]
        at = pr['attributes']
        P = acc(at['POSITION'])
        idx = acc(pr['indices']).reshape(-1, 3)
        uv = acc(at['TEXCOORD_0']) * np.array([1.0, -1.0]) + np.array([0.0, 1.0])
        key = np.round(P / 1e-5).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        inv = inv.reshape(-1)
        tris = inv[idx]
        attrs = {}
        region = np.zeros(len(tris), np.int32)
        if 'TEXCOORD_1' in at:
            u1 = acc(at['TEXCOORD_1']) * np.array([3.0, -1.0]) + np.array([0.0, 1.0])
            attrs['prm'] = u1[idx]
            region = (u1[idx][:, :, 0].max(1) > 1.0 + 1e-4).astype(np.int32)      # 0 on the carapace
        ok = (tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) & (tris[:, 0] != tris[:, 2])
        out[node['name']] = MeshData(node['name'], P[first], tris[ok], uv[idx][ok], region[ok],
                                     {k: v[ok] for k, v in attrs.items()})
    return out


def parts_from_glb(path, base):
    """The part table with its meshes taken from a GLB instead of being built (base supplies everything else)."""
    meshes = read_glb(path)
    parts = {}
    for name, p in base.items():
        q = Part(name, (lambda lv, name=name: meshes[name + ('_lod1' if lv else '')]), p.scale, p.res, p.pattern,
                 p.tex, p.sharp, p.uv1, p.kind)
        q.src = getattr(p, 'src', None)
        parts[name] = q
    return parts


TEX_SETS = ['shell_' + s for s in SHELLS] + ['body', 'head_normal', 'head_hooked', 'flipper_front', 'flipper_rear']


# ---------------------------------------------------------------- tex stage
def stage_tex(parts, only, res_scale):
    os.makedirs(CACHE, exist_ok=True)
    os.makedirs(OUT_TEX, exist_ok=True)
    os.makedirs(os.path.join(SRC, 'png'), exist_ok=True)
    for tex in TEX_SETS:
        if only and tex not in only:
            continue
        t0 = time.time()
        members = [p for p in parts.values() if p.tex == tex and p.pattern]
        res = int(members[0].res * res_scale)
        acc = None
        for p in members:
            md = p.mesh(0)
            if md.obj is None:
                md.to_blender(sharp_deg=p.sharp, uv1=p.uv1)
            # (the seams hold a little shade, not a drawn line: the cavity term is kept light)
            b = tb.bake(md, p.scale, res, p.pattern, None, cav_strength=0.6 if p.kind == 'shell' else 0.4)
            if acc is None:
                acc = b
            else:
                m = b['cov']
                for k in ('nor', 'R', 'G', 'A', 'cav', 'H'):
                    acc[k][m] = b[k][m]
                acc['cov'] |= m
                acc['exact'] |= b['exact']
        png = os.path.join(SRC, 'png', tex + '_nor.png')
        write_png(png, acc['nor'][::-1])
        size = cwebp(png, os.path.join(OUT_TEX, tex + '_nor.webp'), 'normal')
        q = lambda a: np.clip(np.floor(a * 255 + 0.5), 0, 255).astype(np.uint8)  # noqa: E731
        np.savez_compressed(os.path.join(CACHE, tex + '.npz'), R=q(acc['R']), G=q(acc['G']), A=q(acc['A']),
                            cav=q(acc['cav']), cov=acc['cov'], exact=acc['exact'])
        write_mask(tex)
        print(f'[tex] {tex}: {res}px, nor {size / 1024:.0f} KB, {time.time() - t0:.1f}s', flush=True)


def write_mask(tex):
    c = np.load(os.path.join(CACHE, tex + '.npz'))
    res = c['R'].shape[0]
    ao_path = os.path.join(CACHE, tex + '_ao.npy')
    B = c['cav'].astype(np.float64) / 255.0
    if os.path.exists(ao_path):
        ao = np.load(ao_path)
        if ao.shape[0] != res:
            ao = resize(ao, res)
        B = B * ao
    B = np.where(c['cov'], B, 1.0)
    m = np.stack([c['R'], c['G'], np.clip(np.floor(B * 255 + 0.5), 0, 255).astype(np.uint8), c['A']], -1)
    png = os.path.join(SRC, 'png', tex + '_msk.png')
    write_png(png, m[::-1])
    return cwebp(png, os.path.join(OUT_TEX, tex + '_msk.webp'), 'mask')


def resize(a, res):
    """Bilinear resize of a square float image."""
    n = a.shape[0]
    x = (np.arange(res) + 0.5) * n / res - 0.5
    i0 = np.clip(np.floor(x).astype(int), 0, n - 1)
    i1 = np.clip(i0 + 1, 0, n - 1)
    f = np.clip(x - i0, 0, 1)
    rows = a[i0] * (1 - f)[:, None] + a[i1] * f[:, None]
    return rows[:, i0] * (1 - f)[None, :] + rows[:, i1] * f[None, :]


# ---------------------------------------------------------------- assembly
def mirror_x(md, name):
    m = MeshData(name, md.P * np.array([-1.0, 1.0, 1.0]), md.tris[:, ::-1].copy(), md.uv[:, ::-1].copy(),
                 md.region.copy(), {k: v[:, ::-1].copy() for k, v in md.attrs.items()})
    return m


def new_obj(md, name, parts_part, collection=None):
    """A fresh Blender object from mesh data (own mesh, so materials and edits do not leak)."""
    m = MeshData(name, md.P.copy(), md.tris, md.uv, md.region, md.attrs)
    return m.to_blender(sharp_deg=parts_part.sharp, uv1=parts_part.uv1, collection=collection), m


def knob_displace(md, tex, amount, texdir=None):
    """Displace shell vertices by the keel knob mask (what the game's vertex shader does with mask alpha)."""
    if amount <= 0:
        return md.P
    if texdir:
        from turtle_util import dwebp_to_array
        A = dwebp_to_array(os.path.join(texdir, tex + '_msk.webp'), os.path.join(SRC, 'knob.pam'))[::-1, :, 3] / 255.0
    else:
        A = np.load(os.path.join(CACHE, tex + '.npz'))['A'].astype(np.float64) / 255.0
    res = A.shape[0]
    uv = md.uv.reshape(-1, 2)
    x = np.clip(uv[:, 0] * res - 0.5, 0, res - 1.001)
    y = np.clip(uv[:, 1] * res - 0.5, 0, res - 1.001)
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - x0, y - y0
    a = (A[y0, x0] * (1 - fx) * (1 - fy) + A[y0, x0 + 1] * fx * (1 - fy)
         + A[y0 + 1, x0] * (1 - fx) * fy + A[y0 + 1, x0 + 1] * fx * fy)
    idx = md.tris.reshape(-1)
    top = np.repeat(md.region == 0, 3)
    acc = np.zeros(len(md.P))
    cnt = np.zeros(len(md.P))
    np.add.at(acc, idx[top], a[top])
    np.add.at(cnt, idx[top], 1.0)
    av = acc / np.maximum(cnt, 1)
    nv = np.zeros_like(md.P)
    np.add.at(nv, idx, md.nrm.reshape(-1, 3))
    nv /= np.maximum(np.linalg.norm(nv, axis=1, keepdims=True), 1e-9)
    return md.P + nv * (av * amount)[:, None]


def assemble(parts, species, m, pose, mats=None, level=0, knobs=True, yaw=0.0, pitch=0.0, texdir=None):
    """Builds the rigid-part turtle exactly as TurtleModel.setMaturity + animate lay it out.
    Returns dict name -> object. mats: dict kind -> material (shell, body, head, flipper_front, flipper_rear, eye)."""
    sp = rig.SPECIES[species]
    r = rig.compute_rig(m, sp['shape'])
    young = 1.0 - rig.smoothstep(0.08, 0.55, m)
    objs = {}

    def add(key, part, Mg, md=None, mat=None):
        md = md or part.mesh(level)
        ob, mdn = new_obj(md, f'{species}_{key}', part)
        ob.matrix_world = ts.to_blender_matrix(Mg)
        if mats and mat in mats:
            ob.data.materials.append(mats[mat])
        objs[key] = ob
        return ob

    shp = parts['shell_' + sp['shell']]
    smd = shp.mesh(level)
    if smd.nrm is None:
        tmp = smd.to_blender(sharp_deg=shp.sharp, uv1=shp.uv1)     # only to read the shading frame back
        bpy.data.objects.remove(tmp, do_unlink=True)
        smd.obj = None
    if knobs and young > 0 and sp['shell'] != 'leatherback':
        P2 = knob_displace(smd, shp.name, KNOB_UNIT * young, texdir)
        smd2 = MeshData(smd.name, P2, smd.tris, smd.uv, smd.region, smd.attrs)
    else:
        smd2 = smd
    Ms = ts.g_matrix(r['shell']['p'], scale=r['shell']['s'])
    add('shell', shp, Ms, md=smd2, mat='shell')
    if sp['shell'] != 'leatherback':        # the leatherback shell is one closed skin: no separate body shows
        add('body', parts['body'], Ms, mat='body')
    # head: pivot at the neck base, the head group offset from it, the head mesh scaled
    hp = parts['head_' + sp['head']]
    hd = hp.src
    Mpiv = ts.g_matrix(r['neck']['p'], euler=(-pitch, yaw, 0), order='YXZ')
    off = [r['head']['p'][i] - r['neck']['p'][i] for i in range(3)]
    Mh = Mpiv @ ts.g_matrix(off, scale=r['head']['s'])
    add('head', hp, Mh, mat='head')
    for sgn, nm in ((1, 'eyeL'), (-1, 'eyeR')):
        c = hd.eye_c * np.array([sgn, 1, 1])
        add(nm, parts['eye'], Mh @ ts.g_matrix(c, scale=hd.eye_r), mat='eye')
    P = pose
    ffm, rfm = parts['flipper_front'].mesh(level), parts['flipper_rear'].mesh(level)
    for key, part, md0, rr, pr, pl in (('ff', parts['flipper_front'], ffm, r['ff'], P['fR'], P['fL']),
                                       ('rf', parts['flipper_rear'], rfm, r['rf'], P['rR'], P['rL'])):
        p = rr['p']
        sc3 = (rr['s'], rr['s'] * rr.get('thick', 1.0), rr['s'])
        add(key + '_px', part, ts.g_matrix(p, euler=pr, order='YZX', scale=sc3), md=md0, mat=part.name)
        mdm = mirror_x(md0, md0.name + '_mx')
        add(key + '_nx', part, ts.g_matrix([-p[0], p[1], p[2]], euler=(pl[0], -pl[1], -pl[2]), order='YZX',
                                           scale=sc3), md=mdm, mat=part.name)
    add('tail', parts['tail'], ts.g_matrix(r['tail']['p'], scale=r['tail']['s']), mat='body')
    return objs, r


# ---------------------------------------------------------------- ao stage
def stage_ao(parts, only, samples=64):
    scene = ts.reset_scene()
    ts.setup_cycles(scene, (256, 256), samples)
    scene.cycles.use_denoising = False
    w = bpy.data.worlds.new('w')
    scene.world = w
    try:
        w.light_settings.distance = 0.30
    except Exception as e:
        print('ao distance not set', e)
    pose = rig.flipper_pose('land', 0.0, 0.0)
    jobs = [('shell_' + s, s if s != 'leatherback' else 'leatherback', 'shell') for s in SHELLS]
    jobs += [('body', 'loggerhead', 'body'), ('head_normal', 'loggerhead', 'head'), ('head_hooked', 'hawksbill', 'head'),
             ('flipper_front', 'loggerhead', 'ff_px'), ('flipper_rear', 'loggerhead', 'rf_px')]
    done = {}
    for tex, species, key in jobs:
        if only and tex not in only:
            continue
        t0 = time.time()
        for ob in list(scene.collection.objects):
            bpy.data.objects.remove(ob, do_unlink=True)
        objs, r = assemble(parts, species, 0.25, pose, knobs=False)
        res = (parts[tex].res // 2)
        img = bpy.data.images.new('ao_' + tex, res, res, alpha=False, float_buffer=True)
        targets = [objs[key]] + ([objs['tail']] if tex == 'body' else [])
        for n, ob in enumerate(targets):
            mat = bpy.data.materials.new('bake')
            mat.use_nodes = True
            node = mat.node_tree.nodes.new('ShaderNodeTexImage')
            node.image = img
            mat.node_tree.nodes.active = node
            ob.data.materials.clear()
            ob.data.materials.append(mat)
            bpy.ops.object.select_all(action='DESELECT')
            ob.select_set(True)
            bpy.context.view_layer.objects.active = ob
            bpy.ops.object.bake(type='AO', use_clear=(n == 0), margin=max(4, res // 128))
        px = np.zeros(res * res * 4, np.float32)
        img.pixels.foreach_get(px)
        ao = px.reshape(res, res, 4)[..., 0].astype(np.float64)
        ao = 0.30 + 0.70 * np.clip(ao, 0, 1) ** 0.9
        np.save(os.path.join(CACHE, tex + '_ao.npy'), ao.astype(np.float32))
        size = write_mask(tex)
        print(f'[ao] {tex}: {res}px, msk {size / 1024:.0f} KB, {time.time() - t0:.1f}s', flush=True)
        bpy.data.images.remove(img)


# ---------------------------------------------------------------- export stage
def stage_export(parts):
    scene = ts.reset_scene()
    order = ['shell_' + s for s in SHELLS] + ['body', 'head_normal', 'head_hooked', 'eye', 'flipper_front',
                                              'flipper_rear', 'tail']
    counts = {}
    for level in (0, 1):
        for name in order:
            p = parts[name]
            md = p.mesh(level)
            m = MeshData(md.name, md.P, md.tris, md.uv, md.region, md.attrs)
            m.to_blender(sharp_deg=p.sharp, uv1=p.uv1)
            counts[md.name] = md.ntris
    raw = os.path.join(SRC, 'turtle_parts_raw.glb')
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    common = dict(export_format='GLB', export_yup=True, export_apply=False, export_texcoords=True,
                  export_normals=True, export_tangents=True, export_materials='NONE', export_cameras=False,
                  export_lights=False, export_animations=False, export_extras=False, use_selection=False)
    bpy.ops.export_scene.gltf(filepath=raw, **common)
    # Blender's own meshopt writer keeps float attributes, so every node stays at the origin with no
    # de-quantization transform (gltf-transform's `meshopt` quantizes positions and moves the nodes).
    bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_meshopt_compression_enable=True,
                              export_meshopt_extension='EXT_meshopt_compression', **common)
    print('[export] raw %.0f KB -> %.0f KB' % (os.path.getsize(raw) / 1024, os.path.getsize(OUT_GLB) / 1024))
    for k, v in counts.items():
        print(f'[export] {k}: {v} tris')
    return counts


# ---------------------------------------------------------------- verify stage
def stage_verify():
    """Decode the shipped WebP files and compare them with what was baked."""
    from turtle_util import dwebp_to_array
    tmp = os.path.join(SRC, 'verify.pam')
    for tex in TEX_SETS:
        c = np.load(os.path.join(CACHE, tex + '.npz'))
        cov = c['cov'][::-1]
        nor = dwebp_to_array(os.path.join(OUT_TEX, tex + '_nor.webp'), tmp)[..., :3].astype(int)
        flat = nor[~cov]
        dev = np.abs(flat - np.array([128, 128, 255])).max() if len(flat) else 0
        msk = dwebp_to_array(os.path.join(OUT_TEX, tex + '_msk.webp'), tmp).astype(int)
        a_err = np.abs(msk[..., 3] - c['A'][::-1].astype(int)).max()
        rg_err = np.abs(msk[..., :2] - np.stack([c['R'][::-1], c['G'][::-1]], -1).astype(int))
        zero_a = msk[..., 3] == 0
        print(f'[verify] {tex}: {nor.shape[0]}px flat normal {tuple(np.median(flat, 0).astype(int)) if len(flat) else None} '
              f'max dev {dev}, alpha max err {a_err}, RG mean err {rg_err.mean():.2f} '
              f'(under alpha 0: {rg_err[zero_a].mean():.2f}), coverage {cov.mean() * 100:.0f}%')
    os.remove(tmp)


# ---------------------------------------------------------------- render stage
def subject_materials(species, m, dust, wet=0.0, tex_dir=None):
    OUT_TEX = tex_dir or globals()['OUT_TEX']
    sp = rig.SPECIES[species]
    cols = rig.species_colors(sp, m)
    young = 1.0 - rig.smoothstep(0.08, 0.55, m)
    leather = sp['skinPattern'] == 1
    hd = 'head_' + sp['head']
    return dict(
        shell=ts.shell_material(f'{species}_shell', OUT_TEX, 'shell_' + sp['shell'], cols, young, sp['pattern'], dust, wet),
        body=ts.skin_material(f'{species}_body', OUT_TEX, 'body', cols, young, 'body', dust, wet, leather),
        head=ts.skin_material(f'{species}_head', OUT_TEX, hd, cols, young, 'head', dust, wet, leather),
        flipper_front=ts.skin_material(f'{species}_ff', OUT_TEX, 'flipper_front', cols, young, 'flipper', dust, wet, leather),
        flipper_rear=ts.skin_material(f'{species}_rf', OUT_TEX, 'flipper_rear', cols, young, 'flipper', dust, wet, leather),
        eye=ts.eye_material(f'{species}_eye'),
    )


VIEWS = {
    'front34': dict(loc=(1.05, 0.10, 1.95), tgt=(0.0, 0.13, 0.30), lens=48),
    'side': dict(loc=(3.4, 0.25, 0.14), tgt=(0, 0.05, 0.14), lens=70),
    'top': dict(loc=(0.0, 4.1, 0.151), tgt=(0, 0, 0.15), lens=75),
    'rear34': dict(loc=(-1.35, 0.70, -1.75), tgt=(0, 0.02, 0.05), lens=55),
    'face': dict(loc=(0.50, 0.10, 1.42), tgt=(0.04, 0.115, 0.72), lens=60),
}
GROUND_REL = ('front34', 'face')


def stage_render(parts, subjects=None, views=None, samples=96, res=(960, 720), tag='', level=0, texdir=None):
    os.makedirs(OUT_R, exist_ok=True)
    subjects = subjects or [('loggerhead', 0.0, 'hatchling'), ('green', 1.0, 'adult')]
    for species, m, label in subjects:
        scene = ts.reset_scene()
        ts.setup_cycles(scene, res, samples)
        ts.make_world(scene, sun_elev=33.0, sun_az=52.0)
        sp = rig.SPECIES[species]
        mats = subject_materials(species, m, dust=0.55 if m < 0.5 else 0.25, tex_dir=texdir)
        pose = rig.flipper_pose('land', 0.07, 1.0, sync=sp['gaitSync'])
        objs, r = assemble(parts, species, m, pose, mats=mats, level=level, yaw=0.18 if m < 0.5 else 0.1, pitch=0.12,
                           texdir=texdir)
        ground_y = r['shell']['p'][1] - 0.35 * r['shell']['s'][1] - 0.004
        ts.make_ground(scene, y=ground_y, grain=1.0 if m < 0.5 else 0.35)
        for vn, v in VIEWS.items():
            if views and vn not in views:
                continue
            loc = list(v['loc'])
            tgt = list(v['tgt'])
            if vn in GROUND_REL:
                loc[1] += ground_y
                tgt[1] += ground_y
            ts.add_camera(scene, loc, tgt, v['lens'])
            path = os.path.join(OUT_R, f'{species}_{label}_{vn}{tag}.png')
            ts.render(scene, path)
            print('[render]', path, flush=True)


def stage_preview(parts, name, samples=48):
    """Dev: one part alone, clay + normal map, plus unlit mask channels."""
    os.makedirs(OUT_R, exist_ok=True)
    p = parts[name]
    scene = ts.reset_scene()
    ts.setup_cycles(scene, (640, 640), samples)
    ts.make_world(scene, sun_elev=40.0, sun_az=130.0)
    md = p.mesh(0)
    ob, _ = new_obj(md, name + '_pv', p)
    S = p.scale if p.scale is not None else np.ones(3)
    S = np.asarray(S) / np.max(S)
    ob.matrix_world = ts.to_blender_matrix(ts.g_matrix((0, 0, 0), scale=tuple(S)))
    tex = p.tex
    nor = os.path.join(OUT_TEX, tex + '_nor.webp')
    clay = ts.clay_material('clay', (0.42, 0.36, 0.30), nor if os.path.exists(nor) else None)
    ob.data.materials.append(clay)
    ext = float(np.abs(md.P * S).max())
    cz = float(((md.P * S)[:, 2].max() + (md.P * S)[:, 2].min()) / 2)
    cx = float(((md.P * S)[:, 0].max() + (md.P * S)[:, 0].min()) / 2)
    d = ext * 3.2
    views = {'a': (cx + d * 0.75, d * 0.45, cz + d * 0.75), 'b': (cx + d, d * 0.08, cz + 0.05 * d),
             'c': (cx + 0.01, d, cz), 'd': (cx + d * 0.3, d * 0.2, cz + d), 'e': (cx - d * 0.5, -d * 0.7, cz + d * 0.5)}
    for vn, loc in views.items():
        ts.add_camera(scene, loc, (cx, 0, cz), 60)
        ts.render(scene, os.path.join(OUT_R, f'pv_{name}_{vn}.png'))


SUBJECTS = {'hatch': [('loggerhead', 0.0, 'hatchling')], 'green': [('green', 1.0, 'adult')],
            'cmp': [('loggerhead', 0.0, 'hatchling'), ('loggerhead', 1.0, 'adult')],
            'others': [('green', 1.0, 'adult'), ('hawksbill', 1.0, 'adult'), ('kemps', 1.0, 'adult'),
                       ('leatherback', 1.0, 'adult'), ('leatherback', 0.0, 'hatchling'), ('green', 0.0, 'hatchling')],
            'qa': [('hawksbill', 1.0, 'adult'), ('kemps', 0.0, 'hatchling'), ('leatherback', 0.0, 'hatchling'),
                   ('loggerhead', 1.0, 'adult'), ('leatherback', 1.0, 'adult'), ('green', 0.0, 'hatchling')]}


def main():
    a = args()
    set_version(a['ver'])
    t0 = time.time()
    parts = make_parts()
    if 'tex' in a['stages']:
        stage_tex(parts, a['only'], a['res'])
    if 'ao' in a['stages']:
        stage_ao(parts, a['only'], 64)
    if 'export' in a['stages']:
        stage_export(parts)
    if 'verify' in a['stages']:
        stage_verify()
    if 'preview' in a['stages']:
        for nm in (a['part'].split(',') if a['part'] else ['head_normal']):
            stage_preview(parts, nm)
    if a['thick']:        # an older set's hatchling flipper thickness (the game's `thick`), e.g. --thick 2.1,2.4
        rig.FF_THICK, rig.RF_THICK = (float(v) for v in a['thick'].split(','))
    if a['knob']:
        global KNOB_UNIT
        KNOB_UNIT = float(a['knob'])
    if 'render' in a['stages']:
        # --glb <file> --texdir <folder> renders a shipped set (any version) instead of the freshly built meshes
        rparts = parts_from_glb(a['glb'], parts) if a['glb'] else parts
        stage_render(rparts, samples=a['samples'], views=[v for v in a.get('views', '').split(',') if v] or None,
                     subjects=SUBJECTS.get(a.get('subject', ''), None), level=int(a.get('lod', 0)),
                     tag=a['tag'] + ('_lod1' if int(a.get('lod', 0)) else ''), texdir=a['texdir'] or None)
    print('done in %.1fs' % (time.time() - t0))


if __name__ == '__main__':
    main()
