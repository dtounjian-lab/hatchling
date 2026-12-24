"""Hatchling asset pipeline: turn CC0 scans into game-ready GLBs.

For every entry of tools/assets/models.json this script
  1. imports the high-poly scan (GLB or glTF), joins it, drops floating debris,
  2. fixes units and orientation, optionally slices off a museum stand, puts the base center at the origin,
  3. makes a decimated low-poly copy with fresh UVs,
  4. bakes base color, tangent normal (OpenGL), roughness and AO from the scan onto the low-poly,
  5. exports <out>/<name>.glb (+Y up, meters, tangents included) and a check render.

Run (from the repo root):
  blender -b --python tools/blender/assets_bake.py -- [--only a,b,c] [--no-render] [--cpu]

Raw bakes land in assets_src/models/_baked/ (gitignored); tools/assets/build_models.py compresses them
into public/assets/models/. Check renders go to tools/blender/out/assets/.
"""
import bpy, bmesh, sys, os, json, math, time
import numpy as np
from mathutils import Vector, Matrix, Euler

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CFG = os.path.join(ROOT, 'tools', 'assets', 'models.json')
BAKED = os.path.join(ROOT, 'assets_src', 'models', '_baked')
RENDERS = os.path.join(ROOT, 'tools', 'blender', 'out', 'assets')

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ONLY = None
DO_RENDER = '--no-render' not in argv
USE_CPU = '--cpu' in argv
if '--only' in argv:
    ONLY = set(argv[argv.index('--only') + 1].split(','))


def log(*a):
    print('[assets]', *a, flush=True)


def setup_cycles():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    if not USE_CPU:
        try:
            prefs = bpy.context.preferences.addons['cycles'].preferences
            prefs.compute_device_type = 'METAL'
            prefs.get_devices()
            for d in prefs.devices:
                d.use = True
            sc.cycles.device = 'GPU'
        except Exception as e:
            log('GPU setup failed, CPU bake:', e)
    sc.cycles.samples = 16
    sc.cycles.use_denoising = False


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_cycles()


def select_only(objs, active=None):
    bpy.context.view_layer.update()
    for o in bpy.context.scene.objects:
        if o is not None:
            o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or objs[0]


def import_hi(path):
    ext = os.path.splitext(path)[1].lower()
    if ext in ('.glb', '.gltf'):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == '.obj':
        bpy.ops.wm.obj_import(filepath=path)
    else:
        raise RuntimeError('unsupported source ' + path)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if not meshes:
        raise RuntimeError('no mesh in ' + path)
    select_only(meshes)
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    if len(meshes) > 1:
        bpy.ops.object.join()
    hi = bpy.context.view_layer.objects.active
    for o in list(bpy.context.scene.objects):
        if o != hi:
            bpy.data.objects.remove(o, do_unlink=True)
    select_only([hi])
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    hi.name = 'HI'
    return hi


def components(bm):
    """Connected components of a bmesh as lists of faces, largest first."""
    seen = set()
    comps = []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack = [f]
        seen.add(f.index)
        comp = []
        while stack:
            g = stack.pop()
            comp.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen:
                        seen.add(h.index)
                        stack.append(h)
        comps.append(comp)
    comps.sort(key=len, reverse=True)
    return comps


