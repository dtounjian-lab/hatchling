"""Beach prop kit for Hatchling: eggs, shells, pebbles, wrack and plants, human traces.

Run (from the project root):
    blender -b --python tools/blender/beach_props.py -- [options]

Options:
    --groups eggs,shells,pebbles,plants,human   which groups to build (default: all)
    --views  all | none | comma list             check renders to make (default: none), see beach_props_lib/views.py
    --export                                      write and compress public/assets/models/beach_props.glb
    --samples N                                   Cycles samples for check renders (default 64)

Everything is procedural and seeded, so the script is re-runnable. Atlases are written to
assets_src/beach_props/, check renders to tools/blender/out/props/.
"""
import json
import os
import sys
import time

import bpy

sys.dont_write_bytecode = True  # keep __pycache__ out of the repo
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import importlib

import beach_props_lib
from beach_props_lib import core

GROUPS = {
    # name: (module, atlas size, alpha, double sided, largest region scale the packer may use)
    "eggs": ("eggs", 1024, False, False, 1.2),
    "shells": ("shells", 2048, False, False, 1.3),
    "pebbles": ("pebbles", 1024, False, False, 1.4),
    "plants": ("plants", 2048, True, True, 2.0),
    "human": ("human", 2048, False, False, 1.8),
}
SRC_DIR = os.path.join(ROOT, "assets_src", "beach_props")
OUT_DIR = os.path.join(ROOT, "tools", "blender", "out", "props")
GLB_DIR = os.path.join(ROOT, "public", "assets", "models")


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = {"groups": list(GROUPS.keys()), "views": [], "export": False, "samples": 64}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--groups":
            opts["groups"] = [g for g in argv[i + 1].split(",") if g]
            i += 1
        elif a == "--views":
            opts["views"] = [v for v in argv[i + 1].split(",") if v and v != "none"]
            i += 1
        elif a == "--samples":
            opts["samples"] = int(argv[i + 1])
            i += 1
        elif a == "--export":
            opts["export"] = True
        i += 1
    return opts


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    return sc


def build_group(gname, collection):
    modname, size, alpha, double, max_scale = GROUPS[gname]
    mod = importlib.import_module("beach_props_lib." + modname)
    t0 = time.time()
    atlas = core.Atlas(gname, size, pad=6, alpha=alpha, max_scale=max_scale)
    builders = mod.define(atlas)
    atlas.pack()
    atlas.paint()
    paths = atlas.save(SRC_DIR)
    mat = core.make_material("props_" + gname, paths, alpha=alpha, double_sided=double)
    props = []
    for b in builders:
        p = b()
        core.build_object(p, mat, collection)
        props.append(p)
    print("[group %s] %d props, %d tris, %.1fs" % (gname, len(props), sum(p.ntris for p in props), time.time() - t0))
    return props


def main():
    opts = parse_args()
    sc = reset_scene()
    coll = bpy.data.collections.new("beach_props")
    sc.collection.children.link(coll)
    os.makedirs(SRC_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)
    props = {}
    stats = {}
    for g in opts["groups"]:
        for p in build_group(g, coll):
            props[p.name] = p
            d = p.dims
            stats[p.name] = {"group": g, "tris": int(p.ntris), "verts": int(len(p.part.verts)),
                             "dims_m": [round(float(x), 4) for x in (d[0], d[2], d[1])],  # glTF x, y(up), z
                             "size_note": p.size_note, "notes": p.notes,
                             "alpha": bool(GROUPS[g][2]), "double_sided": bool(GROUPS[g][3])}
    # merge stats with earlier partial runs so notes can be generated from one file
    spath = os.path.join(SRC_DIR, "stats.json")
    old = {}
    if os.path.exists(spath):
        try:
            with open(spath) as f:
                old = json.load(f)
        except Exception:
            old = {}
    old.update(stats)
    with open(spath, "w") as f:
        json.dump(old, f, indent=1, sort_keys=True)
    for name in sorted(props):
        p = props[name]
        d = p.dims * 100
        print("  %-24s %5d tris  %6.1f x %6.1f x %6.1f cm" % (name, p.ntris, d[0], d[1], d[2]))

    if opts["views"]:
        from beach_props_lib import scene, views
        stage = scene.Stage(props, OUT_DIR, samples=opts["samples"])
        views.render_views(stage, opts["views"])
        stage.clear()

    if opts["export"]:
        from beach_props_lib import export
        for p in props.values():
            p.obj.hide_render = False
            p.obj.location = (0, 0, 0)
            p.obj.rotation_euler = (0, 0, 0)
            p.obj.scale = (1, 1, 1)
        export.export_all(props, GROUPS, SRC_DIR, GLB_DIR)


if __name__ == "__main__":
    main()
