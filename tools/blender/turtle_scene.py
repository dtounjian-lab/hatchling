# Blender scene helpers: Cycles setup, preview materials that mimic the game's shaders, rig assembly, renders.
import math
import os

import numpy as np

import bpy
from mathutils import Matrix, Vector

C_G2B = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], dtype=np.float64)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def setup_cycles(scene, res=(768, 768), samples=64, gpu=True, exposure=-0.85):
    scene.render.engine = 'CYCLES'
    if gpu:
        try:
            prefs = bpy.context.preferences.addons['cycles'].preferences
            prefs.compute_device_type = 'METAL'
            prefs.get_devices()
            for d in prefs.devices:
                d.use = d.type != 'CPU'
            scene.cycles.device = 'GPU'
        except Exception as e:  # noqa
            print('GPU setup failed, using CPU:', e)
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    try:
        scene.view_settings.view_transform = 'AgX'
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        try:
            scene.view_settings.view_transform = 'Filmic'
        except Exception:
            pass
    scene.view_settings.exposure = exposure


def hex_rgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c)


def g_matrix(pos=(0, 0, 0), euler=(0, 0, 0), order='XYZ', scale=(1, 1, 1)):
    """4x4 in glTF space. three.js Euler semantics: order 'YZX' means M = Ry * Rz * Rx."""
    x, y, z = euler
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    R = {'X': np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]),
         'Y': np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]),
         'Z': np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])}
    M3 = np.eye(3)
    for ax in order:
        M3 = M3 @ R[ax]
    if np.isscalar(scale):
        scale = (scale, scale, scale)
    M = np.eye(4)
    M[:3, :3] = M3 @ np.diag(scale)
    M[:3, 3] = pos
    return M


def to_blender_matrix(Mg):
    return Matrix((C_G2B @ Mg @ C_G2B.T).tolist())


def g_point(p):
    return Vector((p[0], -p[2], p[1]))


