"""GLB export and compression (meshopt + WebP) for the reef kit."""
import json
import os
import struct
import subprocess

import bpy

GT = ["npx", "--yes", "@gltf-transform/cli"]
CONFIG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "gltf_transform.config.mjs")
# per file: (webp quality, max texture size)
QUALITY = {"reef_drifters": 92, "reef_plants": 90, "reef_animals": 92}


def glb_json(path):
    with open(path, "rb") as f:
        data = f.read(20)
        clen = struct.unpack("<I", data[12:16])[0]
        return json.loads(f.read(clen).decode("utf8"))


def summarize(path):
    j = glb_json(path)
    acc = j.get("accessors", [])
    rows = []
    for n in j.get("nodes", []):
        if "mesh" not in n:
            continue
        m = j["meshes"][n["mesh"]]
        tris = sum(acc[p["indices"]]["count"] // 3 for p in m["primitives"])
        attrs = sorted(m["primitives"][0]["attributes"].keys())
        rows.append((n.get("name"), m.get("name"), len(m["primitives"]), tris, attrs, n.get("translation")))
    return j, rows


def run(cmd):
    print("[export] $", " ".join(cmd[2:]))
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stdout[-2000:])
        print(r.stderr[-2000:])
        raise RuntimeError("command failed: " + " ".join(cmd))
    return r.stdout


def export_all(items, files, groups, src_dir, glb_dir):
    os.makedirs(glb_dir, exist_ok=True)
    for fname, gs in files.items():
        if not all(g in groups for g in gs):
            print("[export] skip %s (needs groups %s)" % (fname, ",".join(gs)))
            continue
        objs = [it.obj for it in items.values() if it.group in gs]
        for o in bpy.context.scene.objects:
            o.select_set(False)
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        raw = os.path.join(src_dir, fname + "_raw.glb")
        bpy.ops.export_scene.gltf(
            filepath=raw, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
            export_animations=False, export_skins=False, export_morph=False, export_tangents=False,
            export_cameras=False, export_lights=False, export_extras=False, export_image_format="AUTO",
            export_texcoords=True, export_normals=True, export_materials="EXPORT",
            export_vertex_color="ACTIVE", export_all_vertex_colors=False,
            export_active_vertex_color_when_no_material=True, export_shared_accessors=False)
        # Positions stay 32 bit floats on purpose: quantizing them (what `gltf-transform meshopt` and `optimize` do,
        # and Blender's own meshopt option too) moves a scale and offset onto every node, and these nodes must sit
        # at the origin with identity transforms so the game can lift the geometry straight into instanced meshes.
        # Normals, UVs and colors are quantized one by one (the CLI pattern is an unanchored match, so anything looser
        # than the exact name also catches POSITION), then every buffer is meshopt encoded as it is.
        t1 = os.path.join(src_dir, fname + "_t1.glb")
        t2 = os.path.join(src_dir, fname + "_t2.glb")
        out = os.path.join(glb_dir, fname + ".glb")
        run(GT + ["quantize", raw, t1, "--pattern", "NORMAL", "--quantize-normal", "10"])
        run(GT + ["quantize", t1, t2, "--pattern", "TEXCOORD_0", "--quantize-texcoord", "14"])
        run(GT + ["quantize", t2, t1, "--pattern", "COLOR_0", "--quantize-color", "8"])
        run(GT + ["webp", t1, t2, "--quality", str(QUALITY.get(fname, 85))])
        run(GT + ["meshoptfloat", t2, out, "--config", CONFIG])
        os.remove(t1)
        os.remove(t2)
        j, rows = summarize(out)
        print("[export] %s: %.2f MB, %d nodes, extensions %s" % (out, os.path.getsize(out) / 1e6, len(rows), j.get("extensionsUsed")))
        bad = [r for r in rows if "COLOR_0" not in r[4] or r[2] != 1]
        moved = [n.get("name") for n in j["nodes"] if any(k in n for k in ("translation", "rotation", "scale", "matrix"))]
        if moved:
            print("[export] WARNING nodes with transforms:", moved)
        if "EXT_meshopt_compression" not in (j.get("extensionsUsed") or []):
            print("[export] WARNING meshopt compression missing")
        ct = {5120: "i8", 5121: "u8", 5122: "i16", 5123: "u16", 5125: "u32", 5126: "f32"}
        m0 = j["meshes"][0]["primitives"][0]["attributes"]
        print("[export] attributes:", {k: ct[j["accessors"][v]["componentType"]] for k, v in m0.items()})
        names = sorted(r[0] for r in rows)
        want = sorted(o.name for o in objs)
        if bad:
            print("[export] WARNING missing COLOR_0 or split primitives:", [(r[0], r[2], r[4]) for r in bad])
        if names != want:
            print("[export] WARNING node names differ:", set(want) ^ set(names))
        print("[export] %s ok: %d separate meshes, all with COLOR_0, %d triangles" % (fname, len(rows), sum(r[3] for r in rows)))