def keep_components(obj, pick=None, min_frac=0.02, weld=1e-7):
    """pick=None keeps every part holding at least min_frac of the faces; pick=N keeps only the Nth largest."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    # scans arrive split along every UV seam: weld first, or each UV island counts as a loose part
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=weld)
    bm.faces.ensure_lookup_table()
    bm.faces.index_update()
    comps = components(bm)
    total = len(bm.faces)
    if pick is not None:
        keep = {id(f) for f in comps[pick]}
    else:
        keep = {id(f) for c in comps if len(c) >= total * min_frac for f in c}
    kill = [f for f in bm.faces if id(f) not in keep]
    n_parts = len(comps)
    if kill:
        bmesh.ops.delete(bm, geom=kill, context='FACES')
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return n_parts, len(kill)


def bbox(obj):
    co = np.empty(len(obj.data.vertices) * 3, np.float32)
    obj.data.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    return co.min(0), co.max(0)


def transform_mesh(obj, M):
    obj.data.transform(M)
    obj.data.update()


def slice_below(obj, z):
    """Remove everything below height z (used to cut museum stands off coral scans)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, z), plane_no=(0, 0, 1), clear_inner=True, clear_outer=False)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def base_color_image(obj):
    for slot in obj.material_slots:
        if slot.material and slot.material.node_tree:
            for n in slot.material.node_tree.nodes:
                if n.type == 'BSDF_PRINCIPLED' and n.inputs['Base Color'].links:
                    src = n.inputs['Base Color'].links[0].from_node
                    while src and src.type != 'TEX_IMAGE' and src.inputs and src.inputs[0].links:
                        src = src.inputs[0].links[0].from_node
                    if src and src.type == 'TEX_IMAGE':
                        return src.image
    return None


def drop_dark_faces(obj, lum_max):
    """Delete faces whose texture is black at every corner (stand posts that reach up inside a coral colony)."""
    me = obj.data
    img = base_color_image(obj)
    if img is None or not me.uv_layers:
        return 0
    px = img_np(img)
    h, w = px.shape[:2]
    nl = len(me.loops)
    uv = np.empty(nl * 2, np.float32)
    me.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    x = np.clip((uv[:, 0] % 1.0) * w, 0, w - 1).astype(np.int32)
    y = np.clip((uv[:, 1] % 1.0) * h, 0, h - 1).astype(np.int32)
    dark = (px[y, x, :3] @ np.array([0.2126, 0.7152, 0.0722], np.float32)) < lum_max
    bm = bmesh.new()
    bm.from_mesh(me)
    kill = [f for f in bm.faces if all(dark[l.index] for l in f.loops)]
    n = len(kill)
    if kill:
        bmesh.ops.delete(bm, geom=kill, context='FACES')
    bm.to_mesh(me)
    bm.free()
    me.update()
    return n


def dark_stand_top(obj, lum_max=0.1):
    """Museum scans of big corals include the black display stand. Returns the height fraction below which the
    surface is mostly black (sampled from the scan's base color texture), plus a small margin, or None."""
    me = obj.data
    img = None
    for slot in obj.material_slots:
        if slot.material and slot.material.node_tree:
            for n in slot.material.node_tree.nodes:
                if n.type == 'BSDF_PRINCIPLED' and n.inputs['Base Color'].links:
                    src = n.inputs['Base Color'].links[0].from_node
                    while src and src.type != 'TEX_IMAGE' and src.inputs and src.inputs[0].links:
                        src = src.inputs[0].links[0].from_node
                    if src and src.type == 'TEX_IMAGE':
                        img = src.image
    if img is None or not me.uv_layers:
        return None
    px = img_np(img)
    h, w = px.shape[:2]
    nl = len(me.loops)
    uv = np.empty(nl * 2, np.float32)
    me.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    vi = np.empty(nl, np.int32)
    me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', co)
    z = co.reshape(-1, 3)[vi, 2]
    x = np.clip((uv[:, 0] % 1.0) * w, 0, w - 1).astype(np.int32)
    y = np.clip((uv[:, 1] % 1.0) * h, 0, h - 1).astype(np.int32)
    rgb = px[y, x, :3]
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    zf = (z - z.min()) / max(float(z.max() - z.min()), 1e-9)
    bins = np.clip((zf * 100).astype(np.int32), 0, 99)
    top = None
    for b in range(100):
        m = bins == b
        if m.sum() < 20:
            continue
        if (lum[m] < lum_max).mean() > 0.45:
            top = b
        elif top is not None and b > top + 3:
            break
    if top is None:
        return None
    return (top + 5.0) / 100.0