# ---------------------------------------------------------------- node helpers
class NT:
    def __init__(self, mat):
        mat.use_nodes = True
        self.t = mat.node_tree
        for n in list(self.t.nodes):
            self.t.nodes.remove(n)
        self.x = 0

    def node(self, typ, **props):
        n = self.t.nodes.new(typ)
        n.location = (self.x, 0)
        self.x += 180
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.t.links.new(a, b)

    def val(self, v):
        n = self.node('ShaderNodeValue')
        n.outputs[0].default_value = v
        return n.outputs[0]

    def rgb(self, c):
        n = self.node('ShaderNodeRGB')
        n.outputs[0].default_value = (c[0], c[1], c[2], 1)
        return n.outputs[0]

    def _in(self, sock, v):
        if hasattr(v, 'is_output') or hasattr(v, 'links'):
            self.link(v, sock)
        else:
            sock.default_value = v

    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.node('ShaderNodeMath', operation=op)
        n.use_clamp = clamp
        self._in(n.inputs[0], a)
        if b is not None:
            self._in(n.inputs[1], b)
        if c is not None:
            self._in(n.inputs[2], c)
        return n.outputs[0]

    def mix(self, fac, a, b):
        n = self.node('ShaderNodeMix', data_type='RGBA')
        n.clamp_factor = True
        self._in(n.inputs[0], fac)
        for s, v in ((n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(v, tuple):
                s.default_value = (v[0], v[1], v[2], 1)
            else:
                self.link(v, s)
        return n.outputs[2]

    def mul(self, col, f):
        n = self.node('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
        n.inputs[0].default_value = 1.0
        self._in_col(n.inputs[6], col)
        self._in_col(n.inputs[7], f)
        return n.outputs[2]

    def _in_col(self, s, v):
        if isinstance(v, tuple):
            s.default_value = (v[0], v[1], v[2], 1)
        else:
            self.link(v, s)

    def smooth(self, a, b, x):
        n = self.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        self._in(n.inputs[0], x)
        n.inputs[1].default_value = a
        n.inputs[2].default_value = b
        n.inputs[3].default_value = 0.0
        n.inputs[4].default_value = 1.0
        return n.outputs[0]

    def tex(self, path, uv=None):
        img = bpy.data.images.load(path, check_existing=True)
        img.colorspace_settings.name = 'Non-Color'
        img.alpha_mode = 'CHANNEL_PACKED'
        n = self.node('ShaderNodeTexImage', image=img)
        n.interpolation = 'Cubic'
        if uv is not None:
            self.link(uv, n.inputs[0])
        return n

    def sep(self, col):
        n = self.node('ShaderNodeSeparateColor')
        self.link(col, n.inputs[0])
        return n.outputs


def _finish(nt, color, rough, nor_tex, strength=1.0, coat=0.0, extra_bump=None, sheen=0.0):
    b = nt.node('ShaderNodeBsdfPrincipled')
    nt.link(color, b.inputs['Base Color'])
    nt._in(b.inputs['Roughness'], rough)
    try:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.12
    except Exception:
        pass
    normal = None
    if nor_tex is not None:
        nm = nt.node('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = strength
        nt.link(nor_tex.outputs['Color'], nm.inputs['Color'])
        normal = nm.outputs[0]
    if extra_bump is not None:
        bp = nt.node('ShaderNodeBump')
        bp.inputs['Strength'].default_value = 1.0
        bp.inputs['Distance'].default_value = extra_bump[1]
        nt.link(extra_bump[0], bp.inputs['Height'])
        if normal is not None:
            nt.link(normal, bp.inputs['Normal'])
        normal = bp.outputs[0]
    if normal is not None:
        nt.link(normal, b.inputs['Normal'])
    o = nt.node('ShaderNodeOutputMaterial')
    nt.link(b.outputs[0], o.inputs[0])
    return b


def sand_dust(nt, col, amount):
    """Dry sand grains sticking to her (the game does this in the shader too). World-space grains."""
    if amount <= 0:
        return col
    geo = nt.node('ShaderNodeNewGeometry')
    vor = nt.node('ShaderNodeTexVoronoi')
    vor.inputs['Scale'].default_value = 210.0
    nt.link(geo.outputs['Position'], vor.inputs['Vector'])
    n2 = nt.node('ShaderNodeTexNoise')
    n2.inputs['Scale'].default_value = 11.0
    n2.inputs['Detail'].default_value = 3.0
    nt.link(geo.outputs['Position'], n2.inputs['Vector'])
    grain = nt.math('SUBTRACT', 1.0, nt.smooth(0.20, 0.30, vor.outputs['Distance']))
    dens = nt.smooth(0.50, 0.68, n2.outputs[0])
    m = nt.math('MULTIPLY', nt.math('MULTIPLY', grain, dens), amount)
    sandc = nt.mix(nt.sep(vor.outputs['Color'])[0], (0.36, 0.29, 0.20), (0.66, 0.57, 0.43))
    return nt.mix(m, col, sandc)


def shell_material(name, tex_dir, part, cols, young, pattern=1, dust=0.0, wet=0.0):
    """cols: dict shellA, shellB, plastron (linear rgb). Follows the game's shell shader (turtleModel.js) closely
    enough to judge shape and pattern: seam mask split into groove and skirt, pale hatchling margins, the shaded
    underside of the rim. Weathering, algae and barnacles are left out."""
    mat = bpy.data.materials.new(name)
    nt = NT(mat)
    A, B, C = cols['shellA'], cols['shellB'], cols['plastron']
    mature = 1.0 - young
    leather = pattern == 2
    nor = nt.tex(os.path.join(tex_dir, part + '_nor.webp'))
    msk = nt.tex(os.path.join(tex_dir, part + '_msk.webp'))
    r, g, b = nt.sep(msk.outputs['Color'])[:3]
    uvp = nt.node('ShaderNodeUVMap', uv_map='UVParam')
    sp = nt.node('ShaderNodeSeparateXYZ')
    nt.link(uvp.outputs[0], sp.inputs[0])
    ring = nt.math('MULTIPLY', sp.outputs[0], 3.0)        # TEXCOORD_1.x stores ring / 3
    core = nt.smooth(0.38, 0.95, r)
    skirt = nt.smooth(0.03, 0.35, r)
    k_plate = {0: 0.55, 1: 0.5, 2: 0.6, 3: 0.9, 4: 0.3}.get(pattern, 0.5)
    if leather:
        col = nt.mix(nt.math('MULTIPLY', nt.smooth(0.5, 0.8, g), 0.5 * mature), nt.rgb(A), nt.rgb(B))
    else:
        gp = nt.smooth(0.12, 0.88, g) if pattern in (0, 3) else g
        col = nt.mix(nt.math('MULTIPLY', gp, k_plate * (1.0 - 0.45 * young)), nt.rgb(A), nt.rgb(B))
    if pattern in (0, 3):
        seam_col = nt.mix(0.6, col, tuple(v * 1.1 for v in B))
    elif leather:
        seam_col = nt.rgb(tuple(v * 0.8 for v in A))
    else:
        seam_col = nt.mul(col, (0.5, 0.5, 0.5))
    col = nt.mix(nt.math('MULTIPLY', core, (0.3 if leather else 0.6) * mature), col, seam_col)
    pale = lerp3(B, C, 0.4)
    if not leather:
        col = nt.mix(nt.math('MULTIPLY', nt.math('ADD', nt.math('MULTIPLY', skirt, 0.22), nt.math('MULTIPLY', core, 0.08)),
                             young), col, tuple(min(1.0, v * 1.2) for v in B))
        trim = nt.math('MULTIPLY', nt.smooth(0.86, 0.99, ring), nt.math('SUBTRACT', 1.0, nt.smooth(0.995, 1.08, ring)))
        col = nt.mix(nt.math('MULTIPLY', trim, young * 0.35), col, pale)
    else:
        col = nt.mix(nt.math('MULTIPLY', msk.outputs['Alpha'], 0.25 + 0.6 * young), col, B)
    under = nt.mix(nt.math('MULTIPLY', core, 0.5), nt.rgb(C), tuple(v * 0.6 for v in C))
    col = nt.mix(nt.smooth(1.03, 1.7, ring), col, under)
    shade = nt.math('MULTIPLY', nt.smooth(1.0, 1.1, ring), nt.math('SUBTRACT', 1.0, nt.smooth(1.2, 1.6, ring)))
    col = nt.mix(nt.math('MULTIPLY', shade, 0.3), col, (0.0, 0.0, 0.0))
    col = sand_dust(nt, col, dust * 0.5)
    col = nt.mul(col, nt.mix(0.5, (1, 1, 1), nt.mix(1.0, (1, 1, 1), b)))
    _finish(nt, col, 0.68 + 0.14 * mature - 0.15 * wet, nor, coat=0.26 * wet)
    return mat


def skin_material(name, tex_dir, part, cols, young, kind='head', dust=0.0, wet=0.0, leather=False):
    """cols: skinA, skinB. kind: head | flipper | body. A channel: beak on heads, pale edge on flippers."""
    mat = bpy.data.materials.new(name)
    nt = NT(mat)
    A, B = cols['skinA'], cols['skinB']
    nor = nt.tex(os.path.join(tex_dir, part + '_nor.webp'))
    msk = nt.tex(os.path.join(tex_dir, part + '_msk.webp'))
    r, g, b = nt.sep(msk.outputs['Color'])[:3]
    a = msk.outputs['Alpha']
    mature = 1.0 - young
    core = nt.smooth(0.38, 0.95, r)
    skirt = nt.smooth(0.03, 0.35, r)
    lo, hi = 0.8 - 0.08 * mature, 1.2 + 0.08 * mature
    col = nt.mul(nt.rgb(A), nt.mix(g, (lo, lo, lo), (hi, hi, hi)))
    margin = nt.math('ADD', nt.math('MULTIPLY', skirt, 0.24 * mature), nt.math('MULTIPLY', core, 0.1 * mature))
    col = nt.mix(margin, col, tuple(lerp3(A, B, 0.5)))
    col = nt.mix(nt.math('MULTIPLY', core, 0.16 * young), col, tuple(v * 0.75 for v in A))
    if leather:
        col = nt.mix(nt.math('MULTIPLY', nt.smooth(0.80, 0.86, g), 0.55), nt.rgb(A), tuple(v * 0.85 for v in B))
    # pale underside (object space: Blender Z is up)
    tc = nt.node('ShaderNodeTexCoord')
    sp = nt.node('ShaderNodeSeparateXYZ')
    nt.link(tc.outputs['Object'], sp.inputs[0])
    lo, hi = (-0.62, -0.24) if kind == 'head' else (-0.4, 0.02)
    under = nt.math('SUBTRACT', 1.0, nt.smooth(lo, hi, sp.outputs[2]))
    pale = nt.mix(nt.math('MULTIPLY', core, 0.4), tuple(v * 0.96 for v in B), tuple(lerp3(B, A, 0.45)))
    col = nt.mix(nt.math('MULTIPLY', under, 0.92), col, pale)
    if kind == 'body':
        col = nt.mix(0.45, col, pale)
    if kind == 'head':
        horn = tuple(v * 1.1 for v in lerp3(A, (0.42, 0.36, 0.27), 0.14 + 0.31 * mature))
        col = nt.mix(nt.math('MULTIPLY', a, 0.85), col, horn)
    if kind == 'flipper':
        edge = tuple(lerp3(B, (0.9, 0.9, 0.9), 0.25 + 0.15 * mature))
        col = nt.mix(nt.math('MULTIPLY', a, 0.2 + 0.42 * young), col, edge)
    col = sand_dust(nt, col, dust * 0.5)
    col = nt.mul(col, nt.mix(0.5, (1, 1, 1), nt.mix(1.0, (1, 1, 1), b)))
    _finish(nt, col, 0.68 + 0.1 * mature - 0.2 * wet, nor, strength=0.35 if leather else 1.0, coat=0.2 * wet)
    return mat


def lerp3(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def eye_material(name='eye'):
    mat = bpy.data.materials.new(name)
    nt = NT(mat)
    b = nt.node('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (0.010, 0.007, 0.005, 1)
    b.inputs['Roughness'].default_value = 0.12
    try:
        b.inputs['Coat Weight'].default_value = 1.0
        b.inputs['Coat Roughness'].default_value = 0.04
    except Exception:
        pass
    o = nt.node('ShaderNodeOutputMaterial')
    nt.link(b.outputs[0], o.inputs[0])
    return mat


def clay_material(name='clay', color=(0.55, 0.5, 0.45), nor_path=None):
    mat = bpy.data.materials.new(name)
    nt = NT(mat)
    nor = None
    if nor_path:
        nor = nt.tex(nor_path)
    _finish(nt, nt.rgb(color), 0.6, nor)
    return mat


def view_material(name, path, channel):
    """Unlit view of one mask channel (r,g,b,a) or the normal map colours ('n')."""
    mat = bpy.data.materials.new(name)
    nt = NT(mat)
    t = nt.tex(path)
    if channel == 'n':
        src = t.outputs['Color']
    elif channel == 'a':
        src = t.outputs['Alpha']
    else:
        src = nt.sep(t.outputs['Color'])['rgb'.index(channel)]
    e = nt.node('ShaderNodeEmission')
    nt.link(src, e.inputs[0])
    o = nt.node('ShaderNodeOutputMaterial')
    nt.link(e.outputs[0], o.inputs[0])
    return mat


# ---------------------------------------------------------------- world, ground, camera
def make_world(scene, sun_elev=38.0, sun_az=140.0, strength=1.0, sun_strength=4.2):
    w = bpy.data.worlds.new('world')
    scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    bg = nt.nodes.new('ShaderNodeBackground')
    out = nt.nodes.new('ShaderNodeOutputWorld')
    sky = nt.nodes.new('ShaderNodeTexSky')
    ok = False
    for typ in ('MULTIPLE_SCATTERING', 'SINGLE_SCATTERING', 'NISHITA', 'HOSEK_WILKIE'):
        try:
            sky.sky_type = typ
            ok = True
            break
        except Exception:
            continue
    try:
        sky.sun_elevation = math.radians(sun_elev)
        sky.sun_rotation = math.radians(sun_az)
        sky.sun_disc = False
    except Exception:
        pass
    nt.links.new(sky.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 0.17 * strength
    nt.links.new(bg.outputs[0], out.inputs[0])
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = sun_strength
    sun.angle = math.radians(1.2)
    sun.color = (1.0, 0.95, 0.86)
    so = bpy.data.objects.new('sun', sun)
    scene.collection.objects.link(so)
    el, az = math.radians(sun_elev), math.radians(sun_az)
    d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))  # direction TO the sun
    so.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    return w


def make_ground(scene, y=0.0, size=30.0, grain=1.0, color=(0.58, 0.44, 0.28)):
    me = bpy.data.meshes.new('ground')
    s = size
    me.from_pydata([(-s, -s, y), (s, -s, y), (s, s, y), (-s, s, y)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new('ground', me)
    scene.collection.objects.link(ob)
    mat = bpy.data.materials.new('sand')
    nt = NT(mat)
    tc = nt.node('ShaderNodeTexCoord')
    n1 = nt.node('ShaderNodeTexNoise')
    n1.inputs['Scale'].default_value = 420.0 / grain
    n1.inputs['Detail'].default_value = 3.0
    nt.link(tc.outputs['Object'], n1.inputs['Vector'])
    n2 = nt.node('ShaderNodeTexNoise')
    n2.inputs['Scale'].default_value = 6.0 / grain
    n2.inputs['Detail'].default_value = 4.0
    nt.link(tc.outputs['Object'], n2.inputs['Vector'])
    vor = nt.node('ShaderNodeTexVoronoi')
    vor.inputs['Scale'].default_value = 900.0 / grain
    nt.link(tc.outputs['Object'], vor.inputs['Vector'])
    col = nt.mix(n1.outputs[0], tuple(v * 0.72 for v in color), tuple(min(1, v * 1.25) for v in color))
    col = nt.mix(nt.math('MULTIPLY', nt.smooth(0.0, 0.25, vor.outputs['Distance']), 0.35), col, tuple(v * 1.2 for v in color))
    hgt = nt.math('ADD', nt.math('MULTIPLY', n1.outputs[0], 0.4), nt.math('ADD', nt.math('MULTIPLY', n2.outputs[0], 2.0),
                  nt.math('MULTIPLY', vor.outputs['Distance'], 0.5)))
    _finish(nt, col, 0.9, None, extra_bump=(hgt, 0.004 * grain))
    me.materials.append(mat)
    return ob


def add_camera(scene, loc_g, target_g, lens=50.0, dof=None):
    cam = bpy.data.cameras.new('cam')
    cam.lens = lens
    cam.clip_start = 0.005
    cam.clip_end = 200
    ob = bpy.data.objects.new('cam', cam)
    scene.collection.objects.link(ob)
    ob.location = g_point(loc_g)
    d = g_point(target_g) - ob.location
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    if dof:
        cam.dof.use_dof = True
        cam.dof.focus_distance = d.length
        cam.dof.aperture_fstop = dof
    scene.camera = ob
    return ob


def render(scene, path):
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path
