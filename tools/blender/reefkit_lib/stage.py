"""Check-render stage: sandy bottom, blue-green water light, slight fog, preview materials."""
import math
import os

import bpy
import numpy as np
from mathutils import Vector

WATER = (0.045, 0.30, 0.34)


def setup_cycles(samples=48):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        sc.cycles.device = "GPU"
    except Exception as e:
        print("GPU setup failed:", e)
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    sc.cycles.max_bounces = 6
    sc.cycles.transparent_max_bounces = 24
    sc.cycles.volume_bounces = 0
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    for vt in ("AgX", "Filmic", "Standard"):
        try:
            sc.view_settings.view_transform = vt
            break
        except Exception:
            continue
    try:
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    return sc


def _new_mat(name):
    mat = bpy.data.materials.get(name)
    if mat is not None:
        bpy.data.materials.remove(mat)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    return mat, nt


def make_world(strength=2.0, top=(0.50, 0.82, 0.88), deep=WATER):
    sc = bpy.context.scene
    world = bpy.data.worlds.new("reef_world")
    world.use_nodes = True
    nt = world.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (deep[0] * 0.8, deep[1] * 0.8, deep[2] * 0.8, 1)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (top[0], top[1], top[2], 1)
    e = ramp.color_ramp.elements.new(0.25)
    e.color = (deep[0], deep[1], deep[2], 1)
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = strength
    nt.links.new(bg.outputs[0], out.inputs["Surface"])
    sc.world = world
    return world, bg, ramp


def make_sun(strength=7.0):
    sun = bpy.data.lights.new("reef_sun", "SUN")
    sun.energy = strength
    sun.color = (1.0, 1.0, 0.94)
    sun.angle = math.radians(18)
    so = bpy.data.objects.new("reef_sun", sun)
    bpy.context.scene.collection.objects.link(so)
    d = Vector((0.25, -0.35, 1.0)).normalized()
    so.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    return so