def prepare_hi(hi, cfg):
    lo0, hi0 = bbox(hi)
    weld = float(np.linalg.norm(hi0 - lo0)) * 1e-6
    n_parts, killed = keep_components(hi, cfg.get('pick'), cfg.get('min_frac', 0.02), weld)
    s = cfg.get('unit_scale', 1.0)
    rot = cfg.get('rot', [0, 0, 0])
    M = Euler([math.radians(a) for a in rot], 'XYZ').to_matrix().to_4x4() @ Matrix.Scale(s, 4)
    transform_mesh(hi, M)
    lo, hi_ = bbox(hi)
    if cfg.get('target_size'):
        k = cfg['target_size'] / float((hi_ - lo).max())
        transform_mesh(hi, Matrix.Scale(k, 4))
        lo, hi_ = bbox(hi)
    cut = cfg.get('cut_frac')
    if cfg.get('cut_dark'):
        cut = dark_stand_top(hi, cfg.get('cut_dark_lum', 0.1))
        cfg['_cut_frac'] = cut
    if cfg.get('drop_dark'):
        cfg['_dropped_dark'] = drop_dark_faces(hi, cfg['drop_dark'])
        keep_components(hi, None, cfg.get('min_frac', 0.02), weld)
        lo, hi_ = bbox(hi)
    if cut:
        slice_below(hi, float(lo[2] + (hi_[2] - lo[2]) * cut))
        keep_components(hi, None, cfg.get('min_frac', 0.02), weld)
        lo, hi_ = bbox(hi)
    # origin at the base center
    c = (lo + hi_) / 2
    transform_mesh(hi, Matrix.Translation((-float(c[0]), -float(c[1]), -float(lo[2]))))
    # the scan's own shading must not depend on metalness, or the diffuse color bake comes out black
    for slot in hi.material_slots:
        m = slot.material
        if not m or not m.use_nodes:
            continue
        for n in m.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                inp = n.inputs.get('Metallic')
                for l in list(inp.links):
                    m.node_tree.links.remove(l)
                inp.default_value = 0.0
                if cfg.get('rough') is not None and not n.inputs['Roughness'].links:
                    n.inputs['Roughness'].default_value = cfg['rough']
    return n_parts, killed


