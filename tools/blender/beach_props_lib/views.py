"""Named check renders. Use with --views name1,name2 or --views all.

  sheet_<group>     contact sheet, every prop scaled to one size (for judging form)
  lineup            everything at real scale on pale sand under a low warm sun
  lineup_small      rows of the small props (groups A to C and the small finds) at real scale
  close_eggs        camera 3 cm above the sand, looking across at the eggs and eggshells
  close_shells      same for the shells
  close_wrack       same for the wrack line (sargassum, seagrass, driftwood, litter)
  one:<prop>[:az]   a single prop from near the ground
"""
import math

ORDER = {
    "eggs": ["egg_whole", "egg_dented", "egg_half_buried", "eggshell_open_a", "eggshell_open_b",
             "eggshell_piece_a", "eggshell_piece_b", "eggshell_piece_c"],
    "shells": ["shell_whelk", "shell_conch", "shell_scallop", "shell_cockle", "shell_coquina_a", "shell_coquina_b",
               "shell_olive", "shell_auger", "shell_jingle", "shell_broken_a", "shell_broken_b", "shell_broken_c",
               "sand_dollar", "shark_tooth_a", "shark_tooth_b", "sea_glass_a", "sea_glass_b"],
    "pebbles": ["pebble_a", "pebble_b", "pebble_c", "pebble_d", "pebble_e", "pebble_f"],
    "plants": ["sargassum_clump_a", "sargassum_clump_b", "sargassum_sprig", "seagrass_wrack", "sea_oats_a", "sea_oats_b",
               "beach_morning_glory", "sea_grape_leaf_litter"],
    "human": ["nest_stakes", "sand_fence_section", "driftwood_small_a", "driftwood_small_b", "bottle_cap",
              "plastic_bag_wad", "beach_chair"],
}


def _row(stage, names, y, spacing, x0=None, rz=0.0):
    names = [n for n in names if n in stage.props]
    if x0 is None:
        x0 = -(len(names) - 1) * spacing / 2
    for i, n in enumerate(names):
        stage.put(n, x0 + i * spacing, y, rz=rz)


def lineup_small(stage):
    stage.clear()
    _row(stage, ORDER["eggs"], 0.00, 0.062)
    sh = ORDER["shells"]
    _row(stage, sh[:9], 0.11, 0.085)
    _row(stage, sh[9:], 0.21, 0.085)
    _row(stage, ORDER["pebbles"], -0.075, 0.055, x0=-0.33)
    _row(stage, ["bottle_cap", "plastic_bag_wad", "sargassum_sprig"], -0.085, 0.14, x0=0.08)
    stage.look((0.0, -0.62, 0.34), (0.0, 0.07, 0.0), lens=42)
    return stage.render("lineup_small", (1400, 800), sun=(16.0, 150.0))


def lineup(stage):
    stage.clear()
    # small things in front, bigger and bigger toward the back
    _row(stage, ORDER["eggs"], -1.05, 0.062)
    sh = ORDER["shells"]
    _row(stage, sh, -0.92, 0.085)
    _row(stage, ORDER["pebbles"], -1.15, 0.055, x0=-0.55)
    _row(stage, ["bottle_cap", "plastic_bag_wad", "sargassum_sprig"], -1.15, 0.16, x0=0.05)
    stage.put("sargassum_clump_a", -0.75, -0.55)
    stage.put("sargassum_clump_b", -0.38, -0.60, rz=40)
    stage.put("seagrass_wrack", -0.02, -0.56)
    stage.put("sea_grape_leaf_litter", 0.36, -0.58)
    stage.put("beach_morning_glory", 0.78, -0.52)
    stage.put("driftwood_small_a", -0.55, -0.22, rz=15)
    stage.put("driftwood_small_b", 0.25, -0.22, rz=-20)
    stage.put("sea_oats_a", -1.75, 0.55)
    stage.put("sea_oats_b", -1.05, 0.95, rz=70)
    stage.put("nest_stakes", 0.15, 0.75, rz=12)
    stage.put("beach_chair", 1.55, 0.35, rz=-28)
    stage.put("sand_fence_section", 0.25, 2.1, rz=4)
    stage.look((0.2, -3.3, 1.25), (0.05, 0.25, 0.32), lens=35)
    return stage.render("lineup", (1600, 900), sun=(15.0, 150.0))


def _arc(stage, items, cam, facing_deg, r0, spread_deg):
    """Place props on an arc in front of the camera. items: list of (name, radius, rz)."""
    n = len(items)
    for i, (name, r, rz) in enumerate(items):
        a = math.radians(facing_deg + spread_deg * ((i / (n - 1)) - 0.5 if n > 1 else 0))
        stage.put(name, cam[0] + r * math.cos(a), cam[1] + r * math.sin(a), rz=rz)


