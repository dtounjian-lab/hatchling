"""Check render stage: Cycles setup, painted sky, sun, dune ground, water, camera."""
import math
import os

import bpy
import numpy as np


def setup_cycles(samples=48, res=(1280, 512)):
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
    sc.cycles.max_bounces = 5
    sc.cycles.transparent_max_bounces = 48
    sc.cycles.glossy_bounces = 3
    sc.cycles.transmission_bounces = 4
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.film_transparent = False
    try:
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    return sc


def _sky_pixels(kind, sun_dir, w=1024, h=512):
    u = (np.arange(w) + 0.5) / w
    v = (np.arange(h) + 0.5) / h
    U, V = np.meshgrid(u, v)
    lon = (U - 0.5) * 2 * math.pi
    lat = (V - 0.5) * math.pi
    d = np.stack([np.cos(lon) * np.cos(lat), -np.sin(lon) * np.cos(lat), np.sin(lat)], -1)
    el = np.degrees(lat)
    s = np.asarray(sun_dir, dtype=np.float64)
    s = s / np.linalg.norm(s)
    cosang = np.clip((d * s).sum(-1), -1, 1)
    ang = np.degrees(np.arccos(cosang))
    # azimuth closeness to the sun (flat, ignoring elevation)
    hd = d[..., :2] / np.maximum(np.linalg.norm(d[..., :2], axis=-1, keepdims=True), 1e-6)
    hs = s[:2] / max(np.linalg.norm(s[:2]), 1e-6)
    azc = np.clip((hd * hs).sum(-1), -1, 1) * 0.5 + 0.5

    def ramp(x, stops):
        xs = [p[0] for p in stops]
        out = np.zeros(x.shape + (3,))
        for c in range(3):
            out[..., c] = np.interp(x, xs, [p[1][c] for p in stops])
        return out

    if kind == "sunrise":
        warm = ramp(el, [(-90, (0.5, 0.35, 0.25)), (0, (4.2, 2.1, 0.75)), (4, (3.4, 1.9, 0.9)), (12, (1.9, 1.35, 1.0)),
                         (30, (0.6, 0.7, 0.95)), (90, (0.2, 0.32, 0.62))])
        cool = ramp(el, [(-90, (0.08, 0.08, 0.1)), (0, (0.22, 0.2, 0.24)), (8, (0.14, 0.16, 0.24)), (30, (0.09, 0.13, 0.25)),
                         (90, (0.07, 0.12, 0.26))])
        col = cool + (warm - cool) * (azc ** 3)[..., None]
        glow = np.exp(-(ang / 7.0) ** 2) * 16 + np.exp(-(ang / 22.0) ** 2) * 3.0
        col = col + glow[..., None] * np.array([1.0, 0.70, 0.36])
    elif kind == "day_low":  # low warm sun behind the camera, clear sky
        col = ramp(el, [(-90, (0.35, 0.33, 0.3)), (0, (0.95, 0.9, 0.9)), (6, (0.62, 0.74, 0.95)), (30, (0.3, 0.48, 0.9)),
                        (90, (0.14, 0.28, 0.7))])
        glow = np.exp(-(ang / 25.0) ** 2) * 1.2
        col = col + glow[..., None] * np.array([1.0, 0.8, 0.55])
    else:  # underwater: bright above, deep blue green below
        col = ramp(el, [(-90, (0.0, 0.05, 0.07)), (-20, (0.01, 0.12, 0.15)), (10, (0.03, 0.28, 0.32)), (50, (0.12, 0.6, 0.6)),
                        (90, (0.5, 1.2, 1.1))])
    return np.concatenate([col, np.ones(col.shape[:2] + (1,))], -1).astype(np.float32)