def make_lo(hi, cfg):
    select_only([hi])
    bpy.ops.object.duplicate()
    lo = bpy.context.view_layer.objects.active
    lo.name = cfg['name']
    lo.data.name = cfg['name']
    # triangulate, then collapse to the triangle budget
    bm = bmesh.new()
    bm.from_mesh(lo.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
    n = len(bm.faces)
    bm.to_mesh(lo.data)
    bm.free()
    target = cfg.get('tris', 5000)
    if n > target:
        mod = lo.modifiers.new('dec', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = target / n
        mod.use_collapse_triangulate = True
        select_only([lo])
        bpy.ops.object.modifier_apply(modifier=mod.name)
    # tidy: drop slivers left by the collapse, consistent outward normals, smooth shading
    bm = bmesh.new()
    bm.from_mesh(lo.data)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-6)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    for _ in range(cfg.get('lo_smooth', 1)):
        bmesh.ops.smooth_vert(bm, verts=bm.verts[:], factor=0.3, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(lo.data)
    bm.free()
    keep_components(lo, None, 0.01)
    lo.data.materials.clear()
    # fresh UVs: islands are chosen on a heavily smoothed copy of the shape (so a bumpy scan does not
    # shatter into thousands of charts), then each island is relaxed on the real surface
    me = lo.data
    for uv in list(me.uv_layers):
        me.uv_layers.remove(uv)
    me.uv_layers.new(name='UVMap')
    orig = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', orig)
    bm = bmesh.new()
    bm.from_mesh(me)
    for _ in range(cfg.get('uv_smooth', 30)):
        bmesh.ops.smooth_vert(bm, verts=bm.verts[:], factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(me)
    bm.free()
    select_only([lo])
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(cfg.get('uv_angle', 66)), island_margin=0.0,
                             area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    me.vertices.foreach_set('co', orig)
    me.update()
    # seams where the smart projection split the surface
    bm = bmesh.new()
    bm.from_mesh(me)
    uvl = bm.loops.layers.uv.verify()
    n_seams = 0
    for e in bm.edges:
        e.seam = False
        if len(e.link_loops) != 2:
            continue
        l1, l2 = e.link_loops
        a1, a2 = l1[uvl].uv, l1.link_loop_next[uvl].uv
        if l2.vert == l1.vert:
            b1, b2 = l2[uvl].uv, l2.link_loop_next[uvl].uv
        else:
            b1, b2 = l2.link_loop_next[uvl].uv, l2[uvl].uv
        if (a1 - b1).length > 1e-5 or (a2 - b2).length > 1e-5:
            e.seam = True
            n_seams += 1
    bm.to_mesh(me)
    bm.free()
    select_only([lo])
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    try:
        bpy.ops.uv.unwrap(method=cfg.get('uv_method', 'ANGLE_BASED'), fill_holes=True, correct_aspect=True, margin=0.001)
    except Exception as e:
        log('unwrap fallback', e)
        bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=0.001)
    try:
        bpy.ops.uv.average_islands_scale()
    except Exception as e:
        log('average_islands_scale skipped', e)
    try:
        bpy.ops.uv.pack_islands(rotate=True, margin=cfg.get('uv_margin', 0.006))
    except Exception as e:
        log('pack_islands fallback', e)
        bpy.ops.uv.pack_islands(margin=cfg.get('uv_margin', 0.006))
    bpy.ops.object.mode_set(mode='OBJECT')
    cfg['_seams'] = n_seams
    return lo


def new_image(name, size, color=(0.5, 0.5, 0.5, 1.0), srgb=False):
    img = bpy.data.images.new(name, size, size, alpha=False, float_buffer=False)
    img.generated_color = color
    img.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    return img


def bake_pass(hi, lo, img, btype, ext, samples=16, pass_filter=None):
    sc = bpy.context.scene
    mat = lo.data.materials[0]
    nt = mat.node_tree
    node = nt.nodes.get('BAKE_TARGET')
    node.image = img
    nt.nodes.active = node
    select_only([hi, lo], active=lo)
    sc.cycles.samples = samples
    kw = dict(type=btype, use_selected_to_active=True, cage_extrusion=ext, max_ray_distance=ext * 2.5,
              margin=max(4, img.size[0] // 128), use_clear=True)
    if btype == 'NORMAL':
        kw.update(normal_space='TANGENT', normal_r='POS_X', normal_g='POS_Y', normal_b='POS_Z')
    if pass_filter:
        kw['pass_filter'] = pass_filter
    t = time.time()
    bpy.ops.object.bake(**kw)
    log('   bake', btype, img.size[0], 'px', round(time.time() - t, 1), 's')


def img_np(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def np_img(img, a):
    img.pixels.foreach_set(a.astype(np.float32).ravel())
    img.update()


def srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def save_png(img, path):
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()


def grade_color(img, cfg, mask):
    """Optional desaturation / target mean (sRGB 0..255) so desert-orange scans read as coastal rock."""
    if not cfg.get('sat') and not cfg.get('target') and cfg.get('sat') != 0:
        return None
    a = img_np(img)
    rgb = srgb_to_lin(a[..., :3])  # 8 bit images hand back display (sRGB) values: grade in linear light
    m = mask > 0.5
    info = {}
    if cfg.get('sat') is not None:
        lum = (rgb * np.array([0.2126, 0.7152, 0.0722], np.float32)).sum(-1, keepdims=True)
        rgb = lum + (rgb - lum) * cfg['sat']
    if cfg.get('target') and m.any():
        t = srgb_to_lin(np.array(cfg['target'], np.float32) / 255.0)
        mean = rgb[m].mean(0)
        gain = t / np.maximum(mean, 1e-4)
        gain = gain * min(1.0, cfg.get('gain_max', 1.6) / float(gain.max()))  # a big gain clips the highlights
        rgb = rgb * gain
        info['gain'] = [round(float(x), 3) for x in gain]
    a[..., :3] = lin_to_srgb(rgb)
    np_img(img, a)
    return info


def build(cfg):
    name = cfg['name']
    t0 = time.time()
    reset_scene()
    src = cfg['src'] if os.path.isabs(cfg['src']) else os.path.join(ROOT, cfg['src'])
    hi = import_hi(src)
    hi_tris = sum(len(p.vertices) - 2 for p in hi.data.polygons)
    n_parts, killed = prepare_hi(hi, cfg)
    lo = make_lo(hi, cfg)
    # decimation and smoothing pull the hull in a little: put the low-poly base center back on the origin
    lo_min, lo_max = bbox(lo)
    c = (lo_min + lo_max) / 2
    T = Matrix.Translation((-float(c[0]), -float(c[1]), -float(lo_min[2])))
    transform_mesh(hi, T)
    transform_mesh(lo, T)
    lo_min, lo_max = bbox(lo)
    dims = lo_max - lo_min
    diag = float(np.linalg.norm(dims))
    ext = diag * cfg.get('cage', 0.012)
    size = cfg.get('tex', 1024)
    orm_size = cfg.get('orm_tex', size // 2)

    # bake material on the low-poly
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tgt = nt.nodes.new('ShaderNodeTexImage')
    tgt.name = 'BAKE_TARGET'
    lo.data.materials.append(mat)

    col = new_image(name + '_col', size, (0.5, 0.5, 0.5, 1), srgb=True)
    nor = new_image(name + '_nor', size, (0.5, 0.5, 1.0, 1))
    rgh = new_image(name + '_rough', orm_size, (0.8, 0.8, 0.8, 1))
    ao = new_image(name + '_ao', orm_size, (1, 1, 1, 1))
    bake_pass(hi, lo, col, 'DIFFUSE', ext, samples=8, pass_filter={'COLOR'})
    bake_pass(hi, lo, nor, 'NORMAL', ext, samples=8)
    bake_pass(hi, lo, rgh, 'ROUGHNESS', ext, samples=4)
    bake_pass(hi, lo, ao, 'AO', ext, samples=cfg.get('ao_samples', 48))

    # coverage mask from the normal bake (unbaked texels keep the exact clear color)
    n_a = img_np(nor)
    mask = (np.abs(n_a[..., :3] - np.array([0.5, 0.5, 1.0], np.float32)).sum(-1) > 1e-4).astype(np.float32)
    grade = grade_color(col, cfg, mask if mask.sum() > 100 else np.ones_like(mask))

    # pack occlusion / roughness / metallic the way glTF wants it
    r_a = img_np(rgh)[..., 0]
    if cfg.get('rough_force') is not None:
        r_a = np.full_like(r_a, cfg['rough_force'])
    if cfg.get('rough_min') is not None:
        r_a = np.maximum(r_a, cfg['rough_min'])
    a_a = img_np(ao)[..., 0]
    a_a = np.clip(a_a ** cfg.get('ao_gamma', 1.0), 0, 1)
    orm = new_image(name + '_orm', orm_size, (1, 1, 0, 1))
    o = np.zeros((orm_size, orm_size, 4), np.float32)
    o[..., 0] = a_a
    o[..., 1] = r_a
    o[..., 2] = 0.0
    o[..., 3] = 1.0
    np_img(orm, o)

    os.makedirs(BAKED, exist_ok=True)
    for img, suffix in ((col, 'col'), (nor, 'nor'), (orm, 'orm')):
        save_png(img, os.path.join(BAKED, '%s_%s.png' % (name, suffix)))
        img.pack()

    # final material
    nt.nodes.remove(tgt)
    tc = nt.nodes.new('ShaderNodeTexImage'); tc.image = col
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = nor
    to = nt.nodes.new('ShaderNodeTexImage'); to.image = orm
    nm = nt.nodes.new('ShaderNodeNormalMap')
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tc.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    nt.links.new(to.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])

    bpy.data.objects.remove(hi, do_unlink=True)
    select_only([lo])
    out = os.path.join(BAKED, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_tangents=True, export_normals=True, export_texcoords=True,
                              export_materials='EXPORT', export_animations=False, export_cameras=False,
                              export_lights=False, export_extras=False)
    tris = len(lo.data.polygons)
    info = dict(name=name, tris=tris, verts=len(lo.data.vertices), hi_tris=hi_tris,
                dims_m=[round(float(dims[0]), 4), round(float(dims[2]), 4), round(float(dims[1]), 4)],
                dims_note='width (X), height (Y up), depth (Z) in glTF space', tex=size, orm_tex=orm_size,
                parts_in_scan=n_parts, faces_dropped=killed, cut_frac=cfg.get('_cut_frac'), dark_faces_dropped=cfg.get('_dropped_dark'), uv_seam_edges=cfg.get('_seams'), coverage=round(float(mask.mean()), 3),
                grade=grade, seconds=round(time.time() - t0, 1))
    log(name, json.dumps(info))
    if DO_RENDER:
        render_check(lo, name)
    return info


def render_check(obj, name):
    sc = bpy.context.scene
    lo_, hi_ = bbox(obj)
    c = (lo_ + hi_) / 2
    r = float(np.linalg.norm(hi_ - lo_)) / 2
    # ground
    bpy.ops.mesh.primitive_plane_add(size=r * 40, location=(0, 0, 0))
    g = bpy.context.view_layer.objects.active
    gm = bpy.data.materials.new('ground')
    gm.use_nodes = True
    b = next(n for n in gm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (0.55, 0.50, 0.42, 1)
    b.inputs['Roughness'].default_value = 0.9
    g.data.materials.append(gm)
    # sun and sky
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 2.6
    sun.angle = math.radians(2)
    so = bpy.data.objects.new('sun', sun)
    sc.collection.objects.link(so)
    so.rotation_euler = Euler((math.radians(52), 0, math.radians(35)), 'XYZ')
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.62, 0.74, 0.92, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6
    sc.world = w
    cam = bpy.data.cameras.new('cam')
    cam.lens = 70
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    d = Vector((0.9, -1.25, 0.72)).normalized()
    dist = r / math.tan(math.radians(9.5))
    co.location = Vector((float(c[0]), float(c[1]), float(c[2]))) + d * dist
    look = Vector((float(c[0]), float(c[1]), float(c[2]))) - co.location
    co.rotation_euler = look.to_track_quat('-Z', 'Y').to_euler()
    cam.clip_start = dist * 0.01
    cam.clip_end = dist * 10
    sc.camera = co
    sc.render.resolution_x = 512
    sc.render.resolution_y = 512
    sc.cycles.samples = 40
    sc.cycles.use_denoising = True
    sc.render.image_settings.file_format = 'PNG'
    sc.view_settings.view_transform = 'Standard'
    os.makedirs(RENDERS, exist_ok=True)
    sc.render.filepath = os.path.join(RENDERS, name + '.png')
    t = time.time()
    bpy.ops.render.render(write_still=True)
    log('   render', round(time.time() - t, 1), 's')


def main():
    cfgs = json.load(open(CFG))['models']
    rep_path = os.path.join(BAKED, 'report.json')
    os.makedirs(BAKED, exist_ok=True)
    report = json.load(open(rep_path)) if os.path.exists(rep_path) else {}
    for cfg in cfgs:
        if ONLY and cfg['name'] not in ONLY:
            continue
        if cfg.get('skip') and not ONLY:
            continue
        try:
            report[cfg['name']] = build(cfg)
        except Exception as e:
            import traceback
            traceback.print_exc()
            log('FAILED', cfg['name'], e)
            report[cfg['name']] = dict(name=cfg['name'], error=str(e))
        json.dump(report, open(rep_path, 'w'), indent=1)


main()
