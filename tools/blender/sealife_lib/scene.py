"""Blender side of the sea-life build: mesh objects, atlas material, check renders, glTF export."""
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector


def log(*a):
    print('[sealife]', *a, flush=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    return sc


def save_image(name, arr, path, colorspace='sRGB'):
    arr = np.clip(arr, 0.0, 1.0).astype(np.float32)
    h, w = arr.shape[:2]
    arr = np.concatenate([arr, np.ones((h, w, 1), dtype=np.float32)], axis=2)
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.flipud(arr).ravel())
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    return img


def gltf_output_group():
    g = bpy.data.node_groups.get('glTF Material Output')
    if g is None:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        g.nodes.new('NodeGroupInput')
    return g


def make_material(name, img_base, img_normal, img_orm):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    tb = nt.nodes.new('ShaderNodeTexImage')
    tb.image = img_base
    nt.links.new(tb.outputs['Color'], bsdf.inputs['Base Color'])
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = img_normal
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    to = nt.nodes.new('ShaderNodeTexImage')
    to.image = img_orm
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(to.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    grp = nt.nodes.new('ShaderNodeGroup')
    grp.node_tree = gltf_output_group()
    nt.links.new(sep.outputs['Red'], grp.inputs['Occlusion'])
    mat.use_backface_culling = False          # thin fins are single sheets: the material is double sided
    return mat


def weights_material():
    mat = bpy.data.materials.new('sealife_weights')
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    at = nt.nodes.new('ShaderNodeAttribute')
    at.attribute_name = 'Col'
    nt.links.new(at.outputs['Color'], em.inputs['Color'])
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    mat.use_backface_culling = False
    return mat


def make_object(an, mat):
    P, C, F, UV = an.arrays()
    me = bpy.data.meshes.new(an.name)
    me.from_pydata(P.tolist(), [], F)
    uvl = me.uv_layers.new(name='UVMap')
    uvl.data.foreach_set('uv', np.array([c for f in UV for uv in f for c in uv], dtype=np.float32))
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', np.concatenate([C, np.ones((len(C), 1))], axis=1).astype(np.float32).ravel())
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=an.L * 1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    if me.validate(verbose=False):
        log('WARNING: mesh', an.name, 'needed validation fixes')
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.color_attributes.active_color = me.color_attributes['Col']
    me.color_attributes.render_color_index = 0
    me.update()
    ob = bpy.data.objects.new(an.name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(mat)
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    return ob, tris


# ----------------------------------------------------------------------------------------------- renders
def setup_render(res, samples):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = (d.type == 'METAL')
        sc.cycles.device = 'GPU'
    except Exception as e:
        log('GPU setup failed, CPU render:', e)
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.use_persistent_data = True
    sc.view_settings.view_transform = 'Standard'
    sc.render.film_transparent = False


def setup_world(flat=None):
    """Underwater-like backdrop: blue-green gradient, brighter overhead (it is also the soft top light)."""
    sc = bpy.context.scene
    w = sc.world or bpy.data.worlds.new('water')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    nt.links.new(bg.outputs[0], out.inputs['Surface'])
    if flat is not None:
        bg.inputs['Color'].default_value = (*flat, 1)
        bg.inputs['Strength'].default_value = 1.0
        return
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -1.0
    mr.inputs['From Max'].default_value = 1.0
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    # what the camera sees: saturated blue-green water, lighter toward the surface
    cr = nt.nodes.new('ShaderNodeValToRGB')
    el = cr.color_ramp.elements
    el[0].position, el[0].color = 0.0, (0.004, 0.035, 0.060, 1)
    el[1].position, el[1].color = 1.0, (0.16, 0.52, 0.60, 1)
    m = cr.color_ramp.elements.new(0.5)
    m.color = (0.015, 0.150, 0.215, 1)
    nt.links.new(mr.outputs[0], cr.inputs[0])
    # what lights the animals: the same gradient, far less saturated so species colours stay readable
    cl = nt.nodes.new('ShaderNodeValToRGB')
    el = cl.color_ramp.elements
    el[0].position, el[0].color = 0.0, (0.05, 0.10, 0.13, 1)
    el[1].position, el[1].color = 1.0, (0.75, 0.92, 0.98, 1)
    m = cl.color_ramp.elements.new(0.5)
    m.color = (0.16, 0.27, 0.32, 1)
    nt.links.new(mr.outputs[0], cl.inputs[0])
    lp = nt.nodes.new('ShaderNodeLightPath')
    mx = nt.nodes.new('ShaderNodeMixRGB')
    nt.links.new(lp.outputs['Is Camera Ray'], mx.inputs['Fac'])
    nt.links.new(cl.outputs['Color'], mx.inputs['Color1'])
    nt.links.new(cr.outputs['Color'], mx.inputs['Color2'])
    nt.links.new(mx.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.0


def add_top_light(strength=3.0):
    sd = bpy.data.lights.new('top', 'SUN')
    sd.energy = strength
    sd.angle = math.radians(35)
    sd.color = (0.95, 1.0, 1.0)
    so = bpy.data.objects.new('top', sd)
    bpy.context.scene.collection.objects.link(so)
    so.rotation_euler = (math.radians(12), math.radians(-8), 0)
    return so


def lineup(objs, path, view='side', cols=4, res=(1200, 800), samples=40, top_view=(), mat_override=None, flat_bg=None,
           gap=1.12, turn=()):
    """Render `objs` in a grid, each scaled to fill its cell. view: 'side' (identification view, nose left) or
    'below' (three-quarter from below, as a turtle looking up sees them)."""
    sc = bpy.context.scene
    setup_render(res, samples)
    setup_world(flat_bg)
    lights = [o for o in sc.objects if o.type == 'LIGHT']
    if not lights and flat_bg is None:
        add_top_light()
    cam_d = bpy.data.cameras.new('cam')
    cam_d.type = 'ORTHO'
    cam = bpy.data.objects.new('cam', cam_d)
    sc.collection.objects.link(cam)
    sc.camera = cam
    if view == 'side':
        cdir = Vector((1, 0, 0))                      # camera sits on +X looking back at the animal's left side
    elif view == 'top':
        cdir = Vector((0, 0, 1))
    else:
        cdir = Vector((0.62, -0.50, -0.60)).normalized()
    cam.rotation_euler = (-cdir).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.view_layer.update()
    right = cam.matrix_world.to_3x3() @ Vector((1, 0, 0))
    up = cam.matrix_world.to_3x3() @ Vector((0, 1, 0))
    rows = int(math.ceil(len(objs) / cols))
    aspect = res[0] / res[1]
    cw, chh = 1.0, (cols / aspect) / rows
    copies = []
    for i, ob in enumerate(objs):
        r, c = divmod(i, cols)
        cp = bpy.data.objects.new(ob.name + '_view', ob.data)
        sc.collection.objects.link(cp)
        if view == 'side' and ob.name in top_view:
            cp.rotation_euler = (0, math.radians(90), 0)   # show the back to the camera
        if ob.name in turn:
            cp.rotation_euler = turn[ob.name]
        bpy.context.view_layer.update()
        # projected extents
        V = np.empty(len(ob.data.vertices) * 3)
        ob.data.vertices.foreach_get('co', V)
        M = np.array(cp.matrix_world.to_3x3())
        W = V.reshape(-1, 3) @ M.T
        pr, pu = W @ np.array(right), W @ np.array(up)
        ex, ey = float(pr.max() - pr.min()), float(pu.max() - pu.min())
        mx, my = float(pr.max() + pr.min()) * 0.5, float(pu.max() + pu.min()) * 0.5
        s = min(cw / (ex * gap), chh / (ey * gap))
        cp.scale = (s, s, s)
        cx = (c + 0.5) * cw - cols * cw / 2
        cy = (rows - 1 - r + 0.5) * chh - rows * chh / 2
        cp.location = right * (cx - mx * s) + up * (cy - my * s)
        if mat_override is not None:
            cp.data = ob.data.copy()
            cp.data.materials.clear()
            cp.data.materials.append(mat_override)
        copies.append(cp)
    hidden = [(o, o.hide_render) for o in objs]
    for o in objs:
        o.hide_render = True
    cam_d.ortho_scale = cols * cw
    cam.location = cdir * 50.0
    cam_d.clip_start, cam_d.clip_end = 0.1, 200
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for o, h in hidden:
        o.hide_render = h
    for cp in copies:
        me = cp.data
        bpy.data.objects.remove(cp)
        if mat_override is not None:
            bpy.data.meshes.remove(me)
    bpy.data.objects.remove(cam)
    log('rendered', path)


def portraits(objs, out, tag='', res=(900, 600), samples=32, views=('quarter', 'front', 'low', 'whole')):
    """Close looks the way a swimmer gets them, one picture per view: out/<name>_<view><tag>.png"""
    sc = bpy.context.scene
    setup_render(res, samples)
    setup_world(None)
    for o in [o for o in sc.objects if o.type == 'LIGHT']:
        bpy.data.objects.remove(o)
    lit = add_top_light(4.2)
    lit.data.angle = math.radians(8)
    lit.rotation_euler = (math.radians(18), math.radians(28), 0)
    cam_d = bpy.data.cameras.new('cam')
    cam_d.lens = 45
    cam = bpy.data.objects.new('cam', cam_d)
    sc.collection.objects.link(cam)
    sc.camera = cam
    for ob in objs:
        for o in objs:
            o.hide_render = o is not ob
        V = np.empty(len(ob.data.vertices) * 3)
        ob.data.vertices.foreach_get('co', V)
        V = V.reshape(-1, 3)
        L = float(V[:, 1].max() - V[:, 1].min())
        nose = Vector((0, float(V[:, 1].min()), 0))
        look = dict(quarter=(nose + Vector((0, 0.13 * L, 0)), Vector((0.62, -0.66, 0.10)), 0.62),
                    front=(nose + Vector((0, 0.10 * L, 0)), Vector((0.12, -1.0, 0.02)), 0.52),
                    low=(nose + Vector((0, 0.16 * L, 0)), Vector((0.55, -0.55, -0.42)), 0.70),
                    side=(nose + Vector((0, 0.13 * L, 0)), Vector((1.0, 0.0, 0.03)), 0.42),
                    whole=(Vector((0, 0, 0.02 * L)), Vector((0.86, -0.50, 0.20)), 1.30),
                    behind=(Vector((0, 0.05 * L, 0)), Vector((0.70, 0.72, 0.30)), 1.35))
        for v in views:
            at, d, dist = look[v]
            d = d.normalized()
            cam.location = at + d * dist * L
            cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
            cam_d.clip_start, cam_d.clip_end = 0.001, 500
            sc.render.filepath = os.path.join(out, '%s_%s%s.png' % (ob.name, v, tag))
            bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)
    bpy.data.objects.remove(lit)
    for o in objs:
        o.hide_render = True


# ----------------------------------------------------------------------------------------------- export
def export_glb(objs, path):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
              export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
              export_animations=False, export_skins=False, export_morph=False, export_cameras=False,
              export_lights=False, export_extras=False, export_image_format='AUTO')
    try:
        bpy.ops.export_scene.gltf(export_vertex_color='ACTIVE', export_all_vertex_colors=False, **kw)
    except TypeError:
        bpy.ops.export_scene.gltf(**kw)
    log('exported', path, os.path.getsize(path) // 1024, 'KB')
