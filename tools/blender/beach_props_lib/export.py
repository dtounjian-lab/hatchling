"""glTF export and compression.

Steps:
  1. Blender writes assets_src/beach_props/beach_props_raw.glb (PNG textures, float attributes).
  2. The material flags are fixed up in the GLB JSON (alpha test and double sided for the plants).
  3. gltf-transform converts the textures to WebP (per slot quality).
  4. tools/blender/beach_props_lib/meshopt_props.cjs adds Meshopt compression. Positions stay float32 and
     every node stays at the origin with an identity transform, so the game can take `mesh.geometry`
     straight into an InstancedMesh. Normals, UVs and vertex colours are quantised.
"""
import json
import os
import shutil
import struct
import subprocess

import bpy

CLI = "@gltf-transform/cli@4.5.1"


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, version, length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67
    off = 12
    chunks = []
    while off < length:
        clen, ctype = struct.unpack_from("<II", data, off)
        chunks.append((ctype, data[off + 8: off + 8 + clen]))
        off += 8 + clen
    js = json.loads(chunks[0][1].decode("utf-8"))
    binc = chunks[1][1] if len(chunks) > 1 else b""
    return js, binc


def write_glb(path, js, binc):
    jb = json.dumps(js, separators=(",", ":")).encode("utf-8")
    jb += b" " * ((4 - len(jb) % 4) % 4)
    binc = binc + b"\x00" * ((4 - len(binc) % 4) % 4)
    total = 12 + 8 + len(jb) + (8 + len(binc) if binc else 0)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(jb), 0x4E4F534A))
        f.write(jb)
        if binc:
            f.write(struct.pack("<II", len(binc), 0x004E4942))
            f.write(binc)


def patch_materials(path_in, path_out, groups):
    js, binc = read_glb(path_in)
    for m in js.get("materials", []):
        g = m["name"].replace("props_", "")
        if g in groups:
            alpha, double = groups[g][2], groups[g][3]
            if alpha:
                m["alphaMode"] = "MASK"
                m["alphaCutoff"] = 0.5
            else:
                m.pop("alphaMode", None)
                m.pop("alphaCutoff", None)
            m["doubleSided"] = bool(double)
    for n in js.get("nodes", []):
        for k in ("translation", "rotation", "scale", "matrix"):
            n.pop(k, None)
    js.setdefault("asset", {})["generator"] = "Hatchling beach_props.py (Blender %s)" % bpy.app.version_string
    write_glb(path_out, js, binc)
    return js


def run(cmd):
    print("[run]", " ".join(cmd))
    r = subprocess.run(cmd, capture_output=True, text=True)
    out = (r.stdout or "") + (r.stderr or "")
    if r.returncode != 0:
        print(out[-3000:])
        raise RuntimeError("command failed: " + " ".join(cmd))
    return out


def npx_module_dir():
    """Folder holding the node_modules that npx installed for the gltf-transform CLI."""
    out = run(["npx", "--yes", "-p", CLI, "-c", "which gltf-transform"])
    binpath = out.strip().splitlines()[-1].strip()
    return os.path.dirname(os.path.dirname(binpath))  # .../node_modules/.bin/gltf-transform -> .../node_modules


def compress(raw, final, work_dir, quality=(90, 92, 84)):
    t1, t2, t3 = (os.path.join(work_dir, "beach_props_t%d.glb" % i) for i in (1, 2, 3))
    npx = ["npx", "--yes", CLI]
    run(npx + ["webp", raw, t1, "--slots", "baseColorTexture", "--quality", str(quality[0])])
    run(npx + ["webp", t1, t2, "--slots", "normalTexture", "--quality", str(quality[1])])
    run(npx + ["webp", t2, t3, "--slots", "occlusionTexture", "--quality", str(quality[2])])
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "meshopt_props.cjs")
    try:
        mods = npx_module_dir()
        env = dict(os.environ)
        env["NODE_PATH"] = mods
        print("[run] node meshopt_props.cjs (NODE_PATH=%s)" % mods)
        r = subprocess.run(["node", script, t3, final], capture_output=True, text=True, env=env)
        print((r.stdout or "") + (r.stderr or ""))
        if r.returncode != 0:
            raise RuntimeError("meshopt_props.cjs failed")
    except Exception as e:  # fall back to the stock command (this one quantises positions)
        print("custom meshopt step failed (%s), falling back to the CLI meshopt command" % e)
        run(npx + ["meshopt", t3, final, "--quantize-texcoord", "14", "--vertex-layout", "separate"])
    for t in (t1, t2, t3):
        if os.path.exists(t):
            os.remove(t)


def export_all(props, groups, src_dir, glb_dir, name="beach_props"):
    os.makedirs(glb_dir, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for p in props.values():
        p.obj.select_set(True)
        p.obj.hide_set(False)
    bpy.context.view_layer.objects.active = next(iter(props.values())).obj
    raw0 = os.path.join(src_dir, name + "_raw0.glb")
    raw = os.path.join(src_dir, name + "_raw.glb")
    kw = dict(
        filepath=raw0, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_tangents=False, export_materials="EXPORT",
        export_image_format="AUTO", export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        export_animations=False, export_skins=False, export_morph=False, export_extras=False,
        export_cameras=False, export_lights=False)
    known = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in known})
    js = patch_materials(raw0, raw, groups)
    os.remove(raw0)
    final = os.path.join(glb_dir, name + ".glb")
    compress(raw, final, src_dir)
    size = os.path.getsize(final)
    print("[export] %s  %.2f MB  (%d nodes, %d materials)" % (final, size / 1e6, len(js.get("nodes", [])), len(js.get("materials", []))))
    return final