def make_sand(size=60.0):
    me = bpy.data.meshes.new("reef_sand")
    s = size / 2
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new("reef_sand", me)
    bpy.context.scene.collection.objects.link(ob)
    mat, nt = _new_mat("reef_sand")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs[0], out.inputs["Surface"])
    tc = nt.nodes.new("ShaderNodeTexCoord")

    def noise(scale, detail=2.0):
        n = nt.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        nt.links.new(tc.outputs["Object"], n.inputs["Vector"])
        return n

    grain = noise(900.0, 1.0)
    mott = noise(3.0, 3.0)
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[0].color = (0.50, 0.47, 0.40, 1)
    ramp.color_ramp.elements[1].position = 0.7
    ramp.color_ramp.elements[1].color = (0.72, 0.69, 0.60, 1)
    mixn = nt.nodes.new("ShaderNodeMath")
    mixn.operation = "MULTIPLY_ADD"
    mixn.inputs[1].default_value = 0.6
    nt.links.new(mott.outputs["Fac"], mixn.inputs[0])
    nt.links.new(grain.outputs["Fac"], mixn.inputs[2])
    sc = nt.nodes.new("ShaderNodeMath")
    sc.operation = "MULTIPLY"
    sc.inputs[1].default_value = 0.62
    nt.links.new(mixn.outputs[0], sc.inputs[0])
    nt.links.new(sc.outputs[0], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.9
    # ripple marks
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.inputs["Scale"].default_value = 3.0
    wave.inputs["Distortion"].default_value = 2.2
    wave.inputs["Detail"].default_value = 1.5
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])
    add = nt.nodes.new("ShaderNodeMath")
    add.operation = "MULTIPLY_ADD"
    add.inputs[1].default_value = 0.2
    nt.links.new(grain.outputs["Fac"], add.inputs[0])
    nt.links.new(wave.outputs["Fac"], add.inputs[2])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.6
    bump.inputs["Distance"].default_value = 0.012
    nt.links.new(add.outputs[0], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    me.materials.append(mat)
    return ob


def make_fog(density=0.018, size=80.0):
    bpy.ops.mesh.primitive_cube_add(size=size, location=(0, 0, size / 2 - 1.0))
    ob = bpy.context.active_object
    ob.name = "reef_fog"
    mat, nt = _new_mat("reef_fog")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Color"].default_value = (0.22, 0.62, 0.60, 1)
    vol.inputs["Density"].default_value = density
    vol.inputs["Anisotropy"].default_value = 0.6
    nt.links.new(vol.outputs[0], out.inputs["Volume"])
    ob.data.materials.append(mat)
    ob["vol"] = vol.name
    return ob


# --------------------------------------------------------------------------- preview materials

def preview_translucent(name, paths, film=False):
    """Stand-in for the game's translucent shader: opacity from pigment alpha, wall thickness (vertex A) and a rim."""
    mat, nt = _new_mat(name)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    im = bpy.data.images.load(paths["color"], check_existing=True)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = im
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.35 if not film else 0.25
    nm = nt.nodes.new("ShaderNodeTexImage")
    nm.image = bpy.data.images.load(paths["normal"], check_existing=True)
    nm.image.colorspace_settings.name = "Non-Color"
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(nm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], lw.inputs["Normal"])
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.25 if not film else 0.18
    trl = nt.nodes.new("ShaderNodeBsdfTranslucent")
    nt.links.new(tex.outputs["Color"], trl.inputs["Color"])
    mx = nt.nodes.new("ShaderNodeMixShader")
    mx.inputs[0].default_value = 0.45
    nt.links.new(bsdf.outputs[0], mx.inputs[1])
    nt.links.new(trl.outputs[0], mx.inputs[2])
    # glow: B * color, weak
    em = nt.nodes.new("ShaderNodeEmission")
    sepc = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(vc.outputs["Color"], sepc.inputs["Color"])
    nt.links.new(tex.outputs["Color"], em.inputs["Color"])
    emul = nt.nodes.new("ShaderNodeMath")
    emul.operation = "MULTIPLY"
    emul.inputs[1].default_value = 0.25 if not film else 0.0
    nt.links.new(sepc.outputs["Blue"], emul.inputs[0])
    nt.links.new(emul.outputs[0], em.inputs["Strength"])
    add = nt.nodes.new("ShaderNodeAddShader")
    nt.links.new(mx.outputs[0], add.inputs[0])
    nt.links.new(em.outputs[0], add.inputs[1])
    # opacity = clamp(texA + rim * (0.25 + 0.45 * A))
    rimk = nt.nodes.new("ShaderNodeMath")
    rimk.operation = "MULTIPLY_ADD"
    rimk.inputs[1].default_value = 0.45
    rimk.inputs[2].default_value = 0.22
    nt.links.new(vc.outputs["Alpha"], rimk.inputs[0])
    rim = nt.nodes.new("ShaderNodeMath")
    rim.operation = "MULTIPLY"
    nt.links.new(lw.outputs["Facing"], rim.inputs[0])
    nt.links.new(rimk.outputs[0], rim.inputs[1])
    op = nt.nodes.new("ShaderNodeMath")
    op.operation = "ADD"
    op.use_clamp = True
    nt.links.new(tex.outputs["Alpha"], op.inputs[0])
    nt.links.new(rim.outputs[0], op.inputs[1])
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    fin = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(op.outputs[0], fin.inputs[0])
    nt.links.new(tr.outputs[0], fin.inputs[1])
    nt.links.new(add.outputs[0], fin.inputs[2])
    nt.links.new(fin.outputs[0], out.inputs["Surface"])
    return mat


def preview_cutout(name, paths, translucency=0.35):
    """Alpha tested leaf material with some back light, as the game should fake for thin leaves."""
    mat, nt = _new_mat(name)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(paths["color"], check_existing=True)
    nm = nt.nodes.new("ShaderNodeTexImage")
    nm.image = bpy.data.images.load(paths["normal"], check_existing=True)
    nm.image.colorspace_settings.name = "Non-Color"
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(nm.outputs["Color"], nmap.inputs["Color"])
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.55
    trl = nt.nodes.new("ShaderNodeBsdfTranslucent")
    nt.links.new(tex.outputs["Color"], trl.inputs["Color"])
    mx = nt.nodes.new("ShaderNodeMixShader")
    mx.inputs[0].default_value = translucency
    nt.links.new(bsdf.outputs[0], mx.inputs[1])
    nt.links.new(trl.outputs[0], mx.inputs[2])
    cut = nt.nodes.new("ShaderNodeMath")
    cut.operation = "GREATER_THAN"
    cut.inputs[1].default_value = 0.5
    nt.links.new(tex.outputs["Alpha"], cut.inputs[0])
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    fin = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(cut.outputs[0], fin.inputs[0])
    nt.links.new(tr.outputs[0], fin.inputs[1])
    nt.links.new(mx.outputs[0], fin.inputs[2])
    nt.links.new(fin.outputs[0], out.inputs["Surface"])
    return mat


