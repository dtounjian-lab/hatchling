"""Check-render stage: pale sand, low warm sun, cameras, layouts."""
import math

import bpy
import numpy as np
from mathutils import Vector


def setup_cycles(samples=64):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        sc.cycles.device = "GPU"
    except Exception as e:  # CPU fallback
        print("GPU setup failed:", e)
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    sc.cycles.max_bounces = 6
    sc.cycles.transparent_max_bounces = 16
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


def make_world(sun_elev_deg=15.0, sun_az_deg=205.0, sky_strength=0.11, sun_strength=6.5):
    sc = bpy.context.scene
    world = bpy.data.worlds.new("props_world")
    world.use_nodes = True
    nt = world.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    sky = nt.nodes.new("ShaderNodeTexSky")
    ok = False
    for st in ("MULTIPLE_SCATTERING", "NISHITA", "HOSEK_WILKIE", "PREETHAM"):
        try:
            sky.sky_type = st
            ok = True
            break
        except Exception:
            continue
    try:
        sky.sun_disc = False
        sky.sun_elevation = math.radians(sun_elev_deg)
        sky.sun_rotation = math.radians(sun_az_deg)
    except Exception:
        pass
    nt.links.new(sky.outputs[0], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = sky_strength
    nt.links.new(bg.outputs[0], out.inputs["Surface"])
    sc.world = world
    sun = bpy.data.lights.new("props_sun", "SUN")
    sun.energy = sun_strength
    sun.color = (1.0, 0.72, 0.46)
    sun.angle = math.radians(2.5)
    so = bpy.data.objects.new("props_sun", sun)
    sc.collection.objects.link(so)
    set_sun(so, sun_elev_deg, sun_az_deg)
    return so


def set_sun(so, elev_deg, az_deg):
    """az: direction the light comes FROM, degrees counter-clockwise from +X."""
    e, a = math.radians(elev_deg), math.radians(az_deg)
    d = Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))  # toward the sun
    so.rotation_euler = d.to_track_quat("Z", "Y").to_euler()


