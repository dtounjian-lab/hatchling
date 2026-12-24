"""Check renders for the backdrop kit. See backdrop.py for the view names."""
import math
import os

import bpy
import numpy as np

from . import stage

SUN_BACK = (-0.18, 1.0, 0.075)   # sunrise behind the dune line
SUN_FRONT = (0.42, -1.0, 0.16)   # low warm sun behind the camera

PLANT_ROW = [("palm_sabal_a", -12.5), ("palm_sabal_b", -6.5), ("palm_coconut", -1.5), ("sea_grape_a", 6.5),
             ("sea_grape_b", 11.8), ("saw_palmetto", 15.2), ("dune_grass_clump", 17.0)]
HOUSE_ROW = [("house_a", -22.0, 9.0), ("house_c", 0.0, 10.0), ("house_b", 21.0, 9.0)]


class Scene:
    def __init__(self, built, samples, res):
        self.built = built
        self.sc = stage.setup_cycles(samples, res)
        self.coll = bpy.data.collections.new("check_stage")
        self.sc.collection.children.link(self.coll)
        for (_, m) in built.values():
            m.obj.hide_render = True
        self.rs = np.random.RandomState(4)

    def put(self, name, x, y, rot=0.0, scale=1.0, ground=True, z=0.0):
        if name not in self.built:
            return None
        src = self.built[name][1].obj
        ob = src.copy()
        self.coll.objects.link(ob)
        ob.hide_render = False
        zz = float(stage.dune_height(x, y)) if ground else z
        ob.location = (x, y, zz)
        ob.rotation_euler = (0, 0, rot)
        ob.scale = (scale, scale, scale)
        return ob

    def done(self):
        stage.clear_stage(self.coll)
        bpy.data.collections.remove(self.coll)
        for (_, m) in self.built.values():
            m.obj.hide_render = False


def _light(S, back):
    if back:
        stage.set_world("sunrise", SUN_BACK, 1.0)
        stage.add_sun(SUN_BACK, energy=5.0, color=(1.0, 0.62, 0.32), coll=S.coll)
    else:
        stage.set_world("day_low", SUN_FRONT, 1.0)
        stage.add_sun(SUN_FRONT, energy=5.5, color=(1.0, 0.80, 0.58), coll=S.coll)


def _scatter_small(S, x0, x1, n_grass=70, n_pal=7):
    for i in range(n_grass):
        x = S.rs.uniform(x0, x1)
        y = S.rs.uniform(-17, -1)
        S.put("dune_grass_clump", x, y, S.rs.uniform(0, 6.28), S.rs.uniform(0.8, 1.3))
    for i in range(n_pal):
        S.put("saw_palmetto", S.rs.uniform(x0, x1), S.rs.uniform(-7, 0), S.rs.uniform(0, 6.28), S.rs.uniform(0.85, 1.2))


def view_lineup(built, out_dir, samples, back):
    S = Scene(built, samples, (1600, 560))
    stage.add_dune(S.coll)
    _light(S, back)
    for name, x, y in [("house_a", -36.0, 9.0), ("house_c", 1.0, 11.0), ("house_b", 36.0, 9.0)]:
        S.put(name, x, y)
    for k in range(3):
        S.put("boardwalk_section", -36.0, -1.5 - 4.0 * k)
        S.put("boardwalk_section", 30.0, -1.5 - 4.0 * k)
    for name, x, y, rot in [("palm_sabal_a", -54, 2, 0.3), ("palm_sabal_a", -20, 4, 2.1), ("palm_sabal_b", -15.5, 1, 1.0),
                            ("palm_sabal_b", 14, 5, 4.0), ("palm_sabal_a", 18.5, 2, 5.2), ("palm_coconut", -9, 3, 0.0),
                            ("palm_coconut", 52, 4, 2.9), ("palm_sabal_b", 57, 0, 2.2), ("sea_grape_a", -26, -2, 0.0),
                            ("sea_grape_b", -8, -3, 1.0), ("sea_grape_a", 11, -2, 3.0), ("sea_grape_b", 24, -3, 0.5),
                            ("sea_grape_a", 46, -2, 4.0), ("sea_grape_b", -47, -2, 2.0)]:
        S.put(name, x, y, rot)
    _scatter_small(S, -60, 60, 110, 12)
    stage.add_camera((0, -60, 0.10), (0, 0, 7.0), fov_deg=80, coll=S.coll)
    stage.render(os.path.join(out_dir, "lineup_%s.png" % ("back" if back else "front")))
    S.done()


def view_plants(built, out_dir, samples, back):
    S = Scene(built, samples, (1500, 600))
    stage.add_dune(S.coll)
    _light(S, back)
    for name, x in PLANT_ROW:
        S.put(name, x, -1.0)
    for k in range(5):
        S.put("dune_grass_clump", 17.4 + 0.45 * k, -1.5 - 0.4 * (k % 2), k * 1.3, 0.9 + 0.1 * k)
    stage.add_camera((2.0, -24.0, float(stage.dune_height(2.0, -24.0)) + 0.10), (2.0, 0, 4.6), fov_deg=70, coll=S.coll)
    stage.render(os.path.join(out_dir, "plants_%s.png" % ("back" if back else "front")))
    S.done()


def view_houses(built, out_dir, samples, back):
    S = Scene(built, samples, (1500, 560))
    stage.add_dune(S.coll)
    _light(S, back)
    for name, x, y in HOUSE_ROW:
        S.put(name, x, y)
    for k in range(3):
        S.put("boardwalk_section", -22.0, -1.0 - 4.0 * k)
    stage.add_camera((0, -60, 0.10), (0, 0, 6.5), fov_deg=50, coll=S.coll)
    stage.render(os.path.join(out_dir, "houses_%s.png" % ("back" if back else "front")))
    S.done()