def set_world(kind, sun_dir, strength=1.0):
    sc = bpy.context.scene
    world = bpy.data.worlds.new("sky_" + kind)
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    px = _sky_pixels(kind, sun_dir)
    h, w = px.shape[:2]
    img = bpy.data.images.new("sky_" + kind, w, h, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Linear Rec.709"
    img.pixels.foreach_set(px.ravel())
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = img
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = strength
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    return world


def add_sun(direction, energy=4.0, color=(1.0, 0.85, 0.65), angle_deg=1.5, coll=None):
    """direction: vector pointing from the scene toward the sun."""
    from mathutils import Vector
    light = bpy.data.lights.new("check_sun", "SUN")
    light.energy = energy
    light.color = color
    light.angle = math.radians(angle_deg)
    ob = bpy.data.objects.new("check_sun", light)
    d = Vector(direction).normalized()
    ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def add_camera(pos, target, fov_deg=40.0, coll=None, clip=(0.05, 3000.0)):
    from mathutils import Vector
    cam = bpy.data.cameras.new("check_cam")
    cam.sensor_fit = "HORIZONTAL"
    cam.angle = math.radians(fov_deg)
    cam.clip_start, cam.clip_end = clip
    ob = bpy.data.objects.new("check_cam", cam)
    ob.location = pos
    d = Vector(target) - Vector(pos)
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    (coll or bpy.context.scene.collection).objects.link(ob)
    bpy.context.scene.camera = ob
    return ob


def simple_material(name, color, rough=0.9, metal=0.0, emission=None, strength=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def dune_height(x, y):
    """Low foredune: crest near y = -4, toe at y = -22, flat beach beyond."""
    x = np.asarray(x, dtype=np.float64)
    y = np.asarray(y, dtype=np.float64)
    t = np.clip((y + 24.0) / 20.0, 0, 1)
    ramp = t * t * (3 - 2 * t)
    back = np.clip((y - 2.0) / 30.0, 0, 1)
    h = 1.3 * ramp * (1 - 0.25 * back)
    h = h + 0.12 * np.sin(x * 0.21 + 1.0) * ramp + 0.07 * np.sin(x * 0.53 + y * 0.31) * ramp
    return h


def add_dune(coll, half_x=90.0, y0=-70.0, y1=40.0):
    nx, ny = 120, 110
    xs = np.linspace(-half_x, half_x, nx)
    ys = np.linspace(y0, y1, ny)
    X, Y = np.meshgrid(xs, ys)
    Zh = dune_height(X, Y)
    verts = np.stack([X, Y, Zh], -1).reshape(-1, 3)
    idx = np.arange(nx * ny).reshape(ny, nx)
    faces = np.stack([idx[:-1, :-1].ravel(), idx[:-1, 1:].ravel(), idx[1:, 1:].ravel(), idx[1:, :-1].ravel()], 1)
    me = bpy.data.meshes.new("check_dune")
    me.from_pydata(verts.tolist(), [], faces.tolist())
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.materials.append(simple_material("check_sand", (0.62, 0.54, 0.42), rough=0.95))
    ob = bpy.data.objects.new("check_dune", me)
    coll.objects.link(ob)
    return ob


def add_water(coll, color=(0.01, 0.07, 0.08), size=600.0, z=0.0, emission=None, strength=1.0):
    me = bpy.data.meshes.new("check_water")
    s = size
    me.from_pydata([(-s, -s, z), (s, -s, z), (s, s, z), (-s, s, z)], [], [(0, 1, 2, 3)])
    mat = simple_material("check_water", color, rough=0.08, emission=emission, strength=strength)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 1.6
    noise.inputs["Detail"].default_value = 6.0
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.15
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    me.materials.append(mat)
    ob = bpy.data.objects.new("check_water", me)
    coll.objects.link(ob)
    return ob


def render(path):
    sc = bpy.context.scene
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("rendered", path)


def clear_stage(coll):
    for ob in list(coll.objects):
        data = ob.data
        bpy.data.objects.remove(ob, do_unlink=True)
        if data is not None and data.users == 0:
            if isinstance(data, bpy.types.Mesh):
                bpy.data.meshes.remove(data)
            elif isinstance(data, bpy.types.Light):
                bpy.data.lights.remove(data)
            elif isinstance(data, bpy.types.Camera):
                bpy.data.cameras.remove(data)