def make_sand(size=30.0):
    me = bpy.data.meshes.new("props_sand")
    s = size / 2
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new("props_sand", me)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.new("props_sand")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")

    def noise(scale, detail=2.0, rough=0.5):
        n = nt.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        nt.links.new(tc.outputs["Object"], n.inputs["Vector"])
        return n

    grain = noise(2600.0, 1.0)
    mottle = noise(9.0, 3.0)
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 1500.0
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.60, 0.53, 0.42, 1)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = (0.86, 0.80, 0.69, 1)
    nt.links.new(grain.outputs["Fac"], ramp.inputs["Fac"])
    mixc = nt.nodes.new("ShaderNodeMix")
    mixc.data_type = "RGBA"
    mixc.blend_type = "MULTIPLY"
    mixc.inputs["Factor"].default_value = 0.35
    nt.links.new(ramp.outputs["Color"], mixc.inputs["A"])
    r2 = nt.nodes.new("ShaderNodeValToRGB")
    r2.color_ramp.elements[0].color = (0.75, 0.72, 0.68, 1)
    r2.color_ramp.elements[1].color = (1, 1, 1, 1)
    nt.links.new(mottle.outputs["Fac"], r2.inputs["Fac"])
    nt.links.new(r2.outputs["Color"], mixc.inputs["B"])
    nt.links.new(mixc.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.88
    addh = nt.nodes.new("ShaderNodeMath")
    addh.operation = "ADD"
    nt.links.new(grain.outputs["Fac"], addh.inputs[0])
    nt.links.new(vor.outputs["Distance"], addh.inputs[1])
    ripple = noise(35.0, 2.0)
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY_ADD"
    mul.inputs[1].default_value = 6.0
    nt.links.new(ripple.outputs["Fac"], mul.inputs[0])
    nt.links.new(addh.outputs[0], mul.inputs[2])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.8
    bump.inputs["Distance"].default_value = 0.0004
    nt.links.new(mul.outputs[0], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    me.materials.append(mat)
    return ob


class Stage:
    def __init__(self, props, out_dir, samples=64):
        self.props = props  # name -> Prop (with .obj)
        self.out_dir = out_dir
        self.scene = setup_cycles(samples)
        self.sun = make_world()
        self.sand = make_sand()
        cam = bpy.data.cameras.new("props_cam")
        self.cam = bpy.data.objects.new("props_cam", cam)
        self.scene.collection.objects.link(self.cam)
        self.scene.camera = self.cam
        self.cam.data.clip_start = 0.005
        self.cam.data.clip_end = 200.0

    def clear(self):
        for p in self.props.values():
            p.obj.hide_render = True
            p.obj.location = (0, 0, 0)
            p.obj.rotation_euler = (0, 0, 0)
            p.obj.scale = (1, 1, 1)

    def put(self, name, x, y, rz=0.0, z=0.0, scale=1.0):
        if name not in self.props:
            return False
        o = self.props[name].obj
        o.hide_render = False
        o.location = (x, y, z)
        o.rotation_euler = (0, 0, math.radians(rz))
        o.scale = (scale, scale, scale)
        return True

    def look(self, eye, target, lens=28.0, ortho=None):
        self.cam.location = eye
        d = Vector(target) - Vector(eye)
        self.cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        if ortho:
            self.cam.data.type = "ORTHO"
            self.cam.data.ortho_scale = ortho
        else:
            self.cam.data.type = "PERSP"
            self.cam.data.lens = lens

    def render(self, name, res=(1024, 640), sun=(15.0, 205.0), exposure=0.0):
        import os
        set_sun(self.sun, sun[0], sun[1])
        self.scene.view_settings.exposure = exposure
        self.scene.render.resolution_x, self.scene.render.resolution_y = res
        self.scene.render.resolution_percentage = 100
        path = os.path.join(self.out_dir, name + ".png")
        self.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        print("[render]", path)
        return path

    # ----------------------------------------------------------------- generic views

    def sheet(self, name, names, cols=5, cell=0.12, res_w=1280, elev=32.0, sun=(18.0, 215.0), fill=0.78):
        """Contact sheet: every prop scaled to the same size, orthographic, three-quarter view from above."""
        names = [n for n in names if n in self.props]
        if not names:
            return
        self.clear()
        rows = int(math.ceil(len(names) / cols))
        for i, n in enumerate(names):
            r, c = divmod(i, cols)
            d = self.props[n].dims
            s = cell * fill / max(float(max(d[0], d[1], d[2] * 1.2)), 1e-6)
            self.put(n, (c - (cols - 1) / 2) * cell, -(r - (rows - 1) / 2) * cell, scale=s)
        e = math.radians(elev)
        dist = 5.0
        tgt = (0, 0, cell * 0.15)
        eye = (0, -dist * math.cos(e), dist * math.sin(e) + tgt[2])
        w = cols * cell * 1.04
        h_ground = rows * cell * math.sin(e) + cell * 0.9 * math.cos(e)
        res_h = int(res_w * h_ground / w)
        self.look(eye, tgt, ortho=max(w, h_ground * res_w / max(res_h, 1)))
        return self.render(name, (res_w, res_h), sun)

    def single(self, name, prop, az=215.0, elev=12.0, fill=0.75, lens=50.0, res=(768, 576), sun=(15.0, 150.0),
               height=None):
        """One prop, real scale, camera near the ground."""
        if prop not in self.props:
            return
        self.clear()
        self.put(prop, 0, 0)
        d = self.props[prop].dims
        radius = 0.5 * float(np.linalg.norm(d))
        fov = 2 * math.atan(18.0 / lens)
        dist = radius / math.tan(fov / 2) / fill
        a, e = math.radians(az), math.radians(elev)
        tgt = (0, 0, d[2] * 0.45)
        eye = [dist * math.cos(e) * math.cos(a), dist * math.cos(e) * math.sin(a), tgt[2] + dist * math.sin(e)]
        if height is not None:
            eye[2] = height
        eye[2] = max(eye[2], 0.004)
        self.look(eye, tgt, lens=lens)
        return self.render(name, res, sun)