def view_close(built, out_dir, samples, name, back, az_deg=20.0):
    if name not in built:
        print("close: unknown object", name)
        return
    g, m = built[name]
    lo, hi = m.bounds()
    size = float(max(hi[0] - lo[0], hi[2] - lo[2], (hi[1] - lo[1]) * 0.7))
    S = Scene(built, samples, (900, 760))
    if g == "boats":
        stage.add_water(S.coll)
        ob = S.put(name, 0, 0, ground=False)
        zc = (lo[2] + hi[2]) * 0.5 if hi[2] > 2 else 0.6
        cam_z = 0.5
    else:
        stage.add_dune(S.coll)
        ob = S.put(name, 0, 0)
        zc = float(stage.dune_height(0, 0)) + (hi[2] + lo[2]) * 0.5
        cam_z = None
    _light(S, back)
    dist = size * 1.45 + 1.0
    a = math.radians(az_deg)
    cx, cy = math.sin(a) * dist, -math.cos(a) * dist
    if cam_z is None:
        cam_z = float(stage.dune_height(cx, cy)) + max(0.12, size * 0.06)
    stage.add_camera((cx, cy, cam_z), (0, 0, zc), fov_deg=44, coll=S.coll)
    stage.render(os.path.join(out_dir, "close_%s_%s%s.png" % (name, "back" if back else "front", "" if az_deg == 20.0 else "_%d" % az_deg)))
    S.done()


BOATS = ["boat_center_console", "boat_shrimper", "boat_sail", "channel_marker", "channel_marker_green", "crab_trap_buoy"]


def view_boats(built, out_dir, samples, below, names=None, az=55.0):
    for name in (names or BOATS):
        if name not in built:
            continue
        g, m = built[name]
        lo, hi = m.bounds()
        length = float(max(hi[0] - lo[0], hi[1] - lo[1]))
        above, under = float(hi[2]), float(-lo[2])
        S = Scene(built, samples, (768, 600))
        S.put(name, 0, 0, ground=False)
        if not below:
            stage.add_water(S.coll)
            stage.set_world("day_low", (0.9, -0.5, 0.2), 1.0)
            stage.add_sun((0.9, -0.55, 0.22), energy=5.0, color=(1.0, 0.78, 0.55), coll=S.coll)
            big = max(length, above) > 4.5
            dist = 20.0 if big else max(above * 2.2, 2.0)
            a = math.radians(az)
            pos = (math.sin(a) * dist, -math.cos(a) * dist, 0.35 if big else 0.2)
            zc = above * 0.46
            fov = math.degrees(2 * math.atan(max(length * 0.62, above * 0.72, 0.5) / dist))
            stage.add_camera(pos, (0, 0, zc), fov_deg=min(max(fov, 8), 75), coll=S.coll)
            stage.render(os.path.join(out_dir, "%s_above%s.png" % (name, "" if az == 55.0 else "_%d" % az)))
        else:
            w = stage.add_water(S.coll, color=(0.05, 0.3, 0.32), emission=(0.10, 0.52, 0.55), strength=1.3)
            w.visible_shadow = False
            stage.set_world("underwater", (0.2, 0.1, 1.0), 1.0)
            stage.add_sun((0.25, -0.2, 1.0), energy=3.0, color=(0.6, 1.0, 0.95), coll=S.coll)
            ext = max(length, under * 1.6)
            dist = max(ext * 1.3, 2.5)
            a = math.radians(az - 15)
            h = dist * math.cos(math.radians(45))
            pos = (math.sin(a) * h, -math.cos(a) * h, -dist * math.sin(math.radians(45)))
            stage.add_sun((pos[0], pos[1], pos[2]), energy=1.8, color=(0.55, 0.95, 0.9), coll=S.coll)
            fov = math.degrees(2 * math.atan(max(ext * 0.6, 0.6) / dist))
            stage.add_camera(pos, (0, 0, -under * 0.4), fov_deg=min(max(fov, 10), 70), coll=S.coll)
            stage.render(os.path.join(out_dir, "%s_below%s.png" % (name, "" if az == 55.0 else "_%d" % az)))
        S.done()


def render_views(built, views, out_dir, samples):
    for v in views:
        if v == "lineup_back":
            view_lineup(built, out_dir, samples, True)
        elif v == "lineup_front":
            view_lineup(built, out_dir, samples, False)
        elif v == "plants_back":
            view_plants(built, out_dir, samples, True)
        elif v == "plants_front":
            view_plants(built, out_dir, samples, False)
        elif v == "houses_back":
            view_houses(built, out_dir, samples, True)
        elif v == "houses_front":
            view_houses(built, out_dir, samples, False)
        elif v == "boats_above":
            view_boats(built, out_dir, samples, False)
        elif v == "boats_below":
            view_boats(built, out_dir, samples, True)
        elif v.startswith("boat:"):
            parts = v.split(":")
            view_boats(built, out_dir, samples, len(parts) > 2 and parts[2] == "below", [parts[1]],
                       az=float(parts[3]) if len(parts) > 3 else 55.0)
        elif v.startswith("close:"):
            parts = v.split(":")
            view_close(built, out_dir, samples, parts[1], len(parts) > 2 and parts[2] == "back",
                       az_deg=float(parts[3]) if len(parts) > 3 else 20.0)
        elif v == "atlas":
            pass
        else:
            print("unknown view", v)
