"""A picture of what was made, with Blender's own sun and sky."""
import bpy
import numpy as np


def obj(name, m, x=0.0):
    P, N, C, R, T = m[:5]
    me = bpy.data.meshes.new(name)
    Q = np.stack([P[:, 0] + x, -P[:, 2], P[:, 1]], -1)
    me.from_pydata(Q.tolist(), [], T.tolist())
    a = me.color_attributes.new("c", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.concatenate([C, np.ones((len(C), 1))], 1).astype(np.float32).ravel())
    me.normals_split_custom_set_from_vertices(np.stack([N[:, 0], -N[:, 2], N[:, 1]], -1).tolist())
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    mt = bpy.data.materials.new(name)
    mt.use_nodes = True
    b = mt.node_tree.nodes["Principled BSDF"]
    n = mt.node_tree.nodes.new("ShaderNodeVertexColor")
    n.layer_name = "c"
    mt.node_tree.links.new(n.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.6
    me.materials.append(mt)
    return o


def look(made, path, view="all", size=(1500, 1000)):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    sc = bpy.context.scene
    if "machine" in made:
        obj("m", made["machine"][0])
        for k, y, z in (("bars", 0.88, 0.36),):
            b = list(made[k][0])
            b[0] = b[0] + np.array([0, y, z], np.float32)
            obj(k, b)
        for sg in (1, -1):
            for z in (0.64, -0.64):
                w = list(made["wheel"][0])
                m = np.array([sg, 1, 1], np.float32)
                w[0], w[1] = w[0] * m + np.array([sg * 0.47, 0.31, z], np.float32), w[1] * m
                obj("w", w)
    ks = [k for k in made if not k.endswith("_who") and k not in ("machine", "bars", "wheel")]
    for i, k in enumerate(ks):
        obj(k, made[k][0], (i - (len(ks) - 1) / 2) * 1.5 + (2 if "machine" in made else 0))
    bpy.ops.mesh.primitive_plane_add(size=30)
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.65, 0.9, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    s = bpy.data.lights.new("s", "SUN")
    s.energy = 3.5
    s.angle = 0.03
    so = bpy.data.objects.new("s", s)
    so.rotation_euler = (0.9, 0.15, 0.7)
    sc.collection.objects.link(so)
    cam = bpy.data.cameras.new("c")
    co = bpy.data.objects.new("c", cam)
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True
    try:
        bpy.context.preferences.addons["cycles"].preferences.compute_device_type = "METAL"
        bpy.context.preferences.addons["cycles"].preferences.get_devices()
        sc.cycles.device = "GPU"
    except Exception:
        pass
    sc.view_settings.view_transform = "Standard"
    from mathutils import Vector
    V = {"all": ((0, -6.2, 1.1), (0, 0, 0.92), 40), "back": ((1.5, 6.0, 1.2), (0, 0, 0.92), 40), "face": ((0.25, -1.1, 1.62), (0, 0, 1.66), 55), "side": ((1.2, 0.1, 1.62), (0, 0, 1.68), 55), "foot": ((0.6, -0.8, 0.25), (0, 0, 0.12), 45),
         "qf": ((1.7, -2.6, 0.9), (0, 0, 0.55), 38), "qb": ((-2.0, 2.4, 1.3), (0, 0, 0.55), 38), "ql": ((0.75, -3.0, 0.10), (0, 0, 0.62), 32), "nape": ((0.45, 0.5, 1.75), (0, 0, 1.45), 80), "hand": ((0.9, -0.9, 0.9), (0.55, 0, 0.95), 60), "low": ((0.5, -1.7, 0.09), (0, 0, 0.75), 28)}
    for v in view.split(","):
        p, t, f = V[v]
        co.location = p
        co.rotation_euler = (Vector(t) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
        cam.lens = f
        sc.render.resolution_x, sc.render.resolution_y = size
        sc.render.filepath = path.replace(".png", f"_{v}.png")
        bpy.ops.render.render(write_still=True)
