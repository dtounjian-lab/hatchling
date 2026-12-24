"""Reef kit for Hatchling: jellyfish and drifters, sargassum, seagrass and algae, soft reef builders,
bottom animals, plastic and fishing debris.

Run from the project root:
    blender -b --python tools/blender/reefkit.py -- [options]

Options:
    --groups A,B,C,D,E,F     which groups to build (default: all)
    --views  a,b,c | all      check renders (default: none), see reefkit_lib/views.py
    --samples N               Cycles samples for check renders (default 48)
    --export                  write and compress the three GLBs in public/assets/models/
    --only name1,name2        build only these meshes (for quick checks, not for export)

Everything is procedural and seeded, so the script is re-runnable. Atlases go to assets_src/reefkit/,
check renders to tools/blender/out/reefkit/.
"""
import importlib
import json
import os
import sys
import time

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from reefkit_lib import core

# atlas name: (size, has alpha, max region scale)
ATLASES = {
    "jelly": (1024, True, 1.6),
    "sarg": (1024, True, 1.6),
    "debris": (1024, True, 1.6),
    "greens": (1024, True, 1.6),
    "soft": (2048, True, 1.6),
    "animals": (2048, False, 1.6),
}
# material name: (atlas, glTF alpha mode, double sided, uses ORM texture)
MATERIALS = {
    "reef_jelly": ("jelly", "BLEND", True, False),
    "reef_sargassum": ("sarg", "MASK", True, False),
    "reef_debris": ("debris", "MASK", True, True),
    "reef_debris_film": ("debris", "BLEND", True, True),
    "reef_greens": ("greens", "MASK", True, False),
    "reef_soft": ("soft", "OPAQUE", False, True),
    "reef_soft_cutout": ("soft", "MASK", True, True),
    "reef_soft_glass": ("soft", "BLEND", True, True),
    "reef_animals": ("animals", "OPAQUE", False, True),
}
GROUPS = {
    "A": "drifters",
    "B": "sargassum",
    "C": "plants",
    "D": "softreef",
    "E": "animals",
    "F": "debris",
}
FILES = {
    "reef_drifters": ("A", "B", "F"),
    "reef_plants": ("C", "D"),
    "reef_animals": ("E",),
}
SRC_DIR = os.path.join(ROOT, "assets_src", "reefkit")
OUT_DIR = os.path.join(ROOT, "tools", "blender", "out", "reefkit")
GLB_DIR = os.path.join(ROOT, "public", "assets", "models")


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = {"groups": list(GROUPS.keys()), "views": [], "export": False, "samples": 48, "only": None}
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
        elif a == "--only":
            opts["only"] = set(argv[i + 1].split(","))
            i += 1
        elif a == "--export":
            opts["export"] = True
        i += 1
    return opts


def main():
    opts = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    coll = bpy.data.collections.new("reefkit")
    sc.collection.children.link(coll)
    os.makedirs(SRC_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)

    t0 = time.time()
    atlases = {k: core.Atlas(k, v[0], pad=4, alpha=v[1], max_scale=v[2]) for k, v in ATLASES.items()}
    builders = []
    for g in opts["groups"]:
        mod = importlib.import_module("reefkit_lib." + GROUPS[g])
        for name, fn in mod.define(atlases):
            if opts["only"] and name not in opts["only"]:
                continue
            builders.append((g, name, fn))
    used = {k: a for k, a in atlases.items() if a.regions}
    for a in used.values():
        a.pack()
        a.paint()
        a.save(SRC_DIR)
    print("[reefkit] atlases painted in %.1fs" % (time.time() - t0))

    mats = {}
    for mname, (aname, mode, double, orm) in MATERIALS.items():
        if aname in used:
            mats[mname] = core.make_material(mname, used[aname].paths, mode=mode, double_sided=double, use_orm=orm)

    items = {}
    stats = {}
    t0 = time.time()
    for g, name, fn in builders:
        it = fn()
        assert it.name == name, (it.name, name)
        it.group = g
        it.paths = atlases[MATERIALS[it.material][0]].paths
        core.build_object(it, mats[it.material], coll)
        it.export_mat = mats[it.material]
        it.preview_mat = mats[it.material]
        items[name] = it
        d = it.dims
        c = it.part.c
        stats[name] = {
            "group": g, "tris": int(it.ntris), "verts": int(len(it.part.v)),
            "size_m": [round(float(x), 3) for x in (d[0], d[2], d[1])],  # glTF x, y (up), z
            "material": it.material, "atlas": MATERIALS[it.material][0], "treat": it.treat, "origin": it.origin,
            "size_note": it.size_note, "notes": it.notes,
            "col_max": [round(float(c[:, k].max()), 2) for k in range(4)],
            "col_min": [round(float(c[:, k].min()), 2) for k in range(4)],
        }
    print("[reefkit] %d meshes built in %.1fs" % (len(items), time.time() - t0))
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
    for name, it in items.items():
        d = it.dims * 100
        print("  %s %-28s %5d tris  %6.1f x %6.1f x %6.1f cm  %s" % (it.group, name, it.ntris, d[0], d[1], d[2], it.material))

    if opts["views"]:
        from reefkit_lib import stage, views
        for it in items.values():
            mode = MATERIALS[it.material][1]
            if mode == "BLEND":
                key = "pv_" + it.material
                if key not in bpy.data.materials:
                    stage.preview_translucent(key, it.paths, film=it.material.endswith("film"))
                it.preview_mat = bpy.data.materials[key]
            elif mode == "MASK":
                key = "pv_" + it.material
                if key not in bpy.data.materials:
                    stage.preview_cutout(key, it.paths)
                it.preview_mat = bpy.data.materials[key]
        st = stage.Stage(items, OUT_DIR, samples=opts["samples"])
        views.render_views(st, opts["views"])
        st.clear()

    if opts["export"]:
        from reefkit_lib import export
        for it in items.values():
            o = it.obj
            o.hide_render = False
            o.location = (0, 0, 0)
            o.rotation_euler = (0, 0, 0)
            o.scale = (1, 1, 1)
            o.data.materials[0] = it.export_mat
        export.export_all(items, FILES, opts["groups"], SRC_DIR, GLB_DIR)


if __name__ == "__main__":
    main()
