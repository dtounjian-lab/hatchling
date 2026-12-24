"""GLB export and compression (meshopt + WebP) for the backdrop kit."""
import os
import shutil
import subprocess

import bpy

GLTF_TRANSFORM = ["npx", "--yes", "@gltf-transform/cli"]


def _run(args):
    r = subprocess.run(GLTF_TRANSFORM + args, capture_output=True, text=True)
    if r.returncode != 0:
        print("gltf-transform", " ".join(args), "failed:\n", r.stdout[-2000:], r.stderr[-2000:])
        raise RuntimeError("gltf-transform failed")
    return r.stdout


def strip_attribute(glb_path, material_names, attr="COLOR_0"):
    """Remove a vertex attribute from every primitive that uses one of the named materials (edits the GLB in place)."""
    import json
    import struct
    with open(glb_path, "rb") as f:
        data = f.read()
    jl = struct.unpack("<I", data[12:16])[0]
    js = json.loads(data[20:20 + jl])
    rest = data[20 + jl:]
    ids = [i for i, m in enumerate(js.get("materials", [])) if m.get("name") in material_names]
    n = 0
    for mesh in js.get("meshes", []):
        for prim in mesh["primitives"]:
            if prim.get("material") in ids and attr in prim["attributes"]:
                del prim["attributes"][attr]
                n += 1
    out = json.dumps(js, separators=(",", ":")).encode("utf-8")
    out += b" " * ((4 - len(out) % 4) % 4)
    total = 12 + 8 + len(out) + len(rest)
    with open(glb_path, "wb") as f:
        f.write(data[:8] + struct.pack("<I", total) + struct.pack("<I", len(out)) + b"JSON" + out + rest)
    print("stripped %s from %d primitives" % (attr, n))


def export_group(objs, raw_path, out_path, quality=(92, 94, 88), strip_color_from=()):
    """quality: WebP quality for (base color, normal, occlusion-roughness-metal)."""
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.hide_render = False
        o.hide_set(False)
        o.location = (0, 0, 0)
        o.rotation_euler = (0, 0, 0)
        o.scale = (1, 1, 1)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    os.makedirs(os.path.dirname(raw_path), exist_ok=True)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=raw_path, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
        export_texcoords=True, export_normals=True, export_tangents=False, export_materials="EXPORT",
        export_image_format="AUTO", export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        export_active_vertex_color_when_no_material=True, export_animations=False, export_skins=False,
        export_morph=False, export_cameras=False, export_lights=False, export_extras=False)
    if strip_color_from:
        strip_attribute(raw_path, strip_color_from)
        tmp0 = raw_path.replace(".glb", ".w0.glb")
        _run(["prune", raw_path, tmp0, "--keep-attributes", "true", "--keep-leaves", "true", "--keep-solid-textures", "true"])
        shutil.move(tmp0, raw_path)
    tmp1 = raw_path.replace(".glb", ".w1.glb")
    tmp2 = raw_path.replace(".glb", ".w2.glb")
    tmp3 = raw_path.replace(".glb", ".w3.glb")
    _run(["webp", raw_path, tmp1, "--slots", "baseColorTexture", "--quality", str(quality[0])])
    _run(["webp", tmp1, tmp2, "--slots", "normalTexture", "--quality", str(quality[1])])
    _run(["webp", tmp2, tmp3, "--slots", "occlusionTexture", "--quality", str(quality[2])])
    _run(["meshopt", tmp3, out_path, "--level", "medium"])
    for t in (tmp1, tmp2, tmp3):
        if os.path.exists(t):
            os.remove(t)
    print("exported %s  %.2f MB (raw %.2f MB)" % (out_path, os.path.getsize(out_path) / 1e6, os.path.getsize(raw_path) / 1e6))