def weights_material(channel="rgb", paths=None, cutout=False):
    name = "reef_weights_%s%s" % (channel, ("_" + os.path.basename(paths["color"])) if (paths and cutout) else "")
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat, nt = _new_mat(name)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(vc.outputs["Color" if channel == "rgb" else "Alpha"], em.inputs["Color"])
    last = em
    if cutout and paths:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(paths["color"], check_existing=True)
        cut = nt.nodes.new("ShaderNodeMath")
        cut.operation = "GREATER_THAN"
        cut.inputs[1].default_value = 0.3
        nt.links.new(tex.outputs["Alpha"], cut.inputs[0])
        tr = nt.nodes.new("ShaderNodeBsdfTransparent")
        fin = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(cut.outputs[0], fin.inputs[0])
        nt.links.new(tr.outputs[0], fin.inputs[1])
        nt.links.new(em.outputs[0], fin.inputs[2])
        last = fin
    nt.links.new(last.outputs[0], out.inputs["Surface"])
    return mat


# --------------------------------------------------------------------------- stage

class Stage:
    def __init__(self, items, out_dir, samples=48):
        self.items = items  # name -> Item with .obj, .export_mat, .preview_mat
        self.out_dir = out_dir
        self.scene = setup_cycles(samples)
        self.samples = samples
        self.world, self.bg, self.ramp = make_world()
        self.sun = make_sun()
        self.sand = make_sand()
        self.fog = make_fog()
        cam = bpy.data.cameras.new("reef_cam")
        self.cam = bpy.data.objects.new("reef_cam", cam)
        self.scene.collection.objects.link(self.cam)
        self.scene.camera = self.cam
        cam.clip_start = 0.005
        cam.clip_end = 300.0
        self.extra = []

    def clear(self):
        for it in self.items.values():
            o = it.obj
            o.hide_render = True
            o.location = (0, 0, 0)
            o.rotation_euler = (0, 0, 0)
            o.scale = (1, 1, 1)
            o.data.materials[0] = it.preview_mat
        for o in self.extra:
            bpy.data.objects.remove(o, do_unlink=True)
        self.extra = []
        self.sand.hide_render = False
        self.fog.hide_render = False
        self.sun.hide_render = False
        self.bg.inputs["Strength"].default_value = 2.0
        self.scene.cycles.samples = self.samples

    def set_fog(self, density):
        nt = self.fog.data.materials[0].node_tree
        nt.nodes[self.fog["vol"]].inputs["Density"].default_value = density

    def put(self, name, x=0.0, y=0.0, z=0.0, rz=0.0, scale=1.0, rx=0.0):
        o = self.items[name].obj
        o.hide_render = False
        o.location = (x, y, z)
        o.rotation_euler = (math.radians(rx), 0, math.radians(rz))
        o.scale = (scale, scale, scale)
        return o

    def clone(self, name, x, y, z=0.0, rz=0.0, scale=1.0):
        src = self.items[name].obj
        o = bpy.data.objects.new(src.name + "_i", src.data)
        self.scene.collection.objects.link(o)
        o.location = (x, y, z)
        o.rotation_euler = (0, 0, math.radians(rz))
        o.scale = (scale, scale, scale)
        self.extra.append(o)
        return o

    def look(self, eye, target, lens=35.0):
        self.cam.location = eye
        d = Vector(target) - Vector(eye)
        self.cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        self.cam.data.type = "PERSP"
        self.cam.data.lens = lens

    def render(self, name, res=(768, 512), exposure=0.0):
        self.scene.view_settings.exposure = exposure
        self.scene.render.resolution_x, self.scene.render.resolution_y = res
        self.scene.render.resolution_percentage = 100
        path = os.path.join(self.out_dir, name + ".png")
        self.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        print("[render]", path)
        return path

    # ------------------------------------------------------------- layouts

    def lineup(self, name, names, cols=None, cell=0.5, res_w=1152, float_z=None, weights=None, lens=60.0,
               elev=27.0, norm=True, exposure=0.0, rz=20.0):
        """Items side by side, each scaled to fill a cell (norm) so small and large things can be judged together."""
        names = [n for n in names if n in self.items]
        if not names:
            return
        self.clear()
        cols = cols or min(len(names), 7)
        rows = int(math.ceil(len(names) / cols))
        for i, n in enumerate(names):
            r, c = divmod(i, cols)
            it = self.items[n]
            d = it.dims
            s = min(cell * 0.82 / max(float(max(d[0], d[1])), 1e-6), cell * 1.05 / max(float(d[2]), 1e-6)) if norm else 1.0
            lo, hi = it.part.bounds()
            cx, cy = (lo[0] + hi[0]) / 2 * s, (lo[1] + hi[1]) / 2 * s
            z = 0.0
            if it.origin != "base":
                z = (float_z if float_z is not None else cell * 0.62) - (lo[2] + hi[2]) / 2 * s
            x = (c - (cols - 1) / 2) * cell
            y = -(r - (rows - 1) / 2) * cell * 2.3
            o = self.put(n, x - cx, y - cy, z, rz=0.0, scale=s)
            if weights:
                o.data.materials[0] = weights_material(weights, it.paths, it.treat != "opaque")
        w = cols * cell * 1.05
        e = math.radians(elev)
        fov = 2 * math.atan(18.0 / lens)
        dist = (w / 2) / math.tan(fov / 2)
        tgt = (0, 0, cell * 0.5)
        eye = (0, -dist * math.cos(e), tgt[2] + dist * math.sin(e))
        self.look(eye, tgt, lens)
        h_view = (rows - 1) * cell * 2.3 * math.sin(e) + cell * 1.5
        res_h = int(res_w * min(1.5, max(0.3, h_view / w)))
        self.cam.data.type = "ORTHO"
        self.cam.data.ortho_scale = max(w, h_view * res_w / res_h)
        self.set_fog(0.05 / dist)
        if weights:
            self.sand.hide_render = True
            self.fog.hide_render = True
            self.sun.hide_render = True
            self.bg.inputs["Strength"].default_value = 0.02
            self.scene.cycles.samples = 12
        return self.render(name, (res_w, res_h), exposure)

    def spin(self, name, item, res_w=1152, elev=22.0):
        """Four copies turned 0, 90, 180 and 270 degrees, plus one seen from above: for checking a shape all round."""
        if item not in self.items:
            return
        self.clear()
        it = self.items[item]
        d = it.dims
        lo, hi = it.part.bounds()
        cell = float(max(d[0], d[1])) * 1.25
        zz = 0.0 if it.origin == "base" else cell * 0.6 - (lo[2] + hi[2]) / 2
        cx, cy = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2
        for k in range(4):
            a = math.radians(90 * k)
            x = (k - 2.0) * cell
            ox = cx * math.cos(a) - cy * math.sin(a)
            oy = cx * math.sin(a) + cy * math.cos(a)
            if k == 0:
                self.put(item, x - ox, -oy, zz, rz=0)
            else:
                self.clone(item, x - ox, -oy, zz, rz=90 * k)
        o = self.clone(item, 2.0 * cell - cx, -cy * 0.0, zz + 0.0, rz=0)
        o.rotation_euler = (math.radians(90 - elev), 0, 0)          # tipped toward the camera: a top view
        o.location = (2.0 * cell - cx, 0, cell * 0.5 if it.origin == "base" else zz)
        w = cell * 5.1
        e = math.radians(elev)
        tgt = (0, 0, float(d[2]) * 0.5 if it.origin == "base" else cell * 0.6)
        dist = 6.0 * max(1.0, w)
        self.look((0, -dist * math.cos(e), tgt[2] + dist * math.sin(e)), tgt, 50.0)
        self.cam.data.type = "ORTHO"
        self.cam.data.ortho_scale = w
        self.set_fog(0.004 / max(w, 0.2))
        return self.render(name, (res_w, int(res_w * 0.3)))

    def close(self, name, item, dist=0.30, az=25.0, height=None, lens=24.0, res=(768, 576), z=None, exposure=0.0,
              neighbors=(), target_h=0.5, rz=0.0):
        """Turtle's eye view: camera `dist` from the item's near surface, near the bottom."""
        if item not in self.items:
            return
        self.clear()
        it = self.items[item]
        lo, hi = it.part.bounds()
        zz = 0.0 if it.origin == "base" else (0.6 if z is None else z)
        self.put(item, 0, 0, zz, rz=rz)
        for nb, x, y, r in neighbors:
            if nb in self.items:
                if nb == item:
                    self.clone(nb, x, y, zz, r)
                else:
                    self.put(nb, x, y, 0.0 if self.items[nb].origin == "base" else zz, r)
        rad = 0.5 * float(max(hi[0] - lo[0], hi[1] - lo[1]))
        a = math.radians(az)
        d = dist + rad
        tz = zz + lo[2] + (hi[2] - lo[2]) * target_h
        eye_z = tz + 0.02 if height is None else height
        eye = (d * math.sin(a), -d * math.cos(a), max(eye_z, 0.02))
        self.look(eye, (0, 0, tz), lens)
        self.set_fog(0.03)
        return self.render(name, res, exposure)