def close_eggs(stage):
    stage.clear()
    cam = (0.0, -0.20, 0.03)
    items = [("eggshell_piece_a", 0.105, 30), ("egg_dented", 0.20, 200), ("eggshell_open_a", 0.135, 150),
             ("egg_half_buried", 0.24, 0), ("egg_whole", 0.165, 0), ("eggshell_piece_b", 0.10, 0),
             ("eggshell_open_b", 0.15, -120), ("eggshell_piece_c", 0.115, 80)]
    _arc(stage, items, cam, 90, 0.15, 72)
    stage.look(cam, (0.0, 0.0, 0.016), lens=24)
    return stage.render("close_eggs", (1280, 720), sun=(16.0, 160.0))


def close_shells(stage):
    stage.clear()
    cam = (0.0, -0.30, 0.03)
    near = [("shell_coquina_a", 0.10, 20), ("shark_tooth_a", 0.085, 200), ("shell_jingle", 0.12, 0),
            ("sea_glass_a", 0.10, 30), ("shell_coquina_b", 0.095, -40), ("shark_tooth_b", 0.085, 160),
            ("sea_glass_b", 0.11, 0), ("shell_broken_c", 0.12, 0)]
    mid = [("shell_broken_a", 0.20, 0), ("shell_auger", 0.19, 60), ("shell_scallop", 0.22, 180),
           ("shell_olive", 0.19, 110), ("sand_dollar", 0.24, 0), ("shell_broken_b", 0.19, 0)]
    far = [("shell_cockle", 0.33, 200), ("shell_whelk", 0.36, 250), ("shell_conch", 0.36, 120)]
    _arc(stage, near, cam, 90, 0.1, 84)
    _arc(stage, mid, cam, 90, 0.2, 66)
    _arc(stage, far, cam, 90, 0.3, 36)
    stage.look(cam, (0.0, 0.0, 0.022), lens=22)
    return stage.render("close_shells", (1280, 720), sun=(16.0, 155.0))


def close_wrack(stage):
    stage.clear()
    cam = (0.0, -0.55, 0.03)
    stage.put("sargassum_clump_a", -0.20, -0.12, rz=10)
    stage.put("sargassum_clump_b", 0.22, -0.02, rz=140)
    stage.put("sargassum_sprig", 0.02, -0.33, rz=30)
    stage.put("seagrass_wrack", 0.02, 0.22, rz=0)
    stage.put("driftwood_small_a", -0.30, 0.42, rz=10)
    stage.put("driftwood_small_b", 0.42, 0.30, rz=-35)
    stage.put("bottle_cap", -0.07, -0.36, rz=0)
    stage.put("plastic_bag_wad", 0.34, -0.22, rz=0)
    stage.put("sea_grape_leaf_litter", -0.52, 0.12, rz=0)
    stage.put("pebble_c", 0.10, -0.40)
    stage.put("pebble_b", -0.16, -0.32)
    stage.put("shell_cockle", 0.14, -0.28, rz=30)
    stage.look(cam, (0.0, 0.0, 0.03), lens=22)
    return stage.render("close_wrack", (1280, 720), sun=(16.0, 155.0))


def close_dune(stage):
    stage.clear()
    cam = (0.0, -2.4, 0.03)
    stage.put("sea_oats_a", -0.9, 0.3)
    stage.put("sea_oats_b", 0.75, 0.9, rz=80)
    stage.put("beach_morning_glory", -0.2, -1.5, rz=20)
    stage.put("nest_stakes", 0.1, -0.6, rz=10)
    stage.put("sand_fence_section", 0.3, 1.7, rz=6)
    stage.put("beach_chair", 1.35, -0.7, rz=-30)
    stage.put("sea_grape_leaf_litter", 0.45, -1.75)
    stage.look(cam, (0.1, 0.0, 0.55), lens=20)
    return stage.render("close_dune", (1280, 720), sun=(15.0, 150.0))


NAMED = {"lineup": lineup, "lineup_small": lineup_small, "close_eggs": close_eggs, "close_shells": close_shells,
         "close_wrack": close_wrack, "close_dune": close_dune}


def render_views(stage, names):
    if "all" in names:
        names = ["sheet_" + g for g in ORDER] + list(NAMED.keys())
    for v in names:
        if v.startswith("sheet_"):
            g = v[len("sheet_"):]
            cols = {"eggs": 4, "shells": 6, "pebbles": 6, "plants": 4, "human": 4}.get(g, 5)
            stage.sheet(v, ORDER.get(g, []), cols=cols)
        elif v.startswith("one:"):
            bits = v.split(":")
            az = float(bits[2]) if len(bits) > 2 else 250.0
            el = float(bits[3]) if len(bits) > 3 else 14.0
            stage.single("one_%s_%d" % (bits[1], int(az)), bits[1], az=az, elev=el)
        elif v in NAMED:
            NAMED[v](stage)
        else:
            print("unknown view", v)
