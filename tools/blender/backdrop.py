"""Backdrop kit for Hatchling: dune vegetation, Casey Key beach houses, Gulf boats.

Run from the project root:
    blender -b --python tools/blender/backdrop.py -- [options]

Options:
    --only plants,houses,boats    groups to build (default: all three)
    --views LIST                  check renders, comma separated (default: none). Names:
                                    lineup_back, lineup_front      full dune line, camera 10 cm above the sand, 60 m away
                                    plants_back, plants_front      vegetation only, closer
                                    houses_back, houses_front      houses and boardwalk only
                                    boats_above, boats_below       every boat from the waterline at 20 m / from below at 45 degrees
                                    close:<object>[:front|back[:azimuth]]   one object, front lit or backlit
                                    boat:<object>[:above|below[:azimuth]]   one boat from another side
                                    atlas                          just writes the atlases (always done)
    --export                      write and compress the GLBs in public/assets/models/
    --samples N                   Cycles samples for check renders (default 48)

Set BACKDROP_CULL=1 to hide back faces in the check renders (catches inverted windings before the game does).

Everything is procedural and seeded, so the script is re-runnable. Atlases go to assets_src/backdrop/,
check renders to tools/blender/out/backdrop/.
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

from backdrop_lib import core  # noqa: E402

GROUPS = {
    # group: (mesh module, texture module, glb name)
    "plants": ("plants", "plants_tex", "backdrop_plants.glb"),
    "houses": ("houses", "houses_tex", "backdrop_houses.glb"),
    "boats": ("boats", "boats_tex", "boats.glb"),
}
SRC_DIR = os.path.join(ROOT, "assets_src", "backdrop")
OUT_DIR = os.path.join(ROOT, "tools", "blender", "out", "backdrop")
GLB_DIR = os.path.join(ROOT, "public", "assets", "models")


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = {"only": list(GROUPS.keys()), "views": [], "export": False, "samples": 48}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--only":
            opts["only"] = [g for g in argv[i + 1].split(",") if g]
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


def build_group(g, collection):
    modname, texname, _ = GROUPS[g]
    mod = importlib.import_module("backdrop_lib." + modname)
    tex = importlib.import_module("backdrop_lib." + texname)
    t0 = time.time()
    cfg = mod.ATLAS
    atlas = core.Atlas(cfg["name"], 2048, alpha=cfg.get("alpha", False), pad=4)
    tex.define(atlas)
    atlas.pack()
    atlas.paint()
    paths = atlas.save(SRC_DIR)
    print("[%s] atlas painted in %.1fs" % (g, time.time() - t0))
    mats = mod.make_materials(paths) if hasattr(mod, "make_materials") else [
        core.make_material("backdrop_" + cfg["name"], paths, alpha=cfg.get("alpha", False),
                           double_sided=cfg.get("double_sided", False))]
    meshes = mod.build_all(atlas)
    for m in meshes:
        core.build_object(m, mats, collection, with_color=cfg.get("vertex_color", True))
    print("[%s] %d objects, %d tris, %.1fs" % (g, len(meshes), sum(m.ntris for m in meshes), time.time() - t0))
    return meshes


def main():
    opts = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    coll = bpy.data.collections.new("backdrop")
    sc.collection.children.link(coll)
    os.makedirs(SRC_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)
    built = {}
    stats = {}
    for g in opts["only"]:
        for m in build_group(g, coll):
            built[m.name] = (g, m)
            lo, hi = m.bounds()
            stats[m.name] = {"group": g, "tris": m.ntris,
                             "size_m": {"x": round(float(hi[0] - lo[0]), 2), "y_up": round(float(hi[2] - lo[2]), 2),
                                        "z": round(float(hi[1] - lo[1]), 2)},
                             "min_y": round(float(lo[2]), 2), "max_y": round(float(hi[2]), 2), "info": m.info}
            print("  %-22s %5d tris  %6.2f x %6.2f x %6.2f m (x, up, z)  up range %.2f..%.2f" % (
                m.name, m.ntris, hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1], lo[2], hi[2]))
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

    if opts["views"]:
        from backdrop_lib import views
        views.render_views(built, opts["views"], OUT_DIR, opts["samples"])

    if opts["export"]:
        from backdrop_lib import export
        for g in opts["only"]:
            objs = [m.obj for (gg, m) in built.values() if gg == g]
            mod = importlib.import_module("backdrop_lib." + GROUPS[g][0])
            export.export_group(objs, os.path.join(SRC_DIR, "raw_" + GROUPS[g][2]), os.path.join(GLB_DIR, GROUPS[g][2]),
                                strip_color_from=mod.ATLAS.get("strip_color_from", ()))


if __name__ == "__main__":
    main()
